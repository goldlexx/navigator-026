import { StoreMapSvgV94 } from "./map-svg-v94.js?v=993";
import { getNavigation, getRoute, getSigns, catalogChanged, routesChanged } from "./data-source.js?v=993";
import { createPanelManager } from "./panel-manager.js?v=993";

const get = id => document.getElementById(id);
const query = get("query");
document.addEventListener("contextmenu", (event) => {
  if (event.target !== query) event.preventDefault();
}, { capture: true });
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

// TEMP TEST MODE (?test=1): pass query param to worker only when explicitly enabled.
const IS_TEST_MODE = (() => {
  try { return new URLSearchParams(location.search).get("test") === "1"; } catch { return false; }
})();
const worker = new Worker(IS_TEST_MODE ? "./worker.js?v=993&test=1" : "./worker.js?v=993");
const svgV9 = new StoreMapSvgV94(mapSvgV9El, {
  onSelectDepartment: (dept, fl, zone) => inspectDepartment(dept, fl, zone),
  onSelectService: service => handleServicePick(service),
  onSelectStart: pickMapStart,
  onSelectFloor: fl => setFloorMode(fl, true),
  onSelectTransition: showTransition,
});

let map3d = null;
let StoreMap3DV94;
let map3dModule;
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
let idleWarnTimer;
let idleCountdownInterval;
let undoTimer;
let lastResetSnapshot = null;
let overlayHistoryActive = false;
let suppressHistoryPop = false;
let currentSheetState = "medium";
let lastChoicesLimit = 6;
let currentCardItem = null;
let navStack = [];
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
let webglUnavailable = false;
let webglRestoreAttempts = 0;
const MAX_WEBGL_AUTO_RESTORES = 2;
let serverOffline = false;
let transitionHint = false;
let projectsVisible = false;
let narrow = matchMedia("(max-width: 700px), (max-aspect-ratio: 1/1)");

const URL_PARAMS = (() => {
  try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); }
})();
const EXPLICIT_MODE = (() => {
  const raw = URL_PARAMS.get("mode");
  return raw === "kiosk" || raw === "mobile" ? raw : null;
})();
const EXPLICIT_IDLE_SECONDS = (() => {
  const raw = URL_PARAMS.get("idle");
  if (raw === null) return null;
  const val = Number(raw);
  return Number.isFinite(val) && val >= 0 ? val : null;
})();

function detectClientMode() {
  if (EXPLICIT_MODE) return EXPLICIT_MODE;
  const uaMobile = Boolean(navigator.userAgentData?.mobile) || /Android.*Mobile|iPhone|iPod/i.test(navigator.userAgent || "");
  const smallViewport = Math.min(window.innerWidth || 0, window.innerHeight || 0) <= 540;
  return uaMobile || smallViewport ? "mobile" : "kiosk";
}

let clientMode = detectClientMode();
let idleSeconds = EXPLICIT_IDLE_SECONDS !== null ? EXPLICIT_IDLE_SECONDS : (clientMode === "kiosk" ? 90 : 0);

function syncSessionMeta() {
  document.body.dataset.clientMode = clientMode;
  window.__navSession = { mode: clientMode, idleSeconds };
}
syncSessionMeta();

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

function formatCrossDeptFloorSummary(item, dests) {
  if (!item || item.serviceIntent) return "";
  const allDeptIds = new Set();
  if (item.dept) allDeptIds.add(Number(item.dept));
  for (const ed of item.extraDepts || []) if (ed) allDeptIds.add(Number(ed));
  for (const d of dests || []) if (d && d.dept) allDeptIds.add(Number(d.dept));
  if (allDeptIds.size <= 1) return "";
  const byFloor = new Map();
  const placedDepts = new Set();
  const addToFloor = (fl, deptId, fallbackName) => {
    const key = fl === 1 || fl === 2 ? fl : 0;
    const name = fallbackName || mapData?.departments?.[deptId] || "";
    if (!name) return;
    if (!byFloor.has(key)) byFloor.set(key, []);
    const arr = byFloor.get(key);
    if (!arr.includes(name)) arr.push(name);
    placedDepts.add(Number(deptId));
  };
  const primaryDests = (dests || []).filter(d => !d.isOtherLocation);
  const srcDests = primaryDests.length ? primaryDests : (dests || []);
  for (const d of srcDests) {
    if (!d?.dept) continue;
    addToFloor(d.floor || 0, d.dept, d.deptName || mapData?.departments?.[d.dept]);
  }
  for (const deptId of [item.dept, ...(item.extraDepts || [])]) {
    const nId = Number(deptId);
    if (!nId || placedDepts.has(nId)) continue;
    const levels = departmentFloors(nId);
    addToFloor(levels.length === 1 ? levels[0] : 0, nId, mapData?.departments?.[nId]);
  }
  const order = [1, 2, 0].filter(fl => byFloor.has(fl));
  return order.map(fl => {
    const names = byFloor.get(fl).join(", ");
    return fl ? `${fl} этаж · ${names}` : names;
  }).join(", ");
}

function resolveItemFloors(item, dests) {
  const confirmed = item.serviceIntent
    ? (item.floor ? [item.floor] : [])
    : [...new Set((dests || []).filter(place => place.floor).map(place => place.floor))].sort();
  if (confirmed.length || item.serviceIntent || !item.dept) {
    return { floors: confirmed, inferredFromDept: false };
  }
  const levels = departmentFloors(item.dept);
  if (levels.length === 1) {
    return { floors: [levels[0]], inferredFromDept: true };
  }
  return { floors: [], inferredFromDept: false };
}

function activeRenderer() {
  return currentView === "3d-v9" && map3d ? map3d : svgV9;
}

const idleWarningEl = get("idle-warning");
const undoToastEl = get("undo-toast");

function hideIdleWarning() {
  clearTimeout(idleWarnTimer);
  clearInterval(idleCountdownInterval);
  if (idleWarningEl) {
    idleWarningEl.hidden = true;
    idleWarningEl.replaceChildren();
  }
}

function hideUndoToast() {
  clearTimeout(undoTimer);
  lastResetSnapshot = null;
  if (undoToastEl) {
    undoToastEl.hidden = true;
    undoToastEl.replaceChildren();
  }
}

function showIdleWarning() {
  if (!idleWarningEl || clientMode !== "kiosk") return;
  let remaining = 15;
  const msg = el("span", `Вы ещё здесь? Сброс через ${remaining} с`);
  const contBtn = el("button", "Продолжить", "v9-toast-btn");
  contBtn.type = "button";
  contBtn.onclick = () => {
    bumpIdleTimer();
    query.focus({ preventScroll: true });
  };
  idleWarningEl.replaceChildren(makeIcon("alert"), msg, contBtn);
  idleWarningEl.hidden = false;
  clearInterval(idleCountdownInterval);
  idleCountdownInterval = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      hideIdleWarning();
      return;
    }
    msg.textContent = `Вы ещё здесь? Сброс через ${remaining} с`;
  }, 1000);
}

function hasActiveSessionState() {
  return Boolean(
    query.value.trim() || selected || !list.hidden ||
    get("services-menu")?.open || touchKeyboard.isOpen() || floorMode !== 1
  );
}

function showUndoToast(snapshot) {
  if (!undoToastEl) return;
  clearTimeout(undoTimer);
  lastResetSnapshot = snapshot;
  const msg = el("span", "Поиск и маршрут сброшены");
  const undoBtn = el("button", "Вернуть", "v9-toast-btn");
  undoBtn.type = "button";
  undoBtn.onclick = () => restoreResetSnapshot();
  undoToastEl.replaceChildren(msg, undoBtn);
  undoToastEl.hidden = false;
  undoTimer = setTimeout(hideUndoToast, 6000);
}

function restoreResetSnapshot() {
  const snap = lastResetSnapshot;
  hideUndoToast();
  if (!snap) return;
  query.value = snap.queryValue;
  clear.hidden = !snap.queryValue;
  startPoint = snap.startPoint;
  stepFree = snap.stepFree;
  if (snap.floorMode) setFloorMode(snap.floorMode, false);
  if (snap.selected) {
    selected = snap.selected;
    if (snap.lastCardArgs) renderMinimalResultCard(snap.lastCardArgs);
    syncTargetToRenderer(false);
    if (snap.route) {
      route = snap.route;
      activeRenderer()?.setRoute(route);
      updateRouteControlsInCard();
    } else if (!snap.selected.infoOnly && !snap.selected.textOnly) {
      fetchDepartmentRoute(selected, false);
    }
  }
}

let lastRenderedCardArgs = null;
let overlayHistoryBackTimer = null;

const panelManager = createPanelManager({
  list,
  servicesMenu: get("services-menu"),
  panel,
  photoDialog,
  isMobile: () => clientMode === "mobile",
  getSheetState: () => currentSheetState,
  setSheetState: state => setSheetState(state),
  closeChoices: () => closeChoices(),
  hideKeyboard: () => touchKeyboard.hide(),
});

function captureCardFrame(item) {
  const bodyEl = panel.querySelector(".v9-card-body");
  const openDetails = [];
  if (bodyEl) {
    for (const d of bodyEl.querySelectorAll("details")) {
      if (d.open) openDetails.push(d.className || d.querySelector("summary")?.textContent || "");
    }
  }
  return { kind: "card", queryValue: query.value, item, openDetails, cardScrollTop: bodyEl ? bodyEl.scrollTop : 0 };
}

function captureSearchFrame() {
  return {
    kind: "search",
    queryValue: query.value,
    choices: [...choices],
    choicesLimit: lastChoicesLimit,
    notice: status.hidden ? "" : status.textContent,
    noticeState: status.dataset.state || "",
    listScrollTop: list.scrollTop || 0,
  };
}

function restoreDetailsAndScroll(openDetails, scrollTop) {
  requestAnimationFrame(() => {
    const bodyEl = panel.querySelector(".v9-card-body");
    if (!bodyEl) return;
    for (const d of bodyEl.querySelectorAll("details")) {
      const cls = d.className || d.querySelector("summary")?.textContent || "";
      if ((openDetails || []).includes(cls)) { d.dataset.skipReveal = "1"; d.open = true; }
    }
    if (typeof scrollTop === "number" && scrollTop >= 0) bodyEl.scrollTop = scrollTop;
  });
}

function openServicesList(openGroupId = null) {
  const menu = get("services-menu");
  if (!menu) return;
  closeActiveDirection({ skipFocus: true });
  menu.open = true;
  panelManager.openServices();
  if (openGroupId) {
    const listEl = get("service-list");
    const grp = listEl?.querySelector(`#${CSS.escape ? CSS.escape(openGroupId) : openGroupId}`);
    if (grp instanceof HTMLDetailsElement) {
      for (const sibling of listEl.querySelectorAll("details.v9-service-group[open]")) {
        if (sibling !== grp) sibling.open = false;
      }
      grp.open = true;
      requestAnimationFrame(() => revealDisclosure(listEl, grp));
    }
  }
  syncOverlayHistory();
}

