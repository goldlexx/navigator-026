importScripts(
  "./vendor/minisearch/minisearch.umd.js",
  "./snowball-ru.js",
  "./query-parser.js?v=989",
  "./buyer-naming.js?v=989",
  "./search-v95.js?v=989"
);

let engine;
let generation;
let refreshing;
let cachedServices = [];
let directionZones = {};
let initialized = false;
let disconnected = false;
let imported = false;
let operation = 0;
const PUBLIC_PLAN = "public-demo-v94-v2";
let authorizedRoutes;
let publishedRouteHash;
// TEMP TEST MODE (?test=1): isolated in-browser XLSX test catalog state.
const TEST_MODE = new URLSearchParams(self.location.search).get("test") === "1" && (() => {
  try {
    importScripts("./test-catalog-xlsx.js?v=989");
    if (typeof TestCatalogXlsx !== "undefined") return true;
  } catch { /* The demo catalog is still available. */ }
  postMessage({ type: "test-catalog-unavailable" });
  return false;
})();
let testCatalogActive = false;
let demoDepartments = null;
let genericLexicon = null;
let cachedTestRecord = null;
let cachedTestRegistry = null;
let defaultStoreRegistry = null;

async function getDefaultStoreRegistry() {
  if (defaultStoreRegistry) return defaultStoreRegistry;
  try {
    const resp = await fetch("./aisle-labels.json?v=989", { signal: AbortSignal.timeout(5000) });
    if (resp.ok) defaultStoreRegistry = await resp.json();
  } catch {
    defaultStoreRegistry = null;
  }
  return defaultStoreRegistry;
}

async function getGenericLexicon() {
  if (genericLexicon) return genericLexicon;
  try {
    const resp = await fetch("./lexicon-generic.json?v=989", { signal: AbortSignal.timeout(5000) });
    if (resp.ok) genericLexicon = await resp.json();
  } catch {
    genericLexicon = null;
  }
  return genericLexicon;
}

// Only bundled, verified public-plan polylines may be rendered on this plan.
// Array order (especially route vertices and walking legs) matters; object key order does not.
function sameJSON(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object" ||
      Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && sameJSON(a[key], b[key]));
}

async function getVersion() {
  const response = await fetch("./version.json?v=989", {cache: "no-store", signal: AbortSignal.timeout(3800)});
  if (!response.ok) throw Error("Версия каталога недоступна");
  return response.json();
}

async function getAuthorizedRoutes(v) {
  if (!v) v = await getVersion();
  if (v.planVersion !== PUBLIC_PLAN || !/^[a-f0-9]{64}$/.test(v.routeSha256)) throw Error("Несовместимая версия плана");
  if (authorizedRoutes?.hash === v.routeSha256) return authorizedRoutes.routes;
  const routeResponse = await fetch("./routes.json?v=989&sha256=" + v.routeSha256, {
    cache: "no-store", signal: AbortSignal.timeout(15000)
  });
  if (!routeResponse.ok) throw Error("Не удалось проверить маршруты плана");
  const buf = await routeResponse.arrayBuffer();
  const sum = await crypto.subtle.digest("SHA-256", buf);
  const hex = Array.from(new Uint8Array(sum), byte => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== v.routeSha256) throw Error("Таблица маршрутов обновляется. Повторите импорт");
  const routes = JSON.parse(new TextDecoder().decode(buf));
  authorizedRoutes = {hash: v.routeSha256, routes};
  return routes;
}

