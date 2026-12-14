// The furniture of the catalog as 3D shapes, made from code (Services/Plans/Catalog.cs lists the kinds; an unknown kind is a soft box).
//
//   const kit = createFurnitureKit();
//   const group = kit.build(item, { ceiling: 2.5 });   // a THREE.Group in metres: origin at the centre of the footprint on the floor
//   kit.dispose();                                    // the shared materials and geometries (the geometries of each build go with the build)
//
// Local axes of a piece: width along x, depth along z, height along y. The BACK of a piece is at −z (the top edge of its symbol in the plan at rotation 0),
// its front faces +z (downwards in the plan): a sofa sits with its back to −z, a bed has its headboard at −z, a wardrobe opens to +z, a TV shows its screen to +z.
// view3d.js places the group at (x, elev, y) and turns it by −r about y. Every geometry made for one item is disposed with it (view3d.js disposes what is not
// marked userData.shared); materials come from the kit's cache (never disposed per build).
import * as THREE from '/lib/three/three.module.js';
import { RoundedBoxGeometry } from '/lib/three/addons/RoundedBoxGeometry.js';

const CM = 0.01;

// ---- randomness that stays the same for the same item -------------------------------------------------------------------------------

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- colours ---------------------------------------------------------------------------------------------------------------------------

const safeColor = (value, fallback) => (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback);

/** The colour moved in lightness (−1 … 1), as #rrggbb. */
function shade(hex, amount) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amount)));
  return `#${c.getHexString()}`;
}

const isDark = hex => { const c = new THREE.Color(hex); return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) < 0.25; };

// ---- the kit ---------------------------------------------------------------------------------------------------------------------------

export function createFurnitureKit() {
  const materials = new Map();
  const shared = new Map();

  function material(kind, color) {
    const key = `${kind}|${color}`;
    let m = materials.get(key);
    if (m) { return m; }
    switch (kind) {
      case 'fabric': m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.92, metalness: 0, sheen: 0.6, sheenRoughness: 0.8, sheenColor: new THREE.Color(shade(color, 0.15)) }); break;
      case 'wood': m = new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0 }); break;
      case 'lacquer': m = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0 }); break;
      case 'matte': m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0 }); break;
      case 'metal': m = new THREE.MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.92 }); break;
      case 'ceramic': m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.1 }); break;
      case 'stone': m = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0 }); break;
      case 'glass': m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }); break;
      case 'mirror': m = new THREE.MeshStandardMaterial({ color, roughness: 0.02, metalness: 1 }); break;
      case 'screen': m = new THREE.MeshStandardMaterial({ color: '#07080b', roughness: 0.12, metalness: 0.3, emissive: new THREE.Color(color), emissiveIntensity: 0.25 }); break;
      case 'glow': m = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 1.6, roughness: 0.6 }); break;
      case 'leaf': m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, flatShading: true }); break;
      case 'rug': m = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 }); break;
      default: m = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    }
    m.userData.cached = true;
    materials.set(key, m);
    return m;
  }

  /** A geometry kept by the kit for every item (legs, knobs …): never disposed with a build. */
  function sharedGeometry(key, make) {
    let g = shared.get(key);
    if (!g) { g = make(); g.userData.shared = true; shared.set(key, g); }
    return g;
  }

  function build(item, options = {}) {
    const group = new THREE.Group();
    group.name = `item:${item.id}`;
    const W = Math.max(1, item.w || 60) * CM;
    const D = Math.max(1, item.d || 60) * CM;
    const H = Math.max(1, item.h || 80) * CM;
    const color = safeColor(item.color, '#b9b4ab');
    const rnd = random(hashString(String(item.id || item.kind || 'x')));
    const ctx = { group, W, D, H, color, rnd, item, ceiling: options.ceiling || 2.5, material, sharedGeometry };
    const maker = MAKERS[item.kind] || makeBox;
    try { maker(ctx); } catch { group.clear(); makeBox(ctx); }
    group.traverse(o => { if (o.isMesh) { o.castShadow = o.userData.noShadow ? false : true; o.receiveShadow = true; } });
    return group;
  }

  function dispose() {
    for (const m of materials.values()) { m.map?.dispose(); m.dispose(); }
    for (const g of shared.values()) { g.dispose(); }
    materials.clear();
    shared.clear();
  }

  return { build, dispose, material };
}

// ---- building blocks -------------------------------------------------------------------------------------------------------------------

function mesh(ctx, geometry, mat, x, y, z) {
  const m = new THREE.Mesh(geometry, mat);
  m.position.set(x, y, z);
  ctx.group.add(m);
  return m;
}

/** A box with its bottom at y (centre in x and z); r > 0 rounds the edges. */
function box(ctx, mat, w, h, d, x, y, z, r = 0) {
  w = Math.max(0.002, w); h = Math.max(0.002, h); d = Math.max(0.002, d);
  const radius = Math.min(r, w / 2 - 0.0005, h / 2 - 0.0005, d / 2 - 0.0005);
  const g = radius > 0.001 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new THREE.BoxGeometry(w, h, d);
  return mesh(ctx, g, mat, x, y + h / 2, z);
}

/** A cylinder standing on y (radius top/bottom). */
function cylinder(ctx, mat, rTop, rBottom, h, x, y, z, segments = 24) {
  const g = new THREE.CylinderGeometry(Math.max(0.001, rTop), Math.max(0.001, rBottom), Math.max(0.001, h), segments);
  return mesh(ctx, g, mat, x, y + h / 2, z);
}

/** A thin leg (a shared unit cylinder, scaled). */
function leg(ctx, mat, radius, h, x, y, z) {
  const g = ctx.sharedGeometry('leg', () => new THREE.CylinderGeometry(1, 0.8, 1, 12));
  const m = mesh(ctx, g, mat, x, y + h / 2, z);
  m.scale.set(radius, h, radius);
  return m;
}

/** Four legs inset from the corners of w × d. */
function fourLegs(ctx, mat, w, d, h, inset, radius, y = 0, x0 = 0, z0 = 0) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) { leg(ctx, mat, radius, h, x0 + sx * (w / 2 - inset), y, z0 + sz * (d / 2 - inset)); }
  }
}

/** A small round handle or knob on the front (+z) face. */
function knob(ctx, x, y, z) {
  const g = ctx.sharedGeometry('knob', () => new THREE.SphereGeometry(0.012, 12, 8));
  const m = mesh(ctx, g, ctx.material('metal', '#b8bcc2'), x, y, z);
  m.userData.noShadow = true;
  return m;
}

/** A bar handle on the front face (vertical when v). */
function barHandle(ctx, length, x, y, z, vertical = false) {
  const g = new THREE.CylinderGeometry(0.006, 0.006, length, 10);
  const m = mesh(ctx, g, ctx.material('metal', '#b8bcc2'), x, y, z);
  if (!vertical) { m.rotation.z = Math.PI / 2; }
  m.userData.noShadow = true;
  return m;
}

/** A thin dark line on the front face (the joint between two doors or drawers). */
function groove(ctx, w, h, x, y, z) {
  const m = box(ctx, ctx.material('matte', '#2a2a2c'), w, h, 0.002, x, y, z);
  m.userData.noShadow = true;
  return m;
}

/** A body of cabinets with doors (vertical joints) or drawers (horizontal joints) on the front. */
function cabinet(ctx, { w, h, d, x = 0, y = 0, z = 0, color, doors = 0, drawers = 0, handles = 'knob', plinth = 0, finish = 'lacquer' }) {
  const body = ctx.material(finish, color);
  if (plinth > 0) { box(ctx, ctx.material('matte', shade(color, -0.35)), w - 0.02, plinth, d - 0.06, x, y, z - 0.02); }
  box(ctx, body, w, h - plinth, d, x, y + plinth, z, 0.006);
  const front = z + d / 2 + 0.001;
  const fy = y + plinth, fh = h - plinth;
  if (doors > 1) {
    for (let i = 1; i < doors; i++) { groove(ctx, 0.003, fh - 0.02, x - w / 2 + (w / doors) * i, fy + 0.01, front); }
  }
  if (drawers > 1) {
    for (let i = 1; i < drawers; i++) { groove(ctx, w - 0.02, 0.003, x, fy + (fh / drawers) * i, front); }
  }
  if (handles === 'none') { return; }
  if (drawers > 0) {
    for (let i = 0; i < drawers; i++) {
      const cy = fy + (fh / drawers) * (i + 0.72);
      if (handles === 'bar') { barHandle(ctx, Math.min(0.2, w * 0.35), x, cy, front + 0.012); } else { knob(ctx, x, cy, front + 0.01); }
    }
  } else if (doors > 0) {
    for (let i = 0; i < doors; i++) {
      const left = x - w / 2 + (w / doors) * i;
      const hx = doors === 1 ? x + w / 2 - 0.05 : (i % 2 === 0 ? left + w / doors - 0.04 : left + 0.04);
      const hy = h > 1.2 ? fy + fh * 0.48 : fy + fh - 0.08;
      if (handles === 'bar') { barHandle(ctx, Math.min(0.3, fh * 0.25), hx, hy, front + 0.012, true); } else { knob(ctx, hx, hy, front + 0.01); }
    }
  }
}

/** A cushion: a soft rounded box. */
function cushion(ctx, mat, w, h, d, x, y, z, tilt = 0) {
  const m = box(ctx, mat, w, h, d, x, y, z, Math.min(0.06, h * 0.45, w * 0.3, d * 0.3));
  if (tilt) { m.rotation.x = tilt; }
  return m;
}

// ---- the kinds -------------------------------------------------------------------------------------------------------------------------

function makeBox(ctx) {
  const { W, D, H, color } = ctx;
  box(ctx, ctx.material('matte', color), W, H, D, 0, 0, 0, Math.min(0.03, H / 4));
}

function sofaShape(ctx, { seats, armW, w = ctx.W, d = ctx.D, x = 0, z = 0, leftArm = true, rightArm = true, backDepth = 0.2 }) {
  const { H, color } = ctx;
  const fabric = ctx.material('fabric', color);
  const darker = ctx.material('fabric', shade(color, -0.06));
  const legH = Math.min(0.1, H * 0.12);
  const baseH = Math.max(0.12, H * 0.28);
  const seatH = Math.max(0.1, H * 0.17);
  const legMat = ctx.material('wood', '#3b2f26');
  fourLegs(ctx, legMat, w, d, legH, 0.06, 0.018, 0, x, z);
  box(ctx, darker, w, baseH, d, x, legH, z, 0.03);
  const innerLeft = x - w / 2 + (leftArm ? armW : 0);
  const innerRight = x + w / 2 - (rightArm ? armW : 0);
  const innerW = Math.max(0.2, innerRight - innerLeft);
  const seatD = d - backDepth - 0.02;
  const cw = innerW / seats;
  for (let i = 0; i < seats; i++) {
    cushion(ctx, fabric, cw - 0.012, seatH, seatD, innerLeft + cw * (i + 0.5), legH + baseH - 0.01, z + d / 2 - seatD / 2 - 0.01);
  }
  const backH = Math.max(0.2, H - legH - baseH + 0.02);
  for (let i = 0; i < seats; i++) {
    cushion(ctx, fabric, cw - 0.012, backH * 0.92, backDepth, innerLeft + cw * (i + 0.5), legH + baseH - 0.02, z - d / 2 + backDepth / 2 + 0.01, -0.12);
  }
  box(ctx, darker, w, backH * 0.75, 0.1, x, legH + baseH - 0.02, z - d / 2 + 0.05, 0.04);
  const armH = Math.min(H - legH, baseH + seatH + 0.16);
  if (leftArm) { box(ctx, fabric, armW, armH, d, x - w / 2 + armW / 2, legH, z, 0.05); }
  if (rightArm) { box(ctx, fabric, armW, armH, d, x + w / 2 - armW / 2, legH, z, 0.05); }
}

