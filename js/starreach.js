// Voxel Frontier - the Starreach: the main island of starstone, ten obsidian pillars with star crystals (two in iron-bar cages),
// the exit portal (bedrock podium), the obsidian arrival platform, star portal blocks, the dragon egg, star crystals and
// the star dragon fight (classic phases: holding pattern, strafe + dragon fireball, landing, perched scan / roar / breath,
// takeoff, charge, death with light beams and XP). The Starreach is a third World ('<id>@starreach') that main.js switches to;
// world.js picks VF.StarreachGen for dim 'starreach'. VF.Starreach.tick runs the fight each tick while the player is in the Starreach.
(function (VF) {
'use strict';
const B = VF.B, BL = VF.BLOCKS, S = VF.state, id = s => s & 1023;
const TAU = Math.PI * 2;
const ISLAND_R = 90;           // main island radius (blocks, before edge noise)
const PLATFORM = [100, 48, 0]; // obsidian arrival platform (the classic rules)
const OUTER_R = 900;           // the outer islands start ~1000 blocks out (the classic rules: island cells beyond 1024 blocks)
const OUTER_T = -0.875;        // island cell threshold (the classic rules: simplex < -0.9; a little lower here, as this noise has fewer extremes)

// ================================================================== textures (registered before the atlas is built)
if (VF.Textures) (function () {
  const T = VF.Textures, { noisy, vary, mul, rect, OUT } = T.paint, add = T.add;
  // star portal: deep space with teal and blue stars
  add('star_portal', p => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([9, 16, 20], p.r, 0.35));
    const stars = [[70, 210, 180], [100, 170, 230], [210, 245, 235], [45, 130, 120], [150, 110, 220]];
    for (let i = 0; i < 16; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), stars[p.r.nextInt(stars.length)]);
  });
  add('dragon_egg', p => { noisy([16, 9, 22], 0.15, 0.25)(p); for (let i = 0; i < 28; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), vary([105, 35, 140], p.r, 0.25)); });
  // star crystal item: a tilted glass frame around a pink core
  add('star_crystal', p => {
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
      if (d > 7.6) continue;
      if (d > 6.2) p.set(x, y, vary([215, 230, 240], p.r, 0.05));
      else if (d < 3.6) p.set(x, y, vary(d < 1.6 ? [255, 170, 235] : [225, 80, 195], p.r, 0.08));
      else if ((x + y) % 4 === 0) p.set(x, y, [170, 190, 205]);
    }
    p.outline(OUT);
  });
  add('dragon_breath', p => { p.clear(); for (let y = 3; y < 15; y++) for (let x = 4; x < 12; x++) if (Math.hypot(x - 7.5, y - 9) < 5) p.set(x, y, vary(y < 7 ? [200, 200, 215] : [215, 120, 225], p.r, 0.1)); rect(p, 6, 1, 9, 3, [140, 110, 80]); p.outline(OUT); });
  // mob tiles
  const M = (name, base, fn, amt = 0.06, bl = 0.1) => add(name, p => { noisy(base, amt, bl)(p); if (fn) fn(p); });
  const SC = [30, 29, 36];
  M('mob_dragon', SC, p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (((x + (y >> 2) * 2) & 3) === 0 && (y & 3) === 0) p.set(x, y, vary([52, 50, 60], p.r, 0.1)); }, 0.08, 0.12);
  M('mob_dragon_belly', [48, 44, 54], p => { for (let y = 1; y < 16; y += 3) for (let x = 0; x < 16; x++) p.set(x, y, vary([36, 33, 42], p.r, 0.08)); });
  M('mob_dragon_wing', [44, 38, 50], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + y * 2) % 9 === 0) p.set(x, y, vary([20, 18, 24], p.r, 0.1)); }, 0.08, 0.15);
  M('mob_dragon_bone', [62, 60, 70]);
  M('mob_dragon_spike', [92, 90, 100], null, 0.05, 0.08);
  M('mob_dragon_eye', [215, 90, 245], p => { rect(p, 0, 0, 15, 15, [215, 90, 245]); rect(p, 5, 4, 10, 11, [255, 200, 255]); }, 0.04, 0.05);
  M('mob_dragon_fire', [215, 110, 235], p => { for (let i = 0; i < 40; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), vary([255, 210, 255], p.r, 0.1)); }, 0.1, 0.2);
  // glass frame of the crystal: an opaque rim around a see-through middle (alpha 0 = cutout)
  add('mob_crystal_glass', p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (x < 2 || y < 2 || x > 13 || y > 13 || x === y || x === 15 - y) p.set(x, y, vary([205, 225, 238], p.r, 0.06)); });
  M('mob_crystal_core', [225, 75, 190], p => { for (let i = 0; i < 30; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), vary([255, 175, 240], p.r, 0.1)); }, 0.1, 0.15);
  M('mob_crystal_beam', [245, 205, 255], null, 0.05, 0.08);
  M('mob_dragon_ray', [255, 235, 255], null, 0.03, 0.05);
})();
// outer Starreach: violite, starstone bricks, chime, the gateway, items and the shellguard / glider tiles
if (VF.Textures) (function () {
  const T = VF.Textures, { noisy, vary, mul, rect, OUT, bricks, egg, blob } = T.paint, add = T.add;
  const PUR = [170, 124, 170], PURD = [132, 92, 134], PURL = [196, 156, 196];
  add('violite_block', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const ex = x & 7, ey = y & 7, edge = ex === 0 || ey === 0, hi = ex === 1 || ey === 1;
    p.set(x, y, vary(edge ? PURD : hi ? PURL : PUR, p.r, 0.05)); } });
  add('violite_pillar', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x === 0 || x === 15 || x === 5 || x === 10 ? PURD : x === 1 || x === 6 || x === 11 ? PURL : PUR, p.r, 0.05)); });
  add('violite_pillar_top', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); p.set(x, y, vary(d > 7 || (d > 3 && d < 4.2) ? PURD : d < 2 ? PURL : PUR, p.r, 0.05)); } });
  add('starstone_bricks', bricks([222, 224, 166], [170, 168, 118], 4, 8));
  add('chime_plant', p => { noisy([96, 64, 98], 0.08, 0.15)(p); for (let i = 0; i < 26; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), vary([150, 112, 152], p.r, 0.08)); });
  add('chime_flower', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const e = x === 0 || y === 0 || x === 15 || y === 15; p.set(x, y, vary(e ? [120, 86, 122] : ((x >> 2) + (y >> 2)) & 1 ? [184, 148, 186] : [160, 122, 162], p.r, 0.06)); } });
  add('star_gateway', p => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([14, 8, 22], p.r, 0.35));
    const stars = [[190, 110, 240], [120, 200, 230], [240, 220, 255], [150, 70, 200], [90, 160, 220]];
    for (let i = 0; i < 18; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), stars[p.r.nextInt(stars.length)]);
  });
  // items
  add('glider', p => { p.clear();
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
      const side = x < 8 ? 7.5 - x : x - 7.5, ok = side >= 0.5 && y >= 1 + side * 0.35 && y <= 14 - Math.max(0, side - 4) * 1.4;
      if (ok) p.set(x, y, vary((y + Math.round(side)) % 4 === 0 ? [95, 100, 125] : y < 4 ? [175, 180, 200] : [140, 146, 172], p.r, 0.05));
    }
    p.outline(OUT); });
  add('chime_fruit', blob([142, 96, 146], 4.6, [190, 150, 196]));
  add('popped_chime_fruit', blob([186, 148, 190], 4.6, [225, 200, 228]));
  add('shellguard_plate', p => { p.clear();
    for (let y = 3; y < 14; y++) for (let x = 2; x < 14; x++) { const d = Math.hypot((x - 7.5) / 6, (y - 13) / 10); if (d < 1) p.set(x, y, vary(y === 3 + Math.round(Math.abs(x - 7.5) * 0.3) ? PURL : (x + y) % 5 === 0 ? PURD : PUR, p.r, 0.06)); }
    p.outline(OUT); });
  add('shellguard_spawn_egg', egg([146, 100, 146], [77, 57, 77]));
  // mob tiles
  const M = (name, base, fn, amt = 0.06, bl = 0.1) => add(name, p => { noisy(base, amt, bl)(p); if (fn) fn(p); });
  M('mob_shellguard', [150, 104, 152], p => { for (let x = 0; x < 16; x++) { p.set(x, 0, PURD); p.set(x, 15, PURD); } for (let y = 4; y < 16; y += 5) for (let x = 0; x < 16; x++) p.set(x, y, vary(PURD, p.r, 0.05)); });
  M('mob_shellguard_inner', [84, 56, 86]);
  M('mob_shellguard_head', [228, 214, 146], null, 0.05, 0.08);
  M('mob_shellguard_face', [228, 214, 146], p => { rect(p, 3, 6, 5, 8, [40, 30, 40]); rect(p, 10, 6, 12, 8, [40, 30, 40]); rect(p, 6, 11, 9, 11, [150, 120, 90]); }, 0.05, 0.08);
  M('mob_shellguard_bullet', [240, 236, 244], p => { rect(p, 6, 6, 9, 9, [200, 160, 220]); }, 0.04, 0.05);
  M('mob_glider', [128, 133, 160], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x * 2 + y) % 7 === 0) p.set(x, y, vary([88, 92, 118], p.r, 0.06)); }, 0.06, 0.12);
})();

// ================================================================== terrain: the main island
// the classic rules: ten pillars on a circle of radius 42; a shuffled index gives each its radius (2-4) and height (76-103);
// indexes 1 and 2 are caged in iron bars.
function spikes(seed) {
  const r = new VF.Random(VF.hash2(seed >>> 0, 0x5b1e, 0xe7d)), idx = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = idx.length - 1; i > 0; i--) { const j = r.nextInt(i + 1), t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
  return idx.map((k, i) => {
    const a = 2 * (-Math.PI + Math.PI / 10 * i);
    return { x: Math.floor(42 * Math.cos(a)), z: Math.floor(42 * Math.sin(a)), r: 2 + Math.floor(k / 3), h: 76 + k * 3, cage: k === 1 || k === 2 };
  });
}
// one pillar: obsidian from y 0 up to h-1, air cleared above y 65 in its square, bedrock on top, optional cage
function buildSpike(s, put) {
  const OBS = S(B.obsidian), r2 = s.r * s.r + 1;
  for (let dx = -s.r; dx <= s.r; dx++) for (let dz = -s.r; dz <= s.r; dz++) {
    const inside = dx * dx + dz * dz <= r2;
    for (let y = 0; y <= s.h + 10; y++) {
      if (inside && y < s.h) put(s.x + dx, y, s.z + dz, OBS);
      else if (y > 65) put(s.x + dx, y, s.z + dz, 0);
    }
  }
  if (s.cage) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 0; dy <= 3; dy++)
    if (Math.abs(dx) === 2 || Math.abs(dz) === 2 || dy === 3) put(s.x + dx, s.h + dy, s.z + dz, S(B.iron_bars));
  put(s.x, s.h, s.z, S(B.bedrock));
}
// classic around (0, Y, 0): a bedrock bowl with a rim, the portal (or air) inside, a 4-high bedrock pillar
// with a torch on each side. Only the portal cells change when the portal opens.
function buildPodium(Y, active, put) {
  const BR = S(B.bedrock), ES = S(B.starstone);
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = -1; dy <= 32; dy++) {
    const d2 = dx * dx + dy * dy + dz * dz, inside = d2 < 6.25;
    if (!inside && d2 >= 12.25) continue;
    const y = Y + dy;
    if (dy < 0) put(dx, y, dz, inside ? BR : ES);
    else if (dy > 0) put(dx, y, dz, 0);
    else if (!inside) put(dx, y, dz, BR);
    else put(dx, y, dz, active ? S(B.star_portal) : 0);
  }
  for (let i = 0; i < 4; i++) put(0, Y + i, 0, BR);
  put(1, Y + 2, 0, S(B.torch, 4)); put(-1, Y + 2, 0, S(B.torch, 2)); put(0, Y + 2, 1, S(B.torch, 1)); put(0, Y + 2, -1, S(B.torch, 3));
}
const portalCells = () => { const out = []; for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if ((dx || dz) && dx * dx + dz * dz < 6.25) out.push([dx, dz]); return out; };

