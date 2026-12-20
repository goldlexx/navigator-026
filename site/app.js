import { StoreMap3DV92 } from "./map3d-v92.js";
import { StoreMapSvgV92 } from "./map-svg-v92.js";

const get = id => document.getElementById(id);
const query = get("query");
const list = get("suggestions");
const status = get("search-status");
const panel = get("result");
const clear = get("clear");
const image = get("floor-image");
const map3dHost = get("map-3d-host");
const mapSvgV9El = get("map-svg-v9");
const dateEl = get("catalog-date");
const webglNotice = get("webgl-notice");
const floorButtons = [...document.querySelectorAll("[data-floor]")];
const splitBtn = get("toggle-split");
new ResizeObserver(() => {
  document.body.style.setProperty("--result-height", `${panel.offsetHeight}px`);
}).observe(panel);
const photoDialog = get("photo-dialog");
const photoDialogBody = get("photo-dialog-body");
const photoDialogTitle = get("photo-dialog-title");

const worker = new Worker("./worker.js");
const svgV9 = new StoreMapSvgV92(mapSvgV9El, {
  onSelectDepartment: (dept, fl) => inspectDepartment(dept, fl),
  onSelectFloor: fl => setFloorMode(fl, true),
});

let map3d = null;
let webglAvailable = false;
let currentView = "3d-v9"; // "3d-v9" | "svg-v9"
let floorMode = 1; // 1 | 2 | "both"
let startPoint = "info_desk";
let stepFree = false;
let mapData = null;
let navigation = null;
const aisleSigns = {};
let selected = null;
let route = null;
let routeTicket = 0;
let choices = [];
let focused = -1;
let sequence = 0;
let timer;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null && text !== "") node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

function norm(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/g, " ")
    .trim();
}

function departmentFloors(dept) {
  return [1, 2].filter(fl => navigation?.floors[String(fl)]?.areas[String(dept)]);
}

function activeRenderer() {
  return currentView === "3d-v9" && map3d ? map3d : svgV9;
}

function syncFloorButtons() {
  floorButtons.forEach(btn => {
    btn.setAttribute("aria-pressed", Number(btn.dataset.floor) === floorMode);
  });
  splitBtn.setAttribute("aria-pressed", floorMode === "both");
}

function syncViewUI() {
  const in3d = currentView === "3d-v9" && Boolean(map3d);
  map3dHost.toggleAttribute("hidden", !in3d);
  mapSvgV9El.toggleAttribute("hidden", in3d || !navigation);
  syncFloorButtons();
}

function fallbackToSvg(reason = "Схема 2D") {
  webglAvailable = false;
  try { map3d?.setActive(false); } catch { /* ignore */ }
  currentView = "svg-v9";
  webglNotice.textContent = reason;
  webglNotice.hidden = false;
  if (navigation) {
    svgV9.setFloorMode(floorMode);
    syncTargetToRenderer(false);
    svgV9.setRoute(route);
  }
  syncViewUI();
}

function init3d() {
  if (new URLSearchParams(location.search).get("fallback") === "1") {
    fallbackToSvg("Схема 2D");
    return false;
  }
  try {
    map3dHost.hidden = false;
    map3d = new StoreMap3DV92(map3dHost, {
      onContextLost: () => fallbackToSvg("Схема 2D"),
      onSelectDepartment: (dept, fl) => inspectDepartment(dept, fl),
      onSelectFloor: fl => setFloorMode(fl, true),
    });
    map3d.mount(navigation, mapData.departments);
    webglAvailable = true;
    currentView = "3d-v9";
    webglNotice.hidden = true;
    map3d.setActive(true);
    syncViewUI();
    map3d.reset(false);
    return true;
  } catch {
    map3d?.dispose();
    map3d = null;
    map3dHost.replaceChildren();
    fallbackToSvg("Схема 2D");
    return false;
  }
}

