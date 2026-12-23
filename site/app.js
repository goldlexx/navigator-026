import { StoreMap3DV94 } from "./map3d-v94.js?v=974-mobile-2";
import { StoreMapSvgV94 } from "./map-svg-v94.js?v=974-mobile-2";
import { getNavigation, getRoute, getSigns, catalogChanged } from "./data-source.js?v=974-mobile-2";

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

const worker = new Worker("./worker.js?v=974-mobile-2");
const svgV9 = new StoreMapSvgV94(mapSvgV9El, {
  onSelectDepartment: (dept, fl, zone) => inspectDepartment(dept, fl, zone),
  onSelectService: service => handleServicePick(service),
  onSelectFloor: fl => setFloorMode(fl, true),
  onSelectTransition: showTransition,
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
let catalog;
let sceneTicket = 0;
let sceneRetry;
let scenePending = false;
let routeRetry;
let routeState = "";
let focusedRouteControl = "";
let manual2d = new URLSearchParams(location.search).get("fallback") === "1";
let contextLost = false;
let restoreAtIdle = false;
let transitionHint = false;
let projectsVisible = false;
let narrow = matchMedia("(max-width: 700px), (max-aspect-ratio: 1/1)");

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
  touchKeyboard.reset();
  closeChoices();
  status.hidden = true;
  ++sequence;
  clearTimeout(timer);
  query.value = "";
  clear.hidden = true;
  startPoint = "info_desk";
  stepFree = false;
  get("services-menu").open = false;
  setProjectLayer(false);
  clearSelectionAndRoute();
  if (navigation) {
    setFloorMode(1, false);
    svgV9.reset();
    map3d?.reset(false);
    if (restoreAtIdle && !manual2d && !contextLost) activate3d();
  }
}

function bumpIdleTimer() {
  if (!IDLE_SECONDS) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(resetKioskSession, IDLE_SECONDS * 1000);
}

for (const evt of ["pointerdown", "pointerup", "keydown", "input", "wheel", "touchstart", "touchend"]) {
  document.addEventListener(evt, bumpIdleTimer, { passive: true, capture: true });
}
bumpIdleTimer();

function syncFloorButtons() {
  floorButtons.forEach(btn => {
    btn.setAttribute("aria-pressed", Number(btn.dataset.floor) === floorMode);
  });
  splitBtn.setAttribute("aria-pressed", floorMode === "both");
  splitBtn.hidden = narrow.matches;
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
  get("toggle-view").textContent = in3d ? "2D" : "3D";
  get("toggle-view").setAttribute("aria-label", in3d ? "Перейти на схему 2D" : "Перейти на карту 3D");
  get("toggle-view").disabled = !navigation || contextLost;
}

function fallbackToSvg(reason = "Схема 2D") {
  try { map3d?.setActive(false); } catch { /* ignore */ }
  currentView = "svg-v9";
  webglNotice.textContent = reason;
  webglNotice.hidden = manual2d && reason === "Схема 2D";
  if (splitDivider) splitDivider.hidden = true;
  if (splitBridge) splitBridge.hidden = true;
  if (navigation) {
    svgV9.setFloorMode(floorMode, false);
    syncTargetToRenderer(false);
    svgV9.setRoute(route);
  }
  syncViewUI();
}

function handleServicePick(serviceId) {
  const transition = route?.segments.find(segment => segment.toFloor);
  if (transition && /^(?:elevator|travelators):[12]$/.test(serviceId) &&
      serviceId.startsWith(transition.kind === "elevator" ? "elevator:" : "travelators:")) {
    showTransition();
    return;
  }
  const svc = navigation?.services?.find(item => item.id === serviceId);
  if (svc) showService(svc);
}

function showTransition() {
  if (!route?.segments.some(segment => segment.toFloor)) return;
  transitionHint = true;
  updateRouteControlsInCard();
}

function activate3d() {
  if (!map3d) return init3d();
  if (contextLost) return false;
  restoreAtIdle = false;
  currentView = "3d-v9";
  webglNotice.hidden = true;
  syncViewUI();
  map3d.setFloorMode(floorMode, false);
  syncTargetToRenderer(false);
  map3d.setRoute(route);
  map3d.setActive(true);
  if (route) map3d.fitRoute(false);
  else map3d.reset(false);
  return true;
}

function init3d() {
  if (manual2d) {
    fallbackToSvg("Схема 2D");
    return false;
  }
  try {
    map3dHost.hidden = false;
    map3d = new StoreMap3DV94(map3dHost, {
      onContextLost: () => {
        contextLost = true;
        fallbackToSvg("Схема 2D · 3D временно недоступна");
      },
      onContextRestored: () => {
        contextLost = false;
        restoreAtIdle = true;
        syncViewUI();
        bumpIdleTimer();
      },
      onSelectTransition: showTransition,
      onSelectDepartment: (dept, fl, zone) => inspectDepartment(dept, fl, zone),
      onSelectService: service => handleServicePick(service),
      onSelectFloor: fl => setFloorMode(fl, true),
    });
    map3d.mount(navigation, mapData.departments);
    return activate3d();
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
  if (selected?.project && selected.deptLink) {
    targetDept = { ...selected.deptLink, zone: selected.zone, approximate: true };
  } else if (selected?.feature) {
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
  if (mode === "both" && narrow.matches) mode = route?.floors[0] || 1;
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
    if (route && floorMode !== "both") {
      map3d.fitRoute(animate);
    }
  } else {
    svgV9.setFloorMode(floorMode, animate);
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
get("restart-session").onclick = () => { resetKioskSession(); query.focus(); };
get("toggle-view").onclick = () => {
  manual2d = currentView === "3d-v9";
  if (manual2d) fallbackToSvg();
  else activate3d();
};
narrow.addEventListener("change", () => {
  if (narrow.matches && floorMode === "both") setFloorMode(route?.floors[0] || 1, false);
  syncFloorButtons();
});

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
  clearTimeout(routeRetry);
  routeState = "";
  focusedRouteControl = "";
  transitionHint = false;
  route = null;
  selected = null;
  hideResultCard();
  if (map3d) map3d.setRoute(null);
  svgV9.setRoute(null);
  syncTargetToRenderer(false);
}

async function fetchDepartmentRoute(target, followStart = true, attempt = 0) {
  if (!navigation || !target?.floor || target.textOnly || target.infoOnly) return;
  if (target.unconfirmedSecondaryZone) return;
  const deptTarget = target.deptLink || target;
  if (!target.service && !navigation.departmentDestinations?.[`${deptTarget.dept}:${deptTarget.floor}`]) return;
  if (target.deptLink && !navigation.departmentDestinations?.[`${target.deptLink.dept}:${target.deptLink.floor}`]) return;

  const ticket = ++routeTicket;
  const generation = catalog?.generation;
  const plan = navigation;
  clearTimeout(routeRetry);
  if (!attempt) transitionHint = false;
  route = null;
  activeRenderer().setRoute(null);
  routeState = attempt ? "transient" : "loading";
  updateRouteControlsInCard();
  const floorAtRequest = floorMode;
  const params = new URLSearchParams({ version: navigation.version, start: startPoint, stepFree: String(stepFree) });
  if (target.service && (!target.deptLink || target.project)) {
    params.set("service", target.service);
  } else {
    params.set("department", deptTarget.dept);
    params.set("floor", deptTarget.floor);
    if (!target.deptLink && Number.isInteger(target.aisle)) params.set("aisle", target.aisle);
  }

  let result;
  let transient = false;
  try {
    result = await getRoute(params);
  } catch (error) {
    transient = true;
    if (error.status === 409) recoverScene();
  }
  if (ticket !== routeTicket || selected !== target || navigation !== plan || catalog?.generation !== generation) return;
  route = result?.status === "ROUTE_AVAILABLE" ? result : null;
  routeState = route ? "" : transient ? "transient" : "unavailable";
  if (transient && attempt < 3) {
    routeRetry = setTimeout(() => {
      if (ticket === routeTicket && selected === target) fetchDepartmentRoute(target, followStart, attempt + 1);
    }, [600, 1500, 4000][attempt]);
  }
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
  const activeId = slot.contains(document.activeElement) ? document.activeElement.id : "";
  if (activeId) focusedRouteControl = activeId;
  slot.replaceChildren();
  if (!route || !navigation) {
    if (!routeState) return;
    const messages = {
      loading: "Строим маршрут…",
      transient: "Маршрут временно недоступен. Проверьте соединение или повторите.",
      unavailable: "Для этой цели нет подтверждённого маршрута. Уточните путь на инфостойке.",
    };
    slot.append(el("p", messages[routeState], "v9-transition-badge"));
    if (routeState !== "loading" && selected) {
      const retry = el("button", "Повторить маршрут", "v9-transfer-btn");
      retry.id = "route-retry";
      retry.type = "button";
      retry.onclick = () => fetchDepartmentRoute(selected);
      slot.append(retry);
      if (focusedRouteControl && document.activeElement === document.body) retry.focus({ preventScroll: true });
    }
    return;
  }

  const box = el("div", "", "v9-route-options");
  let stepDetails = null;
  if (route.precision === "department" && Number.isInteger(route.requestedAisle)) {
    box.append(el("p", `Маршрут до отдела. Товар: аллея ${route.requestedAisle}.`, "v9-route-precision"));
  }
  if (route.precision === "sample-aisle") {
    box.append(el("p", `Демо-аллея ${route.destination.aisle}. Учебная точка, не место выкладки.`, "v9-route-precision"));
  }
  const instructions = route.instructions || [];
  if (instructions.length && !route.alreadyNear) {
    const displayedFloor = floorMode === "both" ? route.floors[0] : floorMode;
    const next = route.stepsByFloor?.[displayedFloor]?.[0] ||
      (displayedFloor === route.destination.floor && route.floors.length > 1
        ? instructions.at(-1) : instructions[1] || instructions[0]);
    box.append(el("p", next, "v9-next-step"));
    if (instructions.length > 1) {
      stepDetails = el("details", "", "v9-route-steps");
      stepDetails.open = transitionHint;
      stepDetails.append(el("summary", "Шаги маршрута"));
      const items = el("ol");
      for (const step of instructions) items.append(el("li", step));
      stepDetails.append(items);
    }
  }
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
  if (route.alreadyNear) {
    box.append(el("p", "Вы уже рядом с ориентиром", "v9-transition-badge"));
    box.append(startRow);
    slot.append(box);
    if (focusedRouteControl && document.activeElement === document.body) select.focus({ preventScroll: true });
    focusedRouteControl = "";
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
      btn.id = "route-transfer";
      btn.type = "button";
      btn.onclick = () => setFloorMode(target);
      toggles.append(btn);
    }
    box.append(toggles);
  }
  if (stepDetails) box.append(stepDetails);
  box.append(startRow);
  slot.append(box);
  if (focusedRouteControl && document.activeElement === document.body) {
    (get(focusedRouteControl) || select).focus({ preventScroll: true });
  }
  focusedRouteControl = "";
}

function renderMinimalResultCard({
  title, deptName, floor, floorTextOverride, aisle, officialName, photoUrl,
  note, places, onPickPlace, deptAisles, actionButton, service = false, focusPlace = false,
  consultation = null,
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
    resetKioskSession();
    query.focus();
  };
  topRow.append(closeBtn);
  panel.append(topRow);

  panel.append(el("h2", title, "v9-card-title"));

  const subParts = [];
  if (floorTextOverride) subParts.push(floorTextOverride);
  else if (floor) subParts.push(`${floor} этаж`);
  else subParts.push("Этаж уточняется");
  if (service) {
    subParts.push("Сервис");
  } else if (deptName && norm(deptName) !== norm(title)) {
    subParts.push(`Отдел «${deptName}»`);
  }
  panel.append(el("p", subParts.join(" · "), "v9-card-sub"));
  panel.append(el("div", "", "v9-route-slot"));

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
    const wrap = el(places.length > 3 ? "details" : "div", "", "v9-places-details");
    if (places.length > 3) {
      wrap.open = focusPlace;
      wrap.append(el("summary", `Другие места (${places.length})`));
    }
    const addOption = (p, list) => {
      const chip = el("button", p.chipLabel, "v9-place-chip");
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(p.active));
      chip.onclick = () => onPickPlace(p.raw, true);
      list.append(chip);
    };
    if (places.length <= 3) {
      const options = el("div", "", "v9-places-list");
      for (const place of places) addOption(place, options);
      wrap.append(options);
    } else {
      const groups = new Map();
      for (const place of places) {
        const { raw } = place;
        const key = [raw.floor, raw.displayType, raw.zone].join(":");
        if (!groups.has(key)) {
          const group = el("section", "", "v9-address-group");
          const title = [raw.floor ? `${raw.floor} этаж` : "Этаж уточняется", raw.displayType || "Выкладка"];
          group.append(el("h3", title.join(" · ")));
          const options = el("div", "", "v9-places-list");
          groups.set(key, options);
          group.append(options);
          wrap.append(group);
        }
        addOption(place, groups.get(key));
      }
    }
    panel.append(wrap);
  }
  if (consultation) {
    const details = el("details", "", "v9-places-details");
    details.append(el("summary", consultation.menuLabel || consultation.name), el("p", consultation.note, "v9-card-note"));
    const button = el("button", "Маршрут к отделу консультации", "v9-transfer-btn");
    button.type = "button";
    button.onclick = () => {
      showService(consultation);
      panel.querySelector(".v9-card-close")?.focus({ preventScroll: true });
    };
    details.append(button);
    panel.append(details);
  }

  updateRouteControlsInCard();
  map3d?.onLayoutChanged?.();
  if (focusPlace) panel.querySelector(".v9-place-chip[aria-pressed=true]")?.focus({ preventScroll: true });
}