class StarreachGen {
  constructor(seed) {
    this.seed = seed >>> 0; this.starreach = true;
    const N = s => new VF.Noise(VF.hash2(this.seed, s, 0xe11d));
    this.nEdge = N(1); this.nTop = N(2); this.nBot = N(3); this.nLump = N(4); this.nIsl = N(5);
    this.biome = VF.BI.the_starreach;
    this.BIO = { high: VF.BI.starreach_highlands, mid: VF.BI.starreach_midlands, barren: VF.BI.starreach_barrens, small: VF.BI.small_starreach_islands };
    this.cells = new Map(); this.grid = new Map();
    this.spikes = spikes(this.seed);
    this.portalY = this.col(0, 0)[1];
    this.structs = new VF.StructureManager(this, STARREACH_TYPES);
  }
  // ---- the outer islands (the classic rules): 16-block cells beyond 1024 blocks are island
  // centres where a simplex noise is below -0.9; each gives a cone (steepness 9-21) and the height value is the highest cone.
  cell(q, r) {
    const k = q * 4194304 + r;
    let g = this.cells.get(k);
    if (g === undefined) {
      g = q * q + r * r > 4096 && this.nIsl.noise2(q * 0.97 + 0.31, r * 0.97 + 0.17) < OUTER_T ? ((Math.abs(q) * 3439 + Math.abs(r) * 147) % 13) + 9 : 0;
      if (this.cells.size > 400000) this.cells.clear();
      this.cells.set(k, g);
    }
    return g;
  }
  // the height value on the 8-block grid (gx, gz = block / 8), as classic computes it; -100 = open void
  hv(gx, gz) {
    const k = gx * 4194304 + gz;
    let f = this.grid.get(k);
    if (f !== undefined) return f;
    const i = Math.floor(gx / 2), j = Math.floor(gz / 2), a = gx - i * 2, c = gz - j * 2;
    f = -100;
    for (let o = -8; o <= 8; o++) for (let p = -8; p <= 8; p++) {
      const g = this.cell(i + o, j + p);
      if (!g) continue;
      const h = a - o * 2, t = c - p * 2, v = 100 - Math.sqrt(h * h + t * t) * g;
      if (v > f) f = Math.min(80, v);
    }
    if (this.grid.size > 200000) this.grid.clear();
    this.grid.set(k, f);
    return f;
  }
  // bilinear between the grid points (the classic version interpolates its density the same way)
  outerH(x, z) {
    const gx = Math.floor(x / 8), gz = Math.floor(z / 8), fx = (x - gx * 8) / 8, fz = (z - gz * 8) / 8;
    const a = this.hv(gx, gz), b = this.hv(gx + 1, gz), c = this.hv(gx, gz + 1), d = this.hv(gx + 1, gz + 1);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }
  outerCol(x, z) {
    const H = this.outerH(x, z);
    if (H <= 0) return [1, 0];
    const t = Math.min(1, H / 80);
    const top = 55 + 14 * Math.pow(t, 0.6) + this.nTop.fbm2(x / 30, z / 30, 2) * 3 * t;
    const depth = 1 + 40 * Math.pow(t, 1.4) * (0.8 + 0.2 * (this.nBot.noise2(x / 22, z / 22) + 1)) + Math.abs(this.nLump.noise2(x / 9, z / 9)) * 5 * t;
    return [Math.round(top - depth), Math.round(top)];
  }
  outerBiome(H) { return H > 40 ? this.BIO.high : H >= 0 ? this.BIO.mid : H >= -20 ? this.BIO.barren : this.BIO.small; }
  // [bottom, top] of the island at a column (bottom > top: void). A gently domed top around y 57-64 with a ragged edge,
  // and an underside that hangs down to a rough point under the middle.
  col(x, z) {
    const r = Math.hypot(x, z);
    if (r > OUTER_R) return this.outerCol(x, z);
    if (r > ISLAND_R + 24) return [1, 0];
    const R = ISLAND_R + this.nEdge.fbm2(x / 48, z / 48, 2) * 16 + this.nEdge.noise2(x / 13 + 50, z / 13) * 4;
    if (r >= R) return [1, 0];
    const t = r / R;
    let top = 57 + 7 * (1 - t * t) + this.nTop.fbm2(x / 30, z / 30, 2) * 3;
    if (t > 0.86) top -= (t - 0.86) / 0.14 * 8;
    const depth = 3 + 50 * Math.pow(1 - t, 1.5) * (0.8 + 0.2 * (this.nBot.noise2(x / 22, z / 22) + 1)) + Math.abs(this.nLump.noise2(x / 9, z / 9)) * 6 * (1 - t);
    return [Math.round(top - depth), Math.round(top)];
  }
  biomeAt(x, z) { return x === undefined || Math.hypot(x, z) <= OUTER_R ? this.biome : this.outerBiome(this.outerH(x, z)); }
  height(x, z) { const c = this.col(x, z); return c[1] >= c[0] ? c[1] : -64; }
  column(x, z, o) { o = o || {}; o.h = this.height(x, z) + 1; o.biome = this.biomeAt(x, z); o.amp3 = 0; return o; }
  generateTerrain(chunk) {
    const x0 = chunk.cx * 16, z0 = chunk.cz * 16, bl = chunk.blocks, ES = B.starstone;
    const outer = Math.hypot(x0 + 8, z0 + 8) > OUTER_R - 24;
    chunk.biomes.fill(this.biome);
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const ci = (lz << 4) | lx, [lo, hi] = this.col(x0 + lx, z0 + lz);
      if (outer) chunk.biomes[ci] = this.biomeAt(x0 + lx, z0 + lz);
      for (let y = lo; y <= hi; y++) bl[((y + 64) << 8) | ci] = ES;
      chunk.surf[ci] = hi >= lo ? hi : -64;
    }
    // pillars and the podium are fixed by the seed: each chunk writes its own part of them
    const put = (x, y, z, s) => { if (x >> 4 === chunk.cx && z >> 4 === chunk.cz) chunk.set(x & 15, y, z & 15, s); };
    for (const s of this.spikes) if (s.x + 5 >= x0 && s.x - 5 < x0 + 16 && s.z + 5 >= z0 && s.z - 5 < z0 + 16) buildSpike(s, put);
    if (x0 <= 4 && x0 + 16 > -4 && z0 <= 4 && z0 + 16 > -4) buildPodium(this.portalY, false, put);
  }
  // outer islands: chime plants in the highlands, small floating islands in the void (the classic rules), star cities
  decorate(world, chunk, A) {
    const cx = chunk.cx, cz = chunk.cz, x0 = cx * 16, z0 = cz * 16;
    if (Math.hypot(x0 + 8, z0 + 8) < OUTER_R - 120) return;
    this.structs.generateInChunk(world, chunk); // first, so chime plants keep clear of the city
    const rng = new VF.Random(VF.hash2(this.seed ^ 0xe0dec, cx, cz)), bio = chunk.biomes[8 * 16 + 8];
    if (bio === this.BIO.small && rng.next() < 1 / 14) {
      const n = rng.next() < 0.25 ? 2 : 1;
      for (let k = 0; k < n; k++) starreachIsland(A, rng, x0 + rng.nextInt(16), 55 + rng.nextInt(16), z0 + rng.nextInt(16));
    }
    if (bio === this.BIO.high) for (let k = rng.nextInt(5); k > 0; k--) {
      const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16);
      if (chunk.structBoxes.some(p => x >= p[0] - 3 && x <= p[2] + 3 && z >= p[1] - 3 && z <= p[3] + 3)) continue;
      let y = 90; while (y > 0 && A.get(x, y, z) === 0) y--;
      if (id(A.get(x, y, z)) === B.starstone && A.get(x, y + 1, z) === 0) chimePlant(A, rng, x, y + 1, z);
    }
  }
  finalize() { /* no snow or ice */ }
  findSpawn() { return [PLATFORM[0] + 0.5, PLATFORM[1] + 1, PLATFORM[2] + 0.5]; }
}
VF.StarreachGen = StarreachGen;

// ================================================================== outer island features
const DX4 = [0, 1, 0, -1], DZ4 = [-1, 0, 1, 0];
// the classic rules: a little floating blob, radius 4-6 shrinking downward
function starreachIsland(A, rng, x, y, z) {
  const ES = S(B.starstone);
  let f = rng.nextInt(3) + 4;
  for (let dy = 0; f > 0.5; dy--) {
    for (let dx = Math.floor(-f); dx <= Math.ceil(f); dx++) for (let dz = Math.floor(-f); dz <= Math.ceil(f); dz++)
      if (dx * dx + dz * dz <= (f + 1) * (f + 1) && A.get(x + dx, y + dy, z + dz) === 0) A.set(x + dx, y + dy, z + dz, ES);
    f -= rng.nextInt(2) + 0.5;
  }
}
// the same, built in a live world (a gateway leading to open void makes one to land on)
function islandAt(w, x, y, z) {
  const A = { get: (a, b, c) => w.getBlock(a, b, c), set: (a, b, c, st) => w.setBlock(a, b, c, st) };
  starreachIsland(A, new VF.Random(VF.hash2(x | 0, z | 0, y | 0)), x, y, z);
}
// the classic rules: a stem of 1-4 (+1 at the root), up to 4 levels of side branches within 8 blocks,
// a flower on every tip
function chimePlant(A, rng, x0, y0, z0) {
  const PL = S(B.chime_plant), FL = S(B.chime_plant, 1);
  const empty = (x, y, z) => A.get(x, y, z) === 0;
  const sidesEmpty = (x, y, z, skip) => { for (let d = 0; d < 4; d++) if (d !== skip && !empty(x + DX4[d], y, z + DZ4[d])) return false; return true; };
  A.set(x0, y0, z0, PL);
  const grow = (x, y, z, depth) => {
    let h = rng.nextInt(4) + 1; if (depth === 0) h++;
    for (let j = 0; j < h; j++) { if (!empty(x, y + j + 1, z) || !sidesEmpty(x, y + j + 1, z, -1)) return; A.set(x, y + j + 1, z, PL); }
    const top = y + h;
    let branched = false;
    if (depth < 4) {
      let n = rng.nextInt(4); if (depth === 0) n++;
      for (let k = 0; k < n; k++) {
        const d = rng.nextInt(4), nx = x + DX4[d], nz = z + DZ4[d];
        if (Math.abs(nx - x0) < 8 && Math.abs(nz - z0) < 8 && empty(nx, top, nz) && empty(nx, top - 1, nz) && sidesEmpty(nx, top, nz, (d + 2) & 3)) {
          branched = true; A.set(nx, top, nz, PL); grow(nx, top, nz, depth + 1);
        }
      }
    }
    if (!branched) A.set(x, top, z, FL);
  };
  grow(x0, y0, z0, 0);
}

// ================================================================== star cities and star ships
// Hand-built from the classic piece kinds: a base house on the island, towers of 5-high storeys (with a ladder up a central
// pillar), bridges (sometimes climbing) from tower storeys to more towers, at most one fat tower with the treasure, and
// at most one star ship moored at a bridge end (glider chest in the bow hold). Shellguards guard towers, the fat tower and the ship.
const SP = (n, m = 0) => S(B[n], m);
const PB = SP('violite_block'), PPY = SP('violite_pillar', 0), PPX = SP('violite_pillar', 1), EB = SP('starstone_bricks'), GL = SP('glass');
const LAD = f => SP('ladder', f), PST = f => SP('violite_stairs', f);
function cityFits(C, box) {
  const [x0, y0, z0, x1, y1, z1] = box;
  if (y0 < 0 || y1 > 300) return false;
  if (Math.max(Math.abs(x0 - C.x), Math.abs(x1 - C.x), Math.abs(z0 - C.z), Math.abs(z1 - C.z)) > 104) return false;
  for (const o of C.boxes) if (x0 <= o[3] && x1 >= o[0] && y0 <= o[4] && y1 >= o[1] && z0 <= o[5] && z1 >= o[2]) return false;
  return true;
}
function cityClaim(C, box) { C.boxes.push(box); C.b.piece(box[0], box[2], box[3], box[5]); }
// a square block of storeys: half-width r, storeys of height sh; the central pillar + ladder (x+1, facing west onto it)
function storeys(C, cx, y, cz, r, n, sh, opts = {}) {
  const b = C.b, top = y + n * sh;
  for (let k = 0; k <= n; k++) {
    const fy = y + k * sh;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) b.set(cx + dx, fy, cz + dz, k === 0 && opts.brickFloor ? EB : PB);
    if (k === n) break;
    for (let yy = fy + 1; yy < fy + sh; yy++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const ex = Math.abs(dx) === r, ez = Math.abs(dz) === r;
      if (ex && ez) b.set(cx + dx, yy, cz + dz, PPY);
      else if (ex || ez) {
        const mid = ex ? dz : dx, win = (yy - fy === 2 || yy - fy === 3) && Math.abs(mid) <= (r >= 5 ? 2 : 0);
        b.set(cx + dx, yy, cz + dz, win ? GL : PB);
      } else b.set(cx + dx, yy, cz + dz, 0);
    }
  }
  for (let yy = y; yy <= top; yy++) { b.set(cx, yy, cz, PPY); b.set(cx + 1, yy, cz, LAD(3)); } // from the floor up through the roof
  return top;
}
function crown(C, cx, y, cz, r) { // battlements and corner posts on a roof at y
  const b = C.b;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const ex = Math.abs(dx) === r, ez = Math.abs(dz) === r;
    if (!ex && !ez) continue;
    if (ex && ez) { for (let k = 1; k <= 3; k++) b.set(cx + dx, y + k, cz + dz, PPY); b.set(cx + dx, y + 4, cz + dz, PB); }
    else if (((ex ? dz : dx) & 1) === 0) b.set(cx + dx, y + 1, cz + dz, PB);
  }
}
function hangBase(C, cx, y, cz, r) { // the inverted taper under a floating tower
  for (let k = 1; k <= 3 && r - k >= 0; k++) for (let dx = -(r - k); dx <= r - k; dx++) for (let dz = -(r - k); dz <= r - k; dz++) C.b.set(cx + dx, y - k, cz + dz, PB);
}
function door(C, cx, fy, cz, r, d) { const x = cx + DX4[d] * r, z = cz + DZ4[d] * r; C.b.set(x, fy + 1, z, 0); C.b.set(x, fy + 2, z, 0); }
function shellguard(C, x, y, z) { C.mobs.push(['shellguard', x, y, z]); }

