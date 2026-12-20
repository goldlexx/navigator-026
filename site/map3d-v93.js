import * as THREE from "./vendor/three/three.module.js";
import { MapControls } from "./vendor/three/addons/controls/MapControls.js";
import { RoomEnvironment } from "./vendor/three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "./vendor/three/addons/geometries/RoundedBoxGeometry.js";
import * as BufferGeometryUtils from "./vendor/three/addons/utils/BufferGeometryUtils.js";

const ORIGIN_X = 1715.0;
const ORIGIN_Z = 1035.0;
const SCALE = 0.05;
const SLAB_DEPTH = 1.72;
const FLOOR_GAP_Y = 72;
const DEPT_HEIGHT = 1.80;
const DEPT_RADIUS = 0.28;
const DEPT_ACTIVE_LIFT = 0.56;

// Refined airy-yet-contrasty architectural studio palette (Iteration 3)
const PALETTE = {
  bg: 0xf4f7fb,
  slabTop: 0xe6ecf4,
  slabSide: 0x8c9fb5,
  walkway: 0xcad3e0,
  deptBase: 0xffffff,
  deptHover: 0xedf4ff,
  deptActive: 0xffeb66,
  deptActiveEmissive: 0xffcf00,
  featureBlock: 0xf8fafd,
  teal: 0x119eb3,
  tealDark: 0x0a6c7c,
  tealLight: 0x2ecae0,
  railDark: 0x223246,
  metal: 0xc5d0de,
  routeBlue: "#1265ec",
  routeHalo: 0xffffff,
  pinBlue: 0x1265ec,
  pinGlow: 0x5aaaff,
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
  group.add(deck);

  const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.16, d + 0.06), trimMat);
  sideTrim.position.y = 0.50;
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

