const SVG_NS = "http://www.w3.org/2000/svg";

// Harmonious distinct pastel palette matching 3D map3d-v94.js (all F1 & F2 departments clearly tinted)
const DEPT_SVG_PALETTE = new Map([
  [1, { fill: "#e8d8c3", stroke: "#b39b7d" }],
  [2, { fill: "#e5cfb8", stroke: "#ae9173" }],
  [3, { fill: "#cfdcf2", stroke: "#849ec9" }],
  [4, { fill: "#d8d5f0", stroke: "#948fc2" }],
  [5, { fill: "#eadcc8", stroke: "#b49f82" }],
  [6, { fill: "#efd6c8", stroke: "#bd9680" }],
  [7, { fill: "#c9e4ec", stroke: "#7eaab8" }],
  [8, { fill: "#cbe5ee", stroke: "#7fa9b8" }],
  [9, { fill: "#cde5c8", stroke: "#82ab7a" }],
  [10, { fill: "#c9d8e8", stroke: "#809bb8" }],
  [11, { fill: "#e6d2eb", stroke: "#ad8cb5" }],
  [12, { fill: "#ebd4e3", stroke: "#b58ea8" }],
  [13, { fill: "#f2dfbe", stroke: "#c2a574" }],
  [14, { fill: "#cbe6dc", stroke: "#7ea898" }],
  [15, { fill: "#d2e8dc", stroke: "#84ab96" }],
]);

function svgEl(tag, attrs = {}, text = "") {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text) el.textContent = text;
  return el;
}

function rectCorners([l, t, r, b]) {
  return [[l, t], [r, t], [r, b], [l, b]];
}

function alignedTransferTo(transfer) {
  if (!transfer?.to) return transfer?.to || null;
  if (
    Number(transfer.floor) === 1 &&
    Number(transfer.toFloor) === 2 &&
    Math.abs(transfer.to[0] - 1660) <= 5 &&
    Math.abs(transfer.to[1] - 680) <= 5
  ) {
    return [1536, 680];
  }
  return transfer.to;
}

function alignedWalkPoints(seg, routeData) {
  const pts = seg?.points;
  if (!Array.isArray(pts) || pts.length < 2 || Number(seg.floor) !== 2) return pts || [];
  const transfer = routeData?.segments?.find(s => Number(s.floor) === 1 && Number(s.toFloor) === 2);
  if (!transfer?.to || Math.abs(transfer.to[0] - 1660) > 5 || Math.abs(transfer.to[1] - 680) > 5) return pts;
  const p0 = pts[0];
  const p1 = pts[1];
  if (Math.abs(p0[0] - 1660) <= 5 && Math.abs(p0[1] - 680) <= 5) {
    const out = pts.slice();
    out[0] = [1536, 680];
    if (Math.abs(p1[0] - 1660) <= 5 && Math.abs(p1[1] - 715) <= 5) {
      out[1] = [1536, 715];
    }
    return out;
  }
  return pts;
}

export class StoreMapSvgV94 {
  constructor(svg, { onSelectDepartment, onSelectFloor, onSelectService, onSelectStart, onSelectTransition } = {}) {
    this.svg = svg;
    this.onSelectDepartment = onSelectDepartment;
    this.onSelectFloor = onSelectFloor;
    this.onSelectService = onSelectService;
    this.onSelectStart = onSelectStart;
    this.onSelectTransition = onSelectTransition;
    this.floorMode = 1; // 1 | 2 | "both"
    this.selectedDept = null;
    this.projectDepartments = new Set();
    this.routeData = null;
    this.data = null;
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.dragging = null;
    this.pointers = new Map();
    this.pinchDist = 0;
    this.baseBox = { x: 0, y: 0, w: 1200, h: 900 };
    this.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    this._inputAbort = new AbortController();
    this._bindGestures();
    this._resizeObserver = new ResizeObserver(() => {
      if (this.data && !this.svg.hidden) this.draw();
    });
    this._resizeObserver.observe(this.svg);
  }

  dispose() {
    this._inputAbort.abort();
    this._resizeObserver.disconnect();
    this._floorFade?.cancel();
    this._clearPointers();
    this.svg.replaceChildren();
    this.data = null;
  }