function cityTower(C, cx, y, cz, depth, from) {
  const n = 3 + C.rng.nextInt(3), sh = 5, box = [cx - 3, depth > 0 ? y - 3 : y + 1, cz - 3, cx + 3, y + n * sh + 4, cz + 3];
  if (!cityFits(C, box)) return false;
  cityClaim(C, box);
  const top = storeys(C, cx, y, cz, 3, n, sh);
  if (depth > 0) hangBase(C, cx, y, cz, 3);
  crown(C, cx, top, cz, 3);
  if (from >= 0) door(C, cx, y, cz, 3, from);
  if (C.rng.next() < 0.7) shellguard(C, cx - 2, top + 1, cz + (C.rng.next() < 0.5 ? -2 : 2));
  if (C.rng.next() < 0.5) shellguard(C, cx - 2, y + sh * (1 + C.rng.nextInt(n - 1)) + 1, cz - 2);
  // bridges from the upper storeys
  let bridges = 0;
  for (let k = 1; k < n && bridges < 2 && depth < 3; k++) {
    if (C.rng.next() < 0.45) continue;
    const d = C.rng.nextInt(4);
    if (d === from) continue;
    const fy = y + k * sh;
    if (cityBridge(C, cx + DX4[d] * 4, fy, cz + DZ4[d] * 4, d, depth)) { door(C, cx, fy, cz, 3, d); bridges++; }
  }
  return true;
}
// a bridge outward along d from (sx, sy, sz) (its first floor cell); climbs with violite stairs, then leads somewhere
function cityBridge(C, sx, sy, sz, d, depth) {
  const rng = C.rng, L = 7 + rng.nextInt(6), rise = rng.nextInt(3) === 0 ? 0 : 2 + rng.nextInt(5);
  const tf = new VF.StructKit.Tf(C.b, sx, sy, sz, d);
  // floor heights along the bridge
  const lv = []; let h = 0;
  for (let i = 0; i < L; i++) { if (i >= 2 && h < rise) h++; lv.push(h); }
  const ex = tf.wx(0, -(L - 1)), ez = tf.wz(0, -(L - 1)), ey = sy + h;
  const xs = [tf.wx(-2, 0), tf.wx(2, 0), tf.wx(-2, -(L - 1)), tf.wx(2, -(L - 1))], zs = [tf.wz(-2, 0), tf.wz(2, 0), tf.wz(-2, -(L - 1)), tf.wz(2, -(L - 1))];
  const box = [Math.min(...xs), sy - 1, Math.min(...zs), Math.max(...xs), ey + 4, Math.max(...zs)];
  if (!cityFits(C, box)) return false;
  cityClaim(C, box);
  for (let i = 0; i < L; i++) {
    const yy = lv[i], step = i > 0 && lv[i] > lv[i - 1];
    for (let x = -1; x <= 1; x++) {
      tf.set(x, yy, -i, step ? PST(0) : EB);
      if (step) tf.set(x, yy - 1, -i, EB);
      for (let k = 1; k <= 3; k++) tf.set(x, yy + k, -i, 0);
    }
    for (const x of [-2, 2]) { tf.set(x, yy, -i, PB); tf.set(x, yy + 1, -i, PB); }
    if (i % 3 === 1) for (const x of [-1, 0, 1]) tf.set(x, yy - 1, -i, PST(2 | 4)); // upside-down stairs under the deck
  }
  // what is at the far end: the ship, the fat tower, or another tower (capped with a wall when nothing fits)
  const ox = DX4[d], oz = DZ4[d];
  let done = false;
  if (!C.ship && C.shipOK && depth >= 1 && rng.next() < C.shipP) done = C.ship = starShip(C, ex + ox, ey, ez + oz, d);
  if (!done && !C.fat && depth >= 1 && rng.next() < 0.6) done = C.fat = fatTower(C, ex + ox * 7, ey, ez + oz * 7, depth + 1, (d + 2) & 3);
  if (!done && depth < 3) done = cityTower(C, ex + ox * 4, ey, ez + oz * 4, depth + 1, (d + 2) & 3);
  if (!done) for (let x = -1; x <= 1; x++) tf.set(x, lv[L - 1] + 1, -(L - 1), PB);
  return true;
}
// the fat tower: 13x13, three 7-high storeys, the treasure (two chests) and shellguards at the top, a bridge out at most once more
function fatTower(C, cx, y, cz, depth, from) {
  const n = 3, sh = 7, r = 6, box = [cx - r, y - 4, cz - r, cx + r, y + n * sh + 5, cz + r];
  if (!cityFits(C, box)) return false;
  cityClaim(C, box);
  const b = C.b, top = storeys(C, cx, y, cz, r, n, sh);
  hangBase(C, cx, y, cz, r);
  crown(C, cx, top, cz, r);
  door(C, cx, y, cz, r, from);
  const fy = y + 2 * sh; // treasure storey
  const cd = (from + 2) & 3;
  b.chest(cx + DX4[cd] * (r - 1) + (DZ4[cd] ? -2 : 0), fy + 1, cz + DZ4[cd] * (r - 1) + (DX4[cd] ? -2 : 0), (cd + 2) & 3, 'star_city_treasure');
  b.chest(cx + DX4[cd] * (r - 1) + (DZ4[cd] ? 2 : 0), fy + 1, cz + DZ4[cd] * (r - 1) + (DX4[cd] ? 2 : 0), (cd + 2) & 3, 'star_city_treasure');
  shellguard(C, cx - 3, fy + 1, cz - 3); shellguard(C, cx + 3, fy + 1, cz + 3);
  shellguard(C, cx - 3, y + sh + 1, cz + 3); shellguard(C, cx + 4, top + 1, cz - 4);
  if (depth < 4) for (let t = 0; t < 2; t++) {
    const d = C.rng.nextInt(4);
    if (d === from) continue;
    if (cityBridge(C, cx + DX4[d] * (r + 1), y + sh, cz + DZ4[d] * (r + 1), d, depth)) { door(C, cx, y + sh, cz, r, d); break; }
  }
  return true;
}
// the star ship, moored side-on at a bridge end: violite hull, deck, mast and yards, a stern cabin with a brewing stand,
// the hold below (two treasure chests) and the glider chest in the bow
function starShip(C, ex, ey, ez, d) {
  const rng = C.rng, flip = rng.next() < 0.5, f = flip ? (d + 3) & 3 : (d + 1) & 3;
  const side = flip ? -1 : 1; // local x side that faces the bridge
  const cx = ex + DX4[d] * 4, cz = ez + DZ4[d] * 4, Y = ey; // (ex, ez) is the cell just past the bridge end: the hull side
  const tf = new VF.StructKit.Tf(C.b, cx, Y, cz, f);
  const pts = [[-4, -16], [4, -16], [-4, 13], [4, 13]].map(([x, z]) => [tf.wx(x, z), tf.wz(x, z)]);
  const box = [Math.min(...pts.map(p => p[0])), Y - 6, Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Y + 14, Math.max(...pts.map(p => p[1]))];
  if (!cityFits(C, box)) return false;
  cityClaim(C, box);
  const hw = z => z < -9 ? 3 - Math.floor((-9 - z) / 2) : z <= 9 ? 4 : 3;
  const dmax = z => z < -10 ? Math.max(1, z + 15) : z > 10 ? 4 : 5;
  const inHull = (x, k, z) => {
    if (z < -15 || z > 12 || k < 0 || k > dmax(z)) return false;
    const w = hw(z) - (k >= 3 ? k - 2 : 0);
    return w >= 0 && Math.abs(x) <= w;
  };
  for (let z = -15; z <= 12; z++) for (let k = 0; k <= 5; k++) for (let x = -5; x <= 5; x++) {
    if (!inHull(x, k, z)) continue;
    const shell = k === 0 || !inHull(x - 1, k, z) || !inHull(x + 1, k, z) || !inHull(x, k, z - 1) || !inHull(x, k, z + 1) || !inHull(x, k + 1, z);
    tf.set(x, -k, z, shell ? PB : 0);
    if (k === 0) { for (let y = 1; y <= 4; y++) tf.set(x, y, z, 0); } // clear above the deck
  }
  // railings on the deck edge (a gap toward the bridge), the bow post
  for (let z = -15; z <= 12; z++) for (let x = -5; x <= 5; x++) {
    if (!inHull(x, 0, z) || (inHull(x - 1, 0, z) && inHull(x + 1, 0, z) && inHull(x, 0, z - 1) && inHull(x, 0, z + 1))) continue;
    if (x === side * hw(z) && Math.abs(z) <= 1) continue;
    tf.set(x, 1, z, PB);
  }
  tf.set(0, 1, -15, SP('obsidian')); tf.set(0, 2, -15, SP('obsidian')); tf.set(0, 2, -14, SP('obsidian'));
  // mast and two yards
  for (let y = 1; y <= 13; y++) tf.set(0, y, -2, PPY);
  for (let x = -4; x <= 4; x++) { tf.set(x, 11, -2, PPX); if (Math.abs(x) <= 3) tf.set(x, 7, -2, PPX); }
  // stern cabin
  for (let z = 5; z <= 11; z++) for (let x = -3; x <= 3; x++) for (let y = 1; y <= 4; y++) {
    const wall = Math.abs(x) === 3 || z === 5 || z === 11, win = (y === 2 || y === 3) && ((Math.abs(x) === 3 && z >= 7 && z <= 9) || (z === 11 && Math.abs(x) <= 1));
    tf.set(x, y, z, wall ? (win ? GL : PB) : 0);
  }
  tf.set(0, 1, 5, 0); tf.set(0, 2, 5, 0); // doorway
  for (let z = 4; z <= 12; z++) for (let x = -4; x <= 4; x++) tf.set(x, 5, z, (Math.abs(x) === 4 || z === 4 || z === 12) ? PST(z === 4 ? 2 : z === 12 ? 0 : x < 0 ? 1 : 3) : PB);
  tf.set(-2, 1, 10, SP('brewing_stand'));
  // hatch and ladder down to the hold
  for (let y = 0; y >= -4; y--) { tf.set(0, y, 2, LAD(2)); if (y < 0) tf.set(0, y, 3, PPY); }
  // the hold: two treasure chests; the glider chest in the bow
  tf.chest(-1, -4, -2, 1, 'star_city_treasure');
  tf.chest(1, -4, -2, 3, 'star_city_treasure');
  tf.chest(0, -4, -9, 2, 'star_ship_glider');
  // shellguards on deck, in the cabin and in the hold
  const sh = (x, y, z) => shellguard(C, tf.wx(x, z), Y + y, tf.wz(x, z));
  sh(2, 1, -7); sh(-2, 1, 1); sh(1, 1, 9); sh(0, -4, -5);
  C.b.ship = [tf.wx(-2, -5) + 0.5, Y + 1, tf.wz(-2, -5) + 0.5]; // /locate star_ship tp: on the deck, ahead of the mast
  return true;
}
function buildStarCity(gen, b, s, rng) {
  const x = s.x, z = s.z, gy = cityGround(gen, x, z);
  if (gy < 60) return false;
  // not every city gets a ship: 85% may have one (tried at each bridge end with 90%); cities touching Starreach chunks explored
  // before the 2026-12-10 change keep the old odds (45%, 60%) so they keep their shape
  const old = touchesOld(gen, s.cx, s.cz);
  const C = { b, rng, boxes: [], mobs: [], ship: false, fat: false, x, z, shipOK: rng.next() < (old ? 0.45 : 0.85), shipP: old ? 0.6 : 0.9 };
  b.mobs = C.mobs;
  // base house: an 11x11 storey on the ground and a 9x9 storey above it, a door with a step, then the first tower on the roof
  const y0 = gy + 1, d = rng.nextInt(4);
  cityClaim(C, [x - 5, y0 - 2, z - 5, x + 5, y0 + 10, z + 5]);
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) b.fillDown(x + dx, y0 - 1, z + dz, EB);
  storeys(C, x, y0, z, 5, 1, 6, { brickFloor: true });
  storeys(C, x, y0 + 6, z, 4, 1, 5);
  door(C, x, y0, z, 5, d);
  b.set(x + DX4[d] * 6, y0, z + DZ4[d] * 6, PST((d + 2) & 3));
  b.tp = [x - 2.5, y0 + 1, z - 2.5]; // inside the base house
  if (!cityTower(C, x, y0 + 11, z, 0, -1)) crown(C, x, y0 + 11, z, 4);
  return true;
}
// whether any Starreach chunk generated before the 2026-12-10 star city change lies within a city's reach of its start chunk
// (World.deserialize sets gen.oldCities for older Starreach saves)
const CITY_R = 8;
function touchesOld(gen, cx, cz) {
  const O = gen.oldCities; if (!O || !O.size) return false;
  for (let dx = -CITY_R; dx <= CITY_R; dx++) for (let dz = -CITY_R; dz <= CITY_R; dz++) if (O.has((cx + dx) + ',' + (cz + dz))) return true;
  return false;
}
// the start's ground: the lowest island top around it (the classic rules: the lowest of four corner heights, at least 60)
function cityGround(gen, x, z) {
  let gy = 999;
  for (const [dx, dz] of [[-7, -7], [7, -7], [-7, 7], [7, 7], [0, 0]]) gy = Math.min(gy, gen.height(x + dx, z + dz));
  return gy;
}
const STARREACH_TYPES = {
  // the classic grid; a cell whose first spot is over the void or low ground tries 6 more spots (house rule, 2026-12-10: about
  // 2.5x as many cities). Retried spots never land near chunks explored before that change.
  star_city: { spacing: 20, sep: 11, salt: 10387313, triangular: true, radius: CITY_R, build: buildStarCity, display: 'Star City',
    valid: (gen, x, z) => Math.hypot(x, z) > 1024 && cityGround(gen, x, z) >= 60, retries: 6, retryOK: (gen, cx, cz) => !touchesOld(gen, cx, cz) },
};
StarreachGen.TYPES = STARREACH_TYPES;
// loot (classic star_city_treasure; horse armor and beetroot seeds left out). The ship's bow chest always holds a glider.
if (VF.LOOT) {
  const ench = { lv: [20, 39] };
  const city = { rolls: [2, 6], entries: [['diamond', 5, 2, 7], ['iron_ingot', 10, 4, 8], ['gold_ingot', 15, 2, 7], ['emerald', 2, 2, 6], ['saddle', 3, 1, 1], ['iron_horse_armor', 1, 1, 1], ['golden_horse_armor', 1, 1, 1], ['diamond_horse_armor', 1, 1, 1],
    ['diamond_sword', 3, 1, 1, ench], ['diamond_boots', 3, 1, 1, ench], ['diamond_chestplate', 3, 1, 1, ench], ['diamond_leggings', 3, 1, 1, ench], ['diamond_helmet', 3, 1, 1, ench],
    ['diamond_pickaxe', 3, 1, 1, ench], ['diamond_shovel', 3, 1, 1, ench], ['iron_sword', 3, 1, 1, ench], ['iron_boots', 3, 1, 1, ench], ['iron_chestplate', 3, 1, 1, ench],
    ['iron_leggings', 3, 1, 1, ench], ['iron_helmet', 3, 1, 1, ench], ['iron_pickaxe', 3, 1, 1, ench], ['iron_shovel', 3, 1, 1, ench]] };
  VF.LOOT.star_city_treasure = city;
  VF.LOOT.star_ship_glider = { rolls: [2, 4], entries: city.entries, extra: [['glider', 1]] };
  for (const k of ['star_city_treasure', 'star_ship_glider']) VF.LOOT[k].entries = VF.LOOT[k].entries.filter(e => VF.I[e[0]] !== undefined);
}

