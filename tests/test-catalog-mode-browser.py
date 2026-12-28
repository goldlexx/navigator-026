"""Targeted Playwright test for temporary ?test=1 XLSX catalog mode on mobile & desktop."""
from io import BytesIO
import functools
import pathlib
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import openpyxl
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
HEADERS = [
    "Магазин №", "Отдел", "Подотдел", "Артикул", "Наименование", "Гамма", "ТОП",
    "Адрес", "Вместимость", "Кол-во на адресе", "Теор.сток", "CPQ",
    "Тип адреса", "Тип аллеи", "Признак экспо", "Кол-во артикулов на адресе",
]


def make_xlsx(rows):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(HEADERS)
    for row in rows:
        ws.append(row)
    buf = BytesIO()
    wb.save(buf)
    wb.close()
    return buf.getvalue()


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def translate_path(self, path):
        # Map /navigator-026/... directly to site/ without requiring Windows symlink privileges.
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/navigator-026/"):
            rel = clean[len("/navigator-026/"):]
            if not rel:
                rel = "index.html"
            return str(ROOT / "site" / rel)
        if clean == "/navigator-026":
            return str(ROOT / "site" / "index.html")
        return super().translate_path(path)


XLSX_1 = make_xlsx([
    [26, 5, 510, 88001001, "Ламинат ТестАльфа Дуб 33 класс", "G1", "T1", "5-97-L1-K1", 20, 5, 10, 1, "K", "Обычная", False, 1],
    [26, 1, 110, 88001002, "Клей плиточный ТестАльфа 25 кг", "G2", "T2", "1-12-R1-K2", 30, 8, 12, 1, "K", "Обычная", False, 1],
    [26, 7, 710, 88001003, "Смеситель ТестАльфа хром", "G1", "T3", None, None, None, 3, None, "Z", "", None, None],
])
XLSX_2 = make_xlsx([
    [26, 4, 410, 88002001, "Перфоратор ТестБета 800 Вт", "G1", "T1", "4-22-L1-K1", 10, 3, 5, 1, "K", "Обычная", False, 1],
    [26, 11, 1110, 88002002, "Краска ТестБета матовая белая", "G1", "T2", "11-39-L1-K1", 15, 4, 8, 1, "K", "Обычная", False, 1],
])