  mount(data) {
    this.data = data;
    this.svg.setAttribute("tabindex", "0");
    this.draw();
  }

  setFloorMode(mode, animate = true) {
    this._clearPointers();
    const next = mode === "both" ? "both" : Number(mode) === 2 ? 2 : 1;
    const changed = this.floorMode !== next;
    this.floorMode = next;
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.draw();
    if (changed) {
      this._floorFade?.cancel();
      if (animate && !this.reducedMotion.matches) {
        this._floorFade = this.svg.animate(
          [{ opacity: 0.72, transform: "translateY(10px)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
        );
      }
    }
  }

  setFloor(fl) {
    this.setFloorMode(fl);
  }

  setSelectedDepartment(target) {
    this.selectedDept = target
      ? { ...target, floor: target.floor ? Number(target.floor) : null }
      : null;
    this.draw();
  }

  setProjectDepartments(targets) {
    this.projectDepartments = new Set(targets.map(({ dept, floor }) => `${floor}:${dept}`));
    this.draw();
  }

  focusDepartment(dept, floor) {
    this.floorMode = Number(floor);
    this.selectedDept = { dept: Number(dept), floor: Number(floor), approximate: false };
    this.zoom = 1.12;
    this.pan = { x: 0, y: 0 };
    this.draw();
  }

  setRoute(route) {
    this.routeData = route || null;
    this.draw();
  }

  fitRoute() {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this._applyViewBox();
  }

  _clearPointers() {
    this.pointers.clear();
    this.dragging = null;
    this.pinchDist = 0;
    this.svg.classList.remove("dragging");
  }

  reset() {
    this._clearPointers();
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this._applyViewBox();
  }

  zoomBy(factor) {
    this.zoom = Math.max(0.7, Math.min(8.0, this.zoom * factor));
    this._applyViewBox();
  }

  _isPortrait() {
    const r = this.svg.getBoundingClientRect();
    if (r.width > 10 && r.height > 10) return r.height >= r.width;
    return window.innerHeight >= window.innerWidth;
  }

  _applyViewBox() {
    const { x, y, w, h } = this.baseBox;
    const vw = w / this.zoom;
    const vh = h / this.zoom;
    const panX = Math.max(0, (w - vw) / 2);
    const panY = Math.max(0, (h - vh) / 2);
    this.pan.x = Math.min(panX, Math.max(-panX, this.pan.x));
    this.pan.y = Math.min(panY, Math.max(-panY, this.pan.y));
    const vx = x + (w - vw) / 2 - this.pan.x;
    const vy = y + (h - vh) / 2 - this.pan.y;
    this.svg.setAttribute("viewBox", `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`);
  }

  _floorOffset(floor) {
    if (this.floorMode !== "both") return [0, 0];
    const b1 = this.data.floors["1"].bounds;
    const w = b1[2] - b1[0];
    const h = b1[3] - b1[1];
    const gap = this._isPortrait() ? 170 : 140;
    if (this._isPortrait()) {
      // Top: Floor 2, Bottom: Floor 1 (Concept B portrait stack)
      return floor === 2 ? [0, 0] : [0, h + gap];
    }
    // Landscape: Left Floor 1, Right Floor 2 (Concept B side-by-side)
    return floor === 1 ? [0, 0] : [w + gap, 0];
  }

  _project(pt, floor) {
    const [ox, oy] = this._floorOffset(floor);
    return [pt[0] + ox, pt[1] + oy];
  }

  _poly(rect, floor) {
    return rectCorners(rect)
      .map(p => this._project(p, floor).map(v => v.toFixed(1)).join(","))
      .join(" ");
  }

  _drawPill(parent, pt, text, fill, ink = "#ffffff", fontSize = 22, onClick = null, ariaLabel = "") {
    const bw = Math.max(110, text.length * (fontSize * 0.62) + 34);
    const bh = fontSize + 22;
    const attrs = onClick
      ? { style: "cursor:pointer", role: "button", tabindex: "0", "aria-label": ariaLabel || text }
      : {};
    const g = svgEl("g", attrs);
    if (onClick) {
      g.addEventListener("click", e => { e.stopPropagation(); onClick(); });
      g.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onClick();
        }
      });
    }
    g.appendChild(svgEl("rect", {
      x: (pt[0] - bw / 2).toFixed(1),
      y: (pt[1] - bh / 2).toFixed(1),
      width: bw.toFixed(1),
      height: bh,
      rx: bh / 2,
      fill,
    }));
    g.appendChild(svgEl("text", {
      x: pt[0].toFixed(1),
      y: pt[1].toFixed(1),
      fill: ink,
      stroke: "none",
      "font-size": fontSize,
      "font-weight": 800,
      "text-anchor": "middle",
      "dominant-baseline": "central",
    }, text));
    parent.appendChild(g);
    return g;
  }

  _drawFloor(floor, root, fsScale) {
    const fdata = this.data.floors[String(floor)];
    const feats = fdata.features || {};
    const g = svgEl("g", { class: "v9-svg-floor", "data-floor": floor });
    const isServiceSelected = key =>
      this.selectedDept?.service === `${key}:${floor}` || this.selectedDept?.feature === key && this.selectedDept?.floor === floor;
    const serviceFill = (key, fallback = "#0b7285") => (isServiceSelected(key) ? "#ffdc40" : fallback);
    const serviceText = key => (isServiceSelected(key) ? "#0b2239" : "#ffffff");
    const selectSvc = key => {
      if (this.onSelectService) this.onSelectService(`${key}:${floor}`);
    };

    // Subtle soft plinth shadow + main floor slab
    const [bl, bt, br, bb] = fdata.bounds;
    g.appendChild(svgEl("polygon", {
      points: this._poly([bl + 12, bt + 14, br + 12, bb + 14], floor),
      fill: "#d5dee9",
      opacity: 0.65,
    }));
    g.appendChild(svgEl("polygon", {
      points: this._poly(fdata.bounds, floor),
      fill: "#eaeff5",
      stroke: "#7d90a6",
      "stroke-width": 5,
      "stroke-linejoin": "round",
    }));

    // Corridors
    for (const [x1, y1, x2, y2, width] of fdata.walkways) {
      const a = this._project([x1, y1], floor);
      const b = this._project([x2, y2], floor);
      g.appendChild(svgEl("line", {
        x1: a[0].toFixed(1), y1: a[1].toFixed(1),
        x2: b[0].toFixed(1), y2: b[1].toFixed(1),
        stroke: "#cdd6e2",
        "stroke-width": width.toFixed(1),
        "stroke-linecap": "round",
      }));
    }

    // Non-department architectural blocks (Подиум, Отдел ПРО, Распил)
    for (const blk of feats.blocks || []) {
      const sel = (this.selectedDept?.feature === blk.id && this.selectedDept?.floor === floor) ||
        (blk.id === "woodcut" && this.selectedDept?.service === "service_woodcut:1");
      const bg = svgEl("g", {
        role: "button",
        tabindex: "0",
        "aria-label": `${blk.label}, ${floor} этаж`,
        style: "cursor:pointer",
      });
      const onBlk = () => selectSvc(blk.id);
      bg.addEventListener("click", onBlk);
      bg.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onBlk(); }
      });
      if (blk.id === "woodcut") {
        const [wl, wt, wr, wb] = blk.rect;
        g.appendChild(svgEl("polygon", {
          points: this._poly([wl - 6, wt - 6, wr + 10, wb + 6], floor),
          fill: "#e3ebf3",
          stroke: "#7d90a6",
          "stroke-width": 4,
          "stroke-linejoin": "round",
        }));
      }
      const blockFill = blk.id === "podium" ? "#f4ead2" : blk.id === "pro_zone" ? "#dce7f2" : blk.id === "woodcut" ? "#efe3d0" : "#f8fafd";
      const blockStroke = blk.id === "podium" ? "#c9b17b" : blk.id === "pro_zone" ? "#8da4bc" : blk.id === "woodcut" ? "#b08d63" : "#b8c5d6";
      bg.appendChild(svgEl("polygon", {
        points: this._poly(blk.rect, floor),
        fill: sel ? "#ffeb66" : blockFill,
        stroke: sel ? "#d99800" : blockStroke,
        "stroke-width": sel ? 4 : 2,
        "stroke-linejoin": "round",
      }));
      g.appendChild(bg);
    }

    // Checkouts
    for (const co of feats.checkouts_bank?.rects || []) {
      const cg = svgEl("polygon", {
        points: this._poly(co, floor),
        fill: serviceFill("checkouts_bank"),
        stroke: "#ffffff",
        "stroke-width": 2,
        style: "cursor:pointer",
      });
      cg.addEventListener("click", () => selectSvc("checkouts_bank"));
      g.appendChild(cg);
    }

    // Customer service center
    if (feats.customer_service) {
      const csg = svgEl("polygon", {
        points: this._poly(feats.customer_service.rect, floor),
        fill: serviceFill("customer_service", "#dff1f4"),
        stroke: isServiceSelected("customer_service") ? "#c48a00" : "#0b7285",
        "stroke-width": isServiceSelected("customer_service") ? 4 : 3,
        style: "cursor:pointer",
      });
      csg.addEventListener("click", () => selectSvc("customer_service"));
      g.appendChild(csg);
    }

    const hasSelection = Boolean(this.selectedDept);
    for (const dept of fdata.departments) for (const zone of dept.zones) {
      const isSel = this.selectedDept?.zone
        ? this.selectedDept.zone === zone.id
        : (this.selectedDept?.dept === dept.dept && this.selectedDept?.floor === floor && zone.id !== "1-11-2" && zone.id !== "2-15-2");
      const project = this.projectDepartments.has(`${floor}:${dept.dept}`);
      const fam = DEPT_SVG_PALETTE.get(dept.dept) || { fill: "#ffffff", stroke: "#b8c5d6" };
      const dg = svgEl("g", {
        class: "v9-svg-dept" + (isSel ? " is-selected" : ""),
        "data-zone": zone.id,
        "aria-hidden": "true",
        style: "cursor:pointer",
      });
      dg.addEventListener("click", () => this.onSelectDepartment?.(dept.dept, floor, zone.id));
      dg.appendChild(svgEl("polygon", {
        points: this._poly(zone.rect, floor),
        fill: isSel ? ((this.selectedDept.approximate || !this.selectedDept.zone) ? "url(#v9-hatch)" : "#ffeb66")
          : project ? "#c0e4e6" : (hasSelection || this.projectDepartments.size) ? "#f2f4f7" : fam.fill,
        stroke: isSel ? "#c48a00" : project ? "#0b7285" : (hasSelection || this.projectDepartments.size) ? "#c8d2de" : fam.stroke,
        "stroke-width": isSel || project ? 5 : 2.5,
        "stroke-linejoin": "round",
      }));
      g.appendChild(dg);
    }

    // Lift, travelators & info desk
    if (feats.elevator) {
      const eg = svgEl("polygon", {
        points: this._poly(feats.elevator.rect, floor),
        fill: serviceFill("elevator"),
        stroke: "#085564",
        "stroke-width": 2,
        style: "cursor:pointer",
      });
      eg.addEventListener("click", () => selectSvc("elevator"));
      g.appendChild(eg);
    }
    if (feats.travelators) {
      const tg = svgEl("polygon", {
        points: this._poly(feats.travelators.rect, floor),
        fill: serviceFill("travelators", "#184154"),
        stroke: "#0b7285",
        "stroke-width": 3,
        style: "cursor:pointer",
      });
      tg.addEventListener("click", () => selectSvc("travelators"));
      g.appendChild(tg);
    }
    if (feats.info_desk) {
      const [cx, cy] = this._project(feats.info_desk.center, floor);
      const ig = svgEl("circle", {
        cx, cy, r: (feats.info_desk.radius || 22) * 0.65,
        fill: serviceFill("info_desk"),
        stroke: "#ffffff",
        "stroke-width": 4,
        style: "cursor:pointer",
      });
      ig.addEventListener("click", () => selectSvc("info_desk"));
      g.appendChild(ig);
    }

    // Route on this floor
    if (this.routeData && this.routeData.status === "ROUTE_AVAILABLE") {
      if (!this.routeData.alreadyNear) {
        for (const seg of this.routeData.segments) {
          if (seg.kind !== "walk" || seg.floor !== floor) continue;
          const d = alignedWalkPoints(seg, this.routeData).map((p, idx) => {
            const [x, y] = this._project(p, floor);
            return `${idx ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
          }).join(" ");
          g.appendChild(svgEl("path", { d, fill: "none", stroke: "#ffffff", "stroke-width": 24, "stroke-linecap": "round", "stroke-linejoin": "round" }));
          g.appendChild(svgEl("path", { d, fill: "none", stroke: "#155eef", "stroke-width": 14, "stroke-linecap": "round", "stroke-linejoin": "round" }));
          g.appendChild(svgEl("path", {
            d, fill: "none", stroke: "#b8d8ff", "stroke-width": 5,
            "stroke-linecap": "round", "stroke-linejoin": "round",
            class: this.reducedMotion.matches ? "" : "v9-svg-route-anim",
          }));
        }
      }
      const start = this.data.starts.find(item => item.id === this.routeData.start && item.floor === floor);
      if (start && !this.routeData.alreadyNear) {
        const [sx, sy] = this._project([start.x, start.y], floor);
        g.appendChild(svgEl("circle", { cx: sx, cy: sy, r: 22, fill: "#0b2239", opacity: 0.18 }));
        g.appendChild(svgEl("circle", { cx: sx, cy: sy, r: 12, fill: "#0b2239", stroke: "#ffffff", "stroke-width": 4 }));
      }
      const transfer = this.routeData.segments.find(segment => segment.toFloor);
      if (transfer) {
        const trColor = transfer.kind === "elevator" ? "#195dc4" : "#0e7687";
        if (transfer.floor === floor && transfer.from) {
          const [tx, ty] = this._project(transfer.from, floor);
          g.appendChild(svgEl("circle", { cx: tx, cy: ty, r: 18, fill: trColor, opacity: 0.25 }));
          g.appendChild(svgEl("circle", { cx: tx, cy: ty, r: 11, fill: trColor, stroke: "#ffffff", "stroke-width": 3.5 }));
        }
        if (transfer.toFloor === floor && transfer.to) {
          const [tx, ty] = this._project(alignedTransferTo(transfer), floor);
          g.appendChild(svgEl("circle", { cx: tx, cy: ty, r: 18, fill: trColor, opacity: 0.25 }));
          g.appendChild(svgEl("circle", { cx: tx, cy: ty, r: 11, fill: trColor, stroke: "#ffffff", "stroke-width": 3.5 }));
        }
      }
      const dest = this.routeData.destination;
      if (dest?.floor === floor && dest.approach) {
        const [px, py] = this._project(dest.approach, floor);
        g.appendChild(svgEl("circle", { cx: px, cy: py, r: 28, fill: "#4e8eff", opacity: 0.35 }));
        g.appendChild(svgEl("circle", { cx: px, cy: py, r: 15, fill: "#155eef", stroke: "#ffffff", "stroke-width": 4 }));
      }
    }

    // Labels (large crisp scale derived from viewport size so 390px phone stays legible)
    const fsDept = Math.round(21 * fsScale);
    const fsSvc = Math.round(18 * fsScale);
    for (const dept of fdata.departments) for (const zone of dept.zones) {
      const isSel = this.selectedDept?.zone
        ? this.selectedDept.zone === zone.id
        : (this.selectedDept?.dept === dept.dept && this.selectedDept?.floor === floor && zone.id !== "1-11-2" && zone.id !== "2-15-2");
      const project = this.projectDepartments.has(`${floor}:${dept.dept}`);
      this._drawPill(
        g, this._project(zone.labelPoint, floor), zone.label || dept.shortName,
        project ? "#0e6877" : "#0b2239", isSel ? "#ffda25" : "#ffffff", fsDept,
        () => this.onSelectDepartment?.(dept.dept, floor, zone.id),
        `${zone.label || dept.shortName}, ${floor} этаж`
      );
    }
    for (const blk of feats.blocks || []) {
      if (blk.label && blk.labelPoint) {
        this._drawPill(
          g, this._project(blk.labelPoint, floor), blk.label,
          "#162c46", "#ffffff", fsSvc,
          () => selectSvc(blk.id),
          `${blk.label}, ${floor} этаж`
        );
      }
    }
    if (feats.elevator) {
      const r = feats.elevator.rect;
      this._drawPill(g, this._project([(r[0] + r[2]) / 2, r[1] - 18], floor), "Лифт",
        isServiceSelected("elevator") ? "#ffda25" : "var(--teal)", serviceText("elevator"), fsSvc, () => selectSvc("elevator"));
    }
    if (feats.travelators) {
      const tr = feats.travelators.rect;
      this._drawPill(g, this._project([feats.travelators.labelPoint[0], tr[1] - 20], floor), "Траволаторы",
        isServiceSelected("travelators") ? "#ffda25" : "var(--teal)", serviceText("travelators"), fsSvc, () => selectSvc("travelators"));
    }
    if (feats.checkouts_bank?.labelPoint) {
      const p = feats.checkouts_bank.labelPoint;
      this._drawPill(g, this._project([p[0], p[1] + 28], floor), "Кассы",
        isServiceSelected("checkouts_bank") ? "#ffda25" : "var(--teal)", serviceText("checkouts_bank"), fsSvc, () => selectSvc("checkouts_bank"));
    }
    if (feats.info_desk?.labelPoint) {
      this._drawPill(g, this._project(feats.info_desk.labelPoint, floor), "Инфостойка",
        isServiceSelected("info_desk") ? "#ffda25" : "var(--teal)", serviceText("info_desk"), fsSvc, () => selectSvc("info_desk"));
    }
    if (feats.customer_service?.labelPoint) {
      const p = feats.customer_service.labelPoint;
      this._drawPill(g, this._project([p[0], p[1] + 10], floor), "ЦОК",
        isServiceSelected("customer_service") ? "#ffda25" : "var(--teal)", serviceText("customer_service"), fsSvc, () => selectSvc("customer_service"),
        "Центр обслуживания клиентов, 1 этаж");
    }
    for (const st of this.data.starts) {
      if (st.floor !== floor || st.id === "info_desk") continue;
      const label = st.id.startsWith("left") ? "Левый вход" : "Правый вход";
      this._drawPill(
        g, this._project([st.x, st.y + 44], floor), label,
        "#162c46", "#ffffff", Math.round(16 * fsScale),
        () => this.onSelectStart?.(st.id),
        `Начать маршрут: ${label}, ${floor} этаж`
      );
    }
    const route = this.routeData;
    if (route?.status === "ROUTE_AVAILABLE") {
      const fsRoute = Math.round(18 * fsScale);
      if (route.alreadyNear) {
        if (route.destination?.floor === floor && route.destination.approach) {
          const [x, y] = route.destination.approach;
          const nearLabel = route.destination.service === "pickup:1" ? "→ Выдача заказов (на улице)" : "Рядом с ориентиром";
          this._drawPill(g, this._project([x, y - 28], floor), nearLabel, "#1653b3", "#ffffff", fsRoute);
        }
      } else {
        const start = this.data.starts.find(item => item.id === route.start && item.floor === floor);
        if (start) {
          this._drawPill(g, this._project([start.x, start.y + (start.id === "info_desk" ? 34 : -28)], floor),
            start.id === "info_desk" ? "Старт от инфостойки" : "Старт маршрута",
            "#162c46", "#ffffff", fsRoute);
        }
        const transfer = route.segments.find(segment => segment.toFloor === floor);
        if (transfer) {
          const toPt = alignedTransferTo(transfer);
          this._drawPill(g, this._project([toPt[0], toPt[1] + 35], floor),
            floor > transfer.floor ? "Вы подниметесь здесь" : "Вы спуститесь здесь",
            "#162c46", "#ffffff", fsRoute);
        }
        if (route.destination?.floor === floor && route.destination.approach) {
          const [x, y] = route.destination.approach;
          const [px, py] = this._project([x, y], floor);
          // Re-draw blue marker above service pills so labels never cover the destination pin.
          g.appendChild(svgEl("circle", { cx: px, cy: py, r: 24, fill: "#4e8eff", opacity: 0.30, "pointer-events": "none" }));
          g.appendChild(svgEl("circle", { cx: px, cy: py, r: 13, fill: "#155eef", stroke: "#ffffff", "stroke-width": 4, "pointer-events": "none" }));
          const destLabel = route.destination.service === "pickup:1"
            ? "→ Выдача заказов (на улице)"
            : route.precision === "department"
              ? "Подход к отделу"
              : route.precision === "aisle" && route.destination.aisle != null
                ? `Аллея №${route.destination.aisle}`
                : "Конец маршрута";
          this._drawPill(g, this._project([x, y - 34], floor), destLabel, "#155eef", "#ffffff", fsRoute);
        }
      }
    }

    if (this.floorMode === "both") {
      const fb = fdata.bounds;
      const pt = this._project([fb[0] + 115, fb[1] - 46], floor);
      this._drawPill(g, pt, `${floor} этаж`, "#0b2239", "#ffda25", Math.round(24 * fsScale), () => this.onSelectFloor?.(floor));
    }

    root.appendChild(g);
  }

  draw() {
    if (!this.data) return;
    const bridgeFocused = Boolean(document.activeElement?.matches("[data-route-bridge]")
      && this.svg.contains(document.activeElement));
    const defs = svgEl("defs");
    const hatch = svgEl("pattern", {
      id: "v9-hatch", width: 16, height: 16, patternUnits: "userSpaceOnUse", patternTransform: "rotate(35)",
    });
    hatch.appendChild(svgEl("rect", { width: 16, height: 16, fill: "#fff7cc" }));
    hatch.appendChild(svgEl("path", { d: "M0 0 V16", stroke: "#e0aa00", "stroke-width": 4 }));
    defs.appendChild(hatch);

    const root = svgEl("g");
    const portrait = this._isPortrait();
    const fsScale = this.floorMode === "both" ? (portrait ? 1.28 : 1.08) : (portrait ? 1.22 : 0.96);

    if (this.floorMode === "both") {
      const b1 = this.data.floors["1"].bounds;
      const b2 = this.data.floors["2"].bounds;
      const corners = [
        ...rectCorners(b1).map(p => this._project(p, 1)),
        ...rectCorners(b2).map(p => this._project(p, 2)),
      ];
      const xs = corners.map(p => p[0]);
      const ys = corners.map(p => p[1]);
      this.baseBox = {
        x: Math.min(...xs) - 70,
        y: Math.min(...ys) - (portrait ? 110 : 170),
        w: Math.max(...xs) - Math.min(...xs) + 140,
        h: Math.max(...ys) - Math.min(...ys) + (portrait ? 185 : 245),
      };
      this._drawFloor(1, root, fsScale);
      this._drawFloor(2, root, fsScale);

      // Subtle transfer bridge between lift/travelator icons when route spans floors
      const seg = this.routeData?.status === "ROUTE_AVAILABLE"
        ? this.routeData.segments.find(s => s.toFloor)
        : null;
      const midX = portrait ? (b1[0] + b1[2]) / 2 : b1[2] + 70;
      const midY = portrait ? b1[3] + 85 : (b1[1] + b1[3]) / 2;
      if (portrait) {
        root.appendChild(svgEl("line", { x1: b1[0] + 40, y1: midY, x2: b1[2] - 40, y2: midY, stroke: "#cbd5e1", "stroke-width": 3, "stroke-dasharray": "14 10" }));
      } else {
        root.appendChild(svgEl("line", { x1: midX, y1: b1[1] + 20, x2: midX, y2: b1[3] - 20, stroke: "#cbd5e1", "stroke-width": 3, "stroke-dasharray": "14 10" }));
      }
      if (seg) {
        const label = seg.kind === "elevator" ? "Лифт: 1 ↔ 2" : "Траволатор: 1 ↔ 2";
        const pillPos = portrait ? [midX, midY] : [midX, Math.min(b1[1], b2[1]) - 110];
        this._drawPill(root, pillPos, label, seg.kind === "elevator" ? "var(--bridge-blue)" : "#0b2239",
          "#ffffff", Math.round(20 * fsScale), this.onSelectTransition).setAttribute("data-route-bridge", "");
      }
    } else {
      const fb = this.data.floors[String(this.floorMode)].bounds;
      const blocks = this.data.floors[String(this.floorMode)].features?.blocks || [];
      const minX = Math.min(fb[0], ...blocks.map(b => b.rect[0] - 12));
      this.baseBox = { x: minX - 80, y: fb[1] - 85, w: fb[2] - minX + 160, h: fb[3] - fb[1] + 185 };
      this._drawFloor(this.floorMode, root, fsScale);
    }

    this.svg.setAttribute("aria-label", this.floorMode === "both" ? "План отделов обоих этажей" : `План отделов · ${this.floorMode} этаж`);
    this.svg.replaceChildren(defs, root);
    this._applyViewBox();
    if (bridgeFocused) this.svg.querySelector("[data-route-bridge]")?.focus({ preventScroll: true });
  }

  _bindGestures() {
    const signal = this._inputAbort.signal;
    let moved = false;
    let pinch = null;
    const distance = () => {
      const [a, b] = this.pointers.values();
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const midpoint = () => {
      const [a, b] = this.pointers.values();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const svgPoint = ({ x, y }) => {
      const pt = this.svg.createSVGPoint();
      pt.x = x; pt.y = y;
      const ctm = this.svg.getScreenCTM();
      return ctm ? pt.matrixTransform(ctm.inverse()) : { x: this.baseBox.x, y: this.baseBox.y };
    };
    const position = e => ({ x: e.clientX, y: e.clientY });
    const beginDrag = ({ x, y }) => {
      this.dragging = { x, y, panX: this.pan.x, panY: this.pan.y };
    };

    this.svg.addEventListener("pointerdown", e => {
      this._floorFade?.cancel();
      this.pointers.set(e.pointerId, position(e));
      if (this.pointers.size === 1) {
        moved = false;
        pinch = null;
        beginDrag(position(e));
      } else if (this.pointers.size === 2) {
        moved = true;
        this.pinchDist = distance();
        pinch = { distance: this.pinchDist, zoom: this.zoom, anchor: svgPoint(midpoint()) };
      }
    }, { signal });
    this.svg.addEventListener("pointermove", e => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, position(e));
      if (this.pointers.size >= 2) {
        const d = distance();
        if (pinch && pinch.distance > 10 && d > 5) {
          this.zoom = Math.max(0.7, Math.min(8.0, pinch.zoom * d / pinch.distance));
          this._applyViewBox();
          const under = svgPoint(midpoint());
          this.pan.x += under.x - pinch.anchor.x;
          this.pan.y += under.y - pinch.anchor.y;
          this._applyViewBox();
        }
        this.pinchDist = d;
      } else if (this.dragging) {
        const dx = e.clientX - this.dragging.x;
        const dy = e.clientY - this.dragging.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;
        this.svg.setPointerCapture(e.pointerId);
        this.svg.classList.add("dragging");
        const rect = this.svg.getBoundingClientRect();
        const scale = Math.max(this.baseBox.w / rect.width, this.baseBox.h / rect.height) / this.zoom;
        this.pan.x = this.dragging.panX + dx * scale;
        this.pan.y = this.dragging.panY + dy * scale;
        this._applyViewBox();
      }
    }, { signal });
    const end = e => {
      this.pointers.delete(e.pointerId);
      this.pinchDist = 0;
      pinch = null;
      if (this.pointers.size === 1) beginDrag(this.pointers.values().next().value);
      if (!this.pointers.size) {
        this.dragging = null;
        this.svg.classList.remove("dragging");
      }
    };
    this.svg.addEventListener("pointerup", end, { signal });
    this.svg.addEventListener("pointercancel", end, { signal });
    this.svg.addEventListener("pointerleave", e => {
      if (!this.svg.hasPointerCapture(e.pointerId)) end(e);
    }, { signal });
    window.addEventListener("blur", () => this._clearPointers(), { signal });
    this.svg.addEventListener("click", e => {
      if (moved && e.detail > 0) e.stopImmediatePropagation();
    }, { capture: true, signal });
    this.svg.addEventListener("keydown", e => {
      const step = 65 / this.zoom;
      const directions = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (e.key === "+" || e.key === "=") this.zoomBy(1.25);
      else if (e.key === "-") this.zoomBy(1 / 1.25);
      else if (e.key === "Home") this.reset();
      else if (directions[e.key]) {
        const [dx, dy] = directions[e.key];
        this.pan.x += dx;
        this.pan.y += dy;
        this._applyViewBox();
      } else return;
      e.preventDefault();
    }, { signal });
    this.svg.addEventListener("wheel", e => {
      e.preventDefault();
      this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    }, { passive: false, signal });
  }
}
