// Rooms that follow their walls. The centre lines of the walls form a graph; its faces are the areas the walls enclose. A room whose outline is the inside of
// such a face (the face shrunk by half the thickness of each wall) is BOUND to its walls: when the walls change, the store gives it the new inside of the
// same face (followWalls), so the floor never has to be dragged along. A room drawn freely (a zone in an open space, a balcony without walls) is left alone.
// Walls that enclose a new area without a room get one (autoRooms): drawing a wall across a room splits it into two.
//
//   wallFaces(plan)                → [{ loop, edges, walls (Set of ids), area, inner }]   bounded faces only (pure, cached per walls array)
//   followWalls(before, draft)     → changes draft.rooms in place; true when a room changed
//   autoRooms(before, draft, make) → adds rooms to draft for new enclosed faces; make(type, pts) builds one (model.newRoom)
//   fitRoom(plan, room)            → the inside of the face the room lies in, or null
//
// Pure functions, no DOM.
import * as M from './model.js';

const MERGE = 0.8;          // cm: points closer than this are one node
const MATCH = 4;            // cm: a room corner this close to the inside of a face is on it
const MIN_ROOM = 5000;      // cm² (0.5 m²): smaller faces are gaps between walls, not rooms

const cache = new WeakMap();

/** The bounded faces of the wall graph of a plan (cached per walls array: the store never changes a plan in place). */
export function wallFaces(plan) {
  const walls = plan?.walls || [];
  let faces = cache.get(walls);
  if (!faces) { faces = computeFaces(walls); cache.set(walls, faces); }
  return faces;
}

function computeFaces(walls) {
  const list = walls.filter(w => Array.isArray(w.a) && Array.isArray(w.b) && M.dist(w.a, w.b) >= 1);
  if (list.length < 3 || list.length > 2000) { return []; }

  // nodes: every end, every end lying on another wall, every crossing
  const nodes = [];
  const grid = new Map();
  const key = (x, y) => `${Math.floor(x / 4)},${Math.floor(y / 4)}`;
  function node(p) {
    const gx = Math.floor(p[0] / 4), gy = Math.floor(p[1] / 4);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of grid.get(`${gx + dx},${gy + dy}`) || []) { if (M.dist(nodes[i], p) < MERGE) { return i; } }
      }
    }
    nodes.push([p[0], p[1]]);
    const k = key(p[0], p[1]);
    if (!grid.has(k)) { grid.set(k, []); }
    grid.get(k).push(nodes.length - 1);
    return nodes.length - 1;
  }

  const cuts = list.map(() => [0, 1]);
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    for (let j = 0; j < list.length; j++) {
      if (i === j) { continue; }
      const o = list[j];
      for (const p of [o.a, o.b]) {
        const hit = M.projectOnSegment(p, w.a, w.b);
        if (hit.distance < MERGE && hit.t > 0 && hit.t < 1) { cuts[i].push(hit.t); }
      }
      if (j > i) {
        const t = crossing(w.a, w.b, o.a, o.b);
        if (t) { cuts[i].push(t[0]); cuts[j].push(t[1]); }
      }
    }
  }

  // edges: the pieces of the walls between their nodes; a piece two walls share keeps the thicker one
  const edges = new Map();
  list.forEach((w, i) => {
    const ts = [...new Set(cuts[i].map(t => Math.round(t * 1e6) / 1e6))].sort((x, y) => x - y);
    let prev = node(w.a);
    for (let k = 1; k < ts.length; k++) {
      const cur = node(k === ts.length - 1 ? w.b : M.lerp(w.a, w.b, ts[k]));
      if (cur !== prev) {
        const id = prev < cur ? `${prev}-${cur}` : `${cur}-${prev}`;
        const t = Math.max(1, w.t || 12);
        const old = edges.get(id);
        if (!old || old.t < t) { edges.set(id, { u: prev, v: cur, t, wall: w.id }); }
      }
      prev = cur;
    }
  });

  // drop the loose ends (a wall sticking out into a room bounds nothing)
  const adj = nodes.map(() => new Set());
  for (const [id, e] of edges) { adj[e.u].add(id); adj[e.v].add(id); }
  const stack = adj.map((s, i) => i).filter(i => adj[i].size === 1);
  while (stack.length) {
    const n = stack.pop();
    for (const id of [...adj[n]]) {
      const e = edges.get(id);
      edges.delete(id);
      const other = e.u === n ? e.v : e.u;
      adj[n].delete(id);
      adj[other].delete(id);
      if (adj[other].size === 1) { stack.push(other); }
    }
  }

  // half-edges sorted by angle around each node
  const out = nodes.map(() => []);
  for (const e of edges.values()) {
    out[e.u].push({ from: e.u, to: e.v, e, ang: angle(nodes[e.u], nodes[e.v]) });
    out[e.v].push({ from: e.v, to: e.u, e, ang: angle(nodes[e.v], nodes[e.u]) });
  }
  for (const l of out) { l.sort((x, y) => x.ang - y.ang); }
  const visited = new Set();
  const hkey = h => `${h.from}>${h.to}`;
  const faces = [];
  for (const l of out) {
    for (const start of l) {
      if (visited.has(hkey(start))) { continue; }
      const loop = [], edgeList = [];
      let h = start, guard = 0;
      while (h && !visited.has(hkey(h)) && guard++ < 10000) {
        visited.add(hkey(h));
        loop.push(nodes[h.from]);
        edgeList.push(h.e);
        // at the end node: the half-edge after the way back in the order of angles (the tightest turn keeps to one face)
        const around = out[h.to];
        const back = around.findIndex(x => x.to === h.from && x.e === h.e);
        h = around[(back + 1) % around.length];
      }
      if (loop.length < 3) { continue; }
      const area = M.signedArea(loop);
      // faces run counter-clockwise on the screen (negative signed area); the outside of each group of walls runs the other way
      if (area >= -1) { continue; }
      faces.push({ loop, edges: edgeList, walls: new Set(edgeList.map(e => e.wall)), area: -area, inner: null });
    }
  }
  for (const f of faces) { f.inner = insideOf(f); }
  return faces.filter(f => f.inner && M.polygonArea(f.inner) >= MIN_ROOM);
}

