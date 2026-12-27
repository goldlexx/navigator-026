/* Targeted Node tests for temporary ?test=1 XLSX parser, validation, privacy, and search integration. */
"use strict";
const assert = require("assert");
const zlib = require("zlib");
const TestCatalogXlsx = require("../site/test-catalog-xlsx.js");
const NavigatorSearchV95 = require("../site/search-v95.js");

const HEADERS = [
  "Магазин №", "Отдел", "Подотдел", "Артикул", "Наименование", "Гамма", "ТОП",
  "Адрес", "Вместимость", "Кол-во на адресе", "Теор.сток", "CPQ",
  "Тип адреса", "Тип аллеи", "Признак экспо", "Кол-во артикулов на адресе",
];

function xmlEsc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function colName(idx) {
  let s = "";
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, "utf8");
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const comp = zlib.deflateRawSync(raw);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    locals.push(local, comp);
    centrals.push(central);
    offset += local.length + comp.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

function buildXlsx(rows, opts = {}) {
  const shared = [];
  const sharedMap = new Map();
  const useInline = opts.useInline || false;
  const intern = s => {
    if (!sharedMap.has(s)) {
      sharedMap.set(s, shared.length);
      shared.push(s);
    }
    return sharedMap.get(s);
  };

  let sheetBody = "";
  rows.forEach((row, rIdx) => {
    const rn = rIdx + 1;
    let cells = "";
    row.forEach((val, cIdx) => {
      if (val === null || val === undefined) return;
      const ref = `${colName(cIdx)}${rn}`;
      if (typeof val === "object" && val.formula) {
        cells += `<c r="${ref}"><f>${xmlEsc(val.formula)}</f><v>0</v></c>`;
      } else if (typeof val === "object" && val.error) {
        cells += `<c r="${ref}" t="e"><v>${xmlEsc(val.error)}</v></c>`;
      } else if (typeof val === "boolean") {
        cells += `<c r="${ref}" t="b"><v>${val ? 1 : 0}</v></c>`;
      } else if (typeof val === "number") {
        cells += `<c r="${ref}"><v>${val}</v></c>`;
      } else {
        const str = String(val);
        if (useInline && cIdx === 4) {
          cells += `<c r="${ref}" t="inlineStr"><is><t>${xmlEsc(str)}</t></is></c>`;
        } else {
          cells += `<c r="${ref}" t="s"><v>${intern(str)}</v></c>`;
        }
      }
    });
    sheetBody += `<row r="${rn}">${cells}</row>`;
  });

  const ssXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}" uniqueCount="${shared.length}">` +
    shared.map(s => `<si><t>${xmlEsc(s)}</t></si>`).join("") +
    `</sst>`;
  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetBody}</sheetData></worksheet>`;
  const sheetsTag = opts.twoSheets
    ? `<sheet name="Sheet1" sheetId="1" r:id="rId1"/><sheet name="Sheet2" sheetId="2" r:id="rId2"/>`
    : `<sheet name="Sheet1" sheetId="1" r:id="rId1"/>`;
  const wbXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetsTag}</sheets></workbook>`;
  const relsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `</Relationships>`;

  const files = {
    "xl/workbook.xml": wbXml,
    "xl/_rels/workbook.xml.rels": relsXml,
    "xl/worksheets/sheet1.xml": sheetXml,
  };
  if (shared.length) files["xl/sharedStrings.xml"] = ssXml;
  return buildZip(files);
}