// ================================================================== the dragon fight
const living = e => e && (e instanceof VF.Player ? e.alive : (e.isMob && !e.deathTime && !e.dead));
const crystalsOf = em => em.list.filter(e => e.type === 'star_crystal' && !e.dead);
const dragonOf = em => em.list.find(e => e.type === 'star_dragon' && !e.dead);
const fightOf = w => w.fight || (w.fight = { init: false, killed: false, prevKilled: false, portalOn: false, eggPending: false, respawn: 0, lost: 0 });
const center = w => [0.5, w.dim === 'starreach' && w.gen.portalY !== undefined ? w.gen.portalY : Math.max(63, w.topY(0, 0) - 1), 0.5];
const RESPAWN_SPOTS = [[3, 0], [-3, 0], [0, 3], [0, -3]];

const Starreach = {
  center, spikes, fightOf,
  // the 5x5 obsidian platform with room above it (rebuilt every arrival, as in the classic rules)
  platform(w) {
    const [px, py, pz] = PLATFORM;
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      w.setBlock(px + dx, py, pz + dz, S(B.obsidian));
      for (let dy = 1; dy <= 3; dy++) w.setBlock(px + dx, py + dy, pz + dz, 0);
    }
  },
  arrivePos() { return [PLATFORM[0] + 0.5, PLATFORM[1] + 1, PLATFORM[2] + 0.5]; },
  // dropped items and XP orbs that fall into the exit portal leave the Starreach (house rule; the classic version sends items to the world
  // spawn and loses XP): they go into `outbox`, which main.js moves to the Frontier's saved `deliveries` and drops at the
  // player's spawn point (bed, else world spawn) once they are back in the Frontier
  outbox: [],
  portalItems(w, em) {
    const EP = B.star_portal;
    for (const e of em.list) {
      if (e.dead || !(e instanceof VF.ItemEntity || e instanceof VF.XpOrb)) continue;
      const x = Math.floor(e.x), z = Math.floor(e.z);
      if (id(w.getBlock(x, Math.floor(e.y), z)) !== EP && id(w.getBlock(x, Math.floor(e.y + 0.2), z)) !== EP) continue;
      e.dead = true;
      if (e instanceof VF.XpOrb) this.outbox.push({ xp: e.value });
      else if (e.stack && e.stack.count > 0) this.outbox.push({ stack: VF.copyStack(e.stack) });
      if (em.puff) em.puff(e.x, e.y + 0.2, e.z, 4, [0.45, 0.3, 0.7], 0.3, 0.08);
    }
  },
  // runs every tick while the player is in the Starreach (main.js)
  tick(w, em, P) {
    if (w.dim !== 'starreach') return;
    if (!w.isReady(0, 0)) { this.gatewayTick(w, em, P); return; } // out on the islands: only the gateways

    this.portalItems(w, em);
    const F = fightOf(w);
    if (!F.init) { // first visit: crystals on every pillar, then the dragon
      F.init = true;
      for (const s of w.gen.spikes) em.spawnMob('star_crystal', s.x + 0.5, s.h + 1, s.z + 0.5, 0, { persistent: true, variant: 1 });
      em.spawnMob('star_dragon', 0.5, 128, 0.5, 0, { persistent: true });
    }
    if (F.killed && !F.portalOn && !F.respawn) this.openPortal(w, F);
    if (F.prevKilled && !(F.gates && F.gates.length)) this.newGateway(w); // the dragon was killed before gateways existed (older saves)
    const dr = dragonOf(em);
    if (!F.killed && !F.respawn) { // a dragon that went missing (removed without dying) comes back
      if (dr) F.lost = 0; else if (++F.lost > 200) { F.lost = 0; em.spawnMob('star_dragon', 0.5, 128, 0.5, 0, { persistent: true }); }
    }
    for (const c of crystalsOf(em)) c.beam = null;
    if (F.respawn) this.respawnTick(w, em, P, F);
    else if (F.killed && !dr && w.ticks % 10 === 0) { // four crystals on the exit portal rim summon the dragon again
      const C = center(w), found = this.summoners(em, C);
      if (found) { F.respawn = 1; this.closePortal(w); VF.sfx('dragon_roar', C[0], C[1] + 4, C[2], 6, 0.6); }
    }
    if (dr && !dr.dying && dr.crystal && !dr.crystal.dead) dr.crystal.beam = [dr.x, dr.y + 1.6, dr.z];
    this.gatewayTick(w, em, P);
  },
  summoners(em, C) {
    const cs = crystalsOf(em), out = [];
    for (const [dx, dz] of RESPAWN_SPOTS) {
      const c = cs.find(e => Math.abs(e.x - (C[0] + dx)) < 1 && Math.abs(e.z - (C[2] + dz)) < 1 && Math.abs(e.y - (C[1] + 1)) < 1.5);
      if (!c) return null;
      out.push(c);
    }
    return out;
  },
  // classic respawn sequence, shortened: the four crystals beam up into the sky, the pillars are rebuilt one after another
  // with fresh crystals, then the summoning crystals shatter and the dragon appears
  respawnTick(w, em, P, F) {
    const C = center(w), sum = this.summoners(em, C), t = F.respawn++;
    if (!sum) { F.respawn = 0; return; } // a summoning crystal was destroyed: the ritual stops
    for (const c of sum) c.beam = [C[0], C[1] + 40, C[2]];
    const sp = w.gen.spikes;
    if (t >= 60 && t < 60 + sp.length * 12 && (t - 60) % 12 === 0) {
      const s = sp[(t - 60) / 12];
      buildSpike(s, (x, y, z, st) => w.setBlock(x, y, z, st));
      for (const c of crystalsOf(em)) if (Math.abs(c.x - s.x - 0.5) < 2 && Math.abs(c.z - s.z - 0.5) < 2 && c.y > s.h - 2) c.dead = true;
      em.spawnMob('star_crystal', s.x + 0.5, s.h + 1, s.z + 0.5, 0, { persistent: true, variant: 1 });
      em.puff(s.x + 0.5, s.h + 1, s.z + 0.5, 30, [0.95, 0.85, 1], 3, 0.3);
      VF.sfx('explode', s.x + 0.5, s.h, s.z + 0.5, 4, 0.8);
    }
    if (t > 60) { const s = sp[Math.min(sp.length - 1, Math.floor((t - 60) / 12))]; for (const c of sum) c.beam = [s.x + 0.5, s.h + 2, s.z + 0.5]; }
    if (t >= 60 + sp.length * 12 + 20) {
      for (const c of sum) { c.dead = true; em.puff(c.x, c.y + 1, c.z, 20, [1, 0.6, 0.95], 1.5, 0.2); VF.sfx('glass_break', c.x, c.y + 1, c.z, 2); }
      em.spawnMob('star_dragon', 0.5, 128, 0.5, 0, { persistent: true });
      F.respawn = 0; F.killed = false; F.portalOn = false; F.lost = 0;
      if (P) P.events.push({ type: 'msg', text: 'The Star Dragon has returned!' });
    }
  },
  openPortal(w, F) {
    const C = center(w), Y = C[1];
    if (!w.isReady(0, 0) || !w.isReady(3, 3) || !w.isReady(-3, -3)) return;
    for (const [dx, dz] of portalCells()) w.setBlock(dx, Y, dz, S(B.star_portal));
    if (F.eggPending) { w.setBlock(0, Y + 4, 0, S(B.dragon_egg)); F.eggPending = false; }
    F.portalOn = true;
    VF.sfx('star_portal_open', C[0], Y, C[2], 6);
  },
  closePortal(w) {
    const Y = center(w)[1];
    for (const [dx, dz] of portalCells()) if (id(w.getBlock(dx, Y, dz)) === B.star_portal) w.setBlock(dx, Y, dz, 0);
    fightOf(w).portalOn = false;
  },
  // the dragon finished dying: open the portal, the first time with the egg on top
  dragonDied(w, em) {
    if (w.dim !== 'starreach') return;
    const F = fightOf(w);
    F.killed = true; F.portalOn = false;
    if (!F.prevKilled) { F.eggPending = true; F.prevKilled = true; }
    if (em.player) em.player.events.push({ type: 'msg', text: 'The Star Dragon has been slain! The exit portal is open.' });
    this.newGateway(w);
  },
  // ---- Star gateways (the classic rules): each dragon kill opens the next of 20 gateways on a ring of
  // radius 96 at y 75, in an order shuffled by the seed. Throwing a warp pearl into one (or touching it) goes to the
  // outer islands about 1024 blocks further out in that direction, where an exit gateway is built on first use.
  gatewaySpots(w) {
    const r = new VF.Random(VF.hash2(w.seed >>> 0, 0x6a7e, 0x3a1)), out = [];
    for (let i = 0; i < 20; i++) out.push([Math.floor(96 * Math.cos(2 * (-Math.PI + 0.15707963267948966 * i))), 75, Math.floor(96 * Math.sin(2 * (-Math.PI + 0.15707963267948966 * i)))]);
    for (let i = out.length - 1; i > 0; i--) { const j = r.nextInt(i + 1), t = out[i]; out[i] = out[j]; out[j] = t; }
    return out;
  },
  newGateway(w) {
    const F = fightOf(w), gates = F.gates || (F.gates = []);
    if (gates.length >= 20) return;
    const [x, y, z] = this.gatewaySpots(w)[gates.length];
    gates.push({ x, y, z, exit: null, built: false });
  },
  // the classic rules: the gateway block in a bedrock cross above and below, two blocks of bedrock capping it
  buildGateway(w, x, y, z) {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) {
      const xs = dx === 0, ys = dy === 0, zs = dz === 0, two = Math.abs(dy) === 2;
      let st = 0;
      if (xs && ys && zs) st = S(B.star_gateway);
      else if (ys) st = 0;
      else if (two && xs && zs) st = S(B.bedrock);
      else if ((xs || zs) && !two) st = S(B.bedrock);
      w.setBlock(x + dx, y + dy, z + dz, st);
    }
  },
  // gateways whose chunks were not loaded when they opened are built when they are (Starreach.tick)
  gatewayTick(w, em, P) {
    const F = fightOf(w);
    for (const g of F.gates || []) {
      if (!g.built && w.isReady(g.x, g.z) && w.isReady(g.x + 1, g.z + 1) && w.isReady(g.x - 1, g.z - 1)) {
        g.built = true; this.buildGateway(w, g.x, g.y, g.z);
        VF.sfx('gateway', g.x + 0.5, g.y + 0.5, g.z + 0.5, 4);
        if (em) em.puff(g.x + 0.5, g.y + 0.5, g.z + 0.5, 40, [0.7, 0.35, 0.95], 2, 0.25);
      }
    }
    // the player touching a gateway block
    if (!P || !P.alive) return;
    if (P.gateCd > 0) { P.gateCd--; return; }
    const b = P.bb();
    for (let x = Math.floor(b[0]); x <= Math.floor(b[3]); x++) for (let y = Math.floor(b[1]); y <= Math.floor(b[4]); y++) for (let z = Math.floor(b[2]); z <= Math.floor(b[5]); z++)
      if (id(w.getBlock(x, y, z)) === B.star_gateway) { P.gateCd = 40; P.events.push({ type: 'gateway', x, y, z }); return; }
  },
  // where a gateway leads. Returns { pos (approximate, to load the chunks), arrive(w) -> exact position }, or null.
  gatewayTravel(w, x, y, z) {
    const F = fightOf(w), gates = F.gates || [];
    const inner = gates.find(g => g.x === x && g.y === y && g.z === z);
    if (inner) {
      if (!inner.exit) inner.exit = this.exitFor(w, inner);
      const e = inner.exit;
      return { pos: [e.land[0] + 0.5, e.land[1], e.land[2] + 0.5], arrive: ww => {
        if (!e.built) { e.built = true; if (e.island) islandAt(ww, e.land[0], e.land[1] - 1, e.land[2]); this.buildGateway(ww, e.x, e.y, e.z); }
        const tx = e.land[0], tz = e.land[2], ty = Math.max(ww.topY(tx, tz), e.land[1]);
        return [tx + 0.5, ty, tz + 0.5];
      } };
    }
    const back = gates.find(g => g.exit && g.exit.x === x && g.exit.y === y && g.exit.z === z);
    if (back) { // exit gateway: back onto the bedrock cap of the inner gateway (the classic rules)
      return { pos: [back.x + 0.5, back.y + 3, back.z + 0.5], arrive: ww => {
        if (id(ww.getBlock(back.x, back.y, back.z)) !== B.star_gateway) this.buildGateway(ww, back.x, back.y, back.z);
        return [back.x + 0.5, back.y + 3, back.z + 0.5];
      } };
    }
    // a gateway nobody registered (placed by command or from an old save): treat it as an inner one toward its direction
    const g = { x, y, z, exit: null, built: true };
    (F.gates || (F.gates = [])).push(g);
    return this.gatewayTravel(w, x, y, z);
  },
  // the classic rules: from 1024 blocks out along the gateway's direction step
  // back while there is land, then forward while there is none; land on the tallest starstone nearby, the exit gateway
  // 10 blocks above it. With no land at all, a small island is made.
  exitFor(w, g) {
    const gen = w.gen, l = Math.hypot(g.x, g.z) || 1, dx = g.x / l, dz = g.z / l;
    const hasLand = (x, z) => { const cx = Math.floor(x / 16) * 16, cz = Math.floor(z / 16) * 16; for (let i = 0; i < 16; i += 3) for (let j = 0; j < 16; j += 3) if (gen.height(cx + i, cz + j) > 0) return true; return false; };
    let px = dx * 1024, pz = dz * 1024;
    for (let i = 16; hasLand(px, pz) && i-- > 0;) { px -= dx * 16; pz -= dz * 16; }
    for (let i = 16; !hasLand(px, pz) && i-- > 0;) { px += dx * 16; pz += dz * 16; }
    let best = null;
    for (let ox = -16; ox <= 16; ox++) for (let oz = -16; oz <= 16; oz++) {
      const x = Math.floor(px) + ox, z = Math.floor(pz) + oz, h = gen.height(x, z);
      if (h > 0 && (!best || h > best[1])) best = [x, h, z];
    }
    const island = !best;
    if (island) best = [Math.floor(px), 64, Math.floor(pz)];
    const land = [best[0], best[1] + 1, best[2]];
    return { x: best[0] + 1, y: Math.min(300, best[1] + 10), z: best[2] + 1, land, island, built: false };
  },
  // warp pearls that fly into a gateway take their thrower through it (THROWN.warp_pearl.tick)
  pearlTick(t, em) {
    const w = t.world, P = em.player;
    if (w.dim !== 'starreach' || t.shooter !== P || !P || !P.alive) return;
    const n = 4;
    for (let i = 0; i <= n; i++) {
      const f = i / n, x = Math.floor(t.x - t.vx * (1 - f)), y = Math.floor(t.y - t.vy * (1 - f)), z = Math.floor(t.z - t.vz * (1 - f));
      if (id(w.getBlock(x, y, z)) === B.star_gateway) { t.dead = true; P.gateCd = 40; P.events.push({ type: 'gateway', x, y, z }); return; }
    }
  },
  // ---- chime fruit: up to 16 tries at a random spot within 8 blocks (the classic rules), dropping down to the floor below it
  chimeTeleport(P) {
    const w = P.world;
    for (let k = 0; k < 16; k++) {
      const x = Math.floor(P.x + (Math.random() - 0.5) * 16), z = Math.floor(P.z + (Math.random() - 0.5) * 16);
      let y = Math.min(318, Math.max(-63, Math.floor(P.y + Math.floor(Math.random() * 16) - 8)));
      if (!w.isReady(x, z)) continue;
      while (y > -63 && !VF.SOLID[id(w.getBlock(x, y - 1, z))]) y--;
      if (y <= -63 || VF.FLUID[id(w.getBlock(x, y - 1, z))]) continue;
      if (!VF.Physics.boxFree(w, [x + 0.2, y, z + 0.2, x + 0.8, y + 1.8, z + 0.8])) continue;
      if (P.vehicle) P.dismount();
      if (P.ents) P.ents.puff(P.x, P.y + 1, P.z, 12, [0.6, 0.2, 0.8], 0.8, 0.1);
      P.x = x + 0.5; P.y = y; P.z = z + 0.5; P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.savePrev();
      VF.sfx('teleport', P.x, P.y + 1, P.z, 0.8);
      return true;
    }
    return false;
  },
  // ---- mob spawning in the Starreach (the classic rules: farwalkers everywhere, groups of up to 4); called by MobSpawner.tick every second
  spawnTick(sp, em, P) {
    const w = em.world, cap = Math.max(8, Math.round(24 * sp.capScale(w)));
    let near = sp.count(em, P, e => e.type === 'farwalker');
    const R = Math.min(w.renderDist * 16 - 8, 96);
    for (let k = 0; k < 2 && near < cap; k++) {
      const ang = Math.random() * TAU, dist = 24 + Math.random() * Math.max(8, R - 24);
      const x = Math.floor(P.x + Math.cos(ang) * dist), z = Math.floor(P.z + Math.sin(ang) * dist);
      if (!w.isReady(x, z)) continue;
      const y = w.topY(x, z);
      if (y < 1 || id(w.getBlock(x, y - 1, z)) !== B.starstone) continue;
      const def = VF.MOBS.farwalker;
      near += sp.spawnGroup(em, w, 'farwalker', 1 + Math.floor(Math.random() * 4), x, y, z, (xx, yy, zz) =>
        w.isReady(xx, zz) && Math.hypot(xx - P.x, yy - P.y, zz - P.z) >= 24 && id(w.getBlock(xx, yy - 1, zz)) === B.starstone && VF.MobKit.spaceFree(w, xx, yy, zz, def));
    }
  },
  // shellguards placed by star city layouts, the first time each chunk is ready (MobSpawner.newChunks)
  structureMobs(em, c) {
    const w = em.world, mgr = w.gen.structs; if (!mgr) return;
    for (const s of mgr.startsNear(c.cx, c.cz)) {
      const L = mgr.layout(s);
      for (const [type, x, y, z] of L.mobs || []) {
        if (x >> 4 !== c.cx || z >> 4 !== c.cz) continue;
        if (!VF.MOBS[type] || VF.SOLID[id(w.getBlock(x, y, z))]) continue;
        em.spawnMob(type, x + 0.5, y, z + 0.5, 0, { persistent: true });
      }
    }
  },
  // the dragon egg hops to a random free spot nearby when touched (the classic rules)
  eggTeleport(w, x, y, z, em) {
    for (let i = 0; i < 1000; i++) {
      const tx = x + Math.floor(Math.random() * 16) - Math.floor(Math.random() * 16), ty = y + Math.floor(Math.random() * 8) - Math.floor(Math.random() * 8), tz = z + Math.floor(Math.random() * 16) - Math.floor(Math.random() * 16);
      if (ty < -63 || ty > 318 || !w.isReady(tx, tz) || w.getBlock(tx, ty, tz) !== 0) continue;
      const s = w.getBlock(x, y, z);
      w.setBlock(x, y, z, 0); w.setBlock(tx, ty, tz, s);
      for (let k = 0; k < 24; k++) { const f = k / 24; if (em) em.effectParticle(x + 0.5 + (tx - x) * f, y + 0.5 + (ty - y) * f, z + 0.5 + (tz - z) * f, [0.6, 0.2, 0.8]); }
      VF.sfx('teleport', tx + 0.5, ty + 0.5, tz + 0.5, 0.8);
      return true;
    }
    return false;
  },
  // star crystal item: on top of obsidian or bedrock with two free blocks above
  placeCrystal(w, em, t) {
    const b = id(t.state);
    if (b !== B.obsidian && b !== B.bedrock) return false;
    const x = t.x, y = t.y + 1, z = t.z;
    if (w.getBlock(x, y, z) !== 0 && id(w.getBlock(x, y, z)) !== B.fire) return false;
    if (w.getBlock(x, y + 1, z) !== 0) return false;
    if (em.inBox([x, y, z, x + 1, y + 2, z + 1]).some(e => e.isMob && !e.dead)) return false;
    em.spawnMob('star_crystal', x + 0.5, y, z + 0.5, 0, { persistent: true, variant: 0 });
    return true;
  },
  // boss bar for the HUD: the dragon nearest the player in the same world
  bossBar(game) {
    const P = game.player, dr = game.ents && dragonOf(game.ents);
    if (!dr || !P || Math.hypot(dr.x - P.x, dr.z - P.z) > 192) return null;
    return { name: dr.def.display, frac: dr.dying ? 0 : Math.max(0, dr.hp / dr.maxHp) };
  },
};
VF.Starreach = Starreach;

