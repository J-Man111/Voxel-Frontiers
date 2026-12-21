// Voxel Frontier - structures added with the 2026-12-10 terrain update: trail ruins (buried, suspicious gravel) and proving
// chambers (tuff and copper rooms deep underground, proving spawners, vaults), their loot and archaeology tables, and
// suspicious sand / gravel in desert pyramids, desert wells and ocean ruins.
// None of this appears in chunks generated before the update: wildgen.js gives those chunks the old structure table.
// Proving spawner / vault / brushing mechanics: provings.js.
(function (VF) {
'use strict';
const { st, FDX, FDZ } = VF.StructKit;
const T = VF.STRUCTURE_TYPES, BI = VF.BI, B = VF.B;
const ARCH = VF.WildGen.ARCH;

// ---------------------------------------------------------------- loot
Object.assign(VF.LOOT, {
  proving_halls_supply: { rolls: [3, 5], entries: [['arrow', 20, 4, 14], ['bread', 10, 1, 3], ['baked_potato', 10, 2, 4], ['glow_berries', 10, 2, 10], ['torch', 8, 3, 6],
    ['tuff', 6, 8, 16], ['honey_bottle', 4, 1, 2], ['emerald', 4, 1, 3], ['iron_ingot', 4, 1, 2], ['wind_charge', 3, 1, 3], ['potion', 2, 1, 1]] },
  proving_halls_corridor: { rolls: [1, 3], entries: [['iron_ingot', 3, 1, 2], ['bamboo', 5, 1, 3], ['arrow', 10, 2, 6], ['emerald', 2, 1, 2], ['honeycomb', 3, 1, 2], ['tuff', 6, 4, 8], ['iron_axe', 1, 1, 1, 'random'], ['wooden_axe', 2, 1, 1]] },
  // what a proving spawner drops when its wave is beaten (the classic rules: a key or consumables per player)
  proving_spawner_key: { rolls: [1, 1], entries: [['proving_key', 1, 1, 1]] },
  proving_spawner_consumables: { rolls: [1, 2], entries: [['cooked_chicken', 3, 1, 3], ['bread', 3, 1, 3], ['baked_potato', 2, 1, 3], ['arrow', 2, 4, 8], ['golden_carrot', 1, 1, 2], ['honey_bottle', 1, 1, 2], ['potion', 1, 1, 1], ['wind_charge', 2, 1, 3]] },
  // a vault, opened with a proving key
  proving_vault: { rolls: [1, 3], entries: [['emerald', 5, 2, 4], ['arrow', 4, 2, 8], ['iron_ingot', 4, 1, 2], ['honey_bottle', 4, 1, 2], ['wind_charge', 3, 4, 12], ['shield', 3, 1, 1],
    ['golden_carrot', 3, 1, 2], ['diamond', 2, 1, 2], ['emerald_block', 1, 1, 1], ['iron_axe', 3, 1, 1, { lv: [0, 10] }], ['crossbow', 2, 1, 1, { lv: [5, 20] }], ['diamond_axe', 1, 1, 1, { lv: [5, 15] }],
    ['diamond_chestplate', 1, 1, 1, { lv: [5, 15] }], ['book', 3, 1, 1, { only: ['sharpness', 'bane_of_crawlers', 'efficiency', 'bounty', 'gentle_hand', 'soft_landing', 'surge', 'loyalty', 'stormcall', 'harpooning', 'protection'] }],
    ['golden_apple', 2, 1, 1], ['ballast_core', 0.4, 1, 1], ['book', 1, 1, 1, { only: ['wind_burst', 'density', 'breach'] }]] },
  // trail ruins chest-free: everything is in suspicious gravel. Archaeology tables (one item per brushed block):
  arch_desert_pyramid: { rolls: [1, 1], entries: [['archer_pottery_sherd', 1, 1, 1], ['miner_pottery_sherd', 1, 1, 1], ['prize_pottery_sherd', 1, 1, 1], ['skull_pottery_sherd', 1, 1, 1], ['diamond', 1, 1, 1], ['tnt', 1, 1, 1], ['gunpowder', 1, 1, 1], ['emerald', 1, 1, 1]] },
  arch_desert_well: { rolls: [1, 1], entries: [['arms_up_pottery_sherd', 2, 1, 1], ['brewer_pottery_sherd', 2, 1, 1], ['brick', 1, 1, 1], ['emerald', 1, 1, 1], ['stick', 1, 1, 1], ['mushroom_stew', 1, 1, 1]] },
  arch_ocean_ruin_cold: { rolls: [1, 1], entries: [['blade_pottery_sherd', 1, 1, 1], ['explorer_pottery_sherd', 1, 1, 1], ['mourner_pottery_sherd', 1, 1, 1], ['plenty_pottery_sherd', 1, 1, 1], ['iron_axe', 1, 1, 1], ['emerald', 2, 1, 1], ['wheat', 2, 1, 1], ['wooden_hoe', 2, 1, 1], ['coal', 2, 1, 1], ['gold_nugget', 2, 1, 1]] },
  arch_ocean_ruin_warm: { rolls: [1, 1], entries: [['angler_pottery_sherd', 1, 1, 1], ['shelter_pottery_sherd', 1, 1, 1], ['snort_pottery_sherd', 1, 1, 1], ['iron_axe', 1, 1, 1], ['emerald', 2, 1, 1], ['wheat', 2, 1, 1], ['wooden_hoe', 2, 1, 1], ['coal', 2, 1, 1], ['gold_nugget', 2, 1, 1]] },
  arch_trail_ruins_common: { rolls: [1, 1], entries: [['emerald', 2, 1, 1], ['wheat', 2, 1, 1], ['wooden_hoe', 2, 1, 1], ['clay', 2, 1, 1], ['brick', 2, 1, 1], ['yellow_dye', 2, 1, 1], ['blue_dye', 2, 1, 1], ['light_blue_dye', 2, 1, 1],
    ['white_dye', 2, 1, 1], ['orange_dye', 2, 1, 1], ['red_candle', 2, 1, 1], ['green_candle', 2, 1, 1], ['purple_candle', 2, 1, 1], ['brown_candle', 2, 1, 1], ['magenta_stained_glass_pane', 1, 1, 1], ['pink_stained_glass_pane', 1, 1, 1],
    ['blue_stained_glass_pane', 1, 1, 1], ['light_blue_stained_glass_pane', 1, 1, 1], ['red_stained_glass_pane', 1, 1, 1], ['yellow_stained_glass_pane', 1, 1, 1], ['purple_stained_glass_pane', 1, 1, 1], ['spruce_hanging_sign', 1, 1, 1],
    ['oak_hanging_sign', 1, 1, 1], ['gold_nugget', 1, 1, 1], ['coal', 1, 1, 1], ['wheat_seeds', 1, 1, 1], ['beetroot_seeds', 1, 1, 1], ['dead_bush', 1, 1, 1], ['flower_pot', 1, 1, 1], ['string', 1, 1, 1], ['lead', 1, 1, 1]] },
  arch_trail_ruins_rare: { rolls: [1, 1], entries: [['burn_pottery_sherd', 1, 1, 1], ['danger_pottery_sherd', 1, 1, 1], ['friend_pottery_sherd', 1, 1, 1], ['heart_pottery_sherd', 1, 1, 1], ['heartbreak_pottery_sherd', 1, 1, 1],
    ['howl_pottery_sherd', 1, 1, 1], ['sheaf_pottery_sherd', 1, 1, 1], ['music_disc_mossway', 1, 1, 1], ['emerald', 1, 1, 1]] },
});
// a brushed suspicious block's item (missing items in a table fall through to the next roll)
VF.archLoot = (meta, seed) => {
  const t = 'arch_' + (ARCH[meta] || ARCH[0]);
  for (let k = 0; k < 8; k++) { const s = VF.rollLoot(t, seed + k * 7919).find(Boolean); if (s) return s; }
  return VF.makeStack('emerald');
};
const sus = (name, table) => st(name, ARCH.indexOf(table));

// ---------------------------------------------------------------- trail ruins
// Mostly buried: a cluster of terracotta / mud brick rooms and a tower, filled with dirt and gravel, the tops just showing.
function buildTrailRuins(gen, b, s, rng) {
  const X = s.x, Z = s.z, h = gen.height(X, Z);
  if (h < VF.SEA_LEVEL) return false;
  const Y = h - rng.range(7, 10); // room floors
  const WALL = ['terracotta', 'brown_terracotta', 'yellow_terracotta', 'light_gray_terracotta', 'red_terracotta', 'mud_bricks', 'mud_bricks', 'packed_mud', 'bricks', 'cobblestone'].filter(n => B[n] !== undefined);
  const wallBlock = () => st(rng.pick(WALL));
  const rooms = [];
  const n = rng.range(4, 7);
  for (let i = 0; i < n; i++) { // rooms laid along a rough street
    const ang = rng.float(0, Math.PI * 2), d = i === 0 ? 0 : rng.range(7, 16);
    rooms.push({ x: X + Math.round(Math.cos(ang) * d), z: Z + Math.round(Math.sin(ang) * d), w: rng.range(4, 7), d: rng.range(4, 7), hgt: i === 0 ? rng.range(11, 14) : rng.range(4, 7) });
  }
  let rare = 0;
  for (const r of rooms) {
    const x0 = r.x - (r.w >> 1), z0 = r.z - (r.d >> 1), x1 = x0 + r.w - 1, z1 = z0 + r.d - 1;
    const gh = gen.height(r.x, r.z);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      b.set(x, Y - 1, z, st(rng.chance(0.3) ? 'gravel' : rng.chance(0.5) ? 'mud_bricks' : 'packed_mud'));
      const top = Math.min(Y + r.hgt, gh + (edge ? rng.range(0, 2) : -1));
      for (let y = Y; y <= top; y++) {
        if (edge) { if (y < gh + 1 || rng.chance(0.6)) b.set(x, y, z, rng.chance(0.08) ? 0 : wallBlock()); continue; }
        // the inside is buried: gravel and dirt, with suspicious gravel near the floor
        const buried = y <= gh - 1;
        if (!buried) { b.set(x, y, z, 0); continue; }
        if (y <= Y + 2 && rng.chance(0.09)) { const isRare = rng.chance(0.1) && rare < 3; if (isRare) rare++; b.set(x, y, z, sus('suspicious_gravel', isRare ? 'trail_ruins_rare' : 'trail_ruins_common')); }
        else b.set(x, y, z, st(rng.chance(0.45) ? 'gravel' : rng.chance(0.5) ? 'dirt' : 'coarse_dirt'));
      }
    }
    // a doorway on one side, filled too
    const side = rng.nextInt(4), dx = r.x + FDX[side] * (r.w >> 1), dz = r.z + FDZ[side] * (r.d >> 1);
    for (let y = Y; y <= Y + 1; y++) b.set(dx, y, dz, st('gravel'));
    b.piece(x0, z0, x1, z1);
  }
  // a paved street between them, buried a little under the surface
  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1], c = rooms[i], L = Math.max(Math.abs(c.x - a.x), Math.abs(c.z - a.z));
    for (let k = 0; k <= L; k++) {
      const x = Math.round(a.x + (c.x - a.x) * k / L), z = Math.round(a.z + (c.z - a.z) * k / L);
      b.setIfSolid(x, Y - 1, z, st(rng.chance(0.5) ? 'mud_bricks' : 'gravel'));
      if (rng.chance(0.04)) b.setIfSolid(x, Y, z, sus('suspicious_gravel', 'trail_ruins_common'));
    }
  }
  b.tp = [X + 0.5, h + 1, Z + 0.5];
  return true;
}

