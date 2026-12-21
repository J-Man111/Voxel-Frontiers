// Voxel Frontier - the newer Frontier: biome variants (sunflower plains, ice spikes, old growth birch / spruce, savanna
// plateau, highwind savanna / forest / gravelly hills, bamboo jungle, mangrove swamp, wooded / eroded badlands, mushroom
// fields, cherry grove, ghostwood garden), cave biomes (lush caves, dripstone caves, hushed depths), aquifers, ore veins, cave
// pillars, amethyst geodes, fossils, desert wells, and the trees and plants that go with them.
// Worlds made before this file keep their old terrain where it was already generated: World.legacyChunks lists those chunks
// (from the save), and every change here is skipped inside them (gen.isNew(cx, cz)).
(function (VF) {
'use strict';
const B = VF.B, S = VF.state, BL = VF.BLOCKS;
const { clamp, lerp, smoothstep } = VF;
const id = s => s & 1023, meta = s => s >>> 10;
const SEA = VF.SEA_LEVEL;

// ================================================================== textures
if (VF.Textures) (function () {
  const T = VF.Textures, P = T.paint, add = T.add;
  const { noisy, vary, mul, mix, rect, planks, logSide, logTop, leaves, stoneTex, dirtTex, sandTex, crack, flower, sapling, crossPlant, bricks, bordered, ore, speckled } = P;
  const A = P.TINT_A;
  // repaint a tinted (alpha 200) pattern in a fixed colour: g/200 of `col`, opaque
  const recolor = (gen, col, keepTint) => p => { gen(p); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const a = p.alpha(x, y); if (a === A && !keepTint) { const g = p.get(x, y)[0] / 175; p.set(x, y, mul(col, g)); } } };
  const blossom = (base, petal, n) => p => { recolor(leaves(0.82), base)(p); for (let i = 0; i < n; i++) { const x = p.r.nextInt(15), y = p.r.nextInt(15); p.set(x, y, petal); p.set(x + 1, y, mul(petal, 0.88)); p.set(x, y + 1, mul(petal, 0.8)); } };
  const tile = (name, fn) => add(name, fn);
  // ---- woods
  tile('mangrove_log', logSide([84, 66, 41])); tile('mangrove_log_top', logTop([118, 54, 48], [84, 66, 41]));
  tile('cherry_log', logSide([54, 33, 44])); tile('cherry_log_top', logTop([226, 178, 172], [54, 33, 44]));
  tile('ghost_oak_log', logSide([88, 80, 77])); tile('ghost_oak_log_top', logTop([236, 226, 222], [88, 80, 77]));
  tile('mangrove_planks', planks([118, 54, 48])); tile('cherry_planks', planks([226, 178, 172])); tile('ghost_oak_planks', planks([228, 218, 214]));
  tile('mangrove_leaves', leaves(0.8));
  tile('cherry_leaves', blossom([232, 160, 196], [252, 214, 230], 10));
  tile('ghost_oak_leaves', recolor(leaves(0.82), [150, 156, 140]));
  tile('azalea_leaves', recolor(leaves(0.82), [98, 130, 42]));
  tile('flowering_azalea_leaves', blossom([98, 130, 42], [214, 110, 220], 8));
  tile('mangrove_propagule', crossPlant(p => { for (let y = 2; y < 13; y++) p.set(7, y, [90, 140, 60]); rect(p, 6, 0, 8, 2, [70, 120, 50]); for (let y = 12; y < 16; y++) p.set(7, y, [120, 70, 50]); p.set(6, 4, [110, 160, 70]); p.set(8, 6, [110, 160, 70]); }));
  tile('cherry_sapling', sapling([70, 40, 50], [236, 150, 190])); tile('ghost_oak_sapling', sapling([88, 80, 77], [160, 166, 150]));
  tile('azalea_top', recolor(leaves(0.96), [98, 130, 42])); tile('flowering_azalea_top', blossom([98, 130, 42], [214, 110, 220], 9));
  tile('azalea_side', p => { p.clear(); recolor(leaves(0.95), [98, 130, 42])(p); for (let y = 8; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, [0, 0, 0], 0); for (let y = 8; y < 16; y++) p.set(7, y, [90, 70, 40]); });
  tile('flowering_azalea_side', p => { p.clear(); blossom([98, 130, 42], [214, 110, 220], 6)(p); for (let y = 8; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, [0, 0, 0], 0); for (let y = 8; y < 16; y++) p.set(7, y, [90, 70, 40]); });
  tile('azalea_stem', noisy([96, 78, 46], 0.08, 0.1));
  // ---- mud and mangrove roots
  tile('mud', dirtTex([60, 57, 60])); tile('packed_mud', noisy([142, 107, 80], 0.05, 0.1));
  tile('mud_bricks', bricks([137, 104, 79], [96, 72, 54], 4, 8));
  tile('mangrove_roots', p => { p.clear(); for (let i = 0; i < 7; i++) { let x = p.r.nextInt(16); for (let y = 0; y < 16; y++) { p.set(x, y, vary([84, 66, 41], p.r, 0.1)); if (p.r.chance(0.3)) x = (x + (p.r.chance(0.5) ? 1 : 15)) % 16; } } for (let i = 0; i < 4; i++) { const y = p.r.nextInt(16); for (let x = 0; x < 16; x++) if (p.r.chance(0.5)) p.set(x, y, vary([74, 58, 36], p.r, 0.1)); } });
  tile('muddy_mangrove_roots_top', p => { dirtTex([60, 57, 60])(p); for (let i = 0; i < 6; i++) { const y = p.r.nextInt(16); for (let x = 0; x < 16; x++) if (p.r.chance(0.6)) p.set(x, y, [84, 66, 41]); } });
  tile('muddy_mangrove_roots_side', p => { dirtTex([60, 57, 60])(p); for (let i = 0; i < 5; i++) { let x = p.r.nextInt(16); for (let y = 0; y < 16; y++) { p.set(x, y, [84, 66, 41]); if (p.r.chance(0.3)) x = (x + 1) % 16; } } });
  // ---- cherry petals, ghostwood garden
  tile('pink_petals', p => { p.clear(); for (let i = 0; i < 9; i++) { const cx = 2 + p.r.nextInt(12), cy = 2 + p.r.nextInt(12); for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) p.set(cx + dx, cy + dy, dx || dy ? [246, 176, 210] : [255, 220, 120]); } for (let i = 0; i < 6; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [90, 140, 60]); });
  tile('ghost_moss_block', noisy([196, 200, 188], 0.05, 0.14));
  tile('hanging_ghost_moss', crossPlant(p => { for (let s = 0; s < 6; s++) { const x = 1 + s * 2 + p.r.nextInt(2), len = 8 + p.r.nextInt(8); for (let y = 0; y < len; y++) p.set(x, y, vary([176, 182, 168], p.r, 0.08)); } }));
  tile('barkstalker_heart', p => { logSide([88, 80, 77])(p); rect(p, 4, 5, 11, 10, [60, 50, 46]); rect(p, 5, 6, 6, 7, [120, 120, 110]); rect(p, 9, 6, 10, 7, [120, 120, 110]); });
  tile('barkstalker_heart_awake', p => { logSide([88, 80, 77])(p); rect(p, 4, 5, 11, 10, [60, 50, 46]); rect(p, 5, 6, 6, 7, [255, 150, 40]); rect(p, 9, 6, 10, 7, [255, 150, 40]); rect(p, 6, 9, 9, 9, [200, 110, 30]); });
  tile('barkstalker_heart_top', logTop([228, 218, 214], [88, 80, 77]));
  // ---- bamboo, mushroom fields
  tile('bamboo_stalk', p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(y % 8 === 0 ? [96, 128, 30] : x < 5 ? [130, 170, 40] : [112, 150, 34], p.r, 0.05)); });
  tile('bamboo_top', noisy([150, 170, 80], 0.05, 0.1));
  tile('mycelium_top', p => { noisy([112, 96, 112], 0.08, 0.2)(p); for (let i = 0; i < 18; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [150, 136, 150]); });
  tile('mycelium_side', p => { dirtTex([134, 96, 67])(p); for (let x = 0; x < 16; x++) { const d = 2 + p.r.nextInt(3); for (let y = 0; y < d; y++) p.set(x, y, vary([112, 96, 112], p.r, 0.08)); } });
  tile('red_mushroom_block', p => { noisy([196, 46, 40], 0.06, 0.1)(p); for (let i = 0; i < 5; i++) { const x = 1 + p.r.nextInt(13), y = 1 + p.r.nextInt(13); rect(p, x, y, x + 1, y + 1, [235, 225, 210]); } });
  tile('brown_mushroom_block', noisy([150, 112, 80], 0.06, 0.12));
  tile('mushroom_stem', p => { noisy([206, 196, 176], 0.04, 0.08)(p); for (let x = 1; x < 16; x += 4) for (let y = 0; y < 16; y++) if (p.r.chance(0.5)) p.set(x, y, [190, 180, 160]); });
  // ---- tall plants (bottom / top halves)
  const stem = (p, x0, h, col = [70, 140, 45]) => { for (let y = 16 - h; y < 16; y++) p.set(x0, y, col); };
  const leavesAt = (p, n, col = [80, 150, 50]) => { for (let i = 0; i < n; i++) { const x = 3 + p.r.nextInt(10), y = 4 + p.r.nextInt(11); p.set(x, y, vary(col, p.r, 0.1)); p.set(x + (x < 8 ? -1 : 1), y - 1, vary(col, p.r, 0.1)); } };
  tile('sunflower_bottom', crossPlant(p => { stem(p, 7, 16); leavesAt(p, 6); }));
  tile('sunflower_top', crossPlant(p => { stem(p, 7, 8); for (let y = 0; y < 11; y++) for (let x = 2; x < 14; x++) { const d = Math.hypot(x - 7.5, y - 5); if (d < 3) p.set(x, y, vary([110, 70, 30], p.r, 0.12)); else if (d < 5.6) p.set(x, y, vary([250, 210, 30], p.r, 0.08)); } }));
  const bushTop = (col, dots) => crossPlant(p => { stem(p, 7, 6); for (let y = 1; y < 12; y++) for (let x = 2; x < 14; x++) if (Math.hypot(x - 7.5, (y - 6) * 1.2) < 5.5 && p.r.chance(0.85)) p.set(x, y, vary(p.r.chance(dots) ? col : [80, 150, 50], p.r, 0.1)); });
  const bushBottom = () => crossPlant(p => { stem(p, 6, 16); stem(p, 9, 14); leavesAt(p, 9); });
  tile('lilac_bottom', bushBottom()); tile('lilac_top', bushTop([200, 150, 220], 0.7));
  tile('rose_bush_bottom', bushBottom()); tile('rose_bush_top', bushTop([200, 30, 40], 0.35));
  tile('peony_bottom', bushBottom()); tile('peony_top', bushTop([236, 180, 220], 0.7));
  const tallBlades = (tall) => crossPlant(p => { for (let b = 0; b < 8; b++) { let x = 1 + p.r.nextInt(14); for (let y = 15; y > (tall ? 3 : -1); y--) { const g = 150 + p.r.nextInt(80); p.set(x, y, [g, g, g], A); if (p.r.chance(0.2)) x += p.r.chance(0.5) ? 1 : -1; x = clamp(x, 0, 15); } } });
  tile('tall_grass_bottom', tallBlades(false)); tile('tall_grass_top', tallBlades(true));
  tile('large_fern_bottom', P.grassBlades(1, true)); tile('large_fern_top', P.grassBlades(0.8, true));
  tile('blue_ice', p => { noisy([116, 167, 253], 0.05, 0.1)(p); for (let i = 0; i < 4; i++) crack(p, [116, 167, 253], 4, 1.2); });
  // ---- lush caves
  tile('moss_block', p => { noisy([89, 109, 45], 0.08, 0.18)(p); for (let i = 0; i < 20; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [110, 135, 55]); });
  const vine = berries => crossPlant(p => { let x = 7; for (let y = 0; y < 16; y++) { p.set(x, y, [80, 120, 40]); if (y % 3 === 1) { p.set(x - 1, y, [96, 140, 48]); p.set(x + 1, y + 1, [96, 140, 48]); } if (p.r.chance(0.2)) x = clamp(x + (p.r.chance(0.5) ? 1 : -1), 5, 10); }
    if (berries) for (const [bx, by] of [[5, 5], [9, 9], [6, 13]]) { rect(p, bx, by, bx + 1, by + 1, [255, 170, 40]); p.set(bx, by, [255, 230, 120]); } });
  tile('cave_vines', vine(false)); tile('cave_vines_lit', vine(true));
  tile('spore_blossom', crossPlant(p => { for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y * 1.6); if (d < 7.5 && p.r.chance(0.9)) p.set(x, y, vary(d < 3 ? [230, 120, 200] : [110, 150, 60], p.r, 0.1)); } }));
  tile('big_tiltleaf_top', p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < 7.8) p.set(x, y, vary((x + y) % 5 === 0 ? [96, 140, 40] : [112, 160, 48], p.r, 0.05)); } });
  tile('big_tiltleaf_stem', noisy([92, 124, 46], 0.05, 0.08));
  tile('small_tiltleaf', crossPlant(p => { stem(p, 7, 10); for (let y = 3; y < 9; y++) for (let x = 2; x < 14; x++) if (Math.abs(x - 7.5) < 6 - Math.abs(y - 5.5)) p.set(x, y, vary([112, 160, 48], p.r, 0.06)); }));
  tile('rooted_dirt', p => { dirtTex([144, 104, 76])(p); for (let i = 0; i < 6; i++) { let x = p.r.nextInt(16); for (let y = 0; y < 5; y++) { p.set(x, (p.r.nextInt(12) + y) % 16, [170, 128, 96]); x = (x + 1) % 16; } } });
  tile('hanging_roots', crossPlant(p => { for (let s = 0; s < 5; s++) { let x = 2 + s * 3; for (let y = 0; y < 6 + p.r.nextInt(9); y++) { p.set(x, y, [170, 128, 96]); if (p.r.chance(0.25)) x = clamp(x + (p.r.chance(0.5) ? 1 : -1), 0, 15); } } }));
  tile('glow_lichen', p => { p.clear(); for (let i = 0; i < 26; i++) { const x = p.r.nextInt(16), y = p.r.nextInt(16); p.set(x, y, vary([120, 160, 140], p.r, 0.1)); if (p.r.chance(0.3)) p.set(x, y, [220, 255, 200]); } });
  // ---- dripstone caves
  const DRIP = [134, 107, 92];
  tile('dripstone_block', p => { noisy(DRIP, 0.05, 0.12)(p); for (let y = 0; y < 16; y += 3) for (let x = 0; x < 16; x++) if (p.r.chance(0.6)) p.set(x, y, mul(DRIP, 0.9)); });
  const WIDTH = { tip: [1, 0.5], frustum: [2.5, 1.2], middle: [3.2, 2.8], base: [4.5, 3.4] }; // [width at the fat end, at the thin end]
  for (const dir of ['up', 'down']) for (const k of Object.keys(WIDTH)) tile(`pointed_dripstone_${dir}_${k}`, crossPlant(p => {
    const [w0, w1] = WIDTH[k];
    for (let y = 0; y < 16; y++) { const t = dir === 'up' ? (15 - y) / 15 : y / 15, w = lerp(w0, w1, t); for (let x = 0; x < 16; x++) if (Math.abs(x - 7.5) <= w) p.set(x, y, vary(x < 7 ? mul(DRIP, 1.08) : DRIP, p.r, 0.06)); }
  }));
  // ---- hushed depths, geodes, basalt, raw ore blocks
  tile('hush_vein', p => { p.clear(); for (let i = 0; i < 5; i++) { let x = p.r.nextInt(16), y = p.r.nextInt(16); for (let k = 0; k < 10; k++) { p.set(x, y, k % 4 === 0 ? [40, 200, 210] : [12, 40, 50]); x = (x + (p.r.chance(0.5) ? 1 : 15)) % 16; y = (y + (p.r.chance(0.5) ? 1 : 15)) % 16; } } });
  tile('hush_catalyst_top', p => { noisy([16, 36, 44], 0.1, 0.2)(p); rect(p, 5, 5, 10, 10, [40, 200, 210]); rect(p, 6, 6, 9, 9, [200, 255, 250]); });
  tile('hush_catalyst_side', p => { noisy([220, 216, 204], 0.04, 0.1)(p); for (let x = 0; x < 16; x++) { const d = 3 + p.r.nextInt(3); for (let y = 0; y < d; y++) p.set(x, y, [16, 36, 44]); } });
  tile('hush_catalyst_bottom', noisy([220, 216, 204], 0.04, 0.1));
  const AM = [140, 96, 200];
  tile('amethyst_block', p => { noisy(AM, 0.07, 0.14)(p); for (let i = 0; i < 6; i++) { const x = p.r.nextInt(14), y = p.r.nextInt(14); p.set(x, y, [210, 170, 250]); p.set(x + 1, y + 1, mul(AM, 0.7)); } });
  tile('budding_amethyst', p => { noisy(AM, 0.07, 0.14)(p); for (let i = 0; i < 5; i++) { const x = 1 + p.r.nextInt(13), y = 1 + p.r.nextInt(13); rect(p, x, y, x + 1, y + 1, [230, 200, 255]); p.set(x + 2, y + 2, mul(AM, 0.6)); } });
  const shardIcon = (n, h) => crossPlant(p => { for (let s = 0; s < n; s++) { const x0 = 3 + s * Math.floor(10 / Math.max(1, n)), hh = h - p.r.nextInt(3); for (let y = 16 - hh; y < 16; y++) { const w = Math.max(0, Math.floor((y - (16 - hh)) / 3)); for (let x = x0 - w; x <= x0 + w; x++) p.set(x, y, vary(x === x0 ? [220, 190, 255] : AM, p.r, 0.06)); } } });
  tile('small_amethyst_bud', shardIcon(2, 5)); tile('medium_amethyst_bud', shardIcon(3, 8)); tile('large_amethyst_bud', shardIcon(3, 11)); tile('amethyst_cluster', shardIcon(4, 15));
  tile('smooth_basalt', noisy([72, 72, 78], 0.05, 0.1));
  const rawBlock = (c1, c2) => p => { noisy(c1, 0.08, 0.15)(p); for (let i = 0; i < 14; i++) { const x = p.r.nextInt(15), y = p.r.nextInt(15); p.set(x, y, c2); p.set(x + 1, y, mul(c2, 0.85)); } };
  tile('raw_iron_block', rawBlock([166, 136, 107], [216, 175, 147])); tile('raw_copper_block', rawBlock([154, 106, 79], [224, 128, 90])); tile('raw_gold_block', rawBlock([221, 169, 46], [252, 238, 75]));
  // ---- proving halls
  const TUFF = [108, 109, 102];
  tile('tuff_bricks', bricks(TUFF, [78, 80, 74], 4, 8)); tile('polished_tuff', bordered(TUFF, mul(TUFF, 0.8), () => mul(TUFF, 1.05)));
  tile('chiseled_tuff', p => { bordered(TUFF, mul(TUFF, 0.8))(p); rect(p, 3, 5, 12, 10, mul(TUFF, 0.75)); rect(p, 4, 6, 11, 9, mul(TUFF, 1.1)); });
  tile('chiseled_tuff_top', bordered(TUFF, mul(TUFF, 0.8), () => mul(TUFF, 1.05)));
  tile('chiseled_tuff_bricks', p => { bricks(TUFF, [78, 80, 74], 8, 16)(p); rect(p, 5, 5, 10, 10, mul(TUFF, 0.72)); rect(p, 6, 6, 9, 9, [184, 120, 80]); });
  tile('chiseled_tuff_bricks_top', bordered(TUFF, mul(TUFF, 0.8), () => mul(TUFF, 1.05)));
  const CU = [192, 107, 79], WE = [108, 160, 110], OX = [82, 162, 132];
  const cut = c => p => { bordered(c, mul(c, 0.78))(p); for (let x = 0; x < 16; x++) p.set(x, 7, mul(c, 0.78)); for (let y = 0; y < 16; y++) p.set(7, y, mul(c, 0.78)); };
  tile('cut_copper', cut(CU)); tile('weathered_cut_copper', cut(WE)); tile('oxidized_cut_copper', cut(OX));
  tile('weathered_copper', noisy(WE, 0.07, 0.15)); tile('oxidized_copper', noisy(OX, 0.07, 0.15));
  tile('chiseled_copper', p => { bordered(CU, mul(CU, 0.75))(p); rect(p, 4, 4, 11, 11, mul(CU, 0.75)); rect(p, 6, 6, 9, 9, mul(CU, 1.15)); });
  const grate = c => p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (x % 4 === 0 || y % 4 === 0 || x === 15 || y === 15) p.set(x, y, vary(c, p.r, 0.05)); };
  tile('copper_grate', grate(CU)); tile('oxidized_copper_grate', grate(OX));
  tile('copper_bulb', p => { bordered(CU, mul(CU, 0.75))(p); rect(p, 4, 4, 11, 11, [70, 50, 40]); rect(p, 6, 6, 9, 9, [120, 90, 60]); });
  tile('lit_copper_bulb', p => { bordered(CU, mul(CU, 0.75))(p); rect(p, 4, 4, 11, 11, [255, 200, 110]); rect(p, 6, 6, 9, 9, [255, 245, 200]); });
  const cage = (glow, frame) => p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const edge = x < 2 || y < 2 || x > 13 || y > 13, bar = x % 5 === 2 || y % 5 === 2;
    if (edge) p.set(x, y, vary(frame, p.r, 0.06)); else if (bar) p.set(x, y, vary(mul(frame, 0.8), p.r, 0.06)); else if (glow) p.set(x, y, vary(glow, p.r, 0.12), 160); } };
  tile('proving_spawner_side', cage([255, 140, 40], [64, 66, 70])); tile('proving_spawner_side_cool', cage(null, [64, 66, 70]));
  tile('proving_spawner_top', p => { bordered([64, 66, 70], [44, 46, 50])(p); rect(p, 5, 5, 10, 10, [184, 120, 80]); });
  tile('vault_side', cage([110, 200, 230], [70, 74, 80])); tile('vault_top', bordered([70, 74, 80], [50, 52, 58])); tile('vault_bottom', noisy([60, 62, 66], 0.05, 0.1));
  tile('vault_front', p => { cage([110, 200, 230], [70, 74, 80])(p); rect(p, 6, 5, 9, 11, [70, 74, 80]); rect(p, 7, 6, 8, 8, [20, 20, 24]); p.set(7, 9, [20, 20, 24]); });
  tile('vault_front_open', p => { cage(null, [70, 74, 80])(p); rect(p, 6, 5, 9, 11, [70, 74, 80]); });
  // ---- archaeology: suspicious blocks show a buried shape
  tile('suspicious_sand', p => { sandTex([219, 207, 163])(p); rect(p, 5, 6, 10, 9, [196, 184, 140]); rect(p, 6, 7, 9, 8, [170, 160, 120]); });
  tile('suspicious_gravel', p => { noisy([130, 124, 122], 0.12, 0.25, 2)(p); rect(p, 5, 6, 10, 9, [108, 100, 98]); rect(p, 6, 7, 9, 8, [90, 84, 82]); });
  // ---- item icons
  tile('resin_clump', crossPlant(p => { for (let y = 4; y < 13; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 8, (y - 8) * 1.2) < 5) p.set(x, y, vary(x + y < 14 ? [255, 160, 60] : [220, 110, 30], p.r, 0.06)); p.outline(P.OUT); }));
  tile('amethyst_shard', crossPlant(p => { for (let i = 0; i < 12; i++) { const x = 3 + i, y = 13 - i; for (let k = -1; k <= 1; k++) p.set(x + k, y, k ? AM : [220, 190, 255]); } p.outline(P.OUT); }));
  tile('glow_berries', crossPlant(p => { for (const [x, y] of [[5, 6], [9, 8], [6, 11], [10, 4]]) { rect(p, x, y, x + 2, y + 2, [255, 160, 40]); p.set(x, y, [255, 230, 140]); } for (let y = 1; y < 6; y++) p.set(11, y, [80, 120, 40]); p.outline(P.OUT); }));
  tile('brush', crossPlant(p => { for (let i = 0; i < 9; i++) p.set(3 + i, 12 - i, [150, 110, 70]); rect(p, 9, 2, 13, 6, [180, 140, 100]); for (let x = 10; x < 14; x++) p.set(x, 1, [235, 225, 200]); p.set(5, 10, [200, 120, 80]); p.outline(P.OUT); }));
  tile('proving_key', crossPlant(p => { for (let i = 0; i < 9; i++) p.set(4 + i, 11 - i, [200, 130, 80]); rect(p, 2, 10, 5, 13, [200, 130, 80]); p.set(3, 11, [60, 40, 30]); p.set(11, 4, [200, 130, 80]); p.set(12, 5, [200, 130, 80]); p.outline(P.OUT); }));
  const SH = ['angler', 'archer', 'arms_up', 'blade', 'brewer', 'burn', 'danger', 'explorer', 'friend', 'heart', 'heartbreak', 'howl', 'miner', 'mourner', 'plenty', 'prize', 'sheaf', 'shelter', 'skull', 'snort'];
  SH.forEach((n, k) => tile(n + '_pottery_sherd', crossPlant(p => {
    for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) if (x + y > 5 && x + y < 24 - (y % 3)) p.set(x, y, vary([166, 92, 64], p.r, 0.05));
    const g = [80, 44, 32], r = new VF.Random(k * 977 + 13); // each sherd gets its own small glyph
    for (let i = 0; i < 7; i++) { const x = 5 + r.nextInt(6), y = 5 + r.nextInt(6); p.set(x, y, g); p.set(x + (i & 1), y + 1 - (i & 1), g); }
    p.outline(P.OUT);
  })));
})();

