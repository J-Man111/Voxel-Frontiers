// Voxel Frontier - the Sere (2026-12-16). A third surface dimension built like the Frontier: the same terrain generator,
// caves, ores, trees, biomes and most structures (with its own seed), the same mobs and mechanics, all in the Sere's own style.
//  - SereGen extends WorldGen: every finished chunk is remapped to the Sere blocks (blocks.js: def.sereOf, VF.SERE_OF) and
//    the Sere biomes (biomes.js: VF.SERE_BIOME); it has its own structure manager (gen.structs).
//  - Look: dusky plum stone with layered strata, pale gold sand, teal grass and leaves (biome tints), sea-glass water, amber
//    glimmer crystals; an apricot sky with a ringed sun and a teal moon; sand motes drifting down in the air.
//  - Mobs: the Frontier's mobs; while in the Sere they wear Sere skins (every mob tile gets a graded 'sere_' twin) and carry
//    glowing crystal shards.
//  - Sere portals: a 4x5 (up to 21x21) frame of sieve frames, lit by turning an hourglass inside it; 1:1 coordinates.
//  - Glimmer ore (Sere only) -> glimmer shards -> glimmer lamps, long-burning fuel and torches.
// The Sere is a World ('<id>@sere') that main.js switches to; world.js picks VF.SereGen for dim 'sere'.
(function (VF) {
'use strict';
const B = VF.B, BL = VF.BLOCKS, S = VF.state, id = s => s & 1023;

// ================================================================== textures
const T = VF.Textures, G = T.G, add = T.add, TINT_A = T.paint.TINT_A;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const lum = c => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
const sat = c => { const mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]); return mx ? (mx - mn) / mx : 0; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
const ramp = stops => t => { t = clamp01(t); const f = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)); return mix(stops[i], stops[i + 1], f - i); };

// the Sere's palettes (dark -> light)
const PAL = {
  stone:  [[66, 48, 70], [118, 94, 110], [166, 138, 140], [204, 180, 164], [232, 216, 196]],
  deep:   [[22, 16, 34], [44, 34, 60], [70, 56, 88], [98, 84, 116], [130, 116, 146]],
  veil:   [[70, 60, 100], [110, 98, 140], [150, 138, 176], [186, 176, 206], [214, 208, 230]],
  pearl:  [[150, 150, 162], [190, 196, 202], [220, 226, 226], [240, 244, 240], [255, 255, 250]],
  soil:   [[44, 26, 40], [82, 52, 66], [118, 80, 90], [150, 108, 110], [178, 138, 130]],
  sand:   [[168, 128, 96], [206, 170, 128], [230, 204, 156], [244, 226, 186], [255, 244, 214]],
  rust:   [[120, 50, 40], [170, 84, 56], [204, 118, 76], [226, 152, 100], [242, 190, 140]],
  gravel: [[50, 40, 56], [94, 80, 96], [138, 122, 134], [176, 162, 168], [210, 200, 200]],
  clay:   [[110, 120, 150], [140, 150, 176], [168, 176, 198], [192, 198, 214], [214, 218, 230]],
  ash:    [[150, 140, 160], [186, 178, 194], [212, 206, 218], [232, 228, 236], [246, 244, 250]],
  mob:    [[34, 22, 52], [92, 58, 92], [168, 108, 110], [224, 168, 118], [250, 230, 196]],
  duskwood_bark: [[34, 22, 40], [66, 44, 72], [98, 70, 100], [130, 100, 126], [160, 130, 150]],
  duskwood_wood: [[60, 34, 44], [110, 64, 72], [150, 96, 96], [184, 130, 120], [210, 166, 150]],
  ashpine_bark:  [[40, 40, 52], [78, 80, 96], [116, 118, 134], [150, 152, 166], [186, 188, 198]],
  ashpine_wood:  [[90, 84, 86], [140, 132, 128], [180, 170, 160], [210, 200, 186], [232, 224, 210]],
  ashpine_leaf:  [[40, 60, 80], [70, 100, 120], [110, 140, 160], [150, 180, 196], [190, 214, 226]],
  glimmerbark_bark: [[70, 60, 50], [150, 130, 100], [210, 196, 170], [236, 228, 210], [250, 246, 236]],
  glimmerbark_wood: [[100, 66, 30], [150, 104, 50], [196, 146, 72], [226, 184, 104], [244, 214, 150]],
  glimmerbark_leaf: [[90, 40, 20], [150, 80, 30], [210, 130, 50], [240, 180, 80], [255, 224, 150]],
};
const AMBER = [246, 196, 112], TEAL = [96, 220, 204];