// ---------------------------------------------------------------- proving halls
// Rooms on an 18-block grid from a central atrium, joined by corridors; tuff bricks, polished tuff and copper.
const TK = ['zombie', 'husk', 'skeleton', 'stray', 'spider', 'cave_spider', 'slime', 'silverfish', 'gustling', 'bogbones']; // proving spawner meta = index (provings.js)
VF.PROVING_MOBS = TK;
function buildProvingHalls(gen, b, s, rng) {
  const X = s.x, Z = s.z, Y = rng.range(-40, -22), CELL = 18;
  const surf = gen.height(X, Z);
  if (surf < Y + 30) return false;
  const TB = st('tuff_bricks'), PT = st('polished_tuff'), CT = st('chiseled_tuff'), CTB = st('chiseled_tuff_bricks'), CC = st('cut_copper'), WC = st('weathered_cut_copper');
  const OC = st('oxidized_cut_copper'), GR = st('copper_grate'), OG = st('oxidized_copper_grate'), BULB = st('lit_copper_bulb'), CHC = st('chiseled_copper');
  const wall = () => rng.chance(0.1) ? (rng.chance(0.5) ? GR : OG) : rng.chance(0.06) ? CTB : TB;
  // pick cells: a random tree from the atrium (0,0)
  const cells = new Map([['0,0', { gx: 0, gz: 0, kind: 'atrium' }]]), links = [];
  const want = rng.range(6, 10);
  for (let tries = 0; tries < 200 && cells.size < want; tries++) {
    const from = rng.pick([...cells.values()]), d = rng.nextInt(4), gx = from.gx + FDX[d], gz = from.gz + FDZ[d], k = gx + ',' + gz;
    if (cells.has(k) || Math.abs(gx) > 3 || Math.abs(gz) > 3) continue;
    cells.set(k, { gx, gz, kind: 'chamber' }); links.push([from, cells.get(k)]);
  }
  const box = (x0, y0, z0, x1, y1, z1, floor) => { // a hollow room: walls, floor, ceiling, air inside
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
      const shell = x === x0 || x === x1 || z === z0 || z === z1 || y === y0 || y === y1;
      b.set(x, y, z, !shell ? 0 : y === y0 ? floor(x, z) : y === y1 ? (rng.chance(0.04) ? BULB : TB) : wall());
    }
    b.piece(x0, z0, x1, z1);
  };
  // corridors first, so the rooms' walls cut doorways cleanly afterwards
  for (const [a, c] of links) {
    const ax = X + a.gx * CELL, az = Z + a.gz * CELL, cx = X + c.gx * CELL, cz = Z + c.gz * CELL, alongX = a.gz === c.gz;
    const lo = alongX ? Math.min(ax, cx) : Math.min(az, cz), hi = alongX ? Math.max(ax, cx) : Math.max(az, cz);
    for (let t = lo; t <= hi; t++) for (let w = -2; w <= 2; w++) for (let y = Y - 1; y <= Y + 4; y++) {
      const [x, z] = alongX ? [t, az + w] : [ax + w, t], shell = Math.abs(w) === 2 || y === Y - 1 || y === Y + 4;
      b.set(x, y, z, !shell ? 0 : y === Y - 1 ? (Math.abs(w) <= 0 && t % 4 === 0 ? CC : PT) : y === Y + 4 ? (t % 6 === 0 && w === 0 ? BULB : TB) : wall());
    }
    const mx = (ax + cx) >> 1, mz = (az + cz) >> 1;
    if (rng.chance(0.4)) b.chest(mx + (alongX ? 0 : 1), Y, mz + (alongX ? 1 : 0), alongX ? 0 : 3, 'proving_halls_corridor');
  }
  let vaults = 0;
  for (const c of cells.values()) {
    const cx = X + c.gx * CELL, cz = Z + c.gz * CELL;
    if (c.kind === 'atrium') {
      const R = 8, H = 11;
      box(cx - R, Y - 1, cz - R, cx + R, Y + H, cz + R, (x, z) => (Math.abs(x - cx) + Math.abs(z - cz)) % 4 === 0 ? CT : (Math.max(Math.abs(x - cx), Math.abs(z - cz)) === 3 ? WC : PT));
      // a gallery ring 5 up, pillars, and a gustling spawner in the middle on a copper dais
      for (let x = cx - R + 1; x <= cx + R - 1; x++) for (let z = cz - R + 1; z <= cz + R - 1; z++) {
        const ring = Math.max(Math.abs(x - cx), Math.abs(z - cz));
        if (ring >= R - 2) b.set(x, Y + 5, z, ring === R - 2 ? st('tuff_brick_slab') : PT);
        if (ring === R - 2 && (Math.abs(x - cx) === R - 2) && (Math.abs(z - cz) === R - 2)) for (let y = Y; y < Y + 5; y++) b.set(x, y, z, CTB);
      }
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) b.set(cx + dx, Y, cz + dz, dx || dz ? OC : CHC);
      b.set(cx, Y + 1, cz, st('proving_spawner', TK.indexOf('gustling')));
      b.set(cx + 3, Y + 6, cz, st('vault', 3)); vaults++;
      b.tp = [cx + 0.5, Y + 0.01, cz + 4.5];
      continue;
    }
    // a chamber: 13 x 13, 7 high, a proving spawner in the middle, maybe a vault and supply chests
    const R = 6, H = 7;
    const kind = rng.nextInt(TK.length - 1) >= 7 ? rng.pick([0, 2, 4]) : rng.nextInt(TK.length); // gustlings mostly in the atrium
    box(cx - R, Y - 1, cz - R, cx + R, Y + H, cz + R, (x, z) => (x + z) % 2 === 0 ? PT : TB);
    b.set(cx, Y, cz, st('proving_spawner', kind === TK.indexOf('gustling') ? 0 : kind));
    for (let k = 0; k < 4; k++) { // copper columns with grates
      const px = cx + (k & 1 ? 4 : -4), pz = cz + (k & 2 ? 4 : -4);
      for (let y = Y; y < Y + H; y++) b.set(px, y, pz, y === Y + 3 ? OG : WC);
    }
    if (rng.chance(0.5) && vaults < 4) { b.set(cx + R - 1, Y, cz, st('vault', 3)); vaults++; }
    for (let k = rng.range(1, 2); k > 0; k--) b.chest(cx - R + 1, Y, cz - 2 + k * 2, 1, 'proving_halls_supply');
    if (rng.chance(0.5)) { b.set(cx + 2, Y, cz - R + 1, st('barrel')); }
  }
  // the doorways: open the corridor mouths through each room's wall
  for (const [a, c] of links) for (const [p, q] of [[a, c], [c, a]]) {
    const R = p.kind === 'atrium' ? 8 : 6, dx = Math.sign(q.gx - p.gx), dz = Math.sign(q.gz - p.gz);
    const wx = X + p.gx * CELL + dx * R, wz = Z + p.gz * CELL + dz * R;
    for (let w = -1; w <= 1; w++) for (let y = Y; y <= Y + 2; y++) b.set(wx + (dz ? w : 0), y, wz + (dx ? w : 0), 0);
  }
  return true;
}