function makeSofa(ctx) {
  const seats = ctx.W > 2.0 ? 3 : ctx.W > 1.3 ? 2 : 1;
  sofaShape(ctx, { seats, armW: Math.min(0.18, ctx.W * 0.12) });
}

function makeSofaCorner(ctx) {
  const { W, D } = ctx;
  const depth = Math.min(0.95, D * 0.5, W * 0.45);
  // the long part along the back, the chaise on the right towards the front
  sofaShape(ctx, { seats: W > 2.4 ? 3 : 2, armW: 0.16, w: W - depth, d: depth, x: -depth / 2, z: -D / 2 + depth / 2, rightArm: false });
  const { H, color } = ctx;
  const fabric = ctx.material('fabric', color);
  const darker = ctx.material('fabric', shade(color, -0.06));
  const legH = Math.min(0.1, H * 0.12), baseH = Math.max(0.12, H * 0.28), seatH = Math.max(0.1, H * 0.17);
  const cx = W / 2 - depth / 2;
  box(ctx, darker, depth, baseH, D, cx, legH, 0, 0.03);
  fourLegs(ctx, ctx.material('wood', '#3b2f26'), depth, D, legH, 0.06, 0.018, 0, cx, 0);
  const seatLen = D - depth;
  cushion(ctx, fabric, depth - 0.2, seatH, seatLen - 0.02, cx - 0.06, legH + baseH - 0.01, -D / 2 + depth + seatLen / 2);
  cushion(ctx, fabric, depth - 0.2, seatH, depth - 0.22, cx - 0.06, legH + baseH - 0.01, -D / 2 + depth / 2 + 0.1);
  const backH = Math.max(0.2, H - legH - baseH + 0.02);
  box(ctx, darker, 0.2, backH * 0.9, D - 0.02, W / 2 - 0.1, legH + baseH - 0.02, 0, 0.05);
  box(ctx, fabric, depth, Math.min(H - legH, baseH + seatH + 0.12), 0.16, cx, legH, D / 2 - 0.08, 0.05);
}

function makeArmchair(ctx) {
  sofaShape(ctx, { seats: 1, armW: Math.min(0.17, ctx.W * 0.2) });
}

function tableTop(ctx, mat, w, d, h, thickness, round = false) {
  if (round) { cylinder(ctx, mat, w / 2, w / 2, thickness, 0, h - thickness, 0, 48); } else { box(ctx, mat, w, thickness, d, 0, h - thickness, 0, 0.008); }
}

function makeCoffeeTable(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  tableTop(ctx, wood, W, D, H, 0.04);
  box(ctx, ctx.material('wood', shade(color, -0.05)), W - 0.12, 0.02, D - 0.12, 0, 0.1, 0, 0.005);
  fourLegs(ctx, ctx.material('wood', shade(color, -0.12)), W, D, H - 0.04, 0.05, 0.02);
}

function makeSideTable(ctx) {
  const { W, D, H, color } = ctx;
  const r = Math.min(W, D) / 2;
  const mat = ctx.material('lacquer', color);
  cylinder(ctx, mat, r, r, 0.025, 0, H - 0.025, 0, 40);
  cylinder(ctx, mat, 0.018, 0.018, H - 0.025, 0, 0, 0, 12);
  cylinder(ctx, mat, r * 0.6, r * 0.65, 0.02, 0, 0, 0, 32);
}

function makeTvUnit(ctx) {
  const { W, D, H, color } = ctx;
  const legH = Math.min(0.12, H * 0.25);
  fourLegs(ctx, ctx.material('metal', '#2f3033'), W, D, legH, 0.06, 0.012);
  cabinet(ctx, { w: W, h: H - legH, d: D, y: legH, color, doors: W > 1.4 ? 3 : 2, handles: 'none' });
}

function makeTv(ctx) {
  const { W, H } = ctx;
  const t = 0.035;
  box(ctx, ctx.material('matte', '#1d1d1f'), W, H, t, 0, 0, 0, 0.006);
  const screen = box(ctx, ctx.material('screen', '#1b2840'), W - 0.02, H - 0.02, 0.002, 0, 0.01, t / 2 + 0.0015);
  screen.userData.noShadow = true;
  const gap = Math.min(0.06, (ctx.item.elev || 0) * CM);
  if (gap > 0.01) {
    // a foot down to the unit it stands on
    const metal = ctx.material('metal', '#2f3033');
    box(ctx, metal, 0.06, gap, 0.03, 0, -gap, -0.005);
    box(ctx, metal, Math.min(0.3, W * 0.3), 0.01, 0.18, 0, -gap, 0.03);
  }
}

function makeBookshelf(ctx, { books = true } = {}) {
  const { W, D, H, color, rnd } = ctx;
  const wood = ctx.material('wood', color);
  const t = 0.022;
  box(ctx, wood, t, H, D, -W / 2 + t / 2, 0, 0);
  box(ctx, wood, t, H, D, W / 2 - t / 2, 0, 0);
  box(ctx, ctx.material('matte', shade(color, -0.08)), W - 2 * t, H, 0.01, 0, 0, -D / 2 + 0.005);
  const shelves = Math.max(2, Math.round(H / 0.36));
  const gap = (H - t) / shelves;
  for (let i = 0; i <= shelves; i++) { box(ctx, wood, W - 2 * t, t, D, 0, i * gap, 0); }
  if (!books) { return; }
  const palette = ['#7d4e3a', '#355c7d', '#c9a227', '#6b705c', '#a5a58d', '#b5838d', '#3d405b', '#e07a5f', '#81b29a', '#f2cc8f', '#2a2a2a', '#d8d2c4'];
  for (let i = 0; i < shelves; i++) {
    let x = -W / 2 + t + 0.01;
    const right = W / 2 - t - 0.01;
    const y = i * gap + t;
    const lean = rnd() < 0.3;
    while (x < right - 0.03) {
      if (rnd() < 0.12) { x += 0.06 + rnd() * 0.12; continue; }
      const bw = 0.018 + rnd() * 0.03;
      const bh = Math.min(gap - t - 0.02, 0.17 + rnd() * 0.12);
      if (x + bw > right) { break; }
      const book = box(ctx, ctx.material('matte', palette[Math.floor(rnd() * palette.length)]), bw, bh, D * (0.7 + rnd() * 0.2), x + bw / 2, y, 0.01);
      book.userData.noShadow = true;
      x += bw + 0.002;
      if (lean && rnd() < 0.05) { break; }
    }
  }
}

function makeSideboard(ctx) {
  const { W, D, H, color } = ctx;
  const legH = Math.min(0.16, H * 0.2);
  fourLegs(ctx, ctx.material('wood', shade(color, -0.1)), W, D, legH, 0.05, 0.016);
  cabinet(ctx, { w: W, h: H - legH, d: D, y: legH, color, doors: Math.max(2, Math.round(W / 0.6)), handles: 'bar', finish: 'wood' });
}

function makeFireplace(ctx) {
  const { W, D, H, color } = ctx;
  const stone = ctx.material('stone', color);
  box(ctx, stone, W, H, D, 0, 0, 0, 0.01);
  box(ctx, stone, W + 0.08, 0.05, D + 0.06, 0, H - 0.05, 0.02, 0.01);
  const ow = W * 0.55, oh = H * 0.5;
  box(ctx, ctx.material('matte', '#151515'), ow, oh, 0.02, 0, 0.12, D / 2 + 0.001);
  const glow = box(ctx, ctx.material('glow', '#ff8a3d'), ow * 0.5, 0.05, 0.02, 0, 0.14, D / 2 + 0.006, 0.01);
  glow.userData.noShadow = true;
  box(ctx, ctx.material('stone', shade(color, -0.1)), W + 0.1, 0.04, 0.3, 0, 0, D / 2 + 0.15);
}

function makePiano(ctx) {
  const { W, D, H, color } = ctx;
  const body = ctx.material('lacquer', color);
  box(ctx, body, W, H, D * 0.55, 0, 0, -D / 2 + D * 0.275, 0.01);
  box(ctx, body, W, 0.06, D * 0.5, 0, 0.66, -D / 2 + D * 0.25 + D * 0.25, 0.01);
  box(ctx, ctx.material('ceramic', '#f6f4ef'), W - 0.12, 0.02, 0.15, 0, 0.72, -D / 2 + D * 0.55 + 0.06);
  for (let i = 0; i < 18; i++) {
    const k = box(ctx, ctx.material('lacquer', '#111111'), 0.012, 0.012, 0.09, -W / 2 + 0.1 + i * (W - 0.2) / 18, 0.74, -D / 2 + D * 0.55 + 0.04);
    k.userData.noShadow = true;
  }
  box(ctx, body, 0.05, 0.62, 0.06, -W / 2 + 0.05, 0, D / 2 - 0.25);
  box(ctx, body, 0.05, 0.62, 0.06, W / 2 - 0.05, 0, D / 2 - 0.25);
}

function makeDiningTable(ctx) {
  const { W, D, H, color } = ctx;
  tableTop(ctx, ctx.material('wood', color), W, D, H, 0.04);
  fourLegs(ctx, ctx.material('wood', shade(color, -0.1)), W, D, H - 0.04, 0.07, 0.025);
}

function makeDiningTableRound(ctx) {
  const { W, H, color } = ctx;
  const wood = ctx.material('wood', color);
  tableTop(ctx, wood, W, W, H, 0.035, true);
  cylinder(ctx, wood, 0.05, 0.06, H - 0.035, 0, 0, 0, 20);
  cylinder(ctx, ctx.material('wood', shade(color, -0.1)), W * 0.25, W * 0.28, 0.03, 0, 0, 0, 32);
}

function makeChair(ctx) {
  const { W, D, H, color } = ctx;
  const seatY = Math.min(0.47, H * 0.53);
  const legMat = ctx.material('wood', '#a07850');
  fourLegs(ctx, legMat, W, D, seatY, 0.04, 0.015);
  box(ctx, ctx.material('fabric', color), W, 0.05, D, 0, seatY - 0.01, 0, 0.02);
  const back = box(ctx, ctx.material('fabric', color), W - 0.02, H - seatY - 0.02, 0.04, 0, seatY + 0.02, -D / 2 + 0.03, 0.015);
  back.rotation.x = -0.08;
}

function makeBarStool(ctx) {
  const { W, H, color } = ctx;
  const r = W / 2;
  cylinder(ctx, ctx.material('fabric', color), r * 0.85, r * 0.8, 0.06, 0, H - 0.06, 0, 28);
  const metal = ctx.material('metal', '#9a9ea4');
  cylinder(ctx, metal, 0.02, 0.02, H - 0.06, 0, 0, 0, 12);
  cylinder(ctx, metal, r * 0.75, r * 0.8, 0.015, 0, 0, 0, 28);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.6, 0.008, 8, 28), metal);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = H * 0.35;
  ctx.group.add(ring);
}

function makeBench(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  box(ctx, wood, W, 0.045, D, 0, H - 0.045, 0, 0.006);
  box(ctx, wood, 0.045, H - 0.045, D - 0.04, -W / 2 + 0.12, 0, 0);
  box(ctx, wood, 0.045, H - 0.045, D - 0.04, W / 2 - 0.12, 0, 0);
}