// Grade a tile onto a palette: each pixel's brightness (stretched over the tile's range) picks a colour on the ramp. The Sere's
// marks on every graded tile: a faint diagonal "windblown" grain, and on stone the wavering strata of settled layers.
// o: orig (keep that much of the old colour), keep(c) (leave such pixels: ore crystals, eyes), strata, glint (chance of a
// pale gold glint), tint ('keep' leaves tint-marker pixels for the biome colour; 'color' grades them into solid pixels)
function grade(p, stops, o = {}) {
  const R = ramp(stops), px = [];
  let lo = 1, hi = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const c = p.get(x, y);
    if (!c[3] || (c[3] === TINT_A && o.tint !== 'color')) continue;
    if (o.keep && o.keep(c)) { if (o.boost) p.set(x, y, mul(c, o.boost), c[3]); continue; }
    const l = lum(c); if (l < lo) lo = l; if (l > hi) hi = l;
    px.push([x, y, c, l]);
  }
  const flat = hi - lo < 0.04, span = flat ? 1 : hi - lo, base = flat ? lo - 0.5 : lo, ph = (p.r.next() * 6) | 0;
  for (const [x, y, c, l] of px) {
    let t = 0.08 + (l - base) / span * 0.84;
    if (o.strata) { const k = (y + Math.round(Math.sin(x * 0.7 + ph) * 1.2) + 64) % 5; if (k === 0) t -= 0.13; else if (k === 1) t += 0.05; }
    let col = R(t);
    if (o.orig) col = mix(col, c, o.orig);
    if (o.grain !== false && (x * 3 + y * 7 + ph) % 13 === 0) col = mul(col, 1.08);
    if (o.glint && p.r.chance(o.glint)) col = mix(col, o.glintCol || [255, 240, 190], 0.6);
    p.set(x, y, col, c[3] === TINT_A ? 255 : c[3]);
  }
}
// saplings: green parts take the leaf colour, the rest the bark colour (shape kept)
function recolor(p, leaf, bark) {
  const L = ramp(leaf), K = ramp(bark);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const c = p.get(x, y); if (!c[3]) continue;
    const green = c[1] > c[0] && c[1] >= c[2];
    p.set(x, y, (green ? L : K)(0.15 + lum(c) * 0.85), 255);
  }
}
// grass tufts: a few seed heads in another colour (not tinted) at the top of the blades
function tips(p, col, chance) {
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) if (p.alpha(x, y)) { if (p.r.chance(chance)) p.set(x, y, col); break; }
}
const ORE = c => sat(c) > 0.25 || lum(c) < 0.14;

