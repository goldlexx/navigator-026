import { StoreMap3DV94 } from "./map3d-v94.js";
import { StoreMapSvgV94 } from "./map-svg-v94.js";
import { getNavigation, getRoute, getSigns, catalogChanged } from "./data-source.js";

const get = id => document.getElementById(id);
const query = get("query");
const list = get("suggestions");
const moreResults = get("more-results");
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
const splitDivider = get("split-divider");
const splitBridge = get("split-bridge");
const photoDialog = get("photo-dialog");
const photoDialogBody = get("photo-dialog-body");
const photoDialogTitle = get("photo-dialog-title");

new ResizeObserver(() => {
  document.body.style.setProperty("--result-height", `${panel.offsetHeight}px`);
  map3d?.onLayoutChanged?.();
}).observe(panel);

const worker = new Worker("./worker.js");
const svgV9 = new StoreMapSvgV94(mapSvgV9El, {
  onSelectDepartment: (dept, fl, zone) => inspectDepartment(dept, fl, zone),
  onSelectService: service => handleServicePick(service),
  onSelectFloor: fl => setFloorMode(fl, true),
});

let map3d = null;
let currentView = "3d-v9"; // "3d-v9" | "svg-v9"
let floorMode = 1; // 1 | 2 | "both"
let startPoint = "info_desk";
let stepFree = false;
let mapData = null;
let navigation = null;
let aisleSigns = {};
let selected = null;
let route = null;
let routeTicket = 0;
let choices = [];
let focused = -1;
let sequence = 0;
let timer;
let idleTimer;

const IDLE_SECONDS = (() => {
  try {
    const raw = new URLSearchParams(location.search).get("idle");
    if (raw === null) return 90;
    const val = Number(raw);
    return Number.isFinite(val) && val >= 0 ? val : 90;
  } catch {
    return 90;
  }
})();

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null && text !== "") node.textContent = String(text);
  if (className) node.className = className;
  return node;
}

function makeIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `./icons.svg#${name}`);
  svg.append(use);
  return svg;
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

function resetKioskSession() {
  if (photoDialog.open) photoDialog.close();
  const catDialog = get("catalog-dialog");
  if (catDialog?.open) catDialog.close();
  touchKeyboard.hide();
  closeChoices();
  status.hidden = true;
  if (!query.value && !selected && !route && floorMode === 1 && startPoint === "info_desk" && !stepFree) {
    return;
  }
  query.value = "";
  clear.hidden = true;
  startPoint = "info_desk";
  stepFree = false;
  clearSelectionAndRoute();
  if (navigation) {
    setFloorMode(1, false);
    activeRenderer()?.reset(true);
  }
}

function bumpIdleTimer() {
  if (!IDLE_SECONDS) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(resetKioskSession, IDLE_SECONDS * 1000);
}

for (const evt of ["pointerdown", "keydown", "input", "wheel", "touchstart"]) {
  document.addEventListener(evt, bumpIdleTimer, { passive: true, capture: true });
}
bumpIdleTimer();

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
  if (!in3d || floorMode !== "both") {
    if (splitDivider) splitDivider.hidden = true;
    if (splitBridge) splitBridge.hidden = true;
  }
  syncFloorButtons();
}

function fallbackToSvg(reason = "Схема 2D") {
  try { map3d?.setActive(false); } catch { /* ignore */ }
  currentView = "svg-v9";
  webglNotice.textContent = reason;
  webglNotice.hidden = false;
  if (splitDivider) splitDivider.hidden = true;
  if (splitBridge) splitBridge.hidden = true;
  if (navigation) {
    svgV9.setFloorMode(floorMode);
    syncTargetToRenderer(false);
    svgV9.setRoute(route);
  }
  syncViewUI();
}

function handleServicePick(serviceId) {
  const svc = navigation?.services?.find(item => item.id === serviceId);
  if (svc) showService(svc);
}