// ================================================================== block variants (each has its own textures / drops)
const variant = (name, m, extra) => { const d = BL[B[name]]; d.variants = d.variants || {}; d.variants[m] = Object.assign({}, d, { variants: undefined }, extra); };
for (const n of ['sunflower', 'lilac', 'rose_bush', 'peony', 'tall_grass', 'large_fern']) variant(n, 1, { tex: { all: n + '_top' }, drops: 'none' });
const DRIP_K = ['tip', 'frustum', 'middle', 'base'];
for (let m = 0; m < 8; m++) variant('pointed_dripstone', m, { tex: { all: `pointed_dripstone_${m & 1 ? 'down' : 'up'}_${DRIP_K[m >> 1]}` } });
['small_amethyst_bud', 'medium_amethyst_bud', 'large_amethyst_bud', 'amethyst_cluster'].forEach((t, m) => variant('amethyst_cluster', m, { tex: { all: t }, drops: m === 3 ? 'amethyst_shard:4' : 'none', display: t.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ') }));
for (let ax = 0; ax < 3; ax++) variant('barkstalker_heart', ax | 4, { tex: { end: 'barkstalker_heart_top', side: 'barkstalker_heart_awake' } });
variant('vault', 4, { tex: { top: 'vault_top', bottom: 'vault_bottom', side: 'proving_spawner_side_cool', front: 'vault_front_open' } }); // bit 2 = opened (bits 0-1 facing)
for (let f = 0; f < 4; f++) variant('vault', 4 | f, { tex: { top: 'vault_top', bottom: 'vault_bottom', side: 'proving_spawner_side_cool', front: 'vault_front_open' } });
for (let k = 0; k < 16; k++) variant('proving_spawner', k | 32, { tex: { top: 'proving_spawner_top', bottom: 'proving_spawner_top', side: 'proving_spawner_side_cool' } }); // bit 5 = cooling down

// ================================================================== support rules for the new plants
const SOILISH = new Set(['grass_block', 'dirt', 'podzol', 'coarse_dirt', 'farmland', 'mycelium', 'moss_block', 'ghost_moss_block', 'rooted_dirt', 'mud', 'muddy_mangrove_roots'].map(n => B[n]));
const TILTLEAF_ON = new Set([...SOILISH, B.clay, B.moss_block]);
const BAMBOO_ON = new Set([...SOILISH, B.sand, B.red_sand, B.gravel, B.bamboo]);
const supported0 = VF.World.prototype.supported;
VF.World.prototype.supported = function (x, y, z, s) {
  const b = id(s), def = BL[b], m = meta(s);
  const above = () => id(this.getBlock(x, y + 1, z)), below = () => id(this.getBlock(x, y - 1, z));
  switch (def.support) {
    case 'ceiling': { const a = above(); return !!VF.SOLID[a] || BL[a].isLeaves || a === b; }
    case 'ceiling_vine': { const a = above(); return !!VF.SOLID[a] || a === B.cave_vines || a === B.cave_vines_lit; }
    case 'double': return (m & 1) ? below() === b : (above() === b && SOILISH.has(below()));
    case 'bamboo': return BAMBOO_ON.has(below());
    case 'tiltleaf': { const u = below(); return TILTLEAF_ON.has(u) || u === B.big_tiltleaf || u === B.water; }
    case 'lichen': { const d = m & 3; return !!VF.SOLID[id(this.getBlock(x + [0, 1, 0, -1][d], y, z + [-1, 0, 1, 0][d]))]; }
    case 'dripstone': { const n = (m & 1) ? above() : below(); return n === b || !!VF.SOLID[n]; }
    case 'plant': if (b === B.mangrove_propagule && (below() === B.mud || below() === B.clay)) return true; break;
  }
  return supported0.call(this, x, y, z, s);
};
// placing a tall plant puts its top half on; a pointed dripstone placed under a block hangs
const placeBlock0 = VF.World.prototype.placeBlock;
VF.World.prototype.placeBlock = function (x, y, z, s, ...rest) {
  const def = BL[id(s)];
  if (def.double) { if (id(this.getBlock(x, y + 1, z)) !== 0) return false; }
  if (id(s) === B.pointed_dripstone && !VF.SOLID[id(this.getBlock(x, y - 1, z))] && id(this.getBlock(x, y - 1, z)) !== B.pointed_dripstone) s = B.pointed_dripstone | (1 << 10);
  if (id(s) === B.amethyst_cluster && !meta(s)) s = B.amethyst_cluster | (3 << 10);
  const r = placeBlock0.call(this, x, y, z, s, ...rest);
  if (r !== false && def.double && id(this.getBlock(x, y, z)) === id(s)) this.setBlock(x, y + 1, z, id(s) | (1 << 10));
  return r;
};

// ================================================================== trees
const Tr = VF.Trees, TREES = Tr.TREES, NAT = Tr.NATURAL_LEAF, can = Tr.canGrowInto;
const logAt = (A, x, y, z, wood, ax = 0) => { const c = A.get(x, y, z); if (can(c) || BL[id(c)].isLog || id(c) === B.water || id(c) === B.mangrove_roots) A.set(x, y, z, S(B[wood + '_log'], ax)); };
const leafAt = (A, x, y, z, name) => { const c = id(A.get(x, y, z)); if (c === 0 || (VF.REPLACEABLE[c] && !VF.FLUID[c] && !VF.LEAVES[c])) A.set(x, y, z, S(B[name], NAT)); };
const blob = (A, rng, x, y, z, rx, ry, name, holes = 0.15) => {
  for (let dx = -rx; dx <= rx; dx++) for (let dy = -ry; dy <= ry; dy++) for (let dz = -rx; dz <= rx; dz++) {
    const d = (dx * dx + dz * dz) / (rx * rx + 0.5) + (dy * dy) / (ry * ry + 0.5);
    if (d <= 1 && !(d > 0.7 && rng.chance(holes))) leafAt(A, x + dx, y + dy, z + dz, name);
  }
};
const toDirt = (A, x, y, z) => { const b = id(A.get(x, y - 1, z)); if (b === B.grass_block || b === B.moss_block || b === B.ghost_moss_block || b === B.mycelium) A.set(x, y - 1, z, S(B.dirt)); };
// mangrove: a trunk raised on arching prop roots (down into mud or water), a rounded canopy with propagules hanging under it
TREES.mangrove = (A, rng, x, y, z) => {
  const lift = rng.range(1, 3), h = rng.range(5, 8);
  if (!Tr.canGrowInto(A.get(x, y + lift, z))) return false;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
    if (!rng.chance(0.75)) continue;
    for (let k = lift; k >= -4; k--) { // roots arch out one block and run down to the mud
      const rx = x + (k < lift ? dx : 0), rz = z + (k < lift ? dz : 0), c = id(A.get(rx, y + k, rz));
      if (k < 0 && c !== 0 && c !== B.water) { if (c === B.mud || c === B.dirt) A.set(rx, y + k, rz, S(B.muddy_mangrove_roots)); break; }
      A.set(rx, y + k, rz, S(B.mangrove_roots));
    }
  }
  for (let i = 0; i < lift; i++) A.set(x, y + i, z, S(B.mangrove_roots));
  for (let i = lift; i < lift + h; i++) logAt(A, x, y + i, z, 'mangrove');
  const top = y + lift + h;
  blob(A, rng, x, top - 1, z, 3, 2, 'mangrove_leaves');
  for (let k = 0; k < 6; k++) { const px = x + rng.range(-3, 3), pz = z + rng.range(-3, 3); for (let py = top - 3; py > top - 6; py--) if (id(A.get(px, py, pz)) === 0 && VF.LEAVES[id(A.get(px, py + 1, pz))]) { A.set(px, py, pz, S(B.mangrove_propagule)); break; } }
  return true;
};
// cherry: one or two forked trunks leaning apart, each under a wide, flat-bottomed blossom dome
TREES.cherry = (A, rng, x, y, z) => {
  const h = rng.range(4, 6);
  if (!Tr.canGrowInto(A.get(x, y, z))) return false;
  for (let i = 0; i < h; i++) logAt(A, x, y + i, z, 'cherry');
  const arms = rng.chance(0.6) ? 2 : 1, a0 = rng.next() * Math.PI * 2;
  for (let k = 0; k < arms; k++) {
    const a = a0 + k * Math.PI, len = rng.range(2, 4);
    let bx = x, by = y + h - 1, bz = z;
    for (let i = 1; i <= len; i++) { bx = x + Math.round(Math.cos(a) * i); bz = z + Math.round(Math.sin(a) * i); by = y + h - 1 + Math.ceil(i / 2); logAt(A, bx, by, bz, 'cherry', Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? 1 : 2); }
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = 0; dy <= 3; dy++) {
      const r = Math.hypot(dx, dz) + dy * 0.9 - (dy === 0 ? 0.5 : 0);
      if (r < 4.3 && !(r > 3.6 && rng.chance(0.4))) leafAt(A, bx + dx, by + dy, bz + dz, 'cherry_leaves');
    }
    if (arms === 1) break;
  }
  toDirt(A, x, y, z); return true;
};
// ghost oak: a 2x2 dark-oak-like trunk with a low, wide canopy, hanging moss and (rarely) a barkstalker heart in the trunk
TREES.ghost_oak = (A, rng, x, y, z) => {
  const h = rng.range(6, 9);
  for (let i = 0; i < h; i++) for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) if (!Tr.canGrowInto(A.get(x + dx, y + i, z + dz)) && !BL[id(A.get(x + dx, y + i, z + dz))].isLog) return false;
  for (let i = 0; i < h; i++) for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) logAt(A, x + dx, y + i, z + dz, 'ghost_oak');
  for (let dy = -1; dy <= 1; dy++) for (let dx = -3; dx <= 4; dx++) for (let dz = -3; dz <= 4; dz++) {
    const r = Math.hypot(dx - 0.5, dz - 0.5) + (dy === 1 ? 1.5 : 0);
    if (r < 4 && !(r > 3.3 && rng.chance(0.5))) leafAt(A, x + dx, y + h + dy, z + dz, 'ghost_oak_leaves');
  }
  for (let k = 0; k < 8; k++) { const px = x + rng.range(-3, 4), pz = z + rng.range(-3, 4), py = y + h - 2; if (id(A.get(px, py, pz)) === 0 && VF.LEAVES[id(A.get(px, py + 1, pz))]) { const L = rng.range(1, 3); for (let i = 0; i < L && id(A.get(px, py - i, pz)) === 0; i++) A.set(px, py - i, pz, S(B.hanging_ghost_moss)); } }
  if (rng.chance(1 / 16)) A.set(x + rng.range(0, 1), y + rng.range(2, h - 2), z + rng.range(0, 1), S(B.barkstalker_heart));
  for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) toDirt(A, x + dx, y, z + dz);
  return true;
};
// azalea tree (grown from an azalea bush; marks lush caves on the surface): a crooked trunk, mixed plain and flowering leaves
TREES.azalea_tree = (A, rng, x, y, z) => {
  const h = rng.range(4, 6);
  if (!Tr.canGrowInto(A.get(x, y, z))) return false;
  let tx = x, tz = z;
  for (let i = 0; i < h; i++) { logAt(A, tx, y + i, tz, 'oak'); if (i === h - 3 && rng.chance(0.6)) { tx += rng.range(-1, 1); tz += rng.range(-1, 1); } }
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = -1; dy <= 1; dy++) {
    if (Math.abs(dx) + Math.abs(dz) + Math.max(0, dy) * 2 > 3) continue;
    leafAt(A, tx + dx, y + h + dy, tz + dz, rng.chance(0.3) ? 'flowering_azalea_leaves' : 'azalea_leaves');
  }
  const b = id(A.get(x, y - 1, z)); if (b === B.grass_block || b === B.dirt || b === B.moss_block) A.set(x, y - 1, z, S(B.rooted_dirt));
  return true;
};
// old growth birch: tall and slim
TREES.tall_birch = (A, rng, x, y, z) => {
  const h = rng.range(10, 14);
  for (let i = 0; i < h; i++) if (!Tr.canGrowInto(A.get(x, y + i, z))) return false;
  for (let i = 0; i < h; i++) logAt(A, x, y + i, z, 'birch');
  for (let dy = -4; dy <= 1; dy++) { const r = dy >= 0 ? 1 : 2; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (!(Math.abs(dx) === r && Math.abs(dz) === r && rng.chance(0.6))) leafAt(A, x + dx, y + h + dy, z + dz, 'birch_leaves'); }
  toDirt(A, x, y, z); return true;
};
// huge mushrooms (mushroom fields, dark forests)
const hugeMushroom = red => (A, rng, x, y, z) => {
  const h = rng.range(5, 8);
  for (let i = 0; i < h + 2; i++) if (!Tr.canGrowInto(A.get(x, y + i, z))) return false;
  for (let i = 0; i < h; i++) A.set(x, y + i, z, S(B.mushroom_stem));
  const cap = S(red ? B.red_mushroom_block : B.brown_mushroom_block);
  if (red) { // a bell: sides hang down three blocks, a roof on top
    for (let dy = -3; dy <= 0; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2, corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
      if ((dy === 0 ? !corner : edge && !corner) && id(A.get(x + dx, y + h + dy, z + dz)) === 0) A.set(x + dx, y + h + dy, z + dz, cap);
    }
  } else { // a wide flat plate
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) if (!(Math.abs(dx) === 3 && Math.abs(dz) === 3) && id(A.get(x + dx, y + h, z + dz)) === 0) A.set(x + dx, y + h, z + dz, cap);
  }
  return true;
};
TREES.huge_red_mushroom = hugeMushroom(true); TREES.huge_brown_mushroom = hugeMushroom(false);
// new saplings
const grow0 = Tr.growSapling;
Tr.growSapling = function (A, rng, x, y, z, wood) {
  const sap = { mangrove: B.mangrove_propagule, cherry: B.cherry_sapling, azalea: B.azalea, flowering_azalea: B.flowering_azalea }[wood];
  if (sap !== undefined) {
    const t = wood === 'mangrove' ? 'mangrove' : wood === 'cherry' ? 'cherry' : 'azalea_tree';
    const old = A.get(x, y, z); A.set(x, y, z, 0);
    if (TREES[t](A, rng, x, y, z)) return true;
    A.set(x, y, z, old); return false;
  }
  if (wood === 'ghost_oak') { // 2x2 like dark oak
    for (const [ox, oz] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      let ok = true;
      for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) if (id(A.get(x + ox + dx, y, z + oz + dz)) !== B.ghost_oak_sapling) ok = false;
      if (!ok) continue;
      for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) A.set(x + ox + dx, y, z + oz + dz, 0);
      if (TREES.ghost_oak(A, rng, x + ox, y, z + oz)) return true;
      for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) A.set(x + ox + dx, y, z + oz + dz, S(B.ghost_oak_sapling));
      return false;
    }
    return false;
  }
  return grow0.call(this, A, rng, x, y, z, wood);
};