// how each Sere block's tiles are made from its Frontier block's tiles
const woodOf = n => n.split('_')[0];
function styleFor(name, face) {
  const w = woodOf(name);
  if (name === 'serestone' || name === 'smooth_serestone') return p => grade(p, PAL.stone, { strata: true });
  if (name === 'cobbled_serestone' || name.endsWith('sere_bricks')) return p => grade(p, PAL.stone);
  if (name === 'deep_serestone') return p => grade(p, PAL.deep, { strata: true });
  if (name === 'cobbled_deep_serestone') return p => grade(p, PAL.deep);
  if (name === 'veilstone') return p => grade(p, PAL.veil, { strata: true });
  if (name === 'glimmerstone') return p => grade(p, PAL.pearl, { glint: 0.06, glintCol: TEAL });
  if (name === 'dusk_grass') return face === 'top'
    ? p => { grade(p, PAL.soil); for (let k = 0; k < 5; k++) p.set(p.r.nextInt(16), p.r.nextInt(16), AMBER); }
    : p => grade(p, PAL.soil);
  if (name === 'sere_soil') return p => grade(p, PAL.soil);
  if (name === 'sere_sand') return p => grade(p, PAL.sand, { glint: 0.03 });
  if (name === 'rust_sand') return p => grade(p, PAL.rust, { glint: 0.02 });
  if (name === 'siltstone') return p => grade(p, PAL.sand, { strata: face === 'side' });
  if (name === 'rust_siltstone') return p => grade(p, PAL.rust, { strata: face === 'side' });
  if (name === 'sere_gravel') return p => grade(p, PAL.gravel);
  if (name === 'sere_clay') return p => grade(p, PAL.clay);
  if (name.startsWith('ashfall')) return p => grade(p, PAL.ash, { glint: 0.02 });
  if (name.startsWith('deep_sere_') && name.endsWith('_ore')) return p => grade(p, PAL.deep, { keep: ORE, boost: 1.08 });
  if (name.startsWith('sere_') && name.endsWith('_ore')) return p => grade(p, PAL.stone, { keep: ORE, boost: 1.08 });
  if (name.endsWith('_log')) return face === 'end' ? p => grade(p, PAL[w + '_wood']) : p => grade(p, PAL[w + '_bark'], { glint: w === 'glimmerbark' ? 0.04 : 0, glintCol: AMBER });
  if (name.endsWith('_planks')) return p => grade(p, PAL[w + '_wood']);
  if (name.endsWith('_leaves')) return w === 'duskwood' ? p => grade(p, PAL.duskwood_bark) // tinted leaves keep their markers (biome teal)
    : p => grade(p, PAL[w + '_leaf'], { tint: 'color', glint: w === 'glimmerbark' ? 0.05 : 0, glintCol: [255, 240, 170] });
  if (name.endsWith('_sapling')) return p => recolor(p, w === 'duskwood' ? [[20, 70, 70], [60, 150, 140], [140, 220, 200]] : PAL[w + '_leaf'], PAL[w + '_bark']);
  if (name === 'dusk_tuft') return p => tips(p, AMBER, 0.35);
  if (name === 'ash_fern') return p => tips(p, [196, 170, 230], 0.25);
  return null;
}
// Sere-only tiles and the Sere's flowers (their own shapes)
const stem = (p, x0, top, col = [64, 146, 136]) => { for (let y = top; y < 16; y++) p.set(x0 + ((y % 4 === 0) ? 1 : 0), y, col); p.set(x0 - 1, 12, col); p.set(x0 + 2, 13, col); p.set(x0 - 2, 11, col); };
const OWN = {
  emberbell: p => { p.clear(); stem(p, 7, 7); // an orange bell hanging open, a gold clapper
    for (let y = 2; y <= 7; y++) { const w = Math.min(3, 1 + ((y - 2) >> 1)); for (let x = 7 - w; x <= 8 + w; x++) p.set(x, y, y === 7 ? [255, 188, 110] : mix([214, 92, 40], [246, 140, 60], (x - 7 + w) / (2 * w + 1))); }
    p.set(7, 8, [255, 220, 130]); p.set(8, 8, [255, 220, 130]); p.set(6, 3, [255, 170, 100]); },
  driftlily: p => { p.clear(); stem(p, 7, 8); // a pale star lily with a blue throat
    for (const [dx, dy] of [[0, -3], [0, -2], [-3, 0], [-2, 0], [3, 0], [2, 0], [-2, 2], [2, 2], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1]]) p.set(7 + dx, 5 + dy, [200, 226, 250]);
    p.set(7, 5, [110, 140, 225]); p.set(7, 4, [150, 180, 240]); p.set(6, 5, [150, 180, 240]); p.set(8, 5, [150, 180, 240]); },
  serebloom: p => { p.clear(); stem(p, 7, 8); // a violet puff with gold seeds
    for (let y = 1; y <= 9; y++) for (let x = 3; x <= 12; x++) { const d = (x - 7.5) ** 2 + (y - 5) ** 2; if (d < 13) p.set(x, y, p.r.chance(0.18) ? [250, 210, 120] : mix([130, 76, 180], [196, 140, 232], clamp01(1 - (y - 1) / 9))); } },
  sieve_frame: p => { // sandstone border round a gold sieve lattice
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const e = Math.min(x, y, 15 - x, 15 - y);
      let c;
      if (e < 2) c = e === 0 ? (x === 0 || y === 0 ? [236, 212, 166] : [150, 118, 86]) : [214, 186, 140];
      else if (x % 4 === 1 || y % 4 === 1) c = (x % 4 === 1 && y % 4 === 1) ? [255, 226, 140] : [222, 170, 70];
      else c = mix([58, 34, 56], [92, 58, 84], p.r.next());
      p.set(x, y, mul(c, 0.94 + p.r.next() * 0.1));
    } },
  sere_portal: p => { // a slow amber whirl with plum gaps and teal sparks (alpha 190: 200 would be the tint marker)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const a = Math.atan2(y - 7.5, x - 7.5), r = Math.hypot(x - 7.5, y - 7.5), v = (Math.sin(a * 3 + r * 0.9) + 1) / 2;
      let c = mix([110, 50, 110], [250, 190, 90], v);
      if (p.r.chance(0.05)) c = TEAL;
      p.set(x, y, c, 190);
    } },
  glimmer_lamp: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const e = Math.min(x, y, 15 - x, 15 - y), r = Math.hypot(x - 7.5, y - 7.5);
      p.set(x, y, e === 0 ? [170, 128, 70] : (x === 7 || x === 8 || y === 7 || y === 8) && e > 1 ? [255, 226, 150] : mix([255, 244, 200], [110, 210, 196], clamp01(r / 8)));
    } },
  hourglass: p => { p.clear(); // gold caps, two glass bulbs, sand running through the neck
    for (const y of [1, 2, 13, 14]) for (let x = 3; x <= 12; x++) p.set(x, y, y === 1 || y === 13 ? [246, 206, 96] : [196, 146, 48]);
    for (let y = 3; y <= 12; y++) {
      const w = Math.round(0.5 + Math.abs(y - 7.5) * 0.75);
      p.set(7 - w, y, [200, 230, 240]); p.set(8 + w, y, [170, 206, 224]);
      for (let x = 8 - w; x <= 7 + w; x++) if ((y >= 9 && y - 9 >= 3 - w + 1) || (y <= 5 && y >= 4)) p.set(x, y, [240, 198, 120]);
    }
    p.set(7, 7, [240, 198, 120]); p.set(8, 8, [240, 198, 120]); p.set(7, 9, [240, 198, 120]); },
  glimmer_shard: p => { p.clear(); // a long crystal, teal with a gold core
    for (let k = 0; k < 11; k++) { const x = 3 + k, y = 12 - k; for (let d = -1; d <= 1; d++) p.set(x + d, y, d === 0 ? [255, 222, 140] : d < 0 ? [140, 236, 222] : [50, 140, 140]); }
    p.set(14, 1, [255, 250, 220]); },
  sere_shard: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, mix([255, 230, 160], [230, 140, 70], (x + y) / 30)); },
  sere_mote: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, [255, 236, 200]); },
  sky_sere_sun: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const r = Math.hypot(x - 7.5, y - 7.5); p.set(x, y, r < 3.6 ? [255, 238, 190] : r < 4.6 ? [200, 150, 120] : r > 5.6 && r < 6.9 ? [230, 150, 140] : [0, 0, 0]); } },
  sky_sere_moon: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const a = Math.hypot(x - 7.5, y - 7.5), b = Math.hypot(x - 10, y - 6); p.set(x, y, a < 5.5 && b > 4.2 ? [140, 230, 220] : [0, 0, 0]); } },
  sky_sere_cloud: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, y % 5 === 0 ? [255, 236, 214] : [255, 214, 190], 190); },
};
const glimmerOre = (src, pal) => p => {
  G[src](p); grade(p, pal, { strata: true });
  for (let k = 0; k < 4; k++) {
    const cx = 2 + p.r.nextInt(12), cy = 2 + p.r.nextInt(12);
    for (const [dx, dy, c] of [[0, 0, [255, 222, 130]], [1, 0, TEAL], [-1, 0, TEAL], [0, 1, [48, 130, 128]], [0, -1, [170, 246, 234]], [1, 1, [48, 130, 128]]]) p.set(cx + dx, cy + dy, c);
  }
};
OWN.glimmer_ore = glimmerOre('stone', PAL.stone);
OWN.deep_glimmer_ore = glimmerOre('darkslate', PAL.deep);
for (const [n, f] of Object.entries(OWN)) add(n, f);

