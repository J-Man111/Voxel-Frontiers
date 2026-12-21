// Voxel Frontier - A* pathfinding for walking mobs (a simplified the classic rules).
// VF.Path.find(world, mob, tx, ty, tz) -> [[x, y, z], ...] block positions of the feet, start excluded, or null.
// Nodes are block cells; a mob stands in a cell when the cell (and the ones above it, for its height) has
// room and the block below is solid (or the cell is water). Moves: 8 directions, step up 1 (jump),
// drop down up to 3. Lava, fire, cactus, magma, and berry bushes are avoided; water costs more.
// A search stops after MAX_NODES; the node closest to the target is then used (partial path).
(function (VF) {
'use strict';
const id = s => s & 1023;
const MAX_NODES = 400;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
let DANGER = null;
function danger() {
  if (DANGER) return DANGER;
  DANGER = new Uint8Array(1024);
  for (const n of ['lava', 'fire', 'cactus', 'magma_block', 'sweet_berry_bush', 'campfire', 'powder_snow']) if (VF.B[n] !== undefined) DANGER[VF.B[n]] = 1;
  return DANGER;
}

// collision top of a block (0 = nothing to collide with, 1 = full, 1.5 = fence/wall)
function topOf(world, x, y, z, cache) {
  const k = ((x & 0xfff) * 4096 + (z & 0xfff)) * 512 + (y + 64);
  let v = cache.get(k);
  if (v !== undefined) return v;
  const s = world.getBlock(x, y, z), b = id(s);
  if (!b || !VF.SOLID[b]) v = VF.FLUID[b] ? -1 : 0; // -1 marks a fluid
  else {
    v = 0;
    for (const bx of VF.blockShapes(world, x, y, z, s, false)) if (bx[4] > v) v = bx[4];
  }
  cache.set(k, v);
  return v;
}

// can a mob of height h stand with its feet in cell (x,y,z)? returns the step cost (0 = no)
function standCost(world, x, y, z, h, cache, swimmer) {
  const D = danger();
  const fb = id(world.getBlock(x, y, z));
  if (D[fb]) return 0;
  const ft = topOf(world, x, y, z, cache);
  if (ft > 0.5) return 0; // a full block (or a fence) where the feet go
  const inWater = ft === -1 && fb === VF.B.water;
  if (ft === -1 && !inWater) return 0; // lava
  const need = Math.ceil(h + Math.max(0, ft));
  for (let i = 1; i < need; i++) {
    const t = topOf(world, x, y + i, z, cache);
    if (t > 0) return 0;
    if (D[id(world.getBlock(x, y + i, z))]) return 0;
  }
  if (inWater) return swimmer ? 1 : 4;
  if (ft > 0) return 1; // slab / carpet / snow layer to stand on
  const bt = topOf(world, x, y - 1, z, cache);
  if (bt < 0.9 || bt > 1.01) { // nothing (or a fence) to stand on
    if (bt === -1 && id(world.getBlock(x, y - 1, z)) === VF.B.water) return swimmer ? 1 : 5; // swimming at the surface
    return 0;
  }
  const below = id(world.getBlock(x, y - 1, z));
  if (D[below]) return 0;
  return 1;
}

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(n) {
    const a = this.a; a.push(n);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= n.f) break; a[i] = a[p]; i = p; }
    a[i] = n;
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i, mf = last.f;
        if (l < a.length && a[l].f < mf) { m = l; mf = a[l].f; }
        if (r < a.length && a[r].f < mf) m = r;
        if (m === i) break;
        a[i] = a[m]; i = m;
      }
      a[i] = last;
    }
    return top;
  }
}

function find(world, mob, tx, ty, tz) {
  const cache = new Map(), h = mob.h || 1.8, swimmer = !!(mob.def && (mob.def.swimmer || mob.def.aquatic));
  const sx = Math.floor(mob.x), sy = Math.floor(mob.y + 0.01), sz = Math.floor(mob.z);
  const gx = Math.floor(tx), gy = Math.floor(ty), gz = Math.floor(tz);
  const maxDrop = mob.def && mob.def.noFall ? 6 : 3 + (mob.def && mob.def.safeFall || 0);
  const key = (x, y, z) => ((x - sx + 512) * 1024 + (z - sz + 512)) * 512 + (y + 64);
  const H = (x, y, z) => { const dx = Math.abs(x - gx), dz = Math.abs(z - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz) + Math.abs(y - gy) * 1.2; };
  const start = { x: sx, y: sy, z: sz, g: 0, f: H(sx, sy, sz), p: null };
  const open = new Heap(), seen = new Map();
  open.push(start); seen.set(key(sx, sy, sz), start);
  let best = start, bestH = start.f, n = 0;
  while (open.size && n++ < MAX_NODES) {
    const c = open.pop();
    if (c.closed) continue;
    c.closed = true;
    const hc = H(c.x, c.y, c.z);
    if (hc < bestH) { bestH = hc; best = c; }
    if (c.x === gx && c.z === gz && Math.abs(c.y - gy) <= 1) { best = c; break; }
    const headroomUp = topOf(world, c.x, c.y + Math.ceil(h), c.z, cache) <= 0;
    for (const [dx, dz] of DIRS) {
      const nx = c.x + dx, nz = c.z + dz;
      if (!world.isReady(nx, nz)) continue;
      const diag = dx && dz;
      let ny = null, cost = 0;
      const k0 = standCost(world, nx, c.y, nz, h, cache, swimmer);
      if (k0) { ny = c.y; cost = k0; }
      else if (headroomUp && !diag && topOf(world, nx, c.y, nz, cache) <= 1.01) { // jump up one block
        const k1 = standCost(world, nx, c.y + 1, nz, h, cache, swimmer);
        if (k1) { ny = c.y + 1; cost = k1 + 0.5; }
      }
      if (ny === null) { // drop down: the column must be open at c.y first
        if (topOf(world, nx, c.y, nz, cache) > 0) continue;
        let ok = true;
        for (let i = 1; i < Math.ceil(h); i++) if (topOf(world, nx, c.y + i, nz, cache) > 0) { ok = false; break; }
        if (!ok) continue;
        for (let d = 1; d <= maxDrop; d++) {
          const t = topOf(world, nx, c.y - d, nz, cache);
          if (t > 0.5) break;
          const kd = standCost(world, nx, c.y - d, nz, h, cache, swimmer);
          if (kd) { ny = c.y - d; cost = kd + d * 0.3; break; }
          if (t === -1) break;
        }
        if (ny === null) continue;
      }
      if (diag) { // no corner cutting
        if (!standCost(world, c.x + dx, ny, c.z, h, cache, swimmer) && !standCost(world, c.x + dx, c.y, c.z, h, cache, swimmer)) continue;
        if (!standCost(world, c.x, ny, c.z + dz, h, cache, swimmer) && !standCost(world, c.x, c.y, c.z + dz, h, cache, swimmer)) continue;
        cost *= 1.414;
      }
      const k = key(nx, ny, nz), g = c.g + cost;
      let o = seen.get(k);
      if (o && (o.closed || o.g <= g)) continue;
      o = { x: nx, y: ny, z: nz, g, f: g + H(nx, ny, nz), p: c };
      seen.set(k, o); open.push(o);
    }
  }
  if (best === start) return null;
  const out = [];
  for (let c = best; c && c !== start; c = c.p) out.push([c.x, c.y, c.z]);
  return out.reverse();
}

// searches per game tick are limited (reset by the entity manager each tick)
const Path = { find, budget: 6, MAX_NODES };
VF.Path = Path;
})(globalThis.VF = globalThis.VF || {});