// ================================================================== generation (Frontier only; WorldGen)
const WG = VF.WorldGen.prototype, BIO = VF.BIOMES, BI = VF.BI;
// archaeology tables (suspicious sand / gravel meta); provings.js rolls them when brushed
const ARCH = ['desert_pyramid', 'desert_well', 'ocean_ruin_cold', 'ocean_ruin_warm', 'trail_ruins_common', 'trail_ruins_rare'];
function NZ(gen) { // the new noises, made on first use
  if (gen._wn) return gen._wn;
  const n = s => new VF.Noise(VF.hash2(gen.seed, s, 4242));
  return (gen._wn = { vari: n(1), mush: n(2), mushH: n(3), hoo: n(4), hooM: n(5), cave: n(6), dark: n(7), vein: n(8), veinT: n(9), veinG: n(10), patch: n(11), hush: n(12) });
}
// chunks generated before this update (World.deserialize sets gen.legacy) keep the old generation
WG.isNew = function (cx, cz) { return !this.legacy || !this.legacy.has(cx + ',' + cz); };

// ---- biome variants and mushroom islands (column() is what terrain, biomes, structures and height() all read)
const column0 = WG.column;
WG.column = function (x, z, o) {
  o = column0.call(this, x, z, o);
  if (!this.isNew(x >> 4, z >> 4)) return o;
  const n = NZ(this);
  if (o.c < -0.4) { // mushroom fields: rare islands far out in the deep ocean
    const m = n.mush.noise2(x / 300, z / 300);
    if (m > 0.6) {
      const f = smoothstep(0.6, 0.78, m) * smoothstep(-0.4, -0.5, o.c);
      if (f > 0) {
        o.h = lerp(o.h, 63 + n.mushH.fbm2(x / 40, z / 40, 2) * 4 + f * 7, Math.min(1, f * 1.3));
        o.river = 0; o.amp3 = 0;
        o.biome = o.h > 61.5 ? BI.mushroom_fields : VF.pickBiome(o.c, o.eN, o.w, o.t, o.hu, o.h, 0, o.mount, o.pv, o.swamp);
        if (o.biome === BI.mushroom_fields) return o;
      }
    }
  }
  const v = n.vari.fbm2(x / 480, z / 480, 2) * 1.5;
  switch (o.biome) {
    case BI.plains: case BI.forest: // hilly ground in warm-temperate places: cherry groves
      if (v > 0.5 && o.h > 74 && o.t > -0.15) o.biome = BI.cherry_grove;
      else if (o.biome === BI.plains && v > 0.4) o.biome = BI.sunflower_plains;
      break;
    case BI.snowy_plains: if (v > 0.35) o.biome = BI.ice_spikes; break;
    case BI.birch_forest: if (v > 0.2) o.biome = BI.old_growth_birch_forest; break;
    case BI.old_growth_taiga: if (v > 0.15) o.biome = BI.old_growth_spruce_taiga; break;
    case BI.savanna: if (o.mount > 5) o.biome = BI.highwind_savanna; else if (o.h > 84) o.biome = BI.savanna_plateau; break;
    case BI.highwind_hills: if (o.t > 0.35) o.biome = BI.highwind_savanna; else if (o.hu > 0.15) o.biome = BI.highwind_forest; else if (v < -0.25) o.biome = BI.highwind_gravelly_hills; break;
    case BI.jungle: if (v < -0.25) o.biome = BI.bamboo_jungle; break;
    case BI.swamp: if (o.t > 0.3) o.biome = BI.mangrove_swamp; break;
    case BI.badlands: if (v > 0.3) o.biome = BI.eroded_badlands; else if (v < -0.25) o.biome = BI.wooded_badlands; break;
    case BI.meadow: if (v > 0.05) o.biome = BI.cherry_grove; break;
    case BI.dark_forest: if (v > 0.3) o.biome = BI.ghostwood_garden; break;
  }
  return o;
};