// each Sere block: its textures are derived from its Frontier block's (one 'sere_<tile>' per source tile)
const OWN_FLOWERS = { emberbell: 1, driftlily: 1, serebloom: 1 };
for (const def of BL) {
  if (!def.sereOf) continue;
  if (OWN_FLOWERS[def.name]) { def.tex = { all: def.name }; continue; }
  const base = BL[B[def.sereOf]], tex = {};
  for (const [face, src] of Object.entries(base.tex)) {
    if (!src) { tex[face] = src; continue; }
    const name = 'sere_' + src, style = styleFor(def.name, face);
    if (T.index[name] === undefined) add(name, style ? p => { G[src](p); style(p); } : p => G[src](p));
    tex[face] = name;
  }
  def.tex = tex;
}
// every mob tile gets a Sere twin ('sere_mob_...'), made when the atlas is built so tiles from later scripts are included.
// Mobs in the Sere are drawn with them (mobs.js render -> VF.Sere.mobTex). Eyes and glowing parts stay as they are.
const sereMob = src => p => { G[src](p); grade(p, PAL.mob, { orig: 0.45, keep: c => lum(c) > 0.86 || (sat(c) > 0.55 && lum(c) > 0.45) }); };
const buildAtlas0 = T.buildAtlas;
T.buildAtlas = function () {
  for (const n of T.names.slice()) if (n.startsWith('mob_') && T.index['sere_' + n] === undefined) add('sere_' + n, sereMob(n));
  return buildAtlas0.apply(this, arguments);
};

