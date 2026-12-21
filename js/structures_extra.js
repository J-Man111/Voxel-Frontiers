// Voxel Frontier - more Frontier structures: stronghold (concentric rings, star portal room), tide temple,
// hushed city (deep under mountains, hush + shriekers that call a deepwatcher), ruined portal.
// Uses the builder from structures.js (VF.StructKit) and registers into VF.STRUCTURE_TYPES.
(function (VF) {
'use strict';
const { st, FDX, FDZ, SEA } = VF.StructKit;

// ================================================================== stronghold
// A tree of pieces grown from a start room: corridors, chest corridors, stair drops, crossings, libraries, and
// exactly one portal room. Each piece has local axes: a = along its direction (0 = entrance wall, shared with
// the parent), o = sideways. A child carves its own doorway, so exits that could not be used stay walled.
function buildStronghold(gen, b, s, rng) {
  const surf = gen.height(s.x, s.z);
  const y0 = Math.max(-40, Math.min(rng.range(-24, 28), surf - 24));
  const BR = st('stone_bricks'), MO = st('mossy_stone_bricks'), CR = st('cracked_stone_bricks');
  const SB = () => { const r = rng.next(); return r < 0.15 ? MO : r < 0.3 ? CR : BR; };
  const boxes = [];
  const X = (e, a, o) => e.x + FDX[e.dir] * a + FDX[(e.dir + 1) & 3] * o;
  const Z = (e, a, o) => e.z + FDZ[e.dir] * a + FDZ[(e.dir + 1) & 3] * o;
  const set = (e, a, y, o, v) => b.set(X(e, a, o), e.y + y, Z(e, a, o), v);
  const boxOf = (e, L, hw, yLo, yHi) => {
    const xs = [X(e, 1, -hw), X(e, L - 1, hw)], zs = [Z(e, 1, -hw), Z(e, L - 1, hw)];
    return [Math.min(...xs), e.y + yLo, Math.min(...zs), Math.max(...xs), e.y + yHi, Math.max(...zs)];
  };
  const fits = bx => {
    if (Math.max(Math.abs(bx[0] - s.x), Math.abs(bx[3] - s.x), Math.abs(bx[2] - s.z), Math.abs(bx[5] - s.z)) > 76) return false;
    if (bx[1] < -58) return false;
    return !boxes.some(o => bx[0] <= o[3] && bx[3] >= o[0] && bx[1] <= o[4] && bx[4] >= o[1] && bx[2] <= o[5] && bx[5] >= o[2]);
  };
  // walls all around (floor y=-1, ceiling y=H), air inside
  const shell = (e, L, hw, H) => {
    for (let a = 0; a < L; a++) for (let o = -hw; o <= hw; o++) for (let y = -1; y <= H; y++) {
      const wall = a === 0 || a === L - 1 || o === -hw || o === hw || y === -1 || y === H;
      set(e, a, y, o, wall ? SB() : 0);
    }
  };
  // doorway in the entrance wall: a 3x3 opening, or a wooden door
  const doorway = e => {
    if (e.depth > 0 && rng.chance(0.25)) {
      for (let o = -1; o <= 1; o++) for (let y = 0; y <= 2; y++) set(e, 0, y, o, BR);
      set(e, 0, 0, 0, st('oak_door', e.dir)); set(e, 0, 1, 0, st('oak_door', e.dir | 8));
    } else for (let o = -1; o <= 1; o++) for (let y = 0; y <= 2; y++) set(e, 0, y, o, 0);
  };
  const wallTorch = (e, a, y, o, side) => set(e, a, y, o, st('torch', 1 + ((e.dir + (side < 0 ? 3 : 1)) & 3)));
  const exitAt = (e, a, o, turn, dy = 0) => ({ x: X(e, a, o), y: e.y + dy, z: Z(e, a, o), dir: (e.dir + turn) & 3, depth: e.depth + 1 });
  let portalPlaced = false, libraries = 0;

  const P = {
    corridor(e) {
      const L = rng.range(5, 9), bx = boxOf(e, L, 2, -1, 3);
      if (!fits(bx)) return null; boxes.push(bx);
      shell(e, L, 2, 3); doorway(e);
      for (let a = 1; a < L - 1; a++) for (let o = -1; o <= 1; o++) for (let y = 0; y <= 2; y++) if (rng.chance(0.03)) set(e, a, y, o, st('cobweb'));
      if (rng.chance(0.4)) wallTorch(e, L >> 1, 2, -1, -1);
      const out = [exitAt(e, L - 1, 0, 0)];
      if (rng.chance(0.3)) out.push(exitAt(e, L >> 1, -2, 3));
      if (rng.chance(0.3)) out.push(exitAt(e, L >> 1, 2, 1));
      return out;
    },
    chestCorridor(e) {
      const L = 7, bx = boxOf(e, L, 2, -1, 3);
      if (!fits(bx)) return null; boxes.push(bx);
      shell(e, L, 2, 3); doorway(e);
      set(e, 3, 0, -1, st('stone_brick_slab', 2)); // a little shelf with the chest on it
      b.chest(X(e, 3, -1), e.y + 1, Z(e, 3, -1), (e.dir + 1) & 3, 'stronghold_corridor');
      wallTorch(e, 5, 2, 1, 1);
      return [exitAt(e, L - 1, 0, 0)];
    },
    stairs(e) { // drops 5 blocks over its length
      const L = 8, bx = boxOf(e, L, 2, -7, 3);
      if (!fits(bx)) return null; boxes.push(bx);
      for (let a = 0; a < L; a++) {
        const f = -Math.max(0, Math.min(5, a - 1)); // floor level at this slice
        for (let o = -2; o <= 2; o++) for (let y = f - 1; y <= 3; y++) {
          const wall = a === 0 || a === L - 1 || Math.abs(o) === 2 || y === f - 1 || y === 3;
          set(e, a, y, o, wall ? SB() : 0);
        }
        if (a >= 2 && a <= 6 && f < 0) for (let o = -1; o <= 1; o++) set(e, a, f, o, st('stone_brick_stairs', (e.dir + 2) & 3));
      }
      // the last slice is lower: open the exit wall there
      for (let o = -1; o <= 1; o++) for (let y = 0; y <= 2; y++) set(e, 0, y, o, 0);
      return [exitAt(e, L - 1, 0, 0, -5)];
    },
    crossing(e, all) {
      const L = 11, hw = 5, H = 5, bx = boxOf(e, L, hw, -1, H);
      if (!fits(bx)) return null; boxes.push(bx);
      shell(e, L, hw, H); doorway(e);
      for (const a of [3, 7]) for (const o of [-3, 3]) { for (let y = 0; y < H; y++) set(e, a, y, o, BR); set(e, a + 1, 2, o, st('torch', 1 + ((e.dir + 2) & 3))); }
      if (rng.chance(0.25)) b.chest(X(e, 9, 4), e.y, Z(e, 9, 4), (e.dir + 3) & 3, 'stronghold_crossing');
      const out = [];
      if (all || rng.chance(0.7)) out.push(exitAt(e, L - 1, 0, 0));
      if (all || rng.chance(0.7)) out.push(exitAt(e, 5, -hw, 3));
      if (all || rng.chance(0.7)) out.push(exitAt(e, 5, hw, 1));
      return out;
    },
    library(e) {
      const L = 15, hw = 7, H = 6, bx = boxOf(e, L, hw, -1, H);
      if (!fits(bx)) return null; boxes.push(bx);
      shell(e, L, hw, H); doorway(e);
      const BS = st('bookshelf');
      for (let a = 1; a <= 13; a++) for (let y = 0; y <= 4; y++) { set(e, a, y, -6, BS); set(e, a, y, 6, BS); }
      for (let o = -6; o <= 6; o++) for (let y = 0; y <= 4; y++) set(e, 13, y, o, BS);
      for (const o of [-3, 3]) for (let a = 3; a <= 11; a++) if (a !== 7) for (let y = 0; y <= 2; y++) set(e, a, y, o, BS);
      for (let a = 1; a <= 12; a++) for (let o = -5; o <= 5; o++) for (let y = 3; y <= 5; y++) if (rng.chance(0.04)) set(e, a, y, o, st('cobweb'));
      b.chest(X(e, 12, 0), e.y, Z(e, 12, 0), (e.dir + 2) & 3, 'stronghold_library');
      wallTorch(e, 2, 3, -5, -1); wallTorch(e, 2, 3, 5, 1);
      libraries++;
      return [];
    },
    portal(e) {
      const L = 16, hw = 5, H = 7, bx = boxOf(e, L, hw, -1, H);
      if (!fits(bx)) return null; boxes.push(bx);
      shell(e, L, hw, H);
      for (let o = -1; o <= 1; o++) for (let y = 0; y <= 2; y++) set(e, 0, y, o, 0);
      // windows of iron bars
      for (const a of [3, 4, 11, 12]) for (const o of [-hw, hw]) for (let y = 2; y <= 3; y++) set(e, a, y, o, st('iron_bars'));
      // raised platform with a lava pool under the frame ring
      for (let a = 7; a <= 13; a++) for (let o = -3; o <= 3; o++) for (let y = 0; y <= 2; y++) set(e, a, y, o, SB());
      for (let a = 9; a <= 11; a++) for (let o = -1; o <= 1; o++) { set(e, a, 2, o, st('lava')); set(e, a, 1, o, BR); }
      // stairs up
      const SS = st('stone_brick_stairs', e.dir);
      for (let o = -1; o <= 1; o++) {
        set(e, 4, 0, o, SS);
        set(e, 5, 0, o, BR); set(e, 5, 1, o, SS);
        set(e, 6, 0, o, BR); set(e, 6, 1, o, BR); set(e, 6, 2, o, SS);
      }
      // 12 star portal frames facing the pool; each has an eye with a 10% chance
      const frame = (a, o, f) => set(e, a, 3, o, st('star_portal_frame', ((e.dir + f) & 3) | (rng.chance(0.1) ? 4 : 0)));
      for (let k = -1; k <= 1; k++) { frame(8, k, 0); frame(12, k, 2); frame(9 + k + 1, -2, 1); frame(9 + k + 1, 2, 3); }
      set(e, 5, 0, -3, st('spawner', 5)); // silverfish
      wallTorch(e, 2, 3, -4, -1); wallTorch(e, 2, 3, 4, 1); wallTorch(e, 14, 4, -4, -1); wallTorch(e, 14, 4, 4, 1);
      portalPlaced = true;
      return [];
    },
  };

  // grow the tree breadth-first from a start crossing centred on the start position
  const start = { x: s.x, y: y0, z: s.z - 5, dir: 2, depth: 0 };
  const queue = P.crossing(start, true) || [];
  queue.push({ x: s.x, y: y0, z: s.z - 5, dir: 0, depth: 1 }); // the start room's own doorway leads north too
  const sealed = [];
  let n = 0;
  while (queue.length && n < 48) {
    const e = queue.shift(); n++;
    let out = null;
    if (e.depth > 9) { sealed.push(e); continue; }
    if (!portalPlaced && e.depth >= 3 && rng.chance(0.3)) out = P.portal(e);
    if (!out) {
      const r = rng.next();
      const kind = r < 0.42 ? 'corridor' : r < 0.54 ? 'chestCorridor' : r < 0.66 ? 'stairs' : r < 0.9 ? 'crossing' : (libraries < 2 && e.depth >= 2 ? 'library' : 'corridor');
      out = P[kind](e);
      if (!out && kind !== 'corridor') out = P.corridor(e);
    }
    if (!out) { sealed.push(e); continue; }
    queue.push(...out);
  }
  sealed.push(...queue);
  // the portal room must exist: try every unused exit, deepest first
  sealed.sort((p, q) => q.depth - p.depth);
  for (const e of sealed) { if (portalPlaced) break; P.portal(e); }
  return true;
}

// ================================================================== tide temple
// Three stepped tiers of tidestone filled with water, a maze of rooms in the bottom tier, a gold core in the
// middle tier and a sponge room on top. Guardians and elder guardians are placed by the mob spawner.
const TIDE_TEMPLE_Y = 39;
function buildTideTemple(gen, b, s, rng) {
  const X = s.x, Z = s.z, y0 = TIDE_TEMPLE_Y;
  if (gen.height(X, Z) > y0 + 4) return false;
  const P = st('tidestone'), PB = st('tidestone_bricks'), DP = st('dark_tidestone'), SL = st('tide_lantern'), W = st('water');
  const tier = (half, yb, h) => {
    for (let dx = -half; dx <= half; dx++) for (let dz = -half; dz <= half; dz++) {
      const edge = Math.abs(dx) === half || Math.abs(dz) === half;
      for (let y = yb; y <= yb + h; y++) {
        let v;
        if (y === yb) v = PB;
        else if (y === yb + h) v = edge ? DP : PB;
        else if (edge) v = (y === yb + 1 || y === yb + h - 1) ? DP : ((dx + dz) % 6 === 0 && y === yb + 3 ? SL : P);
        else v = W;
        b.set(X + dx, y, Z + dz, v);
      }
    }
  };
  // foundation legs
  for (let dx = -28; dx <= 28; dx++) for (let dz = -28; dz <= 28; dz++)
    if ((Math.abs(dx) === 28 || Math.abs(dz) === 28) ? (dx + dz) % 2 === 0 : (dx % 7 === 0 && dz % 7 === 0)) b.fillDown(X + dx, y0 - 1, Z + dz, P);
  tier(28, y0, 7); tier(20, y0 + 7, 7); tier(12, y0 + 14, 6);
  // bottom tier: 3x3 rooms with doorways in the partition walls
  for (const c of [-9, 9]) for (let t = -27; t <= 27; t++) for (let y = y0 + 1; y <= y0 + 6; y++) {
    const open = [-18, 0, 18].some(m => Math.abs(t - m) <= 1) && y <= y0 + 4;
    const v = open ? W : PB;
    b.set(X + c, y, Z + t, v); b.set(X + t, y, Z + c, v);
  }
  for (const rx of [-18, 0, 18]) for (const rz of [-18, 0, 18]) b.set(X + rx, y0 + 6, Z + rz, SL);
  // entrance (south side)
  for (let dx = -3; dx <= 3; dx++) for (let y = y0 + 1; y <= y0 + 5; y++) b.set(X + dx, y, Z + 28, W);
  // holes up into the middle tier and the top tier
  for (let dx = -2; dx <= 1; dx++) for (let dz = 6; dz <= 8; dz++) b.set(X + dx, y0 + 7, Z + dz, W);
  for (let dx = 7; dx <= 9; dx++) for (let dz = 7; dz <= 9; dz++) b.set(X + dx, y0 + 14, Z + dz, W);
  // middle tier: pillars with lanterns, the gold core in dark tidestone
  for (const px of [-12, 12]) for (const pz of [-12, 12]) for (let y = y0 + 8; y <= y0 + 13; y++) b.set(X + px, y, Z + pz, y === y0 + 13 ? SL : P);
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) for (let y = y0 + 8; y <= y0 + 13; y++) {
    const wall = Math.abs(dx) === 5 || Math.abs(dz) === 5 || y === y0 + 13;
    b.set(X + dx, y, Z + dz, wall ? DP : W);
  }
  for (let dx = -1; dx <= 1; dx++) for (let y = y0 + 8; y <= y0 + 10; y++) b.set(X + dx, y, Z + 5, W);
  for (let dx = -1; dx <= 0; dx++) for (let dz = -1; dz <= 0; dz++) for (let y = y0 + 8; y <= y0 + 9; y++) b.set(X + dx, y, Z + dz, st('gold_block'));
  b.set(X, y0 + 12, Z, SL);
  // top tier: the sponge room
  for (let dx = -8; dx <= 8; dx++) for (let y = y0 + 15; y <= y0 + 19; y++) if (rng.chance(0.45)) b.set(X + dx, y, Z - 11, st('wet_sponge'));
  for (let dz = -8; dz <= 8; dz += 4) for (let y = y0 + 15; y <= y0 + 17; y++) if (rng.chance(0.5)) b.set(X - 11, y, Z + dz, st('wet_sponge'));
  b.set(X, y0 + 20, Z, SL);
  b.piece(X - 29, Z - 29, X + 29, Z + 29);
  return true;
}
// spawn points (guardians in the bottom rooms and the middle tier, elder guardians in the top and two far rooms)
function tide_templeMobs(s) {
  const y0 = TIDE_TEMPLE_Y, out = [];
  for (const rx of [-18, 0, 18]) for (const rz of [-18, 0, 18]) if (rx || rz) out.push(['guardian', s.x + rx + 0.5, y0 + 2, s.z + rz + 0.5]);
  for (const [dx, dz] of [[-12, 0], [12, 0], [0, -12], [0, 12]]) out.push(['guardian', s.x + dx + 0.5, y0 + 9, s.z + dz + 0.5]);
  out.push(['elder_guardian', s.x + 0.5, y0 + 16, s.z + 0.5], ['elder_guardian', s.x - 17.5, y0 + 2, s.z - 17.5], ['elder_guardian', s.x + 18.5, y0 + 2, s.z - 17.5]);
  return out;
}

// ================================================================== hushed city
// A dome-shaped cavern near the bottom of the world under mountains: darkslate-brick ruins around a great
// gateway, hush carpets, hush sensors and shriekers (meta 1: can summon the deepwatcher), wraith lanterns, chests.
const CITY_FLOOR = -51;
function buildHushedCity(gen, b, s, rng) {
  const X = s.x, Z = s.z, F = CITY_FLOOR, RX = 34, RZ = 26, HT = 18;
  const DB = st('darkslate_bricks'), CDB = st('cracked_darkslate_bricks'), DT = st('darkslate_tiles'), PD = st('polished_darkslate');
  const DS = st('darkslate'), SC = st('hush');
  const brick = () => rng.chance(0.15) ? CDB : DB;
  // cavern
  for (let dx = -RX; dx <= RX; dx++) for (let dz = -RZ; dz <= RZ; dz++) {
    const q = (dx / RX) ** 2 + (dz / RZ) ** 2;
    if (q > 1) continue;
    const top = F + Math.floor(HT * Math.sqrt(1 - q)) + 2;
    b.set(X + dx, F - 2, Z + dz, DS);
    const road = q < 0.7 && (Math.abs(dx) <= 1 || Math.abs(dz) <= 1);
    b.set(X + dx, F - 1, Z + dz, road ? DT : rng.chance(0.4) ? SC : DS);
    for (let y = F; y <= top; y++) b.set(X + dx, y, Z + dz, 0);
  }
  // the gateway in the middle (along x)
  for (let dx = -10; dx <= 10; dx++) for (let y = 0; y <= 14; y++) {
    if (Math.abs(dx) <= 7 && y <= 11) continue;
    for (let dz = -1; dz <= 1; dz++) b.set(X + dx, F + y, Z + dz, dz === 0 && Math.abs(dx) >= 8 ? PD : brick());
  }
  for (let dx = -7; dx <= 7; dx++) b.set(X + dx, F - 1, Z, PD);
  b.chest(X - 12, F, Z + 2, 2, 'hushed_city'); b.chest(X + 12, F, Z - 2, 0, 'hushed_city');
  // ruined houses on a ring, doors toward the middle
  for (let k = 0; k < 8; k++) {
    const ang = k / 8 * Math.PI * 2 + rng.float(-0.2, 0.2), r = rng.range(16, 20);
    const hx = X + Math.round(Math.cos(ang) * r * 1.25), hz = Z + Math.round(Math.sin(ang) * r * 0.85);
    const toC = Math.abs(hx - X) > Math.abs(hz - Z) ? (hx > X ? 3 : 1) : (hz > Z ? 0 : 2); // facing toward the middle
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
      for (let y = 0; y <= 4; y++) {
        if (!edge) { b.set(hx + dx, F + y, hz + dz, 0); continue; }
        b.set(hx + dx, F + y, hz + dz, rng.chance(y > 2 ? 0.25 : 0.08) ? 0 : brick());
      }
      if (rng.chance(0.8)) b.set(hx + dx, F + 5, hz + dz, st('darkslate_brick_slab'));
      if (!edge && rng.chance(0.3)) b.set(hx + dx, F - 1, hz + dz, SC);
    }
    const ddx = FDX[toC] * 3, ddz = FDZ[toC] * 3;
    b.set(hx + ddx, F, hz + ddz, 0); b.set(hx + ddx, F + 1, hz + ddz, 0);
    b.set(hx, F + 5, hz, DB); b.set(hx, F + 4, hz, st('wraith_lantern', 1));
    if (rng.chance(0.55)) b.chest(hx - FDX[toC] * 2, F, hz - FDZ[toC] * 2, toC, 'hushed_city');
  }
  // lantern posts by the roads
  for (const [px, pz] of [[-6, 3], [6, -3], [-14, 3], [14, -3], [3, -10], [-3, 10], [3, 18], [-3, -18]]) {
    if ((px / RX) ** 2 + (pz / RZ) ** 2 > 0.8) continue;
    b.set(X + px, F, Z + pz, PD); b.set(X + px, F + 1, Z + pz, PD); b.set(X + px, F + 2, Z + pz, st('wraith_lantern'));
  }
  // hush sensors and shriekers scattered on the floor
  for (let i = 0; i < 18; i++) {
    const ang = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * 0.85;
    const x = X + Math.round(Math.cos(ang) * r * RX), z = Z + Math.round(Math.sin(ang) * r * RZ);
    b.setIfAir(x, F, z, i < 11 ? st('hush_sensor') : st('hush_shrieker', 1));
    b.set(x, F - 1, z, SC);
  }
  return true;
}

