importScripts("./search.js", "./buyer-search.js");

const PLAN = "demo-v94";
let current;
let generation = 0;
const demo = fetch("./catalog.json").then(response => {
  if (!response.ok) throw new Error("Демонстрационный каталог недоступен");
  return response.json();
});

function publish(state) {
  current = state;
  postMessage({
    type: "ready", planVersion: PLAN, mode: state.mode,
    map: state.map, routes: state.routes, signs: state.signs,
  });
}

function demoSearch(query, items) {
  const q = NavigatorSearch.norm(query);
  const sku = String(query).replace(/[\s\-‐‑–]/g, "");
  if (/^\d+$/.test(sku)) {
    const item = items.find(entry => entry.sku === sku);
    return item ? { ...item, type: "exact" } : { type: "exact-not-found" };
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  const match = text => tokens.every(part => NavigatorSearch.norm(text).includes(part));
  const candidates = [
    ...items.filter(item => match(item.name)),
    ...items.filter(item => match([item.name, ...item.terms].join(" "))),
  ];
  return { type: "suggestions", items: [...new Set(candidates)] };
}

async function changeCatalog(message) {
  const ticket = ++generation;
  try {
    if (message.type !== "import") {
      const data = await demo;
      if (ticket === generation) publish({ ...data, mode: "demo" });
      return;
    }
    const file = message.file;
    if (!file || file.size > 32_000_000) throw new Error("Размер файла превышает 32 МБ");
    const pack = JSON.parse(await file.text());
    if (pack.format !== "Navigator026Catalog-1" || pack.planVersion !== PLAN ||
        !Array.isArray(pack.catalog?.categories) || !pack.catalog.exact || !pack.catalog.mapIndex?.departments ||
        !pack.catalog.mapIndex.locations || !pack.routes || !pack.zoneByAisle || !pack.signs ||
        Object.keys(pack.catalog.exact).length < 1) {
      throw new Error("Нужен совместимый файл экспорта Navigator 026 V9.4");
    }
    const d = pack.catalog;
    const engine = NavigatorSearch.create(d.categories, d.exact, d.subgroups, d.mapIndex,
      d.periphery, d.expo, d.lexicon);
    if (ticket !== generation) return;
    publish({
      mode: "import", engine, routes: pack.routes,
      map: { ...d.mapIndex, zoneByAisle: pack.zoneByAisle },
      signs: Object.fromEntries(Object.entries(pack.signs).map(([key, item]) =>
        [key, { officialName: typeof item.officialName === "string" ? item.officialName.slice(0, 160) : "" }])),
    });
  } catch (error) {
    if (ticket === generation && message.type === "import") postMessage({
      type: "catalog-error", message: error instanceof SyntaxError
        ? "Файл не удалось прочитать. Выберите экспорт Navigator 026 V9.4."
        : error.message,
    });
    else if (ticket === generation) postMessage({type: "offline", initialized: Boolean(current)});
  }
}

onmessage = ({ data }) => {
  if (data.type === "refresh" && current) return;
  if (["import", "clear-import", "refresh"].includes(data.type)) return changeCatalog(data);
  if (data.type !== "search" || !current) return;
  const { engine, map, items } = current;
  try {
    const result = engine ? BuyerSearch.run(engine, data.query, map.departments) : demoSearch(data.query, items);
    postMessage({type: "result", id: data.id, result});
  } catch {
    postMessage({type: "catalog-error", message: "Структура каталога повреждена. Откройте свежий экспорт."});
  }
};

changeCatalog({ type: "refresh" });