function init3d() {
  if (new URLSearchParams(location.search).get("fallback") === "1") {
    fallbackToSvg("Схема 2D");
    return false;
  }
  try {
    map3dHost.hidden = false;
    map3d = new StoreMap3DV94(map3dHost, {
      onContextLost: () => fallbackToSvg("Схема 2D"),
      onSelectDepartment: (dept, fl, zone) => inspectDepartment(dept, fl, zone),
      onSelectService: service => handleServicePick(service),
      onSelectFloor: fl => setFloorMode(fl, true),
    });
    map3d.mount(navigation, mapData.departments);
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
  let targetDept = null;
  if (selected?.feature && !selected?.dept) {
    targetDept = { service: selected.service, feature: selected.feature, floor: selected.floor };
  } else if (selected?.service && !selected.infoOnly) {
    targetDept = { service: selected.service, feature: selected.feature, floor: selected.floor };
  } else if (selected?.zone && !selected.textOnly) {
    targetDept = { dept: selected.dept, floor: selected.floor, zone: selected.zone, approximate: Boolean(selected.approximate) };
  } else if (selected?.dept && selected?.floor && !selected.textOnly) {
    targetDept = { dept: selected.dept, floor: selected.floor, zone: selected.zone || null, approximate: Boolean(selected.approximate) };
  }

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
  updateRouteControlsInCard();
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
  map3d?.onLayoutChanged?.();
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

async function fetchDepartmentRoute(target, followStart = true) {
  if (!navigation || !target?.floor || target.textOnly || target.infoOnly) return;
  if (target.unconfirmedSecondaryZone) return;
  const deptTarget = target.deptLink || target;
  if (!target.service && !navigation.departmentDestinations?.[`${deptTarget.dept}:${deptTarget.floor}`]) return;
  if (target.deptLink && !navigation.departmentDestinations?.[`${target.deptLink.dept}:${target.deptLink.floor}`]) return;

  const ticket = ++routeTicket;
  const floorAtRequest = floorMode;
  const params = new URLSearchParams({ version: navigation.version, start: startPoint, stepFree: String(stepFree) });
  if (target.service && !target.deptLink) {
    params.set("service", target.service);
  } else {
    params.set("department", deptTarget.dept);
    params.set("floor", deptTarget.floor);
    if (!target.deptLink && Number.isInteger(target.aisle)) params.set("aisle", target.aisle);
  }

  let result;
  try {
    result = await getRoute(params);
  } catch {
    result = null;
  }
  if (ticket !== routeTicket) return;
  route = result?.status === "ROUTE_AVAILABLE" ? result : null;
  activeRenderer().setRoute(route);
  // Active navigation defaults to showing the current leg on the starting floor (never hides leg 1)
  if (route && followStart && floorMode === floorAtRequest && floorMode !== "both") {
    const origin = navigation.starts.find(start => start.id === startPoint)?.floor;
    setFloorMode(origin || route.floors[0] || target.floor);
  }
  updateRouteControlsInCard();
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
    if (selected) fetchDepartmentRoute(selected, true);
  };
  startRow.append(select);
  box.append(startRow);

  if (route.alreadyNear) {
    box.append(el("p", "Вы уже рядом с ориентиром", "v9-transition-badge"));
    slot.append(box);
    return;
  }

  const isMultiFloor = route.floors.length > 1;
  if (isMultiFloor) {
    const transition = route.segments.find(segment => segment.toFloor);
    const isLift = transition?.kind === "elevator";
    const dest = route.destination.floor;
    let badgeText;
    if (isLift && stepFree) {
      badgeText = `На ${dest} этаж: только лифт (без траволаторов)`;
    } else if (isLift && route.elevatorIsShortest) {
      badgeText = `На ${dest} этаж: лифт (кратчайший путь)`;
    } else if (isLift) {
      badgeText = `На ${dest} этаж: лифт`;
    } else {
      badgeText = `На ${dest} этаж: траволатор`;
    }
    box.append(el("p", badgeText, "v9-transition-badge" + (isLift ? " is-lift" : "")));

    const toggles = el("div", "", "v9-route-toggles");
    const liftLabel = el("label", "", "v9-chip-toggle");
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.id = "step-free";
    chk.checked = stepFree;
    chk.onchange = () => {
      stepFree = chk.checked;
      if (selected) fetchDepartmentRoute(selected, false);
    };
    liftLabel.append(chk, el("span", "Только через лифт"));
    toggles.append(liftLabel);

    // Hide redundant inter-floor jump button when Concept B Split-Viewport shows BOTH floors already!
    if (floorMode !== "both") {
      const origin = route.floors[0];
      const target = floorMode === dest ? origin : dest;
      const btn = el("button", target === 2 ? "Показать 2 этаж" : "Показать 1 этаж", "v9-transfer-btn");
      btn.type = "button";
      btn.onclick = () => setFloorMode(target);
      toggles.append(btn);
    }
    box.append(toggles);
  }
  slot.append(box);
}

function renderMinimalResultCard({
  title, deptName, floor, floorTextOverride, aisle, officialName, photoUrl,
  note, places, onPickPlace, deptAisles, actionButton,
}) {
  panel.replaceChildren();
  panel.hidden = false;
  document.body.classList.add("has-result");

  const topRow = el("div", "", "v9-card-top");
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "v9-icon-btn v9-card-close";
  closeBtn.setAttribute("aria-label", "Закрыть карточку");
  closeBtn.append(makeIcon("close"));
  closeBtn.onclick = () => {
    query.value = "";
    clear.hidden = true;
    clearSelectionAndRoute();
    activeRenderer()?.reset(true);
  };
  topRow.append(closeBtn);
  panel.append(topRow);

  panel.append(el("h2", title, "v9-card-title"));

  const subParts = [];
  if (floorTextOverride) subParts.push(floorTextOverride);
  else if (floor) subParts.push(`${floor} этаж`);
  else subParts.push("Этаж уточняется");
  if (deptName && norm(deptName) !== norm(title)) {
    subParts.push(`Отдел «${deptName}»`);
  }
  panel.append(el("p", subParts.join(" · "), "v9-card-sub"));

  if (Number.isInteger(aisle)) {
    const sign = el("div", "", "aisle-sign");
    sign.setAttribute("aria-label", [`Указатель аллеи ${aisle}`, officialName].filter(Boolean).join(". "));
    if (officialName) sign.append(el("span", officialName, "aisle-sign-name"));
    else sign.classList.add("aisle-sign-number-only");
    sign.append(el("span", aisle, "aisle-sign-number"));
    panel.append(sign);
  }

  if (photoUrl) {
    const photo = document.createElement("button");
    photo.type = "button";
    photo.className = "v9-sign-photo";
    photo.append(makeIcon("photo"), el("span", "Фото указателя"));
    photo.onclick = () => openPhotoDialog(photoUrl, `${floor} этаж · ${deptName} · Аллея №${aisle}`);
    panel.append(photo);
  }

  if (note) {
    panel.append(el("p", note, "v9-card-note"));
  }

  if (actionButton) {
    const act = el("button", actionButton.label, "v9-secondary-route-btn");
    act.type = "button";
    act.onclick = actionButton.onClick;
    panel.append(act);
  }

  if (deptAisles?.length) {
    const wrap = el("div", "", "v9-aisle-list");
    for (const a of deptAisles) {
      wrap.append(el("span", `№${a.aisle}`, "v9-aisle-chip"));
    }
    panel.append(wrap);
  }

  if (places?.length > 1) {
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

  panel.append(el("div", "", "v9-route-slot"));
  updateRouteControlsInCard();
  map3d?.onLayoutChanged?.();
}

function inspectDepartment(deptId, fl, zone) {
  if (!navigation) return;
  const fdata = navigation.floors[String(fl)];
  const dept = fdata?.departments?.find(d => d.dept === Number(deptId));
  if (!dept) return;
  closeChoices();
  touchKeyboard.hide();
  status.hidden = true;
  query.value = "";
  clear.hidden = true;

  const pickedZone = dept.zones.find(z => z.id === zone);
  const isUnconfirmedSecondary = dept.zones.length > 1 && pickedZone && !pickedZone.primary && !pickedZone.hasConfirmedApproach;

  if (isUnconfirmedSecondary) {
    // Requirement #7: never silently redirect a shopper clicking an unconfirmed secondary block!
    ++routeTicket;
    route = null;
    if (map3d) map3d.setRoute(null);
    svgV9.setRoute(null);
    selected = {
      dept: dept.dept,
      deptName: dept.name,
      floor: fl,
      aisle: null,
      title: dept.name,
      kind: "Отдел",
      zone,
      approximate: true,
      unconfirmedSecondaryZone: true,
      textOnly: false,
    };
    setFloorMode(fl);
    const primaryZone = dept.zones.find(z => z.primary) || dept.zones[0];
    renderMinimalResultCard({
      title: dept.shortName || dept.name,
      deptName: dept.name,
      floor: fl,
      note: "Для этого блока отдела отдельный подход на графе не подтверждён. Маршрут не строится автоматически, чтобы не увести вас в другую часть зала.",
      actionButton: {
        label: "Показать маршрут к основному блоку",
        onClick: () => inspectDepartment(deptId, fl, primaryZone.id),
      },
    });
    syncTargetToRenderer(true);
    return;
  }

  selected = {
    dept: dept.dept,
    deptName: dept.name,
    floor: fl,
    aisle: null,
    title: dept.name,
    kind: "Отдел",
    zone,
    approximate: false,
    unconfirmedSecondaryZone: false,
    textOnly: false,
  };
  setFloorMode(fl);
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
  fetchDepartmentRoute(selected, false);
}

function showService(service) {
  if (!service) return;
  clearSelectionAndRoute();
  closeChoices();
  touchKeyboard.hide();
  status.hidden = true;

  if (service.infoOnly) {
    selected = { service: service.id, feature: service.feature || null, floor: service.floor, infoOnly: true };
    const floorTextOverride = service.floor ? `${service.floor} этаж` : "−1 и −2 этажи";
    renderMinimalResultCard({
      title: service.name,
      deptName: "Сервисы магазина",
      floor: service.floor,
      floorTextOverride,
      note: service.note,
    });
    if (service.floor && floorMode !== "both") setFloorMode(service.floor);
    syncTargetToRenderer(false);
    return;
  }

  if (service.deptLink) {
    const { dept, floor } = service.deptLink;
    const fdata = navigation?.floors[String(floor)];
    const deptObj = fdata?.departments?.find(d => d.dept === Number(dept));
    const primaryZone = deptObj?.zones?.find(z => z.primary) || deptObj?.zones?.[0];
    selected = {
      service: service.id,
      dept,
      deptName: deptObj?.name || "",
      floor,
      zone: primaryZone?.id || null,
      deptLink: { dept, floor },
    };
    renderMinimalResultCard({
      title: service.name,
      deptName: deptObj?.name || "Сервисы магазина",
      floor,
      note: service.note,
    });
    syncTargetToRenderer(false);
    fetchDepartmentRoute(selected, true);
    return;
  }

  selected = { service: service.id, feature: service.feature, floor: service.floor };
  renderMinimalResultCard({
    title: service.name,
    deptName: "Сервисы магазина",
    floor: service.floor,
    note: service.note,
  });
  syncTargetToRenderer(false);
  fetchDepartmentRoute(selected);
}

function destinationSet(item) {
  const deptName = mapData.departments[item.dept] || item.department || "";
  const levels = departmentFloors(item.dept);
  const out = [];
  const retailByKey = new Map();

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

    const entry = {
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
      hasSample: false,
      note,
    };
    out.push(entry);
    if (numeric && confirmedFloor) retailByKey.set(`${confirmedFloor}:${loc.aisle}`, entry);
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
    // Merge duplicate expo chip into existing retail aisle chip (A-14)
    if (numeric && confirmedFloor && retailByKey.has(`${confirmedFloor}:${loc.aisle}`)) {
      const existing = retailByKey.get(`${confirmedFloor}:${loc.aisle}`);
      if (!existing.hasSample) {
        existing.hasSample = true;
        existing.chipLabel += " (+ образец)";
      }
      continue;
    }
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

  for (const place of out) {
    const dept = navigation?.floors[String(place.floor)]?.departments.find(d => d.dept === Number(place.dept));
    const key = `${place.floor}:${place.dept}:${place.aisle}`;
    const confirmedZone = navigation?.zoneByAisle?.[key] || mapData.zoneByAisle?.[key];
    if (place.textOnly || !dept) continue;
    if (confirmedZone && dept.zones.some(zone => zone.id === confirmedZone)) {
      place.zone = confirmedZone;
      place.approximate = false;
    } else if (dept.zones.length === 1) {
      place.zone = dept.zones[0].id;
      // Only mark approximate if the aisle itself is provisional/unconfirmed (fixes false hatch on Ламинат №97!)
      const registry = Number.isInteger(place.aisle) ? mapData.locations[`${place.dept}:${place.aisle}`] : null;
      const isConfirmedAisle = Boolean(registry && registry.floor === place.floor && !registry.anchor?.provisional);
      place.approximate = !isConfirmedAisle && Boolean(place.aisle && !Number.isInteger(place.aisle));
    } else {
      place.note = [place.note, "Маршрут ведёт к подтверждённому подходу. Конкретный блок отдела не подтверждён."]
        .filter(Boolean).join(" ");
    }
  }

  const main = item.navigation?.key;
  if (main) out.sort((a, b) => Number(b.key === main) - Number(a.key === main));
  return out;
}

function show(item) {
  if (item.serviceIntent) return showService(item);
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
    const registry = mapData.locations[`${place.dept}:${place.aisle}`];
    const confirmed = Boolean(signRecord || (registry?.floor === place.floor && registry?.aisle === place.aisle));
    const officialName = (signRecord?.officialName || (confirmed ? registry?.label : "") || "").trim();

    const hasDeptZone = Boolean(
      place.floor && !place.textOnly && navigation?.floors[String(place.floor)]?.areas[String(place.dept)]
    );
    const hasDeptRoute = hasDeptZone && Boolean(navigation?.departmentDestinations?.[`${place.dept}:${place.floor}`]);

    renderMinimalResultCard({
      title,
      deptName: place.deptName || deptName,
      floor: place.floor,
      aisle: numeric && confirmed ? place.aisle : null,
      officialName,
      photoUrl: signRecord?.photoUrl || null,
      note: place.note || "",
      places: places.map(p => ({ chipLabel: p.chipLabel, active: p === place, raw: p })),
      onPickPlace: selectPlace,
    });

    syncTargetToRenderer(false);
    if (hasDeptRoute) fetchDepartmentRoute(place, true);
    else if (hasDeptZone && floorMode !== "both") setFloorMode(place.floor);
  };

  if (item.type !== "exact" && places.length > 1) {
    clearSelectionAndRoute();
    const knownFloors = [...new Set(places.map(p => p.floor).filter(Boolean))].sort();
    const floorTextOverride = knownFloors.length === 1
      ? `${knownFloors[0]} этаж`
      : knownFloors.length > 1
        ? `${knownFloors.join(" и ")} этажи`
        : "Этаж уточняется";
    renderMinimalResultCard({
      title,
      deptName,
      floor: knownFloors.length === 1 ? knownFloors[0] : null,
      floorTextOverride,
      note: "Выберите место выкладки, чтобы построить маршрут.",
      places: places.map(raw => ({ chipLabel: raw.chipLabel, active: false, raw })),
      onPickPlace: selectPlace,
    });
  } else {
    selectPlace(places[0]);
  }
}

function closeChoices() {
  list.hidden = true;
  moreResults.hidden = true;
  query.setAttribute("aria-expanded", "false");
  query.removeAttribute("aria-activedescendant");
  focused = -1;
}

function render(result) {
  closeChoices();
  if (result.type === "exact") return show(result);
  choices = result.items || [];
  if (!choices.length) {
    clearSelectionAndRoute();
    status.textContent = result.type === "exact-not-found" ? "Артикул не найден" : "Ничего не найдено";
    status.hidden = false;
    return;
  }
  status.hidden = true;
  showChoices(6);
}

function showChoices(limit) {
  list.replaceChildren();
  for (const [index, item] of choices.slice(0, limit).entries()) {
    const option = el("button", item.label || item.name, "option");
    option.type = "button";
    option.id = "option-" + index;
    option.tabIndex = -1;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    const floors = item.serviceIntent
      ? (item.floor ? [item.floor] : [])
      : [...new Set(destinationSet(item).filter(place => place.floor).map(place => place.floor))].sort();
    const dept = item.serviceIntent ? "Сервисы магазина" : mapData.departments[item.dept] || item.department;
    const floorText = item.serviceIntent && !item.floor
      ? "−1 и −2 этажи"
      : floors.length ? `${floors.join(" и ")} этаж${floors.length > 1 ? "и" : ""}` : "Этаж уточняется";
    option.append(el("small", [dept, floorText].filter(Boolean).join(" · ")));
    option.onclick = () => choose(index);
    list.append(option);
  }
  list.hidden = false;
  moreResults.hidden = choices.length <= limit;
  moreResults.textContent = `Показать ещё ${Math.min(12, choices.length - limit)}`;
  moreResults.onclick = () => { showChoices(limit + 12); query.focus(); };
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
  if (typeof BuyerSearch?.matchServices === "function") {
    const services = BuyerSearch.matchServices(value, navigation?.services || []);
    if (services.length) {
      render({ type: "suggestions", items: services.map(service => ({ ...service, serviceIntent: true })) });
      return;
    }
  }
  timer = setTimeout(() => worker.postMessage({ type: "search", id, query: value }), immediate ? 0 : 90);
}

function catalogDate(value) {
  dateEl.textContent = value ? "Каталог от " + new Intl.DateTimeFormat("ru-RU").format(new Date(value)) : "Каталог загружен";
  dateEl.classList.remove("v9-catalog-alert");
}

const sceneRequest = getNavigation().catch(() => null);
const signsRequest = getSigns()
  .then(d => {
    if (d?.signs) aisleSigns = d.signs;
  })
  .catch(() => {});

worker.onmessage = async ({ data }) => {
  if (data.type === "ready") {
    mapData = data.map;
    catalogDate(data.date);
    const [scene] = await Promise.all([sceneRequest, signsRequest]);
    catalogChanged(data);
    if (data.mode) {
      aisleSigns = data.signs || {};
      get("catalog-mode").textContent = data.mode === "import" ? "Загруженный каталог" : "Демонстрационный каталог";
      get("catalog-clear").hidden = data.mode !== "import";
      get("catalog-open").textContent = data.mode === "import" ? "Каталог из файла" : "Демонстрационная версия";
    }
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
  } else if (data.type === "catalog-error") {
    get("catalog-mode").textContent = data.message;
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

const catalogFile = get("catalog-file");
if (catalogFile) {
  const catalogDialog = get("catalog-dialog");
  get("catalog-open").onclick = () => catalogDialog.showModal();
  get("catalog-close").onclick = () => catalogDialog.close();
  catalogFile.addEventListener("change", () => {
    const [file] = catalogFile.files;
    catalogFile.value = "";
    if (!file) return;
    clearSelectionAndRoute();
    closeChoices();
    get("catalog-mode").textContent = "Открываем файл…";
    worker.postMessage({ type: "import", file });
  });
  get("catalog-clear").onclick = () => {
    query.value = "";
    request();
    worker.postMessage({ type: "clear-import" });
  };
}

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
      ? list.children.length - 1
      : (focused + (e.key === "ArrowDown" ? 1 : -1) + list.children.length) % list.children.length;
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
  () => {
    bumpIdleTimer();
    toggleKeyboard.setAttribute("aria-expanded", "true");
  },
  () => toggleKeyboard.setAttribute("aria-expanded", "false")
);
toggleKeyboard.onclick = () => touchKeyboard.toggle();
syncViewUI();