// ---- cave biomes: lush caves (humid), dripstone caves (far inland), hushed depths (deep under mountains)
const _cc = {};
function caveCol(gen, x, z) {
  const n = NZ(gen), col = column0.call(gen, x, z, _cc), k = n.cave.fbm2(x / 260, z / 260, 2);
  return {
    h: col.h,
    lush: col.hu > 0.2 && k > 0.1,
    drip: !(col.hu > 0.2 && k > 0.1) && (col.c > 0.45 && k < -0.15 || k < -0.5),
    dark: col.mount > 3 && n.dark.fbm2(x / 200, z / 200, 2) > -0.1,
  };
}
const caveKind = (cc, y) => y > cc.h - 10 ? 0 : cc.dark && y < -12 ? 3 : cc.lush && y < 56 ? 1 : cc.drip && y < 72 ? 2 : 0;
const CAVE_BIOMES = [-1, BI.lush_caves, BI.dripstone_caves, BI.hushed_depths];
// the cave biome at a block, or -1 (F3, /biome, mob spawning)
VF.caveBiomeAt = (world, x, y, z) => {
  const g = world.gen;
  if (!(g instanceof VF.WorldGen) || !g.isNew(x >> 4, z >> 4)) return -1;
  return CAVE_BIOMES[caveKind(caveCol(g, x, z), y)];
};