function makeBed(ctx, double) {
  const { W, D, H, color, rnd } = ctx;
  const frameColor = '#cbb59a';
  const frame = ctx.material('wood', frameColor);
  const legH = 0.08;
  fourLegs(ctx, ctx.material('wood', shade(frameColor, -0.15)), W, D, legH, 0.06, 0.025);
  const frameH = Math.max(0.12, H * 0.45);
  box(ctx, frame, W, frameH, D, 0, legH, 0, 0.015);
  const mattressH = Math.max(0.12, H - legH - frameH + 0.06);
  const mattressY = legH + frameH - 0.04;
  box(ctx, ctx.material('fabric', '#f7f6f2'), W - 0.04, mattressH, D - 0.08, 0, mattressY, 0.02, 0.05);
  // the headboard, upholstered
  box(ctx, ctx.material('fabric', shade(frameColor, -0.05)), W + 0.02, 0.95, 0.08, 0, legH, -D / 2 + 0.04, 0.03);
  // the duvet, folded back a little
  const top = mattressY + mattressH;
  const duvetD = (D - 0.08) * 0.64;
  box(ctx, ctx.material('fabric', color), W - 0.02, 0.07, duvetD, 0, top - 0.05, D / 2 - 0.04 - duvetD / 2 + 0.01, 0.035);
  box(ctx, ctx.material('fabric', shade(color, 0.06)), W - 0.02, 0.06, 0.18, 0, top - 0.035, D / 2 - 0.04 - duvetD + 0.06, 0.03);
  // a throw at the foot
  box(ctx, ctx.material('fabric', rnd() < 0.5 ? '#a9917a' : '#7d8a96'), W, 0.03, 0.4, 0, top + 0.015, D / 2 - 0.25, 0.012);
  const pillows = double ? 2 : 1;
  const pw = double ? (W - 0.16) / 2 : W - 0.2;
  for (let i = 0; i < pillows; i++) {
    const x = double ? (i === 0 ? -1 : 1) * (pw / 2 + 0.03) : 0;
    const p = cushion(ctx, ctx.material('fabric', '#ffffff'), pw, 0.13, 0.42, x, top - 0.02, -D / 2 + 0.33, -0.25);
    p.position.y += 0.02;
  }
}

function makeBunkBed(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  const post = 0.06;
  for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { box(ctx, wood, post, H, post, sx * (W / 2 - post / 2), 0, sz * (D / 2 - post / 2)); } }
  for (const y of [0.25, Math.min(H - 0.45, 1.25)]) {
    box(ctx, wood, W, 0.12, D, 0, y, 0, 0.01);
    box(ctx, ctx.material('fabric', '#f7f6f2'), W - 0.08, 0.14, D - 0.1, 0, y + 0.12, 0, 0.04);
    box(ctx, ctx.material('fabric', '#8fa3b8'), W - 0.06, 0.05, (D - 0.1) * 0.6, 0, y + 0.24, D * 0.18, 0.025);
    cushion(ctx, ctx.material('fabric', '#ffffff'), W - 0.3, 0.1, 0.35, 0, y + 0.24, -D / 2 + 0.3);
  }
  const railY = Math.min(H - 0.45, 1.25) + 0.3;
  box(ctx, wood, 0.03, 0.03, D - 0.1, -W / 2 + 0.03, railY, 0);
  box(ctx, wood, 0.03, 0.03, D * 0.55, W / 2 - 0.03, railY, -D * 0.2);
  // the ladder at the front right
  const lx = W / 2 + 0.02, lz = D / 2 - 0.35;
  for (const dz of [-0.17, 0.17]) { box(ctx, wood, 0.03, railY, 0.04, lx, 0, lz + dz); }
  for (let y = 0.3; y < railY; y += 0.3) { box(ctx, wood, 0.03, 0.03, 0.34, lx, y, lz); }
}

function makeCrib(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('lacquer', color);
  const post = 0.045;
  for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { box(ctx, wood, post, H, post, sx * (W / 2 - post / 2), 0, sz * (D / 2 - post / 2)); } }
  box(ctx, wood, W - 0.04, 0.05, D - 0.04, 0, 0.25, 0);
  box(ctx, ctx.material('fabric', '#ffffff'), W - 0.08, 0.1, D - 0.08, 0, 0.3, 0, 0.03);
  for (const y of [H - 0.04, 0.3]) {
    box(ctx, wood, W, 0.035, 0.03, 0, y, D / 2 - 0.015); box(ctx, wood, W, 0.035, 0.03, 0, y, -D / 2 + 0.015);
    box(ctx, wood, 0.03, 0.035, D, W / 2 - 0.015, y, 0); box(ctx, wood, 0.03, 0.035, D, -W / 2 + 0.015, y, 0);
  }
  const slat = ctx.sharedGeometry('slat', () => new THREE.CylinderGeometry(0.009, 0.009, 1, 8));
  const slatH = H - 0.34;
  const addSlat = (x, z) => { const m = mesh(ctx, slat, wood, x, 0.32 + slatH / 2, z); m.scale.y = slatH; m.userData.noShadow = true; };
  for (let x = -W / 2 + 0.08; x < W / 2 - 0.05; x += 0.07) { addSlat(x, D / 2 - 0.015); addSlat(x, -D / 2 + 0.015); }
  for (let z = -D / 2 + 0.08; z < D / 2 - 0.05; z += 0.07) { addSlat(W / 2 - 0.015, z); addSlat(-W / 2 + 0.015, z); }
}

function makeNightstand(ctx) {
  const { W, D, H, color } = ctx;
  const legH = Math.min(0.12, H * 0.22);
  fourLegs(ctx, ctx.material('wood', '#a07850'), W, D, legH, 0.04, 0.012);
  cabinet(ctx, { w: W, h: H - legH, d: D, y: legH, color, drawers: 2 });
}

function makeWardrobe(ctx) {
  const { W, D, H, color } = ctx;
  cabinet(ctx, { w: W, h: H, d: D, color, doors: Math.max(2, Math.round(W / 0.5)), handles: 'bar', plinth: 0.06 });
  box(ctx, ctx.material('lacquer', shade(color, -0.03)), W, 0.03, D, 0, H - 0.03, 0);
}

function makeDresser(ctx) {
  const { W, D, H, color } = ctx;
  cabinet(ctx, { w: W, h: H, d: D, color, drawers: Math.max(2, Math.round(H / 0.28)), handles: 'bar', plinth: 0.05 });
}

/** The worktop colour of a kitchen: dark stone on a light front, light stone on a dark one. */
const worktopColor = color => (isDark(color) ? '#d8d4cc' : '#4f5257');

function makeKitchenCounter(ctx, { island = false } = {}) {
  const { W, D, H, color } = ctx;
  const top = 0.04;
  const bodyD = island ? D - 0.3 : D - 0.02;
  const bodyZ = island ? -0.15 : -0.01;
  cabinet(ctx, { w: W, h: H - top, d: bodyD, z: bodyZ, color, doors: Math.max(1, Math.round(W / 0.6)), handles: 'bar', plinth: 0.1 });
  box(ctx, ctx.material('stone', worktopColor(color)), W + (island ? 0.02 : 0), top, D, 0, H - top, 0, 0.004);
  if (island) {
    // stools are separate items; a light under the overhang looks nice
    box(ctx, ctx.material('matte', shade(color, -0.2)), W - 0.04, 0.01, 0.28, 0, H - top - 0.012, D / 2 - 0.15);
  }
}

function makeWallCabinet(ctx) {
  const { W, D, H, color } = ctx;
  cabinet(ctx, { w: W, h: H, d: D, color, doors: Math.max(1, Math.round(W / 0.6)), handles: 'bar' });
}

function makeFridge(ctx) {
  const { W, D, H, color } = ctx;
  const body = ctx.material('lacquer', color);
  box(ctx, body, W, H, D, 0, 0, 0, 0.02);
  groove(ctx, W - 0.02, 0.004, 0, H * 0.62, D / 2 + 0.001);
  barHandle(ctx, H * 0.28, W / 2 - 0.06, H * 0.78, D / 2 + 0.02, true);
  barHandle(ctx, H * 0.3, W / 2 - 0.06, H * 0.4, D / 2 + 0.02, true);
}

function makeStove(ctx) {
  const { W, D, H, color } = ctx;
  cabinet(ctx, { w: W, h: H - 0.04, d: D - 0.02, z: -0.01, color: '#e9e6e1', handles: 'none', plinth: 0.1 });
  box(ctx, ctx.material('ceramic', '#111214'), W, 0.04, D, 0, H - 0.04, 0, 0.004);
  box(ctx, ctx.material('glass', '#1a1c20'), W - 0.08, H * 0.45, 0.01, 0, 0.18, D / 2 - 0.005);
  box(ctx, ctx.material('ceramic', color), W - 0.06, H * 0.5, 0.008, 0, 0.16, D / 2 - 0.012);
  barHandle(ctx, W * 0.7, 0, 0.16 + H * 0.5 - 0.04, D / 2 + 0.01);
  for (const [sx, sz, r] of [[-1, -1, 0.09], [1, -1, 0.07], [-1, 1, 0.07], [1, 1, 0.09]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.003, 6, 32), ctx.material('matte', '#5a5c60'));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(sx * W * 0.24, H + 0.001, sz * D * 0.22);
    ring.userData.noShadow = true;
    ctx.group.add(ring);
  }
}

function makeSinkKitchen(ctx) {
  const { W, D, H, color } = ctx;
  makeKitchenCounter(ctx);
  const steel = ctx.material('metal', '#c9ccd1');
  const bw = Math.min(0.5, W - 0.2), bd = D * 0.55;
  box(ctx, ctx.material('metal', '#9da1a7'), bw, 0.004, bd, -W * 0.08, H + 0.0005, 0.02);
  box(ctx, steel, bw + 0.03, 0.006, 0.015, -W * 0.08, H, 0.02 + bd / 2 + 0.008);
  // the tap: a column and a spout
  const tapX = -W * 0.08, tapZ = -D / 2 + 0.07;
  cylinder(ctx, steel, 0.015, 0.018, 0.28, tapX, H, tapZ, 16);
  const spout = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 10, 20, Math.PI), steel);
  spout.position.set(tapX, H + 0.28, tapZ + 0.09);
  spout.rotation.y = Math.PI / 2;
  ctx.group.add(spout);
  void color;
}

function makeDishwasher(ctx) {
  const { W, D, H, color } = ctx;
  box(ctx, ctx.material('metal', color), W, H, D, 0, 0, 0, 0.006);
  box(ctx, ctx.material('matte', '#2a2b2e'), W - 0.02, 0.06, 0.004, 0, H - 0.08, D / 2 + 0.002);
  barHandle(ctx, W * 0.6, 0, H - 0.13, D / 2 + 0.015);
}

function makeToilet(ctx) {
  const { W, D, H, color } = ctx;
  const ceramic = ctx.material('ceramic', color);
  box(ctx, ceramic, W * 0.95, H, 0.16, 0, 0, -D / 2 + 0.08, 0.03);
  box(ctx, ctx.material('metal', '#d0d3d8'), 0.12, 0.004, 0.06, 0, H, -D / 2 + 0.08);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), ceramic);
  bowl.scale.set(W * 0.9, 0.42, D - 0.18);
  bowl.rotation.x = Math.PI;
  bowl.position.set(0, 0.42, 0.06);
  ctx.group.add(bowl);
  cylinder(ctx, ceramic, W * 0.28, W * 0.3, 0.2, 0, 0, 0.02, 20);
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.025, 32), ceramic);
  seat.scale.set(W * 0.92, 1, D - 0.17);
  seat.position.set(0, 0.43, 0.06);
  ctx.group.add(seat);
}