function angle(a, b) { return Math.atan2(b[1] - a[1], b[0] - a[0]); }

/** Where two segments cross inside both (not at their ends): [t along the first, t along the second], or null. */
function crossing(a1, a2, b1, b2) {
  const d = (a2[0] - a1[0]) * (b2[1] - b1[1]) - (a2[1] - a1[1]) * (b2[0] - b1[0]);
  if (Math.abs(d) < 1e-9) { return null; }
  const t = ((b1[0] - a1[0]) * (b2[1] - b1[1]) - (b1[1] - a1[1]) * (b2[0] - b1[0])) / d;
  const u = ((b1[0] - a1[0]) * (a2[1] - a1[1]) - (b1[1] - a1[1]) * (a2[0] - a1[0])) / d;
  const eps = 1e-6;
  return t > eps && t < 1 - eps && u > eps && u < 1 - eps ? [t, u] : null;
}

/** The inside of a face: every side moved inwards by half the thickness of its wall, the corners where the moved sides meet. */
function insideOf(face) {
  const { loop, edges } = face;
  const n = loop.length;
  // the inward normal of a counter-clockwise loop on the screen (y down) is (dy, −dx)
  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = loop[i], b = loop[(i + 1) % n];
    const len = M.dist(a, b);
    if (len < 1e-6) { return null; }
    const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const off = M.scale([d[1], -d[0]], edges[i].t / 2);
    lines.push({ a: M.add(a, off), b: M.add(b, off), d, half: edges[i].t / 2 });
  }
  const pts = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n], cur = lines[i];
    const cross = prev.d[0] * cur.d[1] - prev.d[1] * cur.d[0];
    const corner = loop[i];
    if (Math.abs(cross) < 1e-3) {
      // straight on: one point, or a step where the thickness changes
      const p1 = M.projectOnSegment(corner, M.sub(prev.a, M.scale(prev.d, 1e6)), M.add(prev.a, M.scale(prev.d, 1e6))).point;
      const p2 = M.projectOnSegment(corner, M.sub(cur.a, M.scale(cur.d, 1e6)), M.add(cur.a, M.scale(cur.d, 1e6))).point;
      if (prev.d[0] * cur.d[0] + prev.d[1] * cur.d[1] < 0) { return null; }
      pts.push(p1);
      if (M.dist(p1, p2) > 0.05) { pts.push(p2); }
      continue;
    }
    const q = M.lineIntersection(prev.a, prev.b, cur.a, cur.b);
    if (!q || M.dist(q, corner) > Math.max(prev.half, cur.half) * 6 + 5) {
      // a very sharp corner: cut it off
      pts.push(prev.b, cur.a);
      continue;
    }
    pts.push(q);
  }
  const clean = simplify(pts.map(M.roundPoint));
  if (clean.length < 3 || M.signedArea(clean) >= 0) { return null; }
  // the plan keeps rooms clockwise or not; keep the direction of the walls' face (counter-clockwise): the 3D floor takes either
  return clean;
}

/** Without repeated corners and corners on a straight line. */
function simplify(pts) {
  let list = pts.filter((p, i) => M.dist(p, pts[(i + 1) % pts.length]) > 0.3);
  let changed = true;
  while (changed && list.length > 3) {
    changed = false;
    for (let i = 0; i < list.length; i++) {
      const a = list[(i - 1 + list.length) % list.length], b = list[i], c = list[(i + 1) % list.length];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cr) < 0.5 * Math.max(1, M.dist(a, c))) { list.splice(i, 1); changed = true; break; }
    }
  }
  return list;
}

/** The distance of a point to the outline of a polygon. */
function distToOutline(p, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) { best = Math.min(best, M.projectOnSegment(p, pts[i], pts[(i + 1) % pts.length]).distance); }
  return best;
}