// ================================================================== dragon breath (lingering cloud of Harming)
const BreathCloud = VF.Entity && class extends VF.Entity { // (VF.Entity is missing in the Node world tests)
  constructor(world, x, y, z, r0, r1, life, owner) {
    super(world, x, y, z, 0, 0);
    Object.assign(this, { r0, r1, life, owner, hitT: new Map(), isCloud: true });
  }
  get radius() { return this.r0 + (this.r1 - this.r0) * Math.min(1, this.age / this.life); }
  bb() { const r = this.radius; return [this.x - r, this.y, this.z - r, this.x + r, this.y + 0.5, this.z + r]; }
  tick(em) {
    this.savePrev();
    if (++this.age > this.life) { this.dead = true; return; }
    const r = this.radius;
    for (let i = 0, n = Math.ceil(r * r * 0.12); i < n; i++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r;
      em.effectParticle(this.x + Math.cos(a) * d, this.y + Math.random() * 0.4, this.z + Math.sin(a) * d, [0.7 + Math.random() * 0.25, 0.2 + Math.random() * 0.15, 0.8]);
    }
    if (this.age % 5) return;
    // Harming I (6 damage) at most once a second per target (classic area effect cloud, reapplication delay 20)
    const P = em.player;
    for (const e of [P, ...em.mobs]) {
      if (!e || e === this.owner || (e === P && (!P.alive || P.creative))) continue;
      if (e.type === 'star_dragon' || e.type === 'star_crystal') continue;
      const dx = e.x - this.x, dz = e.z - this.z;
      if (dx * dx + dz * dz > r * r || e.y + (e.h || 1.8) < this.y - 0.5 || e.y > this.y + 1.5) continue;
      const k = e === P ? 'player' : e.uid, last = this.hitT.get(k);
      if (last !== undefined && this.age - last < 20) continue;
      this.hitT.set(k, this.age);
      if (e === P) { P.lastAttackerName = 'Star Dragon'; P.hurt(6, 'magic'); } else e.hurtMagic(6, 'magic');
    }
  }
  render() { /* particles only */ }
};
// a cloud on the ground below (x, y, z)
function breathAt(em, x, y, z, r0, r1, life, owner) {
  const w = em.world;
  let gy = Math.floor(y);
  for (let i = 0; i < 12 && gy > -63 && !VF.SOLID[id(w.getBlock(Math.floor(x), gy - 1, Math.floor(z)))]; i++) gy--;
  return em.add(new BreathCloud(w, x, gy, z, r0, r1, life, owner));
}
Starreach.BreathCloud = BreathCloud;

if (VF.THROWN) VF.THROWN.dragon_fireball = {
  grav: 0, drag: 1, life: 200,
  tick(t, em) { em.effectParticle(t.x - t.vx * 0.5, t.y - t.vy * 0.5, t.z - t.vz * 0.5, [0.75, 0.3, 0.85]); },
  render(t, R, x, y, z, a) {
    const uv = VF.Textures.uv('mob_dragon_fire'), ang = (t.age + a) * 0.3, c = Math.cos(ang), s = Math.sin(ang), r = 0.45;
    R.boxXf(-r, -r, -r, r, r, r, () => uv, null, 15, 15, (px, py, pz) => [x + px * c + pz * s, y + py, z - px * s + pz * c]);
  },
  // the fireball itself does no harm: it leaves a cloud of breath that spreads from radius 3 to 7 over 30 s (the classic rules)
  impact(t, em) {
    breathAt(em, t.x, t.y, t.z, 3, 7, 600, t.shooter);
    em.puff(t.x, t.y, t.z, 20, [0.75, 0.3, 0.85], 2, 0.2);
    VF.sfx('dragon_fireball', t.x, t.y, t.z, 3);
  },
};