function makeWashbasin(ctx) {
  const { W, D, H, color } = ctx;
  cabinet(ctx, { w: W - 0.04, h: H - 0.36, d: D - 0.04, y: 0.3, z: -0.02, color: '#cbb59a', drawers: 1, handles: 'bar', finish: 'wood' });
  const ceramic = ctx.material('ceramic', color);
  box(ctx, ceramic, W, 0.1, D, 0, H - 0.1, 0, 0.03);
  box(ctx, ctx.material('ceramic', shade(color, -0.06)), W * 0.7, 0.004, D * 0.55, 0, H + 0.0005, 0.03, 0.002);
  const steel = ctx.material('metal', '#c9ccd1');
  cylinder(ctx, steel, 0.012, 0.015, 0.16, 0, H, -D / 2 + 0.06, 14);
  box(ctx, steel, 0.025, 0.02, 0.12, 0, H + 0.14, -D / 2 + 0.11, 0.008);
}

function makeBathtub(ctx) {
  const { W, D, H, color } = ctx;
  const ceramic = ctx.material('ceramic', color);
  const rim = 0.07;
  box(ctx, ceramic, W, H * 0.25, D, 0, 0, 0, 0.03);
  box(ctx, ceramic, W, H, rim, 0, 0, -D / 2 + rim / 2, 0.025);
  box(ctx, ceramic, W, H, rim, 0, 0, D / 2 - rim / 2, 0.025);
  box(ctx, ceramic, rim, H, D, -W / 2 + rim / 2, 0, 0, 0.025);
  box(ctx, ceramic, rim, H, D, W / 2 - rim / 2, 0, 0, 0.025);
  box(ctx, ctx.material('glass', '#bfe0ea'), W - 2 * rim - 0.01, 0.005, D - 2 * rim - 0.01, 0, H * 0.6, 0);
  const steel = ctx.material('metal', '#c9ccd1');
  cylinder(ctx, steel, 0.015, 0.015, 0.1, -W / 2 + 0.04, H, 0, 12);
}

function makeShower(ctx) {
  const { W, D, H, color } = ctx;
  box(ctx, ctx.material('ceramic', '#ffffff'), W, 0.05, D, 0, 0, 0, 0.01);
  box(ctx, ctx.material('ceramic', '#e9edf0'), W - 0.06, 0.003, D - 0.06, 0, 0.05, 0);
  const glass = ctx.material('glass', color);
  const steel = ctx.material('metal', '#c9ccd1');
  const gh = H - 0.05;
  const front = box(ctx, glass, W, gh, 0.008, 0, 0.05, D / 2 - 0.004);
  front.userData.noShadow = true;
  const side = box(ctx, glass, 0.008, gh, D, W / 2 - 0.004, 0.05, 0);
  side.userData.noShadow = true;
  box(ctx, steel, W, 0.02, 0.02, 0, 0.05 + gh - 0.02, D / 2 - 0.01);
  box(ctx, steel, 0.02, 0.02, D, W / 2 - 0.01, 0.05 + gh - 0.02, 0);
  box(ctx, steel, 0.02, gh, 0.02, W / 2 - 0.01, 0.05, D / 2 - 0.01);
  cylinder(ctx, steel, 0.012, 0.012, 1.2, -W / 2 + 0.06, 0.9, -D / 2 + 0.05, 12);
  cylinder(ctx, steel, 0.11, 0.11, 0.015, -W / 2 + 0.2, Math.min(2.05, H - 0.05), -D / 2 + 0.2, 28);
  box(ctx, steel, 0.2, 0.015, 0.015, -W / 2 + 0.13, Math.min(2.07, H - 0.03), -D / 2 + 0.13);
}

function makeWashingMachine(ctx) {
  const { W, D, H, color } = ctx;
  box(ctx, ctx.material('lacquer', color), W, H, D, 0, 0, 0, 0.02);
  box(ctx, ctx.material('matte', '#d9dadc'), W - 0.04, 0.1, 0.004, 0, H - 0.12, D / 2 + 0.002);
  const r = Math.min(W, H) * 0.28;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 12, 40), ctx.material('metal', '#c9ccd1'));
  ring.position.set(0, H * 0.45, D / 2 + 0.01);
  ctx.group.add(ring);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(r, 40), ctx.material('glass', '#3a4450'));
  glass.position.set(0, H * 0.45, D / 2 + 0.012);
  ctx.group.add(glass);
  knob(ctx, W / 2 - 0.08, H - 0.07, D / 2 + 0.008);
}

function makeDesk(ctx) {
  const { W, D, H, color } = ctx;
  tableTop(ctx, ctx.material('wood', color), W, D, H, 0.03);
  const metal = ctx.material('metal', '#2f3033');
  for (const sx of [-1, 1]) {
    box(ctx, metal, 0.04, H - 0.03, 0.04, sx * (W / 2 - 0.05), 0, -D / 2 + 0.06);
    box(ctx, metal, 0.04, H - 0.03, 0.04, sx * (W / 2 - 0.05), 0, D / 2 - 0.06);
    box(ctx, metal, 0.04, 0.03, D - 0.08, sx * (W / 2 - 0.05), H - 0.06, 0);
  }
  if (W > 1.1) { cabinet(ctx, { w: 0.4, h: H - 0.08, d: D * 0.7, x: W / 2 - 0.3, z: -D * 0.12, color: '#e8e4dc', drawers: 3, handles: 'knob' }); }
}

function makeOfficeChair(ctx) {
  const { W, H, color } = ctx;
  const dark = ctx.material('metal', '#2f3033');
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const arm = box(ctx, dark, 0.03, 0.025, W * 0.45, Math.sin(a) * W * 0.22, 0.05, Math.cos(a) * W * 0.22);
    arm.rotation.y = a;
    const wheel = new THREE.Mesh(ctx.sharedGeometry('wheel', () => new THREE.SphereGeometry(0.025, 10, 8)), ctx.material('matte', '#111'));
    wheel.position.set(Math.sin(a) * W * 0.44, 0.025, Math.cos(a) * W * 0.44);
    ctx.group.add(wheel);
  }
  cylinder(ctx, ctx.material('metal', '#9a9ea4'), 0.02, 0.025, 0.38, 0, 0.07, 0, 14);
  const fabric = ctx.material('fabric', color);
  box(ctx, fabric, W * 0.8, 0.08, W * 0.75, 0, 0.45, 0.02, 0.035);
  const back = box(ctx, fabric, W * 0.75, H - 0.6, 0.06, 0, 0.58, -W * 0.36, 0.03);
  back.rotation.x = -0.12;
  for (const sx of [-1, 1]) {
    box(ctx, dark, 0.03, 0.18, 0.03, sx * W * 0.38, 0.5, 0.04);
    box(ctx, dark, 0.05, 0.025, 0.24, sx * W * 0.38, 0.68, 0.04, 0.01);
  }
}

function makeShelf(ctx) {
  makeBookshelf(ctx, { books: false });
  const { W, D, H, rnd } = ctx;
  const shelves = Math.max(2, Math.round(H / 0.36));
  const gap = (H - 0.022) / shelves;
  const palette = ['#d9cbb5', '#8a9a8c', '#c7b9a8', '#3d405b', '#b07a52'];
  for (let i = 0; i < shelves; i++) {
    if (rnd() < 0.35) { continue; }
    const bw = Math.min(0.3, W * 0.4);
    const bx = (rnd() - 0.5) * (W - bw - 0.08);
    box(ctx, ctx.material('matte', palette[Math.floor(rnd() * palette.length)]), bw, Math.min(gap - 0.06, 0.22), D * 0.8, bx, i * gap + 0.022, 0, 0.01);
  }
}

function makeRug(ctx, round = false) {
  const { W, D, H, color } = ctx;
  const t = Math.max(0.008, Math.min(0.02, H));
  if (round) {
    const r = Math.min(W, D) / 2;
    const disc = cylinder(ctx, ctx.material('rug', color), r, r, t, 0, 0, 0, 64);
    disc.userData.noShadow = true;
    const inner = cylinder(ctx, ctx.material('rug', shade(color, 0.05)), r * 0.82, r * 0.82, 0.002, 0, t, 0, 64);
    inner.userData.noShadow = true;
    return;
  }
  const outer = box(ctx, ctx.material('rug', shade(color, -0.07)), W, t, D, 0, 0, 0, 0.004);
  outer.userData.noShadow = true;
  const inner = box(ctx, ctx.material('rug', color), W - 0.12, 0.002, D - 0.12, 0, t, 0);
  inner.userData.noShadow = true;
}

function makePlant(ctx) {
  const { W, D, H, color, rnd } = ctx;
  const r = Math.min(W, D) / 2;
  const potH = Math.min(0.4, H * 0.32);
  cylinder(ctx, ctx.material('ceramic', rnd() < 0.5 ? '#f2efe9' : '#b5764f'), r * 0.62, r * 0.48, potH, 0, 0, 0, 24);
  cylinder(ctx, ctx.material('matte', '#3b2f26'), r * 0.58, r * 0.58, 0.01, 0, potH - 0.02, 0, 20);
  const leaves = [ctx.material('leaf', color), ctx.material('leaf', shade(color, 0.08)), ctx.material('leaf', shade(color, -0.07))];
  const stem = ctx.material('wood', '#6b5338');
  cylinder(ctx, stem, 0.012, 0.015, (H - potH) * 0.55, 0, potH, 0, 8);
  const count = 7 + Math.floor(rnd() * 5);
  const geo = ctx.sharedGeometry('foliage', () => new THREE.IcosahedronGeometry(1, 1));
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const spread = r * (0.25 + rnd() * 0.65);
    const y = potH + (H - potH) * (0.35 + rnd() * 0.55);
    const s = r * (0.32 + rnd() * 0.3);
    const m = new THREE.Mesh(geo, leaves[i % 3]);
    m.position.set(Math.cos(a) * spread, Math.min(H - s * 0.6, y), Math.sin(a) * spread);
    m.scale.set(s, s * (0.8 + rnd() * 0.5), s);
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    ctx.group.add(m);
  }
}

function makeFloorLamp(ctx) {
  const { W, H, color } = ctx;
  const dark = ctx.material('metal', color);
  cylinder(ctx, dark, W * 0.35, W * 0.4, 0.025, 0, 0, 0, 28);
  cylinder(ctx, dark, 0.01, 0.01, H - 0.3, 0, 0.025, 0, 10);
  const shade3d = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.32, W * 0.5, 0.3, 32, 1, true), ctx.material('fabric', '#f1ebe0'));
  shade3d.material.side = THREE.DoubleSide;
  shade3d.position.y = H - 0.15;
  ctx.group.add(shade3d);
  const bulb = new THREE.Mesh(ctx.sharedGeometry('bulb', () => new THREE.SphereGeometry(0.04, 12, 8)), ctx.material('glow', '#ffd9a0'));
  bulb.position.y = H - 0.2;
  bulb.userData.noShadow = true;
  ctx.group.add(bulb);
}

function makePendantLamp(ctx) {
  const { W, H, color, ceiling } = ctx;
  const elev = (ctx.item.elev || 0) * CM;
  const cord = Math.max(0.05, ceiling - elev - H);
  cylinder(ctx, ctx.material('matte', '#1d1d1f'), 0.004, 0.004, cord, 0, H, 0, 6).userData.noShadow = true;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(W / 2, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), ctx.material('lacquer', color));
  dome.material.side = THREE.DoubleSide;
  dome.scale.y = (H * 0.9) / (W / 2);
  dome.position.y = 0.02;
  ctx.group.add(dome);
  const bulb = new THREE.Mesh(ctx.sharedGeometry('bulb', () => new THREE.SphereGeometry(0.04, 12, 8)), ctx.material('glow', '#ffd9a0'));
  bulb.position.y = 0.03;
  bulb.userData.noShadow = true;
  ctx.group.add(bulb);
}

