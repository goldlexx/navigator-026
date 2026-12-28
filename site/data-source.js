async function getJSON(path) {
  const response = await fetch(path, {cache: "no-store", signal: AbortSignal.timeout(3800)});
  if (!response.ok) { const error = new Error("Данные навигации недоступны"); error.status = response.status; throw error; }
  return response.json();
}
export const getNavigation = () => getJSON("./navigation.json?v=991");
export const getSigns = async () => ({ signs: {} });
let publishedRoutes;
export function routesChanged(routes) {
  publishedRoutes = routes;
}
// TEMP TEST MODE (?test=1): never invent unverified aisle geometry; fall back to confirmed department approach.
let testXlsxMode = false;
export function catalogChanged(data) {
  testXlsxMode = data.mode === "test-xlsx";
}
export async function getRoute(params) {
  const routes = publishedRoutes;
  if (!routes) throw new Error("Маршруты загружаются");
  const keys = ["service","department","floor","aisle","start","stepFree"];
  const values = keys.map(k => params.get(k) || "");
  if (!values[0] && values[1] === "15" && values[2] === "2" && values[3] === "C") {
    return routes[JSON.stringify(values)] || {status:"ROUTE_UNAVAILABLE"};
  }
  if (testXlsxMode && !values[0] && values[3]) {
    const requestedAisle = Number(values[3]);
    values[3] = "";
    const fallback = routes[JSON.stringify(values)];
    if (fallback) return {...fallback, precision:"department", requestedAisle};
    return {status:"ROUTE_UNAVAILABLE"};
  }
  const exact = routes[JSON.stringify(values)];
  if (exact) return exact;
  if (!values[0] && values[3]) {
    const requestedAisle = Number(values[3]); values[3] = "";
    const fallback = routes[JSON.stringify(values)];
    if (fallback) return {...fallback, precision:"department", requestedAisle};
  }
  return {status:"ROUTE_UNAVAILABLE"};
}
