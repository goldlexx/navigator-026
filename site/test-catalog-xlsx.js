/* TEMP TEST MODE (?test=1): Standalone in-browser XLSX parser, validator,
   address classifier, and IndexedDB store for Navigator 026 public demo.
   Delete this file and its ?test=1 hooks when temporary testing ends. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TestCatalogXlsx = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DB_NAME = "navigator026_test_catalog_v1";
  const STORE_NAME = "catalog";
  const RECORD_KEY = "active";
  const SCHEMA = "test-xlsx-v1";
  const PARSER_VERSION = 9;

  const MAX_FILE_BYTES = 50 * 1024 * 1024;
  const MAX_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;
  const MAX_ROWS = 150050;
  const MAX_COLS = 65;
  const MAX_CELL_LEN = 4096;
  const MAX_HEADER_SCAN_LINES = 50;

  const HEADER = [
    "Магазин №",
    "Отдел",
    "Подотдел",
    "Артикул",
    "Наименование",
    "Гамма",
    "ТОП",
    "Адрес",
    "Вместимость",
    "Кол-во на адресе",
    "Теор.сток",
    "CPQ",
    "Тип адреса",
    "Тип аллеи",
    "Признак экспо",
    "Кол-во артикулов на адресе",
  ];
  const REQUIRED = [0, 1, 2, 3, 4, 7, 12, 13, 14];

  const DEFAULT_DEPARTMENTS = {
    "1": "Стройматериалы",
    "2": "Столярные изделия",
    "3": "Электротовары",
    "4": "Инструменты",
    "5": "Напольные покрытия",
    "6": "Плитка",
    "7": "Сантехника",
    "8": "Водоснабжение",
    "9": "Сад",
    "10": "Скобяные изделия",
    "11": "Краски",
    "12": "Декор",
    "13": "Освещение",
    "14": "Хранение",
    "15": "Кухни",
  };

  const ADDRESS_RE = /^(\d+)-([A-ZА-ЯЁ0-9]+)-(?:[LR])?\d+-K\d+(?:\([^()]+\))?$/i;
  const CROSS_RE = /^(\d+)-CR(\d+|P\d*|C)-(?:[LR])?\d+-K\d+(?:\([^()]+\))?$/;
  const PERIPHERY = new Set(["P", "P2", "P3"]);
  const PODIUM = new Set(["PM", "SZ", "CC"]);
  const CONFIRMED_PODIUMS = new Set(["9:PM", "9:SZ"]);
  const WAREHOUSE_RE = /-[ER]M(?:-|$)/;
  const SKU_STR_RE = /^[0-9]{1,40}$/;

  function normalizeAddressCode(raw) {
    const up = String(raw || "").trim().toUpperCase();
    if (up === "ПМ") return "PM";
    if (up === "СЗ") return "SZ";
    return up;
  }

  function decodeXmlEntities(text) {
    if (!text) return "";
    let out = text.indexOf("&") === -1 ? text : text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, ent) => {
      if (ent === "amp") return "&";
      if (ent === "lt") return "<";
      if (ent === "gt") return ">";
      if (ent === "quot") return '"';
      if (ent === "apos") return "'";
      if (ent[1] === "x" || ent[1] === "X") {
        const cp = parseInt(ent.slice(2), 16);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      }
      const cp = parseInt(ent.slice(1), 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    });
    if (out.indexOf("_x") !== -1) {
      out = out.replace(/_x([0-9a-fA-F]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
    return out;
  }

  function normalizeZipPath(rawPath) {
    const p = String(rawPath || "").replace(/\\/g, "/").replace(/^\/+/, "");
    const parts = [];
    for (const seg of p.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return parts.join("/").toLowerCase();
  }

  function readUint16LE(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
  }

  function readUint32LE(bytes, offset) {
    return (
      (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>>
      0
    );
  }

  function parseZipDirectory(bytes) {
    if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      throw new Error("Поддерживается только формат .xlsx");
    }
    const minOffset = Math.max(0, bytes.length - 65557);
    let eocdOffset = -1;
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x05 &&
        bytes[i + 3] === 0x06
      ) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error("Поддерживается только формат .xlsx");
    }
    const cdSize = readUint32LE(bytes, eocdOffset + 12);
    const cdOffset = readUint32LE(bytes, eocdOffset + 16);
    const entries = new Map();
    const decoder = new TextDecoder("utf-8");
    let pos = cdOffset;
    const end = Math.min(bytes.length, cdOffset + cdSize);
    while (pos + 46 <= end) {
      const sig = readUint32LE(bytes, pos);
      if (sig !== 0x02014b50) break;
      const method = readUint16LE(bytes, pos + 10);
      const compSize = readUint32LE(bytes, pos + 20);
      const uncompSize = readUint32LE(bytes, pos + 24);
      const nameLen = readUint16LE(bytes, pos + 28);
      const extraLen = readUint16LE(bytes, pos + 30);
      const commentLen = readUint16LE(bytes, pos + 32);
      const localOffset = readUint32LE(bytes, pos + 42);
      if (pos + 46 + nameLen > bytes.length) {
        throw new Error("Повреждённый архив .xlsx");
      }
      if (uncompSize > MAX_UNCOMPRESSED_BYTES) {
        throw new Error("Размер распакованного XLSX превышает допустимый лимит");
      }
      const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      entries.set(normalizeZipPath(name), { name, method, compSize, uncompSize, localOffset });
      pos += 46 + nameLen + extraLen + commentLen;
    }
    if (!entries.size) {
      throw new Error("Поддерживается только формат .xlsx");
    }
    return entries;
  }

  function getEntryCompressedSlice(bytes, entry) {
    const off = entry.localOffset;
    if (off + 30 > bytes.length || readUint32LE(bytes, off) !== 0x04034b50) {
      throw new Error("Повреждённый заголовок файла в .xlsx");
    }
    const nameLen = readUint16LE(bytes, off + 26);
    const extraLen = readUint16LE(bytes, off + 28);
    const start = off + 30 + nameLen + extraLen;
    const end = start + entry.compSize;
    if (end > bytes.length) {
      throw new Error("Повреждённые данные файла в .xlsx");
    }
    return bytes.subarray(start, end);
  }

  function openEntryDecompressedStream(bytes, entry) {
    const comp = getEntryCompressedSlice(bytes, entry);
    if (entry.method === 0) {
      if (comp.byteLength > MAX_UNCOMPRESSED_BYTES) {
        throw new Error("Размер распакованного XLSX превышает допустимый лимит");
      }
      return new ReadableStream({
        start(controller) {
          controller.enqueue(comp);
          controller.close();
        },
      });
    }
    if (entry.method === 8) {
      if (typeof DecompressionStream !== "function") {
        throw new Error("Браузер не поддерживает распаковку XLSX (DecompressionStream)");
      }
      const ds = new DecompressionStream("deflate-raw");
      const source = new ReadableStream({
        start(controller) {
          controller.enqueue(comp);
          controller.close();
        },
      });
      return source.pipeThrough(ds);
    }
    throw new Error("Неподдерживаемый метод сжатия внутри .xlsx");
  }

  async function readEntryText(bytes, entry) {
    const stream = openEntryDecompressedStream(bytes, entry);
    const reader = stream.getReader();
    const decoder = new TextDecoder("utf-8");
    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_UNCOMPRESSED_BYTES) {
        await reader.cancel();
        throw new Error("Размер распакованного XLSX превышает допустимый лимит");
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return chunks.join("");
  }

  // Stream XML top-level elements matching local tag name (with optional namespace prefix like x:row).
  async function iterateXmlElements(bytes, entry, tagName, onElement) {
    const stream = openEntryDecompressedStream(bytes, entry);
    const reader = stream.getReader();
    const decoder = new TextDecoder("utf-8");
    const openRe = new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${tagName}(?=[\\s/>])`, "g");
    const closeRe = new RegExp(`<\\/(?:[A-Za-z_][\\w.-]*:)?${tagName}\\s*>`, "g");

    let buffer = "";
    let totalBytes = 0;
    let inElem = false;
    let elemStart = 0;

    function scan(flush) {
      while (true) {
        if (!inElem) {
          openRe.lastIndex = 0;
          const m = openRe.exec(buffer);
          if (!m) {
            if (flush) buffer = "";
            else {
              // Keep tail large enough to preserve any partial opening tag split across chunks.
              const keep = Math.max(0, buffer.length - (tagName.length + 24));
              buffer = buffer.slice(keep);
            }
            return;
          }
          elemStart = m.index;
          // Detect self-closing tag immediately if '>' appears before close tag.
          const gtIdx = buffer.indexOf(">", m.index + m[0].length);
          if (gtIdx === -1) {
            buffer = buffer.slice(elemStart);
            return;
          }
          const openHeader = buffer.slice(elemStart, gtIdx + 1);
          if (openHeader.endsWith("/>")) {
            onElement(openHeader);
            buffer = buffer.slice(gtIdx + 1);
            continue;
          }
          inElem = true;
          closeRe.lastIndex = gtIdx + 1;
          const cm = closeRe.exec(buffer);
          if (!cm) {
            buffer = buffer.slice(elemStart);
            elemStart = 0;
            return;
          }
          const elemEnd = cm.index + cm[0].length;
          onElement(buffer.slice(elemStart, elemEnd));
          buffer = buffer.slice(elemEnd);
          inElem = false;
        } else {
          closeRe.lastIndex = 0;
          const cm = closeRe.exec(buffer);
          if (!cm) {
            if (buffer.length > MAX_UNCOMPRESSED_BYTES) {
              throw new Error("Превышен размер XML-элемента XLSX");
            }
            return;
          }
          const elemEnd = cm.index + cm[0].length;
          onElement(buffer.slice(0, elemEnd));
          buffer = buffer.slice(elemEnd);
          inElem = false;
        }
      }
    }

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_UNCOMPRESSED_BYTES) {
        await reader.cancel();
        throw new Error("Размер распакованного XLSX превышает допустимый лимит");
      }
      buffer += decoder.decode(value, { stream: true });
      scan(false);
    }
    buffer += decoder.decode();
    scan(true);
  }

  function extractAttr(attrsStr, attrName) {
    const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
    const m = re.exec(attrsStr);
    return m ? (m[1] !== undefined ? m[1] : m[2]) : null;
  }

  function extractAllTText(xmlFragment) {
    const tRe = /<(?:[A-Za-z_][\w.-]*:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?t\s*>/g;
    let out = "";
    let m;
    while ((m = tRe.exec(xmlFragment)) !== null) {
      out += decodeXmlEntities(m[1]);
    }
    return out;
  }

  function colRefToIndex(ref) {
    if (!ref) return -1;
    let idx = 0;
    let seen = false;
    for (let i = 0; i < ref.length; i++) {
      const code = ref.charCodeAt(i);
      if (code >= 65 && code <= 90) {
        idx = idx * 26 + (code - 64);
        seen = true;
      } else if (code >= 97 && code <= 122) {
        idx = idx * 26 + (code - 96);
        seen = true;
      } else {
        break;
      }
    }
    return seen ? idx - 1 : -1;
  }

  function parseRowCells(rowXml, lineNum, sharedStrings) {
    const values = new Array(MAX_COLS).fill(null);
    const cellRe = /<(?:[A-Za-z_][\w.-]*:)?c(?=\s|\/?>)([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?c\s*>)/g;
    const fRe = /<(?:[A-Za-z_][\w.-]*:)?f(?:\s|\/?>)/;
    const vRe = /<(?:[A-Za-z_][\w.-]*:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?v\s*>/;
    const isRe = /<(?:[A-Za-z_][\w.-]*:)?is(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?is\s*>/;

    let nextCol = 0;
    let m;
    while ((m = cellRe.exec(rowXml)) !== null) {
      const attrs = m[1] || "";
      const body = m[2] || "";
      const ref = extractAttr(attrs, "r");
      const col = ref ? colRefToIndex(ref) : nextCol;
      if (col < 0 || col >= MAX_COLS - 1) {
        // Keep values[MAX_COLS - 1] strictly reserved to match importer.py max_col=65 check.
        if (col === MAX_COLS - 1 || col >= MAX_COLS) {
          throw new Error("Превышены ограничения строк, столбцов или длины ячеек");
        }
        continue;
      }
      nextCol = col + 1;
      const t = extractAttr(attrs, "t");
      if (t === "e" || (body && fRe.test(body))) {
        throw new Error(`Строка ${lineNum} содержит формулу или ошибку Excel`);
      }
      let val = null;
      if (t === "s") {
        const vm = vRe.exec(body);
        if (vm) {
          const sIdx = Number(vm[1].trim());
          val = Number.isInteger(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : "";
        }
      } else if (t === "inlineStr") {
        const ism = isRe.exec(body);
        val = ism ? extractAllTText(ism[1]) : extractAllTText(body);
      } else if (t === "str") {
        const vm = vRe.exec(body);
        val = vm ? decodeXmlEntities(vm[1]) : "";
      } else if (t === "b") {
        const vm = vRe.exec(body);
        if (vm) {
          const raw = vm[1].trim().toLowerCase();
          if (raw === "1" || raw === "true") val = true;
          else if (raw === "0" || raw === "false") val = false;
        }
      } else {
        const vm = vRe.exec(body);
        if (vm) {
          const raw = vm[1].trim();
          if (raw !== "") {
            const num = Number(raw);
            if (!Number.isFinite(num)) {
              throw new Error(`Строка ${lineNum}. Некорректное числовое значение`);
            }
            val = num;
          }
        }
      }
      if (typeof val === "string" && val.length > MAX_CELL_LEN) {
        throw new Error("Превышены ограничения строк, столбцов или длины ячеек");
      }
      values[col] = val;
    }
    return values;
  }

  function resolveSheetPath(workbookXml, relsXml, entries) {
    const sheetTags = workbookXml.match(/<(?:[A-Za-z_][\w.-]*:)?sheet(?=\s)[^>]*>/g) || [];
    if (sheetTags.length !== 1) {
      throw new Error("Выгрузка должна содержать один лист");
    }
    const rId = extractAttr(sheetTags[0], "r:id");
    if (rId && relsXml) {
      const relRe = /<(?:[A-Za-z_][\w.-]*:)?Relationship(?=\s)[^>]*>/g;
      let m;
      while ((m = relRe.exec(relsXml)) !== null) {
        if (extractAttr(m[0], "Id") === rId) {
          const target = extractAttr(m[0], "Target");
          if (target) {
            const normalized = target.replace(/\\/g, "/").startsWith("/")
              ? normalizeZipPath(target)
              : normalizeZipPath("xl/" + target);
            if (entries.has(normalized)) return normalized;
          }
        }
      }
    }
    if (entries.has("xl/worksheets/sheet1.xml")) return "xl/worksheets/sheet1.xml";
    for (const key of entries.keys()) {
      if (key.startsWith("xl/worksheets/") && key.endsWith(".xml")) return key;
    }
    throw new Error("Лист с данными не найден внутри .xlsx");
  }

  function validateSku(value) {
    if (typeof value === "number" && Number.isInteger(value) && value > 0 && value < 1e15) {
      return String(value);
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (SKU_STR_RE.test(trimmed) && BigInt(trimmed) > 0n) {
        return trimmed;
      }
    }
    throw new Error("Артикул должен быть целым числом до 15 цифр или строкой из цифр");
  }

  function classifyAddress(dept, raw, addressType, alleyType, expo) {
    if (addressType !== "K") return ["not_customer_K", null];
    const trimmed = raw ? raw.trim() : "";
    if (alleyType === "Промо") {
      // Confirmed store podiums (e.g. 9:PM seasonal podium, 9:SZ plant podium) are valid customer destinations.
      const pm = trimmed ? ADDRESS_RE.exec(trimmed) : null;
      if (pm) {
        const own = Number(pm[1]);
        const rawCode = normalizeAddressCode(pm[2]);
        if (own === dept && CONFIRMED_PODIUMS.has(`${dept}:${rawCode}`)) {
          if (typeof expo !== "boolean") return ["unknown_expo_flag", null];
          return expo
            ? ["accepted_expo", { kind: "aisle", aisle: rawCode, floor: null, key: `E:${rawCode}:null` }]
            : ["accepted_K", [rawCode, null]];
        }
      }
      const cm = trimmed ? CROSS_RE.exec(trimmed) : null;
      if (cm) {
        const hostDept = Number(cm[1]);
        const rawCr = cm[2];
        const numeric = /^\d+$/.test(rawCr);
        const code = numeric ? Number(rawCr) : rawCr;
        const foreign = hostDept !== dept;
        return ["accepted_cross", {
          kind: "cross",
          hostDept,
          aisle: numeric ? code : null,
          code,
          foreign,
          key: `CR:${hostDept}:${code}`,
        }];
      }
      return ["unconfirmed_promo", null];
    }
    const m = trimmed ? ADDRESS_RE.exec(trimmed) : null;
    if (!m) return ["unrecognized_address", null];
    const own = Number(m[1]);
    if (own !== dept) return ["foreign_department", null];
    const rawCode = normalizeAddressCode(m[2]);
    const code = /^\d+$/.test(rawCode) ? Number(rawCode) : rawCode;
    if (typeof expo !== "boolean") return ["unknown_expo_flag", null];

    if (PERIPHERY.has(String(code))) {
      if (alleyType !== "Периферийная") return ["wrong_alley_type", null];
      const zone = `${dept}-P`;
      return expo
        ? ["accepted_expo", { kind: "periphery", zone, key: `EP:${zone}` }]
        : ["accepted_P", { zone }];
    }
    if (code === "PM" || code === "SZ") {
      // Allow explicit dept-scoped "Подиум" (never merged with 9:PM, floor remains null/unconfirmed);
      // reject unconfirmed "Промо" or "Обычная" podium codes in other departments.
      if (!CONFIRMED_PODIUMS.has(`${dept}:${code}`) && alleyType !== "Подиум") return ["unconfirmed_podium", null];
      return expo
        ? ["accepted_expo", { kind: "aisle", aisle: code, floor: null, key: `E:${code}:null` }]
        : ["accepted_K", [code, null]];
    }
    if (dept === 15 && code === "C") {
      return expo
        ? ["accepted_expo", { kind: "aisle", aisle: code, floor: 2, key: "E:C:2" }]
        : ["accepted_K", [code, 2]];
    }
    if (code === "C" || (code === "CC" && dept === 11)) {
      return expo
        ? ["accepted_expo", { kind: "aisle", aisle: code, floor: null, key: `E:${code}:null` }]
        : ["accepted_K", [code, null]];
    }
    if (typeof code === "number") {
      if (alleyType !== "Обычная" && !expo) return ["wrong_alley_type", null];
      return expo
        ? ["accepted_expo", { kind: "aisle", aisle: code, floor: null, key: `E:${code}:null` }]
        : ["accepted_K", [code, null]];
    }
    return ["unconfirmed_aisle", null];
  }

  function aisleOrder(pair) {
    const [aisle, floor] = pair;
    return [typeof aisle === "number" ? 0 : 1, aisle, floor || 0];
  }

  function compareAisleOrder(a, b) {
    const ka = aisleOrder(a);
    const kb = aisleOrder(b);
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    if (ka[1] < kb[1]) return -1;
    if (ka[1] > kb[1]) return 1;
    return ka[2] - kb[2];
  }

  function expoOrderKey(place) {
    if (typeof place.aisle === "number" && place.kind !== "cross") return [0, place.aisle, place.floor || 0];
    const rank = { periphery: 1, area: 2, aisle: 3, cross: 4 };
    return [rank[place.kind] ?? 5, place.key, 0];
  }

  function compareExpoOrder(a, b) {
    const ka = expoOrderKey(a);
    const kb = expoOrderKey(b);
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    if (ka[1] < kb[1]) return -1;
    if (ka[1] > kb[1]) return 1;
    return ka[2] - kb[2];
  }

  function computeNavigation(ordinary, peripheral, expo, positive, unknown, theoretical, warehouse, subgroup = null, reservePositive = false) {
    const main = [];
    const special = [];
    for (const [code, floor] of ordinary) {
      const k = `K:${code}:${floor === null || floor === undefined ? "null" : floor}`;
      if (PODIUM.has(String(code))) special.push(k);
      else main.push(k);
    }
    const preferPm = special.filter(k => k.startsWith("K:PM:"));
    let retail, chosen;
    if (preferPm.length && subgroup === 980) {
      retail = preferPm.concat(main, peripheral.map(p => `P:${p.zone}`), special.filter(k => !preferPm.includes(k)));
      chosen = preferPm.find(k => positive.has(k)) || preferPm[0];
    } else {
      retail = main.concat(peripheral.map(p => `P:${p.zone}`), special);
      chosen = main.find(k => positive.has(k)) || main[0] || null;
    }
    if (!chosen) chosen = retail.find(k => positive.has(k)) || null;
    if (!chosen && theoretical) chosen = retail.find(k => unknown.has(k)) || null;
    if (!chosen && expo.length) return { kind: "expo", key: expo[0].key };
    if (!chosen) chosen = retail[0] || null;
    if (!chosen) {
      return { kind: "none", key: null, ...((warehouse || theoretical || reservePositive) ? { warehouseOnly: true } : {}) };
    }
    return { kind: chosen[0], key: chosen, staff: Boolean(warehouse && !positive.has(chosen) && main.includes(chosen)) };
  }

  async function toUint8Array(input) {
    if (!input) throw new Error("Файл не выбран");
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof input.arrayBuffer === "function") {
      if (input.size === 0) throw new Error("Файл пуст");
      if (input.size > MAX_FILE_BYTES) throw new Error("Размер файла превышает 50 МБ");
      return new Uint8Array(await input.arrayBuffer());
    }
    throw new Error("Не удалось прочитать файл");
  }

  async function parseXlsxCatalog(fileOrBuffer, departmentsInput) {
    const departments = { ...(departmentsInput || DEFAULT_DEPARTMENTS) };
    const fileName = typeof fileOrBuffer?.name === "string" ? fileOrBuffer.name : "catalog.xlsx";
    const bytes = await toUint8Array(fileOrBuffer);
    if (!bytes.byteLength) throw new Error("Файл пуст");
    if (bytes.byteLength > MAX_FILE_BYTES) throw new Error("Размер файла превышает 50 МБ");

    const entries = parseZipDirectory(bytes);
    const wbEntry = entries.get("xl/workbook.xml");
    if (!wbEntry) throw new Error("Некорректный файл .xlsx (отсутствует workbook.xml)");
    const workbookXml = await readEntryText(bytes, wbEntry);
    const relsEntry = entries.get("xl/_rels/workbook.xml.rels");
    const relsXml = relsEntry ? await readEntryText(bytes, relsEntry) : "";
    const sheetPath = resolveSheetPath(workbookXml, relsXml, entries);

    const sharedStrings = [];
    const ssEntry = entries.get("xl/sharedstrings.xml");
    if (ssEntry) {
      await iterateXmlElements(bytes, ssEntry, "si", siXml => {
        sharedStrings.push(extractAllTText(siXml));
      });
    }

    const exact = Object.create(null);
    const subgroups = Object.create(null);
    const ordinary = new Map();
    const peripheral = new Map();
    const expo = new Map();
    const cross = new Map();
    const positive = new Map();
    const unknown = new Map();
    const reservePositive = new Set();
    const coreSkus = new Set();
    const warehouse = new Set();
    const theoretical = new Set();
    const locations = Object.create(null);

    let columns = null;
    let line = 0;
    let rowCount = 0;

    const addSetItem = (map, sku, item) => {
      let s = map.get(sku);
      if (!s) {
        s = new Set();
        map.set(sku, s);
      }
      s.add(item);
    };

    const addDictItem = (map, sku, key, item) => {
      let obj = map.get(sku);
      if (!obj) {
        obj = new Map();
        map.set(sku, obj);
      }
      obj.set(key, item);
    };

    await iterateXmlElements(bytes, entries.get(sheetPath), "row", rowXml => {
      line++;
      if (line > MAX_ROWS) {
        throw new Error("Превышены ограничения строк, столбцов или длины ячеек");
      }
      const values = parseRowCells(rowXml, line, sharedStrings);
      if (columns === null) {
        const labels = values.map(v => String(v ?? "").trim());
        const hasAllRequired = REQUIRED.every(idx => labels.includes(HEADER[idx]));
        if (hasAllRequired) {
          for (const h of HEADER) {
            if (labels.filter(l => l === h).length > 1) {
              throw new Error(`Строка ${line} содержит повторяющиеся заголовки`);
            }
          }
          columns = HEADER.map(h => {
            const idx = labels.indexOf(h);
            return idx >= 0 ? idx : null;
          });
        } else if (line >= MAX_HEADER_SCAN_LINES) {
          throw new Error("Обязательные заголовки XLSX не найдены");
        }
        return;
      }

      if (values.every(v => v === null)) return;
      rowCount++;

      const row = columns.map(i => (i !== null ? values[i] : null));
      const [storeNo, dept, subgroup, rawSku, rawName, rawGamma, rawTop, address, cap, shelf, stock, cpq, addrType, alleyType, expoFlag, skuOnAddr] = row;

      if (typeof storeNo !== "number" || !Number.isInteger(storeNo) || storeNo !== 26) {
        throw new Error(`Строка ${line}. Выгрузка содержит запись другого магазина`);
      }
      if (
        typeof dept !== "number" || !Number.isInteger(dept) || !Object.prototype.hasOwnProperty.call(departments, String(dept)) ||
        typeof subgroup !== "number" || !Number.isInteger(subgroup) || subgroup <= 0
      ) {
        throw new Error(`Строка ${line}. Недопустимый отдел или подотдел`);
      }
      let sku;
      try {
        sku = validateSku(rawSku);
      } catch (err) {
        throw new Error(`Строка ${line}. ${err.message}`);
      }
      if (typeof rawName !== "string" || !rawName.trim()) {
        throw new Error(`Строка ${line}. Не заполнено наименование`);
      }
      const name = rawName.replace(/\s+/g, " ").trim();
      if ([address, addrType, alleyType].some(v => v !== null && typeof v !== "string")) {
        throw new Error(`Строка ${line}. Поля адреса и его типа должны быть текстом`);
      }
      if (expoFlag !== null && typeof expoFlag !== "boolean") {
        throw new Error(`Строка ${line}. Признак экспозиции должен быть логическим`);
      }
      if ([cap, shelf, stock, cpq, skuOnAddr].some(v => v !== null && (typeof v !== "number" || !Number.isFinite(v)))) {
        throw new Error(`Строка ${line}. Некорректное числовое поле адреса или запаса`);
      }

      const prev = exact[sku];
      if (prev && (prev[0] !== name || prev[1] !== dept || subgroups[sku] !== subgroup)) {
        throw new Error(`Строка ${line}. Конфликт наименования, отдела или подотдела артикула ${sku}`);
      }
      if (!prev) {
        exact[sku] = [name, dept];
        subgroups[sku] = subgroup;
      }
      // Privacy-safe numeric flag only (1 = core assortment): never stores raw Gamma or TOP text labels.
      const gCode = typeof rawGamma === "string" ? rawGamma.trim().toUpperCase() : "";
      const tCode = rawTop !== null && rawTop !== undefined ? String(rawTop).trim() : "";
      if (gCode === "A0" || gCode === "A" || gCode === "B" || tCode === "1") {
        coreSkus.add(sku);
      }

      if (stock !== null && stock > 0) theoretical.add(sku);
      if (addrType === "Z" && shelf !== null && shelf > 0) {
        reservePositive.add(sku);
        if (address && WAREHOUSE_RE.test(address)) warehouse.add(sku);
      }

      const [decision, place] = classifyAddress(dept, address, addrType, alleyType, expoFlag);
      if (decision === "accepted_K") {
        const key = `${place[0]}:null`;
        addDictItem(ordinary, sku, key, place);
        const locKey = `K:${place[0]}:null`;
        if (shelf === null) addSetItem(unknown, sku, locKey);
        else if (shelf > 0) addSetItem(positive, sku, locKey);
        locations[`${dept}:${place[0]}`] = { aisle: place[0], floor: null, testImported: true };
      } else if (decision === "accepted_P") {
        addDictItem(peripheral, sku, place.zone, place);
        const locKey = `P:${place.zone}`;
        if (shelf === null) addSetItem(unknown, sku, locKey);
        else if (shelf > 0) addSetItem(positive, sku, locKey);
      } else if (decision === "accepted_expo") {
        addDictItem(expo, sku, place.key, place);
        if (place.aisle !== undefined) {
          locations[`${dept}:${place.aisle}`] = { aisle: place.aisle, floor: null, testImported: true };
        }
      } else if (decision === "accepted_cross") {
        const hostName = departments[String(place.hostDept)] || `Отдел ${place.hostDept}`;
        const label = place.foreign
          ? `Кросс-выкладка (отдел «${hostName}»)`
          : "Кросс-выкладка (промо)";
        addDictItem(cross, sku, place.key, { ...place, label });
      }
    });

    if (columns === null) {
      throw new Error("Обязательные заголовки XLSX не найдены");
    }
    const skuKeys = Object.keys(exact);
    if (!skuKeys.length) {
      throw new Error("Выгрузка не содержит товаров");
    }

    const pBySku = Object.create(null);
    const xBySku = Object.create(null);
    const navBySku = Object.create(null);
    const stockTierBySku = Object.create(null);
    const coreTierBySku = Object.create(null);
    let locatedCount = 0;
    let crossOnlyCount = 0;

    for (const sku of skuKeys) {
      const ordMap = ordinary.get(sku);
      const ordList = ordMap ? Array.from(ordMap.values()).sort(compareAisleOrder) : [];
      exact[sku].push(ordList);

      const perMap = peripheral.get(sku);
      const perList = perMap ? Array.from(perMap.values()).sort((a, b) => (a.zone < b.zone ? -1 : a.zone > b.zone ? 1 : 0)) : [];
      if (perList.length) pBySku[sku] = perList;

      const expMap = expo.get(sku);
      let expList = expMap ? Array.from(expMap.values()).sort(compareExpoOrder) : [];
      // Keep CR placements out of regular addresses/counts; surface them ONLY for CR-only SKUs
      // (no K, P, or expo placement) so every real item remains findable without inflating duplicates.
      const crossMap = cross.get(sku);
      if (!ordList.length && !perList.length && !expList.length && crossMap && crossMap.size) {
        expList = Array.from(crossMap.values()).sort(compareExpoOrder);
        crossOnlyCount++;
      }
      if (expList.length) xBySku[sku] = expList;

      const posSet = positive.get(sku) || new Set();
      const unkSet = unknown.get(sku) || new Set();
      const nav = computeNavigation(ordList, perList, expList, posSet, unkSet, theoretical.has(sku), warehouse.has(sku), subgroups[sku], reservePositive.has(sku));
      navBySku[sku] = nav;
      if (nav.kind !== "none") locatedCount++;

      // Privacy-safe availability tier only (never stores raw stock, Gamma, TOP, or CPQ).
      stockTierBySku[sku] = posSet.size > 0 || reservePositive.has(sku) ? 2 : theoretical.has(sku) ? 1 : 0;
      if (coreSkus.has(sku)) coreTierBySku[sku] = 1;
    }

    const plainExact = Object.assign({}, exact);
    const plainSubgroups = Object.assign({}, subgroups);
    const plainLocations = Object.assign({}, locations);
    const plainP = Object.assign({}, pBySku);
    const plainX = Object.assign({}, xBySku);
    const plainNav = Object.assign({}, navBySku);
    const plainStockTier = Object.assign({}, stockTierBySku);
    const plainCoreTier = Object.assign({}, coreTierBySku);

    return {
      schema: SCHEMA,
      parserVersion: PARSER_VERSION,
      fileName,
      loadedAt: new Date().toISOString(),
      skuCount: skuKeys.length,
      locatedCount,
      crossOnlyCount,
      rowCount,
      catalog: {
        exact: plainExact,
        subgroups: plainSubgroups,
        categories: [],
        mapIndex: { departments, locations: plainLocations },
        periphery: { bySku: plainP },
        expo: { bySku: plainX, navigation: plainNav, stockTierBySku: plainStockTier, coreTierBySku: plainCoreTier },
      },
    };
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB недоступен в этом браузере"));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Не удалось открыть IndexedDB"));
    });
  }

  async function loadTestCatalog() {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error || new Error("Ошибка чтения IndexedDB"));
      });
    } finally {
      db.close();
    }
  }

  async function saveTestCatalog(record) {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(record, RECORD_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Ошибка сохранения в IndexedDB"));
        tx.onabort = () => reject(tx.error || new Error("Запись в IndexedDB прервана"));
      });
    } finally {
      db.close();
    }
  }

  async function deleteTestCatalog() {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Ошибка очистки IndexedDB"));
        tx.onabort = () => reject(tx.error || new Error("Очистка IndexedDB прервана"));
      });
    } finally {
      db.close();
    }
  }

  const REGISTRY_KEY = "registry-v1";
  const SYNTH_STOP = new Set([
    "для", "под", "над", "без", "при", "или", "это", "все", "его", "она", "они",
    "новый", "новая", "новое", "белый", "белая", "черный", "черная", "серый", "серая",
    "красный", "синий", "зеленый", "желтый", "матовый", "глянцевый", "комплект", "набор",
  ]);

  function expandHeadToken(raw, erpAbbrev) {
    const clean = String(raw || "").toLowerCase().replace(/ё/g, "е").replace(/^[^a-zа-я0-9]+|[^a-zа-я0-9]+$/g, "");
    if (!clean) return "";
    if (erpAbbrev && Object.prototype.hasOwnProperty.call(erpAbbrev, clean)) {
      return String(erpAbbrev[clean]).split(/\s+/)[0];
    }
    return clean;
  }

  function capitalizeRu(str) {
    const s = String(str || "").trim();
    if (!s) return "";
    return s[0].toUpperCase() + s.slice(1);
  }

  const ERP_STUBS = new Set([
    "эпок", "эпокс", "цем", "гиг", "смес", "авт", "выкл", "выключ", "роз", "кг", "пл", "моз", "лам", "лин",
    "наб", "шур", "перф", "ушм", "дгв", "пшо", "гсп", "шт", "нерж", "оцинк", "алюм", "акрил",
    "пласт", "декор", "универс", "влагост", "мороз", "термо", "самокл", "керам",
  ]);
  const LEADING_BRAND_TOKENS = new Set([
    "glossa", "ceresit", "plitonit", "litochrom", "starlike", "unis", "knauf", "vetonit",
    "iek", "schneider", "legrand", "atlas", "atlasdesign", "osgard", "grohe", "hansgrohe",
    "am", "pm", "damixa", "frap", "gappo", "makita", "bosch", "dexter", "worx", "inspire",
    "artens", "delinia", "sensea", "equation", "standers", "spaceo", "luxens", "axtone",
    "geberit", "cersanit", "kerama", "marazzi", "eston", "gracia", "azimuth", "litokol",
    "berghoff", "teka", "blanco", "franke", "haier", "krono", "kronospan", "tarkett", "egger",
  ]);
  const COMPLEMENT_RE = /\s(?:для|д\/|под|над|на|с|со|без|к|от|по)(?=\s|$)/i;

  function extractHeadLabel(title, erpAbbrev, dept, brandSet, subgroup) {
    // Strip ERP prefixes (OUT_, OUT_CR3, !CR_, !, _, НП_) and isolate subject before prepositional complement.
    let cleaned = String(title || "")
      .replace(/^(?:\s*(?:OUT(?:_CR\d*)?|[!_]CR\d*_?|НП_|[!_\s\-./]))+/i, "")
      .trim();
    const lowFull = cleaned.toLowerCase().replace(/ё/g, "е");
    const compMatch = COMPLEMENT_RE.exec(cleaned);
    const subjectPart = compMatch && compMatch.index > 2 ? cleaned.slice(0, compMatch.index) : cleaned;
    const parts = subjectPart.split(/[\s,;()]+/).filter(Boolean);
    const low0 = (parts[0] || "").toLowerCase().replace(/ё/g, "е");
    // Find first non-brand/non-Latin token so titles like "LEZARD VESNA ВЫКЛЮЧ ..." still hit dept ERP rules.
    let headTok = low0;
    for (let i = 0; i < Math.min(parts.length, 4); i++) {
      const cand = parts[i].toLowerCase().replace(/ё/g, "е").replace(/^[^a-zа-я0-9./-]+|[^a-zа-я0-9./-]+$/g, "");
      if (!cand || /^\d/.test(cand) || SYNTH_STOP.has(cand)) continue;
      if (/^[a-z]/.test(cand) || LEADING_BRAND_TOKENS.has(cand) || brandSet?.has(cand)) continue;
      headTok = cand;
      break;
    }

    // Department-scoped ERP & full Russian head normalization (prevents stubs and cross-dept collisions).
    if (dept === 6) {
      if (/^(?:кг|кер\.?гр\.?|кер\.?гранит|керамогранит)(?:\d|$)/.test(headTok)) return "керамогранит";
      if (/^пл(?:\d|\.)|^пл$/.test(headTok)) return "плитка";
      if (/^моз(?:\.|$)/.test(headTok)) return "мозаика";
      if (/^эпок/.test(headTok) || (subgroup === 651 && /эпокс/.test(lowFull) && !/клей/.test(lowFull))) {
        return /клей/.test(lowFull) ? "эпоксидный клей" : "эпоксидная затирка";
      }
      if (/^цем\.?затир/.test(headTok) || (subgroup === 651 && /^цементн/.test(headTok))) return "цементная затирка";
      if (/^зат-?к|^затир/.test(headTok)) return /эпокс/.test(lowFull) ? "эпоксидная затирка" : "затирка";
      if (subgroup === 651 && /^силик/.test(headTok)) return "силиконовый герметик";
    } else if (dept === 5) {
      if (/^лам(?:\.|$)/.test(headTok)) return "ламинат";
      if (/^лин(?:\.|$)/.test(headTok)) return "линолеум";
      if (/^ковр\/п/.test(headTok)) return "ковровое покрытие";
      if (/^spc$/i.test(low0)) return "кварцвинил";
    } else if (dept === 4) {
      if (/^насадк[аи]?-микс/.test(headTok)) return "насадка-миксер";
      if (/^дрель-шур/.test(headTok) || /^шур(?:\.|$)/.test(headTok)) return "шуруповерт";
      if (/^наб\.?$/.test(headTok)) return "набор";
      if (/^перф(?:\.|$)/.test(headTok)) return "перфоратор";
      if (/^ушм(?:\.|$)/.test(headTok)) return "ушм";
    } else if (dept === 7 || dept === 15) {
      if (/^смес(?:\.|ит|$)|^см-?л/.test(headTok)) return "смеситель";
    } else if (dept === 1) {
      if (/^смес(?:\.|и|$)/.test(headTok) || /^сух(?:ая|ой|ие)?\s+смес/.test(lowFull)) return "сухая смесь";
    } else if (dept === 3) {
      if (/^роз(?:\.|$)|^розетк/.test(headTok)) return "розетка";
      if (/^выкл(?:\.|юч|$)/.test(headTok)) return "выключатель";
      if (/^авт\.?выкл/.test(headTok)) return "автоматический выключатель";
    } else if (dept === 12) {
      if (/^розетк/.test(headTok)) {
        return /потолочн/.test(lowFull)
          ? "розетка потолочная (декоративная)"
          : "розетка для карниза (декоративная)";
      }
    }

    for (let i = 0; i < Math.min(parts.length, 4); i++) {
      const rawTok = parts[i].toLowerCase().replace(/ё/g, "е").replace(/^[^a-zа-я0-9-]+|[^a-zа-я0-9-]+$/g, "");
      if (!rawTok || rawTok.length < 3 || /^\d/.test(rawTok) || SYNTH_STOP.has(rawTok)) continue;
      // Skip Latin brand/line names (e.g. Glossa, Ceresit, Litochrom) so brands never become category heads.
      if (/^[a-z]/.test(rawTok) || LEADING_BRAND_TOKENS.has(rawTok) || brandSet?.has(rawTok)) continue;
      if (rawTok.includes(".")) continue;
      // Skip hyphenated ERP abbreviation stubs like "см-ль", "зат-ка", "очист-ль".
      if (/^[а-я]{1,5}-[а-я]{1,3}$/.test(rawTok)) continue;
      let tok = expandHeadToken(rawTok, erpAbbrev);
      if (!tok || tok.length < 3 || ERP_STUBS.has(tok) || SYNTH_STOP.has(tok)) continue;
      if (/^[а-я]+(?:-[а-я]+)?$/.test(tok)) return tok;
    }
    return "";
  }

  function applyRegistryFloors(exact, mapIndex, registry, expo) {
    const regLocs = (registry && registry.locations) || (mapIndex && mapIndex.locations) || {};
    for (const [sku, e] of Object.entries(exact || {})) {
      const dept = e[1];
      if (Array.isArray(e[2])) {
        for (const pair of e[2]) {
          if (pair[1] === null || pair[1] === undefined) {
            const meta = regLocs[`${dept}:${pair[0]}`];
            if (meta && (meta.floor === 1 || meta.floor === 2)) pair[1] = meta.floor;
          }
        }
      }
      if (expo?.bySku?.[sku]) {
        for (const ex of expo.bySku[sku]) {
          if (ex && ex.kind === "aisle" && ex.aisle != null && (ex.floor === null || ex.floor === undefined)) {
            const meta = regLocs[`${dept}:${ex.aisle}`];
            if (meta && (meta.floor === 1 || meta.floor === 2)) {
              ex.floor = meta.floor;
              ex.key = `E:${ex.aisle}:${meta.floor}`;
            }
          }
        }
      }
      const nav = expo?.navigation?.[sku];
      if (nav && nav.kind === "K" && typeof nav.key === "string" && nav.key.endsWith(":null")) {
        const parts = nav.key.split(":");
        const aisleKey = parts[1];
        const meta = regLocs[`${dept}:${aisleKey}`];
        if (meta && (meta.floor === 1 || meta.floor === 2)) {
          nav.key = `K:${aisleKey}:${meta.floor}`;
        }
      }
    }
  }

  function aggregateLocations(rows, mapIndex, departments, dept, labelHint = "", stemFn = null) {
    let located = 0;
    let inStock = 0;
    let coreCount = 0;
    const aisleSkus = new Map();
    const aisleInStock = new Map();
    const aisleFloor = new Map();
    const pCounts = new Map();
    const eCounts = new Map();
    const expoAisleSkus = new Map();
    const expoAisleFloor = new Map();
    const expoUniqueSkus = new Set();
    const navs = [];
    const seenSku = new Set();
    for (const r of rows) {
      if (seenSku.has(r.sku)) continue;
      seenSku.add(r.sku);
      if (r.e[2].length) located++;
      const isInStock = (r.tier || 0) > 0;
      if (isInStock) inStock++;
      if (r.core === 1) coreCount++;
      for (const [aisle, floor] of r.e[2]) {
        const reg = mapIndex?.locations?.[`${dept}:${aisle}`];
        const effFloor = floor ?? (reg && (reg.floor === 1 || reg.floor === 2) ? reg.floor : null);
        const k = String(aisle);
        if (!aisleSkus.has(k)) {
          aisleSkus.set(k, new Set());
          aisleInStock.set(k, new Set());
        }
        aisleSkus.get(k).add(r.sku);
        if (isInStock) aisleInStock.get(k).add(r.sku);
        if (!aisleFloor.has(k) || aisleFloor.get(k) === null) aisleFloor.set(k, effFloor);
      }
      for (const pl of r.p || []) pCounts.set(pl.zone, (pCounts.get(pl.zone) || 0) + 1);
      for (const ex of r.x || []) {
        if (!eCounts.has(ex.key)) eCounts.set(ex.key, { ...ex, count: 0 });
        eCounts.get(ex.key).count++;
        if (ex.kind === "aisle" && typeof ex.aisle === "number") {
          const reg = mapIndex?.locations?.[`${dept}:${ex.aisle}`];
          const ef = ex.floor ?? (reg && (reg.floor === 1 || reg.floor === 2) ? reg.floor : null);
          if (ef === 1 || ef === 2) {
            const ek = String(ex.aisle);
            if (!expoAisleSkus.has(ek)) expoAisleSkus.set(ek, new Set());
            expoAisleSkus.get(ek).add(r.sku);
            expoUniqueSkus.add(r.sku);
            if (!expoAisleFloor.has(ek)) expoAisleFloor.set(ek, ef);
          }
        }
      }
      if (r.nav) navs.push(r.nav);
    }
    const hintStems = labelHint
      ? new Set(
          String(labelHint).toLowerCase().replace(/ё/g, "е").split(/[^а-яa-z0-9]+/)
            .filter(w => w.length >= 4)
            .map(w => stemFn ? stemFn(w) : w.slice(0, 5))
        )
      : new Set();
    const scoreRow = row => {
      const reg = mapIndex?.locations?.[`${dept}:${row.aisle}`] || {};
      const isConfirmedK = typeof row.aisle === "number" && (row.floor === 1 || row.floor === 2 || reg.floor === 1 || reg.floor === 2);
      const isConfirmedPodium = (row.aisle === "PM" || row.aisle === "SZ") && CONFIRMED_PODIUMS.has(`${dept}:${row.aisle}`) && (row.floor === 1 || reg.floor === 1);
      const placeBonus = (isConfirmedK || isConfirmedPodium) ? 1.0 : row.aisle === "C" ? 0.65 : 0.4;
      const stockRatio = row.count > 0 ? (aisleInStock.get(String(row.aisle))?.size || 0) / row.count : 0;
      let labelBonus = 0;
      if (hintStems.size && reg.label) {
        const lStems = new Set(
          String(reg.label).toLowerCase().replace(/ё/g, "е").split(/[^а-яa-z0-9]+/)
            .filter(w => w.length >= 4)
            .map(w => stemFn ? stemFn(w) : w.slice(0, 5))
        );
        let hits = 0;
        for (const st of hintStems) if (lStems.has(st)) hits++;
        if (hits > 0) labelBonus = Math.min(0.25, hits * 0.12);
      }
      return row.count * (1 + 0.08 * placeBonus + 0.05 * stockRatio + labelBonus);
    };
    const rawRanked = [...aisleSkus.entries()]
      .map(([k, skus]) => ({
        aisle: /^\d+$/.test(k) ? Number(k) : k,
        floor: aisleFloor.get(k) ?? null,
        skus,
        count: skus.size,
        share: located ? +(skus.size / located).toFixed(4) : 0,
      }))
      .map(row => ({ ...row, _rankScore: scoreRow(row) }))
      .sort((a, b) => {
        if (Math.min(a.count, b.count) >= 0.6 * Math.max(a.count, b.count) && Math.abs(b._rankScore - a._rankScore) > 0.01) {
          return b._rankScore - a._rankScore;
        }
        if (b.count !== a.count) return b.count - a.count;
        const an = typeof a.aisle === "number" ? 0 : 1;
        const bn = typeof b.aisle === "number" ? 0 : 1;
        if (an !== bn) return an - bn;
        return String(a.aisle).localeCompare(String(b.aisle), undefined, { numeric: true });
      });
    const covered = new Set();
    const deduped = [];
    for (const row of rawRanked) {
      let uniqueCount = 0;
      for (const sku of row.skus) {
        if (!covered.has(sku)) uniqueCount++;
      }
      for (const sku of row.skus) covered.add(sku);
      if (uniqueCount === 0) continue; // drop 100%-duplicate cross/overlap aisle
      const reg = mapIndex?.locations?.[`${dept}:${row.aisle}`] || {};
      deduped.push({
        ...reg,
        aisle: row.aisle,
        floor: row.floor ?? reg.floor ?? null,
        count: row.count,
        uniqueCount,
        share: row.share,
      });
    }
    const n1 = deduped.length ? deduped[0].count : 1;
    const locations = [];
    const otherLocations = [];
    deduped.forEach((loc, idx) => {
      const u = loc.uniqueCount;
      if (idx === 0 || (u >= 2 && (u / n1 >= 0.35 || (loc.share >= 0.20 && u / n1 >= 0.25)))) {
        locations.push(loc);
      } else {
        otherLocations.push(loc);
      }
    });
    const peripheryLocations = [...pCounts].map(([zone, count]) => ({ zone, count })).sort((a, b) => b.count - a.count);
    const expoLocations = [...eCounts.values()].sort((a, b) => b.count - a.count);
    // Task 1: overwhelming confirmed numeric expo (>=10 unique SKUs and >=5x stray 1-2 K SKUs)
    // becomes primary destination while moving stray K into otherLocations.
    const topKCount = locations.length ? (locations[0].uniqueCount || locations[0].count || 0) : 0;
    let promotedFromExpo = false;
    if (topKCount > 0 && topKCount <= 2 && expoUniqueSkus.size >= 10 && expoUniqueSkus.size >= 5 * topKCount) {
      const expoRanked = [...expoAisleSkus.entries()]
        .map(([k, skus]) => ({
          aisle: Number(k),
          floor: expoAisleFloor.get(k),
          skus,
          count: skus.size,
          share: expoUniqueSkus.size ? +(skus.size / expoUniqueSkus.size).toFixed(4) : 0,
        }))
        .sort((a, b) => b.count - a.count || a.aisle - b.aisle);
      const eCov = new Set();
      const eDedup = [];
      for (const er of expoRanked) {
        let u = 0;
        for (const sku of er.skus) if (!eCov.has(sku)) u++;
        for (const sku of er.skus) eCov.add(sku);
        if (u === 0) continue;
        const reg = mapIndex?.locations?.[`${dept}:${er.aisle}`] || {};
        eDedup.push({
          ...reg,
          aisle: er.aisle,
          floor: er.floor ?? reg.floor ?? null,
          count: er.count,
          uniqueCount: u,
          share: er.share,
          isExpoPrimary: true,
          displayType: "Экспозиция",
        });
      }
      if (eDedup.length) {
        const en1 = eDedup[0].count;
        const strayK = [...locations];
        locations.length = 0;
        eDedup.forEach((eloc, idx) => {
          const u = eloc.uniqueCount;
          if (idx === 0 || (u >= 2 && (u / en1 >= 0.35 || (eloc.share >= 0.20 && u / en1 >= 0.25)))) {
            locations.push(eloc);
          } else {
            otherLocations.push(eloc);
          }
        });
        for (const sk of strayK) otherLocations.push(sk);
        promotedFromExpo = true;
      }
    }
    // Podium dominance rule: if a confirmed podium (PM/SZ on floor 1) accounts for the overwhelming
    // majority (>=5 unique SKUs and >=5x stray numeric K of <=2 SKUs), promote it to primary.
    if (locations.length && typeof locations[0].aisle === "number" && (locations[0].uniqueCount || locations[0].count || 0) <= 2) {
      const podCands = [...locations, ...otherLocations].filter(l =>
        (l.aisle === "PM" || l.aisle === "SZ") && l.floor === 1 && (l.uniqueCount || l.count || 0) >= 5
      );
      if (podCands.length) {
        const bestP = podCands.sort((a, b) => (b.uniqueCount || 0) - (a.uniqueCount || 0))[0];
        if ((bestP.uniqueCount || 0) >= 5 * (locations[0].uniqueCount || 1)) {
          const stray = locations.filter(l => l !== bestP);
          locations.length = 0;
          locations.push(bestP);
          const rest = otherLocations.filter(l => l !== bestP);
          otherLocations.length = 0;
          for (const s of stray) otherLocations.push(s);
          for (const o of rest) otherLocations.push(o);
        }
      }
    }
    // Align navigation.key strictly with top-ranked confirmed location (fixes 179 route mismatches).
    const warehouseOnly = locations.length === 0 && peripheryLocations.length === 0 && expoLocations.length === 0 && inStock > 0;
    const nav = locations.length > 0
      ? {
          kind: "K",
          key: `K:${locations[0].aisle}:${locations[0].floor === undefined || locations[0].floor === null ? "null" : locations[0].floor}`,
          ...(promotedFromExpo ? { promotedFromExpo: true } : {}),
        }
      : peripheryLocations.length > 0
        ? { kind: "P", key: `P:${peripheryLocations[0].zone}` }
        : expoLocations.length > 0
          ? { kind: "expo", key: expoLocations[0].key }
          : { kind: "none", key: null, ...(warehouseOnly ? { warehouseOnly: true } : {}) };
    return {
      count: seenSku.size,
      located,
      inStockCount: inStock,
      inStockShare: seenSku.size ? +(inStock / seenSku.size).toFixed(4) : 0,
      coreShare: seenSku.size ? +(coreCount / seenSku.size).toFixed(4) : 0,
      locations,
      otherLocations,
      peripheryLocations,
      expoLocations,
      signLocations: [],
      ...(warehouseOnly ? { warehouseOnly: true } : {}),
      primary: locations.length === 1 && locations[0].uniqueCount >= 2 && locations[0].share >= 0.6 && (seenSku.size ? located / seenSku.size >= 0.5 : false),
      navigation: nav,
    };
  }

  function buildSyntheticCategories(exact, subgroups, mapIndex, periphery, expo, lexData) {
    const naming = (typeof globalThis !== "undefined" && globalThis.NavigatorBuyerNaming)
      || (typeof require === "function" ? (() => { try { return require("./buyer-naming.js"); } catch { return null; } })() : null);
    const snowball = (typeof globalThis !== "undefined" && globalThis.SnowballRu)
      || (typeof require === "function" ? (() => { try { return require("./snowball-ru.js"); } catch { return null; } })() : null);
    const lemmaMap = lexData?.lemmaMap || {};
    const stemRu = snowball?.createNormalizer ? snowball.createNormalizer(lemmaMap) : null;
    const erpAbbrev = lexData?.erpAbbrev || {};
    const brandSet = new Set([...(lexData?.brands || []).map(b => String(b).toLowerCase()), ...LEADING_BRAND_TOKENS]);
    const departments = mapIndex?.departments || DEFAULT_DEPARTMENTS;
    const bySub = new Map();
    const pBySku = periphery?.bySku || {};
    const xBySku = expo?.bySku || {};
    const navBySku = expo?.navigation || {};
    const tierBySku = expo?.stockTierBySku || {};
    const coreBySku = expo?.coreTierBySku || {};

    for (const [sku, e] of Object.entries(exact || {})) {
      const dept = e[1];
      const sub = subgroups?.[sku] ?? 0;
      const sk = `${dept}:${sub}`;
      if (!bySub.has(sk)) bySub.set(sk, { dept, sub, rows: [] });
      bySub.get(sk).rows.push({
        sku,
        e,
        p: pBySku[sku],
        x: xBySku[sku],
        nav: navBySku[sku],
        tier: tierBySku[sku],
        core: coreBySku[sku] || 0,
      });
    }

    const categories = [];
    const familiesBySku = Object.create(null);
    const mergedFamilies = new Map();
    const conceptAliases = naming?.BUYER_CONCEPT_ALIASES || {};
    const confirmedDict = new Set([
      ...Object.values(lemmaMap || {}).map(s => String(s).toLowerCase().replace(/ё/g, "е")),
      ...Object.keys(lexData?.synonyms || {}).map(s => String(s).toLowerCase().replace(/ё/g, "е")),
    ]);
    // Corpus-driven dot-abbreviation detector across all SKU titles (systemic, not per-SKU).
    const _dotCounts = new Map();
    const _fullCounts = new Map();
    for (const e of Object.values(exact || {})) {
      const raw = String(e?.[0] || "").toLowerCase().replace(/ё/g, "е");
      for (const m of raw.matchAll(/([а-я]{3,})(\.)?/g)) {
        const w = m[1];
        if (m[2]) _dotCounts.set(w, (_dotCounts.get(w) || 0) + 1);
        else _fullCounts.set(w, (_fullCounts.get(w) || 0) + 1);
      }
    }
    const corpusDotAbbrevs = new Set();
    for (const [w, dc] of _dotCounts) {
      const fc = _fullCounts.get(w) || 0;
      if (dc >= 2 && (dc >= fc * 0.15 || dc >= 15)) {
        if (naming?.VALID_SHORT_NOUNS?.has(w) || naming?.PLURAL_WHITELIST_NOUNS?.has(w)) continue;
        corpusDotAbbrevs.add(w);
      }
    }

    for (const { dept, sub, rows } of bySub.values()) {
      const deptName = departments[dept] || `Отдел ${dept}`;
      const subId = `syn-sub-${dept}-${sub}`;
      const headBuckets = new Map();
      for (const r of rows) {
        const title = String(r.e[0]).normalize("NFKC").trim();
        let passport = naming?.classifySkuPassport
          ? naming.classifySkuPassport(r.e[0], dept, sub, erpAbbrev, brandSet, lemmaMap, corpusDotAbbrevs)
          : null;
        // Recognize ERP titles that would otherwise fall back to a mixed official subgroup.
        const titleFamily =
          dept === 1 && /^(?:цем\s*(?:[iv]+|[мm]\s*[45]00)\b|цемент\s+(?:портланд\S*|[мm]\s*[45]00|цем\s))/i.test(title) ? "Цемент" :
          dept === 1 && /^люк\s+(?:смотров|потайн|.*под\s+плитк)/i.test(title) ? "Люк ревизионный строительный" :
          dept === 6 && /^люк\s+.*(?:под\s+плитк|на\s+магнит)/i.test(title) ? "Люк под плитку" :
          dept === 12 && sub === 1225 && /^(?:(?:гибкий|потолочный|настенный)\s+)?карниз(?:\s|$)/i.test(title) ? "Карниз для штор" : "";
        if (titleFamily) passport = { buyerLabel: titleFamily, role: "primary", evidence: ["title_rule"] };
        let head = passport
          ? passport.buyerLabel
          : (naming
            ? naming.classifySkuBuyerGroup(r.e[0], dept, sub, erpAbbrev, brandSet, lemmaMap, corpusDotAbbrevs)
            : capitalizeRu(extractHeadLabel(r.e[0], erpAbbrev, dept, brandSet, sub) || ""));
        if (!head || (naming && naming.isForbiddenStub(head, corpusDotAbbrevs))) continue;
        const role = passport?.role || "primary";
        const bKey = `${head}|${role}`;
        if (!headBuckets.has(bKey)) {
          headBuckets.set(bKey, { head, role, conceptId: passport?.conceptId || "", confidence: passport?.confidence || "medium", evidence: new Set(passport?.evidence || []), rows: [] });
        }
        const bucket = headBuckets.get(bKey);
        if (passport?.evidence) for (const ev of passport.evidence) bucket.evidence.add(ev);
        bucket.rows.push(r);
      }
      const rankedHeads = [...headBuckets.values()].sort((a, b) => b.rows.length - a.rows.length);
      const officialSub = naming ? naming.officialSubgroupLabel(dept, sub) : "";
      const subLabel = officialSub || (rankedHeads[0] ? rankedHeads[0].head : deptName);
      const subAgg = aggregateLocations(rows, mapIndex, departments, dept, subLabel, stemRu);
      categories.push({
        id: subId,
        kind: "subgroup",
        label: subLabel,
        aliases: rankedHeads.slice(0, 5).map(b => b.head.toLowerCase()),
        dept,
        department: deptName,
        parents: [],
        subgroups: [sub],
        ...subAgg,
      });
      const parentRef = { id: subId, label: subLabel };
      for (const bucket of rankedHeads) {
        const { head, role, conceptId, confidence, evidence, rows: hRows } = bucket;
        // Preserve rare 1-SKU non-stub families instead of dropping 1,466 heads (marked lowVolume).
        const wfKey = naming?.canonicalWordformKey
          ? naming.canonicalWordformKey(head, stemRu)
          : head.toLowerCase().replace(/ё/g, "е");
        // Keep family uniqueness by (dept, canonicalWordformKey) so v976 duplicate-wordform invariant stays 0.
        // Role purity is already guaranteed by buyerLabel itself (e.g. "Щётки и оснастка для УШМ" vs "Болгарки (УШМ)").
        const mergeKey = `${dept}|${wfKey}`;
        if (!mergedFamilies.has(mergeKey)) {
          mergedFamilies.set(mergeKey, {
            dept,
            deptName,
            role,
            conceptId,
            confidence,
            evidence: new Set(),
            labelVotes: new Map(),
            subs: new Set(),
            parents: [],
            rows: [],
          });
        }
        const mf = mergedFamilies.get(mergeKey);
        if (role === "primary" && mf.role !== "primary") mf.role = "primary";
        if (conceptId && !mf.conceptId) mf.conceptId = conceptId;
        for (const ev of evidence) mf.evidence.add(ev);
        mf.labelVotes.set(head, (mf.labelVotes.get(head) || 0) + hRows.length);
        mf.subs.add(sub);
        if (!mf.parents.some(p => p.id === parentRef.id)) mf.parents.push(parentRef);
        for (const r of hRows) mf.rows.push(r);
      }
    }

    const demandByConcept = lexData?.demandIndex?.byConceptId || null;
    const demandByFamily = lexData?.demandIndex?.byFamily || null;
    const chosenFamilies = [];
    const singleWordDepts = new Map();
    for (const { dept, deptName, role, conceptId, confidence, evidence, labelVotes, subs, parents, rows } of mergedFamilies.values()) {
      const voteArr = [...labelVotes.entries()].map(([label, count]) => ({ label, count }));
      const head = naming?.choosePreferredWordform
        ? naming.choosePreferredWordform(voteArr)
        : voteArr.sort((a, b) => b.count - a.count)[0].label;
      // Task 4: do not mint a standalone family card for an unconfirmed 1-SKU head (e.g. glued brand/drug name);
      // keep it inside its official subgroup where exact title/SKU search still finds it.
      if (rows.length === 1 && !evidence.has("title_rule") && !(naming?.isConfirmedProductHead?.(head, confirmedDict))) {
        continue;
      }
      chosenFamilies.push({ dept, deptName, role, conceptId, confidence, evidence, voteArr, head, subs, parents, rows });
      if (head && !/[\s(]/.test(head)) {
        const sk = head.toLowerCase().replace(/ё/g, "е");
        if (!singleWordDepts.has(sk)) singleWordDepts.set(sk, new Set());
        singleWordDepts.get(sk).add(dept);
      }
    }

    for (const { dept, deptName, role: rawRole, conceptId, confidence, evidence, voteArr, head, subs, parents, rows } of chosenFamilies) {
      const subCounts = new Map();
      for (const r of rows) {
        const rs = subgroups?.[r.sku];
        if (rs !== undefined) subCounts.set(rs, (subCounts.get(rs) || 0) + 1);
      }
      const domSubEntry = [...subCounts.entries()].sort((a, b) => b[1] - a[1])[0];
      const domSub = domSubEntry && (subs.size === 1 || domSubEntry[1] >= rows.length * 0.55) ? domSubEntry[0] : null;
      const headLow = String(head || "").toLowerCase().replace(/ё/g, "е");
      const isSingleWord = Boolean(head && !/[\s(]/.test(head));
      // V9.8.5: promote majority (>=60%) clean post-noun adjective or "для <noun>" clause for bare single-word heads
      let promotedHead = head;
      if (isSingleWord && rows.length >= 2) {
        const modCounts = new Map();
        const headStem = headLow.slice(0, Math.min(headLow.length, 5));
        for (const r of rows) {
          const toks = String(r.e[0] || "").toLowerCase().replace(/ё/g, "е").replace(/[«»"'(),.:;!?]+/g, " ").split(/\s+/).filter(Boolean);
          const idx = toks.findIndex(t => t.startsWith(headStem));
          if (idx < 0) continue;
          const n1 = toks[idx + 1] || "";
          const n2 = toks[idx + 2] || "";
          let phrase = "";
          if (n1 === "для" && n2 && n2.length >= 3 && /^[а-я]+$/.test(n2) && !/^(?:всех|любых|одного)$/.test(n2)) {
            phrase = `для ${n2}`;
          } else if (n1 && n1.length >= 5 && /^[а-я]+(?:ый|ая|ое|ые|ий|яя|ее|ие|ой)$/.test(n1) && !naming?.NON_DISTINGUISHING_ADJ?.has(n1)) {
            phrase = n1;
          }
          if (phrase) modCounts.set(phrase, (modCounts.get(phrase) || 0) + 1);
        }
        const topMod = [...modCounts.entries()].sort((a, b) => b[1] - a[1])[0];
        if (topMod && topMod[1] >= Math.ceil(rows.length * 0.6)) {
          const cand = `${head} ${topMod[0]}`;
          if (!naming?.isForbiddenStub?.(cand, corpusDotAbbrevs)) {
            promotedHead = cand;
          }
        }
      }
      const isStillSingle = Boolean(promotedHead && !/[\s(]/.test(promotedHead));
      const collidesMultiDept = isStillSingle && (singleWordDepts.get(headLow)?.size || 0) > 1;
      const isAmbigSingle = isStillSingle && Boolean(naming?.AMBIGUOUS_SINGLE_WORD_HEADS?.has(headLow));
      let qualifiedHead = (isAmbigSingle || collidesMultiDept) && naming?.qualifyAmbiguousSingleWord
        ? naming.qualifyAmbiguousSingleWord(
            promotedHead,
            dept,
            domSub !== null ? [domSub] : [...subs],
            collidesMultiDept ? ((domSub !== null && naming.SUBGROUP_PURPOSE_QUALIFIERS?.[`${dept}:${domSub}`]) || naming.DEPT_PURPOSE_QUALIFIERS?.[dept] || "") : ""
          )
        : promotedHead;
      // Avoid wordform duplicate when qualifying produces the exact same canonical key as an existing family in same dept
      if (qualifiedHead !== promotedHead && naming?.canonicalWordformKey) {
        const dup = chosenFamilies.find(cf => cf.head !== head && cf.dept === dept && naming.canonicalWordformKey(cf.head, stemRu) === naming.canonicalWordformKey(qualifiedHead, stemRu));
        if (dup) {
          // V9.8.5: reuse existing agreed label so we merge into one clean family instead of emitting "Крючок (мебельные)"
          qualifiedHead = dup.head;
        }
      }
      const finalLabel = qualifiedHead || head;
      let role = rawRole || "primary";
      if (role === "primary" && naming?.inferRoleFromTypeOrLabel) {
        const inferred = naming.inferRoleFromTypeOrLabel(head, dept, domSub);
        if (inferred && inferred !== "primary") role = inferred;
      }
      const altForms = voteArr.map(v => v.label.toLowerCase()).filter(l => l !== finalLabel.toLowerCase());
      if (finalLabel !== head && !altForms.includes(head.toLowerCase())) altForms.push(head.toLowerCase());
      const staticAliases = conceptAliases[head] || [];
      const aliases = [...new Set([...altForms, ...staticAliases.map(a => a.toLowerCase())])];
      const famId = `syn-fam-${dept}-${encodeURIComponent(finalLabel.toLowerCase())}`;
      const existingCat = categories.find(c => c.kind === "family" && c.id === famId);
      if (existingCat) {
        const mergedRows = [...rows];
        const prevSet = new Set(existingCat._mergedSkus || []);
        for (const r of rows) prevSet.add(r.sku);
        existingCat._mergedSkus = [...prevSet];
        existingCat.aliases = [...new Set([...(existingCat.aliases || []), ...aliases])];
        existingCat.subgroups = [...new Set([...(existingCat.subgroups || []), ...subs])].sort((a, b) => a - b);
        for (const p of parents) {
          if (!existingCat.parents.some(ep => ep.id === p.id)) existingCat.parents.push(p);
        }
        for (const r of mergedRows) {
          if (!familiesBySku[r.sku]) familiesBySku[r.sku] = [];
          if (!familiesBySku[r.sku].includes(famId)) familiesBySku[r.sku].push(famId);
        }
        const allSkus = existingCat._mergedSkus.map(sku => ({ sku, e: exact[sku] })).filter(x => x.e);
        if (allSkus.length) {
          const reAgg = aggregateLocations(allSkus, mapIndex, departments, dept, finalLabel, stemRu);
          Object.assign(existingCat, reAgg);
        }
        continue;
      }
      const famAgg = aggregateLocations(rows, mapIndex, departments, dept, head, stemRu);
      const dTier = (conceptId && demandByConcept && demandByConcept[conceptId])
        || (demandByFamily && demandByFamily[`${dept}:${finalLabel.toLowerCase().replace(/ё/g, "е")}`])
        || (demandByFamily && demandByFamily[`${dept}:${headLow}`])
        || 0;
      categories.push({
        id: famId,
        kind: "family",
        label: finalLabel,
        role,
        ...(conceptId ? { conceptId } : {}),
        ...(dTier >= 1 && dTier <= 5 ? { demandTier: dTier } : {}),
        lowVolume: famAgg.count < 2,
        passport: { confidence, evidence: [...evidence] },
        aliases,
        dept,
        department: deptName,
        parents,
        subgroups: [...subs].sort((a, b) => a - b),
        _mergedSkus: rows.map(r => r.sku),
        ...famAgg,
      });
      for (const r of rows) {
        if (!familiesBySku[r.sku]) familiesBySku[r.sku] = [];
        if (!familiesBySku[r.sku].includes(famId)) familiesBySku[r.sku].push(famId);
      }
    }
    for (const c of categories) delete c._mergedSkus;
    return { categories, familiesBySku };
  }

  function parseTestRegistryJson(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error("Файл реестра не является корректным JSON"); }
    if (!data || typeof data !== "object") throw new Error("Некорректная структура реестра JSON");
    const locations = {};
    const signs = {};
    if (data.locations && typeof data.locations === "object") {
      for (const [k, v] of Object.entries(data.locations)) {
        if (!v || typeof v !== "object") continue;
        if (/^\d+:[A-Za-z0-9]+$/.test(k)) {
          const floor = v.floor === 1 || v.floor === 2 ? v.floor : null;
          locations[k] = {
            aisle: v.aisle,
            floor,
            label: typeof v.label === "string" ? v.label.trim() : "",
            ...(typeof v.guide === "string" ? { guide: v.guide.trim() } : {}),
            ...(v.access ? { access: v.access } : {}),
            ...(v.customerType ? { customerType: v.customerType } : {}),
            ...(v.anchor ? { anchor: v.anchor } : {}),
          };
        }
      }
    }
    if (data.signs && typeof data.signs === "object") {
      for (const [k, v] of Object.entries(data.signs)) {
        if (!v || typeof v !== "object") continue;
        if (/^[12]:\d+:\d+$/.test(k) && typeof v.officialName === "string" && v.officialName.trim()) {
          signs[k] = { officialName: v.officialName.trim() };
        }
      }
    }
    const locCount = Object.keys(locations).length;
    const signCount = Object.keys(signs).length;
    if (!locCount && !signCount) {
      throw new Error("В файле JSON не найдены разделы locations или signs");
    }
    return { schema: "test-registry-v1", locations, signs, locCount, signCount, loadedAt: new Date().toISOString() };
  }

  async function loadTestRegistry() {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(REGISTRY_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error || new Error("Ошибка чтения реестра из IndexedDB"));
      });
    } finally {
      db.close();
    }
  }

  async function saveTestRegistry(registry) {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(registry, REGISTRY_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Ошибка сохранения реестра в IndexedDB"));
        tx.onabort = () => reject(tx.error || new Error("Запись реестра в IndexedDB прервана"));
      });
    } finally {
      db.close();
    }
  }

  async function deleteTestRegistry() {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(REGISTRY_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Ошибка удаления реестра из IndexedDB"));
      });
    } finally {
      db.close();
    }
  }

  return {
    DB_NAME,
    STORE_NAME,
    RECORD_KEY,
    REGISTRY_KEY,
    SCHEMA,
    PARSER_VERSION,
    DEFAULT_DEPARTMENTS,
    parseXlsxCatalog,
    applyRegistryFloors,
    buildSyntheticCategories,
    parseTestRegistryJson,
    loadTestCatalog,
    saveTestCatalog,
    deleteTestCatalog,
    loadTestRegistry,
    saveTestRegistry,
    deleteTestRegistry,
  };
});