function makeMirror(ctx) {
  const { W, D, H, color } = ctx;
  box(ctx, ctx.material('metal', '#2f3033'), W, H, Math.max(0.015, D), 0, 0, 0, 0.01);
  const glass = box(ctx, ctx.material('mirror', color), W - 0.03, H - 0.03, 0.002, 0, 0.015, Math.max(0.015, D) / 2 + 0.001);
  glass.userData.noShadow = true;
}

const artCache = new Map();

/** A picture: a frame and an abstract print made from the id (the same picture every time). */
function makeArtwork(ctx) {
  const { W, D, H, color, rnd } = ctx;
  box(ctx, ctx.material('wood', color), W, H, Math.max(0.02, D), 0, 0, 0, 0.004);
  box(ctx, ctx.material('matte', '#faf8f4'), W - 0.04, H - 0.04, 0.002, 0, 0.02, Math.max(0.02, D) / 2 + 0.001);
  const key = String(ctx.item.id);
  let texture = artCache.get(key);
  if (!texture) {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = Math.max(64, Math.round(256 * (H / W)));
    const g = canvas.getContext('2d');
    const palettes = [['#e9d8c4', '#c97b5a', '#3d405b', '#81b29a'], ['#f2e9e4', '#9a8c98', '#4a4e69', '#c9ada7'], ['#f4f1de', '#e07a5f', '#3d405b', '#f2cc8f'], ['#edf2f4', '#8d99ae', '#2b2d42', '#ef233c']];
    const p = palettes[Math.floor(rnd() * palettes.length)];
    g.fillStyle = p[0]; g.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = p[1 + (i % 3)];
      g.globalAlpha = 0.85;
      if (rnd() < 0.5) { g.beginPath(); g.arc(rnd() * canvas.width, rnd() * canvas.height, 20 + rnd() * 70, 0, Math.PI * 2); g.fill(); } else { g.fillRect(rnd() * canvas.width * 0.7, rnd() * canvas.height * 0.7, 30 + rnd() * 120, 20 + rnd() * 90); }
    }
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    artCache.set(key, texture);
    if (artCache.size > 200) { const first = artCache.keys().next().value; artCache.get(first).dispose(); artCache.delete(first); }
  }
  const print = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.12, H - 0.12), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 }));
  print.material.userData.perBuild = true;
  print.position.set(0, H / 2, Math.max(0.02, D) / 2 + 0.003);
  ctx.group.add(print);
}

function makeStairs(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  const steps = Math.max(3, Math.round(H / 0.18));
  const rise = H / steps;
  const run = D / steps;
  // up towards the back (−z): the first step at the front
  for (let i = 0; i < steps; i++) {
    box(ctx, wood, W, 0.04, run + 0.02, 0, rise * (i + 1) - 0.04, D / 2 - run * (i + 0.5));
    const riser = box(ctx, ctx.material('lacquer', '#f2efe9'), W - 0.02, rise - 0.04, 0.015, 0, rise * i, D / 2 - run * i - 0.01);
    riser.userData.noShadow = true;
  }
  const side = ctx.material('lacquer', '#f2efe9');
  for (const sx of [-1, 1]) {
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.25, Math.hypot(D, H)), side);
    stringer.position.set(sx * (W / 2 + 0.02), H / 2, 0);
    stringer.rotation.x = Math.atan2(H, D);
    ctx.group.add(stringer);
  }
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, Math.hypot(D, H), 10), ctx.material('metal', '#2f3033'));
  rail.position.set(W / 2 + 0.02, H / 2 + 0.9, 0);
  rail.rotation.x = -(Math.PI / 2 - Math.atan2(H, D));
  ctx.group.add(rail);
}

function makeColumn(ctx) {
  const { W, D, H, color } = ctx;
  if (Math.abs(W - D) < 0.02) { cylinder(ctx, ctx.material('matte', color), W / 2, W / 2, H, 0, 0, 0, 32); } else { box(ctx, ctx.material('matte', color), W, H, D, 0, 0, 0, 0.005); }
}

function makeRadiator(ctx) {
  const { W, D, H, color } = ctx;
  const mat = ctx.material('lacquer', color);
  const ribs = Math.max(4, Math.round(W / 0.05));
  for (let i = 0; i < ribs; i++) { box(ctx, mat, W / ribs - 0.008, H, Math.max(0.04, D), -W / 2 + (W / ribs) * (i + 0.5), 0, 0, 0.01); }
  box(ctx, mat, W, 0.03, Math.max(0.04, D) * 0.6, 0, H - 0.03, 0);
}

// ---- more kinds (December 2026) --------------------------------------------------------------------------------------------------------

function makePouf(ctx) {
  const { W, D, H, color } = ctx;
  const r = Math.min(W, D) / 2;
  const body = cylinder(ctx, ctx.material('fabric', color), r, r * 0.96, H, 0, 0, 0, 40);
  const top = cylinder(ctx, ctx.material('fabric', shade(color, 0.05)), r * 0.9, r, 0.03, 0, H - 0.03, 0, 40);
  for (const m of [body, top]) { m.scale.set(W / 2 / r, 1, D / 2 / r); }
}

function makeBeanBag(ctx) {
  const { W, D, H, color } = ctx;
  const fabric = ctx.material('fabric', color);
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 18), fabric);
  base.scale.set(W, H * 0.9, D);
  base.position.set(0, H * 0.4, 0.02);
  ctx.group.add(base);
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), ctx.material('fabric', shade(color, -0.04)));
  back.scale.set(W * 0.8, H * 0.9, D * 0.4);
  back.position.set(0, H * 0.55, -D * 0.28);
  ctx.group.add(back);
}

function makeLoungeChair(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', '#5b4330');
  const leather = ctx.material('lacquer', color);
  // a shell of wood, seat and back cushions in leather, on a swivel foot
  const foot = ctx.material('metal', '#2f3033');
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const arm = box(ctx, foot, 0.03, 0.02, W * 0.42, Math.sin(a) * W * 0.2, 0.02, Math.cos(a) * W * 0.2);
    arm.rotation.y = a;
  }
  cylinder(ctx, foot, 0.025, 0.03, 0.22, 0, 0.03, 0, 14);
  const seat = box(ctx, wood, W * 0.9, 0.05, D * 0.62, 0, 0.26, 0.06, 0.02);
  seat.rotation.x = -0.08;
  cushion(ctx, leather, W * 0.8, 0.12, D * 0.58, 0, 0.3, 0.07, -0.08);
  const shell = box(ctx, wood, W * 0.92, H - 0.32, 0.05, 0, 0.32, -D / 2 + 0.12, 0.02);
  shell.rotation.x = -0.32;
  cushion(ctx, leather, W * 0.78, H - 0.42, 0.12, 0, 0.38, -D / 2 + 0.18, -0.32);
  for (const sx of [-1, 1]) { box(ctx, wood, 0.05, 0.22, D * 0.6, sx * (W / 2 - 0.04), 0.32, 0.02, 0.015); cushion(ctx, leather, 0.09, 0.05, D * 0.5, sx * (W / 2 - 0.05), 0.53, 0.03); }
}

function makeChaiseLongue(ctx) {
  const { W, D, H, color } = ctx;
  const fabric = ctx.material('fabric', color);
  const legMat = ctx.material('wood', '#3b2f26');
  fourLegs(ctx, legMat, W, D, 0.1, 0.06, 0.016);
  box(ctx, ctx.material('fabric', shade(color, -0.06)), W, 0.18, D, 0, 0.1, 0, 0.03);
  cushion(ctx, fabric, W - 0.06, 0.12, D - 0.06, 0, 0.27, 0);
  // the raised end on the left, rising to the full height
  const rest = box(ctx, fabric, 0.5, H - 0.28, D, -W / 2 + 0.25, 0.28, 0, 0.06);
  rest.rotation.z = -0.35;
  rest.position.x += 0.06;
  cushion(ctx, ctx.material('fabric', shade(color, 0.08)), 0.18, 0.12, D * 0.7, -W / 2 + 0.38, 0.44, 0, 0.3);
}

function makeConsoleTable(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  tableTop(ctx, wood, W, D, H, 0.03);
  const metal = ctx.material('metal', '#2f3033');
  for (const sx of [-1, 1]) {
    box(ctx, metal, 0.02, H - 0.03, 0.02, sx * (W / 2 - 0.04), 0, -D / 2 + 0.04);
    box(ctx, metal, 0.02, H - 0.03, 0.02, sx * (W / 2 - 0.04), 0, D / 2 - 0.04);
  }
  box(ctx, wood, W - 0.08, 0.02, D - 0.06, 0, 0.18, 0);
}

function makeDisplayCabinet(ctx) {
  const { W, D, H, color } = ctx;
  const body = ctx.material('lacquer', color);
  const t = 0.025;
  box(ctx, body, W, 0.08, D, 0, 0, 0);
  box(ctx, body, W, t, D, 0, H - t, 0);
  box(ctx, body, t, H, D, -W / 2 + t / 2, 0, 0);
  box(ctx, body, t, H, D, W / 2 - t / 2, 0, 0);
  box(ctx, ctx.material('matte', shade(color, -0.1)), W - 2 * t, H, 0.01, 0, 0, -D / 2 + 0.005);
  const shelves = Math.max(2, Math.round(H / 0.4));
  const glassMat = ctx.material('glass', '#dcecf2');
  for (let i = 1; i < shelves; i++) { box(ctx, glassMat, W - 2 * t, 0.008, D - 0.04, 0, 0.08 + (H - 0.1) * i / shelves, -0.01).userData.noShadow = true; }
  const doors = W > 0.7 ? 2 : 1;
  for (let i = 0; i < doors; i++) {
    const dw = (W - 2 * t) / doors;
    const g = box(ctx, glassMat, dw - 0.006, H - 0.12, 0.006, -W / 2 + t + dw * (i + 0.5), 0.09, D / 2 - 0.004);
    g.userData.noShadow = true;
  }
  // a few bowls and vases behind the glass
  const palette = ['#f2efe9', '#c9a27e', '#7d8a96', '#a9917a'];
  for (let i = 1; i < shelves; i++) {
    const y = 0.088 + (H - 0.1) * i / shelves;
    cylinder(ctx, ctx.material('ceramic', palette[i % palette.length]), 0.05, 0.035, 0.14, -W * 0.2, y, -0.02, 16);
    cylinder(ctx, ctx.material('ceramic', palette[(i + 2) % palette.length]), 0.07, 0.04, 0.06, W * 0.18, y, -0.02, 20);
  }
}

function makeChairArm(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  const seatY = Math.min(0.46, H * 0.58);
  fourLegs(ctx, wood, W, D, seatY, 0.04, 0.018);
  cushion(ctx, ctx.material('fabric', '#d9d2c5'), W - 0.04, 0.06, D - 0.06, 0, seatY - 0.01, 0.01);
  const back = box(ctx, wood, W - 0.04, H - seatY, 0.03, 0, seatY, -D / 2 + 0.03, 0.012);
  back.rotation.x = -0.1;
  for (const sx of [-1, 1]) {
    box(ctx, wood, 0.035, 0.03, D - 0.06, sx * (W / 2 - 0.02), seatY + 0.2, 0, 0.01);
    box(ctx, wood, 0.025, 0.2, 0.025, sx * (W / 2 - 0.02), seatY, D / 2 - 0.06);
  }
}