with tempfile.TemporaryDirectory() as host:
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=host))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/navigator-026/"
    errors = []
    outside = []
    leaked = []
    recorded_urls = []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disable-dev-shm-usage", "--no-proxy-server"],
        )
        for viewport in ({"width": 390, "height": 844}, {"width": 1280, "height": 900}):
            ctx = browser.new_context(viewport=viewport)
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("request", lambda r: (
                recorded_urls.append(r.url),
                outside.append(r.url) if not r.url.startswith(base) else None,
                leaked.append(r.url) if any(tok in r.url for tok in ("88001001", "88002001", "ТестАльфа", "ТестБета")) else None,
            ))

            # 1. Without ?test=1: button hidden, demo catalog works
            page.goto(base + "?fallback=1")
            page.wait_for_function("() => !document.getElementById('zoom-in').disabled")
            assert not page.locator("#test-catalog-bar").is_visible()
            assert not page.locator("#test-catalog-open").is_visible()
            page.locator("#query").fill("92000205")
            page.wait_for_function("() => !document.getElementById('result').hidden || !document.getElementById('suggestions').hidden")
            if page.locator("#suggestions").is_visible():
                page.locator("#query").press("Enter")
            page.locator("#result").wait_for(state="visible")
            assert "Ламинат светлый дуб" in page.locator("#result").inner_text()

            # 2. With ?test=1: button visible & fits viewport without horizontal overflow
            page.goto(base + "?fallback=1&test=1")
            page.wait_for_function("() => !document.getElementById('zoom-in').disabled")
            btn = page.locator("#test-catalog-open")
            assert btn.is_visible()
            assert "Загрузить адресное хранение" in btn.inner_text()
            fit = page.evaluate("""() => {
              const r = document.getElementById('test-catalog-open').getBoundingClientRect();
              return { right: r.right, iw: window.innerWidth, sw: document.documentElement.scrollWidth };
            }""")
            assert fit["right"] <= fit["iw"] + 1, fit
            assert fit["sw"] <= fit["iw"] + 1, fit

            # 3. Import XLSX #1 and verify zero requests during import + search
            req_before_import = len(recorded_urls)
            btn.click()
            page.locator("#test-catalog-dialog").wait_for(state="visible")
            page.locator("#test-catalog-file").set_input_files({
                "name": "test1.xlsx",
                "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "buffer": XLSX_1,
            })
            page.wait_for_function("() => document.getElementById('test-catalog-stats').textContent.includes('Артикулов: 3')")
            assert not page.locator("#test-catalog-badge").is_hidden()
            assert "3 арт." in page.locator("#test-catalog-badge").inner_text()
            assert "Загружен:" in page.locator("#test-catalog-stats").inner_text()
            page.locator("#test-catalog-close").click()

            # Exact SKU search -> card shows name, aisle badge, inferred floor for single-floor dept 5,
            # and confirmed department-approach route (never fabricating exact aisle coordinates).
            page.locator("#query").fill("88001001")
            page.wait_for_function("() => !document.getElementById('result').hidden && document.getElementById('result').innerText.includes('ТестАльфа')")
            card_text = page.locator("#result").inner_text()
            assert "97" in card_text
            assert "2 этаж" in card_text
            assert "Этаж уточняется" not in card_text
            page.wait_for_function("() => document.getElementById('result').innerText.includes('Маршрут до отдела') || document.getElementById('result').innerText.includes('аллея 97')")
            assert "Маршрут до отдела" in page.locator("#result").inner_text()

            # Text search works on imported catalog
            page.locator("#query").fill("плиточный")
            page.wait_for_function("() => !document.getElementById('suggestions').hidden || document.getElementById('result').innerText.includes('Клей плиточный')")
            assert "ТестАльфа" in (page.locator("#suggestions").inner_text() + page.locator("#result").inner_text())
            # Scene recovery can reread static map assets after the catalog generation changes.
            map_assets = {base + "navigation.json?v=993", base + "routes.json"}
            extra_reqs = [
                u for u in recorded_urls[req_before_import:]
                if u not in map_assets and not u.startswith(base + "routes.json?v=993&sha256=")
            ]
            assert extra_reqs == [], extra_reqs

            # 4. Persistence across reload on ?test=1
            page.reload()
            page.wait_for_function("() => !document.getElementById('zoom-in').disabled")
            page.wait_for_function("() => document.getElementById('test-catalog-badge').textContent.includes('3 арт.')")
            page.locator("#query").fill("88001002")
            page.wait_for_function("() => !document.getElementById('result').hidden && document.getElementById('result').innerText.includes('Клей плиточный')")

            # 5. Bad XLSX rejected without losing active catalog; valid XLSX #2 replaces atomically
            page.locator("#restart-session").click()
            btn.click()
            page.locator("#test-catalog-file").set_input_files({
                "name": "broken.xlsx",
                "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "buffer": b"not-a-valid-xlsx",
            })
            page.locator("#test-catalog-error").wait_for(state="visible")
            assert "3 арт." in page.locator("#test-catalog-badge").inner_text()

            page.locator("#test-catalog-file").set_input_files({
                "name": "test2.xlsx",
                "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "buffer": XLSX_2,
            })
            page.wait_for_function("() => document.getElementById('test-catalog-stats').textContent.includes('Артикулов: 2')")
            page.locator("#test-catalog-close").click()
            page.locator("#query").fill("88002001")
            page.wait_for_function("() => !document.getElementById('result').hidden && document.getElementById('result').innerText.includes('Перфоратор ТестБета')")
            page.locator("#query").fill("88001001")
            page.wait_for_function("() => !document.getElementById('search-status').hidden && document.getElementById('search-status').textContent.includes('не найден')")

            # 6. Without ?test=1, standard demo catalog is used even while IndexedDB holds XLSX #2
            page.goto(base + "?fallback=1")
            page.wait_for_function("() => !document.getElementById('zoom-in').disabled")
            assert not page.locator("#test-catalog-bar").is_visible()
            page.locator("#query").fill("92000205")
            page.wait_for_function("() => !document.getElementById('result').hidden || !document.getElementById('suggestions').hidden")
            if page.locator("#suggestions").is_visible():
                page.locator("#query").press("Enter")
            assert "Ламинат светлый дуб" in page.locator("#result").inner_text()
            page.locator("#query").fill("88002001")
            page.wait_for_function("() => !document.getElementById('search-status').hidden && document.getElementById('search-status').textContent.includes('не найден')")

            # 7. Delete uploaded catalog & verify empty IndexedDB after reload
            page.goto(base + "?fallback=1&test=1", wait_until="domcontentloaded")
            page.wait_for_function("() => document.getElementById('test-catalog-badge').textContent.includes('2 арт.')")
            btn.click()
            page.locator("#test-catalog-delete").click()
            page.wait_for_function("() => document.getElementById('test-catalog-status').textContent.includes('демонстрационный')")
            assert page.locator("#test-catalog-badge").is_hidden()
            page.reload()
            page.wait_for_function("() => !document.getElementById('zoom-in').disabled")
            assert page.locator("#test-catalog-badge").is_hidden()
            page.locator("#query").fill("92000205")
            page.wait_for_function("() => !document.getElementById('result').hidden || !document.getElementById('suggestions').hidden")
            if page.locator("#suggestions").is_visible():
                page.locator("#query").press("Enter")
            assert "Ламинат светлый дуб" in page.locator("#result").inner_text()

            assert not any("88001001" in u or "88002001" in u for u in recorded_urls)
            print("PASS", viewport)
            ctx.close()
        browser.close()

    assert not errors, errors
    assert not outside, outside
    assert not leaked, leaked
    server.shutdown()
    print("PASS: ?test=1 browser tests (gating, mobile/desktop, import, search, no-route, persist, replace, delete, zero leaks)")