function syncTargetToRenderer(animate = false) {
  if (!navigation) return;
  const targetDept =
    selected && !selected.textOnly && selected.floor && navigation.floors[String(selected.floor)]?.areas[String(selected.dept)]
      ? { dept: selected.dept, floor: selected.floor, approximate: Boolean(selected.approximate) }
      : null;

  if (currentView === "3d-v9" && map3d) {
    map3d.setSelectedDepartment(targetDept, animate);
  } else {
    svgV9.setSelectedDepartment(targetDept);
  }
}

function setFloorMode(mode, animate = true) {
  floorMode = mode === "both" ? "both" : Number(mode) === 2 ? 2 : 1;
  syncFloorButtons();
  if (!navigation) {
    const f = floorMode === "both" ? 1 : floorMode;
    image.src = `./plan/${f}.svg`;
    image.hidden = false;
    return;
  }
  if (currentView === "3d-v9" && map3d) {
    map3d.setFloorMode(floorMode, animate);
    if (route && floorMode !== "both" && route.destination?.floor === floorMode) {
      map3d.fitRoute(animate);
    }
  } else {
    svgV9.setFloorMode(floorMode);
  }
}

floorButtons.forEach(btn => {
  btn.onclick = () => setFloorMode(Number(btn.dataset.floor), true);
});
splitBtn.onclick = () => {
  if (floorMode === "both") {
    setFloorMode(selected?.floor || 1, true);
  } else {
    setFloorMode("both", true);
  }
};
get("zoom-in").onclick = () => activeRenderer()?.zoomBy(1.28);
get("zoom-out").onclick = () => activeRenderer()?.zoomBy(1 / 1.28);
get("map-reset").onclick = () => activeRenderer()?.reset(true);

get("photo-dialog-close").onclick = () => photoDialog.close();
photoDialog.addEventListener("click", e => {
  if (e.target === photoDialog) photoDialog.close();
});

function openPhotoDialog(url, title) {
  photoDialogTitle.textContent = title;
  const img = document.createElement("img");
  img.src = url;
  img.alt = title;
  photoDialogBody.replaceChildren(img);
  photoDialog.showModal();
}

function hideResultCard() {
  panel.hidden = true;
  panel.replaceChildren();
  document.body.classList.remove("has-result");
}

function clearSelectionAndRoute() {
  ++routeTicket;
  route = null;
  selected = null;
  hideResultCard();
  if (map3d) map3d.setRoute(null);
  svgV9.setRoute(null);
  syncTargetToRenderer(false);
}

async function fetchDepartmentRoute(target, autoFocus = true) {
  if (!navigation || !target?.floor || target.textOnly) return;
  const deptKey = `${target.dept}:${target.floor}`;
  if (!navigation.departmentDestinations?.[deptKey]) return;

  const ticket = ++routeTicket;
  const params = new URLSearchParams({
    version: navigation.version,
    department: target.dept,
    floor: target.floor,
    start: startPoint,
    stepFree: String(stepFree),
  });
  if (typeof target.aisle === "number") params.set("aisle", String(target.aisle));

  try {
    const resp = await demoRoute(params);
    const result = resp;
    if (ticket !== routeTicket) return;
    if (result.status !== "ROUTE_AVAILABLE") {
      route = null;
      if (map3d) map3d.setRoute(null);
      svgV9.setRoute(null);
      return;
    }
    route = result;
    const targetFl = result.destination.floor;
    const focusSingleFloor = autoFocus && floorMode !== "both";
    if (focusSingleFloor) floorMode = targetFl;
    if (currentView === "3d-v9" && map3d) {
      map3d.setRoute(result);
      if (focusSingleFloor) map3d.setFloorMode(targetFl, true);
    } else {
      svgV9.setRoute(result);
      if (focusSingleFloor) svgV9.setFloorMode(targetFl);
    }
    syncFloorButtons();
    updateRouteControlsInCard();
  } catch {
    if (ticket === routeTicket) {
      route = null;
      if (map3d) map3d.setRoute(null);
      svgV9.setRoute(null);
    }
  }
}