function makeBedBoxspring(ctx) {
  const { W, D, H, color, rnd } = ctx;
  const fabric = ctx.material('fabric', color);
  const legH = 0.06;
  fourLegs(ctx, ctx.material('metal', '#2f3033'), W, D, legH, 0.08, 0.02);
  const boxH = Math.max(0.2, (H - legH) * 0.48);
  box(ctx, fabric, W, boxH, D, 0, legH, 0, 0.02);
  const mattressH = Math.max(0.15, H - legH - boxH);
  box(ctx, ctx.material('fabric', '#f7f6f2'), W - 0.02, mattressH, D - 0.06, 0, legH + boxH, 0.02, 0.05);
  box(ctx, ctx.material('fabric', '#ffffff'), W - 0.04, 0.05, D - 0.12, 0, legH + boxH + mattressH - 0.01, 0.04, 0.025);
  // a tall upholstered headboard with vertical panels
  const panels = Math.max(3, Math.round(W / 0.3));
  for (let i = 0; i < panels; i++) {
    const pw = W / panels;
    box(ctx, ctx.material('fabric', shade(color, i % 2 ? 0.02 : -0.01)), pw - 0.006, 1.2, 0.1, -W / 2 + pw * (i + 0.5), legH, -D / 2 - 0.02, 0.04);
  }
  const top = legH + boxH + mattressH;
  const duvetD = (D - 0.12) * 0.62;
  box(ctx, ctx.material('fabric', rnd() < 0.5 ? '#e7e2d8' : '#d9dee3'), W - 0.02, 0.07, duvetD, 0, top - 0.02, D / 2 - 0.04 - duvetD / 2, 0.035);
  const pw = (W - 0.16) / 2;
  for (const sx of [-1, 1]) { cushion(ctx, ctx.material('fabric', '#ffffff'), pw, 0.14, 0.4, sx * (pw / 2 + 0.03), top, -D / 2 + 0.3, -0.25); }
  cushion(ctx, ctx.material('fabric', shade(color, 0.12)), W * 0.3, 0.12, 0.3, 0, top + 0.02, -D / 2 + 0.5, -0.2);
}

function makeVanity(ctx) {
  const { W, D, H, color } = ctx;
  const body = ctx.material('lacquer', color);
  tableTop(ctx, body, W, D, H, 0.03);
  fourLegs(ctx, ctx.material('wood', '#a07850'), W, D, H - 0.18, 0.04, 0.015);
  cabinet(ctx, { w: W, h: 0.15, d: D, y: H - 0.18, color, drawers: 1, handles: 'knob' });
  // a round mirror standing at the back
  const mirror = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(0.3, W * 0.28), Math.min(0.3, W * 0.28), 0.015, 40), ctx.material('mirror', '#d6dde0'));
  mirror.rotation.x = Math.PI / 2;
  mirror.position.set(0, H + Math.min(0.3, W * 0.28) + 0.04, -D / 2 + 0.04);
  ctx.group.add(mirror);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(0.3, W * 0.28), 0.012, 8, 40), ctx.material('metal', '#b89b6a'));
  ring.position.copy(mirror.position);
  ctx.group.add(ring);
}

function makeChangingTable(ctx) {
  const { W, D, H, color } = ctx;
  cabinet(ctx, { w: W, h: H - 0.1, d: D, color, drawers: 3, handles: 'knob', plinth: 0.06 });
  // the pad with raised rims
  box(ctx, ctx.material('fabric', '#cfe0e3'), W - 0.04, 0.06, D - 0.04, 0, H - 0.1, 0, 0.03);
  const rim = ctx.material('lacquer', color);
  box(ctx, rim, W, 0.1, 0.02, 0, H - 0.1, -D / 2 + 0.01);
  box(ctx, rim, 0.02, 0.1, D, -W / 2 + 0.01, H - 0.1, 0);
  box(ctx, rim, 0.02, 0.1, D, W / 2 - 0.01, H - 0.1, 0);
}

function makeToyBox(ctx) {
  const { W, D, H, color } = ctx;
  const body = ctx.material('lacquer', color);
  box(ctx, body, W, H - 0.03, D, 0, 0, 0, 0.02);
  box(ctx, ctx.material('lacquer', shade(color, -0.08)), W + 0.01, 0.03, D + 0.01, 0, H - 0.03, 0, 0.01);
  const toys = ['#d1495b', '#00798c', '#edae49', '#66a182'];
  cylinder(ctx, ctx.material('lacquer', toys[0]), 0.06, 0.06, 0.06, -W * 0.25, H, 0, 16);
  box(ctx, ctx.material('lacquer', toys[1]), 0.08, 0.08, 0.08, W * 0.2, H, 0.02, 0.01);
}

function makeClothesRail(ctx) {
  const { W, D, H, color, rnd } = ctx;
  const metal = ctx.material('metal', color);
  for (const sx of [-1, 1]) {
    cylinder(ctx, metal, 0.012, 0.012, H, sx * (W / 2 - 0.02), 0, 0, 10);
    box(ctx, metal, 0.03, 0.02, D, sx * (W / 2 - 0.02), 0, 0);
  }
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, W, 10), metal);
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, H - 0.02, 0);
  ctx.group.add(rail);
  box(ctx, ctx.material('wood', '#c8a67a'), W - 0.06, 0.02, D - 0.06, 0, 0.18, 0);
  const palette = ['#2f3033', '#8b8f97', '#d9d2c5', '#5f6f52', '#a4553b', '#e9e6e1', '#355c7d'];
  const count = Math.max(3, Math.floor((W - 0.1) / 0.08));
  for (let i = 0; i < count; i++) {
    const x = -W / 2 + 0.08 + i * (W - 0.16) / Math.max(1, count - 1);
    const len = 0.6 + rnd() * 0.45;
    const g = box(ctx, ctx.material('fabric', palette[Math.floor(rnd() * palette.length)]), 0.03, len, Math.min(0.44, D * 0.95), x, H - 0.05 - len, 0, 0.01);
    g.userData.noShadow = i % 2 === 1;
  }
}

function makeTallCabinet(ctx, { oven = false } = {}) {
  const { W, D, H, color } = ctx;
  if (!oven) { cabinet(ctx, { w: W, h: H, d: D, color, doors: 1, handles: 'bar', plinth: 0.1 }); groove(ctx, W - 0.02, 0.003, 0, H * 0.55, D / 2 + 0.001); return; }
  cabinet(ctx, { w: W, h: H, d: D, color, doors: 0, handles: 'none', plinth: 0.1 });
  const front = D / 2 + 0.002;
  // an oven at eye height, a microwave above, drawers below
  box(ctx, ctx.material('glass', '#15171a'), W - 0.04, 0.56, 0.01, 0, 0.82, front);
  box(ctx, ctx.material('matte', '#111214'), W - 0.04, 0.56, 0.004, 0, 0.82, front - 0.004);
  barHandle(ctx, W * 0.7, 0, 1.33, front + 0.015);
  box(ctx, ctx.material('glass', '#15171a'), W - 0.04, 0.38, 0.01, 0, 1.42, front);
  box(ctx, ctx.material('matte', '#111214'), W - 0.04, 0.38, 0.004, 0, 1.42, front - 0.004);
  for (const y of [0.42, 0.62]) { groove(ctx, W - 0.02, 0.003, 0, y, front); barHandle(ctx, W * 0.5, 0, y + 0.12, front + 0.012); }
  groove(ctx, W - 0.02, 0.003, 0, 1.84, front);
}

function makeRangeHood(ctx) {
  const { W, D, H, color, ceiling } = ctx;
  const steel = ctx.material('metal', color);
  box(ctx, steel, W, 0.06, D, 0, 0, 0, 0.005);
  const lip = box(ctx, ctx.material('matte', '#2a2b2e'), W - 0.06, 0.004, D - 0.06, 0, -0.002, 0);
  lip.userData.noShadow = true;
  // the chimney up to the ceiling
  const elev = (ctx.item.elev || 0) * CM;
  const chimney = Math.max(H - 0.06, ceiling - elev - 0.06);
  box(ctx, steel, Math.min(0.3, W * 0.35), chimney, Math.min(0.25, D * 0.5), 0, 0.06, -D / 2 + Math.min(0.25, D * 0.5) / 2);
}

function makeWalkInShower(ctx) {
  const { W, D, H, color } = ctx;
  box(ctx, ctx.material('stone', '#d9d7d2'), W, 0.02, D, 0, 0, 0);
  box(ctx, ctx.material('metal', '#8d9197'), W * 0.6, 0.004, 0.06, 0, 0.02, -D / 2 + 0.1);
  // one glass pane from floor to top along the front half, with a stay to the wall
  const glass = ctx.material('glass', color);
  const pw = W * 0.6;
  const pane = box(ctx, glass, pw, H - 0.02, 0.008, -W / 2 + pw / 2, 0.02, D / 2 - 0.004);
  pane.userData.noShadow = true;
  const black = ctx.material('metal', '#1d1d1f');
  box(ctx, black, pw, 0.015, 0.015, -W / 2 + pw / 2, 0.02, D / 2 - 0.004);
  box(ctx, black, 0.015, 0.015, D, -W / 2 + pw, H - 0.1, 0);
  // a rain shower and a hand shower on the back wall
  cylinder(ctx, black, 0.012, 0.012, 1.1, W / 4, 1.0, -D / 2 + 0.04, 10);
  cylinder(ctx, black, 0.15, 0.15, 0.01, W / 4, Math.min(2.1, H - 0.04), -D / 2 + 0.25, 32);
  box(ctx, black, 0.015, 0.015, 0.22, W / 4, Math.min(2.11, H - 0.03), -D / 2 + 0.14);
}

function makeDoubleWashbasin(ctx) {
  const { W, D, H, color } = ctx;
  cabinet(ctx, { w: W - 0.04, h: H - 0.36, d: D - 0.04, y: 0.3, z: -0.02, color: '#cbb59a', drawers: 2, handles: 'bar', finish: 'wood' });
  const ceramic = ctx.material('ceramic', color);
  box(ctx, ctx.material('stone', '#e9e6e1'), W, 0.04, D, 0, H - 0.04, 0, 0.005);
  const steel = ctx.material('metal', '#c9ccd1');
  for (const sx of [-1, 1]) {
    const bowl = cylinder(ctx, ceramic, Math.min(0.2, W * 0.15), Math.min(0.17, W * 0.13), 0.13, sx * W / 4, H, 0.04, 32);
    bowl.scale.z = 0.8;
    cylinder(ctx, steel, 0.012, 0.014, 0.24, sx * W / 4, H, -D / 2 + 0.06, 14);
    box(ctx, steel, 0.02, 0.02, 0.12, sx * W / 4, H + 0.22, -D / 2 + 0.11, 0.008);
  }
}

function makeMirrorCabinet(ctx) {
  const { W, D, H, color } = ctx;
  box(ctx, ctx.material('lacquer', color), W, H, D, 0, 0, 0, 0.005);
  const doors = W > 0.7 ? 2 : 1;
  for (let i = 0; i < doors; i++) {
    const dw = W / doors;
    const m = box(ctx, ctx.material('mirror', '#d6dde0'), dw - 0.008, H - 0.01, 0.004, -W / 2 + dw * (i + 0.5), 0.005, D / 2 + 0.002);
    m.userData.noShadow = true;
  }
  const light = box(ctx, ctx.material('glow', '#fff3df'), W - 0.04, 0.012, 0.02, 0, -0.012, D / 2 - 0.02);
  light.userData.noShadow = true;
}