function inspectDepartment(deptId, fl, zone) {
  if (!navigation) return;
  const fdata = navigation.floors[String(fl)];
  const dept = fdata?.departments?.find(d => d.dept === Number(deptId));
  if (!dept) return;
  ++sequence;
  clearTimeout(timer);
  clearSelectionAndRoute();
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
  ++sequence;
  clearTimeout(timer);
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
      service: true,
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
      zone: service.projectPoint?.zone || primaryZone?.id || null,
      project: service.project === true,
      deptLink: { dept, floor },
    };
    renderMinimalResultCard({
      title: service.menuLabel || service.name,
      deptName: deptObj?.name || "Сервисы магазина",
      floor,
      note: service.note,
      service: true,
    });
    if (selected.project) setFloorMode(floor);
    syncTargetToRenderer(false);
    fetchDepartmentRoute(selected, !selected.project);
    return;
  }

  selected = { service: service.id, feature: service.feature, floor: service.floor };
  renderMinimalResultCard({
    title: service.name,
    deptName: "Сервисы магазина",
    floor: service.floor,
    note: service.note,
    service: true,
  });
  syncTargetToRenderer(false);
  fetchDepartmentRoute(selected);
}

function projectServices() {
  return (navigation?.services || []).filter(service => service.project && service.deptLink);
}