function updateRouteControlsInCard() {
  const slot = panel.querySelector(".v9-route-slot");
  if (!slot) return;
  slot.replaceChildren();
  if (!route || route.status !== "ROUTE_AVAILABLE" || !navigation) return;

  const box = el("div", "", "v9-route-options");
  const startRow = el("div", "", "v9-start-row");
  const select = document.createElement("select");
  select.id = "route-start";
  select.setAttribute("aria-label", "Откуда вы идёте");
  for (const st of navigation.starts) {
    const opt = el("option", st.label);
    opt.value = st.id;
    select.append(opt);
  }
  select.value = startPoint;
  select.onchange = () => {
    startPoint = select.value;
    if (selected) fetchDepartmentRoute(selected, false);
  };
  startRow.append(select);
  box.append(startRow);

  const toggles = el("div", "", "v9-route-toggles");
  if (route.floors.length > 1 || floorMode === "both") {
    const liftLabel = el("label", "", "v9-chip-toggle");
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.id = "step-free";
    chk.checked = stepFree;
    chk.onchange = () => {
      stepFree = chk.checked;
      if (selected) fetchDepartmentRoute(selected, false);
    };
    liftLabel.append(chk, el("span", "Через лифт"));
    toggles.append(liftLabel);
  }

  if (route.floors.length > 1) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "v9-transfer-btn";
    const isSplit = floorMode === "both";
    btn.textContent = isSplit ? `${route.destination.floor} этаж` : `Переход ${route.floors.join(" → ")}`;
    btn.onclick = () => {
      if (floorMode === "both") setFloorMode(route.destination.floor, true);
      else setFloorMode("both", true);
      updateRouteControlsInCard();
    };
    toggles.append(btn);
  }
  if (toggles.childNodes.length) box.append(toggles);
  slot.append(box);
}

function renderMinimalResultCard({ title, deptName, floor, aisle, officialName, photoUrl, note, places, onPickPlace, deptAisles }) {
  panel.replaceChildren();
  panel.hidden = false;
  document.body.classList.add("has-result");

  // 1. Top row: confirmed aisle pill (ONLY if confirmed) + close button
  const topRow = el("div", "", "v9-card-top");
  if (typeof aisle === "number") {
    topRow.append(el("span", `Аллея №${aisle}`, "v9-aisle-pill"));
  }
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "v9-icon-btn v9-card-close";
  closeBtn.setAttribute("aria-label", "Закрыть карточку");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "./icons.svg#close");
  svg.append(use);
  closeBtn.append(svg);
  closeBtn.onclick = () => {
    query.value = "";
    clear.hidden = true;
    clearSelectionAndRoute();
    activeRenderer()?.reset(true);
  };
  topRow.append(closeBtn);
  panel.append(topRow);

  // 2. Title (product or category or department)
  panel.append(el("h2", title, "v9-card-title"));

  // 3. Floor & Department line (never duplicate department name if title already equals department name)
  const subParts = [];
  if (floor) subParts.push(`${floor} этаж`);
  else subParts.push("Этаж уточняется");
  if (deptName && norm(deptName) !== norm(title)) {
    subParts.push(`Отдел «${deptName}»`);
  }
  panel.append(el("p", subParts.join(" · "), "v9-card-sub"));

  // 4. Official aisle name (ONLY if confirmed and differs from product/category title)
  if (officialName && norm(officialName) !== norm(title) && norm(officialName) !== norm(deptName)) {
    panel.append(el("p", officialName, "v9-card-official"));
  }

  // 5. Real aisle sign photo (ONLY if uploaded via admin — NO empty placeholder!)
  if (photoUrl) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "v9-card-photo-btn";
    const img = document.createElement("img");
    img.src = photoUrl;
    img.alt = `Указатель: ${floor} этаж, ${deptName}, аллея ${aisle}`;
    btn.append(img);
    btn.onclick = () => openPhotoDialog(photoUrl, `${floor} этаж · ${deptName} · Аллея №${aisle}${officialName ? " — " + officialName : ""}`);
    panel.append(btn);
  }

  // Compact honest note ONLY for special cases (podium, expo, dual-floor unknown, staff-assisted)
  if (note) {
    panel.append(el("p", note, "v9-card-note"));
  }

  // Confirmed aisle chips when inspecting a department directly
  if (deptAisles?.length) {
    const wrap = el("div", "", "v9-aisle-list");
    for (const a of deptAisles) {
      wrap.append(el("span", `№${a.aisle}`, "v9-aisle-chip"));
    }
    panel.append(wrap);
  }

  // Multiple location choices (ONLY when product exists in multiple places)
  if (places && places.length > 1) {
    const wrap = el("div", "", "v9-places");
    wrap.append(el("span", "Выберите место", "v9-places-label"));
    const pl = el("div", "", "v9-places-list");
    for (const p of places) {
      const chip = el("button", p.chipLabel, "v9-place-chip");
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(p.active));
      chip.onclick = () => onPickPlace(p.raw);
      pl.append(chip);
    }
    wrap.append(pl);
    panel.append(wrap);
  }

  // Ultra-compact route controls slot (start point, elevator toggle, inter-floor jump)
  panel.append(el("div", "", "v9-route-slot"));
  updateRouteControlsInCard();
}