function makeTowelRadiator(ctx) {
  const { W, D, H, color } = ctx;
  const mat = ctx.material('lacquer', color);
  const depth = Math.max(0.03, D);
  for (const sx of [-1, 1]) { box(ctx, mat, 0.03, H, depth, sx * (W / 2 - 0.015), 0, 0, 0.01); }
  const bars = Math.max(4, Math.round(H / 0.06));
  const bar = ctx.sharedGeometry('towelBar', () => new THREE.CylinderGeometry(0.011, 0.011, 1, 10));
  for (let i = 0; i < bars; i++) {
    if (i % 6 === 5) { continue; }
    const m = mesh(ctx, bar, mat, 0, 0.03 + (H - 0.06) * i / (bars - 1), 0);
    m.rotation.z = Math.PI / 2;
    m.scale.y = W - 0.03;
    m.userData.noShadow = true;
  }
  box(ctx, ctx.material('fabric', '#e9e2d6'), W * 0.7, H * 0.35, 0.02, 0, H * 0.3, depth / 2 + 0.012, 0.008);
}

function makeBidet(ctx) {
  const { W, D, H, color } = ctx;
  const ceramic = ctx.material('ceramic', color);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.42, 1, 32), ceramic);
  bowl.scale.set(W, H, D - 0.06);
  bowl.position.set(0, H / 2, 0.03);
  ctx.group.add(bowl);
  box(ctx, ceramic, W * 0.9, H, 0.08, 0, 0, -D / 2 + 0.04, 0.02);
  cylinder(ctx, ctx.material('metal', '#c9ccd1'), 0.012, 0.014, 0.08, 0, H, -D / 2 + 0.05, 12);
}

function makeDryer(ctx) {
  const { W, D, H, color } = ctx;
  box(ctx, ctx.material('lacquer', color), W, H, D, 0, 0, 0, 0.02);
  box(ctx, ctx.material('matte', '#d9dadc'), W - 0.04, 0.1, 0.004, 0, H - 0.12, D / 2 + 0.002);
  const r = Math.min(W, H) * 0.3;
  const door = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.03, 40), ctx.material('lacquer', shade(color, -0.04)));
  door.rotation.x = Math.PI / 2;
  door.position.set(0, H * 0.45, D / 2 + 0.015);
  ctx.group.add(door);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.75, 0.01, 8, 40), ctx.material('metal', '#9da1a7'));
  ring.position.set(0, H * 0.45, D / 2 + 0.031);
  ctx.group.add(ring);
  box(ctx, ctx.material('matte', '#c9cbcf'), W - 0.1, 0.05, 0.004, 0, 0.05, D / 2 + 0.002);
  knob(ctx, W / 2 - 0.08, H - 0.07, D / 2 + 0.008);
}

function makeDeskCorner(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  const depth = Math.min(0.8, D * 0.5, W * 0.5);
  // along the back and down the right side
  box(ctx, wood, W, 0.03, depth, 0, H - 0.03, -D / 2 + depth / 2, 0.006);
  box(ctx, wood, depth, 0.03, D - depth, W / 2 - depth / 2, H - 0.03, depth / 2, 0.006);
  const metal = ctx.material('metal', '#2f3033');
  for (const [x, z] of [[-W / 2 + 0.05, -D / 2 + 0.05], [-W / 2 + 0.05, -D / 2 + depth - 0.05], [W / 2 - 0.05, -D / 2 + 0.05], [W / 2 - 0.05, D / 2 - 0.05], [W / 2 - depth + 0.05, D / 2 - 0.05]]) {
    box(ctx, metal, 0.04, H - 0.03, 0.04, x, 0, z);
  }
  cabinet(ctx, { w: 0.4, h: H - 0.08, d: depth * 0.8, x: -W / 2 + 0.3, z: -D / 2 + depth * 0.45, color: '#e8e4dc', drawers: 3, handles: 'knob' });
}

function makeDrawerUnit(ctx) {
  const { W, D, H, color } = ctx;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const wheel = new THREE.Mesh(ctx.sharedGeometry('wheel', () => new THREE.SphereGeometry(0.025, 10, 8)), ctx.material('matte', '#111'));
    wheel.position.set(sx * (W / 2 - 0.04), 0.025, sz * (D / 2 - 0.04));
    ctx.group.add(wheel);
  }
  cabinet(ctx, { w: W, h: H - 0.05, d: D, y: 0.05, color, drawers: 3, handles: 'bar' });
}

function makeMonitor(ctx) {
  const { W, H } = ctx;
  const black = ctx.material('matte', '#1d1d1f');
  const panelH = Math.min(H - 0.08, W * 0.6);
  const y0 = H - panelH;
  box(ctx, black, W, panelH, 0.025, 0, y0, -0.02, 0.006);
  const screen = box(ctx, ctx.material('screen', '#22344f'), W - 0.016, panelH - 0.03, 0.002, 0, y0 + 0.02, -0.006);
  screen.userData.noShadow = true;
  const metal = ctx.material('metal', '#9a9ea4');
  box(ctx, metal, 0.04, y0 + 0.1, 0.02, 0, 0, -0.045);
  box(ctx, metal, Math.min(0.24, W * 0.4), 0.01, 0.16, 0, 0, -0.01, 0.004);
  // a keyboard in front
  box(ctx, ctx.material('lacquer', '#2f3033'), Math.min(0.44, W * 0.75), 0.015, 0.13, 0, 0, 0.22, 0.004);
}

function makeCurtain(ctx) {
  const { W, D, H, color, ceiling } = ctx;
  const elev = (ctx.item.elev || 0) * CM;
  const len = Math.max(0.3, Math.min(H, ceiling - elev - 0.05));
  const fabric = ctx.material('fabric', color);
  // folds: rounded strips along the width, pulled to both sides
  const folds = Math.max(6, Math.round(W / 0.09));
  const depth = Math.max(0.04, Math.min(0.12, D));
  for (let i = 0; i < folds; i++) {
    const x = -W / 2 + (W / folds) * (i + 0.5);
    const strip = box(ctx, fabric, W / folds * 1.05, len, depth * 0.55, x, 0, (i % 2 ? 1 : -1) * depth * 0.2, 0.012);
    strip.userData.noShadow = i % 2 === 1;
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, W + 0.12, 10), ctx.material('metal', '#2f3033'));
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, len + 0.03, 0);
  ctx.group.add(rod);
}

function makeWallShelf(ctx) {
  const { W, D, H, color, rnd } = ctx;
  const t = Math.max(0.02, Math.min(0.05, H));
  box(ctx, ctx.material('wood', color), W, t, D, 0, 0, 0, 0.004);
  const palette = ['#7d4e3a', '#355c7d', '#c9a227', '#6b705c', '#b5838d', '#3d405b', '#d8d2c4'];
  let x = -W / 2 + 0.04;
  const books = Math.max(2, Math.round(W * 6));
  for (let i = 0; i < books && x < W * 0.1; i++) {
    const bw = 0.02 + rnd() * 0.025, bh = 0.16 + rnd() * 0.08;
    box(ctx, ctx.material('matte', palette[Math.floor(rnd() * palette.length)]), bw, bh, D * 0.8, x + bw / 2, t, 0).userData.noShadow = true;
    x += bw + 0.002;
  }
  cylinder(ctx, ctx.material('ceramic', '#f2efe9'), 0.05, 0.04, 0.12, W * 0.3, t, 0, 16);
  const leaf = new THREE.Mesh(ctx.sharedGeometry('foliage', () => new THREE.IcosahedronGeometry(1, 1)), ctx.material('leaf', '#5f8a4f'));
  leaf.scale.set(0.09, 0.08, 0.09);
  leaf.position.set(W * 0.3, t + 0.18, 0);
  ctx.group.add(leaf);
}

function makeCeilingLamp(ctx) {
  const { W, H, color } = ctx;
  const r = Math.min(W, ctx.D) / 2;
  const disc = cylinder(ctx, ctx.material('lacquer', color), r, r * 0.9, H * 0.4, 0, H * 0.6, 0, 40);
  disc.userData.noShadow = true;
  const glow = cylinder(ctx, ctx.material('glow', '#fff3df'), r * 0.92, r * 0.92, 0.01, 0, H * 0.58, 0, 40);
  glow.userData.noShadow = true;
}

function makeFloorVase(ctx) {
  const { W, H, color, rnd } = ctx;
  const r = W / 2;
  const points = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const radius = r * (0.55 + 0.45 * Math.sin(Math.PI * (0.15 + t * 0.85))) * (t > 0.9 ? 0.75 : 1);
    points.push(new THREE.Vector2(Math.max(0.01, radius), t * H * 0.7));
  }
  const vase = new THREE.Mesh(new THREE.LatheGeometry(points, 32), ctx.material('ceramic', color));
  ctx.group.add(vase);
  // dried grass
  const stem = ctx.material('matte', '#c9b58f');
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, H * 0.55, 5), stem);
    const a = rnd() * Math.PI * 2;
    s.position.set(Math.cos(a) * r * 0.2, H * 0.7 + H * 0.2, Math.sin(a) * r * 0.2);
    s.rotation.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
    s.userData.noShadow = true;
    ctx.group.add(s);
  }
}

function makeCoatRack(ctx) {
  const { W, H, color } = ctx;
  const metal = ctx.material('metal', color);
  cylinder(ctx, metal, W * 0.3, W * 0.35, 0.03, 0, 0, 0, 24);
  cylinder(ctx, metal, 0.015, 0.015, H - 0.03, 0, 0.03, 0, 10);
  const palette = ['#5f6f52', '#2f3033', '#a9917a'];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const hook = box(ctx, metal, 0.012, 0.012, 0.16, Math.sin(a) * 0.07, H - 0.12 - (i % 2) * 0.1, Math.cos(a) * 0.07);
    hook.rotation.y = a;
    hook.rotation.x = -0.5;
    if (i < 3) {
      const coat = box(ctx, ctx.material('fabric', palette[i]), 0.34, 0.85, 0.12, Math.sin(a) * 0.15, H - 1.05, Math.cos(a) * 0.15, 0.04);
      coat.rotation.y = a;
    }
  }
}

function makeShoeCabinet(ctx) {
  const { W, D, H, color } = ctx;
  const flaps = Math.max(2, Math.round(H / 0.33));
  cabinet(ctx, { w: W, h: H, d: D, color, drawers: flaps, handles: 'none', plinth: 0.04 });
  const front = D / 2 + 0.002;
  for (let i = 0; i < flaps; i++) { box(ctx, ctx.material('metal', '#b8bcc2'), Math.min(0.16, W * 0.2), 0.012, 0.012, 0, 0.04 + (H - 0.04) * (i + 1) / flaps - 0.05, front + 0.006); }
}

function makeUmbrellaStand(ctx) {
  const { W, H, color } = ctx;
  cylinder(ctx, ctx.material('metal', color), W / 2, W / 2 * 0.9, H, 0, 0, 0, 24);
  const colors = ['#1d1d1f', '#355c7d', '#a4553b'];
  colors.forEach((c, i) => {
    const u = cylinder(ctx, ctx.material('fabric', c), 0.025, 0.012, 0.8, (i - 1) * 0.04, 0.05, (i % 2) * 0.03, 10);
    u.rotation.z = (i - 1) * 0.08;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 16, Math.PI), ctx.material('wood', '#5b4330'));
    handle.position.set((i - 1) * 0.04 + 0.035, 0.87, (i % 2) * 0.03);
    handle.rotation.z = Math.PI;
    ctx.group.add(handle);
  });
}

