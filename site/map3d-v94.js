import * as THREE from "./vendor/three/three.module.js";
import { MapControls } from "./vendor/three/addons/controls/MapControls.js";
import { RoomEnvironment } from "./vendor/three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "./vendor/three/addons/geometries/RoundedBoxGeometry.js";
import * as BufferGeometryUtils from "./vendor/three/addons/utils/BufferGeometryUtils.js";

const ORIGIN_X = 1715.0;
const ORIGIN_Z = 1035.0;
const SCALE = 0.05;
const SLAB_DEPTH = 1.72;
const FLOOR_GAP_Y = 0; // Concept B: Adaptive Split-Viewport renders floors separately with zero stilts
const DEPT_HEIGHT = 1.80;
const DEPT_RADIUS = 0.28;
const DEPT_ACTIVE_LIFT = 0.56;

// Harmonious distinct pastel architectural palette for all 15 departments (shared with 2D SVG)
const DEPARTMENT_COLORS = new Map([
  [1, 0xe8d8c3],   // Строительные материалы
  [2, 0xe5cfb8],   // Столярные / Двери
  [3, 0xcfdcf2],   // Электротовары
  [4, 0xd8d5f0],   // Инструменты
  [5, 0xeadcc8],   // Напольные покрытия
  [6, 0xefd6c8],   // Плитка
  [7, 0xc9e4ec],   // Сантехника
  [8, 0xcbe5ee],   // Водоснабжение
  [9, 0xcde5c8],   // Сад
  [10, 0xc9d8e8],  // Скобяные изделия
  [11, 0xe6d2eb],  // Краски
  [12, 0xebd4e3],  // Декор
  [13, 0xf2dfbe],  // Освещение
  [14, 0xcbe6dc],  // Хранение
  [15, 0xd2e8dc],  // Кухни
]);

// Visual framing/lighting presets (keep b as primary calibrated studio preset)
const VISUAL_PRESETS = {
  a: { bg: 0xf1f3f6, slabTop: 0xe8edf3, slabSide: 0x8295ab, walkway: 0xc8d2de, exposure: 1.04, hemiSW: 1.28, sunInt: 1.46, pad: 1.08 },
  b: { bg: 0xf1f3f6, slabTop: 0xeaeff5, slabSide: 0x7d90a6, walkway: 0xc4ceda, exposure: 1.06, hemiSW: 1.32, sunInt: 1.56, pad: 1.04 },
  c: { bg: 0xeef1f5, slabTop: 0xe2e8f0, slabSide: 0x75889e, walkway: 0xbec8d6, exposure: 1.02, hemiSW: 1.20, sunInt: 1.40, pad: 1.02 },
};
const ACTIVE_PRESET_NAME = (() => {
  try {
    const p = new URLSearchParams(location.search).get("preset");
    return VISUAL_PRESETS[p] ? p : "b";
  } catch { return "b"; }
})();
const ACTIVE_PRESET = VISUAL_PRESETS[ACTIVE_PRESET_NAME];

// Refined architectural studio palette
const PALETTE = {
  bg: ACTIVE_PRESET.bg,
  slabTop: ACTIVE_PRESET.slabTop,
  slabSide: ACTIVE_PRESET.slabSide,
  parapet: 0xd5dde7,
  walkway: ACTIVE_PRESET.walkway,
  deptBase: 0xffffff,
  deptDimmed: 0xeceff3,
  deptHover: 0xe7f0ff,
  deptProject: 0xb5e2e6,
  deptActive: 0xffe354,
  deptActiveEmissive: 0xf5b800,
  featureBlock: 0xf5f8fc,
  teal: 0x0b7285,
  tealDark: 0x085564,
  tealLight: 0x26b2c6,
  railDark: 0x1e2f42,
  metal: 0xc2cddb,
  routeBlue: "#155eef",
  routeHalo: 0xffffff,
  pinBlue: 0x155eef,
  pinGlow: 0x4e8eff,
};

function toWorldX(vx) {
  return (vx - ORIGIN_X) * SCALE;
}

function toWorldZ(vy) {
  return (vy - ORIGIN_Z) * SCALE;
}

function createStudioGridTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = "rgba(124, 144, 172, 0.13)";
  ctx.lineWidth = 1.0;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i + 0.5, 0);
    ctx.lineTo(i + 0.5, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i + 0.5);
    ctx.lineTo(size, i + 0.5);
    ctx.stroke();
  }

  ctx.globalCompositeOperation = "destination-in";
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.16, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.65, "rgba(255,255,255,0.68)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSoftShadowTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.shadowColor = "rgba(18, 36, 62, 0.32)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetX = 12;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "rgba(20, 38, 66, 0.22)";
  const pad = 42;
  ctx.beginPath();
  ctx.roundRect(pad, pad, size - pad * 2, size - pad * 2, 18);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBlockAOTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.shadowColor = "rgba(20, 38, 64, 0.34)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = "rgba(22, 40, 68, 0.26)";
  ctx.beginPath();
  ctx.roundRect(14, 14, size - 28, size - 28, 10);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGlowHaloTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.shadowColor = "rgba(248, 186, 0, 0.95)";
  ctx.shadowBlur = 30;
  ctx.fillStyle = "rgba(255, 206, 26, 0.66)";
  ctx.beginPath();
  ctx.roundRect(30, 30, size - 60, size - 60, 22);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRouteTexture(coreColor) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = coreColor;
  ctx.fillRect(0, 0, 256, 64);

  const sheen = ctx.createLinearGradient(0, 0, 0, 64);
  sheen.addColorStop(0, "rgba(255,255,255,0.04)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0.18)");
  sheen.addColorStop(1, "rgba(255,255,255,0.04)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 256, 64);

  ctx.strokeStyle = "rgba(255,255,255,0.96)";
  ctx.lineWidth = 6.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const offset of [48, 128, 208]) {
    ctx.beginPath();
    ctx.moveTo(offset - 12, 17);
    ctx.lineTo(offset + 6, 32);
    ctx.lineTo(offset - 12, 47);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(offset + 3, 17);
    ctx.lineTo(offset + 21, 32);
    ctx.lineTo(offset + 3, 47);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  return texture;
}

function createRouteOcclusionMask() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 4;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 64, 4);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 18, 4);
  ctx.fillRect(32, 0, 18, 4);
  const mask = new THREE.CanvasTexture(canvas);
  mask.wrapS = THREE.RepeatWrapping;
  return mask;
}

function createBeltTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#142f3e";
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = "#265c73";
  for (let x = 0; x < 128; x += 8) {
    ctx.fillRect(x, 0, 3.5, 64);
  }
  ctx.fillStyle = "rgba(56, 205, 224, 0.45)";
  ctx.fillRect(0, 0, 128, 4.5);
  ctx.fillRect(0, 59.5, 128, 4.5);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  return texture;
}

function createHatchTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffed9e";
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = "#d99b00";
  ctx.lineWidth = 6;
  for (let x = -64; x <= 128; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 64, 64);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function buildSlabGeometry(bounds, cutouts) {
  const [l, t, r, b] = bounds;
  const x0 = toWorldX(l);
  const x1 = toWorldX(r);
  const y0 = -toWorldZ(b);
  const y1 = -toWorldZ(t);
  const cr = 0.7;

  const shape = new THREE.Shape();
  shape.moveTo(x0 + cr, y0);
  shape.lineTo(x1 - cr, y0);
  shape.quadraticCurveTo(x1, y0, x1, y0 + cr);
  shape.lineTo(x1, y1 - cr);
  shape.quadraticCurveTo(x1, y1, x1 - cr, y1);
  shape.lineTo(x0 + cr, y1);
  shape.quadraticCurveTo(x0, y1, x0, y1 - cr);
  shape.lineTo(x0, y0 + cr);
  shape.quadraticCurveTo(x0, y0, x0 + cr, y0);

  for (const [cl, ct, crx, cb] of cutouts || []) {
    const hole = new THREE.Path();
    const hx0 = toWorldX(cl);
    const hx1 = toWorldX(crx);
    const hy0 = -toWorldZ(cb);
    const hy1 = -toWorldZ(ct);
    hole.moveTo(hx0, hy0);
    hole.lineTo(hx0, hy1);
    hole.lineTo(hx1, hy1);
    hole.lineTo(hx1, hy0);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: SLAB_DEPTH,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.16,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, -SLAB_DEPTH - 0.16, 0);
  geom.computeBoundingSphere();
  return geom;
}

function createQuad(ax, az, bx, bz, width, y, uStart, uEnd) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const nx = (-dz / len) * (width / 2);
  const nz = (dx / len) * (width / 2);

  const positions = new Float32Array([
    ax + nx, y, az + nz,
    ax - nx, y, az - nz,
    bx + nx, y, bz + nz,
    bx - nx, y, bz - nz,
  ]);
  const normals = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  const uvs = new Float32Array([uStart, 1, uStart, 0, uEnd, 1, uEnd, 0]);
  const indices = new Uint16Array([0, 2, 1, 2, 3, 1]);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  return geom;
}

function buildWalkwayGeometry(walkways, yOffset = 0.04) {
  const parts = [];
  for (const [x1, y1, x2, y2, width] of walkways) {
    const ax = toWorldX(x1);
    const az = toWorldZ(y1);
    const bx = toWorldX(x2);
    const bz = toWorldZ(y2);
    const w = Math.max(0.95, width * SCALE);
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const ex = (dx / len) * (w * 0.48);
    const ez = (dz / len) * (w * 0.48);
    parts.push(createQuad(ax - ex, az - ez, bx + ex, bz + ez, w, yOffset, 0, 1));
  }
  if (!parts.length) return null;
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function roundPolyline(pts, radius = 1.05, segments = 4) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const vx1 = prev[0] - curr[0];
    const vz1 = prev[1] - curr[1];
    const vx2 = next[0] - curr[0];
    const vz2 = next[1] - curr[1];
    const l1 = Math.hypot(vx1, vz1);
    const l2 = Math.hypot(vx2, vz2);
    if (l1 < 0.05 || l2 < 0.05) { out.push(curr); continue; }
    const dot = (vx1 * vx2 + vz1 * vz2) / (l1 * l2);
    if (dot < -0.98 || dot > 0.98) { out.push(curr); continue; }
    const r = Math.min(radius, l1 * 0.38, l2 * 0.38);
    const pStart = [curr[0] + (vx1 / l1) * r, curr[1] + (vz1 / l1) * r];
    const pEnd = [curr[0] + (vx2 / l2) * r, curr[1] + (vz2 / l2) * r];
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const omt = 1 - t;
      out.push([
        omt * omt * pStart[0] + 2 * omt * t * curr[0] + t * t * pEnd[0],
        omt * omt * pStart[1] + 2 * omt * t * curr[1] + t * t * pEnd[1],
      ]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function buildPerimeterParapetGeometry(bounds, height = 0.42, thickness = 0.24) {
  const [l, t, r, b] = bounds;
  const x0 = toWorldX(l) - thickness * 0.35;
  const x1 = toWorldX(r) + thickness * 0.35;
  const z0 = toWorldZ(t) - thickness * 0.35;
  const z1 = toWorldZ(b) + thickness * 0.35;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const y = height / 2 + 0.02;
  const parts = [
    new THREE.BoxGeometry(w, height, thickness).translate(cx, y, z0 + thickness / 2),
    new THREE.BoxGeometry(w, height, thickness).translate(cx, y, z1 - thickness / 2),
    new THREE.BoxGeometry(thickness, height, d).translate(x0 + thickness / 2, y, cz),
    new THREE.BoxGeometry(thickness, height, d).translate(x1 - thickness / 2, y, cz),
  ];
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function buildContinuousRibbon(pts, width, y, uvScale) {
  if (pts.length < 2) return null;
  const hw = width / 2;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let accLen = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) accLen += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    let tx, tz;
    if (i === 0) {
      tx = pts[1][0] - p[0];
      tz = pts[1][1] - p[1];
    } else if (i === pts.length - 1) {
      tx = p[0] - pts[i - 1][0];
      tz = p[1] - pts[i - 1][1];
    } else {
      const a = pts[i - 1];
      const b = pts[i + 1];
      tx = b[0] - a[0];
      tz = b[1] - a[1];
    }
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const nx = -tz * hw;
    const nz = tx * hw;

    positions.push(p[0] + nx, y, p[1] + nz, p[0] - nx, y, p[1] - nz);
    normals.push(0, 1, 0, 0, 1, 0);
    const u = accLen / uvScale;
    uvs.push(u, 1, u, 0);
    if (i < pts.length - 1) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 2, k + 3, k + 1);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function makeTeardropPin(colorHex) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.22,
    metalness: 0.1,
    emissive: 0x0a3fa8,
    emissiveIntensity: 0.22,
  });
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

  const tip = new THREE.Mesh(new THREE.ConeGeometry(1.05, 2.05, 24), bodyMat);
  tip.rotation.x = Math.PI;
  tip.position.y = 1.02;
  tip.castShadow = true;
  group.add(tip);

  const head = new THREE.Mesh(new THREE.SphereGeometry(1.32, 24, 18), bodyMat);
  head.position.y = 2.25;
  head.castShadow = true;
  group.add(head);

  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 12), whiteMat);
  dot.position.set(0, 2.28, 0.94);
  group.add(dot);
  const dotBack = dot.clone();
  dotBack.position.set(0, 2.28, -0.94);
  group.add(dotBack);

  group.scale.setScalar(1.08);
  return group;
}

