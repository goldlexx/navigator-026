const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, text = "") {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text) el.textContent = text;
  return el;
}

function rectCorners([l, t, r, b]) {
  return [[l, t], [r, t], [r, b], [l, b]];
}

export class StoreMapSvgV93 {
  constructor(svg, { onSelectDepartment, onSelectFloor, onSelectService } = {}) {
    this.svg = svg;
    this.onSelectDepartment = onSelectDepartment;
    this.onSelectFloor = onSelectFloor;
    this.onSelectService = onSelectService;
    this.floorMode = 1; // 1 | 2 | "both"
    this.selectedDept = null;
    this.routeData = null;
    this.data = null;
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.dragging = null;
    this.pointers = new Map();
    this.pinchDist = 0;
    this.baseBox = { x: 0, y: 0, w: 1200, h: 900 };
    this.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    this._bindGestures();
  }

  mount(data) {
    this.data = data;
    this.svg.setAttribute("tabindex", "0");
    this.draw();
  }

  setFloorMode(mode) {
    this.floorMode = mode === "both" ? "both" : Number(mode) === 2 ? 2 : 1;
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.draw();
  }

  setFloor(fl) {
    this.setFloorMode(fl);
  }

  setSelectedDepartment(target) {
    this.selectedDept = target
      ? { ...target, floor: Number(target.floor) }
      : null;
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

  reset() {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this._applyViewBox();
  }

  zoomBy(factor) {
    this.zoom = Math.max(0.7, Math.min(4.0, this.zoom * factor));
    this._applyViewBox();
  }

  _applyViewBox() {
    const { x, y, w, h } = this.baseBox;
    const vw = w / this.zoom;
    const vh = h / this.zoom;
    const vx = x + (w - vw) / 2 - this.pan.x;
    const vy = y + (h - vh) / 2 - this.pan.y;
    this.svg.setAttribute("viewBox", `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`);
  }

  _project(pt, floor) {
    if (this.floorMode !== "both") return [pt[0], pt[1]];
    const f1Bounds = this.data.floors["1"].bounds;
    const dx = pt[0] - f1Bounds[0];
    const dy = pt[1] - f1Bounds[1];
    return [dx + 0.34 * dy + 130, -0.14 * dx + 0.56 * dy + (floor === 2 ? 140 : 970)];
  }

  _poly(rect, floor) {
    return rectCorners(rect)
      .map(p => this._project(p, floor).map(v => v.toFixed(1)).join(","))
      .join(" ");
  }

  _drawPill(parent, pt, text, fill, ink = "#ffffff", fontSize = 15, onClick = null) {
    const bw = Math.max(76, text.length * (fontSize * 0.68) + 24);
    const bh = fontSize + 16;
    const g = svgEl("g", onClick ? { style: "cursor:pointer" } : {});
    if (onClick) g.addEventListener("click", onClick);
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
      "font-weight": 700,
      "text-anchor": "middle",
      "dominant-baseline": "central",
    }, text));
    parent.appendChild(g);
  }

  _drawFloor(floor, root) {
    const fdata = this.data.floors[String(floor)];
    const feats = fdata.features || {};
    const g = svgEl("g", { class: "v9-svg-floor", "data-floor": floor });
    const serviceFill = key => this.selectedDept?.service === `${key}:${floor}` ? "#ffdc40" : "#16a3b8";

    // Slab shadow edge
    if (this.floorMode === "both") {
      const sh = rectCorners(fdata.bounds).map(p => {
        const [x, y] = this._project(p, floor);
        return `${x.toFixed(1)},${(y + 18).toFixed(1)}`;
      }).join(" ");
      g.appendChild(svgEl("polygon", { points: sh, fill: "#8898ac" }));
    }

    // Main floor slab
    g.appendChild(svgEl("polygon", {
      points: this._poly(fdata.bounds, floor),
      fill: "#d2dbe7",
      stroke: "#8898ac",
      "stroke-width": 3,
      "stroke-linejoin": "round",
    }));

    // Corridors
    for (const [x1, y1, x2, y2, width] of fdata.walkways) {
      const a = this._project([x1, y1], floor);
      const b = this._project([x2, y2], floor);
      g.appendChild(svgEl("line", {
        x1: a[0].toFixed(1), y1: a[1].toFixed(1),
        x2: b[0].toFixed(1), y2: b[1].toFixed(1),
        stroke: "#b6c2d1",
        "stroke-width": (this.floorMode === "both" ? width * 0.65 : width).toFixed(1),
        "stroke-linecap": "round",
      }));
    }

    // Non-department architectural blocks (Подиум, Отдел ПРО, gallery strip)
    for (const blk of feats.blocks || []) {
      g.appendChild(svgEl("polygon", {
        points: this._poly(blk.rect, floor),
        fill: "#f9fbfd",
        stroke: "#dbe3ee",
        "stroke-width": 2,
        "stroke-linejoin": "round",
      }));
    }

    // Checkouts
    for (const co of feats.checkouts_bank?.rects || []) {
      g.appendChild(svgEl("polygon", {
        points: this._poly(co, floor),
        fill: serviceFill("checkouts_bank"),
        stroke: "#ffffff",
        "stroke-width": 2,
      }));
    }

    // Customer service center
    if (feats.customer_service) {
      g.appendChild(svgEl("polygon", {
        points: this._poly(feats.customer_service.rect, floor),
        fill: "#dff4f7",
        stroke: "#16a3b8",
        "stroke-width": 2.5,
      }));
    }

    for (const dept of fdata.departments) for (const zone of dept.zones) {
      const isSel = this.selectedDept?.zone === zone.id;
      const dg = svgEl("g", {
        class: "v9-svg-dept" + (isSel ? " is-selected" : ""),
        "data-zone": zone.id,
        role: "button",
        "aria-label": `${dept.shortName}, ${floor} этаж`,
        tabindex: "0",
        style: "cursor:pointer",
      });
      const select = () => this.onSelectDepartment?.(dept.dept, floor, zone.id);
      dg.addEventListener("click", select);
      dg.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select();
        }
      });
      dg.appendChild(svgEl("polygon", {
        points: this._poly(zone.rect, floor),
        fill: isSel ? (this.selectedDept.approximate ? "url(#v9-hatch)" : "#ffdc40") : "#ffffff",
        stroke: isSel ? "#d99800" : "#b8c5d6",
        "stroke-width": isSel ? 4 : 2,
        "stroke-linejoin": "round",
      }));
      g.appendChild(dg);
    }

    // Lift & travelators
    if (feats.elevator) {
      g.appendChild(svgEl("polygon", {
        points: this._poly(feats.elevator.rect, floor),
        fill: serviceFill("elevator"),
        stroke: "#0e7f91",
        "stroke-width": 2,
      }));
    }
    if (feats.travelators) {
      g.appendChild(svgEl("polygon", {
        points: this._poly(feats.travelators.rect, floor),
        fill: "#1c4a5e",
        stroke: "#16a3b8",
        "stroke-width": 2,
      }));
    }
    if (feats.info_desk) {
      const [cx, cy] = this._project(feats.info_desk.center, floor);
      g.appendChild(svgEl("circle", {
        cx, cy, r: (feats.info_desk.radius || 22) * 0.6,
        fill: serviceFill("info_desk"), stroke: "#ffffff", "stroke-width": 4,
      }));
    }

    // Route on this floor
    if (this.routeData && this.routeData.status === "ROUTE_AVAILABLE") {
      for (const seg of this.routeData.segments) {
        if (seg.kind !== "walk" || seg.floor !== floor) continue;
        const d = seg.points.map((p, idx) => {
          const [x, y] = this._project(p, floor);
          return `${idx ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
        }).join(" ");
        g.appendChild(svgEl("path", { d, fill: "none", stroke: "#ffffff", "stroke-width": 22, "stroke-linecap": "round", "stroke-linejoin": "round" }));
        g.appendChild(svgEl("path", {
          d, fill: "none", stroke: "#1469eb", "stroke-width": 14,
        }));
        g.appendChild(svgEl("path", {
          d, fill: "none", stroke: "#b3d8ff", "stroke-width": 5,
          "stroke-linecap": "round", "stroke-linejoin": "round",
          class: this.reducedMotion.matches ? "" : "v9-svg-route-anim",
        }));
      }
      const dest = this.routeData.destination;
      if (dest?.floor === floor && dest.approach) {
        const [px, py] = this._project(dest.approach, floor);
        g.appendChild(svgEl("circle", { cx: px, cy: py, r: 22, fill: "#4ca2ff", opacity: 0.35 }));
        g.appendChild(svgEl("circle", { cx: px, cy: py, r: 13, fill: "#1c78ff", stroke: "#ffffff", "stroke-width": 4 }));
      }
    }

    // Each label selects exactly the block to which it is anchored.
    for (const dept of fdata.departments) for (const zone of dept.zones) {
      this._drawPill(g, this._project(zone.labelPoint, floor), dept.shortName, "#0b2239",
        this.selectedDept?.zone === zone.id ? "#ffda25" : "#ffffff", 15,
        () => this.onSelectDepartment?.(dept.dept, floor, zone.id));
    }
    for (const blk of feats.blocks || []) {
      if (blk.label && blk.labelPoint) {
        this._drawPill(g, this._project(blk.labelPoint, floor), blk.label, "#162c46", "#ffffff", 13);
      }
    }
    if (feats.elevator) {
      const r = feats.elevator.rect;
      this._drawPill(g, this._project([(r[0] + r[2]) / 2, r[1] - 10], floor), "Лифт", "#16a3b8", "#ffffff", 13);
    }
    if (feats.travelators) {
      this._drawPill(g, this._project(feats.travelators.labelPoint, floor), "Траволаторы", "#16a3b8", "#ffffff", 13);
    }
    if (feats.checkouts_bank?.labelPoint) {
      const p = feats.checkouts_bank.labelPoint;
      this._drawPill(g, this._project([p[0], p[1] + 22], floor), "Кассы", "#16a3b8", "#ffffff", 13);
    }
    if (feats.info_desk?.labelPoint) {
      this._drawPill(g, this._project(feats.info_desk.labelPoint, floor), "Инфостойка", "#16a3b8", "#ffffff", 13);
    }
    if (feats.customer_service?.labelPoint) {
      this._drawPill(g, this._project(feats.customer_service.labelPoint, floor), "Центр обслуживания клиентов", "#16a3b8", "#ffffff", 12);
    }
    for (const st of this.data.starts) {
      if (st.floor !== floor || st.id === "info_desk") continue;
      this._drawPill(g, this._project([st.x, st.y + 38], floor), st.id.startsWith("left") ? "Левый вход" : "Правый вход", "#162c46", "#ffffff", 12);
    }

    if (this.floorMode === "both") {
      const fb = fdata.bounds;
      const pt = this._project([fb[0] - 42, fb[3] - 90], floor);
      this._drawPill(g, pt, `${floor} этаж`, "#0b2239", "#ffda25", 16, () => this.onSelectFloor?.(floor));
    }

    root.appendChild(g);
  }

  draw() {
    if (!this.data) return;
    const defs = svgEl("defs");
    const hatch = svgEl("pattern", {
      id: "v9-hatch", width: 16, height: 16, patternUnits: "userSpaceOnUse", patternTransform: "rotate(35)",
    });
    hatch.appendChild(svgEl("rect", { width: 16, height: 16, fill: "#fff7cc" }));
    hatch.appendChild(svgEl("path", { d: "M0 0 V16", stroke: "#e0aa00", "stroke-width": 4 }));
    defs.appendChild(hatch);

    const root = svgEl("g");
    if (this.floorMode === "both") {
      const corners = [1, 2].flatMap(floor => rectCorners(this.data.floors[String(floor)].bounds)
        .map(point => this._project(point, floor)));
      const xs = corners.map(point => point[0]);
      const ys = corners.map(point => point[1]);
      this.baseBox = { x: Math.min(...xs) - 85, y: Math.min(...ys) - 65,
        w: Math.max(...xs) - Math.min(...xs) + 145, h: Math.max(...ys) - Math.min(...ys) + 135 };
      this._drawFloor(1, root);
      if (this.routeData && this.routeData.status === "ROUTE_AVAILABLE") {
        for (const seg of this.routeData.segments) {
          if (seg.toFloor) {
            const p1 = this._project(seg.from, seg.floor);
            const p2 = this._project(seg.to, seg.toFloor);
            root.appendChild(svgEl("line", {
              x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1],
              stroke: seg.kind === "elevator" ? "#1e74f5" : "#16a3b8",
              "stroke-width": 8, "stroke-dasharray": "12 8",
            }));
          }
        }
      }
      this._drawFloor(2, root);
    } else {
      const fb = this.data.floors[String(this.floorMode)].bounds;
      this.baseBox = { x: fb[0] - 85, y: fb[1] - 85, w: fb[2] - fb[0] + 170, h: fb[3] - fb[1] + 205 };
      this._drawFloor(this.floorMode, root);
    }

    this.svg.setAttribute("aria-label", this.floorMode === "both" ? "План отделов обоих этажей" : `План отделов · ${this.floorMode} этаж`);
    this.svg.replaceChildren(defs, root);
    this._applyViewBox();
  }

  _bindGestures() {
    let moved = false;
    const distance = () => {
      const [a, b] = this.pointers.values();
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const position = e => ({ x: e.clientX, y: e.clientY });
    const beginDrag = ({ x, y }) => {
      this.dragging = { x, y, panX: this.pan.x, panY: this.pan.y };
    };

    this.svg.addEventListener("pointerdown", e => {
      this.pointers.set(e.pointerId, position(e));
      if (this.pointers.size === 1) {
        moved = false;
        beginDrag(position(e));
      } else if (this.pointers.size === 2) {
        moved = true;
        this.pinchDist = distance();
      }
    });
    this.svg.addEventListener("pointermove", e => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, position(e));
      if (this.pointers.size >= 2) {
        const d = distance();
        if (this.pinchDist > 10) this.zoomBy(d / this.pinchDist);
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
    });
    const end = e => {
      this.pointers.delete(e.pointerId);
      this.pinchDist = 0;
      if (this.pointers.size === 1) beginDrag(this.pointers.values().next().value);
      if (!this.pointers.size) {
        this.dragging = null;
        this.svg.classList.remove("dragging");
      }
    };
    this.svg.addEventListener("pointerup", end);
    this.svg.addEventListener("pointercancel", end);
    this.svg.addEventListener("pointerleave", e => {
      if (!this.svg.hasPointerCapture(e.pointerId)) end(e);
    });
    this.svg.addEventListener("click", e => {
      if (moved && e.detail > 0) e.stopImmediatePropagation();
    }, true);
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
    });
    this.svg.addEventListener("wheel", e => {
      e.preventDefault();
      this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    }, { passive: false });
  }
}
