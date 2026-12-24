async function getJSON(path) {
  const response = await fetch(path, {signal: AbortSignal.timeout(3800)});
  if (!response.ok) { const error = new Error("Данные навигации недоступны"); error.status = response.status; throw error; }
  return response.json();
}
export const getNavigation = () => getJSON("./navigation.json?v=974-test3");
export const getSigns = async () => ({ signs: {} });
let cachedRoutes, importedRoutes;
// TEMP TEST MODE (?test=1): never invent unverified aisle geometry; fall back to confirmed department approach.
let testXlsxMode = false;
export function catalogChanged(data) {
  importedRoutes = data.mode === "import" ? data.routes : null;
  testXlsxMode = data.mode === "test-xlsx";
}
export async function getRoute(params) {
  const routes = importedRoutes || (cachedRoutes ||= await getJSON("./routes.json?v=974-test3"));
  const keys = ["service","department","floor","aisle","start","stepFree"];
  const values = keys.map(k => params.get(k) || "");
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