// ---- terrain extras: surface tweaks for the new biomes, hoodoos, cave pillars, aquifers, ore veins
const STONEY = new Uint8Array(1024);
for (const nm of ['stone', 'darkslate', 'granite', 'diorite', 'andesite', 'tuff']) STONEY[B[nm]] = 1;
const gen0 = WG.generateTerrain;
WG.generateTerrain = function (chunk) {
  gen0.call(this, chunk);
  if (this.isNew(chunk.cx, chunk.cz)) terrainExtras(this, chunk);
};
function terrainExtras(gen, chunk) {
  const n = NZ(gen), bl = chunk.blocks, x0 = chunk.cx * 16, z0 = chunk.cz * 16, seed = gen.seed;
  const veinOn = n.veinT.noise2((x0 + 8) / 350, (z0 + 8) / 350) > 0.2;
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const ci = (lz << 4) | lx, x = x0 + lx, z = z0 + lz, b = BIO[chunk.biomes[ci]], I = y => ((y + 64) << 8) | ci;
    let sy = chunk.surf[ci];
    const top = bl[I(sy)] & 1023, patch = n.patch.noise2(x / 11, z / 11);
    // surface
    if (b === BIO[BI.mangrove_swamp]) {
      for (let y = sy; y > sy - 4; y--) { const t = bl[I(y)] & 1023; if (t === B.dirt || t === B.grass_block || t === B.sand || t === B.gravel || t === B.clay) bl[I(y)] = B.mud; }
    } else if (b.woodedTop && sy > 74 && top !== 0) {
      bl[I(sy)] = patch > 0 ? B.grass_block : B.coarse_dirt; bl[I(sy - 1)] = B.dirt;
    } else if (b.gravelly && sy >= SEA && (top === B.grass_block || top === B.dirt || top === B.stone)) {
      if (patch > -0.35) { bl[I(sy)] = B.gravel; if ((bl[I(sy - 1)] & 1023) === B.dirt) bl[I(sy - 1)] = B.gravel; }
    } else if (b.coarse && top === B.grass_block && patch > 0.15) bl[I(sy)] = B.coarse_dirt;
    else if (b.hoodoos && sy >= SEA) { // eroded badlands: terracotta spires
      const s = n.hoo.noise2(x / 6, z / 6), m = n.hooM.noise2(x / 50, z / 50);
      if (m > -0.2 && s > 0.35) {
        const hh = Math.min(24, Math.floor((s - 0.35) * 60 * (0.6 + m)));
        for (let y = sy + 1; y <= sy + hh && y < VF.WORLD_MAX_Y; y++) bl[I(y)] = gen.bandAt(x, y, z);
        if (hh > 0) chunk.surf[ci] = sy = sy + hh;
      }
    }
    // cave pillars: stone columns from floor to ceiling in tall caverns (one candidate per 20x20 cell)
    const pcx = Math.floor(x / 20), pcz = Math.floor(z / 20), ph = VF.hash2(seed ^ 0x9111a5, pcx, pcz);
    if ((ph & 1) === 0) {
      const px = pcx * 20 + 3 + ((ph >>> 1) % 14), pz = pcz * 20 + 3 + ((ph >>> 5) % 14), pr = 1 + ((ph >>> 9) % 14) / 10;
      if (Math.hypot(x - px, z - pz) <= pr) {
        let run = 0;
        for (let y = -56; y <= Math.min(40, sy - 12); y++) {
          if (bl[I(y)] === 0) { run++; continue; }
          if (run >= 7) for (let k = y - run; k < y; k++) bl[I(k)] = k < 0 ? B.darkslate : B.stone;
          run = 0;
        }
      }
    }
    // aquifers: 40x40 cells, some flooded with water (or deep lava) up to a level, walled off at their edges
    const ax = Math.floor(x / 40), az = Math.floor(z / 40), ah = VF.hash2(seed ^ 0xa9f1e5, ax, az);
    if ((ah & 255) < 80) {
      const L = -28 + ((ah >>> 8) % 48), lava = L < -14 && ((ah >>> 16) & 3) === 0;
      const edge = Math.min(x - ax * 40, ax * 40 + 39 - x, z - az * 40, az * 40 + 39 - z);
      const fill = edge < 2 ? -1 : lava ? B.lava : B.water;
      for (let y = -30; y < L && y < sy - 14; y++) if (bl[I(y)] === 0) bl[I(y)] = fill < 0 ? (y < 0 ? B.darkslate : B.stone) : fill;
    }
    // ore veins (the classic rules): copper ribbons in granite (y 0..50), iron ribbons in tuff (y -60..-8)
    if (veinOn) for (let y = -60; y <= 50; y++) {
      if (y > -8 && y < 0) continue;
      const i = I(y), t = bl[i] & 1023;
      if (t !== B.stone && t !== B.darkslate) continue;
      const v = n.vein.noise3(x / 28, y / 28, z / 28);
      if (Math.abs(v) > 0.055 || n.veinG.noise3(x / 12, y / 12, z / 12) < -0.35) continue;
      const r = VF.hash3(seed ^ 0x0e1e, x, y, z) & 1023;
      if (y >= 0) bl[i] = r < 16 ? B.raw_copper_block : r < 260 ? B.copper_ore : B.granite;
      else bl[i] = r < 16 ? B.raw_iron_block : r < 260 ? B.darkslate_iron_ore : B.tuff;
    }
  }
}