function setProjectLayer(enabled) {
  projectsVisible = enabled;
  const targets = enabled ? projectServices().map(service => service.deptLink) : [];
  map3d?.setProjectDepartments?.(targets);
  svgV9.setProjectDepartments?.(targets);
  const group = get("project-group");
  if (group && group.open !== enabled) group.open = enabled;
}

function populateServiceMenu() {
  const list = get("service-list");
  list.replaceChildren();
  const projects = projectServices();
  const serviceButton = (service, isProject) => {
    const label = isProject ? service.menuLabel || service.name : service.floor ? `${service.name} · ${service.floor} этаж` : service.name;
    const button = el("button", label, "v9-transfer-btn");
    button.type = "button";
    button.dataset.service = service.id;
    button.onclick = () => {
      setProjectLayer(false);
      get("services-menu").open = false;
      showService(service);
      panel.querySelector(".v9-card-close")?.focus({ preventScroll: true });
    };
    return button;
  };
  const appendGroup = (id, name, entries, project = false) => {
    const group = el("details", "", "v9-service-group");
    group.id = id;
    group.open = project && projectsVisible;
    const items = el("div", "", "v9-project-items");
    group.append(el("summary", name), items);
    for (const service of entries) items.append(serviceButton(service, project));
    group.ontoggle = () => {
      if (project) setProjectLayer(group.open);
      if (!group.open) return;
      for (const sibling of list.querySelectorAll("details[open]")) {
        if (sibling !== group) sibling.open = false;
      }
      requestAnimationFrame(() => revealDisclosure(list, group));
    };
    list.append(group);
  };
  if (projects.length) appendGroup("project-group", "Проектные отделы", projects, true);
  const services = navigation.services.filter(service => service.feature && !service.infoOnly && !service.project);
  const groups = new Map();
  for (const service of services) {
    if (!groups.has(service.feature)) groups.set(service.feature, []);
    groups.get(service.feature).push(service);
  }
  for (const [feature, entries] of groups) {
    if (entries.length > 1) appendGroup("services-" + feature, entries[0].name, entries);
    else list.append(serviceButton(entries[0], false));
  }
  get("services-menu").hidden = !projects.length && !services.length;
}