// ================================================================== ruined portal
// A broken obsidian frame (some tearstone) on a splash of cinderstone, with a chest.
function buildRuinedPortal(gen, b, s, rng) {
  const cx = s.x, cz = s.z, h = gen.height(cx, cz);
  const alongZ = rng.chance(0.5), W = rng.chance(0.3) ? 6 : 4, H = rng.chance(0.3) ? 7 : 5;
  const y0 = h - (rng.chance(0.4) ? 1 : 0);
  const NR = st('cinderstone');
  for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) {
    const d = Math.hypot(dx, dz);
    if (d > 5.5 || rng.next() > 1.1 - d / 6) continue;
    const hy = gen.height(cx + dx, cz + dz) - 1;
    b.setIfSolid(cx + dx, hy, cz + dz, rng.chance(0.05) ? st('gold_block') : NR);
    if (rng.chance(0.06)) b.setIfAir(cx + dx, hy + 1, cz + dz, rng.chance(0.5) ? st('obsidian') : NR);
  }
  const fx = i => cx + (alongZ ? 0 : i - (W >> 1)), fz = i => cz + (alongZ ? i - (W >> 1) : 0);
  for (let i = 0; i < W; i++) {
    b.fillDown(fx(i), y0 - 1, fz(i), NR);
    for (let j = 0; j < H; j++) {
      const edge = i === 0 || i === W - 1 || j === 0 || j === H - 1;
      if (!edge) { b.set(fx(i), y0 + j, fz(i), 0); continue; }
      if (j > 0 && rng.chance(0.2)) continue; // missing pieces
      b.set(fx(i), y0 + j, fz(i), rng.chance(0.15) ? st('tearstone') : st('obsidian'));
    }
  }
  const sx = cx + (alongZ ? 2 : 0), sz = cz + (alongZ ? 0 : 2);
  b.chest(sx, gen.height(sx, sz), sz, alongZ ? 3 : 0, 'ruined_portal');
  b.piece(cx - 6, cz - 6, cx + 6, cz + 6);
  return true;
}

