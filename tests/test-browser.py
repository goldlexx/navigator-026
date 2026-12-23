"""Run: python tests/test-browser.py [local chromium executable]. Tests public fixtures at Pages subpath."""
import json, tempfile, pathlib, threading, functools, sys, os
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
with tempfile.TemporaryDirectory() as host:
 (pathlib.Path(host)/'navigator-026').symlink_to(root/'site',target_is_directory=True)
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=host)); threading.Thread(target=server.serve_forever,daemon=True).start()
 base=f'http://127.0.0.1:{server.server_port}/navigator-026/'
 errors=[]; bad=[]; outside=[]
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--no-proxy-server'])
  for viewport,mode in [({'width':1280,'height':900},'?fallback=1'),({'width':1280,'height':900},''),({'width':390,'height':844},'?fallback=1'),({'width':390,'height':844},'')]:
   page=browser.new_page(viewport=viewport)
   page.on('pageerror',lambda e: (errors.append(str(e)),print('PAGE ERROR',e.stack,flush=True)))
   page.on('response', lambda r: bad.append((r.status,r.url)) if r.status>=400 else None)
   page.on('request',lambda r:outside.append(r.url) if not r.url.startswith(base) else None)
   page.goto(base+mode)
   page.wait_for_function("!document.getElementById('zoom-in').disabled")
   if mode: assert page.locator('#map-svg-v9').is_visible()
   else: assert page.locator('canvas.map3d-canvas').is_visible()
   query=page.locator('#query')
   query.fill('ламинат');page.wait_for_function("!document.getElementById('suggestions').hidden")
   assert 'Напольные покрытия' in page.locator('#suggestions').inner_text()
   query.press('Enter');page.wait_for_function("!document.getElementById('result').hidden")
   assert 'Напольные покрытия' in page.locator('#result').inner_text()
   page.locator('#result summary').first.click()
   print('buttons',page.locator('#result button').all_inner_texts())
   # A synthetic exact SKU guarantees an aisle route; no real store lookup.
   page.locator('#restart-session').click()
   query.fill('99005000');page.wait_for_function("!document.getElementById('result').hidden || !document.getElementById('suggestions').hidden")
   if page.locator('#suggestions').is_visible():query.press('Enter')
   page.wait_for_function("!document.getElementById('result').hidden")
   print('exact',page.locator('#result').inner_text()[:1000])
   # User can choose a location if not automatically routed.
   if not page.locator('#route-start').is_visible():
    if page.locator('#result summary').count():page.locator('#result summary').first.click()
    target=page.locator('#result button').filter(has_text='400')
    if target.count():target.first.click()
   page.wait_for_selector('#route-start',state='visible',timeout=8000)
   assert page.locator('#result').get_by_text('Шаги маршрута',exact=True).is_visible()
   assert 'Учебная точка' in page.locator('#result').inner_text()
   assert page.locator('#route-transfer').is_visible()
   page.locator('#step-free').check()
   page.locator('.v9-transition-badge').filter(has_text='только лифт').wait_for()
   page.locator('#route-transfer').click()
   assert page.locator('.v9-floor-switcher button[data-floor="2"]').get_attribute('aria-pressed')=='true'
   assert 'Учебная точка' in page.locator('#result').inner_text()
   page.locator('#map-reset').click()
   assert 'Учебная точка' in page.locator('#result').inner_text()
   if not mode:
    page.locator('#toggle-view').click();page.locator('#map-svg-v9').wait_for(state='visible')
    assert 'Учебная точка' in page.locator('#result').inner_text()
    page.locator('#toggle-view').click();page.locator('canvas.map3d-canvas').wait_for(state='visible')
   if viewport['width']>=820:
    page.locator('#toggle-split').click()
    assert page.locator('#toggle-split').get_attribute('aria-pressed')=='true'
    page.locator('#toggle-split').click()
   page.locator('#route-start').select_option('right_entrance_f2')
   page.locator('#route-start').wait_for(state='visible');assert page.locator('#route-start').input_value()=='right_entrance_f2'
   assert 'Учебная точка' in page.locator('#result').inner_text()
   # Project service routes to its linked department; restored podium is on floor 1.
   for sid,label,floor,zone in [('service_kitchen_design:2','Кухни',2,'2-15-1'),('service_bath_design:2','Ванные',2,'2-7-1'),('service_storage_design:2','Хранение',2,'2-14-1'),('service_joinery_design:1','Столярные изделия',1,'1-2-1')]:
    page.locator('#restart-session').click()
    page.locator('#services-menu > summary').click()
    page.locator('#project-group > summary').click()
    assert page.locator('#project-group button').all_inner_texts()==['Кухни','Ванные','Хранение','Столярные изделия']
    page.locator(f'#project-group button[data-service="{sid}"]').click()
    page.locator('#route-start').wait_for(state='visible')
    assert label in page.locator('#result').inner_text() and 'Точка примерная' in page.locator('#result').inner_text()
    assert page.locator(f'.v9-floor-switcher button[data-floor="{floor}"]').get_attribute('aria-pressed')=='true'
    assert page.get_by_text('Ориентир консультации',exact=True).filter(visible=True).count()>0
    if not mode:
     assert page.locator(f'.map3d-label[data-dept-key="{zone}"]').evaluate("e => e.classList.contains('is-selected')")
    if floor==2:
     page.locator('#route-transfer').click()
     assert page.locator('.v9-floor-switcher button[data-floor="1"]').get_attribute('aria-pressed')=='true'
     page.locator('#route-transfer').click()
     assert page.locator('.v9-floor-switcher button[data-floor="2"]').get_attribute('aria-pressed')=='true'
   page.locator('#restart-session').click()
   page.locator('#services-menu > summary').click()
   page.locator('#service-list button').filter(has_text='Сезонный подиум').click()
   page.locator('#route-start').wait_for(state='visible');assert '1 этаж' in page.locator('#result').inner_text()
   page.locator('#restart-session').click()
   assert query.input_value()==''
   page.locator('#result').wait_for(state="hidden",timeout=5000)
   assert page.locator('.v9-floor-switcher button[data-floor="1"]').get_attribute('aria-pressed')=='true'
   page.locator('#catalog-open').click()
   assert page.locator('#catalog-dialog').is_visible()
   # Reject incompatible historical map, retain safe public catalogue.
   page.locator('#catalog-file').set_input_files({'name':'incompatible.json','mimeType':'application/json','buffer':b'{}'})
   page.wait_for_function("document.getElementById('catalog-mode').textContent.includes('Нужен')")
   # Verify valid synthetic import survives normal search and can be reverted.
   d=json.loads((root/'site/catalog.json').read_text())
   routes=json.loads((root/'site/routes.json').read_text())
   old_pack={'format':'Navigator026Catalog-1','planVersion':'synthetic-v1','catalog':d,'routes':routes}
   page.locator('#catalog-file').set_input_files({'name':'old-synthetic.json','mimeType':'application/json','buffer':json.dumps(old_pack,ensure_ascii=False).encode()})
   page.locator('#catalog-mode').filter(has_text='Нужен').wait_for()
   d['exact']['99009999']=['Демо тест импорта',1,[]]
   pack={'format':'Navigator026Catalog-1','planVersion':'public-demo-v94-v2','catalog':d,'routes':routes}
   wrong=json.loads(json.dumps(pack));first=next(iter(wrong['routes'].values()));first['destination']['approach']=[0,0]
   page.locator('#catalog-file').set_input_files({'name':'bad-route.json','mimeType':'application/json','buffer':json.dumps(wrong,ensure_ascii=False).encode()})
   page.locator('#catalog-mode').filter(has_text='Маршрут').wait_for()
   page.locator('#catalog-file').set_input_files({'name':'demo-test.json','mimeType':'application/json','buffer':json.dumps(pack,ensure_ascii=False).encode()})
   page.wait_for_function("document.getElementById('catalog-mode').textContent.includes('Загруженный')")
   page.locator('#catalog-close').click()
   query.fill('99009999');page.wait_for_function("!document.getElementById('result').hidden || !document.getElementById('suggestions').hidden")
   if page.locator('#suggestions').is_visible():query.press('Enter')
   assert 'Демо тест импорта' in page.locator('#result').inner_text()
   page.locator('#catalog-open').click()
   page.locator('#catalog-clear').click()
   page.wait_for_function("document.getElementById('catalog-mode').textContent.includes('Демонстрационный')")
   page.locator('#catalog-close').click()
   query.fill('92000205');page.wait_for_function("!document.getElementById('result').hidden || !document.getElementById('suggestions').hidden")
   if page.locator('#suggestions').is_visible():query.press('Enter')
   assert 'Ламинат светлый дуб' in page.locator('#result').inner_text()
   page.locator('#restart-session').click()
   print('PASS',viewport,mode or '3D')
   page.close()
  browser.close()
 assert not errors,errors
 assert not bad,bad
 assert not outside,outside
 server.shutdown()
 print('PASS: 4 browser scenarios, no runtime errors, missing resources or outside requests')