// ---- decoration for the new biomes and caves (after the usual decoration, own random stream)
const dec0 = WG.decorate;
const FIRST_NEW = B.mangrove_log; // blocks appended for this update start here
WG.decorate = function (world, chunk, A) {
  if (!this.isNew(chunk.cx, chunk.cz)) return dec0.call(this, world, chunk, A);
  // a new chunk's decoration may reach into an old neighbour (trees, geodes): keep the new block types out of it
  const g = this, A2 = this.legacy ? Object.assign(Object.create(A), { set(x, y, z, s) { if ((s & 1023) < FIRST_NEW || g.isNew(x >> 4, z >> 4)) A.set(x, y, z, s); } }) : A;
  dec0.call(this, world, chunk, A2);
  decorateNew(this, world, chunk, A2);
};
const tall = (A, x, y, z, name) => { if (id(A.get(x, y, z)) === 0 && id(A.get(x, y + 1, z)) === 0) { A.set(x, y, z, S(B[name])); A.set(x, y + 1, z, S(B[name], 1)); } };
function decorateNew(gen, world, chunk, A) {
  const rng = new VF.Random(VF.hash2(gen.seed ^ 0x51ed, chunk.cx, chunk.cz)), n = NZ(gen);
  const x0 = chunk.cx * 16, z0 = chunk.cz * 16, bl = chunk.blocks;
  const blocked = (x, z) => VF.Structures ? VF.Structures.blocksVegetation(chunk, x, z) : false;
  const center = BIO[chunk.biomes[136]], biomeAt = (x, z) => BIO[chunk.biomes[((z - z0) << 4) | (x - x0)]];
  const ground = (x, z) => { // top non-air block of a column in this chunk
    let y = Math.min(VF.WORLD_MAX_Y - 1, chunk.surf[((z - z0) << 4) | (x - x0)] + 3);
    while (y > -64 && id(A.get(x, y, z)) === 0) y--;
    return y;
  };
  const spot = () => [x0 + rng.nextInt(16), z0 + rng.nextInt(16)];
  const near = (px, pz, r) => { const x = px + rng.range(-r, r), z = pz + rng.range(-r, r); return x < x0 || x >= x0 + 16 || z < z0 || z >= z0 + 16 || blocked(x, z) ? null : [x, z]; };
  // tall flowers / tall grass / large ferns, in patches
  for (let k = 0; k < (center.tallCount || 0); k++) {
    const [px, pz] = spot(), t = rng.weighted(center.tall)[0];
    for (let j = 0; j < 6; j++) {
      const p = near(px, pz, 3); if (!p) continue;
      const [x, z] = p, b = biomeAt(x, z); if (!b.tall) continue;
      const y = ground(x, z), g = id(A.get(x, y, z));
      if (g === B.grass_block || g === B.podzol) tall(A, x, y + 1, z, t);
    }
  }
  // pink petals
  for (let k = 0; k < (center.petals || 0); k++) {
    const [x, z] = spot(); if (blocked(x, z) || !biomeAt(x, z).petals) continue;
    const y = ground(x, z); if (id(A.get(x, y, z)) === B.grass_block && id(A.get(x, y + 1, z)) === 0) A.set(x, y + 1, z, S(B.pink_petals, rng.nextInt(4)));
  }
  // bamboo with podzol under it
  for (let k = 0; k < (center.bamboo || 0); k++) {
    const [x, z] = spot(); if (blocked(x, z) || !biomeAt(x, z).bamboo) continue;
    const y = ground(x, z), g = id(A.get(x, y, z));
    if (g !== B.grass_block && g !== B.podzol && g !== B.dirt) continue;
    const h = rng.range(5, 14);
    let ok = true; for (let i = 1; i <= h; i++) if (id(A.get(x, y + i, z)) !== 0) ok = false;
    if (!ok) continue;
    if (rng.chance(0.4)) A.set(x, y, z, S(B.podzol));
    for (let i = 1; i <= h; i++) A.set(x, y + i, z, S(B.bamboo));
  }
  // mangroves: on mud, in shallow water too
  for (let k = 0; k < (center.mangroves || 0); k++) {
    const [x, z] = spot(); if (blocked(x, z) || !biomeAt(x, z).mangroves) continue;
    let y = chunk.surf[((z - z0) << 4) | (x - x0)] + 3, water = 0;
    while (y > -60) { const c = id(A.get(x, y, z)); if (c === B.water) water++; else if (c !== 0) break; y--; }
    if (water > 2 || id(A.get(x, y, z)) !== B.mud) continue;
    TREES.mangrove(A, rng, x, y + 1, z);
  }
  // ice spikes (and the odd huge one)
  if (center.iceSpikes) for (let k = 0; k < 2; k++) {
    const [x, z] = spot(); if (blocked(x, z) || !biomeAt(x, z).iceSpikes) continue;
    const y = ground(x, z); if (id(A.get(x, y, z)) !== B.snow_block) continue;
    const huge = rng.chance(1 / 12), h = huge ? rng.range(28, 48) : rng.range(6, 14), r = huge ? rng.float(2.5, 3.5) : rng.float(1.2, 2.2);
    for (let dy = -2; dy < h; dy++) {
      const rr = r * (1 - Math.max(0, dy) / h);
      for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) if (Math.hypot(dx, dz) <= rr + 0.2 && (dy < 0 || rng.chance(0.97))) A.set(x + dx, y + 1 + dy, z + dz, S(B.packed_ice));
    }
    if (huge) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (rng.chance(0.5)) A.set(x + dx, y + 1 + h, z + dz, S(B.packed_ice));
  }
  // ghostwood garden: ghost moss underfoot
  if (center.ghostMoss) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = x0 + lx, z = z0 + lz; if (!biomeAt(x, z).ghostMoss || blocked(x, z)) continue;
    if (n.patch.noise2(x / 7, z / 7) < -0.05) continue;
    const y = ground(x, z); if (id(A.get(x, y, z)) !== B.grass_block) continue;
    A.set(x, y, z, S(B.ghost_moss_block));
    if (id(A.get(x, y + 1, z)) === 0 && rng.chance(0.3)) A.set(x, y + 1, z, S(B.ghost_moss_carpet));
    else if (VF.REPLACEABLE[id(A.get(x, y + 1, z))] && id(A.get(x, y + 1, z)) && rng.chance(0.5)) A.set(x, y + 1, z, 0);
  }
  // desert wells (the classic rules: 1 in 1000 desert chunks; a bit commoner here)
  if (center === BIO[BI.desert] && rng.chance(1 / 400)) desertWell(A, rng, x0 + 8, ground(x0 + 8, z0 + 8), z0 + 8);
  // fossils: half-buried in deserts and swamps, or deep underground
  if (rng.chance(1 / 64)) {
    const surf = center.dry && center.top === 'sand' || center.name.endsWith('swamp');
    const y = surf ? ground(x0 + 8, z0 + 8) - rng.range(8, 14) : rng.range(-56, -12);
    fossil(A, rng, x0 + 8, y, z0 + 8, surf ? 0 : y < 0 ? B.darkslate_diamond_ore : B.coal_ore);
  }
  // amethyst geodes
  if (rng.chance(1 / 24)) geode(A, rng, x0 + 4 + rng.nextInt(8), rng.range(-56, 26), z0 + 4 + rng.nextInt(8));
  // caves: decoration by cave biome, glow lichen everywhere
  const cols = [];
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) cols.push(caveCol(gen, x0 + lx, z0 + lz));
  const cc0 = cols[136];
  if (cc0.drip) for (let k = 0; k < 10; k++) { // dripstone caves: extra copper
    const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16), y = rng.range(-16, 60);
    gen.oreBlob(A, rng, x, y, z, 10, s => { const t = id(s); return t === B.stone || t === B.granite || t === B.diorite || t === B.andesite ? S(B.copper_ore) : 0; });
  }
  if (cc0.lush && rng.chance(0.35)) { // an azalea tree on the surface over lush caves
    const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16);
    if (!blocked(x, z)) { const y = ground(x, z); if (id(A.get(x, y, z)) === B.grass_block && id(A.get(x, y + 1, z)) === 0) TREES.azalea_tree(A, rng, x, y + 1, z); }
  }
  const G = (lx, y, lz) => bl[((y + 64) << 8) | (lz << 4) | lx] & 1023;
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const cc = cols[(lz << 4) | lx], x = x0 + lx, z = z0 + lz, ci = (lz << 4) | lx;
    const yTop = Math.min(chunk.surf[ci] - 6, 120);
    for (let y = -58; y < yTop; y++) {
      if (G(lx, y, lz) !== 0) continue;
      const below = G(lx, y - 1, lz), above = G(lx, y + 1, lz);
      const floor = VF.OPAQUE[below] && below !== B.bedrock, ceil = VF.OPAQUE[above] && above !== B.bedrock;
      const kind = caveKind(cc, y), r = rng.next();
      if (kind === 1) { // lush caves
        if (floor) {
          if (STONEY[below] || below === B.dirt || below === B.gravel) A.set(x, y - 1, z, S(r < 0.03 ? B.clay : B.moss_block));
          const r2 = rng.next();
          if (r2 < 0.05) A.set(x, y, z, S(rng.chance(0.3) ? B.flowering_azalea : B.azalea));
          else if (r2 < 0.25) A.set(x, y, z, S(B.moss_carpet));
          else if (r2 < 0.37) A.set(x, y, z, S(B.short_grass));
          else if (r2 < 0.41) A.set(x, y, z, S(B.small_tiltleaf));
          else if (r2 < 0.44 && G(lx, y + 1, lz) === 0) A.set(x, y, z, S(B.big_tiltleaf));
        } else if (ceil) {
          if (STONEY[above] && rng.chance(0.5)) A.set(x, y + 1, z, S(B.moss_block));
          if (r < 0.12) { const L = rng.range(1, 6); for (let i = 0; i < L && G(lx, y - i, lz) === 0 && y - i > -60; i++) A.set(x, y - i, z, S(rng.chance(0.2) ? B.cave_vines_lit : B.cave_vines)); }
          else if (r < 0.135) A.set(x, y, z, S(B.spore_blossom));
          else if (r < 0.17) { A.set(x, y, z, S(B.hanging_roots)); if (STONEY[above] || above === B.moss_block) A.set(x, y + 1, z, S(B.rooted_dirt)); }
        }
      } else if (kind === 2) { // dripstone caves
        if (floor && r < 0.1) {
          if (STONEY[below]) A.set(x, y - 1, z, S(B.dripstone_block));
          let h = rng.range(1, 4); while (h > 0 && G(lx, y + h - 1, lz) !== 0) h--;
          for (let i = 0; i < h; i++) A.set(x, y + i, z, S(B.pointed_dripstone, dripMeta(i, h, false)));
        } else if (ceil && r < 0.14) {
          if (STONEY[above]) A.set(x, y + 1, z, S(B.dripstone_block));
          let h = rng.range(1, 5); for (let i = 0; i < h; i++) if (G(lx, y - i, lz) !== 0) { h = i; break; }
          for (let i = 0; i < h; i++) A.set(x, y - i, z, S(B.pointed_dripstone, dripMeta(i, h, true)));
        } else if ((floor || ceil) && r < 0.4) { const yy = floor ? y - 1 : y + 1; if (STONEY[floor ? below : above]) A.set(x, yy, z, S(B.dripstone_block)); }
      } else if (kind === 3) { // hushed depths
        const sc = n.hush.noise3(x / 9, y / 9, z / 9) > -0.15;
        if (floor && sc) {
          if (r < 0.002) A.set(x, y - 1, z, S(B.hush_catalyst));
          else { if (STONEY[below]) A.set(x, y - 1, z, S(B.hush)); const r2 = rng.next(); if (r2 < 0.004) A.set(x, y, z, S(B.hush_shrieker)); else if (r2 < 0.012) A.set(x, y, z, S(B.hush_sensor)); else if (r2 < 0.1) A.set(x, y, z, S(B.hush_vein)); }
        } else if (ceil && sc && STONEY[above] && r < 0.6) A.set(x, y + 1, z, S(B.hush));
      }
      // glow lichen on cave walls (not in the hushed depths)
      if (kind !== 3 && y < yTop - 4 && rng.next() < 0.012) {
        const d = rng.nextInt(4), nx = lx + [0, 1, 0, -1][d], nz = lz + [-1, 0, 1, 0][d];
        if (nx >= 0 && nx < 16 && nz >= 0 && nz < 16 && STONEY[G(nx, y, nz)] && G(lx, y, lz) === 0) A.set(x, y, z, S(B.glow_lichen, d));
      }
    }
  }
}
// pointed dripstone meta: bit 0 = hanging, bits 1-2 = 0 tip, 1 frustum, 2 middle, 3 base (i counts from the rooted end)
function dripMeta(i, h, down) {
  const fromTip = h - 1 - i, k = fromTip === 0 ? 0 : fromTip === 1 ? 1 : i === 0 ? 3 : 2;
  return (k << 1) | (down ? 1 : 0);
}
function desertWell(A, rng, x, y, z) {
  if (id(A.get(x, y, z)) !== B.sand) return;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { A.set(x + dx, y, z + dz, S(B.sandstone)); A.set(x + dx, y - 1, z + dz, S(B.sandstone)); if (id(A.get(x + dx, y + 1, z + dz)) !== 0) A.set(x + dx, y + 1, z + dz, 0); }
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { A.set(x + dx, y + 1, z + dz, S(B.sandstone)); A.set(x + dx, y + 4, z + dz, S(B.sandstone_slab)); }
  A.set(x, y + 1, z, S(B.water)); A.set(x, y, z, S(B.water)); A.set(x, y - 1, z, S(B.sandstone));
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) A.set(x + dx, y + 1, z + dz, S(B.water));
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) A.set(x + dx * 2, y + 1, z + dz * 2, S(B.sandstone_slab));
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let i = 2; i <= 3; i++) A.set(x + dx, y + i, z + dz, S(B.sandstone));
  A.set(x, y + 4, z, S(B.sandstone));
  A.set(x + rng.range(-1, 1), y - 2, z + rng.range(-1, 1), S(B.suspicious_sand, ARCH.indexOf('desert_well')));
}
// a skeleton: spine with ribs, embedded in solid ground only
function fossil(A, rng, x, y, z, ore) {
  const alongX = rng.chance(0.5), len = rng.range(7, 12), put = (px, py, pz) => {
    const c = id(A.get(px, py, pz)); if (!VF.OPAQUE[c] || c === B.bedrock) return;
    A.set(px, py, pz, S(ore && rng.chance(0.12) ? ore : B.bone_block));
  };
  for (let i = 0; i < len; i++) {
    const [px, pz] = alongX ? [x - (len >> 1) + i, z] : [x, z - (len >> 1) + i];
    put(px, y + 3, pz);
    if (i % 2 === 0 && i > 1 && i < len - 2) for (let a = -2; a <= 2; a++) if (a) {
      const [rx, rz] = alongX ? [px, pz + a] : [px + a, pz];
      put(rx, y + 3 - (Math.abs(a) === 2 ? 1 : 0), rz); if (Math.abs(a) === 2) put(rx, y + 1, rz);
    }
  }
  const hx = alongX ? x + (len >> 1) : x, hz = alongX ? z : z + (len >> 1);
  for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) put(hx + (alongX ? dx + 1 : dx), y + 2 + dy, hz + (alongX ? 0 : 1));
}
// amethyst geode: smooth basalt, calcite, amethyst (some budding, with buds inside), hollow, sometimes cracked open
function geode(A, rng, x, y, z) {
  const r = rng.float(3.5, 5), rx = r * rng.float(0.85, 1.15), rz = r * rng.float(0.85, 1.15), ry = r * rng.float(0.8, 1);
  let air = 0; for (const [dx, dy, dz] of [[0, 0, 0], [3, 0, 0], [-3, 0, 0], [0, 3, 0], [0, -3, 0], [0, 0, 3], [0, 0, -3]]) if (!VF.OPAQUE[id(A.get(x + dx, y + dy, z + dz))]) air++;
  if (air > 1) return; // mostly in rock only
  const crack = rng.chance(0.9) ? [rng.float(-1, 1), rng.float(-0.3, 0.6), rng.float(-1, 1)] : null;
  const inner = [];
  const R = Math.ceil(r + 2);
  for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) {
    const d = Math.hypot(dx / rx, dy / ry, dz / rz) * r, c = id(A.get(x + dx, y + dy, z + dz));
    if (d > r + 1.7 || c === B.bedrock) continue;
    let st;
    if (d > r + 0.9) st = B.smooth_basalt; else if (d > r) st = B.calcite; else if (d > r - 1) st = rng.chance(0.083) ? B.budding_amethyst : B.amethyst_block; else st = 0;
    if (crack && st !== B.smooth_basalt && d > r - 1.5) { const l = Math.hypot(dx, dy, dz) || 1; if ((dx * crack[0] + dy * crack[1] + dz * crack[2]) / l > 0.93) st = 0; }
    if (st === 0 && c === 0) continue;
    if (st === 0 && VF.FLUID[c]) continue;
    A.set(x + dx, y + dy, z + dz, S(st));
    if (st === B.budding_amethyst) inner.push([x + dx, y + dy, z + dz]);
  }
  for (const [bx, by, bz] of inner) for (const [dx, dy, dz] of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
    if (!rng.chance(0.35) || id(A.get(bx + dx, by + dy, bz + dz)) !== 0) continue;
    if (Math.hypot((bx + dx - x) / rx, (by + dy - y) / ry, (bz + dz - z) / rz) * r > r - 1) continue;
    A.set(bx + dx, by + dy, bz + dz, S(B.amethyst_cluster, rng.nextInt(4)));
  }
}