async function update() {
  const ticket = operation;
  const version = await getVersion();
  if (publishedRouteHash !== version.routeSha256) {
    const routes = await getAuthorizedRoutes(version);
    publishedRouteHash = version.routeSha256;
    postMessage({type: "routes", routes});
  }
  if (ticket !== operation || imported) return;
  if (version.id === generation) {
    postMessage({ type: "online", date: version.date, generation: version.id });
    disconnected = false;
    return;
  }
  const snapshot = await fetch("./catalog.json?v=989", { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!snapshot.ok) throw new Error("Каталог обновляется");
  const content = await snapshot.arrayBuffer();
  const sum = await crypto.subtle.digest("SHA-256", content);
  const hex = Array.from(new Uint8Array(sum), byte => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== version.sha256) throw new Error("Проверка каталога не прошла");
  const data = JSON.parse(new TextDecoder().decode(content));
  demoDepartments = data.mapIndex?.departments || demoDepartments;
  if (ticket !== operation || imported) return;
  engine = NavigatorSearchV95.create(
    data.categories,
    data.exact,
    data.subgroups,
    data.mapIndex,
    data.periphery,
    data.expo,
    data.lexicon,
    data.lexiconV95 || null,
    cachedServices,
    data.searchFamilyBySku || null,
    data.familiesBySku || null
  );
  engine.setServices(cachedServices, directionZones);
  generation = version.id;
  initialized = true;
  disconnected = false;
  postMessage({ type: "ready", date: version.date, planVersion: version.planVersion, generation: version.id, mode: "demo", signs: {}, map: data.mapIndex });
}

function refresh() {
  if (!refreshing) {
    refreshing = update().catch(() => {
      if (!disconnected) postMessage({ type: "offline", initialized });
      disconnected = true;
    }).finally(() => { refreshing = null; });
  }
}

onmessage = ({ data }) => {
  if (data.type === "import") { importDemo(data.file); return; }
  // TEMP TEST MODE (?test=1)
  if (TEST_MODE && data.type === "import-test-xlsx") { importTestXlsx(data.file); return; }
  if (TEST_MODE && data.type === "clear-test-xlsx") { clearTestXlsx(); return; }
  if (TEST_MODE && data.type === "import-test-registry") { importTestRegistry(data.file); return; }
  if (TEST_MODE && data.type === "clear-test-registry") { clearTestRegistry(); return; }
  if (data.type === "clear-import") {
    operation++; imported = false; testCatalogActive = false; generation = undefined; engine = undefined; initialized = false;
    Promise.resolve(refreshing).then(refresh); return;
  }
  if (data.type === "refresh") return refresh();
  if (data.type === "services") {
    cachedServices = Array.isArray(data.services) ? data.services : [];
    directionZones = data.directionZones || {};
    if (engine) engine.setServices(cachedServices, directionZones);
    return;
  }
  if (!engine) return;
  const result = engine.search(data.query, 200);
  postMessage({ type: "result", id: data.id, result });
};

async function importDemo(file) {
  const ticket = ++operation;
  try {
    if (!file || file.size > 32000000) throw Error("Размер файла превышает 32 МБ");
    const pack = JSON.parse(await file.text());
    const d = pack.catalog;
    if (pack.format !== "Navigator026Catalog-1" || pack.planVersion !== PUBLIC_PLAN ||
        !Array.isArray(d?.categories) || !d.exact || !d.mapIndex?.departments || !d.mapIndex.locations ||
        !pack.routes || !Object.keys(d.exact).length) throw Error("Нужен совместимый демонстрационный экспорт с планом public-demo-v94-v2");
    const checkedRoutes = await getAuthorizedRoutes();
    if (ticket !== operation) return;
    if (!sameJSON(checkedRoutes, pack.routes)) throw Error("Маршруты файла не соответствуют геометрии публичного плана");
    const next = NavigatorSearchV95.create(d.categories,d.exact,d.subgroups,d.mapIndex,d.periphery,d.expo,d.lexicon,d.lexiconV95 || null,cachedServices,d.searchFamilyBySku || null,d.familiesBySku || null);
    next.setServices(cachedServices,directionZones);
    if (ticket !== operation) return;
    imported = true; engine = next; generation = "import-" + ticket; initialized = true; disconnected = false;
    postMessage({type:"ready",date:null,planVersion:PUBLIC_PLAN,generation,mode:"import",map:d.mapIndex,routes:checkedRoutes,signs:{}});
  } catch (error) {
    if (ticket === operation) postMessage({type:"catalog-error",message:error instanceof SyntaxError ? "Файл не удалось прочитать" : error.message});
  }
}
// TEMP TEST MODE (?test=1): build search engine from parsed XLSX record, persist in IndexedDB, and activate.
function mergeTestMapIndex(baseMapIndex, registry) {
  const departments = { ...(baseMapIndex?.departments || {}) };
  const locations = { ...(baseMapIndex?.locations || {}) };
  if (registry?.locations) {
    for (const [k, v] of Object.entries(registry.locations)) {
      if (locations[k]) {
        locations[k] = { ...locations[k], ...v, testImported: true, floor: v.floor ?? locations[k].floor ?? null };
      } else {
        locations[k] = { ...v, registryOnly: true };
      }
    }
  }
  return { departments, locations };
}

function buildTestEngine(record, lexData, registry) {
  const d = record && record.catalog;
  if (!record || record.schema !== "test-xlsx-v1" || !d?.exact || !d?.mapIndex?.departments || !Object.keys(d.exact).length) {
    throw new Error("Некорректные данные тестового каталога");
  }
  const mergedMapIndex = mergeTestMapIndex(d.mapIndex, registry);
  if (typeof TestCatalogXlsx.applyRegistryFloors === "function") {
    TestCatalogXlsx.applyRegistryFloors(d.exact, mergedMapIndex, registry, d.expo);
  }
  const syn = TestCatalogXlsx.buildSyntheticCategories(
    d.exact, d.subgroups || {}, mergedMapIndex, d.periphery || null, d.expo || null, lexData
  );
  const cats = syn.categories;
  const familiesBySku = syn.familiesBySku;
  const next = NavigatorSearchV95.create(
    cats,
    d.exact,
    d.subgroups || {},
    mergedMapIndex,
    d.periphery || null,
    d.expo || null,
    null,
    lexData || null,
    cachedServices,
    null,
    familiesBySku
  );
  next.setServices(cachedServices, directionZones);
  return { engine: next, mapIndex: mergedMapIndex };
}

function activateTestRecord(record, ticket, prebuilt, registry) {
  const built = prebuilt || buildTestEngine(record, genericLexicon, registry);
  imported = true;
  testCatalogActive = true;
  cachedTestRecord = record;
  cachedTestRegistry = registry || null;
  engine = built.engine;
  generation = "test-xlsx-" + record.loadedAt + "-" + ticket + (registry?.loadedAt ? "-" + registry.loadedAt : "");
  initialized = true;
  disconnected = false;
  postMessage({
    type: "ready",
    date: record.loadedAt,
    loadedAt: record.loadedAt,
    skuCount: record.skuCount,
    locatedCount: record.locatedCount,
    rowCount: record.rowCount,
    fileName: record.fileName,
    staleParser: (record.parserVersion || 1) < (TestCatalogXlsx.PARSER_VERSION),
    registryLoaded: Boolean(registry),
    registryLocCount: registry?.locCount || 0,
    registrySignCount: registry?.signCount || 0,
    planVersion: PUBLIC_PLAN,
    generation,
    mode: "test-xlsx",
    map: built.mapIndex,
    signs: registry?.signs || {},
  });
}

async function restoreTestCatalog() {
  const ticket = operation;
  try {
    const [saved, customReg, defReg, lex] = await Promise.all([
      TestCatalogXlsx.loadTestCatalog(),
      TestCatalogXlsx.loadTestRegistry().catch(() => null),
      getDefaultStoreRegistry(),
      getGenericLexicon(),
    ]);
    const reg = customReg || defReg;
    if (ticket !== operation) return;
    cachedTestRegistry = reg || null;
    if (saved && saved.schema === "test-xlsx-v1" && saved.catalog?.exact && Object.keys(saved.catalog.exact).length) {
      const built = buildTestEngine(saved, lex, reg);
      activateTestRecord(saved, ticket, built, reg);
      return;
    }
  } catch {
    // Fallback safely to demo catalog if IndexedDB is unavailable or corrupt.
  }
  if (ticket === operation && !testCatalogActive) refresh();
}

async function importTestXlsx(file) {
  const ticket = ++operation;
  try {
    postMessage({ type: "test-catalog-progress", message: "Читаем и проверяем XLSX…" });
    const [record, lex, customReg, defReg] = await Promise.all([
      TestCatalogXlsx.parseXlsxCatalog(file, demoDepartments || TestCatalogXlsx.DEFAULT_DEPARTMENTS),
      getGenericLexicon(),
      TestCatalogXlsx.loadTestRegistry().catch(() => cachedTestRegistry),
      getDefaultStoreRegistry(),
    ]);
    const reg = customReg || defReg;
    if (ticket !== operation) return;
    // Build index before writing to IndexedDB so invalid/unindexable data never overwrites a working catalog.
    const built = buildTestEngine(record, lex, reg);
    if (ticket !== operation) return;
    await TestCatalogXlsx.saveTestCatalog(record);
    if (ticket !== operation) return;
    activateTestRecord(record, ticket, built, reg);
  } catch (error) {
    if (ticket === operation) {
      postMessage({
        type: "test-catalog-error",
        message: error && error.message ? error.message : "Не удалось импортировать XLSX",
      });
    }
  }
}

async function importTestRegistry(file) {
  const ticket = ++operation;
  try {
    if (!file || file.size > 8_000_000) throw new Error("Размер файла реестра превышает 8 МБ");
    const reg = TestCatalogXlsx.parseTestRegistryJson(await file.text());
    if (ticket !== operation) return;
    await TestCatalogXlsx.saveTestRegistry(reg);
    cachedTestRegistry = reg;
    if (cachedTestRecord) {
      const lex = await getGenericLexicon();
      const built = buildTestEngine(cachedTestRecord, lex, reg);
      activateTestRecord(cachedTestRecord, ticket, built, reg);
    } else {
      postMessage({
        type: "test-catalog-progress",
        message: `Реестр сохранён локально (${reg.locCount} адресов, ${reg.signCount} указателей). Загрузите XLSX.`,
      });
    }
  } catch (error) {
    if (ticket === operation) {
      postMessage({
        type: "test-catalog-error",
        message: error && error.message ? error.message : "Не удалось загрузить реестр JSON",
      });
    }
  }
}

async function clearTestRegistry() {
  const ticket = ++operation;
  try { await TestCatalogXlsx.deleteTestRegistry(); } catch {}
  cachedTestRegistry = null;
  if (ticket !== operation) return;
  if (cachedTestRecord) {
    const lex = await getGenericLexicon();
    const built = buildTestEngine(cachedTestRecord, lex, null);
    activateTestRecord(cachedTestRecord, ticket, built, null);
  }
}

async function clearTestXlsx() {
  const ticket = ++operation;
  try {
    await TestCatalogXlsx.deleteTestCatalog();
  } catch {
    // Proceed to revert runtime state even if IndexedDB deletion fails.
  }
  if (ticket !== operation) return;
  imported = false;
  testCatalogActive = false;
  cachedTestRecord = null;
  generation = undefined;
  engine = undefined;
  initialized = false;
  Promise.resolve(refreshing).then(refresh);
}

if (TEST_MODE) restoreTestCatalog();
else refresh();
setInterval(refresh, 45000);