function makeElevatorModel(w, d, h = 3.9) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: PALETTE.teal, roughness: 0.30, metalness: 0.18 });
  const roofMat = new THREE.MeshStandardMaterial({ color: PALETTE.tealLight, roughness: 0.26, metalness: 0.12 });
  const frameMat = new THREE.MeshStandardMaterial({ color: PALETTE.tealDark, roughness: 0.42, metalness: 0.25 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xd9f2f7, roughness: 0.20, metalness: 0.38 });

  const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.20), bodyMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const cap = new THREE.Mesh(new RoundedBoxGeometry(w + 0.18, 0.32, d + 0.18, 2, 0.08), roofMat);
  cap.position.y = h + 0.10;
  cap.castShadow = true;
  group.add(cap);

  // Dark metallic door surround + recessed double sliding doors
  const doorW = w * 0.64;
  const doorH = h * 0.72;
  const surround = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.22, doorH + 0.16, 0.12), frameMat);
  surround.position.set(0, doorH / 2 + 0.06, d / 2 - 0.02);
  group.add(surround);

  const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.16), doorMat);
  door.position.set(0, doorH / 2 + 0.06, d / 2);
  group.add(door);

  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.10, doorH, 0.20), frameMat);
  seam.position.set(0, doorH / 2 + 0.06, d / 2 + 0.01);
  group.add(seam);

  const indicator = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.42, 0.22, 0.10), frameMat);
  indicator.position.set(0, doorH + 0.36, d / 2 + 0.03);
  group.add(indicator);
  return group;
}

function makeTravelatorAssembly(w, d, beltTex) {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: PALETTE.metal, roughness: 0.36, metalness: 0.32 });
  const trimMat = new THREE.MeshStandardMaterial({ color: PALETTE.tealDark, roughness: 0.44, metalness: 0.2 });
  const railMat = new THREE.MeshStandardMaterial({ color: PALETTE.railDark, roughness: 0.40, metalness: 0.22 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x3ec5d6,
    transparent: true,
    opacity: 0.48,
    roughness: 0.14,
    metalness: 0.12,
    depthWrite: false,
  });
  const beltMat = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.62, metalness: 0.14 });
  const landings = [-1, 1].map(side => new THREE.BoxGeometry(0.38, 0.09, d * 0.92)
    .translate(side * (w / 2 - 0.22), 0.64, 0));
  group.add(new THREE.Mesh(BufferGeometryUtils.mergeGeometries(landings), baseMat));
  landings.forEach(geometry => geometry.dispose());

  const deck = new THREE.Mesh(new RoundedBoxGeometry(w, 0.56, d, 2, 0.12), baseMat);
  deck.position.y = 0.28;
  deck.castShadow = true;
  deck.receiveShadow = true;
  deck.userData.serviceHighlight = true;
  group.add(deck);

  const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.16, d + 0.06), trimMat);
  sideTrim.position.y = 0.50;
  sideTrim.userData.serviceHighlight = true;
  group.add(sideTrim);

  const laneOffsets = [-d * 0.26, d * 0.26];
  const laneW = d * 0.36;
  for (const lz of laneOffsets) {
    const belt = new THREE.Mesh(new THREE.BoxGeometry(w - 0.55, 0.14, laneW), beltMat);
    belt.position.set(0, 0.56, lz);
    group.add(belt);
  }
  const railZs = [-d * 0.46, 0, d * 0.46];
  for (const rz of railZs) {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.35, 0.78, 0.12), glassMat);
    glass.position.set(0, 0.96, rz);
    group.add(glass);

    const rail = new THREE.Mesh(new RoundedBoxGeometry(w - 0.16, 0.16, 0.20, 1, 0.05), railMat);
    rail.position.set(0, 1.38, rz);
    rail.castShadow = true;
    rail.userData.serviceHighlight = true;
    group.add(rail);
  }
  return group;
}

function makeInfoDeskModel(radius) {
  const group = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.04 });
  const tealMat = new THREE.MeshStandardMaterial({ color: PALETTE.teal, roughness: 0.28, metalness: 0.16 });
  const tealTopMat = new THREE.MeshStandardMaterial({ color: PALETTE.tealLight, roughness: 0.24, metalness: 0.10 });
  const wellMat = new THREE.MeshStandardMaterial({ color: PALETTE.tealDark, roughness: 0.58, metalness: 0.12 });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.24, radius * 1.28, 0.18, 28), whiteMat);
  plinth.position.y = 0.09;
  plinth.receiveShadow = true;
  group.add(plinth);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, 1.18, 28), tealMat);
  base.position.y = 0.68;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.12, radius * 1.08, 0.28, 28), tealTopMat);
  ring.position.y = 1.32;
  ring.castShadow = true;
  group.add(ring);

  const well = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.32, 24), wellMat);
  well.position.y = 1.33;
  group.add(well);

  const terminal = new THREE.Mesh(new RoundedBoxGeometry(radius * 0.68, 0.18, radius * 0.50, 1, 0.06), wellMat);
  terminal.rotation.x = -0.22;
  terminal.position.set(0, 1.64, radius * 0.82);
  group.add(terminal);
  return group;
}

function makeCustomerServicePavilion(w, d) {
  const group = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.40, metalness: 0.04 });
  const tealMat = new THREE.MeshStandardMaterial({ color: PALETTE.teal, roughness: 0.30, metalness: 0.14 });
  const tealLightMat = new THREE.MeshStandardMaterial({ color: PALETTE.tealLight, roughness: 0.26, metalness: 0.10 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xa5e4ee,
    transparent: true,
    opacity: 0.60,
    roughness: 0.14,
    metalness: 0.10,
  });

  const counter = new THREE.Mesh(new RoundedBoxGeometry(w, 1.55, d, 2, 0.18), whiteMat);
  counter.position.y = 0.78;
  counter.castShadow = true;
  counter.receiveShadow = true;
  group.add(counter);

  const accentBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.32, d + 0.04), tealMat);
  accentBand.position.y = 0.42;
  group.add(accentBand);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(w * 0.90, 0.80, d * 0.78), glassMat);
  screen.position.set(0, 1.88, 0);
  group.add(screen);

  const fascia = new THREE.Mesh(new RoundedBoxGeometry(w + 0.24, 0.34, d + 0.24, 2, 0.10), tealLightMat);
  fascia.position.y = 2.40;
  fascia.castShadow = true;
  group.add(fascia);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.86, 0.20), tealMat);
      post.position.set(sx * (w / 2 - 0.18), 1.88, sz * (d / 2 - 0.18));
      group.add(post);
    }
  }
  return group;
}

function disposeSubtree(root) {
  root.traverse(child => {
    if (child.geometry) child.geometry.dispose();
    const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    for (const mat of mats) {
      if (mat.userData?.shared) continue;
      for (const value of Object.values(mat)) {
        if (value?.isTexture && !value.userData?.shared) value.dispose();
      }
      mat.dispose();
    }
    if (typeof child.dispose === "function" && child !== root) child.dispose();
  });
}

function createServiceIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "pill-ico");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "./icons.svg#" + name);
  svg.appendChild(use);
  return svg;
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

export class StoreMap3DV94 {
  constructor(host, { onContextLost, onContextRestored, onSelectTransition, onSelectDepartment, onSelectFloor, onSelectService } = {}) {
    this.host = host;
    this.onContextLost = onContextLost;
    this.onContextRestored = onContextRestored;
    this.onSelectTransition = onSelectTransition;
    this.onSelectDepartment = onSelectDepartment;
    this.onSelectFloor = onSelectFloor;
    this.onSelectService = onSelectService;

    this.floorMode = 1;
    this.activeFloor = 1;
    this.active = false;
    this.mounted = false;
    this.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

    this.data = null;
    this.departments = {};
    this.selectedDept = null;
    this.projectDepartments = new Set();
    this.hoveredKey = null;
    this.routeData = null;

    this._projVec = new THREE.Vector3();
    this._camGoalPos = null;
    this._camGoalTarget = null;
    this._raycaster = new THREE.Raycaster();
    this._raycaster.layers.set(1);
    this._pointer = new THREE.Vector2();
    this._pointerDown = { x: 0, y: 0 };

    this._frameId = 0;
    this._renderedFrames = 0;
    this._fpsFrames = 0;
    this._fpsTimer = 0;
    this._fps = 60;
    this._visibleLabels = 0;
    this._overlappingLabels = 0;

    this.labelItems = [];
    this.labelsLayer = document.createElement("div");
    this.labelsLayer.className = "map3d-labels";
    this.host.appendChild(this.labelsLayer);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    const gl = this.renderer.getContext();
    if (!gl) throw new Error("WebGL unavailable");
    const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererStr = [
      String(gl.getParameter(gl.RENDERER) || ""),
      debugExt ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || "") : "",
    ].join(" ");
    this.isSoftwareRenderer = /swiftshader|llvmpipe|software|angle.*swift/i.test(rendererStr);

    // NeutralToneMapping keeps pure whites, rich gold, jewel teal, and cobalt crisp without ACES washout
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = ACTIVE_PRESET.exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareRenderer;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setScissorTest(false);
    this.renderer.domElement.className = "map3d-canvas";
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute("role", "img");
    this.renderer.domElement.setAttribute("aria-label", "Интерактивная объёмная карта отделов магазина Navigator 026");
    this.host.insertBefore(this.renderer.domElement, this.labelsLayer);