function inspectDepartment(deptId, fl) {
  if (!navigation) return;
  const fdata = navigation.floors[String(fl)];
  const dept = fdata?.departments?.find(d => d.dept === Number(deptId));
  if (!dept) return;
  closeChoices();
  touchKeyboard.hide();
  status.hidden = true;
  query.value = "";
  clear.hidden = true;

  selected = {
    dept: dept.dept,
    deptName: dept.name,
    floor: fl,
    aisle: null,
    title: dept.name,
    kind: "Отдел",
    textOnly: false,
  };
  floorMode = fl;
  syncFloorButtons();
  renderMinimalResultCard({
    title: dept.shortName || dept.name,
    deptName: dept.name,
    floor: fl,
    aisle: null,
    officialName: "",
    photoUrl: null,
    note: "",
    deptAisles: dept.confirmedAisles || [],
  });
  syncTargetToRenderer(true);
  fetchDepartmentRoute(selected, true);
}

function destinationSet(item) {
  const deptName = mapData.departments[item.dept] || item.department || "";
  const levels = departmentFloors(item.dept);
  const out = [];

  for (const loc of [...(item.locations || []), ...(item.otherLocations || [])]) {
    const meta = mapData.locations[item.dept + ":" + loc.aisle] || {};
    const key = "K:" + loc.aisle + ":" + loc.floor;
    const staff = meta.access === "staff_assisted" || (item.navigation?.key === key && item.navigation.staff);
    const numeric = typeof loc.aisle === "number";
    const confirmedFloor = loc.floor || (levels.length === 1 && !["PM", "SZ"].includes(loc.aisle) ? levels[0] : null);
    const isPodium = ["PM", "SZ"].includes(loc.aisle);
    const note = [
      isPodium ? "Отдельный подиум. Уточните у сотрудника." : "",
      !confirmedFloor && levels.length > 1 ? "Товар в двухэтажном отделе — уточните этаж у сотрудника." : "",
      staff ? "Получение у сотрудника отдела." : "",
    ].filter(Boolean).join(" ");

    out.push({
      ...meta,
      ...loc,
      floor: confirmedFloor,
      key,
      dept: item.dept,
      deptName,
      metaLabel: numeric ? (meta.label || "") : "",
      chipLabel: (numeric ? `Аллея №${loc.aisle}` : meta.label || "Выкладка") + (confirmedFloor ? ` · ${confirmedFloor} эт.` : ""),
      textOnly: isPodium,
      approximate: Boolean(meta.anchor?.provisional),
      note,
    });
  }

  if (item.peripheryLocations?.length) {
    const singleFloor = levels.length === 1 ? levels[0] : null;
    out.push({
      chipLabel: "Периферия" + (singleFloor ? ` · ${singleFloor} эт.` : ""),
      key: "P:" + item.peripheryLocations[0].zone,
      dept: item.dept,
      deptName,
      floor: singleFloor,
      textOnly: false,
      note: singleFloor
        ? "Выкладка по периметру отдела. Уточните у сотрудника."
        : "Периферия двухэтажного отдела — уточните этаж у сотрудника.",
    });
  }

  for (const loc of item.expoLocations || []) {
    const meta = loc.aisle ? mapData.locations[item.dept + ":" + loc.aisle] : null;
    const confirmedFloor = loc.floor || (levels.length === 1 ? levels[0] : null);
    const numeric = Number.isInteger(loc.aisle);
    out.push({
      ...loc,
      floor: confirmedFloor,
      dept: item.dept,
      deptName,
      aisle: numeric ? loc.aisle : null,
      metaLabel: numeric ? (meta?.label || "") : "",
      chipLabel: (numeric ? `Образец · №${loc.aisle}` : "Экспозиция") + (confirmedFloor ? ` · ${confirmedFloor} эт.` : ""),
      textOnly: ["PM", "SZ"].includes(loc.aisle),
      note: "Образец на экспозиции. За товаром обратитесь к сотруднику.",
    });
  }

  const main = item.navigation?.key;
  if (main) out.sort((a, b) => Number(b.key === main) - Number(a.key === main));
  return out;
}

