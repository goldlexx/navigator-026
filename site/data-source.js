async function getJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Данные навигации недоступны");
  return response.json();
}

export const getNavigation = () => getJSON("./navigation.json");
export const getSigns = async () => ({ signs: {} });
const demoRoutes = getJSON("./routes.json").catch(() => ({}));
let importedRoutes;

export function catalogChanged(data) {
  importedRoutes = data.mode === "import" ? data.routes : null;
}

export async function getRoute(params) {
  const routes = importedRoutes || await demoRoutes;
  const service = params.get("service");
  const parts = service ? ["service", "start", "stepFree"] : ["department", "floor", "aisle", "start", "stepFree"];
  const key = parts.map(name => params.get(name) || "").join(":");
  const fallback = parts.filter(name => name !== "aisle").map(name => params.get(name) || "");
  if (!service) fallback.splice(2, 0, "");
  return routes[key] || routes[fallback.join(":")] || { status: "NO_VERIFIED_ROUTE" };
}