/** Whether two outlines are the same shape (corners on the other's outline both ways, same area within 3 %). */
function sameOutline(a, b, tol = MATCH) {
  if (!a || !b || a.length < 3 || b.length < 3) { return false; }
  const areaA = M.polygonArea(a), areaB = M.polygonArea(b);
  if (Math.abs(areaA - areaB) > Math.max(areaA, areaB) * 0.03 + 200) { return false; }
  return a.every(p => distToOutline(p, b) <= tol) && b.every(p => distToOutline(p, a) <= tol);
}

/** The face a room is bound to (its outline is the inside of the face or, in older plans, its centre lines), or null. */
export function boundFace(plan, room) {
  if (!room || !Array.isArray(room.pts) || room.pts.length < 3) { return null; }
  const c = M.labelPoint(room.pts);
  for (const f of wallFaces(plan)) {
    if (!M.pointInPolygon(c, f.loop)) { continue; }
    if (sameOutline(room.pts, f.inner) || sameOutline(room.pts, f.loop)) { return f; }
  }
  return null;
}

/** The inside of the walls around the room (the smallest face its label point lies in), or null when no walls enclose it. */
export function fitRoom(plan, room) {
  if (!room || !Array.isArray(room.pts) || room.pts.length < 3) { return null; }
  const c = M.labelPoint(room.pts);
  const around = wallFaces(plan).filter(f => M.pointInPolygon(c, f.loop)).sort((x, y) => x.area - y.area);
  return around[0]?.inner || null;
}

function jaccard(a, b) {
  let common = 0;
  for (const x of a) { if (b.has(x)) { common++; } }
  return common / Math.max(1, a.size + b.size - common);
}

/** The face of the plan after a change that continues a face of the plan before: the most walls in common, preferring one that still holds the old label point. */
function successor(face, faces, hint) {
  let best = null, bestScore = 0.25;
  for (const f of faces) {
    const j = jaccard(face.walls, f.walls);
    if (j <= 0) { continue; }
    const score = j + (M.pointInPolygon(hint, f.loop) ? 0.5 : 0) - Math.min(0.3, Math.abs(f.area - face.area) / Math.max(f.area, face.area));
    if (score > bestScore) { best = f; bestScore = score; }
  }
  return best;
}

const sameWalls = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * After a change of the walls: every room that was bound to its walls before takes the inside of the same face now. When two bound rooms land in one face
 * (the wall between them was removed), the bigger one takes it and the other goes: the rooms are merged. Changes draft in place.
 */
export function followWalls(before, draft) {
  if (!before || !draft || sameWalls(before.walls, draft.walls)) { return false; }
  const oldFaces = wallFaces(before);
  if (!oldFaces.length) { return false; }
  const newFaces = wallFaces(draft);
  const claims = new Map();
  for (const room of draft.rooms) {
    const old = before.rooms.find(r => r.id === room.id);
    if (!old) { continue; }
    const face = boundFace(before, old);
    if (!face) { continue; }
    const next = successor(face, newFaces, M.labelPoint(old.pts));
    if (!next) { continue; }
    const area = M.polygonArea(old.pts);
    const prev = claims.get(next);
    if (!prev || prev.area < area) { claims.set(next, { room, area, merged: prev ? [...prev.merged, prev.room] : [] }); } else { prev.merged.push(room); }
  }
  let changed = false;
  const gone = new Set();
  for (const [face, claim] of claims) {
    for (const r of claim.merged) { gone.add(r); }
    if (sameOutline(claim.room.pts, face.inner, 0.2)) { continue; }
    claim.room.pts = face.inner.map(p => [...p]);
    changed = true;
  }
  if (gone.size) { draft.rooms = draft.rooms.filter(r => !gone.has(r)); changed = true; }
  return changed;
}

/**
 * After a change of the walls: a face that is new (no face before had the same walls) and holds no room gets one. When it lies in a room of before (a wall drawn
 * across a room), the new room takes that room's type, floor and walls. make(type, pts) builds a room. Changes draft in place.
 */
export function autoRooms(before, draft, make) {
  if (!before || !draft || sameWalls(before.walls, draft.walls)) { return []; }
  const oldFaces = wallFaces(before);
  const added = [];
  for (const f of wallFaces(draft)) {
    if (oldFaces.some(o => jaccard(o.walls, f.walls) >= 0.99 && Math.abs(o.area - f.area) < 1)) { continue; }
    const holds = draft.rooms.some(r => Array.isArray(r.pts) && r.pts.length >= 3 && (M.pointInPolygon(M.labelPoint(r.pts), f.loop) || M.pointInPolygon(M.labelPoint(f.inner), r.pts)));
    if (holds) { continue; }
    const at = M.labelPoint(f.inner);
    const parent = before.rooms.find(r => Array.isArray(r.pts) && r.pts.length >= 3 && M.pointInPolygon(at, r.pts));
    const room = make(parent?.type || 'other', f.inner);
    if (parent) {
      room.floor = parent.floor;
      room.wall = parent.wall;
      if (parent.finish) { room.finish = parent.finish; }
    }
    draft.rooms.push(room);
    added.push(room.id);
  }
  return added;
}