function show(item) {
  closeChoices();
  touchKeyboard.hide();
  status.hidden = true;
  const title = item.name || item.label;
  const deptName = mapData.departments[item.dept] || item.department || "";
  const places = destinationSet(item);

  if (!places.length) {
    clearSelectionAndRoute();
    renderMinimalResultCard({
      title,
      deptName,
      floor: null,
      aisle: null,
      officialName: "",
      photoUrl: null,
      note: "Расположение уточняется. Обратитесь к сотруднику отдела.",
    });
    return;
  }

  const selectPlace = place => {
    ++routeTicket;
    route = null;
    if (map3d) map3d.setRoute(null);
    svgV9.setRoute(null);

    selected = place;
    const numeric = typeof place.aisle === "number";
    const signKey = numeric && place.floor ? `${place.floor}:${place.dept}:${place.aisle}` : null;
    const signRecord = signKey ? aisleSigns[signKey] : null;
    const officialName = (signRecord?.officialName || place.metaLabel || "").trim();

    const hasDeptZone = Boolean(
      place.floor && !place.textOnly && navigation?.floors[String(place.floor)]?.areas[String(place.dept)]
    );
    const hasDeptRoute = hasDeptZone && Boolean(navigation?.departmentDestinations?.[`${place.dept}:${place.floor}`]);

    renderMinimalResultCard({
      title,
      deptName: place.deptName || deptName,
      floor: place.floor,
      aisle: numeric ? place.aisle : null,
      officialName,
      photoUrl: signRecord?.photoUrl || null,
      note: place.note || "",
      places: places.map(p => ({ chipLabel: p.chipLabel, active: p === place, raw: p })),
      onPickPlace: selectPlace,
    });

    if (hasDeptZone) {
      floorMode = place.floor;
      syncFloorButtons();
      syncTargetToRenderer(true);
      if (hasDeptRoute) {
        fetchDepartmentRoute(place, true);
      } else if (currentView === "3d-v9" && map3d) {
        map3d.setFloorMode(place.floor, true);
      } else {
        svgV9.setFloorMode(place.floor);
      }
    } else {
      syncTargetToRenderer(false);
    }
  };

  selectPlace(places[0]);
}

function closeChoices() {
  list.hidden = true;
  query.setAttribute("aria-expanded", "false");
  query.removeAttribute("aria-activedescendant");
  focused = -1;
}