// ================================================================== structures and the new biomes
// Chunks generated before the update must get the same structures as before, so they use a second manager that sees the
// old biomes (column0) and the old structure table (snapshot taken here, before the biome lists grow and structures_new.js
// adds types).
const TYPES = VF.STRUCTURE_TYPES, OLD_TYPES = {};
for (const [k, T] of Object.entries(TYPES)) OLD_TYPES[k] = Object.assign({}, T);
const addBiomes = (type, names) => { const T = TYPES[type]; if (!T || !T.biomes) return; T.biomes = [...T.biomes, ...names]; T.biomeSet = new Set(T.biomes.map(n => BI[n])); };
addBiomes('village', ['savanna_plateau']);
addBiomes('jungle_temple', ['bamboo_jungle']);
addBiomes('manor', ['ghostwood_garden']);
addBiomes('outpost', ['cherry_grove', 'jagged_peaks', 'frozen_peaks', 'savanna_plateau']);
addBiomes('hushed_city', ['cherry_grove', 'highwind_forest', 'highwind_gravelly_hills', 'highwind_savanna']);
addBiomes('igloo', ['ice_spikes']);
const SM = VF.StructureManager.prototype, gic0 = SM.generateInChunk;
SM.generateInChunk = function (world, chunk) {
  const g = this.gen;
  if (!(g instanceof VF.WorldGen) || !g.legacy || g.isNew(chunk.cx, chunk.cz)) return gic0.call(this, world, chunk);
  if (!this.oldMgr) {
    const view = Object.create(g); // the same generator, seen through the old biome rules
    view.column = function (x, z, o) { return column0.call(g, x, z, o || {}); };
    view._col = {};
    this.oldMgr = new VF.StructureManager(view, OLD_TYPES);
  }
  return gic0.call(this.oldMgr, world, chunk);
};

VF.WildGen = { SOILISH, blob, leafAt, logAt, ARCH, caveCol, NZ, OLD_TYPES };
})(globalThis.VF = globalThis.VF || {});