// Scroll just the active surface, never the map or the document. For a long
// list keep its summary and first choices in view; the rest scroll normally.
function revealDisclosure(scroller, details) {
  if (!details.open || !scroller.contains(details) || !scroller.clientHeight) return;
  const frame = scroller.getBoundingClientRect();
  const box = details.getBoundingClientRect();
  const top = frame.top + 6, bottom = frame.bottom - 6;
  if (box.top < top || box.height > bottom - top) scroller.scrollTop += box.top - top;
  else if (box.bottom > bottom) scroller.scrollTop += box.bottom - bottom;
}
panel.addEventListener("toggle", event => {
  const details = event.target;
  if (details instanceof HTMLDetailsElement && details.open) {
    requestAnimationFrame(() => revealDisclosure(panel, details));
  }
}, true);
const servicesMenu = get("services-menu");
servicesMenu.addEventListener("toggle", () => {
  const buttons = get("service-list");
  if (servicesMenu.open) {
    closeChoices();
    touchKeyboard.hide();
    buttons.scrollTop = 0;
  } else {
    for (const child of buttons.querySelectorAll("details[open]")) child.open = false;
  }
});
document.addEventListener("pointerdown", e => {
  if (servicesMenu.open && !servicesMenu.contains(e.target)) servicesMenu.open = false;
});
servicesMenu.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const parent = e.target.closest("details[open]");
  const closing = parent && servicesMenu.contains(parent) ? parent : servicesMenu;
  closing.open = false;
  closing.querySelector(":scope > summary")?.focus({ preventScroll: true });
  e.preventDefault();
  e.stopPropagation();
});