export class StoreMap3DV93 {
  constructor(host, { onContextLost, onSelectDepartment, onSelectFloor, onSelectService } = {}) {
    this.host = host;
    this.onContextLost = onContextLost;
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
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareRenderer;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.domElement.className = "map3d-canvas";
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute("role", "img");
    this.renderer.domElement.setAttribute("aria-label", "Интерактивная объёмная карта отделов магазина Лемана ПРО 026");
    this.host.insertBefore(this.renderer.domElement, this.labelsLayer);

    this.renderer.domElement.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      this.setActive(false);
      window.__nav3dContextLost = true;
      this.onContextLost?.();
    });

    // Studio Scene & Sculptural Architectural Lighting
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.bg);

    if (!this.isSoftwareRenderer) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this._envTarget = pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this._envTarget.texture;
      this.scene.environmentIntensity = 0.34;
      roomEnv.dispose();
      pmrem.dispose();
    }

    const hemi = new THREE.HemisphereLight(0xffffff, 0xc3d0e0, this.isSoftwareRenderer ? 1.21 : 0.90);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffdf8, 1.44);
    sun.position.set(-35, 57, 34);
    sun.castShadow = true;
    const mapSize = matchMedia("(max-width: 820px)").matches ? 1024 : 2048;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.camera.left = -46;
    sun.shadow.camera.right = 46;
    sun.shadow.camera.top = 44;
    sun.shadow.camera.bottom = -44;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 160;
    sun.shadow.normalBias = 0.04;
    sun.shadow.bias = -0.0002;
    sun.shadow.radius = 4.5;
    sun.shadow.intensity = 0.38;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0xdce8fa, 0.28);
    rim.position.set(38, 32, -32);
    this.scene.add(rim);

    // Camera & MapControls
    this.cameraPerspective = new THREE.PerspectiveCamera(36, 1.6, 0.5, 570);
    this.cameraSplit = new THREE.OrthographicCamera(-62, 62, 62, -62, 0.5, 570);
    this.camera = this.cameraPerspective;
    this.controls = new MapControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.zoomToCursor = true;
    this.controls.screenSpacePanning = false;
    this.controls.minZoom = 0.7;
    this.controls.maxZoom = 4;
    this.controls.minDistance = 20;
    this.controls.maxDistance = 460;
    this.controls.addEventListener("change", () => this._invalidate());
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.minPolarAngle = 0.25;
    this.controls.addEventListener("start", () => {
      this._camGoalPos = null;
      this._camGoalTarget = null;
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
    [this._gridTex, this._shadowTex, this._aoTex, this._haloTex, this._routeTex, this._beltTex, this._hatchTex].forEach(t => {
      t.userData = { shared: true };
    });

    // Shared materials (low state switches, rich contrast!)
    this._deptMatBase = new THREE.MeshStandardMaterial({
      color: PALETTE.deptBase,
      roughness: 0.38,
      metalness: 0.02,
    });
    this._deptMatHover = new THREE.MeshStandardMaterial({
      color: PALETTE.deptHover,
      roughness: 0.36,
      metalness: 0.02,
    });
    this._deptMatActive = new THREE.MeshStandardMaterial({
      color: PALETTE.deptActive,
      emissive: PALETTE.deptActiveEmissive,
      emissiveIntensity: 0.22,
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
    this._aoMat = new THREE.MeshBasicMaterial({
      map: this._aoTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });
    [this._deptMatBase, this._deptMatHover, this._deptMatActive, this._deptMatApprox, this._featureMat, this._aoMat].forEach(m => {
      m.userData = { shared: true };
    });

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
    this.routeGroup = new THREE.Group();
    this.worldGroup.add(this.routeGroup);

    this.floorTargetsY = { 1: 0, 2: FLOOR_GAP_Y };
    this.deptMeshes = new Map();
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

  _bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener("pointerdown", e => {
      this._pointerDown = { x: e.clientX, y: e.clientY };
    });
    dom.addEventListener("pointermove", e => {
      if (!this.active || !this.mounted || e.pointerType === "touch" || e.buttons) return;
      const rect = dom.getBoundingClientRect();
      this._pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this._raycaster.setFromCamera(this._pointer, this.camera);
      const hits = this._raycaster.intersectObjects(this.pickables, false);
      const visibleHit = hits.find(h => this.floorGroups[h.object.userData.floor]?.visible);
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
      const rect = dom.getBoundingClientRect();
      this._pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this._raycaster.setFromCamera(this._pointer, this.camera);
      const hits = this._raycaster.intersectObjects(this.pickables, false);
      const visibleHit = hits.find(h => this.floorGroups[h.object.userData.floor]?.visible);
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

  _resize(reframe = true) {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w < 10 || h < 10) return;
    const previousAspect = this.camera.aspect;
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
    if (reframe && this.active && Math.abs(previousAspect - this.camera.aspect) > 0.01 && w <= 820) {
      this._applyCameraGoal(this._goalCameraForMode(this.floorMode), true);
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

      // 4. Non-department architectural blocks (Подиум, Отдел ПРО)
      for (const blk of feats.blocks || []) {
        const [l, t, r, b] = blk.rect;
        const w = Math.max(0.8, (r - l) * SCALE);
        const d = Math.max(0.8, (b - t) * SCALE);
        const cx = toWorldX((l + r) / 2);
        const cz = toWorldZ((t + b) / 2);
        const h = DEPT_HEIGHT * 0.90;
        const mesh = new THREE.Mesh(
          new RoundedBoxGeometry(w, h, d, 3, Math.min(DEPT_RADIUS, h * 0.2)),
          this._featureMat
        );
        mesh.position.set(cx, h / 2 + 0.03, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        group.add(mesh);
        aoRects.push([cx, cz, w, d]);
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
            this._deptMatBase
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
          currentLift: 0,
          targetLift: 0,
        });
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
      if (mesh.isMesh && mesh.material?.color?.getHex() === PALETTE.teal) {
        surfaces.push({ mesh, material: mesh.material });
      }
    });
    this.serviceMeshes.set(`${feature}:${floor}`, surfaces);
  }

  _buildConnectors() {
    this.connectorGroup.clear();
    const f1Elev = this.data.floors["1"].features?.elevator;
    if (f1Elev) {
      const [l, t, r, b] = f1Elev.rect;
      const w = Math.max(2.1, (r - l) * SCALE);
      const d = Math.max(2.1, (b - t) * SCALE);
      const cx = toWorldX((l + r) / 2);
      const cz = toWorldZ((t + b) / 2);
      const h = FLOOR_GAP_Y - 0.8;

      const shaft = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshPhysicalMaterial({
          color: 0x3ec5d6,
          transparent: true,
          opacity: 0.28,
          roughness: 0.14,
          metalness: 0.08,
          depthWrite: false,
        })
      );
      shaft.position.set(cx, h / 2 + 0.1, cz);
      this.connectorGroup.add(shaft);

      const frame = new THREE.LineSegments(
        new THREE.EdgesGeometry(shaft.geometry),
        new THREE.LineBasicMaterial({ color: PALETTE.teal, transparent: true, opacity: 0.72 })
      );
      frame.position.copy(shaft.position);
      this.connectorGroup.add(frame);

      const cabin = new THREE.Mesh(
        new RoundedBoxGeometry(w * 0.72, 2.0, d * 0.72, 1, 0.16),
        new THREE.MeshBasicMaterial({ color: PALETTE.pinBlue, toneMapped: false })
      );
      cabin.position.set(cx, 1.8, cz);
      cabin.visible = false;
      this.connectorGroup.add(cabin);
      this.markerMeshes.liftCabin = { mesh: cabin, minY: 1.8, maxY: FLOOR_GAP_Y - 1.8 };
    }

    const f1Trav = this.data.floors["1"].features?.travelators;
    const f2Trav = this.data.floors["2"].features?.travelators;
    if (f1Trav && f2Trav) {
      const p1 = new THREE.Vector3(toWorldX(f1Trav.rect[0] + 20), 0.35, toWorldZ((f1Trav.rect[1] + f1Trav.rect[3]) / 2));
      const p2 = new THREE.Vector3(toWorldX(f2Trav.rect[0] + 60), FLOOR_GAP_Y + 0.35, toWorldZ((f2Trav.rect[1] + f2Trav.rect[3]) / 2));
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      const ramp = new THREE.Mesh(
        new RoundedBoxGeometry(len, 0.45, 2.8, 1, 0.08),
        new THREE.MeshStandardMaterial({ map: this._beltTex, roughness: 0.55, metalness: 0.15 })
      );
      ramp.position.copy(mid);
      ramp.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.clone().normalize());
      this.connectorGroup.add(ramp);

      const rail = new THREE.LineSegments(
        new THREE.EdgesGeometry(ramp.geometry),
        new THREE.LineBasicMaterial({ color: PALETTE.teal, transparent: true, opacity: 0.78 })
      );
      rail.position.copy(ramp.position);
      rail.quaternion.copy(ramp.quaternion);
      this.connectorGroup.add(rail);
    }
  }

  _rebuildLabels() {
    this.labelsLayer.replaceChildren();
    this.labelItems = [];

    for (const fl of [1, 2]) {
      const fdata = this.data.floors[String(fl)];
      const [l, , , b] = fdata.bounds;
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
        wx: toWorldX(l - 52),
        wy: 0.5,
        wz: toWorldZ(b - 90),
        priority: 110,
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
          btn.textContent = dept.shortName;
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
          priority: fl === 2 && dept.dept === 2 ? 82 : (z.primary ? 72 : 58),
          });
        }
      }

      for (const blk of feats.blocks || []) {
        if (!blk.label || !blk.labelPoint) continue;
        const div = document.createElement("div");
        div.className = "map3d-label label-feature-v9";
        div.textContent = blk.label;
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "feature",
          wx: toWorldX(blk.labelPoint[0]),
          wy: DEPT_HEIGHT * 0.9 + 0.55,
          wz: toWorldZ(blk.labelPoint[1]),
          priority: blk.id === "podium" ? 64 : 56,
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
          wy: 2.3,
          wz: toWorldZ((feats.travelators.rect[1] + feats.travelators.rect[3]) / 2) - (fl === 2 ? 1.1 : 0.45),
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
          priority: 63,
        });
      }
      if (feats.customer_service?.labelPoint) {
        const div = document.createElement("button");
        div.type = "button";
        div.onclick = () => this.onSelectService?.(`customer_service:${fl}`);
        div.className = "map3d-label label-service-v9";
        div.append(createServiceIcon("service"), document.createTextNode(feats.customer_service.label));
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "service",
          service: `customer_service:${fl}`,
          wx: toWorldX(feats.customer_service.labelPoint[0]),
          wy: 3.1,
          wz: toWorldZ(feats.customer_service.labelPoint[1] + 12),
          priority: 50,
        });
      }

      for (const start of this.data.starts) {
        if (start.floor !== fl || start.id === "info_desk") continue;
        const div = document.createElement("div");
        div.className = "map3d-label label-entrance-v9";
        div.textContent = start.id.startsWith("left") ? "Левый вход" : "Правый вход";
        this.labelsLayer.appendChild(div);
        this.labelItems.push({
          el: div,
          floor: fl,
          kind: "entrance",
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
    for (const [key, entry] of this.deptMeshes.entries()) {
      const isSelected = this.selectedDept?.zone === key;
      const isHovered = this.hoveredKey === key;
      entry.targetLift = isSelected ? DEPT_ACTIVE_LIFT : isHovered ? 0.16 : 0;

      const mat = isSelected
        ? (this.selectedDept.approximate ? this._deptMatApprox : this._deptMatActive)
        : isHovered
          ? this._deptMatHover
          : this._deptMatBase;

      for (const mesh of entry.meshes) {
        mesh.material = mat;
      }
      entry.haloMat.opacity = isSelected ? 0.92 : 0;
      entry.halos.forEach(h => { h.visible = isSelected; });

      if (this.reducedMotion.matches) {
        entry.currentLift = entry.targetLift;
        entry.group.position.y = entry.currentLift;
      }
    }
    for (const [service, surfaces] of this.serviceMeshes) {
      for (const {mesh, material} of surfaces) {
        mesh.material = this.selectedDept?.service === service ? this._deptMatActive : material;
      }
    }
    for (const item of this.labelItems) {
      const isSelected = Boolean((item.zone && this.selectedDept?.zone === item.zone) ||
        (item.service && this.selectedDept?.service === item.service));
      item.el.classList.toggle("is-selected", isSelected);
    }
  }

  _clearRoute() {
    disposeSubtree(this.routeGroup);
    this.routeGroup.clear();
    this.markerMeshes.approachPin = null;
    this.markerMeshes.approachRing = null;
    if (this.markerMeshes.liftCabin) this.markerMeshes.liftCabin.mesh.visible = false;
  }

  _buildRoute() {
    this._clearRoute();
    const route = this.routeData;
    if (!route || route.status !== "ROUTE_AVAILABLE") return;

    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x0c203e,
      transparent: true,
      opacity: 0.22,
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
    let hasElevator = false;
    for (const seg of route.segments) {
      if (seg.kind === "elevator") hasElevator = true;
      if (seg.kind === "walk") {
        const floorVisible = this.floorMode === "both" || this.floorMode === seg.floor;
        if (!floorVisible) continue;
        const baseY = this.floorGroups[seg.floor].position.y;
        const smooth = seg.points.map(([x, y]) => [toWorldX(x), toWorldZ(y)]);

        const shGeo = buildContinuousRibbon(smooth, 2.18, baseY + 0.12, 4.0);
        if (shGeo) {
          const sm = new THREE.Mesh(shGeo, shadowMat);
          sm.userData.floor = seg.floor;
          this.routeGroup.add(sm);
        }
        const haloGeo = buildContinuousRibbon(smooth, 1.96, baseY + 0.18, 4.0);
        if (haloGeo) {
          const hm = new THREE.Mesh(haloGeo, haloMat);
          hm.userData.floor = seg.floor;
          this.routeGroup.add(hm);
        }
        const ribGeo = buildContinuousRibbon(smooth, 1.38, baseY + 0.25, 4.6);
        if (ribGeo) {
          const rm = new THREE.Mesh(ribGeo, ribbonMat);
          rm.userData.floor = seg.floor;
          this.routeGroup.add(rm);
          const occluded = new THREE.Mesh(ribGeo, hiddenRibbon);
          occluded.renderOrder = 6;
          this.routeGroup.add(occluded);
        }
      } else if (this.floorMode === "both") {
        const y1 = this.floorGroups[seg.floor].position.y + 0.5;
        const y2 = this.floorGroups[seg.toFloor].position.y + 0.5;
        const p1 = new THREE.Vector3(toWorldX(seg.from[0]), y1, toWorldZ(seg.from[1]));
        const p2 = new THREE.Vector3(toWorldX(seg.to[0]), y2, toWorldZ(seg.to[1]));
        const curve = new THREE.LineCurve3(p1, p2);
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 1, 0.38, 10, false),
          new THREE.MeshBasicMaterial({
            color: seg.kind === "elevator" ? PALETTE.pinBlue : PALETTE.teal,
            toneMapped: false,
          })
        );
        this.routeGroup.add(tube);
      }
    }

    if (this.markerMeshes.liftCabin) {
      this.markerMeshes.liftCabin.mesh.visible = hasElevator && this.floorMode === "both";
    }

    const dest = route.destination;
    const pt = dest?.approach || dest?.entrance;
    if (pt && (this.floorMode === "both" || this.floorMode === dest.floor)) {
      const baseY = this.floorGroups[dest.floor].position.y;
      const px = toWorldX(pt[0]);
      const pz = toWorldZ(pt[1]);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.1, 1.9, 36),
        new THREE.MeshBasicMaterial({
          color: PALETTE.pinGlow,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78,
          toneMapped: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(px, baseY + 0.31, pz);
      ring.userData.floor = dest.floor;
      this.routeGroup.add(ring);
      this.markerMeshes.approachRing = ring;

      const pin = makeTeardropPin(PALETTE.pinBlue);
      pin.position.set(px, baseY + 0.78, pz);
      pin.userData.floor = dest.floor;
      this.routeGroup.add(pin);
      this.markerMeshes.approachPin = pin;
    }
  }

  _goalCameraForMode(mode) {
    const aspect = this.camera.aspect;
    const compact = this.host.clientWidth <= 820;
    const fit = THREE.MathUtils.clamp(1.46 / aspect, 0.96, 3.1);
    if (mode === "both") {
      const target = new THREE.Vector3(0, FLOOR_GAP_Y / 2, 1);
      return { target, pos: target.clone().add(new THREE.Vector3(-30, 75, 120)) };
    }

    const target = new THREE.Vector3(this.selectedDept && !compact ? 10 : 0.8, 0.4, compact ? 1.5 : 10);
    const offset = compact ? new THREE.Vector3(-25, 55, 64) : new THREE.Vector3(-29, 57, 72);
    return { target, pos: target.clone().add(offset.multiplyScalar(fit)) };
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
    const nextCamera = next === "both" ? this.cameraSplit : this.cameraPerspective;
    if (this.camera !== nextCamera) {
      this.camera = nextCamera;
      this.controls.object = nextCamera;
      this.controls.minPolarAngle = next === "both" ? 0.99 : 0.25;
      this.camera.zoom = 1;
      this._resize(false);
      animate = false;
    }
    this.floorMode = next;
    if (next !== "both") this.activeFloor = next;

    if (next === "both") {
      this.floorTargetsY[1] = 0;
      this.floorTargetsY[2] = FLOOR_GAP_Y;
      this.floorGroups[1].visible = true;
      this.floorGroups[2].visible = true;
      this.connectorGroup.visible = true;
    } else if (next === 1) {
      this.floorTargetsY[1] = 0;
      this.floorTargetsY[2] = FLOOR_GAP_Y + 14;
      this.floorGroups[1].visible = true;
      this.floorGroups[2].visible = false;
      this.connectorGroup.visible = false;
    } else {
      this.floorTargetsY[1] = -FLOOR_GAP_Y;
      this.floorTargetsY[2] = 0;
      this.floorGroups[1].visible = false;
      this.floorGroups[2].visible = true;
      this.connectorGroup.visible = false;
    }

    this.floorGroups[1].position.y = this.floorTargetsY[1];
    this.floorGroups[2].position.y = this.floorTargetsY[2];
    this._buildRoute();
    this._applyCameraGoal(this._goalCameraForMode(next), animate);
    this.renderer.shadowMap.needsUpdate = true;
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

  setRoute(route) {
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

  reset(animate = true) {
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
    const labelScale = this.floorMode === "both" ? (w <= 820 ? 0.86 : 0.92) : w <= 820 ? 1 : THREE.MathUtils.clamp(88 / Math.max(40, camDist), 0.92, 1.06);

    const cardEl = document.getElementById("result");
    const cardRect = w > 820 && cardEl && !cardEl.hidden ? cardEl.getBoundingClientRect() : null;

    const placed = [];
    const sorted = [...this.labelItems].sort((a, b) => {
      const aSel = a.el.classList.contains("is-selected") ? 100 : 0;
      const bSel = b.el.classList.contains("is-selected") ? 100 : 0;
      return (b.priority + bSel) - (a.priority + aSel);
    });

    let visibleCount = 0;
    const sizes = sorted.map(({ el }) => [el.offsetWidth, el.offsetHeight]);
    for (const [index, item] of sorted.entries()) {
      const fg = this.floorGroups[item.floor];
      const showByMode = item.kind === "floor-badge" ? this.floorMode === "both" : fg?.visible;
      if (!showByMode) {
        item.el.style.opacity = "0";
        item.el.style.visibility = "hidden";
        item.el.style.pointerEvents = "none";
        continue;
      }

      let lift = 0;
      if (item.kind === "dept") {
        const entry = this.deptMeshes.get(item.zone);
        if (entry) lift = entry.currentLift;
      }
      this._projVec.set(item.wx, fg.position.y + item.wy + lift, item.wz).project(this.camera);
      if (this._projVec.z < -1 || this._projVec.z > 1) {
        item.el.style.opacity = "0";
        item.el.style.visibility = "hidden";
        item.el.style.pointerEvents = "none";
        continue;
      }
      const sx = (this._projVec.x * 0.5 + 0.5) * w;
      const sy = (-this._projVec.y * 0.5 + 0.5) * h;

      const [width, height] = sizes[index];
      const bw = (width || 80) * labelScale;
      const bh = (height || 26) * labelScale;
      const offsets = item.kind === "dept" && item.primary ? [0, -13, 13, -22, 22] : [0];
      let rect;
      let y;
      for (const offset of offsets) {
        y = sy + offset;
        const candidate = [sx - bw / 2 - 3, y - bh / 2 - 3, sx + bw / 2 + 3, y + bh / 2 + 3];
        const outside = candidate[0] < 2 || candidate[2] > w - 8 || candidate[1] < 2 || candidate[3] > h - 2;
        const covered = cardRect && candidate[0] < cardRect.right && candidate[2] > cardRect.left &&
          candidate[1] < cardRect.bottom && candidate[3] > cardRect.top;
        if (!outside && !covered && !placed.some(r => candidate[0] < r[2] && candidate[2] > r[0] &&
          candidate[1] < r[3] && candidate[3] > r[1])) {
          rect = candidate;
          break;
        }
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
      item.el.style.pointerEvents = item.kind === "dept" || item.kind === "floor-badge" || item.kind === "service" ? "auto" : "none";
      item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${labelScale.toFixed(3)})`;
    }
    this._visibleLabels = visibleCount;
    let ov = 0;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i], b = placed[j];
        if (a[0] + 4 < b[2] - 4 && a[2] - 4 > b[0] + 4 && a[1] + 4 < b[3] - 4 && a[3] - 4 > b[1] + 4) ov += 1;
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

    const animateRoute = !this.reducedMotion.matches && this.routeGroup.children.length > 0;
    if (animateRoute) {
      this._routeTex.offset.x -= dt * 0.72;
      if (this.markerMeshes.approachPin) {
        const fl = this.markerMeshes.approachPin.userData.floor;
        const by = this.floorGroups[fl].position.y;
        this.markerMeshes.approachPin.position.y = by + 0.72 + Math.sin(elapsed * 3.2) * 0.24;
      }
      if (this.markerMeshes.approachRing) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.8);
        const s = 0.95 + 0.35 * pulse;
        this.markerMeshes.approachRing.scale.set(s, s, 1);
        this.markerMeshes.approachRing.material.opacity = 0.80 - 0.38 * pulse;
      }
      if (this.markerMeshes.liftCabin?.mesh.visible) {
        const t = 0.5 + 0.5 * Math.sin(elapsed * 1.25);
        this.markerMeshes.liftCabin.mesh.position.y =
          this.markerMeshes.liftCabin.minY + (this.markerMeshes.liftCabin.maxY - this.markerMeshes.liftCabin.minY) * (1 - (1 - t) ** 3);
      }
    }

    const cameraMoved = this.controls.update(dt);
    this.renderer.render(this.scene, this.camera);
    const labelsDirty = this._labelsDirty || cameraMoved || animatingLift;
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
      engine: "v9.3-polished",
      active: this.active,
      floorMode: this.floorMode,
      orthographic: this.camera.isOrthographicCamera === true,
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
      visibleLabels: this._visibleLabels,
      overlappingLabels: this._overlappingLabels,
    };
  }

  dispose() {
    this.setActive(false);
    this.reducedMotion.removeEventListener("change", this._onMotionChange);
    document.removeEventListener("visibilitychange", this._onMotionChange);
    this._resizeObserver.disconnect();
    this._timer.dispose();
    this.controls.dispose();
    disposeSubtree(this.scene);
    [this._gridTex, this._shadowTex, this._aoTex, this._haloTex, this._routeTex, this._beltTex, this._hatchTex].forEach(t => t.dispose());
    this._routeOcclusionMask.dispose();
    [this._deptMatBase, this._deptMatHover, this._deptMatActive, this._deptMatApprox, this._featureMat, this._aoMat].forEach(m => m.dispose());
    this._envTarget?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelsLayer.remove();
  }
}
