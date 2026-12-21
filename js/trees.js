// Voxel Frontier - tree & vegetation feature generators.
// All functions take an accessor A = { get(x,y,z) -> state, set(x,y,z,state) } so they work both
// during world generation (writing across chunk borders) and at runtime (sapling growth).
(function (VF) {
'use strict';
const B = VF.B;
const S = VF.state;
const id = s => s & 1023;
const NATURAL = 1; // leaves meta bit: natural (can decay)

function canGrowInto(s) {
  const i = id(s);
  return i === 0 || VF.LEAVES[i] || (VF.REPLACEABLE[i] && !VF.FLUID[i]) || VF.BLOCKS[i].sapling || i === B.vine;
}
function log(A, x, y, z, wood, axis = 0) {
  if (canGrowInto(A.get(x, y, z)) || VF.BLOCKS[id(A.get(x, y, z))].isLog) A.set(x, y, z, S(B[wood + '_log'], axis));
}
function leaf(A, x, y, z, wood) {
  const s = A.get(x, y, z), i = id(s);
  if (i === 0 || (VF.REPLACEABLE[i] && !VF.FLUID[i] && !VF.LEAVES[i])) A.set(x, y, z, S(B[wood + '_leaves'], NATURAL));
}
function clearTrunk(A, x, y, z, h, w = 1) {
  for (let i = 0; i < h; i++) for (let dx = 0; dx < w; dx++) for (let dz = 0; dz < w; dz++) {
    if (!canGrowInto(A.get(x + dx, y + i, z + dz))) return false;
  }
  return true;
}
function soilBelow(A, x, y, z) {
  const b = id(A.get(x, y - 1, z));
  if (b === B.grass_block || b === B.farmland || b === B.podzol) A.set(x, y - 1, z, S(B.dirt));
}
function vineOn(A, rng, x, y, z, facing, len = 1) {
  // vine at (x,y,z) attached to block in direction `facing`
  for (let i = 0; i < len; i++) {
    if (id(A.get(x, y - i, z)) !== 0) break;
    A.set(x, y - i, z, S(B.vine, facing));
  }
}
const DIRS = [[0, -1, 0], [1, 0, 1], [0, 1, 2], [-1, 0, 3]]; // dx,dz,facing

// ---------------------------------------------------------------- tree types
function oakLike(A, rng, x, y, z, wood, hMin, hMax, opts = {}) {
  const h = rng.range(hMin, hMax);
  if (y + h + 2 > VF.WORLD_MAX_Y || !clearTrunk(A, x, y, z, h)) return false;
  const big = opts.wide ? 3 : 2;
  for (let dy = h - 3; dy <= h; dy++) {
    const rel = dy - h, r = rel >= -1 ? 1 : big;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r && (rng.next() < 0.5 || rel === 0)) continue;
      leaf(A, x + dx, y + dy, z + dz, wood);
      if (opts.vines && r >= 2 && (Math.abs(dx) === r || Math.abs(dz) === r) && rng.chance(0.25)) {
        const f = Math.abs(dx) === r ? (dx > 0 ? 3 : 1) : (dz > 0 ? 0 : 2);
        const vx = x + dx + (Math.abs(dx) === r ? Math.sign(dx) : 0), vz = z + dz + (Math.abs(dz) === r && Math.abs(dx) !== r ? Math.sign(dz) : 0);
        vineOn(A, rng, vx, y + dy, vz, f, rng.range(1, 4));
      }
    }
  }
  for (let i = 0; i < h; i++) log(A, x, y + i, z, wood);
  if (opts.trunkVines) for (let i = 1; i < h; i++) for (const [dx, dz, f] of DIRS) if (rng.chance(0.3)) vineOn(A, rng, x + dx, y + i, z + dz, (f + 2) % 4);
  soilBelow(A, x, y, z);
  return true;
}
function blob(A, x, y, z, wood, r) {
  for (let dy = -1; dy <= 1; dy++) {
    const rr = dy === 0 ? r : r - 1;
    for (let dx = -Math.ceil(rr); dx <= rr; dx++) for (let dz = -Math.ceil(rr); dz <= rr; dz++)
      if (dx * dx + dz * dz <= rr * rr + 0.5) leaf(A, x + dx, y + dy, z + dz, wood);
  }
}
function fancyOak(A, rng, x, y, z, wood = 'oak') {
  const h = rng.range(7, 12);
  if (y + h + 4 > VF.WORLD_MAX_Y || !clearTrunk(A, x, y, z, h)) return false;
  for (let i = 0; i < h; i++) log(A, x, y + i, z, wood);
  blob(A, x, y + h, z, wood, 2.5);
  blob(A, x, y + h + 1, z, wood, 1.6);
  const branches = rng.range(2, 4);
  for (let b = 0; b < branches; b++) {
    const by = y + rng.range(Math.floor(h * 0.45), h - 2);
    const ang = rng.next() * Math.PI * 2, len = rng.range(2, 4);
    let ex = x, ez = z, ey = by;
    for (let i = 1; i <= len; i++) {
      const bx = Math.round(x + Math.cos(ang) * i), bz = Math.round(z + Math.sin(ang) * i), byy = by + Math.floor(i / 2);
      const axis = Math.abs(Math.cos(ang)) > Math.abs(Math.sin(ang)) ? 1 : 2;
      log(A, bx, byy, bz, wood, axis); ex = bx; ez = bz; ey = byy;
    }
    blob(A, ex, ey + 1, ez, wood, 2.2);
  }
  soilBelow(A, x, y, z);
  return true;
}
function spruce(A, rng, x, y, z, wood = 'spruce') {
  const h = rng.range(6, 9);
  if (y + h + 2 > VF.WORLD_MAX_Y || !clearTrunk(A, x, y, z, h)) return false;
  const top = y + h;
  const bare = rng.range(1, 2);
  const maxR = rng.range(2, 3);
  let r = rng.range(0, 1), cur = 1, reset = 0;
  leaf(A, x, top, z, wood);
  for (let yy = top - 1; yy >= y + bare; yy--) {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (r > 0 && Math.abs(dx) === r && Math.abs(dz) === r) continue;
      leaf(A, x + dx, yy, z + dz, wood);
    }
    if (r >= cur) { r = reset; reset = 1; cur = Math.min(cur + 1, maxR); } else r++;
  }
  for (let i = 0; i < h; i++) log(A, x, y + i, z, wood);
  soilBelow(A, x, y, z);
  return true;
}
function pine(A, rng, x, y, z) {
  const h = rng.range(7, 11);
  if (y + h + 2 > VF.WORLD_MAX_Y || !clearTrunk(A, x, y, z, h)) return false;
  const top = y + h;
  leaf(A, x, top, z, 'spruce');
  const layers = rng.range(3, 4);
  for (let k = 1; k <= layers; k++) {
    const r = k === 1 ? 1 : (k % 2 === 0 ? 2 : 1);
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (r > 0 && Math.abs(dx) === r && Math.abs(dz) === r) continue;
      leaf(A, x + dx, top - k, z + dz, 'spruce');
    }
  }
  for (let i = 0; i < h; i++) log(A, x, y + i, z, 'spruce');
  soilBelow(A, x, y, z);
  return true;
}
function megaSpruce(A, rng, x, y, z) {
  const h = rng.range(14, 26);
  if (y + h + 3 > VF.WORLD_MAX_Y || !clearTrunk(A, x, y, z, h, 2)) return false;
  const top = y + h;
  const coneLen = Math.floor(h * rng.float(0.45, 0.65));
  for (let k = 0; k <= coneLen; k++) {
    const yy = top + 1 - k;
    const r = Math.min(4.2, 0.6 + k * 0.28 + (k % 3 === 0 ? 0 : 0.5));
    for (let dx = -5; dx <= 6; dx++) for (let dz = -5; dz <= 6; dz++) {
      const ddx = dx - 0.5, ddz = dz - 0.5;
      if (ddx * ddx + ddz * ddz <= r * r) leaf(A, x + dx, yy, z + dz, 'spruce');
    }
  }
  for (let i = 0; i < h; i++) for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) log(A, x + dx, y + i, z + dz, 'spruce');
  // podzol ring
  for (let dx = -3; dx <= 4; dx++) for (let dz = -3; dz <= 4; dz++) {
    if (rng.chance(0.3)) continue;
    for (let dy = 2; dy >= -3; dy--) {
      const b = id(A.get(x + dx, y + dy - 1, z + dz));
      if (b === B.grass_block || b === B.dirt) { A.set(x + dx, y + dy - 1, z + dz, S(B.podzol)); break; }
      if (b !== 0 && !VF.REPLACEABLE[b]) break;
    }
  }
  return true;
}
function darkOak(A, rng, x, y, z) {
  const h = rng.range(6, 9);
  if (y + h + 3 > VF.WORLD_MAX_Y || !clearTrunk(A, x, y, z, h, 2)) return false;
  for (let i = 0; i < h; i++) for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) log(A, x + dx, y + i, z + dz, 'dark_oak');
  const top = y + h;
  const layers = [[-2, 3.2], [-1, 4.2], [0, 3.8], [1, 2.6]];
  for (const [dy, r] of layers) {
    for (let dx = -5; dx <= 6; dx++) for (let dz = -5; dz <= 6; dz++) {
      const ddx = dx - 0.5, ddz = dz - 0.5, d = ddx * ddx + ddz * ddz;
      if (d <= r * r && !(d > (r - 1) * (r - 1) && rng.chance(0.25))) leaf(A, x + dx, top + dy, z + dz, 'dark_oak');
    }
  }
  // stubby branches
  for (let b = 0; b < rng.range(0, 3); b++) {
    const [dx, dz] = DIRS[rng.nextInt(4)];
    const bx = x + (dx > 0 ? 2 : dx < 0 ? -1 : rng.nextInt(2)), bz = z + (dz > 0 ? 2 : dz < 0 ? -1 : rng.nextInt(2));
    log(A, bx, top - 2, bz, 'dark_oak', dx !== 0 ? 1 : 2);
  }
  for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) soilBelow(A, x + dx, y, z + dz);
  return true;
}
function megaJungle(A, rng, x, y, z) {
  const h = rng.range(12, 28);
  if (y + h + 3 > VF.WORLD_MAX_Y || !clearTrunk(A, x, y, z, h, 2)) return false;
  for (let i = 0; i < h; i++) for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) log(A, x + dx, y + i, z + dz, 'jungle');
  const top = y + h;
  for (const [dy, r] of [[-1, 3.5], [0, 4.2], [1, 3.2], [2, 1.8]]) {
    for (let dx = -5; dx <= 6; dx++) for (let dz = -5; dz <= 6; dz++) {
      const ddx = dx - 0.5, ddz = dz - 0.5;
      if (ddx * ddx + ddz * ddz <= r * r) leaf(A, x + dx, top + dy, z + dz, 'jungle');
    }
  }
  // side branches
  for (let by = y + Math.floor(h / 2); by < top - 3; by += rng.range(2, 4)) {
    const ang = rng.next() * Math.PI * 2, len = rng.range(2, 4);
    let bx = x, bz = z;
    for (let i = 1; i <= len; i++) {
      bx = Math.round(x + 0.5 + Math.cos(ang) * (i + 1)); bz = Math.round(z + 0.5 + Math.sin(ang) * (i + 1));
      log(A, bx, by + (i >> 1), bz, 'jungle', Math.abs(Math.cos(ang)) > 0.7 ? 1 : 2);
    }
    blob(A, bx, by + (len >> 1) + 1, bz, 'jungle', 2.2);
  }
  // vines on trunk
  for (let i = 0; i < h; i++) {
    const sides = [[-1, 0, 1], [2, 0, 3], [0, -1, 2], [0, 2, 0], [-1, 1, 1], [2, 1, 3], [1, -1, 2], [1, 2, 0]];
    for (const [dx, dz, f] of sides) if (rng.chance(0.25)) { if (id(A.get(x + dx, y + i, z + dz)) === 0) A.set(x + dx, y + i, z + dz, S(B.vine, f)); }
  }
  for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) soilBelow(A, x + dx, y, z + dz);
  return true;
}
function jungleBush(A, rng, x, y, z) {
  if (!clearTrunk(A, x, y, z, 1)) return false;
  log(A, x, y, z, 'jungle');
  for (let dy = 0; dy <= 2; dy++) {
    const r = 2 - dy;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r && r > 0 && rng.chance(0.7)) continue;
      leaf(A, x + dx, y + dy, z + dz, 'jungle');
    }
  }
  return true;
}
function acacia(A, rng, x, y, z) {
  const h0 = rng.range(2, 4), bend = rng.range(1, 3), up = rng.range(1, 2);
  const [dx, dz] = DIRS[rng.nextInt(4)];
  if (y + h0 + bend + up + 3 > VF.WORLD_MAX_Y || !clearTrunk(A, x, y, z, h0)) return false;
  for (let i = 0; i < h0; i++) log(A, x, y + i, z, 'acacia');
  let cx = x, cy = y + h0 - 1, cz = z;
  for (let i = 0; i < bend; i++) { cx += dx; cz += dz; cy++; log(A, cx, cy, cz, 'acacia'); }
  for (let i = 0; i < up; i++) { cy++; log(A, cx, cy, cz, 'acacia'); }
  const canopy = (px, py, pz, R) => {
    for (let ddx = -R; ddx <= R; ddx++) for (let ddz = -R; ddz <= R; ddz++) {
      if (Math.abs(ddx) + Math.abs(ddz) > R + 1) continue;
      leaf(A, px + ddx, py, pz + ddz, 'acacia');
    }
    for (let ddx = -1; ddx <= 1; ddx++) for (let ddz = -1; ddz <= 1; ddz++) leaf(A, px + ddx, py + 1, pz + ddz, 'acacia');
  };
  canopy(cx, cy + 1, cz, 3);
  if (rng.chance(0.6)) { // second branch
    const [ex, ez] = DIRS[(DIRS.findIndex(d => d[0] === dx && d[1] === dz) + 2) % 4];
    let bx = x, by = y + h0 - 2, bz = z;
    const blen = rng.range(1, 2);
    for (let i = 0; i < blen; i++) { bx += ex; bz += ez; by++; log(A, bx, by, bz, 'acacia'); }
    log(A, bx, by + 1, bz, 'acacia');
    canopy(bx, by + 2, bz, 2);
  }
  soilBelow(A, x, y, z);
  return true;
}