function navigateBack() {
  const frame = navStack.pop();
  if (!frame) { closeActiveDirection(); return; }
  if (frame.kind === "services") { openServicesList(frame.openGroupId); return; }
  if (frame.queryValue !== undefined) { query.value = frame.queryValue; clear.hidden = !query.value; }
  if (frame.kind === "card" && frame.item) {
    show(frame.item, { restoring: true });
    restoreDetailsAndScroll(frame.openDetails, frame.cardScrollTop);
    return;
  }
  if (frame.kind === "search") {
    clearSelectionAndRoute();
    choices = frame.choices || [];
    if (frame.notice) { status.textContent = frame.notice; status.dataset.state = frame.noticeState || "notice"; status.hidden = false; }
    else { status.hidden = true; delete status.dataset.state; }
    if (choices.length) { showChoices(frame.choicesLimit || 6); requestAnimationFrame(() => { list.scrollTop = frame.listScrollTop || 0; }); }
  }
}

const modalStack = [];
function topModal() {
  return modalStack.findLast(dialog => dialog.open);
}

function showOverlayDialog(dialog) {
  dialog.showModal();
  modalStack.push(dialog);
  dialog.addEventListener("close", () => {
    const index = modalStack.indexOf(dialog);
    if (index >= 0) modalStack.splice(index, 1);
    syncOverlayHistory();
  }, { once: true });
  syncOverlayHistory();
}

function hasOpenOverlay() {
  return Boolean(topModal() || get("services-menu")?.open || !list.hidden || !panel.hidden);
}

function syncOverlayHistory() {
  const anyOpen = hasOpenOverlay();
  if (anyOpen) {
    if (overlayHistoryBackTimer) {
      clearTimeout(overlayHistoryBackTimer);
      overlayHistoryBackTimer = null;
    }
    if (!overlayHistoryActive || !history.state?.navOverlay) {
      try {
        history.pushState({ navOverlay: true }, "");
        overlayHistoryActive = true;
      } catch { /* ignore history restrictions */ }
    }
  } else if (overlayHistoryActive && !overlayHistoryBackTimer) {
    // Defer history.back() so transitions like closeChoices() -> show() never exit the page (DEF-01).
    overlayHistoryBackTimer = setTimeout(() => {
      overlayHistoryBackTimer = null;
      if (!hasOpenOverlay() && overlayHistoryActive) {
        overlayHistoryActive = false;
        if (!suppressHistoryPop && history.state?.navOverlay) {
          suppressHistoryPop = true;
          history.back();
        }
      }
    }, 0);
  }
}

window.addEventListener("popstate", () => {
  if (suppressHistoryPop) {
    suppressHistoryPop = false;
    return;
  }
  if (overlayHistoryBackTimer) {
    clearTimeout(overlayHistoryBackTimer);
    overlayHistoryBackTimer = null;
  }
  overlayHistoryActive = false;
  const menu = get("services-menu");
  const dialog = topModal();
  if (dialog) {
    dialog.close();
  } else if (menu?.open) {
    menu.open = false;
    menu.querySelector("summary")?.focus({ preventScroll: true });
  } else if (!list.hidden) {
    closeChoices();
  } else if (!panel.hidden) {
    clearSelectionAndRoute();
  } else {
    return;
  }
  if (hasOpenOverlay()) {
    if (overlayHistoryBackTimer) {
      clearTimeout(overlayHistoryBackTimer);
      overlayHistoryBackTimer = null;
    }
    try {
      history.pushState({ navOverlay: true }, "");
      overlayHistoryActive = true;
    } catch { /* ignore */ }
  }
});

function syncVisualViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  document.documentElement.style.setProperty("--vv-height", `${Math.round(vv.height)}px`);
  const keyboardOpen = clientMode === "mobile" && vv.height < window.innerHeight * 0.78;
  document.body.classList.toggle("vk-open", keyboardOpen);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", syncVisualViewport);
  syncVisualViewport();
}

function setSheetState(state) {
  currentSheetState = state === "compact" || state === "expanded" || state === "collapsed" ? state : "medium";
  panel.dataset.sheet = currentSheetState;
  const toggleBtn = panel.querySelector(".v9-sheet-toggle");
  if (toggleBtn) {
    const isCollapsed = currentSheetState === "collapsed";
    const nextLabel = isCollapsed ? "Развернуть направление" : "Свернуть направление";
    toggleBtn.setAttribute("aria-label", nextLabel);
    toggleBtn.setAttribute("aria-expanded", String(!isCollapsed));
    toggleBtn.setAttribute("title", nextLabel);
    toggleBtn.replaceChildren(makeIcon(isCollapsed ? "chevron-up" : "chevron-down"));
  }
  map3d?.onLayoutChanged?.();
}

function closeActiveDirection({ skipFocus = false } = {}) {
  hideIdleWarning();
  hideUndoToast();
  if (photoDialog.open) photoDialog.close();
  ++sequence;
  clearTimeout(timer);
  closeChoices();
  choices = [];
  status.hidden = true;
  delete status.dataset.state;
  status.textContent = "";
  currentSheetState = "medium";
  delete panel.dataset.sheet;
  setProjectLayer(false);
  navStack = [];
  currentCardItem = null;
  clearSelectionAndRoute();
  panelManager.reset();
  panelManager.closeResult();
  if (!skipFocus && clientMode !== "mobile") query.focus({ preventScroll: true });
  syncOverlayHistory();
}

function resetKioskSession({ keepUndoToast = false } = {}) {
  hideIdleWarning();
  if (!keepUndoToast) hideUndoToast();
  if (photoDialog.open) photoDialog.close();
  const catDialog = get("catalog-dialog");
  if (catDialog?.open) catDialog.close();
  touchKeyboard.reset();
  closeChoices();
  choices = [];
  status.hidden = true;
  delete status.dataset.state;
  status.textContent = "";
  ++sequence;
  clearTimeout(timer);
  query.value = "";
  clear.hidden = true;
  startPoint = "info_desk";
  stepFree = false;
  const svcMenu = get("services-menu");
  svcMenu.open = false;
  const svcList = get("service-list");
  for (const grp of svcList.querySelectorAll("details.v9-service-group[open]")) grp.open = false;
  svcList.scrollTop = 0;
  panel.scrollTop = 0;
  const bodyEl = panel.querySelector(".v9-card-body");
  if (bodyEl) bodyEl.scrollTop = 0;
  delete panel.dataset.sheet;
  list.scrollTop = 0;
  window.getSelection?.()?.removeAllRanges?.();
  setProjectLayer(false);
  clearSelectionAndRoute();
  if (navigation) {
    setFloorMode(1, false);
    svgV9.reset();
    map3d?.reset(false);
    if (restoreAtIdle && !manual2d && !contextLost && !webglUnavailable && webglRestoreAttempts < MAX_WEBGL_AUTO_RESTORES) {
      webglRestoreAttempts += 1;
      activate3d();
    }
  }
  syncOverlayHistory();
}

function bumpIdleTimer() {
  clearTimeout(idleTimer);
  hideIdleWarning();
  if (!idleSeconds) return;
  if (clientMode === "kiosk" && idleSeconds >= 30) {
    idleWarnTimer = setTimeout(() => {
      if (hasActiveSessionState()) showIdleWarning();
    }, (idleSeconds - 15) * 1000);
  }
  idleTimer = setTimeout(() => resetKioskSession(), idleSeconds * 1000);
}

for (const evt of ["pointerdown", "pointerup", "keydown", "input", "change", "scroll", "wheel", "touchstart", "touchend"]) {
  document.addEventListener(evt, bumpIdleTimer, { passive: true, capture: true });
}
matchMedia("(orientation: portrait)").addEventListener("change", () => {
  if (currentSheetState === "collapsed") setSheetState("medium");
});
window.addEventListener("resize", () => {
  if (EXPLICIT_MODE && EXPLICIT_IDLE_SECONDS !== null) return;
  const nextMode = detectClientMode();
  const nextIdle = EXPLICIT_IDLE_SECONDS !== null ? EXPLICIT_IDLE_SECONDS : (nextMode === "kiosk" ? 90 : 0);
  if (nextMode !== clientMode || nextIdle !== idleSeconds) {
    clientMode = nextMode;
    idleSeconds = nextIdle;
    if (clientMode === "mobile") touchKeyboard.hide();
    else if (currentSheetState === "collapsed") setSheetState("medium");
    syncSessionMeta();
    syncVisualViewport();
    bumpIdleTimer();
  }
});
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
  get("toggle-view").disabled = !navigation || contextLost || webglUnavailable;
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
    svgV9.setProjectDepartments?.(projectsVisible ? projectServices().map(service => service.deptLink) : []);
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
  const svc = navigation?.services?.find(item =>
    item.id === serviceId || (item.feature && `${item.feature}:${item.floor}` === serviceId)
  );
  if (svc) showService(svc);
}

function pickMapStart(id) {
  startPoint = id;
  if (selected) fetchDepartmentRoute(selected);
  else {
    const start = navigation.starts.find(point => point.id === id);
    status.textContent = `Точка старта: ${start.label}`;
    status.dataset.state = "notice";
    status.hidden = false;
  }
}

function showTransition() {
  if (!route?.segments.some(segment => segment.toFloor)) return;
  transitionHint = true;
  updateRouteControlsInCard();
}

function activate3d() {
  if (!map3d) return init3d();
  if (contextLost || webglUnavailable) return false;
  restoreAtIdle = false;
  currentView = "3d-v9";
  webglNotice.hidden = true;
  syncViewUI();
  map3d.setFloorMode(floorMode, false);
  map3d.setProjectDepartments?.(projectsVisible ? projectServices().map(service => service.deptLink) : []);
  syncTargetToRenderer(false);
  map3d.setRoute(route);
  map3d.setActive(true);
  if (route) map3d.fitRoute(false);
  else map3d.reset(false);
  return true;
}

function init3d() {
  if (manual2d || webglUnavailable) {
    fallbackToSvg(webglUnavailable ? "Схема 2D · 3D недоступна" : "Схема 2D");
    return false;
  }
  if (!StoreMap3DV94) {
    const scene = navigation;
    fallbackToSvg("Схема 2D · загружаем 3D");
    map3dModule ??= import("./map3d-v94.js?v=993").catch(() => null);
    map3dModule.then(module => {
      if (navigation !== scene || map3d) return;
      StoreMap3DV94 = module?.StoreMap3DV94;
      webglUnavailable = !StoreMap3DV94;
      init3d();
    });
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
      onSelectStart: pickMapStart,
      onSelectFloor: fl => setFloorMode(fl, true),
    });
    map3d.mount(navigation, mapData.departments);
    return activate3d();
  } catch {
    map3d?.dispose();
    map3d = null;
    map3dHost.replaceChildren();
    webglUnavailable = true;
    fallbackToSvg("Схема 2D · 3D недоступна");
    return false;
  }
}

