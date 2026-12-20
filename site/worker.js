const normalize = value => String(value).toLowerCase().replaceAll("ё", "е").trim();
let catalog;
let loading;

function refresh() {
  if (loading) return loading;
  loading = fetch("./catalog.json")
    .then(response => {
      if (!response.ok) throw new Error("Демонстрационный каталог недоступен");
      return response.json();
    })
    .then(data => {
      catalog = data;
      postMessage({type: "ready", planVersion: "demo-v92", map: data.map});
    })
    .catch(() => postMessage({type: "offline", initialized: false}))
    .finally(() => { loading = null; });
  return loading;
}

onmessage = ({ data }) => {
  if (data.type === "refresh") return refresh();
  if (data.type !== "search" || !catalog) return;

  const query = normalize(data.query);
  let result;
  if (/^\d+$/.test(query)) {
    const item = catalog.items.find(entry => entry.sku === query);
    result = item ? { ...item, type: "exact" } : { type: "exact-not-found" };
  } else {
    const tokens = query.split(/\s+/);
    const matches = text => tokens.every(token => normalize(text).includes(token));
    const exactNames = catalog.items.filter(item => matches(item.name));
    const matching = new Set([
      ...exactNames,
      ...catalog.items.filter(item => matches([item.name, ...item.terms].join(" "))),
    ]);
    result = { type: "suggestions", items: [...matching].slice(0, 8) };
  }
  postMessage({type: "result", id: data.id, result});
};

refresh();