const TREES = {
  oak: (A, r, x, y, z) => oakLike(A, r, x, y, z, 'oak', 4, 6),
  birch: (A, r, x, y, z) => oakLike(A, r, x, y, z, 'birch', 5, 7),
  fancy_oak: (A, r, x, y, z) => fancyOak(A, r, x, y, z),
  spruce: (A, r, x, y, z) => spruce(A, r, x, y, z),
  pine: (A, r, x, y, z) => pine(A, r, x, y, z),
  mega_spruce: megaSpruce,
  dark_oak: darkOak,
  jungle: (A, r, x, y, z) => oakLike(A, r, x, y, z, 'jungle', 4, 9, { trunkVines: true }),
  mega_jungle: megaJungle,
  jungle_bush: jungleBush,
  acacia,
  swamp_oak: (A, r, x, y, z) => oakLike(A, r, x, y, z, 'oak', 5, 7, { wide: true, vines: true }),
};

// sapling -> tree type
function growSapling(A, rng, x, y, z, wood) {
  const map = { oak: rng.chance(0.1) ? 'fancy_oak' : 'oak', birch: 'birch', spruce: 'spruce', jungle: 'jungle', acacia: 'acacia', dark_oak: 'dark_oak' };
  let type = map[wood];
  // 2x2 saplings for dark oak / big spruce / big jungle
  if (wood === 'dark_oak' || wood === 'spruce' || wood === 'jungle') {
    const sap = B[wood + '_sapling'];
    for (const [ox, oz] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      let ok = true;
      for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) if (id(A.get(x + ox + dx, y, z + oz + dz)) !== sap) ok = false;
      if (ok) {
        for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) A.set(x + ox + dx, y, z + oz + dz, 0);
        const t = wood === 'dark_oak' ? 'dark_oak' : wood === 'spruce' ? 'mega_spruce' : 'mega_jungle';
        if (TREES[t](A, rng, x + ox, y, z + oz)) return true;
        for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) A.set(x + ox + dx, y, z + oz + dz, S(sap));
        return false;
      }
    }
    if (wood === 'dark_oak') return false; // needs 2x2
  }
  A.set(x, y, z, 0);
  if (TREES[type](A, rng, x, y, z)) return true;
  A.set(x, y, z, S(B[wood + '_sapling']));
  return false;
}

VF.Trees = { TREES, growSapling, NATURAL_LEAF: NATURAL, canGrowInto };
})(globalThis.VF = globalThis.VF || {});
