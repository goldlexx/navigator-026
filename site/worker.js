importScripts(
  "./vendor/minisearch/minisearch.umd.js",
  "./snowball-ru.js",
  "./query-parser.js?v=974-stage6",
  "./search-v95.js?v=974-stage6"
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

async function getAuthorizedRoutes() {
  if (authorizedRoutes) return authorizedRoutes;
  const response = await fetch("./version.json?v=974-stage6", {signal: AbortSignal.timeout(3800)});
  if (!response.ok) throw Error("Не удалось проверить версию маршрутов");
  const v = await response.json();
  if (v.planVersion !== PUBLIC_PLAN || !/^[a-f0-9]{64}$/.test(v.routeSha256)) throw Error("Несовместимая версия плана");
  const routeResponse = await fetch("./routes.json?v=974-stage6", {signal: AbortSignal.timeout(15000)});
  if (!routeResponse.ok) throw Error("Не удалось проверить маршруты плана");
  const buf = await routeResponse.arrayBuffer();
  const sum = await crypto.subtle.digest("SHA-256", buf);
  const hex = Array.from(new Uint8Array(sum), byte => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== v.routeSha256) throw Error("Таблица маршрутов обновляется. Повторите импорт");
  authorizedRoutes = JSON.parse(new TextDecoder().decode(buf));
  return authorizedRoutes;
}

async function update() {
  const ticket = operation;
  if (imported) return;
  const response = await fetch("./version.json?v=974-stage6", { signal: AbortSignal.timeout(3800) });
  if (!response.ok) throw new Error("Версия каталога недоступна");
  const version = await response.json();
  if (version.id === generation) {
    postMessage({ type: "online", date: version.date, generation: version.id });
    disconnected = false;
    return;
  }
  const snapshot = await fetch("./catalog.json?v=974-stage6", { signal: AbortSignal.timeout(15000) });
  if (!snapshot.ok) throw new Error("Каталог обновляется");
  const content = await snapshot.arrayBuffer();
  const sum = await crypto.subtle.digest("SHA-256", content);
  const hex = Array.from(new Uint8Array(sum), byte => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== version.sha256) throw new Error("Проверка каталога не прошла");
  const data = JSON.parse(new TextDecoder().decode(content));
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
  if (data.type === "clear-import") {
    operation++; imported = false; generation = undefined; engine = undefined; initialized = false;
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
        !pack.routes || !Object.keys(d.exact).length) throw Error("Нужен совместимый демонстрационный экспорт V9.7.4 (public-demo-v94-v2)");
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
refresh();
setInterval(refresh, 45000);