function makeHallBench(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  box(ctx, wood, W, 0.04, D, 0, H - 0.04, 0, 0.006);
  box(ctx, wood, W - 0.06, 0.02, D - 0.04, 0, 0.12, 0);
  const metal = ctx.material('metal', '#2f3033');
  for (const sx of [-1, 1]) { box(ctx, metal, 0.03, H - 0.04, D - 0.04, sx * (W / 2 - 0.03), 0, 0); }
  cushion(ctx, ctx.material('fabric', '#d9d2c5'), W * 0.6, 0.05, D - 0.06, -W * 0.15, H, 0);
  const shoes = ['#2f3033', '#8b6b4a', '#d9d9d9'];
  shoes.forEach((c, i) => { box(ctx, ctx.material('matte', c), 0.1, 0.08, 0.27, -W / 2 + 0.15 + i * 0.22, 0.14, 0, 0.03); });
}

function makeGardenTable(ctx) {
  const { W, D, H, color } = ctx;
  const teak = ctx.material('wood', '#b08a5f');
  const slats = Math.max(5, Math.round(D / 0.09));
  for (let i = 0; i < slats; i++) { box(ctx, teak, W, 0.025, D / slats - 0.008, 0, H - 0.025, -D / 2 + (D / slats) * (i + 0.5), 0.004); }
  const metal = ctx.material('metal', color);
  fourLegs(ctx, metal, W, D, H - 0.025, 0.06, 0.02);
}

function makeGardenChair(ctx) {
  const { W, D, H, color } = ctx;
  const metal = ctx.material('metal', color);
  const seatY = Math.min(0.45, H * 0.53);
  fourLegs(ctx, metal, W, D, seatY, 0.04, 0.013);
  const teak = ctx.material('wood', '#b08a5f');
  for (let i = 0; i < 4; i++) { box(ctx, teak, W - 0.04, 0.02, (D - 0.06) / 4 - 0.008, 0, seatY, -D / 2 + 0.03 + ((D - 0.06) / 4) * (i + 0.5), 0.004); }
  for (let i = 0; i < 3; i++) {
    const slat = box(ctx, teak, W - 0.06, 0.07, 0.02, 0, seatY + 0.1 + i * 0.11, -D / 2 + 0.04, 0.004);
    slat.rotation.x = -0.12;
  }
  for (const sx of [-1, 1]) { box(ctx, metal, 0.02, H - seatY, 0.02, sx * (W / 2 - 0.04), seatY, -D / 2 + 0.04); }
}

function makeSunLounger(ctx) {
  const { W, D, H, color } = ctx;
  const wood = ctx.material('wood', color);
  for (const sx of [-1, 1]) { box(ctx, wood, 0.04, 0.08, D, sx * (W / 2 - 0.02), 0.15, 0, 0.006); }
  fourLegs(ctx, wood, W, D, 0.15, 0.05, 0.02);
  const flat = D * 0.65;
  box(ctx, ctx.material('fabric', '#e9e2d6'), W - 0.08, 0.06, flat, 0, 0.22, D / 2 - flat / 2, 0.025);
  const back = box(ctx, ctx.material('fabric', '#e9e2d6'), W - 0.08, 0.06, D - flat, 0, 0.3, -D / 2 + (D - flat) / 2 + 0.04, 0.025);
  back.rotation.x = 0.55;
  void H;
}

function makeParasol(ctx) {
  const { W, H, color } = ctx;
  const metal = ctx.material('metal', '#9a9ea4');
  box(ctx, ctx.material('stone', '#6b6f74'), 0.45, 0.08, 0.45, 0, 0, 0, 0.01);
  cylinder(ctx, metal, 0.02, 0.02, H - 0.1, 0, 0.08, 0, 12);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(W / 2, 0.45, 8, 1, true), ctx.material('fabric', color));
  canopy.material.side = THREE.DoubleSide;
  canopy.position.y = H - 0.25;
  ctx.group.add(canopy);
}

function makeGrill(ctx) {
  const { W, D, H, color } = ctx;
  const body = ctx.material('lacquer', color);
  cabinet(ctx, { w: W * 0.55, h: H * 0.75, d: D, color, doors: 2, handles: 'bar' });
  box(ctx, ctx.material('metal', '#c9ccd1'), W * 0.22, 0.03, D * 0.9, -W * 0.39, H * 0.75 - 0.03, 0);
  box(ctx, ctx.material('metal', '#c9ccd1'), W * 0.22, 0.03, D * 0.9, W * 0.39, H * 0.75 - 0.03, 0);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(D * 0.45, D * 0.45, W * 0.56, 24, 1, false, 0, Math.PI), body);
  lid.rotation.z = Math.PI / 2;
  lid.position.set(0, H * 0.75, 0);
  ctx.group.add(lid);
  barHandle(ctx, W * 0.35, 0, H * 0.75 + D * 0.2, D * 0.47);
}

function makePlanter(ctx) {
  const { W, D, H, color, rnd } = ctx;
  box(ctx, ctx.material('matte', color), W, H, D, 0, 0, 0, 0.01);
  box(ctx, ctx.material('matte', '#3b2f26'), W - 0.04, 0.01, D - 0.04, 0, H - 0.02, 0);
  const geo = ctx.sharedGeometry('foliage', () => new THREE.IcosahedronGeometry(1, 1));
  const greens = ['#5f8a4f', '#6f9a5c', '#4f7a43'];
  const count = Math.max(3, Math.round(W / 0.15));
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(geo, ctx.material('leaf', greens[i % 3]));
    const s = 0.1 + rnd() * 0.08;
    m.scale.set(s, s * 1.3, s);
    m.position.set(-W / 2 + 0.08 + (W - 0.16) * i / Math.max(1, count - 1), H + s * 0.8, (rnd() - 0.5) * (D - 0.15));
    ctx.group.add(m);
  }
}

function makeSpiralStairs(ctx) {
  const { W, D, H, color } = ctx;
  const r = Math.min(W, D) / 2;
  const metal = ctx.material('metal', '#2f3033');
  cylinder(ctx, metal, 0.05, 0.05, H, 0, 0, 0, 16);
  const steps = Math.max(8, Math.round(H / 0.19));
  const stepGeo = new THREE.CylinderGeometry(r, r, 0.04, 16, 1, false, 0, Math.PI * 2 / 13);
  const wood = ctx.material('wood', color);
  for (let i = 0; i < steps; i++) {
    const m = new THREE.Mesh(stepGeo, wood);
    m.position.y = (H / steps) * (i + 1) - 0.02;
    m.rotation.y = i * (Math.PI * 2 / 13);
    ctx.group.add(m);
    const a = i * (Math.PI * 2 / 13) + Math.PI / 13;
    const post = cylinder(ctx, metal, 0.01, 0.01, 0.9, Math.sin(a) * (r - 0.03), (H / steps) * (i + 1), Math.cos(a) * (r - 0.03), 8);
    post.userData.noShadow = true;
  }
}

function makeWoodStove(ctx) {
  const { W, D, H, color } = ctx;
  const body = ctx.material('lacquer', color);
  box(ctx, body, W, 0.12, D, 0, 0, 0, 0.01);
  box(ctx, body, W, H - 0.2, D, 0, 0.12, 0, 0.02);
  box(ctx, ctx.material('glass', '#1a1c20'), W * 0.66, (H - 0.2) * 0.45, 0.01, 0, 0.3, D / 2 + 0.002);
  const glow = box(ctx, ctx.material('glow', '#ff8a3d'), W * 0.4, 0.06, 0.02, 0, 0.33, D / 2 - 0.05, 0.01);
  glow.userData.noShadow = true;
  cylinder(ctx, body, 0.075, 0.075, 0.6, 0, H - 0.08, -D * 0.1, 20);
  box(ctx, ctx.material('stone', '#3a3b3e'), W + 0.3, 0.015, D + 0.4, 0, 0, 0.12);
}

const MAKERS = {
  sofa: makeSofa,
  sofaCorner: makeSofaCorner,
  armchair: makeArmchair,
  coffeeTable: makeCoffeeTable,
  sideTable: makeSideTable,
  tvUnit: makeTvUnit,
  tv: makeTv,
  bookshelf: ctx => makeBookshelf(ctx),
  sideboard: makeSideboard,
  fireplace: makeFireplace,
  piano: makePiano,
  diningTable: makeDiningTable,
  diningTableRound: makeDiningTableRound,
  chair: makeChair,
  barStool: makeBarStool,
  bench: makeBench,
  bedDouble: ctx => makeBed(ctx, true),
  bedSingle: ctx => makeBed(ctx, false),
  bunkBed: makeBunkBed,
  crib: makeCrib,
  nightstand: makeNightstand,
  wardrobe: makeWardrobe,
  dresser: makeDresser,
  kitchenCounter: ctx => makeKitchenCounter(ctx),
  kitchenIsland: ctx => makeKitchenCounter(ctx, { island: true }),
  wallCabinet: makeWallCabinet,
  fridge: makeFridge,
  stove: makeStove,
  sinkKitchen: makeSinkKitchen,
  dishwasher: makeDishwasher,
  toilet: makeToilet,
  washbasin: makeWashbasin,
  bathtub: makeBathtub,
  shower: makeShower,
  washingMachine: makeWashingMachine,
  desk: makeDesk,
  officeChair: makeOfficeChair,
  shelf: makeShelf,
  rug: ctx => makeRug(ctx, false),
  rugRound: ctx => makeRug(ctx, true),
  plant: makePlant,
  floorLamp: makeFloorLamp,
  pendantLamp: makePendantLamp,
  mirror: makeMirror,
  artwork: makeArtwork,
  stairs: makeStairs,
  column: makeColumn,
  radiator: makeRadiator,
  pouf: makePouf,
  beanBag: makeBeanBag,
  loungeChair: makeLoungeChair,
  chaiseLongue: makeChaiseLongue,
  consoleTable: makeConsoleTable,
  displayCabinet: makeDisplayCabinet,
  diningTableSquare: makeDiningTable,
  chairArm: makeChairArm,
  bedBoxspring: makeBedBoxspring,
  vanity: makeVanity,
  changingTable: makeChangingTable,
  toyBox: makeToyBox,
  clothesRail: makeClothesRail,
  tallCabinet: ctx => makeTallCabinet(ctx),
  ovenTower: ctx => makeTallCabinet(ctx, { oven: true }),
  rangeHood: makeRangeHood,
  walkInShower: makeWalkInShower,
  doubleWashbasin: makeDoubleWashbasin,
  mirrorCabinet: makeMirrorCabinet,
  towelRadiator: makeTowelRadiator,
  bidet: makeBidet,
  dryer: makeDryer,
  deskCorner: makeDeskCorner,
  drawerUnit: makeDrawerUnit,
  monitor: makeMonitor,
  curtain: makeCurtain,
  wallShelf: makeWallShelf,
  ceilingLamp: makeCeilingLamp,
  floorVase: makeFloorVase,
  coatRack: makeCoatRack,
  shoeCabinet: makeShoeCabinet,
  umbrellaStand: makeUmbrellaStand,
  hallBench: makeHallBench,
  gardenTable: makeGardenTable,
  gardenChair: makeGardenChair,
  sunLounger: makeSunLounger,
  parasol: makeParasol,
  grill: makeGrill,
  planter: makePlanter,
  spiralStairs: makeSpiralStairs,
  woodStove: makeWoodStove,
};

/** The kinds this file draws (the tests compare them with the catalog). */
export const KINDS = Object.keys(MAKERS);