// ================================================================== mobs in the Sere: skins and crystal shards
const MOBTEX_S = new Map(), MOBTEX_O = new WeakMap();
const twin = n => (typeof n === 'string' && n.startsWith('mob_') && T.index['sere_' + n] !== undefined) ? 'sere_' + n : n;
function mobTex(tex) {
  if (tex === null || tex === undefined) return tex;
  if (typeof tex === 'string') { let r = MOBTEX_S.get(tex); if (r === undefined) MOBTEX_S.set(tex, r = twin(tex)); return r; }
  let r = MOBTEX_O.get(tex);
  if (!r) { r = {}; for (const k in tex) r[k] = twin(tex[k]); MOBTEX_O.set(tex, r); }
  return r;
}
// two amber shards grow from the top of the mob's biggest part (they move with it); not on carts, boats or big bosses
function mobParts(m, parts) {
  const d = m.def;
  if (d.cart || d.boat || d.selfMove || d.sereNative || m.deathTime) return parts; // (sereNative: the Sere's own mobs, sere_mobs.js)
  let body = null, best = 40;
  for (const p of parts) {
    if (!p || (p.tex && p.tex.east && !p.tex.all)) continue; // (held items)
    const b = p.box, v = (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);
    if (v > best) { best = v; body = p; }
  }
  if (!body) return parts;
  const [x0, y0, z0, x1, y1, z1] = body.box, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const s = Math.max(0.6, Math.min(1.3, (x1 - x0) * 0.12)), h = Math.min(3.6, (y1 - y0) * 0.35 + 1);
  const P = VF.MobKit.part;
  return parts.concat([
    P([cx - s, y1, cz - s, cx + s, y1 + h, cz + s], 'sere_shard', body.pivot, body.rot, null, true),
    P([cx + s * 0.9, y1, cz + s * 0.6, cx + s * 2.1, y1 + h * 0.6, cz + s * 1.8], 'sere_shard', body.pivot, body.rot, null, true),
  ]);
}