function render(result) {
  list.replaceChildren();
  closeChoices();
  if (result.type === "exact") return show(result);
  choices = result.items || [];
  if (!choices.length) {
    clearSelectionAndRoute();
    status.textContent = result.type === "exact-not-found"
      ? "Артикул не найден"
      : "Ничего не найдено";
    status.hidden = false;
    return;
  }
  status.hidden = true;
  for (const [index, item] of choices.entries()) {
    const option = el("button", item.label || item.name, "option");
    option.type = "button";
    option.id = "option-" + index;
    option.tabIndex = -1;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.append(el("small", mapData.departments[item.dept] || item.department));
    option.onclick = () => choose(index);
    list.append(option);
  }
  list.hidden = false;
  query.setAttribute("aria-expanded", "true");
}

function choose(index) {
  const item = choices[index];
  if (!item) return;
  query.value = item.label || item.name;
  clear.hidden = false;
  show(item);
}

function request(immediate = false) {
  const id = ++sequence;
  clearTimeout(timer);
  closeChoices();
  status.hidden = true;
  const value = query.value.trim();
  clear.hidden = !value;
  if (!value) {
    clearSelectionAndRoute();
    if (navigation) activeRenderer()?.reset(true);
    return;
  }
  if (!mapData) {
    worker.postMessage({ type: "refresh" });
    return;
  }
  timer = setTimeout(() => worker.postMessage({ type: "search", id, query: value }), immediate ? 0 : 90);
}

function catalogDate(value) {
  dateEl.textContent = "Демонстрационный каталог загружен";
  dateEl.classList.remove("v9-catalog-alert");
}

const sceneRequest = fetch("./navigation.json").then(r => (r.ok ? r.json() : null)).catch(() => null);
const routeIndex = fetch("./routes.json").then(response => {
  if (!response.ok) throw new Error("Маршруты недоступны");
  return response.json();
}).catch(() => ({}));

async function demoRoute(params) {
  const values = ["department", "floor", "aisle", "start", "stepFree"].map(key => params.get(key) || "");
  const routes = await routeIndex;
  return routes[values.join(":")] || { status: "NO_VERIFIED_ROUTE" };
}

worker.onmessage = async ({ data }) => {
  if (data.type === "ready") {
    mapData = data.map;
    catalogDate(data.date);
    const scene = await sceneRequest;
    if (!navigation && scene && scene.planVersion === data.planVersion) {
      navigation = scene;
      svgV9.mount(navigation);
      image.hidden = true;
      init3d();
      for (const id of ["zoom-in", "zoom-out", "map-reset", "toggle-split"]) get(id).disabled = false;
      syncViewUI();
    }
    if (!navigation) {
      fallbackToSvg("План недоступен");
    }
    if (query.value.trim()) request(true);
  } else if (data.type === "online") {
    catalogDate(data.date);
  } else if (data.type === "offline") {
    if (!data.initialized) {
      dateEl.textContent = "Каталог недоступен";
      dateEl.classList.add("v9-catalog-alert");
    } else if (!dateEl.textContent.startsWith("Офлайн")) {
      dateEl.textContent = "Офлайн";
      dateEl.classList.add("v9-catalog-alert");
    }
  } else if (data.id === sequence) {
    render(data.result);
  }
};

query.addEventListener("input", () => request());
clear.onclick = () => {
  query.value = "";
  request();
  query.focus();
};
query.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    closeChoices();
    return;
  }
  if (list.hidden) return;
  if (e.key === "Enter") {
    e.preventDefault();
    choose(Math.max(0, focused));
  }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    focused = focused < 0 && e.key === "ArrowUp"
      ? choices.length - 1
      : (focused + (e.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
    Array.from(list.children).forEach((opt, i) => opt.setAttribute("aria-selected", i === focused));
    query.setAttribute("aria-activedescendant", list.children[focused].id);
    list.children[focused].scrollIntoView({ block: "nearest" });
  }
});

const toggleKeyboard = get("toggle-keyboard");
touchKeyboard.init(
  get("keyboard"),
  query,
  () => {
    if (!list.hidden) choose(Math.max(0, focused));
    else request(true);
  },
  () => toggleKeyboard.setAttribute("aria-expanded", "true"),
  () => toggleKeyboard.setAttribute("aria-expanded", "false")
);
toggleKeyboard.onclick = () => touchKeyboard.toggle();
syncViewUI();