function syncTargetToRenderer(animate = false) {
  if (!navigation) return;
  let targetDept = null;
  if (selected?.feature) {
    targetDept = { service: selected.service, feature: selected.feature, floor: selected.floor };
  } else if (selected?.service && !selected.infoOnly) {
    targetDept = {
      service: selected.service,
      feature: selected.feature,
      floor: selected.floor,
      ...(selected.dept ? { dept: selected.dept } : {}),
      ...(selected.zone ? { zone: selected.zone } : {}),
    };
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
    image.src = `/plan/${f}.svg`;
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
get("restart-session").onclick = () => {
  if (clientMode === "mobile" && (selected || query.value.trim())) {
    const snap = {
      queryValue: query.value,
      selected,
      route,
      startPoint,
      stepFree,
      floorMode,
      lastCardArgs: lastRenderedCardArgs,
    };
    resetKioskSession({ keepUndoToast: true });
    showUndoToast(snap);
    return;
  }
  resetKioskSession();
  query.focus();
};
get("toggle-view").onclick = () => {
  manual2d = currentView === "3d-v9";
  if (manual2d) fallbackToSvg();
  else if (activate3d()) webglRestoreAttempts = 0;
};
narrow.addEventListener("change", () => {
  if (currentSheetState === "collapsed") setSheetState("medium");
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
  showOverlayDialog(photoDialog);
}

function hideResultCard() {
  panel.hidden = true;
  panel.replaceChildren();
  delete panel.dataset.sheet;
  lastRenderedCardArgs = null;
  document.body.classList.remove("has-result");
  map3d?.onLayoutChanged?.();
  syncOverlayHistory();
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
    if (target.zone === "2-15-2") params.set("aisle", "C");
    else if (!target.deptLink && Number.isInteger(target.aisle)) params.set("aisle", target.aisle);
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
  if (transient && attempt < 12) {
    if (attempt === 3) worker.postMessage({ type: "refresh" });
    const delay = attempt < 3 ? [600, 1500, 4000][attempt] : 5000;
    routeRetry = setTimeout(() => {
      if (ticket === routeTicket && selected === target) fetchDepartmentRoute(target, followStart, attempt + 1);
    }, delay);
  }
  activeRenderer().setRoute(route);
  // Active navigation defaults to showing the current leg on the starting floor (never hides leg 1)
  if (route && followStart && floorMode === floorAtRequest && floorMode !== "both") {
    const origin = navigation.starts.find(start => start.id === startPoint)?.floor;
    setFloorMode(origin || route.floors[0] || target.floor);
  }
  updateRouteControlsInCard();
}

function validateRouteForTarget(r, item, liftOnly) {
  if (!r || r.status !== "ROUTE_AVAILABLE" || !item || item.infoOnly || !r.destination) return false;
  if (!Array.isArray(r.segments) || (!r.segments.length && !r.alreadyNear) || !Array.isArray(r.floors) || !r.floors.length) return false;
  const d = r.destination;
  const t = item.deptLink || item;
  const isService = r.scope === "service";
  if (isService) {
    if (!item.service || (item.deptLink && !item.project) || d.service !== item.service) return false;
  } else if (r.scope === "department") {
    if (d.department !== Number(t.dept) || d.floor !== Number(t.floor)) return false;
    if (item.zone === "2-15-2" && d.zone !== item.zone) return false;
  } else {
    return false;
  }
  let curFloor = r.floors[0];
  for (const seg of r.segments) {
    if (!seg || seg.floor !== curFloor) return false;
    if (seg.kind === "walk" && seg.toFloor == null) continue;
    if (!["elevator", "travelator_up", "travelator_down"].includes(seg.kind)) return false;
    if (liftOnly && seg.kind !== "elevator") return false;
    if (seg.kind === "travelator_up" && seg.toFloor <= curFloor) return false;
    if (seg.kind === "travelator_down" && seg.toFloor >= curFloor) return false;
    curFloor = seg.toFloor;
  }
  return curFloor === d.floor;
}

function updateRouteControlsInCard() {
  const slot = panel.querySelector(".v9-route-slot");
  if (!slot) return;
  const activeId = slot.contains(document.activeElement) ? document.activeElement.id : "";
  if (activeId) focusedRouteControl = activeId;
  slot.replaceChildren();
  if (!route || !navigation) {
    if (!routeState) {
      if (selected?.demoIncompatible) {
        slot.append(el("p", "Маршрут по демонстрационной карте не строится: адреса загруженного каталога не совместимы с демо-схемой.", "v9-route-precision"));
        return;
      }
      if (selected && !selected.infoOnly && (
        !selected.floor || selected.textOnly || selected.unconfirmedSecondaryZone ||
        (!selected.service && !navigation?.departmentDestinations?.[`${(selected.deptLink || selected).dept}:${(selected.deptLink || selected).floor}`])
      )) {
        slot.append(el("p", "Точный маршрут не строится: расположение требует уточнения у сотрудника.", "v9-route-precision"));
      }
      return;
    }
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
  if (!validateRouteForTarget(route, selected, stepFree)) {
    slot.append(el("p", "Полученные шаги маршрута не соответствуют выбранной цели. Повторите построение.", "v9-transition-badge"));
    return;
  }

  const box = el("div", "", "v9-route-options");
  let stepDetails = null;
  let precisionText = "";
  if (route.precision === "department" && Number.isInteger(route.requestedAisle)) {
    precisionText = `Маршрут до отдела. Товар: аллея ${route.requestedAisle}.`;
  } else if (route.destination?.zone === "2-15-2") {
    precisionText = "Маршрут до малой зоны отдела «Кухни».";
  } else if (route.precision === "department" && (selected?.project || selected?.consultation)) {
    precisionText = "Маршрут до подхода к отделу. Точное место специалиста не подтверждено.";
  } else if (route.precision === "department") {
    precisionText = "Маршрут до подтверждённого подхода к отделу.";
  } else if (route.precision === "aisle" && route.destination?.aisle != null) {
    precisionText = `Маршрут до подхода к аллее №${route.destination.aisle}.`;
  } else if (route.precision === "approximate-consultation") {
    precisionText = "Маршрут до зоны консультации отдела.";
  } else if (route.scope === "service") {
    precisionText = "Маршрут до подтверждённого ориентира.";
  }
  if (precisionText) box.append(el("p", precisionText, "v9-route-precision"));

  const instructions = route.instructions || [];
  if (instructions.length && !route.alreadyNear) {
    const displayedFloor = floorMode === "both" ? route.floors[0] : floorMode;
    if (route.floors.length > 1 && displayedFloor === route.destination.floor) {
      const dir = displayedFloor > route.floors[0] ? "подъёма" : "спуска";
      box.append(el("p", `Просмотр ${displayedFloor} этажа · участок после ${dir}`, "v9-floor-leg-note"));
    }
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
  const startLabel = el("label", "Точка старта (ориентир)", "v9-start-label");
  startLabel.htmlFor = "route-start";
  const select = document.createElement("select");
  select.id = "route-start";
  select.setAttribute("aria-label", "Точка старта (ориентир)");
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
  startRow.append(startLabel, select);
  if (route.alreadyNear) {
    box.append(el("p", "Вы уже рядом с нужной точкой", "v9-transition-badge"));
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

function groupPlacesForCard(places, { isExact = false, verifiedAdjacency = new Set() } = {}) {
  const rank = {
    "Место продажи": 0,
    "Выдача сотрудником": 1,
    "Подиум": 2,
    "Центральная аллея": 3,
    "Периферия": 4,
    "Подиум · образец": 5,
    "Образец": 6,
    "Образец · периферия": 7,
    "Экспозиция": 8,
  };
  const buckets = new Map();
  for (const place of places) {
    const { raw } = place;
    const floor = raw.floor || null;
    const displayType = raw.displayType || "Выкладка";
    const key = `${floor ?? "?"}:${displayType}`;
    if (!buckets.has(key)) buckets.set(key, { floor, displayType, items: [] });
    buckets.get(key).items.push(place);
  }
  const groups = [...buckets.values()].sort((a, b) =>
    (a.floor ?? 99) - (b.floor ?? 99) || (rank[a.displayType] ?? 9) - (rank[b.displayType] ?? 9)
  );
  for (const group of groups) {
    group.items.sort((a, b) => {
      const aa = a.raw.aisle;
      const bb = b.raw.aisle;
      if (Number.isInteger(aa) && Number.isInteger(bb)) return aa - bb;
      if (Number.isInteger(aa)) return -1;
      if (Number.isInteger(bb)) return 1;
      return String(a.chipLabel).localeCompare(String(b.chipLabel), "ru");
    });
    group.ranges = [];
    if (!isExact && verifiedAdjacency.size) {
      let run = [];
      for (const item of group.items) {
        const prev = run.at(-1);
        const adjacent = prev && group.floor && Number.isInteger(item.raw.aisle) && Number.isInteger(prev.raw.aisle) &&
          item.raw.aisle === prev.raw.aisle + 1 && prev.raw.zone && prev.raw.zone === item.raw.zone &&
          verifiedAdjacency.has(JSON.stringify([item.raw.dept, group.floor, item.raw.zone, prev.raw.aisle, item.raw.aisle]));
        if (!adjacent && run.length) {
          group.ranges.push(run);
          run = [];
        }
        run.push(item);
      }
      if (run.length) group.ranges.push(run);
    }
  }
  return groups;
}

function pluralizeRu(n, one, few, many) {
  const abs = Math.abs(Number(n) || 0) % 100;
  const rem = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (rem > 1 && rem < 5) return few;
  if (rem === 1) return one;
  return many;
}

function renderMinimalResultCard(args) {
  const {
    title, deptName, floor, floorTextOverride, aisle, officialName, photoUrl,
    note, places, onPickPlace, deptAisles, actionButton, service = false, focusPlace = false,
    consultation = null, placeBadge = "", isExact = false, brandGroups = null,
    subtitleLabel = "",
  } = args;
  lastRenderedCardArgs = args;
  if (args._item) currentCardItem = args._item;
  panel.replaceChildren();
  panel.hidden = false;
  document.body.classList.add("has-result");

  // Pinned header (stays visible even when user expands "Другие места" or scrolls instructions)
  const header = el("div", "", "v9-card-header");
  const handle = el("div", "", "v9-sheet-handle");
  handle.setAttribute("aria-hidden", "true");
  let dragStartY = 0;
  let draggingSheet = false;
  handle.addEventListener("pointerdown", e => {
    if (clientMode !== "mobile") return;
    dragStartY = e.clientY;
    draggingSheet = true;
    handle.setPointerCapture?.(e.pointerId);
  });
  handle.addEventListener("pointerup", e => {
    if (!draggingSheet) return;
    draggingSheet = false;
    const dy = e.clientY - dragStartY;
    if (dy < -36) setSheetState(currentSheetState === "collapsed" ? "medium" : currentSheetState === "compact" ? "medium" : "expanded");
    else if (dy > 36) setSheetState(currentSheetState === "expanded" ? "medium" : currentSheetState === "medium" ? "collapsed" : "collapsed");
  });
  handle.addEventListener("pointercancel", () => { draggingSheet = false; });
  header.append(handle);

  const headRow = el("div", "", "v9-card-head-row");
  if (navStack.length > 0 || service) {
    const isServiceBack = navStack.at(-1)?.kind === "services" || (!navStack.length && Boolean(service));
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "v9-card-back";
    backBtn.setAttribute("aria-label", isServiceBack ? "Вернуться к списку услуг" : "Назад к предыдущему списку");
    backBtn.textContent = isServiceBack ? "← К услугам" : "← Назад";
    backBtn.onclick = e => {
      e.stopPropagation();
      if (navStack.length) navigateBack();
      else openServicesList();
    };
    headRow.append(backBtn);
  }
  headRow.append(el("h2", title, "v9-card-title"));

  const actions = el("div", "", "v9-card-top");
  const sheetBtn = document.createElement("button");
  sheetBtn.type = "button";
  sheetBtn.className = "v9-icon-btn v9-sheet-toggle";
  sheetBtn.onclick = () => {
    setSheetState(currentSheetState === "collapsed" ? "medium" : "collapsed");
  };
  actions.append(sheetBtn);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "v9-icon-btn v9-card-close";
  closeBtn.setAttribute("aria-label", "Закрыть маршрут и карточку");
  closeBtn.append(makeIcon("close"));
  closeBtn.onclick = e => {
    e.stopPropagation();
    closeActiveDirection();
  };
  actions.append(closeBtn);
  headRow.append(actions);
  header.append(headRow);

  const subParts = [];
  if (floorTextOverride) subParts.push(floorTextOverride);
  else if (floor) subParts.push(`${floor} этаж`);
  else subParts.push("Этаж уточняется");
  if (service) {
    subParts.push("Сервис");
  } else if (subtitleLabel) {
    subParts.push(subtitleLabel);
  } else if (deptName && norm(deptName) !== norm(title)) {
    subParts.push(`Отдел «${deptName}»`);
  }
  header.append(el("p", subParts.join(" · "), "v9-card-sub"));
  if (placeBadge) header.append(el("p", placeBadge, "v9-place-badge"));
  panel.append(header);

  // Scrollable body
  const body = el("div", "", "v9-card-body");

  if (Number.isInteger(aisle)) {
    const signName = (officialName || "").trim() || (deptName ? `Аллея · ${deptName}` : "Аллея");
    const sign = el("div", "", "aisle-sign");
    sign.setAttribute("aria-label", [`Указатель аллеи ${aisle}`, signName].filter(Boolean).join(". "));
    sign.append(el("span", signName, "aisle-sign-name"));
    sign.append(el("span", aisle, "aisle-sign-number"));
    body.append(sign);
  }

  if (photoUrl) {
    const photo = document.createElement("button");
    photo.type = "button";
    photo.className = "v9-sign-photo";
    photo.append(makeIcon("photo"), el("span", "Фото указателя"));
    photo.onclick = () => openPhotoDialog(photoUrl, `${floor} этаж · ${deptName} · Аллея №${aisle}`);
    body.append(photo);
  }

  body.append(el("div", "", "v9-route-slot"));

  if (note) {
    body.append(el("p", note, "v9-card-note"));
  }

  if (actionButton) {
    const act = el("button", actionButton.label, "v9-secondary-route-btn");
    act.type = "button";
    act.onclick = actionButton.onClick;
    body.append(act);
  }

  if (deptAisles?.length) {
    const details = el("details", "", "v9-places-details v9-dept-aisles");
    details.open = true;
    details.append(el("summary", `Аллеи отдела (${deptAisles.length})`));
    const wrap = el("div", "", "v9-dept-aisle-list");
    for (const a of deptAisles) {
      const sign = el("div", "", "aisle-sign v9-dept-aisle-sign");
      const nameText = (a.label || "").trim() || "Аллея";
      sign.append(el("span", nameText, "aisle-sign-name"));
      sign.append(el("span", a.aisle, "aisle-sign-number"));
      wrap.append(sign);
    }
    details.append(wrap);
    body.append(details);
  }

  if (brandGroups?.length) {
    const details = el("details", "", "v9-places-details v9-brand-groups");
    details.open = true;
    details.dataset.skipReveal = "1";
    details.append(el("summary", `Товарные группы (${brandGroups.length})`));
    const options = el("div", "", "v9-places-list");
    for (const g of brandGroups) {
      const chip = el("button", `${g.label} (${g.count})`, "v9-place-chip");
      chip.type = "button";
      chip.onclick = () => { if (currentCardItem) navStack.push(captureCardFrame(currentCardItem)); show(g, { fromNested: true }); };
      options.append(chip);
    }
    details.append(options);
    body.append(details);
  }

  if (places?.length > 1) {
    const collapse = !isExact && places.length > 3;
    const wrap = el(collapse ? "details" : "div", "", "v9-places-details");
    if (collapse) {
      wrap.open = focusPlace;
      if (focusPlace) wrap.dataset.skipReveal = "1";
      wrap.append(el("summary", `Другие места (${places.length})`));
    }
    const addOption = (p, targetList) => {
      const chip = el("button", p.chipLabel, "v9-place-chip");
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(p.active));
      chip.onclick = () => onPickPlace(p.raw, true);
      targetList.append(chip);
    };
    if (!collapse) {
      const options = el("div", "", "v9-places-list");
      for (const place of places) addOption(place, options);
      wrap.append(options);
    } else {
      for (const grp of groupPlacesForCard(places, { isExact })) {
        const group = el("section", "", "v9-address-group");
        const heading = [grp.floor ? `${grp.floor} этаж` : "Этаж уточняется", grp.displayType];
        group.append(el("h3", heading.join(" · ")));
        const options = el("div", "", "v9-places-list");
        for (const place of grp.items) addOption(place, options);
        group.append(options);
        wrap.append(group);
      }
    }
    body.append(wrap);
  }
  if (consultation) {
    const details = el("details", "", "v9-places-details");
    details.append(el("summary", consultation.name), el("p", consultation.note, "v9-card-note"));
    const button = el("button", "Маршрут к отделу консультации", "v9-transfer-btn");
    button.type = "button";
    button.onclick = () => {
      showService(consultation);
      panel.querySelector(".v9-card-close")?.focus({ preventScroll: true });
    };
    details.append(button);
    body.append(details);
  }

  body.append(el("p", "Навигатор работает в тестовом режиме — выкладка в зале может меняться. Если товара нет на указанной аллее, обратитесь к сотруднику отдела.", "v9-test-note"));
  panel.append(body);
  panelManager.openResult();
  setSheetState("medium");
  updateRouteControlsInCard();
  map3d?.onLayoutChanged?.();
  syncOverlayHistory();
  if (focusPlace) {
    // Keep the gold aisle badge & next-step card visible right after selecting a place chip
    body.scrollTop = 0;
    const activeChip = body.querySelector(".v9-place-chip[aria-pressed=true]");
    activeChip?.focus({ preventScroll: true });
  }
}

function collectDepartmentAisles(dept, fl) {
  const byNum = new Map();
  const add = (aisle, label) => {
    const num = Number(aisle);
    if (!Number.isInteger(num) || num <= 0) return;
    const prev = byNum.get(num);
    const cleanLabel = String(label || "").trim();
    if (!prev) byNum.set(num, { aisle: num, label: cleanLabel });
    else if (!prev.label && cleanLabel) prev.label = cleanLabel;
  };
  for (const a of dept.confirmedAisles || []) {
    const reg = mapData?.locations?.[`${dept.dept}:${a.aisle}`];
    const sign = aisleSigns?.[`${fl}:${dept.dept}:${a.aisle}`];
    add(a.aisle, sign?.officialName || a.label || reg?.label || "");
  }
  const levels = departmentFloors(dept.dept);
  for (const [k, loc] of Object.entries(mapData?.locations || {})) {
    const [dStr, aStr] = k.split(":");
    if (Number(dStr) !== dept.dept) continue;
    if (!/^\d+$/.test(aStr)) continue;
    const num = Number(aStr);
    const locFloor = loc?.floor || (levels.length === 1 ? levels[0] : null);
    if (locFloor !== fl) continue;
    const sign = aisleSigns?.[`${fl}:${dept.dept}:${num}`];
    add(num, sign?.officialName || loc?.label || "");
  }
  return [...byNum.values()].sort((a, b) => a.aisle - b.aisle);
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

  const deptFloors = departmentFloors(dept.dept);
  const isTwoFloorOnF1 = fl === 1 && deptFloors.length > 1;
  const primaryZone = dept.zones.find(z => z.primary) || dept.zones[0];
  const pickedZone = dept.zones.find(z => z.id === zone);
  const targetZone = isTwoFloorOnF1 ? primaryZone.id : zone;
  const isCleaningIsland = zone === "1-11-2";
  const isUnconfirmedSecondary = !isTwoFloorOnF1 && !isCleaningIsland && dept.zones.length > 1 && pickedZone && !pickedZone.primary && !pickedZone.hasConfirmedApproach;
  const deptAisles = collectDepartmentAisles(dept, fl);

  if (isCleaningIsland) {
    selected = {
      service: "cleaning_island:1",
      dept: dept.dept,
      deptName: dept.name,
      floor: fl,
      aisle: "C",
      title: pickedZone?.label || "Уборка",
      kind: "Островок",
      zone: "1-11-2",
      approximate: false,
      unconfirmedSecondaryZone: false,
      textOnly: false,
    };
    setFloorMode(fl);
    renderMinimalResultCard({
      title: "Островок «Уборка»",
      deptName: dept.name,
      floor: fl,
      note: "Чистящие, моющие и хозяйственные товары (1 этаж, между «Хранением» и «Скобяными изделиями»).",
      actionButton: {
        label: "Показать весь отдел «Краски»",
        onClick: () => inspectDepartment(deptId, fl, primaryZone.id),
      },
    });
    syncTargetToRenderer(true);
    fetchDepartmentRoute(selected, false);
    return;
  }

  if (isUnconfirmedSecondary) {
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
    renderMinimalResultCard({
      title: dept.shortName || dept.name,
      deptName: dept.name,
      floor: fl,
      note: "Для этого блока отдела отдельный подход не подтверждён. Вы можете построить маршрут к основному блоку отдела.",
      deptAisles,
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
    title: pickedZone?.label || dept.name,
    kind: "Отдел",
    zone: targetZone,
    approximate: false,
    unconfirmedSecondaryZone: false,
    textOnly: false,
  };
  setFloorMode(fl);
  const f2Dept = isTwoFloorOnF1 ? navigation.floors["2"]?.departments?.find(d => d.dept === Number(deptId)) : null;
  const f2Zone = f2Dept?.zones?.find(z => z.primary) || f2Dept?.zones?.[0];
  renderMinimalResultCard({
    title: pickedZone?.label || dept.shortName || dept.name,
    deptName: dept.name,
    floor: fl,
    floorTextOverride: deptFloors.length > 1 ? `${fl} этаж (отдел на 1 и 2 этажах)` : undefined,
    aisle: null,
    officialName: "",
    photoUrl: null,
    note: isTwoFloorOnF1
      ? `Отдел «${dept.name}» расположен на 1 и 2 этажах. Маршрут построен к подтверждённой зоне отдела на 1 этаже.`
      : "",
    deptAisles,
    actionButton: isTwoFloorOnF1 && f2Zone ? {
      label: "Показать отдел на 2 этаже",
      onClick: () => inspectDepartment(deptId, 2, f2Zone.id),
    } : null,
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
      zone: primaryZone?.id || null,
      deptLink: { dept, floor },
      project: Boolean(service.project),
      consultation: Boolean(service.consultation),
    };
    renderMinimalResultCard({
      title: service.name,
      deptName: deptObj?.name || "Сервисы магазина",
      floor,
      note: service.note,
      service: true,
    });
    if ((service.project || service.consultation) && floorMode !== "both") setFloorMode(floor);
    syncTargetToRenderer(false);
    fetchDepartmentRoute(selected, !(service.project || service.consultation));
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

const PROJECT_SERVICE_ORDER = [
  "service_bath_design:2",
  "service_kitchen_design:2",
  "service_storage_design:2",
  "service_joinery_design:2",
];

function sortProjectServices(items) {
  return [...items].sort((a, b) => {
    const ia = PROJECT_SERVICE_ORDER.indexOf(a.id);
    const ib = PROJECT_SERVICE_ORDER.indexOf(b.id);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

function projectServices() {
  return sortProjectServices((navigation?.services || []).filter(service => service.project && service.deptLink));
}

function consultationServices() {
  return sortProjectServices((navigation?.services || []).filter(service => (service.project || service.consultation) && service.deptLink));
}

function setProjectLayer(enabled) {
  projectsVisible = enabled;
  const targets = enabled ? projectServices().map(service => service.deptLink) : [];
  map3d?.setProjectDepartments?.(targets);
  svgV9.setProjectDepartments?.(targets);
  get("project-toggle")?.setAttribute("aria-pressed", String(enabled));
}

// Scroll just the active surface, never the map or the document.
function revealDisclosure(scroller, details) {
  if (!details.open || !scroller.contains(details) || !scroller.clientHeight) return;
  const frame = scroller.getBoundingClientRect();
  const box = details.getBoundingClientRect();
  const top = frame.top + 6;
  const bottom = frame.bottom - 6;
  if (box.top < top || box.height > bottom - top) scroller.scrollTop += box.top - top;
  else if (box.bottom > bottom) scroller.scrollTop += box.bottom - bottom;
}

panel.addEventListener("toggle", event => {
  const details = event.target;
  if (details instanceof HTMLDetailsElement && details.open) {
    if (details.dataset.skipReveal) {
      delete details.dataset.skipReveal;
      return;
    }
    const scroller = panel.querySelector(".v9-card-body") || panel;
    requestAnimationFrame(() => revealDisclosure(scroller, details));
  }
}, true);

function populateServiceMenu() {
  const list = get("service-list");
  list.replaceChildren();
  const projects = projectServices();
  const consultations = consultationServices();
  const all = navigation.services || [];

  const serviceButton = service => {
    const label = service.menuLabel || (service.floor ? `${service.name} · ${service.floor} этаж` : service.name);
    const button = el("button", label, "v9-transfer-btn");
    button.type = "button";
    button.dataset.service = service.id;
    button.onclick = () => {
      const openGroupId = button.closest("details.v9-service-group")?.id || null;
      navStack = [{ kind: "services", openGroupId }];
      get("services-menu").open = false;
      showService(service);
      panel.querySelector(".v9-card-close")?.focus({ preventScroll: true });
    };
    return button;
  };

  const appendGroup = (id, name, entries) => {
    if (!entries.length) return;
    const group = el("details", "", "v9-service-group");
    group.id = id;
    const items = el("div", "", "v9-service-items");
    group.append(el("summary", name), items);
    for (const entry of entries) items.append(serviceButton(entry));
    group.ontoggle = () => {
      if (!group.open) return;
      for (const sibling of list.querySelectorAll("details.v9-service-group[open]")) {
        if (sibling !== group) sibling.open = false;
      }
      requestAnimationFrame(() => revealDisclosure(list, group));
    };
    list.append(group);
  };

  if (projects.length) {
    const toggle = el("button", "Проектные отделы на карте", "v9-transfer-btn");
    toggle.type = "button";
    toggle.id = "project-toggle";
    toggle.setAttribute("aria-pressed", String(projectsVisible));
    toggle.onclick = () => {
      setProjectLayer(!projectsVisible);
      if (projectsVisible && floorMode !== "both") setFloorMode(projects[0].deptLink.floor);
    };
    list.append(toggle);
  }

  appendGroup("project-group", "Проектные отделы и консультации", consultations);

  const direct = all.filter(s =>
    s.id === "customer_service:1" || s.id === "info_desk:1" || s.id === "service_woodcut:1" || s.id === "pickup:1"
  );
  for (const service of direct) list.append(serviceButton(service));

  appendGroup("group-checkouts", "Кассы", all.filter(s => s.feature === "checkouts_bank" && !s.infoOnly));
  appendGroup("group-exits", "Входы и выходы", all.filter(s => s.category === "exit" && !s.infoOnly));
  appendGroup("group-transfers", "Лифт и траволаторы", all.filter(s =>
    (s.feature === "elevator" || s.feature === "travelators") && !s.infoOnly
  ));
  appendGroup("group-dept-services", "Услуги в отделах", all.filter(s => s.category === "dept_service" && !s.infoOnly));
  appendGroup("group-info", "Справочно (без маршрута)", all.filter(s => s.infoOnly));

  get("services-menu").hidden = !list.children.length;
}

// TEMP TEST MODE (?test=1): helper to detect loaded XLSX catalog.
const isTestXlsxCatalog = () => catalog?.mode === "test-xlsx";

function destinationSet(item) {
  const testXlsx = isTestXlsxCatalog();
  const deptName = mapData.departments[item.dept] || item.department || "";
  const levels = departmentFloors(item.dept);
  const out = [];
  const retailByKey = new Map();

  const mainLocs = item.locations || [];
  const otherLocs = item.otherLocations || [];
  const hasCrossDept = new Set(
    [...mainLocs, ...otherLocs].map(l => l.dept ?? item.dept).concat(item.extraDepts || []).filter(Boolean).map(Number)
  ).size > 1;
  for (const loc of [...mainLocs, ...otherLocs]) {
    const isCleaningIslandLoc = (loc.dept ?? item.dept) === 11 && loc.aisle === "C" && (item.subgroups || []).some(s => s === 1150 || s === 1165);
    const isOtherLocation = otherLocs.includes(loc);
    const locDept = loc.dept ?? item.dept;
    const locDeptName = mapData.departments[locDept] || deptName;
    const locLevels = departmentFloors(locDept);
    const meta = mapData.locations[locDept + ":" + loc.aisle] || {};
    if (/^(?:\d*Z\d*)$/i.test(String(loc.aisle ?? "")) || meta.access === "staff_only") continue;
    const key = "K:" + loc.aisle + ":" + loc.floor;
    const staff = meta.access === "staff_assisted" || (item.navigation?.key === key && item.navigation.staff);
    const numeric = typeof loc.aisle === "number";
    const navFloorForAisle = locLevels.length > 1
      ? ([1, 2].find(f => navigation?.zoneByAisle?.[`${f}:${locDept}:${loc.aisle}`]) || null)
      : null;
    const confirmedFloor = loc.floor || meta.floor || navFloorForAisle || (locLevels.length === 1 && !["PM", "SZ"].includes(loc.aisle) ? locLevels[0] : null);
    const isPodium = ["PM", "SZ"].includes(loc.aisle);
    const isCentral = loc.aisle === "C";
    const podium = isCleaningIslandLoc
      ? (navigation?.podiumDestinations?.["11:C:1"] || { service: "cleaning_island:1", zone: "1-11-2", note: "Островок «Уборка» (чистящие и моющие средства) — 1 этаж, между «Хранением» и «Скобяными изделиями»." })
      : navigation?.podiumDestinations?.[`${locDept}:${loc.aisle}:${confirmedFloor}`];
    const hasCompatDeptRoute = Boolean(confirmedFloor && navigation?.departmentDestinations?.[`${locDept}:${confirmedFloor}`]);
    const textOnly = isPodium ? !podium : (testXlsx ? !hasCompatDeptRoute : false);
    const guide = (meta.guide || "").trim();
    const podiumNote = isPodium ? podium?.note || "Отдельный подиум. Уточните у сотрудника." : "";
    const note = [
      podiumNote,
      guide && !podiumNote.includes(guide) ? guide : "",
      !confirmedFloor && locLevels.length > 1 ? "Товар в двухэтажном отделе — уточните этаж у сотрудника." : "",
      staff && !guide.includes("сотрудник") ? "Получение у сотрудника отдела." : "",
    ].filter(Boolean).join(" ");

    const entry = {
      ...meta,
      ...loc,
      floor: confirmedFloor,
      key,
      dept: locDept,
      deptName: locDeptName,
      metaLabel: numeric ? (meta.label || "") : "",
      chipLabel: isCleaningIslandLoc
        ? "Островок «Уборка» · 1 эт."
        : (loc.isExpoPrimary && numeric ? `Экспозиция · №${loc.aisle}` : numeric ? `Аллея №${loc.aisle}` : meta.label || "Выкладка") + (confirmedFloor ? ` · ${confirmedFloor} эт.` : "") + (hasCrossDept && locDeptName ? ` · ${locDeptName}` : ""),
      ...podium,
      isOtherLocation,
      textOnly,
      ...(testXlsx && textOnly ? { demoIncompatible: true } : {}),
      approximate: Boolean(meta.anchor?.provisional),
      hasSample: false,
      displayType: loc.isExpoPrimary ? "Экспозиция" : staff ? "Выдача сотрудником" : isPodium ? "Подиум" : isCentral ? "Центральная аллея" : "Место продажи",
      note: loc.isExpoPrimary ? ["Образец на экспозиции. За товаром обратитесь к сотруднику.", note].filter(Boolean).join(" ") : note,
    };
    out.push(entry);
    if ((numeric || podium) && confirmedFloor) retailByKey.set(`${confirmedFloor}:${loc.aisle}`, entry);
  }

  if (item.peripheryLocations?.length) {
    const singleFloor = levels.length === 1 ? levels[0] : null;
    const hasCompatDeptRoute = Boolean(singleFloor && navigation?.departmentDestinations?.[`${item.dept}:${singleFloor}`]);
    const textOnly = testXlsx ? !hasCompatDeptRoute : false;
    out.push({
      chipLabel: "Периферия" + (singleFloor ? ` · ${singleFloor} эт.` : ""),
      key: "P:" + item.peripheryLocations[0].zone,
      dept: item.dept,
      deptName,
      floor: singleFloor,
      textOnly,
      ...(testXlsx && textOnly ? { demoIncompatible: true } : {}),
      displayType: "Периферия",
      note: singleFloor
        ? "Выкладка по периметру отдела. Уточните у сотрудника."
        : "Периферия двухэтажного отдела — уточните этаж у сотрудника.",
    });
  }

  for (const loc of item.expoLocations || []) {
    const isCross = loc.kind === "cross";
    const meta = loc.aisle && !loc.foreign ? mapData.locations[item.dept + ":" + loc.aisle] : null;
    if (/^(?:\d*Z\d*)$/i.test(String(loc.aisle ?? "")) || meta?.access === "staff_only") continue;
    const isPodium = ["PM", "SZ"].includes(loc.aisle);
    const crossDept = isCross && loc.hostDept ? Number(loc.hostDept) : item.dept;
    const crossLevels = departmentFloors(crossDept);
    const navFloorForAisle = crossLevels.length > 1 && loc.aisle != null
      ? ([1, 2].find(f => navigation?.zoneByAisle?.[`${f}:${crossDept}:${loc.aisle}`]) || null)
      : null;
    const confirmedFloor = loc.floor || meta?.floor || navFloorForAisle || (!isPodium && crossLevels.length === 1 ? crossLevels[0] : null);
    const numeric = Number.isInteger(loc.aisle);
    const podium = navigation?.podiumDestinations?.[`${item.dept}:${loc.aisle}:${confirmedFloor}`];
    const hasCompatDeptRoute = !isCross && Boolean(confirmedFloor && navigation?.departmentDestinations?.[`${item.dept}:${confirmedFloor}`]);
    const textOnly = isCross
      ? (loc.foreign || !confirmedFloor || !navigation?.departmentDestinations?.[`${crossDept}:${confirmedFloor}`])
      : isPodium
        ? !podium
        : (testXlsx ? !hasCompatDeptRoute : false);
    // Merge duplicate expo chip into existing retail aisle chip (A-14)
    if (!isCross && (numeric || podium) && confirmedFloor && retailByKey.has(`${confirmedFloor}:${loc.aisle}`)) {
      const existing = retailByKey.get(`${confirmedFloor}:${loc.aisle}`);
      if (existing.isExpoPrimary) continue;
      if (!existing.hasSample) {
        existing.hasSample = true;
        existing.chipLabel += " (+ образец)";
      }
      continue;
    }
    const baseChip = isCross
      ? (numeric ? `Кросс · №${loc.aisle}` : (loc.label || "Кросс-выкладка"))
      : numeric
        ? `Образец · №${loc.aisle}`
        : isPodium && meta?.label
          ? meta.label
          : loc.kind === "periphery"
            ? "Образец · периферия"
            : (loc.label || "Экспозиция");
    const displayType = isCross
      ? "Кросс-выкладка"
      : isPodium
        ? "Подиум · образец"
        : loc.kind === "periphery"
          ? "Образец · периферия"
          : numeric ? "Образец" : "Экспозиция";
    out.push({
      ...loc,
      floor: confirmedFloor,
      dept: isCross && !loc.foreign ? crossDept : item.dept,
      deptName,
      aisle: numeric || (!isCross && Number(item.dept) === 15 && loc.aisle === "C") ? loc.aisle : null,
      metaLabel: numeric ? (meta?.label || "") : (loc.label || ""),
      chipLabel: baseChip + (confirmedFloor ? ` · ${confirmedFloor} эт.` : ""),
      ...podium,
      textOnly,
      ...(testXlsx && textOnly ? { demoIncompatible: true } : {}),
      displayType,
      note: isCross
        ? `${loc.label || "Кросс-выкладка"}. Временное промо-размещение — наличие уточните у сотрудника.`
        : [
          loc.label && !numeric && !isPodium ? `${loc.label}.` : "",
          "Образец на экспозиции. За товаром обратитесь к сотруднику.",
          podium?.note,
        ].filter(Boolean).join(" "),
    });
  }

  for (const place of out) {
    const dept = navigation?.floors[String(place.floor)]?.departments.find(d => d.dept === Number(place.dept));
    const key = `${place.floor}:${place.dept}:${place.aisle}`;
    const confirmedZone = navigation?.zoneByAisle?.[key] || mapData.zoneByAisle?.[key];
    if (place.textOnly || place.service || !dept) continue;
    if (Number(place.dept) === 15 && Number(place.floor) === 2) {
      const smallKitchen = place.aisle === "C";
      place.zone = smallKitchen ? "2-15-2" : "2-15-1";
      if (smallKitchen) place.chipLabel = "Малая зона Кухонь · 2 эт.";
      place.approximate = false;
    } else if (confirmedZone && dept.zones.some(zone => zone.id === confirmedZone)) {
      place.zone = confirmedZone;
      place.approximate = false;
    } else if (dept.zones.length === 1) {
      place.zone = dept.zones[0].id;
      // Only mark approximate if the aisle itself is provisional/unconfirmed (fixes false hatch on Ламинат №97!)
      const registry = Number.isInteger(place.aisle) ? mapData.locations[`${place.dept}:${place.aisle}`] : null;
      const isConfirmedAisle = Boolean(registry && registry.floor === place.floor && !registry.anchor?.provisional);
      place.approximate = !isConfirmedAisle && Boolean(place.aisle && !Number.isInteger(place.aisle));
    } else if (Number(place.dept) === 11 && Number(place.floor) === 1 && dept.zones.some(zone => zone.id === "1-11-1")) {
      // Non-cleaning items in Paints (d11, F1) highlight only main block 1-11-1, never the cleaning island 1-11-2.
      place.zone = "1-11-1";
      const registry = Number.isInteger(place.aisle) ? mapData.locations[`${place.dept}:${place.aisle}`] : null;
      const isConfirmedAisle = Boolean(registry && registry.floor === place.floor && !registry.anchor?.provisional);
      place.approximate = !isConfirmedAisle && Boolean(place.aisle && !Number.isInteger(place.aisle));
    } else {
      place.approximate = true;
      place.note = [place.note, "Маршрут ведёт к подтверждённому подходу. Конкретный блок отдела не подтверждён."]
        .filter(Boolean).join(" ");
    }
  }

  const main = item.navigation?.key;
  out.sort((a, b) =>
    Number(Boolean(b.key && b.key === main)) - Number(Boolean(a.key && a.key === main)) ||
    Number(Boolean(a.isOtherLocation)) - Number(Boolean(b.isOtherLocation)) ||
    (b.count || 0) - (a.count || 0)
  );
  return out;
}

function show(item, opts = {}) {
  if (item.serviceIntent) return showService(item);
  currentCardItem = item;
  closeChoices();
  touchKeyboard.hide();
  status.hidden = true;
  const title = item.name || item.label;
  const deptName = mapData.departments[item.dept] || item.department || "";
  const isExact = item.type === "exact";
  const places = destinationSet(item);
  const renderCard = (cardArgs) => renderMinimalResultCard({ ...cardArgs, _item: item });
  const consultation = consultationServices().find(service =>
    service.deptLink.dept === Number(item.dept) || service.extraDepts?.includes(Number(item.dept))
  ) || null;
  const brandGroups = (item.brandEntity || item.kind === "direction_group") && item.directionOptions?.length ? item.directionOptions : null;

  const selectDepartmentApproach = (deptId, dName, fl, customNote = null) => {
    ++routeTicket;
    clearTimeout(routeRetry);
    routeState = "";
    transitionHint = false;
    route = null;
    if (map3d) map3d.setRoute(null);
    svgV9.setRoute(null);
    const deptObj = navigation?.floors[String(fl)]?.departments?.find(d => d.dept === Number(deptId));
    const primaryZone = deptObj?.zones?.find(z => z.primary) || deptObj?.zones?.[0];
    selected = {
      dept: Number(deptId),
      deptName: dName,
      floor: fl,
      aisle: null,
      zone: primaryZone?.id || null,
      approximate: true,
    };
    renderCard({
      title,
      deptName: dName,
      floor: fl,
      aisle: null,
      note: customNote || [item.attributeNotice, item.brandEntity ? `Товаров бренда «${item.brandEntity}» в отделе: ${item.skuCount || item.count}.` : "", "Маршрут ведёт к подтверждённому подходу к отделу. Выберите конкретное место ниже, если оно известно."].filter(Boolean).join(" "),
      places: places.map(p => ({ chipLabel: p.chipLabel, active: false, raw: p })),
      onPickPlace: places.length ? (p, f) => selectPlace(p, f) : null,
      consultation,
      brandGroups,
      isExact,
    });
    syncTargetToRenderer(false);
    fetchDepartmentRoute(selected, true);
  };

  if (!places.length) {
    const levels = departmentFloors(item.dept);
    const knownFloor = levels.length === 1 ? levels[0] : null;
    const canRouteDept = Boolean(knownFloor && navigation?.departmentDestinations?.[`${item.dept}:${knownFloor}`]);
    const isWarehouseOnly = Boolean(
      item.warehouseOnly ||
      item.navigation?.warehouseOnly ||
      (typeof item.stockTier === "number" && item.stockTier > 0) ||
      (typeof item.inStockCount === "number" && item.inStockCount > 0)
    );
    const noAddrNote = [
      item.attributeNotice,
      isWarehouseOnly
        ? (deptName
            ? `Точная аллея не указана (товар может быть на складе) — пройдите в отдел «${deptName}» и уточните у сотрудника.`
            : "Точная аллея не указана (товар может быть на складе) — уточните у сотрудника на инфостойке.")
        : deptName && knownFloor
          ? `Точная аллея выкладки в каталоге не указана. Товар относится к отделу «${deptName}» (${knownFloor} этаж) — уточните место у сотрудника.`
          : deptName
            ? `Точный этаж и аллея выкладки в каталоге не указаны. Уточните место в отделе «${deptName}» или на инфостойке.`
            : "Подтверждённый адрес выкладки в каталоге отсутствует. Уточните место у сотрудника отдела или на инфостойке.",
    ].filter(Boolean).join(" ");
    if (canRouteDept) {
      if (knownFloor && floorMode !== "both") setFloorMode(knownFloor);
      selectDepartmentApproach(item.dept, deptName, knownFloor, noAddrNote);
      return;
    }
    clearSelectionAndRoute();
    renderCard({
      title,
      deptName,
      floor: knownFloor,
      aisle: null,
      officialName: "",
      photoUrl: null,
      isExact,
      consultation,
      brandGroups,
      note: noAddrNote,
      actionButton: null,
    });
    if (knownFloor && floorMode !== "both") setFloorMode(knownFloor);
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
    const officialName = (signRecord?.officialName || registry?.label || "").trim();

    const hasDeptZone = Boolean(
      place.floor && !place.textOnly && navigation?.floors[String(place.floor)]?.areas[String(place.dept)]
    );
    const hasDeptRoute = hasDeptZone && Boolean(navigation?.departmentDestinations?.[`${place.dept}:${place.floor}`]);
    const routed = place.service || hasDeptRoute;
    const requiresConfirmation = item.confirmRoute && !focusPlace && routed;
    const isPodiumPlace = Boolean(place.isPodium || ["PM", "SZ"].includes(place.aisle));
    const podiumDisplayLabel = isPodiumPlace ? (registry?.label || place.label || "Сезонный подиум") : "";
    const placeBadge = place.displayType && place.displayType !== "Место продажи"
      ? place.displayType
      : place.hasSample ? "Место продажи · есть образец" : "";

    renderCard({
      title,
      deptName: isPodiumPlace ? podiumDisplayLabel : (place.deptName || deptName),
      floor: place.floor,
      aisle: numeric && (confirmed || place.demoIncompatible || isTestXlsxCatalog()) ? place.aisle : null,
      officialName,
      photoUrl: signRecord?.photoUrl || null,
      note: [item.attributeNotice, place.note].filter(Boolean).join(" "),
      places: places.map(p => ({ chipLabel: p.chipLabel, active: p === place, raw: p })),
      onPickPlace: selectPlace,
      focusPlace,
      consultation,
      brandGroups,
      placeBadge,
      isExact,
      subtitleLabel: isPodiumPlace ? podiumDisplayLabel : "",
      actionButton: requiresConfirmation ? {
        label: "Построить маршрут к указанному месту",
        onClick: () => fetchDepartmentRoute(place),
      } : null,
    });

    syncTargetToRenderer(false);
    if (routed && !requiresConfirmation) fetchDepartmentRoute(place, true);
    else if (hasDeptZone && floorMode !== "both") setFloorMode(place.floor);
  };

  const exactKitchenZone = isExact && places.find(place => place.zone === "2-15-2");
  if (exactKitchenZone) {
    selectPlace(exactKitchenZone);
    return;
  }
  if (places.length > 1) {
    // Preserve selected department/category context: auto-select primary place (e.g. main aisle 76 for Смеситель)
    // when it has a confirmed floor and route, keeping secondary/rare aisles (e.g. 83) under "Другие места".
    if (!item.brandEntity && !isExact && places[0].floor && !places[0].textOnly && !places[0].isOtherLocation &&
        (places[0].service || navigation?.departmentDestinations?.[`${places[0].dept}:${places[0].floor}`])) {
      selectPlace(places[0], false);
      return;
    }
    clearSelectionAndRoute();
    const knownFloors = [...new Set(places.map(p => p.floor).filter(Boolean))].sort();
    const crossDeptSummary = formatCrossDeptFloorSummary(item, places);
    const floorTextOverride = crossDeptSummary || (knownFloors.length === 1
      ? `${knownFloors[0]} этаж`
      : knownFloors.length > 1
        ? `${knownFloors.join(" и ")} этажи`
        : "Этаж уточняется");
    const canRouteDept = !isExact && knownFloors.length === 1 &&
      Boolean(navigation?.departmentDestinations?.[`${item.dept}:${knownFloors[0]}`]);
    renderCard({
      title,
      deptName: crossDeptSummary ? "" : deptName,
      floor: knownFloors.length === 1 ? knownFloors[0] : null,
      floorTextOverride,
      note: [item.attributeNotice, item.brandEntity ? `Товаров бренда «${item.brandEntity}» в отделе: ${item.skuCount || item.count}.` : "", "Выберите место выкладки, чтобы построить маршрут."].filter(Boolean).join(" "),
      places: places.map(raw => ({ chipLabel: raw.chipLabel, active: false, raw })),
      onPickPlace: selectPlace,
      consultation,
      brandGroups,
      isExact,
      actionButton: canRouteDept ? {
        label: `Маршрут к отделу «${deptName}»`,
        onClick: () => selectDepartmentApproach(item.dept, deptName, knownFloors[0]),
      } : null,
    });
    if (item.brandEntity && canRouteDept) selectDepartmentApproach(item.dept, deptName, knownFloors[0]);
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
  panelManager.closeSuggestions();
  syncOverlayHistory();
}

function render(result) {
  closeChoices();
  if (result.type === "exact") {
    status.hidden = true;
    delete status.dataset.state;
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
  if (result.typingHint) {
    status.textContent = result.notice || "Продолжите ввод, чтобы увидеть подсказки";
    status.dataset.state = "typing";
    status.hidden = false;
    return;
  }
  if (!choices.length) {
    clearSelectionAndRoute();
    if (result.type === "exact-not-found") {
      const primaryMsg = result.notice || "Товар с таким артикулом не найден в текущем ассортименте магазина";
      const detailMsg = result.detail || "Возможно, товар доступен только онлайн или сейчас отсутствует в ассортименте магазина";
      status.replaceChildren(
        el("span", primaryMsg, "status-primary"),
        el("span", detailMsg, "status-detail")
      );
    } else {
      status.textContent = result.notice || "Ничего не найдено";
    }
    status.dataset.state = "empty";
    status.hidden = false;
    return;
  }
  if (result.notice) {
    status.textContent = result.notice;
    status.dataset.state = "notice";
    status.hidden = false;
  } else {
    status.hidden = true;
    delete status.dataset.state;
  }
  showChoices(6);
}

function showChoices(limit) {
  lastChoicesLimit = limit;
  list.replaceChildren();
  const nonProj = choices.filter(it => !it?.projectGroup);
  const projItems = choices.filter(it => it?.projectGroup);
  const orderedChoices = projItems.length ? [...nonProj, ...projItems] : choices;
  const visibleSlice = projItems.length && orderedChoices.length > limit
    ? [...nonProj.slice(0, Math.max(0, limit - projItems.length)), ...projItems]
    : orderedChoices.slice(0, limit);
  for (const [index, item] of visibleSlice.entries()) {
    if (item.projectGroup && Array.isArray(item.children)) {
      const grp = el("details", "", "option-project-group");
      grp.append(el("summary", item.name || `Проектные отделы (${item.children.length})`));
      const body = el("div", "", "option-project-list");
      for (const child of item.children) {
        const subBtn = el("button", child.menuLabel || child.name, "option-project-item");
        subBtn.type = "button";
        subBtn.onclick = () => {
          closeChoices();
          query.value = child.menuLabel || child.name;
          clear.hidden = false;
          showService(child);
          if (clientMode === "mobile") query.blur();
        };
        body.append(subBtn);
      }
      grp.append(body);
      list.append(grp);
      continue;
    }
    const dept = item.serviceIntent ? "Сервисы магазина" : mapData.departments[item.dept] || item.department;
    if (item.brandSecondary) {
      const u = item.uniqueCount || item.skuCount || item.count || 0;
      const secText = `+ ${u} ${pluralizeRu(u, "уникальная позиция", "уникальные позиции", "уникальных позиций")} в отделе «${dept}»`;
      const secBtn = el("button", secText, "option option-brand-secondary");
      secBtn.type = "button";
      secBtn.id = "option-" + index;
      secBtn.tabIndex = -1;
      secBtn.setAttribute("role", "option");
      secBtn.setAttribute("aria-selected", "false");
      secBtn.onclick = () => choose(index);
      list.append(secBtn);
      continue;
    }
    const option = el("button", item.label || item.name, "option");
    option.type = "button";
    option.id = "option-" + index;
    option.tabIndex = -1;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    const dests = item.serviceIntent ? [] : destinationSet(item);
    const primaryDest = dests[0] || null;
    const isPrimaryPodium = Boolean(primaryDest && ["PM", "SZ"].includes(primaryDest.aisle));
    const displayDept = isPrimaryPodium ? (primaryDest.label || "Сезонный подиум") : dept;
    const crossDeptText = isPrimaryPodium ? "" : formatCrossDeptFloorSummary(item, dests);
    const { floors, inferredFromDept } = resolveItemFloors(item, dests);
    const floorText = crossDeptText || (item.serviceIntent && !item.floor
      ? "−1 и −2 этажи"
      : floors.length ? `${floors.join(" и ")} этаж${floors.length > 1 ? "и" : ""}` : "Этаж уточняется");
    const brandCountText = item.brandEntity && (item.skuCount || item.count)
      ? `${item.skuCount || item.count} ${pluralizeRu(item.skuCount || item.count, "товар", "товара", "товаров")}`
      : "";
    const isWhOnly = Boolean(
      item.warehouseOnly ||
      item.navigation?.warehouseOnly ||
      (typeof item.stockTier === "number" && item.stockTier > 0) ||
      (typeof item.inStockCount === "number" && item.inStockCount > 0)
    );
    const noAddrNote = !item.serviceIntent && !dests.length
      ? (isWhOnly ? "товар на складе — уточните у сотрудника" : (inferredFromDept ? "аллея уточняется у сотрудника" : "адрес уточните у сотрудника"))
      : "";
    const subText = globalThis.NavigatorBuyerNaming?.formatSuggestionSubtitle
      ? globalThis.NavigatorBuyerNaming.formatSuggestionSubtitle({ item, deptName: crossDeptText ? "" : displayDept, floorText, brandCountText, noAddrNote })
      : [crossDeptText ? "" : (displayDept === item.label ? "" : displayDept), brandCountText, floorText, noAddrNote].filter(Boolean).join(" · ");
    option.append(el("small", subText));
    option.onclick = () => choose(index);
    list.append(option);
  }
  list.hidden = false;
  panelManager.openSuggestions();
  moreResults.hidden = choices.length <= limit;
  const moreLabel = `Показать ещё ${Math.min(12, choices.length - limit)}`;
  moreResults.textContent = moreLabel;
  moreResults.setAttribute("aria-label", moreLabel);
  moreResults.onclick = () => { showChoices(limit + 12); query.focus(); };
  query.setAttribute("aria-expanded", "true");
  syncOverlayHistory();
}

function choose(index) {
  const item = choices[index];
  if (!item) return;
  navStack.push(captureSearchFrame());
  if (item.directionOptions && !item.brandEntity) {
    render({ items: item.directionOptions, notice: "Выберите товарную группу или место выкладки" });
    query.focus();
    return;
  }
  query.value = item.brandEntity || item.label || item.name;
  clear.hidden = false;
  show(item);
  if (clientMode === "mobile") query.blur();
  else query.focus({ preventScroll: true });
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
    status.textContent = "Загружаем каталог…";
    status.dataset.state = "notice";
    status.hidden = false;
    worker.postMessage({ type: "refresh" });
    return;
  }
  timer = setTimeout(() => worker.postMessage({ type: "search", id, query: value }), immediate ? 0 : 90);
}

function catalogDate(value) {
  dateEl.textContent = value ? "Каталог от " + new Intl.DateTimeFormat("ru-RU").format(new Date(value)) : "Каталог загружен";
  dateEl.classList.remove("v9-catalog-alert");
}

async function recoverScene(attempt = 0, refreshRoute = false) {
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
    if (!changed && selected && (refreshRoute || routeState === "transient")) fetchDepartmentRoute(selected, false);
  } catch {
    if (ticket !== sceneTicket || candidate !== catalog) return;
    webglNotice.textContent = "План временно недоступен";
    retry.hidden = false;
    const delay = attempt < 4 ? [500, 1400, 3200, 8000][attempt] : 15000;
    sceneRetry = setTimeout(() => recoverScene(attempt + 1, refreshRoute), delay);
  } finally {
    if (ticket === sceneTicket) scenePending = false;
  }
}

function refreshSigns() {
  return getSigns().then(data => {
    aisleSigns = data?.signs || {};
  }).catch(() => {});
}

let pageUnloading = false;
let heartbeatArmed = false;
window.addEventListener("pagehide", () => { pageUnloading = true; });

function sendHeartbeat() {}

function armHeartbeat() {
  if (heartbeatArmed) return;
  heartbeatArmed = true;
  if (URL_PARAMS.get("heartbeat") === "1") {
    sendHeartbeat();
  } else {
    setTimeout(sendHeartbeat, 2000);
  }
  setInterval(sendHeartbeat, 25000);
}
if (clientMode === "kiosk") armHeartbeat();

get("retry-plan").onclick = () => {
  worker.postMessage({ type: "refresh" });
  recoverScene();
};
window.addEventListener("online", () => {
  worker.postMessage({ type: "refresh" });
  refreshSigns();
  if (!navigation) recoverScene();
  else if (selected && routeState === "transient") fetchDepartmentRoute(selected, false);
});
refreshSigns();

worker.onerror = () => {
  dateEl.textContent = "Ошибка загрузки поиска";
  dateEl.classList.add("v9-catalog-alert");
};

worker.onmessage = async ({ data }) => {
  if (data.type === "routes") {
    routesChanged(data.routes);
    if (navigation) {
      ++sceneTicket;
      scenePending = false;
      recoverScene(0, true);
    }
  } else if (data.type === "ready") {
    serverOffline = false;
    mapData = data.map;
    catalogDate(data.date);
    const previous = catalog;
    catalog = data;
    catalogChanged(data);
    if (data.mode) {
      aisleSigns = data.signs || {};
      get("catalog-mode").textContent = data.mode === "import" ? "Загруженный каталог" : "Демонстрационный каталог";
      get("catalog-clear").hidden = data.mode !== "import";
      const openBtn = get("catalog-open");
      if (openBtn) openBtn.setAttribute("aria-label", data.mode === "import" ? "Каталог из файла" : "Демонстрационная версия V9.9.3");
      if (IS_TEST_MODE) syncTestCatalogUi(data);
    } else if (previous?.generation !== data.generation) {
      refreshSigns();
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
      ++sceneTicket;
      scenePending = false;
      recoverScene();
    }
    armHeartbeat();
  } else if (data.type === "catalog-error") {
    const mode = get("catalog-mode");
    if (mode) mode.textContent = data.message;
  } else if (IS_TEST_MODE && data.type === "test-catalog-unavailable") {
    get("test-catalog-bar").hidden = true;
    const dialog = get("test-catalog-dialog");
    if (dialog.open) dialog.close();
  } else if (IS_TEST_MODE && data.type === "test-catalog-progress") {
    const st = get("test-catalog-status");
    const err = get("test-catalog-error");
    if (st) st.textContent = data.message;
    if (err) { err.hidden = true; err.textContent = ""; }
  } else if (IS_TEST_MODE && data.type === "test-catalog-error") {
    const err = get("test-catalog-error");
    const st = get("test-catalog-status");
    if (st) st.textContent = isTestXlsxCatalog() ? "Загружен тестовый каталог (локально в IndexedDB)" : "Активен демонстрационный каталог";
    if (err) { err.textContent = data.message; err.hidden = false; }
  } else if (data.type === "search-error") {
    if (data.id === sequence) {
      status.textContent = data.message || "Ошибка обработки запроса. Повторите попытку.";
      status.dataset.state = "notice";
      status.hidden = false;
    }
  } else if (data.type === "online" && data.generation === catalog?.generation) {
    serverOffline = false;
    catalogDate(data.date);
    if (!navigation) recoverScene();
    else if (selected && routeState === "transient") fetchDepartmentRoute(selected, false);
  } else if (data.type === "offline") {
    serverOffline = true;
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
  get("catalog-open").onclick = () => showOverlayDialog(catalogDialog);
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

// TEMP TEST MODE (?test=1): in-browser XLSX test catalog UI wiring.
function formatTestDate(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function formatSkuCount(n) {
  return new Intl.NumberFormat("ru-RU").format(Number(n) || 0);
}

function syncTestCatalogUi(data) {
  const openBtn = get("test-catalog-open");
  const badge = get("test-catalog-badge");
  const statusEl = get("test-catalog-status");
  const statsEl = get("test-catalog-stats");
  const errorEl = get("test-catalog-error");
  const deleteBtn = get("test-catalog-delete");
  const regDeleteBtn = get("test-registry-delete");
  if (!openBtn || !statusEl) return;
  if (regDeleteBtn) regDeleteBtn.hidden = !data.registryLoaded;
  if (data.mode === "test-xlsx") {
    const countText = formatSkuCount(data.skuCount);
    const dateText = formatTestDate(data.loadedAt);
    openBtn.classList.add("is-loaded");
    if (badge) {
      badge.textContent = `${countText} арт. · ${dateText}`;
      badge.hidden = false;
    }
    statusEl.textContent = data.staleParser
      ? "Загружен тестовый каталог (локально в IndexedDB). Загрузите XLSX повторно для обновления парсера."
      : "Загружен тестовый каталог (локально в IndexedDB)";
    if (statsEl) {
      const filePart = data.fileName ? ` · Файл: ${data.fileName}` : "";
      const regPart = data.registryLoaded ? ` · Реестр аллей: ${data.registryLocCount || 0} адр. / ${data.registrySignCount || 0} указ.` : "";
      statsEl.textContent = `Артикулов: ${countText} · Загружен: ${dateText}${filePart}${regPart}`;
      statsEl.hidden = false;
    }
    if (errorEl) { errorEl.hidden = true; errorEl.textContent = ""; }
    if (deleteBtn) deleteBtn.hidden = false;
  } else {
    openBtn.classList.remove("is-loaded");
    if (badge) { badge.hidden = true; badge.textContent = ""; }
    statusEl.textContent = "Активен демонстрационный каталог";
    if (statsEl) { statsEl.hidden = true; statsEl.textContent = ""; }
    if (deleteBtn) deleteBtn.hidden = true;
  }
}

if (IS_TEST_MODE) {
  const testBar = get("test-catalog-bar");
  const testDialog = get("test-catalog-dialog");
  const testFile = get("test-catalog-file");
  const testDelete = get("test-catalog-delete");
  if (testBar && testDialog && testFile) {
    testBar.hidden = false;
    get("test-catalog-open").onclick = () => showOverlayDialog(testDialog);
    get("test-catalog-close").onclick = () => testDialog.close();
    testDialog.addEventListener("click", e => {
      if (e.target === testDialog) testDialog.close();
    });
    testFile.addEventListener("change", () => {
      const [file] = testFile.files;
      testFile.value = "";
      if (!file) return;
      const err = get("test-catalog-error");
      if (err) { err.hidden = true; err.textContent = ""; }
      get("test-catalog-status").textContent = "Читаем и проверяем XLSX…";
      clearSelectionAndRoute();
      closeChoices();
      worker.postMessage({ type: "import-test-xlsx", file });
    });
    const regFile = get("test-registry-file");
    const regDelete = get("test-registry-delete");
    if (regFile) {
      regFile.addEventListener("change", () => {
        const [file] = regFile.files;
        regFile.value = "";
        if (!file) return;
        get("test-catalog-status").textContent = "Читаем локальный реестр аллей…";
        worker.postMessage({ type: "import-test-registry", file });
      });
    }
    if (regDelete) {
      regDelete.onclick = () => {
        worker.postMessage({ type: "clear-test-registry" });
      };
    }
    testDelete.onclick = () => {
      clearSelectionAndRoute();
      closeChoices();
      query.value = "";
      request();
      get("test-catalog-status").textContent = "Удаляем локальный каталог…";
      worker.postMessage({ type: "clear-test-xlsx" });
    };
  }
}

query.addEventListener("input", () => { navStack = []; request(); });
clear.onclick = () => {
  navStack = [];
  choices = [];
  query.value = "";
  request();
  query.focus();
};
query.addEventListener("keydown", e => {
  if (e.key === "Enter" && list.hidden) {
    if (clientMode === "mobile") query.blur();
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
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const dialog = topModal();
  if (dialog) {
    event.preventDefault();
    dialog.close();
    return;
  }
  const menu = get("services-menu");
  if (touchKeyboard.isOpen()) touchKeyboard.hide();
  else if (menu?.open) {
    menu.open = false;
    menu.querySelector("summary")?.focus({ preventScroll: true });
    event.preventDefault();
    return;
  } else if (!list.hidden) closeChoices();
  else if (!panel.hidden) resetKioskSession();
  else return;
  event.preventDefault();
  query.focus({ preventScroll: true });
});

get("services-menu").addEventListener("toggle", () => {
  const menu = get("services-menu");
  if (menu.open) panelManager.openServices();
  else panelManager.closeServices();
  syncOverlayHistory();
});
document.addEventListener("pointerdown", event => {
  const menu = get("services-menu");
  if (menu?.open && !menu.contains(event.target)) {
    menu.open = false;
  }
});

const toggleKeyboard = get("toggle-keyboard");
const keyboard = get("keyboard");
function syncKeyboardBounds() {
  const top = keyboard.hidden ? "100dvh" : `${keyboard.getBoundingClientRect().top}px`;
  document.documentElement.style.setProperty("--keyboard-top", top);
}
new ResizeObserver(syncKeyboardBounds).observe(keyboard);
window.addEventListener("resize", syncKeyboardBounds);
touchKeyboard.init(
  keyboard,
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