    this.renderer.domElement.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      this.setActive(false);
      window.__nav3dContextLost = true;
      this.onContextLost?.();
    });
    this.renderer.domElement.addEventListener("webglcontextrestored", () => {
      window.__nav3dContextLost = false;
      this._setEnvironment();
      this.renderer.shadowMap.needsUpdate = true;
      this.onContextRestored?.();
    });

    // Studio Scene & Sculptural Architectural Lighting
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.bg);

    this._setEnvironment();

    const hemi = new THREE.HemisphereLight(0xffffff, 0xc4d0de, this.isSoftwareRenderer ? ACTIVE_PRESET.hemiSW : 0.96);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffaf0, this.isSoftwareRenderer ? 1.48 : ACTIVE_PRESET.sunInt);
    sun.position.set(-34, 58, 32);
    sun.castShadow = true;
    const mapSize = matchMedia("(max-width: 820px)").matches ? 1024 : 2048;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.camera.left = -46;
    sun.shadow.camera.right = 46;
    sun.shadow.camera.top = 44;
    sun.shadow.camera.bottom = -44;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 160;
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.0002;
    sun.shadow.radius = 4;
    sun.shadow.intensity = 0.42;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0xdbe8fa, 0.34);
    rim.position.set(38, 32, -32);
    this.scene.add(rim);

    // Camera & MapControls
    this.cameraPerspective = new THREE.PerspectiveCamera(36, 1.6, 0.5, 570);
    this.cameraSplit = new THREE.PerspectiveCamera(36, 1.6, 0.5, 570);
    this.camera = this.cameraPerspective;
    this.controls = new MapControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.zoomToCursor = true;
    this.controls.screenSpacePanning = false;
    this.controls.touches.TWO = null;
    this.controls.minAzimuthAngle = -Math.PI / 4;
    this.controls.maxAzimuthAngle = Math.PI / 5;
    this.controls.minZoom = 0.75;
    this.controls.maxZoom = 8;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 420;
    this.controls.addEventListener("change", () => this._invalidate());
    this.controls.maxPolarAngle = 1.02;
    this.controls.minPolarAngle = 0.22;
    this.controls.addEventListener("start", () => {
      this._camGoalPos = null;
      this._camGoalTarget = null;
      this._routeMotionUntil = 0;
      this._floorFade?.cancel();
    });

    // Shared procedural textures
    this._gridTex = createStudioGridTexture();
    this._shadowTex = createSoftShadowTexture();
    this._aoTex = createBlockAOTexture();
    this._haloTex = createGlowHaloTexture();
    this._routeTex = createRouteTexture(PALETTE.routeBlue);
    this._routeOcclusionMask = createRouteOcclusionMask();
    this._beltTex = createBeltTexture();
    this._hatchTex = createHatchTexture();
    [this._gridTex, this._shadowTex, this._aoTex, this._haloTex, this._routeTex, this._routeOcclusionMask, this._beltTex, this._hatchTex].forEach(t => {
      t.userData = { shared: true };
    });

    // Shared materials (low state switches, rich contrast!)
    this._deptMatBase = new THREE.MeshStandardMaterial({
      color: PALETTE.deptBase,
      roughness: 0.48,
      metalness: 0.02,
    });
    this._deptColorMats = new Map();
    for (const color of new Set(DEPARTMENT_COLORS.values())) {
      const material = this._deptMatBase.clone();
      material.color.setHex(color);
      material.roughness = 0.58;
      material.userData.shared = true;
      this._deptColorMats.set(color, material);
    }
    this._deptMatDimmed = new THREE.MeshStandardMaterial({
      color: PALETTE.deptDimmed,
      roughness: 0.78,
      metalness: 0.0,
    });
    this._deptMatHover = new THREE.MeshStandardMaterial({
      color: PALETTE.deptHover,
      roughness: 0.36,
      metalness: 0.02,
    });
    this._deptMatProject = this._deptMatBase.clone();
    this._deptMatProject.color.setHex(PALETTE.deptProject);
    this._deptMatProject.userData.shared = true;
    this._deptMatActive = new THREE.MeshStandardMaterial({
      color: PALETTE.deptActive,
      emissive: PALETTE.deptActiveEmissive,
      emissiveIntensity: 0.20,
      roughness: 0.34,
      metalness: 0.02,
    });
    this._deptMatApprox = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._hatchTex,
      roughness: 0.50,
      metalness: 0.02,
    });
    this._featureMat = new THREE.MeshStandardMaterial({
      color: PALETTE.featureBlock,
      roughness: 0.44,
      metalness: 0.02,
    });
    this._parapetMat = new THREE.MeshStandardMaterial({
      color: PALETTE.parapet,
      roughness: 0.72,
      metalness: 0.04,
    });
    this._capMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.52,
      metalness: 0.02,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    this._podiumMat = new THREE.MeshStandardMaterial({
      color: 0xf4ead2,
      roughness: 0.48,
      metalness: 0.02,
    });
    this._proZoneMat = new THREE.MeshStandardMaterial({
      color: 0xdce7f2,
      roughness: 0.48,
      metalness: 0.02,
    });
    this._woodcutMat = new THREE.MeshStandardMaterial({
      color: 0xefe3d0,
      roughness: 0.48,
      metalness: 0.02,
    });
    this._aoMat = new THREE.MeshBasicMaterial({
      map: this._aoTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });
    [this._deptMatBase, this._deptMatDimmed, this._deptMatHover, this._deptMatActive, this._deptMatApprox, this._featureMat, this._parapetMat, this._capMat, this._podiumMat, this._proZoneMat, this._woodcutMat, this._aoMat].forEach(m => {
      m.userData = { shared: true };
    });
    this._capDummy = new THREE.Object3D();
    this._capInstByFloor = {};

    // Studio grid under store
    const gridPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(165, 138),
      new THREE.MeshBasicMaterial({ map: this._gridTex, transparent: true, depthWrite: false, opacity: 0.95 })
    );
    gridPlane.rotation.x = -Math.PI / 2;
    gridPlane.position.y = -SLAB_DEPTH - 0.34;
    gridPlane.renderOrder = -2;
    this.scene.add(gridPlane);

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);
    this.floorGroups = { 1: new THREE.Group(), 2: new THREE.Group() };
    this.worldGroup.add(this.floorGroups[1], this.floorGroups[2]);
    this.connectorGroup = new THREE.Group();
    this.worldGroup.add(this.connectorGroup);
    this.routeGroups = { 1: new THREE.Group(), 2: new THREE.Group() };
    this.worldGroup.add(this.routeGroups[1], this.routeGroups[2]);
    this.splitDividerEl = document.getElementById("split-divider");
    this.splitBridgeEl = document.getElementById("split-bridge");
    if (this.splitBridgeEl) this.splitBridgeEl.onclick = () => this.onSelectTransition?.();
    this._splitPanes = null;

    this.floorTargetsY = { 1: 0, 2: 0 };
    this.deptMeshes = new Map();
    this.featureMeshes = new Map();
    this.serviceMeshes = new Map();
    this.pickables = [];
    this.markerMeshes = { approachPin: null, approachRing: null, liftCabin: null };

    this._bindEvents();
    this._resizeObserver = new ResizeObserver(() => this._resize());
    this._resizeObserver.observe(this.host);
    this._timer = new THREE.Timer();
    this._timer.connect(document);
    this._onMotionChange = () => this._invalidate();
    this.reducedMotion.addEventListener("change", this._onMotionChange);
    document.addEventListener("visibilitychange", this._onMotionChange);
  }

  _setEnvironment() {
    if (this.isSoftwareRenderer) return;
    this._envTarget?.dispose();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this._envTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this._envTarget.texture;
    this.scene.environmentIntensity = 0.34;
    roomEnv.dispose();
    pmrem.dispose();
  }

  _paneAtClient(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (this.floorMode === "both" && this._splitPanes) {
      for (const fl of [1, 2]) {
        const p = this._splitPanes[fl];
        if (x >= p.left && x <= p.left + p.width && y >= p.top && y <= p.top + p.height) {
          return { floor: fl, pane: p, ndcX: ((x - p.left) / p.width) * 2 - 1, ndcY: -((y - p.top) / p.height) * 2 + 1 };
        }
      }
      return null;
    }
    return {
      floor: this.floorMode,
      pane: { left: 0, top: 0, width: rect.width, height: rect.height },
      ndcX: (x / rect.width) * 2 - 1,
      ndcY: -(y / rect.height) * 2 + 1,
    };
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    // Canvas and POI labels are siblings. Handle 2-finger pinch/pan/rotate on host
    // so both contacts stay tracked even when one starts over a label.
    const contacts = new Map();
    let gesture = false;
    let pair = null;
    let frame = 0;
    const measure = () => {
      const [a, b] = contacts.values();
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        span: Math.hypot(b.x - a.x, b.y - a.y),
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    };
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ground = (m, pane) => {
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        (m.x - rect.left - pane.left) * 2 / pane.width - 1,
        1 - (m.y - rect.top - pane.top) * 2 / pane.height
      );
      const cam = this.camera;
      const oldAspect = cam.aspect;
      if (cam.isPerspectiveCamera) cam.aspect = pane.width / Math.max(1, pane.height);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      ray.setFromCamera(ndc, cam);
      if (cam.isPerspectiveCamera) cam.aspect = oldAspect;
      cam.updateProjectionMatrix();
      return ray.ray.intersectPlane(plane, new THREE.Vector3());
    };
    const startPair = () => {
      if (contacts.size !== 2) return null;
      const m = measure();
      const hit = this._paneAtClient(m.x, m.y);
      if (!hit || m.span < 12) return null;
      const anchor = ground(m, hit.pane);
      if (!anchor) return null;
      return {
        ...m,
        anchor,
        pane: hit.pane,
        target: this.controls.target.clone(),
        offset: this.camera.position.clone().sub(this.controls.target),
        zoom: this.camera.zoom,
      };
    };
    const applyPair = () => {
      frame = 0;
      if (!pair || contacts.size !== 2) return;
      const m = measure();
      const cam = this.camera;
      const controls = this.controls;
      const factor = m.span / pair.span;
      if (factor < 0.05) return;
      const delta = Math.atan2(Math.sin(m.angle - pair.angle), Math.cos(m.angle - pair.angle));
      // Ignore slight angular wobble of a normal pinch; beyond band rotation is continuous.
      const turn = Math.sign(delta) * Math.max(0, Math.abs(delta) - Math.PI / 30);
      const phi = Math.atan2(pair.offset.x, pair.offset.z);
      const angle = THREE.MathUtils.clamp(phi - turn, controls.minAzimuthAngle, controls.maxAzimuthAngle);
      const offset = pair.offset.clone().applyAxisAngle(cam.up, angle - phi);
      if (cam.isOrthographicCamera) cam.zoom = THREE.MathUtils.clamp(pair.zoom * factor, controls.minZoom, controls.maxZoom);
      else offset.setLength(THREE.MathUtils.clamp(offset.length() / factor, controls.minDistance, controls.maxDistance));
      controls.target.copy(pair.target);
      cam.position.copy(pair.target).add(offset);
      cam.lookAt(controls.target);
      cam.updateProjectionMatrix();
      const at = ground(m, pair.pane);
      if (at) {
        const shift = pair.anchor.clone().sub(at);
        cam.position.add(shift);
        controls.target.add(shift);
      }
      this._boundPan();
      controls.update();
      this._invalidate();
    };
    this._inputAbort?.abort();
    this._inputAbort = new AbortController();
    const opts = { signal: this._inputAbort.signal };
    this.host.addEventListener("pointerdown", e => {
      if (e.pointerType === "touch") {
        if (!contacts.size) gesture = false;
        contacts.set(e.pointerId, { x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY });
        if (contacts.size > 1) gesture = true;
        this.controls.enableDamping = false;
        this._camGoalPos = this._camGoalTarget = null;
        this._routeMotionUntil = 0;
        pair = startPair();
      } else {
        gesture = false;
      }
      if (e.target !== this.host && e.target.setPointerCapture) {
        try { e.target.setPointerCapture(e.pointerId); } catch {}
      }
    }, opts);
    this.host.addEventListener("pointermove", e => {
      const p = contacts.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(p.x - p.ox, p.y - p.oy) > 7) gesture = true;
      if (gesture) this._manualTouchView = true;
      if (contacts.size !== 2) return;
      if (!pair) pair = startPair();
      if (pair && !frame) frame = requestAnimationFrame(applyPair);
    }, opts);
    const release = e => {
      if (!contacts.has(e.pointerId)) return;
      if (frame) { cancelAnimationFrame(frame); applyPair(); }
      contacts.delete(e.pointerId);
      pair = startPair();
      if (!contacts.size) this.controls.enableDamping = true;
    };
    this._inputAbort.signal.addEventListener("abort", () => cancelAnimationFrame(frame), { once: true });
    this.host.addEventListener("pointerup", release, opts);
    this.host.addEventListener("pointercancel", release, opts);
    this.host.addEventListener("click", e => {
      if (gesture && e.detail !== 0) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, { ...opts, capture: true });
    this.host.addEventListener("wheel", e => {
      if (this.active && e.target !== dom) {
        e.preventDefault();
        this.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12);
      }
    }, { ...opts, passive: false });

    dom.addEventListener("pointerdown", e => {
      this._pointerDown = { x: e.clientX, y: e.clientY };
    });
    dom.addEventListener("pointermove", e => {
      if (!this.active || !this.mounted || e.pointerType === "touch" || e.buttons) return;
      const hitInfo = this._paneAtClient(e.clientX, e.clientY);
      if (!hitInfo) return;
      this._pointer.set(hitInfo.ndcX, hitInfo.ndcY);
      const prevAspect = this.camera.aspect;
      if (this.floorMode === "both") {
        this.camera.aspect = hitInfo.pane.width / Math.max(1, hitInfo.pane.height);
        this.camera.updateProjectionMatrix();
      }
      this._raycaster.setFromCamera(this._pointer, this.camera);
      const pool = this.floorMode === "both"
        ? this.pickables.filter(m => m.userData.floor === hitInfo.floor)
        : this.pickables.filter(m => this.floorGroups[m.userData.floor]?.visible);
      const visibleHit = this._raycaster.intersectObjects(pool, false)[0];
      if (this.floorMode === "both") {
        this.camera.aspect = prevAspect;
        this.camera.updateProjectionMatrix();
      }
      const nextKey = visibleHit ? visibleHit.object.userData.deptKey : null;
      if (nextKey !== this.hoveredKey) {
        this.hoveredKey = nextKey;
        dom.style.cursor = nextKey ? "pointer" : "grab";
        this._updateDeptVisuals();
      }
    });
    dom.addEventListener("pointerup", e => {
      if (!this.active || !this.mounted) return;
      if (Math.hypot(e.clientX - this._pointerDown.x, e.clientY - this._pointerDown.y) > 7) return;
      const hitInfo = this._paneAtClient(e.clientX, e.clientY);
      if (!hitInfo) return;
      this._pointer.set(hitInfo.ndcX, hitInfo.ndcY);
      const prevAspect = this.camera.aspect;
      if (this.floorMode === "both") {
        this.camera.aspect = hitInfo.pane.width / Math.max(1, hitInfo.pane.height);
        this.camera.updateProjectionMatrix();
      }
      this._raycaster.setFromCamera(this._pointer, this.camera);
      const pool = this.floorMode === "both"
        ? this.pickables.filter(m => m.userData.floor === hitInfo.floor)
        : this.pickables.filter(m => this.floorGroups[m.userData.floor]?.visible);
      const visibleHit = this._raycaster.intersectObjects(pool, false)[0];
      if (this.floorMode === "both") {
        this.camera.aspect = prevAspect;
        this.camera.updateProjectionMatrix();
      }
      if (visibleHit && this.onSelectDepartment) {
        this.onSelectDepartment(visibleHit.object.userData.dept, visibleHit.object.userData.floor, visibleHit.object.userData.zone);
      }
    });
    dom.addEventListener("keydown", e => {
      if (!this.active) return;
      const step = 3.5;
      if (e.key === "+" || e.key === "=") { e.preventDefault(); this.zoomBy(1.25); }
      else if (e.key === "-" || e.key === "_") { e.preventDefault(); this.zoomBy(1 / 1.25); }
      else if (e.key === "Home") { e.preventDefault(); this.reset(true); }
      else if (e.key === "q" || e.key === "Q") { e.preventDefault(); this.rotateBy(-Math.PI / 8); }
      else if (e.key === "e" || e.key === "E") { e.preventDefault(); this.rotateBy(Math.PI / 8); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); this._pan(-step, 0); }
      else if (e.key === "ArrowRight") { e.preventDefault(); this._pan(step, 0); }
      else if (e.key === "ArrowUp") { e.preventDefault(); this._pan(0, -step); }
      else if (e.key === "ArrowDown") { e.preventDefault(); this._pan(0, step); }
    });
  }

  _pan(dx, dz) {
    this._camGoalPos = null;
    this._camGoalTarget = null;
    this.camera.position.x += dx;
    this.camera.position.z += dz;
    this.controls.target.x += dx;
    this.controls.target.z += dz;
    this._invalidate();
  }

  _boundPan() {
    const first = this.data.floors[String(this.floorMode === "both" ? 1 : this.floorMode)].bounds;
    const second = this.floorMode === "both" ? this.data.floors["2"].bounds : first;
    const target = this.controls.target;
    const dx = THREE.MathUtils.clamp(target.x, toWorldX(Math.min(first[0], second[0])),
      toWorldX(Math.max(first[2], second[2]))) - target.x;
    const dz = THREE.MathUtils.clamp(target.z, toWorldZ(Math.min(first[1], second[1])),
      toWorldZ(Math.max(first[3], second[3]))) - target.z;
    if (!dx && !dz) return false;
    target.x += dx;
    target.z += dz;
    this.camera.position.x += dx;
    this.camera.position.z += dz;
    return true;
  }

  _resize(reframe = true) {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w < 10 || h < 10) return;
    const prevW = this._viewWidth;
    const prevH = this._viewHeight;
    const changed = w !== prevW || h !== prevH;
    this._viewWidth = w;
    this._viewHeight = h;
    this.camera.aspect = w / h;
    if (this.camera.isOrthographicCamera) {
      const halfHeight = Math.max(56, 38 / this.camera.aspect);
      this.camera.top = halfHeight;
      this.camera.bottom = -halfHeight;
      this.camera.left = -halfHeight * this.camera.aspect;
      this.camera.right = halfHeight * this.camera.aspect;
    }
    this.camera.updateProjectionMatrix();
    const pixelBudget = this.isSoftwareRenderer ? 640_000 : 5_000_000;
    const ratio = Math.min(window.devicePixelRatio || 1, this.isSoftwareRenderer ? (w <= 820 ? 1.35 : 1) : 2,
      Math.sqrt(pixelBudget / (w * h)));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    if (changed && this.floorMode === "both") {
      this._splitPanes = this._computeSplitPanes();
      this._updateSplitBridgeUI();
    }
    const keepTouchFrame = this._manualTouchView && w === prevW && Math.abs(h - (prevH || h)) < 140;
    if (changed && reframe && this.active && !keepTouchFrame) {
      this._applyCameraGoal(this._goalCameraForMode(this.floorMode), false);
    }
    this._invalidate();
  }

  mount(data, departments) {
    this.data = data;
    this.departments = departments || {};
    this._buildFloors();
    this._buildConnectors();
    this._rebuildLabels();
    this.mounted = true;
    this._resize();
    this.setFloorMode(1, false);
    this.renderer.shadowMap.needsUpdate = true;
    if (this.renderer.compileAsync) {
      this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    } else {
      this.renderer.compile(this.scene, this.camera);
    }
    this._publishDiag();
  }

  _buildFloors() {
    this.pickables = [];
    this.deptMeshes.clear();

    for (const fl of [1, 2]) {
      const group = this.floorGroups[fl];
      group.clear();
      const fdata = this.data.floors[String(fl)];
      const feats = fdata.features || {};
      const aoRects = []; // Collect ALL block rects to render Contact AO in ONE single InstancedMesh!
      const capEntries = []; // Architectural top-cap inset plates (1 InstancedMesh per floor!)

      // 1. Deep soft contact drop shadow beneath plinth
      const [bl, bt, br, bb] = fdata.bounds;
      const slabW = (br - bl) * SCALE;
      const slabD = (bb - bt) * SCALE;
      const slabCX = toWorldX((bl + br) / 2);
      const slabCZ = toWorldZ((bt + bb) / 2);

      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(slabW + 15, slabD + 15),
        new THREE.MeshBasicMaterial({ map: this._shadowTex, transparent: true, depthWrite: false, opacity: 0.96 })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.set(slabCX + 1.1, -SLAB_DEPTH - 0.24, slabCZ + 1.3);
      shadowPlane.renderOrder = -1;
      group.add(shadowPlane);

      // 2. Substantial beveled architectural plinth (uses visualCutouts=[] for clean solid plinth!)
      const slabGeom = buildSlabGeometry(fdata.bounds, fdata.visualCutouts ?? []);
      const slabMatTop = new THREE.MeshStandardMaterial({
        color: PALETTE.slabTop,
        roughness: 0.84,
        metalness: 0.02,
      });
      const slabMatSide = new THREE.MeshStandardMaterial({
        color: PALETTE.slabSide,
        roughness: 0.58,
        metalness: 0.08,
      });
      const slabMesh = new THREE.Mesh(slabGeom, [slabMatTop, slabMatSide]);
      slabMesh.receiveShadow = true;
      slabMesh.castShadow = true;
      slabMesh.matrixAutoUpdate = false;
      slabMesh.updateMatrix();
      group.add(slabMesh);

      // 2b. Crisp architectural perimeter plinth parapet (1 draw call per floor)
      const parapetMesh = new THREE.Mesh(buildPerimeterParapetGeometry(fdata.bounds), this._parapetMat);
      parapetMesh.castShadow = true;
      parapetMesh.receiveShadow = true;
      parapetMesh.matrixAutoUpdate = false;
      parapetMesh.updateMatrix();
      group.add(parapetMesh);

      // 3. Distinct cool-slate walkways (1 draw call per floor)
      const walkGeom = buildWalkwayGeometry(fdata.walkways, 0.035);
      if (walkGeom) {
        const walkMesh = new THREE.Mesh(
          walkGeom,
          new THREE.MeshStandardMaterial({ color: PALETTE.walkway, roughness: 0.9, metalness: 0.0 })
        );
        walkMesh.receiveShadow = true;
        walkMesh.matrixAutoUpdate = false;
        walkMesh.updateMatrix();
        group.add(walkMesh);
      }

      // 4. Non-department architectural blocks (Подиум, Отдел ПРО, Распил)
      for (const blk of feats.blocks || []) {
        const [l, t, r, b] = blk.rect;
        const w = Math.max(0.8, (r - l) * SCALE);
        const d = Math.max(0.8, (b - t) * SCALE);
        const cx = toWorldX((l + r) / 2);
        const cz = toWorldZ((t + b) / 2);
        const h = DEPT_HEIGHT * 0.90;
        if (blk.id === "woodcut") {
          const plinth = new THREE.Mesh(
            new RoundedBoxGeometry(w + 0.9, SLAB_DEPTH, d + 0.6, 2, 0.25),
            new THREE.MeshStandardMaterial({ color: PALETTE.slabTop, roughness: 0.72, metalness: 0.02 })
          );
          plinth.position.set(cx + 0.25, -SLAB_DEPTH / 2, cz);
          plinth.receiveShadow = true;
          plinth.matrixAutoUpdate = false;
          plinth.updateMatrix();
          group.add(plinth);
        }
        const blkMat = blk.id === "podium" ? this._podiumMat : blk.id === "pro_zone" ? this._proZoneMat : blk.id === "woodcut" ? this._woodcutMat : this._featureMat;
        const mesh = new THREE.Mesh(
          new RoundedBoxGeometry(w, h, d, 3, Math.min(DEPT_RADIUS, h * 0.2)),
          blkMat
        );
        mesh.position.set(cx, h / 2 + 0.03, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        group.add(mesh);
        aoRects.push([cx, cz, w, d]);
        if (blk.id) this.featureMeshes.set(`${blk.id}:${fl}`, mesh);
      }

      // 5. Sculptural rounded white Department Blocks (3 bevel segments!)
      for (const dept of fdata.departments) for (const zone of dept.zones) {
        const key = zone.id;
        const deptGroup = new THREE.Group();
        const meshes = [];
        const halos = [];
        const haloMat = new THREE.MeshBasicMaterial({
          map: this._haloTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          toneMapped: false,
        });

        {
          const [l, t, r, b] = zone.rect;
          const w = Math.max(0.9, (r - l) * SCALE);
          const d = Math.max(0.9, (b - t) * SCALE);
          const cx = toWorldX((l + r) / 2);
          const cz = toWorldZ((t + b) / 2);
          const rad = Math.min(DEPT_RADIUS, w * 0.16, d * 0.16);

          const mesh = new THREE.Mesh(
            new RoundedBoxGeometry(w, DEPT_HEIGHT, d, 3, rad),
            this._deptColorMats.get(DEPARTMENT_COLORS.get(dept.dept)) || this._deptMatBase
          );
          mesh.position.set(cx, DEPT_HEIGHT / 2 + 0.03, cz);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.layers.enable(1);
          mesh.userData = { deptKey: key, zone: key, dept: dept.dept, floor: fl };
          deptGroup.add(mesh);
          meshes.push(mesh);
          this.pickables.push(mesh);
          aoRects.push([cx, cz, w, d]);

          const halo = new THREE.Mesh(new THREE.PlaneGeometry(w + 2.8, d + 2.8), haloMat);
          halo.rotation.x = -Math.PI / 2;
          halo.position.set(cx, 0.08, cz);
          halo.visible = false;
          deptGroup.add(halo);
          halos.push(halo);
        }

        const capIdx = capEntries.length;
        const [cl, ct, cr, cb] = zone.rect;
        const cw = Math.max(0.4, (cr - cl) * SCALE - 0.56);
        const cd = Math.max(0.4, (cb - ct) * SCALE - 0.56);
        const ccx = toWorldX((cl + cr) / 2);
        const ccz = toWorldZ((ct + cb) / 2);
        capEntries.push({ cx: ccx, cz: ccz, w: cw, d: cd });

        group.add(deptGroup);
        this.deptMeshes.set(key, {
          key,
          floor: fl,
          dept: dept.dept,
          info: dept,
          group: deptGroup,
          meshes,
          halos,
          haloMat,
          capIdx,
          capCx: ccx,
          capCz: ccz,
          capW: cw,
          capD: cd,
          currentLift: 0,
          targetLift: 0,
        });
      }

      // Single InstancedMesh architectural top-cap plate across department bays (1 draw call per floor)
      if (capEntries.length) {
        const capGeo = new THREE.BoxGeometry(1, 0.06, 1);
        const capInst = new THREE.InstancedMesh(capGeo, this._capMat, capEntries.length);
        capEntries.forEach((c, idx) => {
          this._capDummy.position.set(c.cx, DEPT_HEIGHT + 0.045, c.cz);
          this._capDummy.rotation.set(0, 0, 0);
          this._capDummy.scale.set(c.w, 1, c.d);
          this._capDummy.updateMatrix();
          capInst.setMatrixAt(idx, this._capDummy.matrix);
        });
        capInst.instanceMatrix.needsUpdate = true;
        capInst.computeBoundingSphere();
        group.add(capInst);
        this._capInstByFloor[fl] = capInst;
      }

      // Single InstancedMesh Contact AO skirt under ALL blocks on this floor (1 draw call!)
      if (aoRects.length) {
        const aoPlaneGeo = new THREE.PlaneGeometry(1, 1);
        aoPlaneGeo.rotateX(-Math.PI / 2);
        const aoInst = new THREE.InstancedMesh(aoPlaneGeo, this._aoMat, aoRects.length);
        const dummy = new THREE.Object3D();
        aoRects.forEach(([cx, cz, w, d], idx) => {
          dummy.position.set(cx + 0.12, 0.06, cz + 0.14);
          dummy.scale.set(w + 1.05, 1, d + 1.05);
          dummy.updateMatrix();
          aoInst.setMatrixAt(idx, dummy.matrix);
        });
        aoInst.instanceMatrix.needsUpdate = true;
        aoInst.computeBoundingSphere();
        aoInst.renderOrder = 0;
        group.add(aoInst);
      }

      // 6. Instanced 3D Checkout Counters (white pedestal + vivid teal canopy, angled on F1!)
      const coRects = feats.checkouts_bank?.rects || [];
      if (coRects.length) {
        const baseGeo = new RoundedBoxGeometry(1, 0.85, 1, 1, 0.08);
        const counter = new RoundedBoxGeometry(0.92, 0.28, 0.96, 1, 0.06);
        const register = new RoundedBoxGeometry(0.48, 0.28, 0.34, 1, 0.04);
        register.translate(0, 0.24, -0.25);
        const topGeo = BufferGeometryUtils.mergeGeometries([counter, register]);
        counter.dispose();
        register.dispose();
        const baseInst = new THREE.InstancedMesh(
          baseGeo,
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.04 }),
          coRects.length
        );
        const topInst = new THREE.InstancedMesh(
          topGeo,
          new THREE.MeshStandardMaterial({ color: PALETTE.teal, roughness: 0.28, metalness: 0.14 }),
          coRects.length
        );
        baseInst.castShadow = true;
        baseInst.receiveShadow = true;
        topInst.castShadow = true;

        const dummy = new THREE.Object3D();
        const angle = fl === 1 ? 0.30 : 0.0;
        coRects.forEach(([l, t, r, b], idx) => {
          const w = Math.max(0.62, (r - l) * SCALE);
          const d = Math.max(0.98, (b - t) * SCALE);
          const cx = toWorldX((l + r) / 2);
          const cz = toWorldZ((t + b) / 2);
          dummy.rotation.set(0, angle, 0);
          dummy.position.set(cx, 0.46, cz);
          dummy.scale.set(w, 1, d);
          dummy.updateMatrix();
          baseInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(cx, 0.98, cz);
          dummy.scale.set(w * 0.95, 1, d * 0.96);
          dummy.updateMatrix();
          topInst.setMatrixAt(idx, dummy.matrix);
        });
        baseInst.instanceMatrix.needsUpdate = true;
        topInst.instanceMatrix.needsUpdate = true;
        baseInst.computeBoundingSphere();
        topInst.computeBoundingSphere();
        group.add(baseInst, topInst);
        this.serviceMeshes.set(`checkouts_bank:${fl}`, [{ mesh: topInst, material: topInst.material }]);
      }

      // 7. Elevator 3D model
      if (feats.elevator) {
        const [l, t, r, b] = feats.elevator.rect;
        const w = Math.max(2.1, (r - l) * SCALE);
        const d = Math.max(2.1, (b - t) * SCALE);
        const elev = makeElevatorModel(w, d, fl === 1 ? 3.9 : 3.4);
        elev.position.set(toWorldX((l + r) / 2), 0.03, toWorldZ((t + b) / 2));
        group.add(elev);
        this._registerService("elevator", fl, elev);
      }

      // 8. Travelators double-lane 3D model
      if (feats.travelators) {
        const [l, t, r, b] = feats.travelators.rect;
        const w = Math.max(3.4, (r - l) * SCALE);
        const d = Math.max(2.2, (b - t) * SCALE);
        const trav = makeTravelatorAssembly(w, d, this._beltTex);
        trav.position.set(toWorldX((l + r) / 2), 0.03, toWorldZ((t + b) / 2));
        group.add(trav);
        this._registerService("travelators", fl, trav);
      }

      // 9. Info Desk 3D model
      if (feats.info_desk) {
        const [cx, cy] = feats.info_desk.center;
        const rad = (feats.info_desk.radius || 25) * SCALE;
        const desk = makeInfoDeskModel(rad);
        desk.scale.set(0.7, 0.6, 0.7);
        desk.position.set(toWorldX(cx), 0.03, toWorldZ(cy));
        group.add(desk);
        this._registerService("info_desk", fl, desk);
      }

      // 10. Customer Service Center pavilion
      if (feats.customer_service) {
        const [l, t, r, b] = feats.customer_service.rect;
        const w = Math.max(3.4, (r - l) * SCALE);
        const d = Math.max(2.0, (b - t) * SCALE);
        const cs = makeCustomerServicePavilion(w, d);
        cs.position.set(toWorldX((l + r) / 2), 0.03, toWorldZ((t + b) / 2));
        group.add(cs);
        this._registerService("customer_service", fl, cs);
      }
    }
  }

  _registerService(feature, floor, group) {
    const surfaces = [];
    group.traverse(mesh => {
      if (mesh.isMesh && (mesh.userData?.serviceHighlight || mesh.material?.color?.getHex() === PALETTE.teal)) {
        surfaces.push({ mesh, material: mesh.material });
      }
    });
    this.serviceMeshes.set(`${feature}:${floor}`, surfaces);
  }

  _buildConnectors() {
    // Concept B (Adaptive Split-Viewport) eliminates tall vertical shafts and 86° travelator stilts.
    this.connectorGroup.clear();
    this.markerMeshes.liftCabin = null;
  }

  _rebuildLabels() {
    this.labelsLayer.replaceChildren();
    this.labelItems = [];

    for (const fl of [1, 2]) {
      const fdata = this.data.floors[String(fl)];
      const [l, t] = fdata.bounds;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "map3d-label label-floor-badge";
      btn.textContent = fl + " этаж";
      btn.onclick = e => {
        e.stopPropagation();
        this.onSelectFloor?.(fl);
      };
      this.labelsLayer.appendChild(btn);
      this.labelItems.push({
        el: btn,
        floor: fl,
        kind: "floor-badge",
        wx: toWorldX(l + 40),
        wy: 0.5,
        wz: toWorldZ(t - 50),
        priority: 120,
      });
    }

    for (const fl of [1, 2]) {
      const fdata = this.data.floors[String(fl)];
      const feats = fdata.features || {};

      for (const dept of fdata.departments) {
        const zones = dept.zones || [{ rect: dept.rects[0], labelPoint: dept.labelPoint, primary: true }];
        for (const z of zones) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "map3d-label label-dept-v9";
          btn.textContent = z.label || dept.shortName;
          btn.dataset.deptKey = z.id;
          btn.dataset.floor = fl;
          btn.onclick = e => {
            e.stopPropagation();
            this.onSelectDepartment?.(dept.dept, fl, z.id);
          };
          this.labelsLayer.appendChild(btn);
          this.labelItems.push({
            el: btn,
            floor: fl,
            dept: dept.dept,
            zone: z.id,
            kind: "dept",
            primary: Boolean(z.primary),
            wx: toWorldX(z.labelPoint[0]),
            wy: DEPT_HEIGHT + 0.62,
            wz: toWorldZ(z.labelPoint[1]) + (fl === 2 && dept.dept === 2 ? 0.55 : 0),
            priority: fl === 2 && dept.dept === 2 ? 100 : (z.primary ? 98 : 78),
          });
        }
      }

      for (const blk of feats.blocks || []) {
        if (!blk.label || !blk.labelPoint) continue;
        const div = document.createElement("button");
        div.type = "button";
        div.className = "map3d-label label-feature-v9";
        div.textContent = blk.label;
        div.onclick = e => {
          e.stopPropagation();
          this.onSelectService?.(`${blk.id}:${fl}`);
        };
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "feature",
          feature: blk.id,
          wx: toWorldX(blk.labelPoint[0]),
          wy: DEPT_HEIGHT * 0.9 + 0.55,
          wz: toWorldZ(blk.labelPoint[1]) - (blk.id === "podium" ? 1.15 : 0),
          priority: blk.id === "podium" ? 86 : 64,
        });
      }

      if (feats.elevator) {
        const div = document.createElement("button");
        div.type = "button";
        div.onclick = () => this.onSelectService?.(`elevator:${fl}`);
        div.className = "map3d-label label-service-v9";
        div.append(createServiceIcon("lift"), document.createTextNode(feats.elevator.label));
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "service",
          service: `elevator:${fl}`,
          wx: toWorldX((feats.elevator.rect[0] + feats.elevator.rect[2]) / 2),
          wy: (fl === 1 ? 3.9 : 3.4) + 1.45,
          wz: toWorldZ((feats.elevator.rect[1] + feats.elevator.rect[3]) / 2 - 14),
          priority: 84,
        });
      }
      if (feats.travelators) {
        const div = document.createElement("button");
        div.type = "button";
        div.onclick = () => this.onSelectService?.(`travelators:${fl}`);
        div.className = "map3d-label label-service-v9";
        div.append(createServiceIcon("travelator"), document.createTextNode(feats.travelators.label));
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "service",
          service: `travelators:${fl}`,
          wx: toWorldX((feats.travelators.rect[0] + feats.travelators.rect[2]) / 2),
          wy: 2.85,
          wz: toWorldZ(feats.travelators.rect[1] - 18),
          priority: 80,
        });
      }
      if (feats.checkouts_bank?.labelPoint) {
        const div = document.createElement("button");
        div.type = "button";
        div.onclick = () => this.onSelectService?.(`checkouts_bank:${fl}`);
        div.className = "map3d-label label-service-v9";
        div.append(document.createTextNode(feats.checkouts_bank.label));
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "service",
          service: `checkouts_bank:${fl}`,
          wx: toWorldX(feats.checkouts_bank.labelPoint[0]),
          wy: 1.75,
          wz: toWorldZ(feats.checkouts_bank.labelPoint[1] + 22),
          priority: 58,
        });
      }
      if (feats.info_desk?.labelPoint) {
        const div = document.createElement("button");
        div.type = "button";
        div.onclick = () => this.onSelectService?.(`info_desk:${fl}`);
        div.className = "map3d-label label-service-v9";
        div.append(document.createTextNode(feats.info_desk.label));
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "service",
          service: `info_desk:${fl}`,
          wx: toWorldX(feats.info_desk.center[0] + 10),
          wy: 2.25,
          wz: toWorldZ(feats.info_desk.center[1] - 32),
          priority: 126,
          essential: true,
        });
      }
      if (feats.customer_service?.labelPoint) {
        const div = document.createElement("button");
        div.type = "button";
        div.onclick = () => this.onSelectService?.(`customer_service:${fl}`);
        div.className = "map3d-label label-service-v9";
        div.append(createServiceIcon("service"), document.createTextNode("ЦОК"));
        div.title = feats.customer_service.label;
        div.setAttribute("aria-label", feats.customer_service.label);
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "service",
          service: `customer_service:${fl}`,
          wx: toWorldX(feats.customer_service.labelPoint[0] + 14),
          wy: 3.1,
          wz: toWorldZ(feats.customer_service.labelPoint[1] + 20),
          priority: 72,
        });
      }

      const exitServiceByStart = {
        right_entrance_f1: "exit_right_f1:1",
        left_entrance_f1: "exit_left_f1:1",
        right_entrance_f2: "exit_right_f2:2",
      };
      for (const start of this.data.starts) {
        if (start.floor !== fl || start.id === "info_desk") continue;
        const exitSvcId = exitServiceByStart[start.id];
        const labelText = start.id.startsWith("left") ? "Левый вход" : "Правый вход";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "map3d-label label-entrance-v9";
        btn.textContent = labelText;
        btn.setAttribute("aria-label", `${labelText} и выход, ${fl} этаж`);
        if (exitSvcId) {
          btn.onclick = e => {
            e.stopPropagation();
            this.onSelectService?.(exitSvcId);
          };
        }
        this.labelsLayer.appendChild(btn);
        this.labelItems.push({
          el: btn,
          floor: fl,
          kind: "entrance",
          service: exitSvcId || null,
          wx: toWorldX(start.x),
          wy: 0.72,
          wz: toWorldZ(start.y + 42),
          priority: 56,
        });
      }
    }
  }

  _updateDeptVisuals() {
    this._invalidate();
    const hasSelection = Boolean(this.selectedDept);
    for (const [key, entry] of this.deptMeshes.entries()) {
      const isSelected = this.selectedDept?.zone
        ? this.selectedDept.zone === key
        : (this.selectedDept?.dept === entry.dept && this.selectedDept?.floor === entry.floor && key !== "1-11-2");
      const isHovered = this.hoveredKey === key;
      const project = this.projectDepartments.has(`${entry.floor}:${entry.dept}`);
      entry.targetLift = isSelected ? DEPT_ACTIVE_LIFT : isHovered ? 0.16 : 0;

      const mat = isSelected
        ? ((this.selectedDept.approximate || !this.selectedDept.zone) ? this._deptMatApprox : this._deptMatActive)
        : project
          ? this._deptMatProject
          : isHovered
            ? this._deptMatHover
            : (hasSelection || this.projectDepartments.size)
              ? this._deptMatDimmed
              : this._deptColorMats.get(DEPARTMENT_COLORS.get(entry.dept)) || this._deptMatBase;

      for (const mesh of entry.meshes) {
        mesh.material = mat;
      }
      entry.haloMat.opacity = isSelected ? 0.92 : 0;
      entry.halos.forEach(h => { h.visible = isSelected; });

      if (this.reducedMotion.matches) {
        entry.currentLift = entry.targetLift;
        entry.group.position.y = entry.currentLift;
        this._syncCapLift(entry);
      }
    }
    for (const [service, surfaces] of this.serviceMeshes) {
      for (const { mesh, material } of surfaces) {
        mesh.material = this.selectedDept?.service === service ? this._deptMatActive : material;
      }
    }
    for (const [fkey, mesh] of this.featureMeshes) {
      const [fid, fl] = fkey.split(":");
      const isSel = this.selectedDept?.feature === fid && String(this.selectedDept?.floor) === fl;
      const baseMat = fid === "podium" ? this._podiumMat : fid === "pro_zone" ? this._proZoneMat : this._featureMat;
      mesh.material = isSel ? this._deptMatActive : baseMat;
    }
    for (const item of this.labelItems) {
      const department = item.zone && this.deptMeshes.get(item.zone);
      const zoneSelected = this.selectedDept?.zone
        ? this.selectedDept.zone === item.zone
        : Boolean(department && this.selectedDept?.dept === department.dept && this.selectedDept?.floor === department.floor && item.zone !== "1-11-2");
      const isSelected = Boolean(
        (item.zone && zoneSelected) ||
        (item.service && this.selectedDept?.service === item.service) ||
        (item.feature && this.selectedDept?.feature === item.feature && this.selectedDept?.floor === item.floor)
      );
      item.el.classList.toggle("is-selected", isSelected);
      item.el.classList.toggle("is-project", Boolean(department &&
        this.projectDepartments.has(`${department.floor}:${department.dept}`)));
      const dim = hasSelection && !isSelected && (item.kind === "dept" || item.kind === "feature");
      item.el.classList.toggle("is-dimmed", dim);
    }
  }

  _syncCapLift(entry) {
    const capInst = this._capInstByFloor?.[entry.floor];
    if (!capInst || entry.capIdx == null) return;
    this._capDummy.position.set(entry.capCx, DEPT_HEIGHT + 0.045 + entry.currentLift, entry.capCz);
    this._capDummy.rotation.set(0, 0, 0);
    this._capDummy.scale.set(entry.capW, 1, entry.capD);
    this._capDummy.updateMatrix();
    capInst.setMatrixAt(entry.capIdx, this._capDummy.matrix);
    capInst.instanceMatrix.needsUpdate = true;
  }

  _clearRoute() {
    this.labelItems = this.labelItems.filter(item => {
      if (item.kind !== "route") return true;
      item.el.remove();
      return false;
    });
    for (const fl of [1, 2]) {
      disposeSubtree(this.routeGroups[fl]);
      this.routeGroups[fl].clear();
    }
    this.markerMeshes.approachPin = null;
    this.markerMeshes.approachRing = null;
    if (this.markerMeshes.liftCabin) this.markerMeshes.liftCabin.mesh.visible = false;
  }

  _routeLabel(floor, [x, z], text, variant = "start") {
    const el = document.createElement("div");
    el.className = `map3d-label label-route-${variant}`;
    el.textContent = text;
    this.labelsLayer.appendChild(el);
    this.labelItems.push({
      el, floor, kind: "route", essential: true, priority: variant === "dest" ? 132 : 128,
      wx: toWorldX(x), wy: 3.5, wz: toWorldZ(z),
    });
  }

  _buildRoute() {
    this._clearRoute();
    this._updateSplitBridgeUI();
    const route = this.routeData;
    if (!route || route.status !== "ROUTE_AVAILABLE") return;
    const start = this.data.starts.find(item => item.id === route.start);
    if (start && !route.alreadyNear) {
      this._routeLabel(start.floor, [start.x, start.y],
        start.id === "info_desk" ? "Старт от инфостойки" : "Старт маршрута", "start");
      if (this.floorMode === "both" || this.floorMode === start.floor) {
        const startDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 1.05, 0.28, 24),
          new THREE.MeshBasicMaterial({ color: 0x0b2239, toneMapped: false })
        );
        startDisc.position.set(toWorldX(start.x), 0.34, toWorldZ(start.y));
        const startRing = new THREE.Mesh(
          new THREE.RingGeometry(1.05, 1.48, 28),
          new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false })
        );
        startRing.rotation.x = -Math.PI / 2;
        startRing.position.set(toWorldX(start.x), 0.36, toWorldZ(start.y));
        this.routeGroups[start.floor].add(startDisc, startRing);
      }
    }
    const transition = route.segments.find(segment => segment.toFloor);
    if (transition) {
      const toPt = alignedTransferTo(transition);
      this._routeLabel(transition.toFloor, toPt,
        transition.toFloor > transition.floor ? "Вы подниметесь здесь" : "Вы спуститесь здесь", "transfer");
      const trColor = transition.kind === "elevator" ? 0x144dc2 : 0x0b7285;
      for (const [trFl, trPt] of [[transition.floor, transition.from], [transition.toFloor, toPt]]) {
        if (!trPt || (this.floorMode !== "both" && this.floorMode !== trFl)) continue;
        const disc = new THREE.Mesh(
          new THREE.RingGeometry(0.65, 1.25, 24),
          new THREE.MeshBasicMaterial({ color: trColor, side: THREE.DoubleSide, toneMapped: false })
        );
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(toWorldX(trPt[0]), 0.34, toWorldZ(trPt[1]));
        this.routeGroups[trFl].add(disc);
      }
    }

    const walkSegments = !route.alreadyNear
      ? route.segments.filter(seg => seg.kind === "walk" && (this.floorMode === "both" || this.floorMode === seg.floor))
      : [];
    if (walkSegments.length) {
      const shadowMat = new THREE.MeshBasicMaterial({
        color: 0x0c203e,
        transparent: true,
        opacity: 0.20,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: PALETTE.routeHalo,
        transparent: true,
        opacity: 0.96,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const ribbonMat = new THREE.MeshBasicMaterial({
        map: this._routeTex,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const hiddenRibbon = new THREE.MeshBasicMaterial({
        alphaMap: this._routeOcclusionMask,
        color: 0x3768a5,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        depthFunc: THREE.GreaterDepth,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        toneMapped: false,
      });

      for (const seg of walkSegments) {
        const fl = seg.floor;
        const smooth = roundPolyline(alignedWalkPoints(seg, route).map(([x, y]) => [toWorldX(x), toWorldZ(y)]), 1.1, 4);
        // Slimmed ribbon prevents visual clipping against white blocks in 6.0-unit corridors (A-13)
        const shGeo = buildContinuousRibbon(smooth, 1.56, 0.12, 4.0);
        if (shGeo) {
          const sm = new THREE.Mesh(shGeo, shadowMat);
          sm.userData.floor = fl;
          this.routeGroups[fl].add(sm);
        }
        const haloGeo = buildContinuousRibbon(smooth, 1.36, 0.18, 4.0);
        if (haloGeo) {
          const hm = new THREE.Mesh(haloGeo, haloMat);
          hm.userData.floor = fl;
          this.routeGroups[fl].add(hm);
        }
        const ribGeo = buildContinuousRibbon(smooth, 0.96, 0.25, 4.2);
        if (ribGeo) {
          const rm = new THREE.Mesh(ribGeo, ribbonMat);
          rm.userData.floor = fl;
          this.routeGroups[fl].add(rm);
          const occluded = new THREE.Mesh(ribGeo, hiddenRibbon);
          occluded.renderOrder = 6;
          this.routeGroups[fl].add(occluded);
        }
      }
    }

    const dest = route.destination;
    const pt = dest?.approach || dest?.entrance;
    if (pt && (this.floorMode === "both" || this.floorMode === dest.floor)) {
      const px = toWorldX(pt[0]);
      const pz = toWorldZ(pt[1]);
      const fl = dest.floor;
      const destLabel = dest.service === "pickup:1"
        ? "→ Выдача заказов (на улице)"
        : route.alreadyNear
          ? "Рядом с ориентиром"
          : route.precision === "department"
            ? "Подход к отделу"
            : route.precision === "aisle" && dest.aisle != null
              ? `Аллея №${dest.aisle}`
              : "Конец маршрута";
      this._routeLabel(fl, pt, destLabel, "dest");

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.0, 1.85, 36),
        new THREE.MeshBasicMaterial({
          color: PALETTE.pinGlow,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78,
          toneMapped: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(px, 0.31, pz);
      ring.userData.floor = fl;
      this.routeGroups[fl].add(ring);
      this.markerMeshes.approachRing = ring;

      const pin = makeTeardropPin(PALETTE.pinBlue);
      pin.position.set(px, 0.78, pz);
      pin.userData.floor = fl;
      this.routeGroups[fl].add(pin);
      this.markerMeshes.approachPin = pin;
    }
  }

  _computeSplitPanes() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w < 10 || h < 10) return null;
    const availW = w;
    const availH = h;
    const portrait = availH >= availW;

    if (portrait) {
      const ph = availH / 2;
      // Top: Floor 2, Bottom: Floor 1
      return {
        orientation: "stacked",
        2: { left: 0, top: 0, width: availW, height: ph },
        1: { left: 0, top: ph, width: availW, height: ph },
        divider: { left: 16, top: ph, width: availW - 32, height: 1 },
        bridge: { left: availW / 2, top: ph },
      };
    }
    const pw = availW / 2;
    // Left: Floor 1, Right: Floor 2
    return {
      orientation: "side-by-side",
      1: { left: 0, top: 0, width: pw, height: availH },
      2: { left: pw, top: 0, width: pw, height: availH },
      divider: { left: pw, top: 14, width: 1, height: availH - 28 },
      bridge: { left: pw, top: availH * 0.14 },
    };
  }

  _updateSplitBridgeUI() {
    if (!this.splitDividerEl || !this.splitBridgeEl) return;
    if (!this.active || this.floorMode !== "both" || !this._splitPanes) {
      this.splitDividerEl.hidden = true;
      this.splitBridgeEl.hidden = true;
      return;
    }
    const p = this._splitPanes;
    this.splitDividerEl.hidden = false;
    this.splitDividerEl.className = "v9-split-divider " + (p.orientation === "side-by-side" ? "is-vertical" : "is-horizontal");
    this.splitDividerEl.style.left = `${Math.round(p.divider.left)}px`;
    this.splitDividerEl.style.top = `${Math.round(p.divider.top)}px`;
    this.splitDividerEl.style.width = `${Math.round(p.divider.width)}px`;
    this.splitDividerEl.style.height = `${Math.round(p.divider.height)}px`;

    const transition = this.routeData?.status === "ROUTE_AVAILABLE"
      ? this.routeData.segments.find(s => s.toFloor)
      : null;
    if (transition) {
      const isLift = transition.kind === "elevator";
      this.splitBridgeEl.hidden = false;
      this.splitBridgeEl.className = "v9-split-bridge" + (isLift ? " is-lift" : "");
      this.splitBridgeEl.style.left = `${Math.round(p.bridge.left)}px`;
      this.splitBridgeEl.style.top = `${Math.round(p.bridge.top)}px`;
      const label = isLift ? "Лифт · 1 ↔ 2 эт." : "Траволатор · 1 ↔ 2 эт.";
      if (this.splitBridgeEl.textContent !== label) {
        this.splitBridgeEl.setAttribute("aria-label", label);
        this.splitBridgeEl.replaceChildren(
          createServiceIcon(isLift ? "lift" : "travelator"), document.createTextNode(label)
        );
      }
    } else {
      this.splitBridgeEl.hidden = true;
    }
  }

  _goalCameraForMode(mode) {
    const w = Math.max(100, this.host.clientWidth);
    const h = Math.max(100, this.host.clientHeight);
    const compact = w <= 820;

    // Exact 8-corner perspective framing. In Split-Viewport ("both"), use the union
    // bounds of Floor 1 and Floor 2 so both floors render at strictly identical scale
    // with zero clipping of Floor 1's deeper checkout/entrance front.
    const f1b = this.data?.floors?.["1"]?.bounds || [1120, 540, 2310, 1565];
    const f2b = this.data?.floors?.["2"]?.bounds || f1b;
    const [bl, bt, br, bb] = mode === "both"
      ? [
          Math.min(f1b[0], f2b[0]),
          Math.min(f1b[1], f2b[1]),
          Math.max(f1b[2], f2b[2]),
          Math.max(f1b[3], f2b[3]),
        ]
      : (mode === 2 ? f2b : f1b);

    const xMin = toWorldX(bl);
    const xMax = toWorldX(br);
    const zMin = toWorldZ(bt);
    const zMax = toWorldZ(bb);
    const yMin = -0.6;
    const yMax = 4.8;
    const cx = (xMin + xMax) / 2;
    const cz = (zMin + zMax) / 2;

    const pane = mode === "both" && this._splitPanes ? this._splitPanes[1] : null;
    const viewAspect = pane
      ? pane.width / Math.max(1, pane.height)
      : w / h;

    const dir = ACTIVE_PRESET_NAME === "b"
      ? new THREE.Vector3(-0.16, 0.82, 0.55).normalize()
      : new THREE.Vector3(-0.24, 0.72, 0.65).normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(worldUp, dir).normalize();
    const camUp = new THREE.Vector3().crossVectors(dir, right).normalize();

    const fovRad = THREE.MathUtils.degToRad(36);
    const tanHalfV = Math.tan(fovRad / 2);
    const tanHalfH = tanHalfV * viewAspect;

    const isStacked = mode === "both" && this._splitPanes?.orientation === "stacked";
    let padX;
    let padY;
    if (mode === "both") {
      padX = isStacked ? 1.06 : 1.06;
      padY = isStacked ? 1.12 : 1.10;
    } else if (compact) {
      padX = 1.03;
      padY = 1.06;
    } else {
      padX = 1.04;
      padY = 1.08;
    }

    const target = new THREE.Vector3(cx, 0.4, cz);

    let dist = 10;
    const rel = new THREE.Vector3();
    for (const x of [xMin, xMax]) {
      for (const y of [yMin, yMax]) {
        for (const z of [zMin, zMax]) {
          rel.set(x - target.x, y - target.y, z - target.z);
          const rx = rel.dot(right);
          const ry = rel.dot(camUp);
          const rz = rel.dot(dir);
          dist = Math.max(
            dist,
            rz + (Math.abs(rx) * padX) / tanHalfH,
            rz + (Math.abs(ry) * padY) / tanHalfV
          );
        }
      }
    }

    return { target, pos: target.clone().addScaledVector(dir, dist) };
  }

  _applyCameraGoal(goal, animate) {
    if (!goal) return;
    if (!animate || this.reducedMotion.matches) {
      this.camera.position.copy(goal.pos);
      this.controls.target.copy(goal.target);
      this._camGoalPos = null;
      this._camGoalTarget = null;
      this.controls.update();
    } else {
      this._camGoalPos = goal.pos.clone();
      this._camGoalTarget = goal.target.clone();
    }
    this._invalidate();
  }

  setFloorMode(mode, animate = true) {
    const next = mode === "both" ? "both" : Number(mode) === 2 ? 2 : 1;
    const fade = animate && next !== this.floorMode && !this.reducedMotion.matches;
    const nextCamera = next === "both" ? this.cameraSplit : this.cameraPerspective;
    if (this.camera !== nextCamera) {
      this.camera = nextCamera;
      this.controls.object = nextCamera;
      this.controls.minPolarAngle = 0.25;
      this.camera.zoom = 1;
      animate = false;
    }
    this.floorMode = next;
    if (next !== "both") this.activeFloor = next;

    this._splitPanes = next === "both" ? this._computeSplitPanes() : null;
    this.floorTargetsY[1] = 0;
    this.floorTargetsY[2] = 0;
    this.floorGroups[1].position.y = 0;
    this.floorGroups[2].position.y = 0;
    this.floorGroups[1].visible = next === 1 || next === "both";
    this.floorGroups[2].visible = next === 2 || next === "both";
    this.connectorGroup.visible = false;

    this._resize(false);
    this._buildRoute();
    this._manualTouchView = false;
    this._applyCameraGoal(this._goalCameraForMode(next), animate);
    this.renderer.shadowMap.needsUpdate = true;
    this._floorFade?.cancel();
    if (fade) {
      this._floorFade = this.host.animate(
        [{ opacity: 0.72, transform: "translateY(12px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
    }
    this._publishDiag();
  }

  setFloor(floor, animate = true) {
    this.setFloorMode(floor, animate);
  }

  setSelectedDepartment(target, animate = true) {
    this.selectedDept = target
      ? { ...target, floor: Number(target.floor) }
      : null;
    this._updateDeptVisuals();
    this.renderer.shadowMap.needsUpdate = true;
    if (animate && this.selectedDept && this.floorMode !== "both" && this.floorMode === this.selectedDept.floor) {
      this._applyCameraGoal(this._goalCameraForMode(this.selectedDept.floor), true);
    }
    this._publishDiag();
  }

  setProjectDepartments(targets) {
    this.projectDepartments = new Set(targets.map(({ dept, floor }) => `${floor}:${dept}`));
    this._updateDeptVisuals();
  }

  setRoute(route) {
    if (this.routeData !== route) this._routeMotionUntil = route ? performance.now() + 900 : 0;
    this.routeData = route || null;
    this._buildRoute();
    this._invalidate();
  }

  focusDepartment(dept, floor, animate = true) {
    const fl = Number(floor);
    this.setFloorMode(fl, false);
    this.selectedDept = { dept: Number(dept), floor: fl, approximate: false };
    this._updateDeptVisuals();
    this._buildRoute();
    this.renderer.shadowMap.needsUpdate = true;
    this._applyCameraGoal(this._goalCameraForMode(fl), animate);
    this._publishDiag();
  }

  fitRoute(animate = true) {
    this._applyCameraGoal(this._goalCameraForMode(this.floorMode), animate);
  }

  onLayoutChanged() {
    this._resize();
  }

  reset(animate = true) {
    this._manualTouchView = false;
    this.camera.zoom = 1;
    this.camera.updateProjectionMatrix();
    this._applyCameraGoal(this._goalCameraForMode(this.floorMode), animate);
  }

  zoomBy(factor) {
    this._camGoalPos = null;
    this._camGoalTarget = null;
    if (this.camera.isOrthographicCamera) {
      this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * factor, this.controls.minZoom, this.controls.maxZoom);
      this.camera.updateProjectionMatrix();
      this._invalidate();
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target);
    const len = THREE.MathUtils.clamp(offset.length() / factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(len);
    this.camera.position.copy(this.controls.target).add(offset);
    this._invalidate();
  }

  rotateBy(radians) {
    this._camGoalPos = null;
    this._camGoalTarget = null;
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), radians);
    this.camera.position.copy(this.controls.target).add(offset);
    this._invalidate();
  }

  setActive(active) {
    this.active = Boolean(active);
    if (this.active) {
      this._resize();
      this._invalidate();
    } else {
      cancelAnimationFrame(this._frameId);
      this._frameId = 0;
    }
    this._updateSplitBridgeUI();
    this._publishDiag();
  }

  _invalidate() {
    this._labelsDirty = true;
    this._scheduleFrame();
  }

  _scheduleFrame() {
    if (this.active && !document.hidden && !this._frameId) {
      this._frameId = requestAnimationFrame(timestamp => this._frame(timestamp));
    }
  }

  _updateLabels() {
    if (!this.mounted) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w < 10 || h < 10) return;

    const camDist = this.camera.position.distanceTo(this.controls.target);
    const baseScale = this.floorMode === "both"
      ? (w <= 820 ? 0.72 : (w <= 1400 ? 0.80 : 0.88))
      : (w <= 480 ? 0.80 : (w <= 820 ? 0.88 : THREE.MathUtils.clamp(88 / Math.max(40, camDist), 0.88, 1.04)));

    const split = this.floorMode === "both" && this._splitPanes;

    const placedByPane = { 1: [], 2: [] };
    // Reserve screen area around the active blue destination marker so labels never overlap it (Item #25).
    if (this.markerMeshes.approachPin && this.routeData?.destination?.approach) {
      const df = this.routeData.destination.floor;
      const fg = this.floorGroups[df];
      if (fg?.visible) {
        const pane = split ? this._splitPanes[df] : { left: 0, top: 0, width: w, height: h };
        if (split) {
          this.camera.aspect = pane.width / Math.max(1, pane.height);
          this.camera.updateProjectionMatrix();
        }
        const [ax, az] = this.routeData.destination.approach;
        this._projVec.set(toWorldX(ax), fg.position.y + 1.2, toWorldZ(az)).project(this.camera);
        if (this._projVec.z >= -1 && this._projVec.z <= 1) {
          const px = pane.left + (this._projVec.x * 0.5 + 0.5) * pane.width;
          const py = pane.top + (-this._projVec.y * 0.5 + 0.5) * pane.height;
          placedByPane[df].push([px - 28, py - 34, px + 28, py + 24]);
        }
      }
    }
    const sorted = [...this.labelItems].sort((a, b) => {
      const aSel = a.el.classList.contains("is-selected") ? 100 : 0;
      const bSel = b.el.classList.contains("is-selected") ? 100 : 0;
      return (b.priority + bSel) - (a.priority + aSel);
    });

    const prevAspect = this.camera.aspect;
    let visibleCount = 0;
    const sizes = sorted.map(({ el }) => [el.offsetWidth, el.offsetHeight]);
    const offsets = [
      [0, 0], [0, -14], [0, 14], [-18, 0], [18, 0],
      [0, -24], [0, 24], [-24, -14], [24, -14], [-24, 14], [24, 14],
      [-32, 0], [32, 0], [0, -34], [0, 34], [-38, -18], [38, -18], [-38, 18], [38, 18],
    ];

    for (const [index, item] of sorted.entries()) {
      const fl = item.floor;
      const fg = this.floorGroups[fl];
      const showByMode = item.kind === "floor-badge" ? this.floorMode === "both" : fg?.visible;
      if (!showByMode) {
        item.el.style.opacity = "0";
        item.el.style.visibility = "hidden";
        item.el.style.pointerEvents = "none";
        continue;
      }

      const pane = split ? this._splitPanes[fl] : { left: 0, top: 0, width: w, height: h };
      if (split) {
        this.camera.aspect = pane.width / Math.max(1, pane.height);
        this.camera.updateProjectionMatrix();
      }

      let lift = 0;
      if (item.kind === "dept") {
        const entry = this.deptMeshes.get(item.zone);
        if (entry) lift = entry.currentLift;
      }

      let sx;
      let sy;
      if (item.kind === "floor-badge" && split) {
        sx = pane.left + 52;
        sy = pane.top + (w <= 820 ? 18 : 20);
      } else {
        this._projVec.set(item.wx, fg.position.y + item.wy + lift, item.wz).project(this.camera);
        if (this._projVec.z < -1 || this._projVec.z > 1) {
          item.el.style.opacity = "0";
          item.el.style.visibility = "hidden";
          item.el.style.pointerEvents = "none";
          continue;
        }
        sx = pane.left + (this._projVec.x * 0.5 + 0.5) * pane.width;
        sy = pane.top + (-this._projVec.y * 0.5 + 0.5) * pane.height;
      }

      const [width, height] = sizes[index];
      const bw = (width || 80) * baseScale;
      const bh = (height || 26) * baseScale;
      const placed = placedByPane[fl];
      const tryOffsets = item.kind === "floor-badge"
        ? [[0, 0]]
        : (item.primary || item.kind === "service" || item.kind === "feature" || item.essential ? offsets : [[0, 0], [0, -14], [0, 14], [-18, 0], [18, 0]]);
      let rect;
      let fx = sx;
      let fy = sy;
      for (const [dx, dy] of tryOffsets) {
        fx = sx + dx;
        fy = sy + dy;
        const candidate = [fx - bw / 2 - 2, fy - bh / 2 - 2, fx + bw / 2 + 2, fy + bh / 2 + 2];
        const outside = candidate[0] < pane.left + 2 || candidate[2] > pane.left + pane.width - 2 ||
          candidate[1] < pane.top + 2 || candidate[3] > pane.top + pane.height - 2;
        if (!outside && !placed.some(r => candidate[0] < r[2] && candidate[2] > r[0] &&
          candidate[1] < r[3] && candidate[3] > r[1])) {
          rect = candidate;
          break;
        }
      }
      if (!rect && (item.essential || item.service?.startsWith("info_desk:"))) {
        fx = THREE.MathUtils.clamp(sx, pane.left + bw / 2 + 4, pane.left + pane.width - bw / 2 - 4);
        fy = THREE.MathUtils.clamp(sy, pane.top + bh / 2 + 4, pane.top + pane.height - bh / 2 - 4);
        rect = [fx - bw / 2 - 2, fy - bh / 2 - 2, fx + bw / 2 + 2, fy + bh / 2 + 2];
      }
      if (!rect) {
        item.el.style.opacity = "0";
        item.el.style.visibility = "hidden";
        item.el.style.pointerEvents = "none";
        continue;
      }
      placed.push(rect);
      visibleCount += 1;
      item.el.style.opacity = "1";
      item.el.style.visibility = "visible";
      item.el.style.pointerEvents = item.kind === "dept" || item.kind === "floor-badge" || item.kind === "service" || item.kind === "feature" || item.kind === "entrance" ? "auto" : "none";
      item.el.style.transform = `translate3d(${fx.toFixed(1)}px, ${fy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${baseScale.toFixed(3)})`;
    }

    if (split) {
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
    }

    this._visibleLabels = visibleCount;
    let ov = 0;
    for (const fl of [1, 2]) {
      const placed = placedByPane[fl];
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i], b = placed[j];
          if (a[0] + 4 < b[2] - 4 && a[2] - 4 > b[0] + 4 && a[1] + 4 < b[3] - 4 && a[3] - 4 > b[1] + 4) ov += 1;
        }
      }
    }
    this._overlappingLabels = ov;
  }

  _frame(timestamp) {
    if (!this.active || document.hidden) {
      this._frameId = 0;
      return;
    }
    this._timer.update(timestamp);
    const interval = this._timer.getDelta();
    const dt = Math.min(interval, 0.1);
    const elapsed = this._timer.getElapsed();

    const alpha = this.reducedMotion.matches ? 1 : 1 - Math.exp(-8.5 * dt);
    let animatingLift = false;
    for (const entry of this.deptMeshes.values()) {
      const diff = entry.targetLift - entry.currentLift;
      if (Math.abs(diff) > 0.004) {
        animatingLift = true;
        entry.currentLift += diff * alpha;
        entry.group.position.y = entry.currentLift;
        this._syncCapLift(entry);
      }
    }

    if (this._camGoalPos && this._camGoalTarget) {
      const k = this.reducedMotion.matches ? 1 : 1 - Math.exp(-7 * dt);
      this.camera.position.lerp(this._camGoalPos, k);
      this.controls.target.lerp(this._camGoalTarget, k);
      if (
        this.camera.position.distanceTo(this._camGoalPos) < 0.08 &&
        this.controls.target.distanceTo(this._camGoalTarget) < 0.08
      ) {
        this._camGoalPos = null;
        this._camGoalTarget = null;
      }
    }

    const animateRoute = !this.reducedMotion.matches && timestamp < this._routeMotionUntil;
    if (animateRoute) {
      this._routeTex.offset.x -= dt * 0.72;
      if (this.markerMeshes.approachPin) {
        this.markerMeshes.approachPin.position.y = 0.72 + Math.sin(elapsed * 3.2) * 0.24;
      }
      if (this.markerMeshes.approachRing) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.8);
        const s = 0.95 + 0.35 * pulse;
        this.markerMeshes.approachRing.scale.set(s, s, 1);
        this.markerMeshes.approachRing.material.opacity = 0.80 - 0.38 * pulse;
      }
    } else if (this._routeMotionUntil) {
      this._routeMotionUntil = 0;
      if (this.markerMeshes.approachPin) this.markerMeshes.approachPin.position.y = 0.78;
      if (this.markerMeshes.approachRing) {
        this.markerMeshes.approachRing.scale.set(1, 1, 1);
        this.markerMeshes.approachRing.material.opacity = 0.78;
      }
    }

    const cameraMoved = this.controls.update(dt);
    const panCorrected = this._boundPan();
    if (panCorrected) this.controls.update();
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (this.floorMode === "both" && this._splitPanes) {
      this.renderer.setScissorTest(true);
      this.renderer.setClearColor(PALETTE.bg, 1);
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.setScissor(0, 0, w, h);
      this.renderer.clear();
      const prevAspect = this.camera.aspect;
      for (const fl of [1, 2]) {
        const p = this._splitPanes[fl];
        const glY = h - (p.top + p.height);
        this.floorGroups[1].visible = fl === 1;
        this.floorGroups[2].visible = fl === 2;
        this.routeGroups[1].visible = fl === 1;
        this.routeGroups[2].visible = fl === 2;
        this.camera.aspect = p.width / Math.max(1, p.height);
        this.camera.updateProjectionMatrix();
        this.renderer.setViewport(p.left, glY, p.width, p.height);
        this.renderer.setScissor(p.left, glY, p.width, p.height);
        this.renderer.render(this.scene, this.camera);
      }
      this.floorGroups[1].visible = true;
      this.floorGroups[2].visible = true;
      this.routeGroups[1].visible = true;
      this.routeGroups[2].visible = true;
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setScissorTest(false);
    } else {
      this.routeGroups[1].visible = this.floorMode === 1;
      this.routeGroups[2].visible = this.floorMode === 2;
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.render(this.scene, this.camera);
    }
    const labelsDirty = this._labelsDirty || cameraMoved || panCorrected || animatingLift;
    if (labelsDirty) this._updateLabels();
    this._labelsDirty = false;
    this._renderedFrames += 1;

    const keepRendering = animateRoute || animatingLift || cameraMoved || this._camGoalPos;
    if (keepRendering && interval > 0 && interval < 1) {
      this._fpsFrames += 1;
      this._fpsTimer += interval;
      if (this._fpsTimer >= 0.75) {
        this._fps = Math.round(this._fpsFrames / this._fpsTimer * 10) / 10;
        this._fpsTimer = 0;
        this._fpsFrames = 0;
      }
    } else {
      this._fpsTimer = 0;
      this._fpsFrames = 0;
    }
    this._publishDiag();
    this._frameId = 0;
    if (keepRendering) this._scheduleFrame();
  }

  _publishDiag() {
    const info = this.renderer.info;
    window.__nav3d = {
      engine: "v9.4-split",
      preset: ACTIVE_PRESET_NAME,
      active: this.active,
      floorMode: this.floorMode,
      splitOrientation: this._splitPanes?.orientation || null,
      orthographic: false,
      zoom: this.camera.zoom,
      visibleRouteFloors: [...new Set((this.routeData?.segments || []).filter(segment =>
        segment.kind === "walk" && this.floorGroups[segment.floor].visible).map(segment => segment.floor))],
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      fps: this._fps,
      renderedFrames: this._renderedFrames,
      pixelRatio: this.renderer.getPixelRatio(),
      routeKinds: this.routeData?.segments.map(segment => segment.kind) || [],
      software: this.isSoftwareRenderer,
      cameraPos: this.camera.position.toArray().map(v => Number(v.toFixed(2))),
      highlightedDept: this.selectedDept,
      cameraTarget: this.controls.target.toArray().map(v => Number(v.toFixed(2))),
      visibleLabels: this._visibleLabels,
      overlappingLabels: this._overlappingLabels,
      splitPanes: this._splitPanes,
    };
  }

  dispose() {
    this.setActive(false);
    this._floorFade?.cancel();
    if (this.splitBridgeEl) this.splitBridgeEl.onclick = null;
    this.reducedMotion.removeEventListener("change", this._onMotionChange);
    document.removeEventListener("visibilitychange", this._onMotionChange);
    this._resizeObserver.disconnect();
    this._timer.dispose();
    this.controls.dispose();
    disposeSubtree(this.scene);
    [this._gridTex, this._shadowTex, this._aoTex, this._haloTex, this._routeTex, this._beltTex, this._hatchTex].forEach(t => t.dispose());
    this._routeOcclusionMask.dispose();
    [this._deptMatBase, this._deptMatDimmed, this._deptMatHover, this._deptMatActive, this._deptMatApprox, this._featureMat, this._parapetMat, this._capMat, this._aoMat].forEach(m => m.dispose());
    this._deptColorMats.forEach(m => m.dispose());
    this._deptMatProject.dispose();
    this._capInstByFloor = {};
    this._envTarget?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelsLayer.remove();
  }
}