// ---------------------------------------------------------------- registry
const TRAIL_BIOMES = ['taiga', 'snowy_taiga', 'old_growth_taiga', 'old_growth_spruce_taiga', 'old_growth_birch_forest', 'jungle'];
Object.assign(T, {
  trail_ruins:    { spacing: 34, sep: 8, salt: 83469867, radius: 2, biomes: TRAIL_BIOMES, build: buildTrailRuins, underground: true, display: 'Trail Ruins' },
  proving_halls: { spacing: 34, sep: 12, salt: 94251327, radius: 5, biomes: null, build: buildProvingHalls, underground: true, display: 'Proving Halls',
    valid: (gen, x, z) => VF.BIOMES[gen.biomeAt(x, z)].ocean !== true || gen.height(x, z) > 30 },
});
for (const k of ['trail_ruins', 'proving_halls']) if (T[k].biomes) T[k].biomeSet = new Set(T[k].biomes.map(n => BI[n]));

// suspicious blocks in older structure types (new chunks only: wildgen.js keeps the old build functions for old chunks)
function withSuspicious(type, fn) {
  const t = T[type]; if (!t) return;
  const build0 = t.build;
  t.build = function (gen, b, s, rng) {
    const ok = build0.call(this, gen, b, s, rng);
    if (ok) fn(gen, b, s, new VF.Random(VF.hash2(gen.seed ^ 0x5a5, s.cx, s.cz)));
    return ok;
  };
}
// lowest built layer and footprint of a layout (from its ops)
function footprint(b) {
  let minY = Infinity, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const ops of b.ops.values()) for (let i = 0; i < ops.length; i += 5) {
    if (ops[i] !== 0 || !ops[i + 4]) continue; // OP_SET of a block
    const x = ops[i + 1], y = ops[i + 2], z = ops[i + 3];
    if (y < minY) minY = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return minY === Infinity ? null : { minY, x0, z0, x1, z1 };
}
withSuspicious('desert_pyramid', (gen, b, s, rng) => {
  const f = footprint(b); if (!f) return;
  for (let k = 0; k < 8; k++) b.setIfSolid(rng.range(f.x0 + 2, f.x1 - 2), f.minY - rng.range(1, 2), rng.range(f.z0 + 2, f.z1 - 2), sus('suspicious_sand', 'desert_pyramid'));
});
withSuspicious('ocean_ruin', (gen, b, s, rng) => {
  const f = footprint(b); if (!f) return;
  const warm = ['warm_ocean', 'lukewarm_ocean', 'deep_lukewarm_ocean'].includes(VF.BIOMES[gen.biomeAt(s.x, s.z)].name);
  for (let k = 0; k < 4; k++) b.setIfSolid(rng.range(f.x0 - 2, f.x1 + 2), f.minY - 1, rng.range(f.z0 - 2, f.z1 + 2), warm ? sus('suspicious_sand', 'ocean_ruin_warm') : sus('suspicious_gravel', 'ocean_ruin_cold'));
});
})(globalThis.VF = globalThis.VF || {});