// ================================================================== mobs: the star dragon and the star crystal
if (VF.defineMob) (function () {
  const def = VF.defineMob, { part, rnd, clamp, angDiff, yawTo, isPlayer } = VF.MobKit;
  const NECK = 5, TAIL = 12, SEG = 10;
  const SIT = new Set(['scan', 'roar', 'flame']);
  // face texture objects are cached by identity (MobKit.faceUV), so they are made once here
  const D = 'mob_dragon', BODY = { all: D, bottom: 'mob_dragon_belly' }, SNOUT = { all: D, top: 'mob_dragon_belly' }, EYES = { all: null, side: 'mob_dragon_eye' }, JAW = { all: D, top: 'mob_dragon_fire' };
  const IMMUNE = new Set(['bedrock', 'obsidian', 'tearstone', 'starstone', 'iron_bars', 'star_portal', 'star_portal_frame', 'cinder_portal', 'star_gateway'].map(n => B[n]));
  // rotate (x, y, z) by pitch about X, then yaw about Y (same order as the mob renderer)
  const rotPY = (x, y, z, pitch, yaw) => {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), c = Math.cos(yaw), s = Math.sin(yaw);
    const Y = y * cp - z * sp, Z = y * sp + z * cp;
    return [x * c + Z * s, Y, -x * s + Z * c];
  };
  const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

  // ------------------------------------------------------------ the dragon's pose (model units, body frame, -z = front)
  // shared by the model and the hit boxes so the head you see is the head you hit
  function pose(m, a) {
    a = a || 0;
    const t = m.age + a, sit = m.sitK || 0, turn = clamp((m.yawRate || 0) * 10, -0.7, 0.7), look = m.lookRel || 0;
    const o = { neck: [], neckRot: [], tail: [], tailRot: [] };
    let p = [0, 30, -32];
    for (let i = 0; i < NECK; i++) {
      const k = (i + 1) / NECK;
      const yw = turn * 0.12 * (i + 1) * (1 - sit) + look * 0.6 * k * sit;
      const pt = (0.05 * Math.sin(t * 0.05 + i * 0.3) - (m.bodyPitch || 0) * 0.3 * k) * (1 - sit) - 0.26 * (i + 1) * sit;
      o.neck.push(p); o.neckRot.push([pt, yw]);
      p = add3(p, rotPY(0, 0, -SEG, pt, yw));
    }
    o.head = p;
    const last = o.neckRot[NECK - 1];
    o.headRot = [(last[0] * 0.5) * (1 - sit) + (-0.2 + (m.lookPitch || 0) * 0.5) * sit, last[1] + look * 0.4 * sit];
    o.headC = add3(p, rotPY(0, 0, -14, o.headRot[0], o.headRot[1]));
    p = [0, 26, 32];
    for (let i = 0; i < TAIL; i++) {
      const k = (i + 1) / TAIL;
      const yw = -turn * 0.09 * (i + 1) + Math.sin(t * 0.08 - i * 0.45) * 0.12 * k;
      const pt = (0.015 * (i + 1) + Math.sin(t * 0.06 - i * 0.4) * 0.05 * k) * (1 - sit) + (0.1 * (i + 1) - 0.02 * i * i) * sit;
      o.tail.push(p); o.tailRot.push([pt, yw]);
      p = add3(p, rotPY(0, 0, SEG, pt, yw));
    }
    const f = (m.flap || 0) + (m.flapSp || 0.15) * a;
    if (m.dying) { o.wa = Math.sin(f) * 0.7; o.wb = Math.sin(f - 0.8) * 0.5; }
    else { o.wa = (0.15 + Math.sin(f) * 0.55) * (1 - sit) + (-0.35 + Math.sin(f) * 0.12) * sit; o.wb = (Math.sin(f - 0.9) * 0.6 - 0.1) * (1 - sit) + (-0.9 + Math.sin(f - 0.6) * 0.1) * sit; }
    o.jaw = m.jaw || 0;
    o.legs = -1.1 * (1 - sit);
    return o;
  }

  function dragonModel(st) {
    const m = st.mob, o = pose(m, st.a), P = [];
    P.push(part([-16, 12, -32, 16, 38, 32], BODY));
    for (const z of [-24, -6, 12]) P.push(part([-1, 38, z, 1, 44, z + 8], 'mob_dragon_spike'));
    // neck segments with a spike each
    for (let i = 0; i < NECK; i++) {
      const [x, y, z] = o.neck[i], [pt, yw] = o.neckRot[i], r = [pt, yw, 0];
      P.push(part([x - 5, y - 5, z - SEG, x + 5, y + 5, z], D, [x, y, z], r));
      P.push(part([x - 1, y + 5, z - 7, x + 1, y + 8, z - 3], 'mob_dragon_spike', [x, y, z], r));
    }
    // head: skull, upper snout, jaw on its hinge, glowing eyes, horns, nostrils
    const [hx, hy, hz] = o.head, hr = [o.headRot[0], o.headRot[1], 0], hp = [hx, hy, hz];
    P.push(part([hx - 8, hy - 8, hz - 16, hx + 8, hy + 8, hz], D, hp, hr));
    P.push(part([hx - 6, hy - 3, hz - 32, hx + 6, hy + 2, hz - 16], SNOUT, hp, hr));
    P.push(part([hx - 5, hy + 2, hz - 30, hx - 2, hy + 4, hz - 26], 'mob_dragon_spike', hp, hr));
    P.push(part([hx + 2, hy + 2, hz - 30, hx + 5, hy + 4, hz - 26], 'mob_dragon_spike', hp, hr));
    P.push(part([hx - 8.4, hy + 1, hz - 13, hx + 8.4, hy + 3.5, hz - 8], EYES, hp, hr, null, true));
    for (const sx of [-1, 1]) P.push(part([hx + sx * 5 - 1.5, hy + 8, hz - 6, hx + sx * 5 + 1.5, hy + 14, hz - 2], 'mob_dragon_spike', hp, [hr[0] - 0.5, hr[1], 0]));
    const hinge = add3(hp, rotPY(0, -3, -16, hr[0], hr[1]));
    P.push(part([hinge[0] - 6, hinge[1] - 4, hinge[2] - 16, hinge[0] + 6, hinge[1], hinge[2]], JAW, hinge, [hr[0] - o.jaw, hr[1], 0]));
    // tail segments, spikes on every other one
    for (let i = 0; i < TAIL; i++) {
      const [x, y, z] = o.tail[i], [pt, yw] = o.tailRot[i], r = [pt, yw, 0], s = 5 - i * 0.15;
      P.push(part([x - s, y - s, z, x + s, y + s, z + SEG], D, [x, y, z], r));
      if (i % 2 === 0) P.push(part([x - 1, y + s, z + 3, x + 1, y + s + 3, z + 7], 'mob_dragon_spike', [x, y, z], r));
    }
    // wings: bone + membrane, then the tip (its pivot rides on the end of the inner wing)
    for (const sx of [1, -1]) {
      const W = [sx * 16, 32, -16], ra = sx * o.wa, rb = sx * (o.wa + o.wb);
      const box = (x0, y0, z0, x1, y1, z1) => sx > 0 ? [x0, y0, z0, x1, y1, z1] : [-x1, y0, z0, -x0, y1, z1];
      P.push(part(box(16, 29, -19, 72, 35, -13), 'mob_dragon_bone', W, [0, 0, ra]));
      P.push(part(box(16, 31.5, -14, 72, 32.5, 40), 'mob_dragon_wing', W, [0, 0, ra]));
      const T = [W[0] + sx * 56 * Math.cos(o.wa), W[1] + 56 * Math.sin(o.wa), W[2]];
      const tb = (x0, y0, z0, x1, y1, z1) => sx > 0 ? [T[0] + x0, y0, z0, T[0] + x1, y1, z1] : [T[0] - x1, y0, z0, T[0] - x0, y1, z1];
      P.push(part(tb(0, T[1] - 2, -18, 56, T[1] + 2, -14), 'mob_dragon_bone', T, [0, 0, rb]));
      P.push(part(tb(0, T[1] - 0.5, -14, 56, T[1] + 0.5, 34), 'mob_dragon_wing', T, [0, 0, rb]));
    }
    // legs: tucked back in flight, standing when perched
    for (const sx of [-1, 1]) {
      const F = [sx * 11, 18, -20], H = [sx * 13, 20, 18];
      P.push(part([F[0] - 3, F[1] - 16, F[2] - 3, F[0] + 3, F[1], F[2] + 3], D, F, [o.legs, 0, 0]));
      P.push(part([F[0] - 3.5, F[1] - 18, F[2] - 6, F[0] + 3.5, F[1] - 16, F[2] + 3], 'mob_dragon_bone', F, [o.legs, 0, 0]));
      P.push(part([H[0] - 5, H[1] - 18, H[2] - 5, H[0] + 5, H[1], H[2] + 5], D, H, [o.legs * 0.8, 0, 0]));
      P.push(part([H[0] - 5, H[1] - 20, H[2] - 9, H[0] + 5, H[1] - 18, H[2] + 5], 'mob_dragon_bone', H, [o.legs * 0.8, 0, 0]));
    }
    return P;
  }

  // world-space hit boxes [part, bb] (the classic rules: head, neck, body, three tail pieces, two wings)
  function dragonBoxes(m) {
    const o = pose(m, 0), c = Math.cos(m.yaw), s = Math.sin(m.yaw);
    const W = (l, hw, hh, name) => {
      const lx = l[0] / 16, ly = l[1] / 16, lz = l[2] / 16;
      const x = m.x + lx * c + lz * s, z = m.z - lx * s + lz * c, y = m.y + ly;
      return [name, [x - hw, y - hh, z - hw, x + hw, y + hh, z + hw]];
    };
    const mid = (p, r, d) => add3(p, rotPY(0, 0, d, r[0], r[1]));
    return [
      W(o.headC, 1, 1, 'head'), W(mid(o.neck[2], o.neckRot[2], -5), 1.5, 1.5, 'neck'), W([0, 25, 0], 2.5, 1.5, 'body'),
      W(mid(o.tail[2], o.tailRot[2], 5), 1, 1, 'tail'), W(mid(o.tail[5], o.tailRot[5], 5), 1, 1, 'tail'), W(mid(o.tail[8], o.tailRot[8], 5), 1, 1, 'tail'),
      W([56, 32 + Math.sin(o.wa) * 40, 8], 2, 1, 'wing'), W([-56, 32 + Math.sin(o.wa) * 40, 8], 2, 1, 'wing'),
    ];
  }

  // ------------------------------------------------------------ flight
  function flyTo(m, tx, ty, tz, speed, turn) {
    const dx = tx - m.x, dz = tz - m.z, dy = ty - m.y;
    const dYaw = clamp(angDiff(m.yaw, yawTo(dx, dz)), -turn, turn);
    m.yaw += dYaw; m.yawRate += (dYaw - m.yawRate) * 0.2;
    m.speed += (speed - m.speed) * 0.05;
    m.vx = -Math.sin(m.yaw) * m.speed; m.vz = -Math.cos(m.yaw) * m.speed;
    m.vy += (clamp(dy * 0.04, -0.45, 0.45) - m.vy) * 0.08;
  }
  const dist3 = (m, p) => Math.hypot(p[0] - m.x, p[1] - m.y, p[2] - m.z);
  function setPhase(m, ph) {
    m.phase = ph; m.pt = 0; m.goal3 = null; m.charge = 0;
    if (ph === 'roar') { VF.sfx('dragon_roar', m.x, m.y + 2, m.z, 8); m.jawT = 40; }
    if (ph === 'takeoff') VF.sfx('dragon_flap', m.x, m.y + 2, m.z, 6, 0.8);
  }
  // classic holding-pattern nodes: twelve points on a ring of radius 60 around the portal, high over the island
  function nodePos(m, i) {
    const w = m.world, C = center(w), a = TAU * i / 12, x = C[0] + Math.cos(a) * 60, z = C[2] + Math.sin(a) * 60;
    const fx = Math.floor(x), fz = Math.floor(z), ground = w.isReady(fx, fz) ? w.topY(fx, fz) : C[1];
    return [x, Math.max(C[1] + 12, ground + 8) + 8 + Math.random() * 20, z];
  }
  function nearestNode(m) { const C = center(m.world); return ((Math.round(Math.atan2(m.z - C[2], m.x - C[0]) / (TAU / 12)) % 12) + 12) % 12; }
  function toHolding(m) { setPhase(m, 'hold'); m.ni = (nearestNode(m) + m.ndir + 12) % 12; }
  const huntable = P => P && P.alive && !P.creative && P.mode !== 'spectator';
  // reached a node: maybe land (more likely with fewer crystals), maybe strafe the player, else go on round the ring
  function nodeReached(m, em) {
    const n = crystalsOf(em).length, P = em.player, C = center(m.world);
    const pd = huntable(P) ? Math.hypot(P.x - C[0], P.z - C[2]) : Infinity;
    if (rnd(0, n + 2) === 0) { setPhase(m, 'approach'); return; }
    if (pd < 128 && (rnd(0, Math.floor(pd * pd / 512) + 1) === 0 || rnd(0, n + 1) === 0)) { setPhase(m, 'strafe'); return; }
    if (Math.random() < 1 / 8) m.ndir = -m.ndir;
    m.ni = (m.ni + m.ndir + 12) % 12; m.goal3 = nodePos(m, m.ni);
  }
  function headWorld(m) {
    const o = pose(m, 0), c = Math.cos(m.yaw), s = Math.sin(m.yaw), h = add3(o.headC, rotPY(0, 0, -12, o.headRot[0], o.headRot[1]));
    const lx = h[0] / 16, ly = h[1] / 16, lz = h[2] / 16;
    return [m.x + lx * c + lz * s, m.y + ly, m.z - lx * s + lz * c];
  }
  function shoot(m, em, T) {
    const [hx, hy, hz] = headWorld(m), dx = T.x - hx, dy = T.y + 0.9 - hy, dz = T.z - hz, l = Math.hypot(dx, dy, dz) || 1;
    em.spawnThrown('dragon_fireball', hx, hy, hz, dx / l * 1.1, dy / l * 1.1, dz / l * 1.1, m);
    VF.sfx('dragon_shoot', hx, hy, hz, 6); m.jawT = 12;
  }
  function seesFrom(m, T) {
    const [hx, hy, hz] = headWorld(m), dx = T.x - hx, dy = T.y + 1.5 - hy, dz = T.z - hz, l = Math.hypot(dx, dy, dz);
    if (l < 1) return true;
    const h = m.world.raycast(hx, hy, hz, dx / l, dy / l, dz / l, l);
    return !h || !VF.SOLID[id(h.state)];
  }

  // ------------------------------------------------------------ AI phases
  function ai(m, em) {
    const w = m.world, P = em.player, C = center(w);
    m.pt++;
    if (m.dying) { m.vx = m.vy = m.vz = 0; return; }
    if (SIT.has(m.phase)) {
      m.vx = m.vy = m.vz = 0; m.speed = 0;
      const T = huntable(P) && m.dist(P) < 20 && Math.abs(P.y - m.y) <= 10 ? P : null;
      if (T) { m.lookRel += (clamp(angDiff(m.yaw, yawTo(T.x - m.x, T.z - m.z)), -1, 1) - m.lookRel) * 0.15; m.lookPitch += (clamp((T.y + 1.6 - (m.y + 3)) / 6, -0.8, 0.6) - m.lookPitch) * 0.15; }
      else { m.lookRel *= 0.95; m.lookPitch *= 0.95; }
      if (m.phase === 'scan') {
        if (T) { if (m.pt > 25) { setPhase(m, 'roar'); return; } m.yaw += clamp(angDiff(m.yaw, yawTo(T.x - m.x, T.z - m.z)), -0.08, 0.08); }
        if (m.pt >= 100) {
          const far = huntable(P) && m.dist(P) < 150 ? P : null;
          if (far) { m.chargeAt = [far.x, far.y + 1, far.z]; setPhase(m, 'charge'); } else setPhase(m, 'takeoff');
        }
      } else if (m.phase === 'roar') { if (m.pt >= 40) setPhase(m, 'flame'); }
      else if (m.phase === 'flame') {
        m.jawT = Math.max(m.jawT, 2);
        if (m.pt === 10) { // breath on the ground in front of the head (the classic rules)
          const [hx, hy, hz] = headWorld(m), dx = hx - m.x, dz = hz - m.z, l = Math.hypot(dx, dz) || 1;
          breathAt(em, hx + dx / l * 2.5, hy, hz + dz / l * 2.5, 5, 5, 200, m);
          VF.sfx('dragon_breath', hx, hy, hz, 6); m.flames = (m.flames || 0) + 1;
        }
        if (m.pt < 40) { const [hx, hy, hz] = headWorld(m); for (let i = 0; i < 4; i++) em.effectParticle(hx + (Math.random() - 0.5) * 1.5, hy - Math.random() * 1.5, hz + (Math.random() - 0.5) * 1.5, [0.8, 0.3, 0.9]); }
        if (m.pt >= 200) { if (m.flames >= 4) { m.flames = 0; setPhase(m, 'takeoff'); } else setPhase(m, 'scan'); }
      }
      return;
    }
    m.lookRel *= 0.9; m.lookPitch *= 0.9;
    switch (m.phase) {
      case 'hold': {
        if (!m.goal3) m.goal3 = nodePos(m, m.ni);
        flyTo(m, m.goal3[0], m.goal3[1], m.goal3[2], 0.7, 0.07);
        if (dist3(m, m.goal3) < 10 || m.pt > 500) { m.pt = 0; nodeReached(m, em); }
        break;
      }
      case 'strafe': { // fly at the player and spit a fireball once lined up
        if (!huntable(P) || Math.hypot(P.x - m.x, P.z - m.z) > 150 || m.pt > 300) { toHolding(m); break; }
        const d = m.dist(P);
        flyTo(m, P.x, P.y + (d > 30 ? 14 : 6), P.z, 0.8, 0.09);
        if (d < 64 && Math.abs(angDiff(m.yaw, yawTo(P.x - m.x, P.z - m.z))) < 0.18 && seesFrom(m, P)) {
          if (++m.charge >= 5) { shoot(m, em, P); toHolding(m); }
        } else m.charge = Math.max(0, m.charge - 1);
        if (d < 12) toHolding(m);
        break;
      }
      case 'approach': { // head for the portal
        const hd = Math.hypot(C[0] - m.x, C[2] - m.z);
        flyTo(m, C[0], C[1] + 6 + Math.min(30, hd * 0.4), C[2], hd > 30 ? 0.7 : 0.45, 0.1);
        if (hd < 6) setPhase(m, 'land');
        else if (m.pt > 600) toHolding(m);
        break;
      }
      case 'land': { // settle onto the bedrock pillar
        const ty = C[1] + 4, dx = C[0] - m.x, dz = C[2] - m.z;
        m.vx = clamp(dx * 0.08, -0.4, 0.4); m.vz = clamp(dz * 0.08, -0.4, 0.4); m.vy = clamp((ty - m.y) * 0.08, -0.5, 0.2);
        m.speed = Math.hypot(m.vx, m.vz); m.yawRate *= 0.8;
        if (Math.hypot(dx, ty - m.y, dz) < 0.6 || m.pt > 200) {
          m.x = C[0]; m.y = ty; m.z = C[2]; m.vx = m.vy = m.vz = 0;
          m.sitDmg = 0; setPhase(m, 'scan');
        }
        break;
      }
      case 'takeoff': { // climb away from the portal, then circle again
        if (!m.goal3) m.goal3 = [C[0] - Math.sin(m.yaw) * 40, C[1] + 34, C[2] - Math.cos(m.yaw) * 40];
        if (m.pt < 20) { m.vy = 0.35; m.speed = 0.2; m.vx = -Math.sin(m.yaw) * 0.2; m.vz = -Math.cos(m.yaw) * 0.2; }
        else flyTo(m, m.goal3[0], m.goal3[1], m.goal3[2], 0.6, 0.06);
        if (dist3(m, m.goal3) < 10 || m.pt > 160) toHolding(m);
        break;
      }
      case 'charge': { // straight at where the player stood
        const T = m.chargeAt || [C[0], C[1] + 2, C[2]];
        flyTo(m, T[0], T[1], T[2], 1.1, 0.12);
        if (dist3(m, T) < 8 || m.pt > 200) toHolding(m);
        break;
      }
      default: toHolding(m);
    }
  }

  // contact: wings throw things away (5 damage), the head and neck bite (10); blocks in the way are smashed
  function contact(m, em) {
    const P = em.player, boxes = dragonBoxes(m), sit = SIT.has(m.phase);
    const victims = [P, ...em.mobs].filter(e => e && e !== m && e.type !== 'star_crystal' && e.type !== 'star_dragon' && (e !== P || (P.alive && !P.creative)));
    const inside = (e, b) => e.x > b[0] && e.x < b[3] && e.z > b[2] && e.z < b[5] && e.y + (e.h || 1.8) > b[1] && e.y < b[4];
    if (m.hurtTime === 0) for (const [name, b] of boxes) {
      if (name === 'wing' && !sit) {
        const k = [b[0] - 3, b[1] - 2, b[2] - 3, b[3] + 3, b[4] - 1, b[5] + 3], cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2;
        for (const e of victims) if (inside(e, k)) {
          const dx = e.x - cx, dz = e.z - cz, l = Math.max(0.1, Math.hypot(dx, dz));
          e.vx += dx / l * 1.6; e.vz += dz / l * 1.6; e.vy += 0.3;
          if ((e.dragonHitT || 0) < m.age - 2) {
            e.dragonHitT = m.age;
            if (e === P) { P.lastAttackerName = 'Star Dragon'; P.hurt(5, 'mob'); } else e.hurt(5, false, dx, dz, 0, null, m);
          }
        }
      } else if (name === 'head' || name === 'neck') {
        const k = [b[0] - 1, b[1] - 1, b[2] - 1, b[3] + 1, b[4] + 1, b[5] + 1];
        for (const e of victims) if (inside(e, k)) {
          if (e === P) { P.lastAttackerName = 'Star Dragon'; P.lastAttacker = m; P.hurt(10, 'mob'); } else e.hurt(10, false, e.x - m.x, e.z - m.z, 0.4, null, m);
        }
      }
    }
    // smash through blocks (not the Starreach's own stone, obsidian, bedrock or iron bars), classic
    if (sit || !m.world.rules.mobGriefing) return;
    const w = m.world;
    for (const [name, b] of boxes) {
      if (name !== 'head' && name !== 'neck' && name !== 'body') continue;
      for (let x = Math.floor(b[0]); x <= Math.floor(b[3]); x++) for (let y = Math.floor(b[1]); y <= Math.floor(b[4]); y++) for (let z = Math.floor(b[2]); z <= Math.floor(b[5]); z++) {
        const s = w.getBlock(x, y, z), bid = id(s);
        if (!bid || IMMUNE.has(bid) || !w.isReady(x, z)) continue;
        w.setBlock(x, y, z, 0);
        if (Math.random() < 0.2) em.puff(x + 0.5, y + 0.5, z + 0.5, 6, [0.85, 0.85, 0.85], 1, 0.2);
      }
    }
  }

  // the dying dragon rises, spins, bursts with light and drops its XP (the classic rules: 12000 the first time, else 500)
  function dyingTick(m, em) {
    const w = m.world, t = ++m.dying, F = w.dim === 'starreach' ? fightOf(w) : null;
    if (t % 36 === 2) VF.sfx('dragon_death', m.x, m.y + 2, m.z, 12, 1 + t / 400);
    m.y += 0.1; m.yaw += 0.35; m.bodyPitch *= 0.9; m.flap += 0.25;
    if (t % 2 === 0) em.puff(m.x + (Math.random() - 0.5) * 8, m.y + 2 + (Math.random() - 0.5) * 4, m.z + (Math.random() - 0.5) * 8, 6, [1, 0.85, 1], 2, 0.4);
    if (t >= 180 && t <= 200) em.puff(m.x, m.y + 2, m.z, 12, [1, 0.95, 1], 6, 0.6);
    const total = F && !F.prevKilledXp ? 12000 : 500;
    if (t > 150 && t % 5 === 0) em.spawnXp(m.x, m.y + 2, m.z, Math.floor(total * 0.08));
    if (t >= 200) {
      em.spawnXp(m.x, m.y + 2, m.z, Math.floor(total * 0.2));
      if (F) F.prevKilledXp = true;
      m.dead = true;
      Starreach.dragonDied(w, em, m);
    }
  }

  def('star_dragon', { hp: 200, w: 5, h: 3, speed: 0.7, kind: 'hostile', huntsPlayer: false, despawns: false, cat: 'boss', flies: true, selfMove: true, noPush: true,
    alwaysTick: true, farRender: true, fireImmune: true, kbRes: 1, attack: 'none', noFall: true, drops: [], display: 'Star Dragon' },
  dragonModel,
  {
    init(m) {
      Object.assign(m, { phase: 'hold', pt: 0, ni: 0, ndir: Math.random() < 0.5 ? 1 : -1, speed: 0, yawRate: 0, flap: 0, flapSp: 0.15, sitK: 0, lookRel: 0, lookPitch: 0, jaw: 0, jawT: 0, sitDmg: 0, flames: 0, charge: 0, dying: 0 });
      m.hitBoxes = () => dragonBoxes(m);
      m.persistent = true;
    },
    restore(m, o) { m.ni = nearestNode(m); if (o.hp !== undefined && o.hp < 1) { m.dying = 1; m.phase = 'dying'; } }, // saved while dying: die again
    tick(m, em) {
      m.hitPart = null;
      if (m.dying) { dyingTick(m, em); return; }
      const sit = SIT.has(m.phase);
      m.sitK += ((sit ? 1 : 0) - m.sitK) * 0.08;
      m.bodyPitch += ((sit ? 0 : clamp(m.vy * 1.2, -0.45, 0.45)) - m.bodyPitch) * 0.1;
      if (m.jawT > 0) m.jawT--;
      m.jaw += ((m.jawT > 0 ? 0.6 : 0.05) - m.jaw) * 0.3;
      // wing beats: a flap sound on each downstroke
      m.flapSp = sit ? 0.08 : m.phase === 'charge' ? 0.22 : 0.15;
      const f0 = m.flap; m.flap += m.flapSp;
      if (Math.floor((f0 + Math.PI / 2) / TAU) !== Math.floor((m.flap + Math.PI / 2) / TAU)) VF.sfx('dragon_flap', m.x, m.y + 2, m.z, sit ? 3 : 6, 0.9 + Math.random() * 0.2);
      if (Math.random() * 600 < (m.growlT = (m.growlT || 0) + 1)) { m.growlT = -200; VF.sfx('dragon_growl', m.x, m.y + 2, m.z, 8); }
      // healing from the nearest crystal within 32 blocks: 1 HP every half second
      if (!m.crystal || m.crystal.dead || Math.random() < 0.1) {
        let best = null, bd = 32;
        for (const c of crystalsOf(em)) { const d = Math.hypot(c.x - m.x, c.y - m.y, c.z - m.z); if (d < bd) { bd = d; best = c; } }
        m.crystal = best;
      }
      if (m.crystal && m.age % 10 === 0 && m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + 1);
      contact(m, em);
    },
    ai(m, em) { ai(m, em); return true; },
    // the classic rules: only the head takes full damage (other parts damage / 4 + 1); arrows bounce off a perched dragon;
    // being hurt while perched 50+ makes it take off; it cannot be hurt by fire, falling or the void
    hurt(m, a, magic, attacker, proj) {
      const part = m.hitPart; m.hitPart = null;
      if (m.dying) return null;
      if (magic && magic !== 'kill' && magic !== 'thorns') return null;
      const sit = SIT.has(m.phase);
      if (proj && sit) { VF.sfx('hit', m.x, m.y + 2, m.z, 1, 1.6); return null; }
      if (magic !== 'kill' && part !== 'head') a = a / 4 + Math.min(a, 1);
      const eff = m.invul > 10 ? a - m.lastHurt : a;
      if (eff <= 0) return a;
      if (sit) { m.sitDmg += eff; if (m.sitDmg > m.maxHp * 0.25) { m.sitDmg = 0; setPhase(m, 'takeoff'); } }
      VF.sfx('dragon_hurt', m.x, m.y + 2, m.z, 6);
      if (m.hp - eff <= 0) { // start the death sequence instead of the normal death
        m.hp = 0.01; m.dying = 1; m.phase = 'dying'; m.hurtTime = 10; m.vx = m.vy = m.vz = 0; m.crystal = null;
        return null;
      }
      if (attacker && isPlayer(attacker) && m.phase === 'hold' && Math.random() < 0.3) setPhase(m, 'strafe');
      return a;
    },
    // a beam from the crystal that heals it; light rays while dying
    renderExtra(m, R, a, x, y, z) {
      if (m.dying) {
        const t = Math.min(1, (m.dying + a) / 200), n = Math.floor((t + t * t) / 2 * 60), uv = VF.Textures.uv('mob_dragon_ray');
        const r = new VF.Random(432), spin = (m.dying + a) * 0.01, cy = y + 2;
        for (let i = 0; i < n; i++) {
          const yaw = r.next() * TAU + spin * (r.next() - 0.5), pitch = (r.next() - 0.5) * Math.PI, len = (r.next() * 20 + 5 + t * 10) * 0.6, wid = (r.next() * 2 + 1 + t * 2) * 0.15;
          const dx = Math.cos(pitch) * Math.sin(yaw), dy = Math.sin(pitch), dz = Math.cos(pitch) * Math.cos(yaw);
          beam(R, x, cy, z, x + dx * len, cy + dy * len, z + dz * len, wid, uv, true);
        }
      }
    },
  });

  // a box stretched from one point to another (taper: pointed at the start, wide at the end)
  function beam(R, x0, y0, z0, x1, y1, z1, w, uv, taper) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz);
    if (L < 0.01) return;
    const wx = dx / L, wy = dy / L, wz = dz / L;
    let ux = -wz, uz = wx, ul = Math.hypot(ux, uz);
    if (ul < 1e-3) { ux = 1; uz = 0; ul = 1; }
    ux /= ul; uz /= ul;
    const vx = wy * uz, vy = wz * ux - wx * uz, vz = -wy * ux;
    R.boxXf(-w, 0, -w, w, L, w, () => uv, null, 15, 15, (px, py, pz) => {
      const k = taper ? py / L : 1, a = px * k, b = pz * k;
      return [x0 + ux * a + wx * py + vx * b, y0 + wy * py + vy * b, z0 + uz * a + wz * py + vz * b];
    });
  }
  Starreach.beam = beam;

  // ---- star crystal: spins over its bedrock base; any hit makes it explode (power 6), unless the hit was itself an
  // explosion (then it just shatters, as in the classic rules). Keeps a fire burning under it in the Starreach.
  def('star_crystal', { hp: 1, w: 2, h: 2, speed: 0, kind: 'passive', cat: 'misc', despawns: false, attack: 'none', selfMove: true, noPush: true, noFall: true,
    fireImmune: true, display: 'Star Crystal', drops: [] },
  st => {
    const m = st.mob, t = st.age, bob = (Math.sin(t * 0.2) / 2 + 0.5), spin = t * 3 * Math.PI / 180 * 2, c = [0, 14 + bob * 8, 0], P = [];
    if (m.variant) P.push(part([-6, 0, -6, 6, 4, 6], 'bedrock'));
    P.push(part([-8, c[1] - 8, -8, 8, c[1] + 8, 8], 'mob_crystal_glass', c, [0.6155, spin, 0.7854], null, true));
    P.push(part([-6, c[1] - 6, -6, 6, c[1] + 6, 6], 'mob_crystal_glass', c, [0.6155, -spin * 1.3, 0.7854], null, true));
    P.push(part([-3.5, c[1] - 3.5, -3.5, 3.5, c[1] + 3.5, 3.5], 'mob_crystal_core', c, [0.6155, spin * 1.7, 0.7854], null, true));
    return P;
  },
  {
    init(m, o) { if (o.variant !== undefined) m.variant = o.variant; m.persistent = true; },
    tick(m) {
      m.vx = m.vy = m.vz = 0;
      const w = m.world, bx = Math.floor(m.x), by = Math.floor(m.y), bz = Math.floor(m.z);
      if (w.dim === 'starreach' && m.age % 20 === 0 && w.getBlock(bx, by, bz) === 0 && w.isReady(bx, bz)) w.setBlock(bx, by, bz, S(B.fire));
    },
    ai() { return true; },
    hurt(m, a, magic, attacker) {
      if (m.dead || (attacker && attacker.type === 'star_dragon')) return null;
      m.dead = true;
      const em = m.ents, w = m.world;
      // the dragon it was healing takes 10 damage to the head (the classic rules) and may go after the player
      if (em) for (const d of em.list) if (d.type === 'star_dragon' && d.crystal === m && !d.dying) {
        d.crystal = null; d.hitPart = 'head'; d.invul = 0;
        d.hurt(10, false, 0, 0, 0, null, attacker || null);
        if (isPlayer(attacker) && d.phase === 'hold') setPhase(d, 'strafe');
      }
      if (!em) return null;
      if (VF.explode.depth > 0) { em.puff(m.x, m.y + 1, m.z, 16, [1, 0.6, 0.95], 1.2, 0.15); VF.sfx('glass_break', m.x, m.y + 1, m.z, 1.5); return null; }
      VF.explode(w, em, m.x, m.y, m.z, 6, true, { def: { display: 'Star Crystal' }, igniter: attacker });
      return null;
    },
    renderExtra(m, R, a, x, y, z) {
      if (!m.beam) return;
      const bob = Math.sin((m.age + a) * 0.2) / 2 + 0.5;
      beam(R, x, y + (14 + bob * 8) / 16, z, m.beam[0], m.beam[1], m.beam[2], 0.12, VF.Textures.uv('mob_crystal_beam'), false);
    },
  });

  // ---- shellguard (star cities and ships): a box shell stuck to the floor. It opens when a player is within 16 blocks and
  // fires homing bullets (4 damage + 10 s of Levitation); closed, it has 20 armor and arrows glance off; below half health
  // it may teleport to another spot nearby (the classic rules). Drops a shellguard plate half the time.
  const SH_BASE = { all: 'mob_shellguard', top: 'mob_shellguard_inner' }, SH_LID = { all: 'mob_shellguard', bottom: 'mob_shellguard_inner' };
  const SH_HEAD = { all: 'mob_shellguard_head', front: 'mob_shellguard_face' };
  def('shellguard', { hp: 30, w: 1, h: 1, speed: 0, kind: 'hostile', cat: 'monster', despawns: false, attack: 'none', selfMove: true, noPush: true, noFall: true,
    kbRes: 1, display: 'Shellguard', drops: [['shellguard_plate', 0, 1]] },
  st => {
    const m = st.mob, pk = m.peek || 0, lift = pk * 8, spin = pk * 0.8;
    return [
      part([-8, 0, -8, 8, 8, 8], SH_BASE),
      part([-3, 4, -3, 3, 10, 3], SH_HEAD, [0, 7, 0], [0, (m.headYaw || 0), 0]),
      part([-8, 4 + lift, -8, 8, 16 + lift, 8], SH_LID, [0, 0, 0], [0, spin, 0]),
    ];
  },
  {
    init(m) { m.persistent = true; m.peek = 0; m.shootCd = rnd(20, 60); },
    attacked(m, a) { if (isPlayer(a) && !a.creative) m.target = a; return false; },
    hurt(m, a, magic, attacker, proj) {
      const closed = (m.peek || 0) < 0.1;
      if (closed && proj) { VF.sfx('shellguard_open', m.x, m.y + 0.5, m.z, 0.5, 1.6); return null; } // arrows glance off the closed shell
      if (closed && !magic) a = VF.Physics.applyArmor(a, 20, 0);
      if (m.hp - a < m.maxHp / 2 && Math.random() < 0.25) m.wantTp = true;
      return a;
    },
    ai(m, em) {
      m.vx = m.vy = m.vz = 0;
      const w = m.world, P = em.player, bx = Math.floor(m.x), by = Math.floor(m.y), bz = Math.floor(m.z);
      if (m.wantTp || (m.age % 20 === 0 && !VF.SOLID[id(w.getBlock(bx, by - 1, bz))])) { m.wantTp = false; shellguardHop(m, em); }
      let T = m.target;
      if (T && (!living(T) || (isPlayer(T) && T.creative) || m.dist(T) > 20)) T = m.target = null;
      if (!T && P && P.alive && !P.creative && m.dist(P) < 16 && m.canSee(P)) T = m.target = P;
      if (!T && m.idle > 0) m.idle--; else if (!T && Math.random() < 1 / 400) m.idle = rnd(40, 120);
      const want = T ? 1 : m.idle > 0 ? 0.3 : 0, was = m.peek || 0;
      m.peek = was + clamp(want - was, -0.05, 0.05);
      if (was === 0 && m.peek > 0) VF.sfx('shellguard_open', m.x, m.y + 0.5, m.z, 0.6);
      if (T) {
        m.headYaw = angDiff(m.yaw, yawTo(m, T));
        if (--m.shootCd <= 0 && m.peek > 0.5) {
          m.shootCd = rnd(20, 110);
          const ty = T.y + (T.eyeY !== undefined ? (T.eyeY - T.y) * 0.6 : 0.9), dx = T.x - m.x, dy = ty - (m.y + 0.5), dz = T.z - m.z, l = Math.hypot(dx, dy, dz) || 1;
          em.spawnThrown('shellguard_bullet', m.x, m.y + 1.1, m.z, dx / l * 0.15, 0.15, dz / l * 0.15, m, { target: T });
          VF.sfx('shellguard_shoot', m.x, m.y + 0.5, m.z, 0.8);
        }
      } else m.headYaw = (m.headYaw || 0) * 0.9;
      return true;
    },
  });
  function shellguardHop(m, em) {
    const w = m.world;
    for (let k = 0; k < 10; k++) {
      const x = Math.floor(m.x) + rnd(-8, 8), z = Math.floor(m.z) + rnd(-8, 8), y = VF.MobKit.findFloor(w, x, z, Math.floor(m.y) - 8);
      if (y === null || !w.isReady(x, z) || Math.abs(y - m.y) > 8 || VF.SOLID[id(w.getBlock(x, y, z))] || VF.FLUID[id(w.getBlock(x, y, z))]) continue;
      if (em.inBox([x, y, z, x + 1, y + 1, z + 1]).some(e => e.isMob && e !== m && !e.dead)) continue;
      em.puff(m.x, m.y + 0.5, m.z, 12, [0.6, 0.2, 0.8], 0.6, 0.1);
      m.x = x + 0.5; m.y = y; m.z = z + 0.5; m.savePrev(); m.peek = 0;
      VF.sfx('teleport', m.x, m.y + 0.5, m.z, 0.7);
      return true;
    }
    return false;
  }
  // the shellguard's bullet: drifts and homes in on its target; 4 damage and Levitation on a hit
  if (VF.THROWN) VF.THROWN.shellguard_bullet = {
    grav: 0, drag: 1, life: 300,
    tick(t, em) {
      t.ownerSafe = true;
      const T = t.opts.target;
      if (T && living(T)) {
        const ty = T.y + (T.eyeY !== undefined ? (T.eyeY - T.y) * 0.6 : 0.6), dx = T.x - t.x, dy = ty - t.y, dz = T.z - t.z, l = Math.hypot(dx, dy, dz) || 1;
        t.vx += (dx / l * 0.18 - t.vx) * 0.06; t.vy += (dy / l * 0.18 - t.vy) * 0.06; t.vz += (dz / l * 0.18 - t.vz) * 0.06;
      }
      if (t.age % 2 === 0) em.effectParticle(t.x, t.y, t.z, [0.95, 0.9, 0.95]);
    },
    render(t, R, x, y, z, a) {
      const uv = VF.Textures.uv('mob_shellguard_bullet'), ang = (t.age + a) * 0.35, c = Math.cos(ang), s = Math.sin(ang), r = 0.16;
      R.boxXf(-r, -r, -r, r, r, r, () => uv, null, 15, 15, (px, py, pz) => [x + px * c + pz * s, y + py, z - px * s + pz * c]);
    },
    impact(t, em, e, bh, hit) {
      if (e && e.type === 'shellguard') return;
      if (e && hit(4, 'mob') !== false) VF.Effects.add(e, 'levitation', 200, 0); // (a raised shield stops it)
      em.puff(t.x, t.y, t.z, 10, [0.95, 0.9, 0.95], 0.5, 0.08);
      VF.sfx('shellguard_open', t.x, t.y, t.z, 0.5, 1.8);
    },
  };
})();
// pearls thrown into a gateway (Starreach.pearlTick)
if (VF.THROWN && VF.THROWN.warp_pearl) VF.THROWN.warp_pearl.tick = (t, em) => Starreach.pearlTick(t, em);
})(globalThis.VF = globalThis.VF || {});