(async () => {
  // 1. Valid XLSX with sharedStrings + inlineStr, K, P, expo, PM podium, Z reserve, and theoretical stock
  const validRows = [
    ["Отчёт выгрузки тестовый"],
    HEADERS,
    [26, 5, 510, 81234567, "Ламинат Artens Дуб светлый 33 класс 8 мм", "A", "TOP1", "5-97-L1-K2", 40, 12, 50, 2, "K", "Обычная", false, 1],
    [26, 5, 510, 81234567, "Ламинат Artens Дуб светлый 33 класс 8 мм", "A", "TOP1", "5-P-L1-K1", 10, 0, 50, 2, "K", "Периферийная", false, 1],
    [26, 5, 510, 81234567, "Ламинат Artens Дуб светлый 33 класс 8 мм", "A", "TOP1", "5-103-L1-K1", 1, 1, 50, 2, "K", "Обычная", true, 1],
    [26, 1, 110, "81234568", "Клей плиточный Knauf Флизен 25 кг", "B", "TOP2", "1-12-R2-K1(A)", 30, 0, 10, 1, "K", "Обычная", false, 3],
    [26, 1, 110, "81234568", "Клей плиточный Knauf Флизен 25 кг", "B", "TOP2", "1-EM-R1-K1", 30, 5, 10, 1, "Z", "Склад", false, 1],
    [26, 4, 410, 81234570, "Перфоратор Makita HR2470 780 Вт", "A", "TOP3", "4-PM-L1-K1", 5, 2, 2, 1, "K", "Подиум", false, 1],
    [26, 7, 710, 81234569, "Смеситель для раковины Frap хром", "C", "", null, null, null, 0, null, "Z", "", null, null],
  ];
  // Fix subgroup for row 81234569
  validRows[validRows.length - 1][2] = 710;

  const buf = buildXlsx(validRows, { useInline: true });
  const rec = await TestCatalogXlsx.parseXlsxCatalog(new Uint8Array(buf));
  assert.strictEqual(rec.schema, "test-xlsx-v1");
  assert.strictEqual(rec.skuCount, 4);
  assert.strictEqual(rec.locatedCount, 3);
  assert.strictEqual(rec.rowCount, 7);
  assert(rec.loadedAt && !Number.isNaN(Date.parse(rec.loadedAt)));

  // Floor must never be fabricated from the demo map
  assert.deepStrictEqual(rec.catalog.exact["81234567"][2], [[97, null]]);
  assert.deepStrictEqual(rec.catalog.exact["81234568"][2], [[12, null]]);
  assert.deepStrictEqual(rec.catalog.exact["81234570"][2], [["PM", null]]);
  assert.deepStrictEqual(rec.catalog.exact["81234569"][2], []);
  assert.strictEqual(rec.catalog.mapIndex.locations["5:97"].floor, null);

  // Periphery + expo + privacy-safe stock tiers
  assert.deepStrictEqual(rec.catalog.periphery.bySku["81234567"], [{ zone: "5-P" }]);
  assert.strictEqual(rec.catalog.expo.bySku["81234567"].length, 1);
  assert.strictEqual(rec.catalog.expo.stockTierBySku["81234567"], 2);
  assert.strictEqual(rec.catalog.expo.stockTierBySku["81234568"], 2); // Z reserve > 0
  assert.strictEqual(rec.catalog.expo.stockTierBySku["81234569"], 0);
  assert.strictEqual(rec.catalog.expo.navigation["81234568"].staff, true);

  // Ensure Gamma / TOP / raw quantities never leak into parsed record
  const dumped = JSON.stringify(rec);
  assert(!dumped.includes("TOP1") && !dumped.includes("TOP2") && !dumped.includes("TOP3"));
  assert(!dumped.includes("Гамма") && !dumped.includes("CPQ"));

  // Connect parsed catalog to NavigatorSearchV95 and verify all search modes
  const d = rec.catalog;
  const eng = NavigatorSearchV95.create(
    d.categories, d.exact, d.subgroups, d.mapIndex, d.periphery, d.expo, null, null, [], null, null
  );
  assert.strictEqual(eng.search("81234567", 10).sku, "81234567");
  assert.strictEqual(eng.search("ламинат", 10).items[0].sku, "81234567");
  assert.strictEqual(eng.search("ламинат 33 класс", 10).items[0].sku, "81234567");
  assert.strictEqual(eng.search("ламин", 10).items[0].sku, "81234567");
  assert.strictEqual(eng.search("перфоратор макита", 10).items[0].sku, "81234570");
  assert.strictEqual(eng.search("смеситель", 10).items[0].sku, "81234569");
  assert(eng.search("knauf", 10).items.length > 0);
  assert(eng.search("кнауф", 10).items.length > 0);

  const kitchens = await TestCatalogXlsx.parseXlsxCatalog(new Uint8Array(buildXlsx([
    HEADERS,
    [26, 15, 1510, 99150001, "Модуль кухни", "", "", "15-C-03-K01(E/F/G)", 1, 1, 1, 1, "K", "Центральная", false, 1],
    [26, 15, 1510, 99150002, "Образец модуля кухни", "", "", "15-C-03-K01", 1, 1, 1, 1, "K", "Центральная", true, 1],
    [26, 15, 1510, 99150003, "Другой модуль кухни", "", "", "15-88-03-K01", 1, 1, 1, 1, "K", "Обычная", false, 1],
  ])));
  assert.strictEqual(kitchens.parserVersion, 8);
  assert.deepStrictEqual(kitchens.catalog.exact["99150001"][2], [["C", 2]]);
  assert.strictEqual(kitchens.catalog.expo.bySku["99150002"][0].key, "E:C:2");
  assert.deepStrictEqual(kitchens.catalog.exact["99150003"][2], [[88, null]]);

  // 2. Rejections
  const expectReject = async (input, pattern, label) => {
    await assert.rejects(
      () => TestCatalogXlsx.parseXlsxCatalog(input),
      pattern,
      label
    );
  };

  await expectReject(new Uint8Array(Buffer.from("not a zip")), /xlsx/i, "non-ZIP");
  await expectReject(new Uint8Array(buildXlsx([HEADERS], { twoSheets: true })), /один лист/i, "two sheets");
  await expectReject(new Uint8Array(buildXlsx([["Foo", "Bar"]])), /заголовк/i, "missing headers");
  await expectReject(
    new Uint8Array(buildXlsx([HEADERS, [99, 5, 510, 123, "X", "", "", "5-1-L1-K1", 1, 1, 1, 1, "K", "Обычная", false, 1]])),
    /другого магазина/i,
    "wrong store"
  );
  await expectReject(
    new Uint8Array(buildXlsx([HEADERS, [26, 5, 510, 123, { formula: "1+1" }, "", "", "5-1-L1-K1", 1, 1, 1, 1, "K", "Обычная", false, 1]])),
    /формул/i,
    "formula cell"
  );
  await expectReject(
    new Uint8Array(buildXlsx([HEADERS, [26, 5, 510, 123, { error: "#REF!" }, "", "", "5-1-L1-K1", 1, 1, 1, 1, "K", "Обычная", false, 1]])),
    /ошибку Excel/i,
    "error cell"
  );
  await expectReject(
    new Uint8Array(buildXlsx([
      HEADERS,
      [26, 5, 510, 123, "Товар А", "", "", "5-1-L1-K1", 1, 1, 1, 1, "K", "Обычная", false, 1],
      [26, 5, 510, 123, "Товар Б", "", "", "5-2-L1-K1", 1, 1, 1, 1, "K", "Обычная", false, 1],
    ])),
    /Конфликт/i,
    "SKU conflict"
  );
  await expectReject(new Uint8Array(buildXlsx([HEADERS])), /не содержит товаров/i, "empty catalog");

  console.log("PASS: XLSX parser, validation, privacy, and NavigatorSearchV95 integration");
})().catch(err => {
  console.error(err);
  process.exit(1);
});