// ================================================================== the generator
const REMAP = new Uint16Array(65536);
(function () {
  const DOUBLE = { tall_grass: 'dusk_tuft', large_fern: 'ash_fern', sunflower: 'emberbell', rose_bush: 'emberbell', lilac: 'serebloom', peony: 'serebloom' };
  const D = new Int16Array(1024).fill(-1);
  for (const [k, v] of Object.entries(DOUBLE)) if (B[k] !== undefined) D[B[k]] = B[v];
  for (let s = 0; s < 65536; s++) {
    const b = s & 1023, m = s >>> 10;
    if (D[b] >= 0) REMAP[s] = (m & 1) ? 0 : D[b];                 // two-block plants: the bottom becomes a Sere plant, the top goes
    else REMAP[s] = VF.SERE_OF[b] >= 0 ? VF.SERE_OF[b] | (m << 10) : s;
  }
})();
// the Sere skips the structures that lead elsewhere (strongholds' Star portals, ruined Cinder portals)
const NO_STRUCT = new Set(['stronghold', 'ruined_portal']);
const SEED_SALT = 0x51f75eed;
class SereGen extends VF.WorldGen {
  constructor(seed) {
    super((seed ^ SEED_SALT) >>> 0);
    this.sere = true;
    const types = {};
    for (const [k, v] of Object.entries(VF.STRUCTURE_TYPES)) if (!NO_STRUCT.has(k)) types[k] = v;
    Object.assign(types, VF.SERE_TYPES || {}); // the Sere's own structures (sere_mobs.js: the sunken vault)
    this.structs = new VF.StructureManager(this, types);
  }
  // structures go through VF.Structures.mgr (the Frontier's): swap in the Sere's while decorating
  decorate(world, chunk, A) {
    const mgr0 = VF.Structures.mgr; VF.Structures.mgr = this.structs;
    try { super.decorate(world, chunk, A); } finally { VF.Structures.mgr = mgr0; }
  }
  // nothing writes into a chunk after this (its neighbours are decorated), so turn it into the Sere
  finalize(chunk) {
    super.finalize(chunk);
    const bl = chunk.blocks;
    for (let i = 0; i < bl.length; i++) { const s = bl[i]; if (s) bl[i] = REMAP[s]; }
    const SB = VF.SERE_BIOME, bi = chunk.biomes;
    for (let i = 0; i < bi.length; i++) if (SB[bi[i]] >= 0) bi[i] = SB[bi[i]];
    // glimmer ore (the Sere's own): 5 small veins a chunk, y -56..96, in serestone or deep serestone
    const r = new VF.Random(VF.hash2(this.seed ^ 0x6c1a3, chunk.cx, chunk.cz)), G1 = B.glimmer_ore, G2 = B.deep_glimmer_ore;
    for (let k = 0; k < 5; k++) {
      let x = r.nextInt(16), y = r.range(-56, 96), z = r.nextInt(16);
      for (let n = 2 + r.nextInt(4); n > 0; n--) {
        const i = ((y + 64) << 8) | (z << 4) | x, b = bl[i];
        if (b === B.serestone) bl[i] = G1; else if (b === B.deep_serestone) bl[i] = G2;
        x = Math.max(0, Math.min(15, x + r.range(-1, 1))); y += r.range(-1, 1); z = Math.max(0, Math.min(15, z + r.range(-1, 1)));
      }
    }
  }
}
VF.SereGen = SereGen;

// ================================================================== Sere portals (the Cinderdeep portal code with sieve frames)
const SerePortal = Object.assign(Object.create(VF.CinderPortal), {
  dims: ['frontier', 'sere'], frameId: () => B.sieve_frame, portalId: () => B.sere_portal, listKey: 'serePortals', lightSound: 'portal_light',
});
VF.SerePortal = SerePortal;

// ================================================================== ambience: sand motes drifting down through the air
function tick(world, ents, P) {
  if (!P || !ents.particles || Math.random() > 0.7) return;
  const x = P.x + (Math.random() - 0.5) * 24, z = P.z + (Math.random() - 0.5) * 24, y = P.y + 2 + Math.random() * 10;
  if (world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))) return;
  const uv = T.uv('sere_mote'), du = (uv[2] - uv[0]) / 4, dv = (uv[3] - uv[1]) / 4;
  ents.particles.push(new VF.Particle(world, x, y, z, 0.012 + Math.random() * 0.01, -0.012, (Math.random() - 0.5) * 0.01,
    [uv[0] + du, uv[1] + dv, uv[0] + 2 * du, uv[1] + 2 * dv], 0, 80 + Math.floor(Math.random() * 60), 0.035 + Math.random() * 0.02,
    Math.random() < 0.2 ? [0.6, 1, 0.95] : [1, 0.85, 0.6], 0.0004));
}

VF.Sere = {
  mobTex, mobParts, tick, REMAP, PAL,
  // a block accessor that writes Sere blocks (a Sere sapling growing: the tree code places Frontier logs and leaves)
  access(A) { return Object.assign(Object.create(A), { set: (x, y, z, s) => A.set(x, y, z, REMAP[s & 65535]) }); },
};
})(globalThis.VF = globalThis.VF || {});