// ================================================================== registry
const T = VF.STRUCTURE_TYPES;
Object.assign(T, {
  stronghold:     { ring: true, salt: 0x5a0e3d, radius: 5, biomes: null, build: buildStronghold, underground: true, display: 'Stronghold' },
  tide_temple: { spacing: 32, sep: 5, salt: 10387313, radius: 3, biomes: ['deep_ocean', 'deep_lukewarm_ocean', 'deep_cold_ocean', 'deep_frozen_ocean'], build: buildTideTemple, display: 'Tide Temple' },
  hushed_city:   { spacing: 24, sep: 8, salt: 20083232, radius: 3, biomes: ['meadow', 'grove', 'snowy_slopes', 'jagged_peaks', 'frozen_peaks', 'stony_peaks', 'highwind_hills'], build: buildHushedCity, underground: true, display: 'Hushed City' },
  ruined_portal:  { spacing: 40, sep: 15, salt: 34222645, radius: 1, biomes: null, build: buildRuinedPortal, display: 'Ruined Portal' },
});
for (const k of ['tide_temple', 'hushed_city']) T[k].biomeSet = new Set(T[k].biomes.map(n => VF.BI[n]));
VF.StructExtra = { tide_templeMobs, TIDE_TEMPLE_Y, CITY_FLOOR };
})(globalThis.VF = globalThis.VF || {});