function destinationSet(item) {
  const deptName = mapData.departments[item.dept] || item.department || "";
  const levels = departmentFloors(item.dept);
  const out = [];
  const retailByKey = new Map();

  for (const loc of [...(item.locations || []), ...(item.otherLocations || [])]) {
    if (/^Z\d/i.test(String(loc.aisle))) continue;
    const meta = mapData.locations[item.dept + ":" + loc.aisle] || {};
    const key = "K:" + loc.aisle + ":" + loc.floor;
    const staff = meta.access === "staff_assisted" || (item.navigation?.key === key && item.navigation.staff);
    const numeric = typeof loc.aisle === "number";
    const confirmedFloor = loc.floor || (levels.length === 1 && !["PM", "SZ"].includes(loc.aisle) ? levels[0] : null);
    const isPodium = ["PM", "SZ"].includes(loc.aisle);
    const podium = navigation?.podiumDestinations?.[`${item.dept}:${loc.aisle}:${confirmedFloor}`];
    const note = [
      isPodium ? podium?.note || "Отдельный подиум. Уточните у сотрудника." : "",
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
      ...podium,
      textOnly: isPodium && !podium,
      approximate: Boolean(meta.anchor?.provisional),
      hasSample: false,
      displayType: staff ? "Выдача сотрудником" : isPodium ? "Подиум" : "Место продажи",
      note,
    };
    out.push(entry);
    if ((numeric || podium) && confirmedFloor) retailByKey.set(`${confirmedFloor}:${loc.aisle}`, entry);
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
      displayType: "Периферия",
      note: singleFloor
        ? "Выкладка по периметру отдела. Уточните у сотрудника."
        : "Периферия двухэтажного отдела — уточните этаж у сотрудника.",
    });
  }

  for (const loc of item.expoLocations || []) {
    if (/^Z\d/i.test(String(loc.aisle))) continue;
    const meta = loc.aisle ? mapData.locations[item.dept + ":" + loc.aisle] : null;
    const isPodium = ["PM", "SZ"].includes(loc.aisle);
    const confirmedFloor = loc.floor || (!isPodium && levels.length === 1 ? levels[0] : null);
    const numeric = Number.isInteger(loc.aisle);
    const podium = navigation?.podiumDestinations?.[`${item.dept}:${loc.aisle}:${confirmedFloor}`];
    // Merge duplicate expo chip into existing retail aisle chip (A-14)
    if ((numeric || podium) && confirmedFloor && retailByKey.has(`${confirmedFloor}:${loc.aisle}`)) {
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
      chipLabel: (numeric ? `Образец · №${loc.aisle}` : isPodium && meta?.label || "Экспозиция") +
        (confirmedFloor ? ` · ${confirmedFloor} эт.` : ""),
      ...podium,
      textOnly: isPodium && !podium,
      displayType: isPodium ? "Подиум · образец" : numeric ? "Образец" : "Экспозиция",
      note: ["Образец на экспозиции. За товаром обратитесь к сотруднику.", podium?.note].filter(Boolean).join(" "),
    });
  }

  for (const place of out) {
    const dept = navigation?.floors[String(place.floor)]?.departments.find(d => d.dept === Number(place.dept));
    const key = `${place.floor}:${place.dept}:${place.aisle}`;
    const confirmedZone = navigation?.zoneByAisle?.[key] || mapData.zoneByAisle?.[key];
    if (place.textOnly || place.service || !dept) continue;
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
  const consultation = projectServices().find(service => service.deptLink.dept === Number(item.dept));

  if (!places.length) {
    clearSelectionAndRoute();
    renderMinimalResultCard({
      title,
      deptName,
      floor: null,
      aisle: null,
      officialName: "",
      photoUrl: null,
      note: [item.attributeNotice, "Расположение уточняется. Обратитесь к сотруднику отдела."].filter(Boolean).join(" "),
    });
    return;
  }

  const selectPlace = (place, focusPlace = false) => {
    ++routeTicket;
    clearTimeout(routeRetry);
    routeState = "";
    transitionHint = false;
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
    const routed = place.service || hasDeptRoute;
    const requiresConfirmation = item.confirmRoute && !focusPlace && routed;

    renderMinimalResultCard({
      title,
      deptName: place.deptName || deptName,
      floor: place.floor,
      aisle: numeric && confirmed ? place.aisle : null,
      officialName,
      photoUrl: signRecord?.photoUrl || null,
      note: [item.attributeNotice, place.note].filter(Boolean).join(" "),
      places: places.map(p => ({ chipLabel: p.chipLabel, active: p === place, raw: p })),
      onPickPlace: selectPlace,
      focusPlace,
      consultation,
      actionButton: requiresConfirmation ? {
        label: "Построить маршрут к указанному месту",
        onClick: () => fetchDepartmentRoute(place),
      } : null,
    });

    syncTargetToRenderer(false);
    if (routed && !requiresConfirmation) fetchDepartmentRoute(place, true);
    else if (hasDeptZone && floorMode !== "both") setFloorMode(place.floor);
  };

  if (places.length > 1) {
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
      note: [item.attributeNotice, "Выберите место выкладки, чтобы построить маршрут."].filter(Boolean).join(" "),
      places: places.map(raw => ({ chipLabel: raw.chipLabel, active: false, raw })),
      onPickPlace: selectPlace,
      consultation,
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
  if (result.type === "exact") {
    status.hidden = true;
    return show(result);
  }
  choices = result.items || [];
  for (const item of choices) {
    item.confirmRoute = !!result.notice && (!!result.relaxed ||
      /^(?:catalog_head_or|sku_partial_|constrained_sku_or_)/.test(result.matchTier || ""));
  }
  if (result.relaxed?.reason === "attribute_scope_unverified") {
    for (const item of choices) item.attributeNotice = result.notice;
  }
  if (!choices.length) {
    clearSelectionAndRoute();
    status.textContent = result.notice || (result.type === "exact-not-found" ? "Артикул не найден" : "Ничего не найдено");
    status.hidden = false;
    return;
  }
  if (result.notice) {
    status.textContent = result.notice;
    status.hidden = false;
  } else {
    status.hidden = true;
  }
  showChoices(6);
}

function choiceLabel(item) {
  return (item.serviceIntent && item.project && item.menuLabel) || item.label || item.name;
}

function showChoices(limit) {
  list.replaceChildren();
  for (const [index, item] of choices.slice(0, limit).entries()) {
    const option = el("button", choiceLabel(item), "option");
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
    const subgroups = [...new Set((item.parents || []).map(parent => parent.label))]
      .filter(label => label && label !== item.label && label !== dept);
    const qualifier = item.directionOptions
      ? [...new Set(item.directionOptions.map(child => child.label))].slice(0, 3).join(" / ")
      : subgroups.join(" / ");
    option.append(el("small", [dept === item.label ? "" : dept, qualifier, floorText].filter(Boolean).join(" · ")));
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
  if (item.directionOptions) {
    render({ items: item.directionOptions, notice: "Выберите товарную группу или место выкладки" });
    query.focus();
    return;
  }
  query.value = choiceLabel(item);
  clear.hidden = false;
  show(item);
  query.focus({ preventScroll: true });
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
  dateEl.textContent = value ? "Каталог от " + new Intl.DateTimeFormat("ru-RU").format(new Date(value)) : "Каталог загружен";
  dateEl.classList.remove("v9-catalog-alert");
}

async function recoverScene(attempt = 0) {
  if (!catalog || scenePending) return;
  clearTimeout(sceneRetry);
  const candidate = catalog;
  const ticket = ++sceneTicket;
  scenePending = true;
  const retry = get("retry-plan");
  retry.hidden = true;
  webglNotice.textContent = "Загружаем план…";
  webglNotice.hidden = false;
  try {
    const scene = await getNavigation();
    if (ticket !== sceneTicket || candidate !== catalog) return;
    if (scene.planVersion !== candidate.planVersion) throw new Error("План и каталог обновляются");
    const changed = navigation?.version !== scene.version;
    if (changed) {
      if (navigation) clearSelectionAndRoute();
      navigation = scene;
      contextLost = false;
      restoreAtIdle = false;
      map3d?.dispose();
      map3d = null;
      map3dHost.replaceChildren();
      worker.postMessage({ type: "services", services: scene.services || [], directionZones: scene.directionZones });
      svgV9.mount(scene);
      image.hidden = true;
      init3d();
      populateServiceMenu();
      for (const id of ["zoom-in", "zoom-out", "map-reset", "toggle-split"]) get(id).disabled = false;
    } else {
      webglNotice.hidden = currentView === "3d-v9" || manual2d;
      webglNotice.textContent = "Схема 2D";
    }
    if (query.value.trim() && (changed || !selected)) request(true);
    if (!changed && selected && routeState === "transient") fetchDepartmentRoute(selected, false);
  } catch {
    if (ticket !== sceneTicket || candidate !== catalog) return;
    webglNotice.textContent = "План временно недоступен";
    retry.hidden = false;
    if (attempt < 4) sceneRetry = setTimeout(() => recoverScene(attempt + 1), [500, 1400, 3200, 8000][attempt]);
  } finally {
    if (ticket === sceneTicket) scenePending = false;
  }
}

get("retry-plan").onclick = () => {
  worker.postMessage({ type: "refresh" });
  recoverScene();
};
window.addEventListener("online", () => {
  worker.postMessage({ type: "refresh" });
  if (!navigation) recoverScene();
  else if (selected && routeState === "transient") fetchDepartmentRoute(selected, false);
});
getSigns().then(data => { aisleSigns = data?.signs || {}; }).catch(() => {});

worker.onmessage = async ({ data }) => {
  if (data.type === "ready") {
    mapData = data.map;
    catalogDate(data.date);
    const previous = catalog;
    catalog = data;
    catalogChanged(data);
    if (data.mode) {
      aisleSigns = data.signs || {};
      get("catalog-mode").textContent = data.mode === "import" ? "Загруженный каталог" : "Демонстрационный каталог";
      get("catalog-clear").hidden = data.mode !== "import";
      const catalogButton = get("catalog-open");
      const catalogCaption = data.mode === "import" ? "Каталог из файла" : "Демонстрационная версия V9.7.4";
      catalogButton.setAttribute("aria-label", catalogCaption);
      catalogButton.querySelector(".wide-caption").textContent = catalogCaption;
      catalogButton.querySelector(".compact-caption").textContent = data.mode === "import" ? "Из файла" : "Демо";
    }
    if (!navigation || navigation.planVersion !== data.planVersion) {
      ++sceneTicket;
      scenePending = false;
      if (navigation) {
        clearSelectionAndRoute();
        navigation = null;
        fallbackToSvg("Загружаем план…");
      }
      recoverScene();
    } else if (previous?.generation !== data.generation) {
      clearSelectionAndRoute();
      if (query.value.trim()) request(true);
    }
  } else if (data.type === "catalog-error") {
    const mode = get("catalog-mode");
    if (mode) mode.textContent = data.message;
  } else if (data.type === "online" && data.generation === catalog?.generation) {
    catalogDate(data.date);
    if (!navigation) recoverScene();
    else if (selected && routeState === "transient") fetchDepartmentRoute(selected, false);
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
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || photoDialog.open) return;
  if (touchKeyboard.isOpen()) touchKeyboard.hide();
  else if (!list.hidden) closeChoices();
  else if (!panel.hidden) resetKioskSession();
  else return;
  event.preventDefault();
  query.focus({ preventScroll: true });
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
