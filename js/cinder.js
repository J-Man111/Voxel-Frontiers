// Voxel Frontier - the Cinderdeep. Terrain (3D density between a bedrock floor and ceiling, lava sea up to y 31), five biomes,
// decoration (ores, lightstone, huge fungi, vines, basalt columns, delta pools, fossils), Cinder fortresses and bastion
// remnants, Cinder portals (lighting, linking, building), fireballs, the Cinderdeep mobs and Cinder spawning.
// The Cinderdeep is a second World ('<id>@cinder') that main.js switches to; world.js picks VF.CinderGen for dim 'cinder'.
(function (VF) {
'use strict';
const B = VF.B, BL = VF.BLOCKS, S = VF.state, id = s => s & 1023;
const LAVA_Y = 31, TOP = 127; // lava fills open space at y <= 31; bedrock ceiling up to y 127
const TAU = Math.PI * 2;

// ================================================================== textures (registered before the atlas is built)
if (VF.Textures) (function () {
  const T = VF.Textures, P = T.paint, { noisy, vary, mul, mix, rect, egg, blob, OUT, bricks, bordered, planks } = P, add = T.add;
  const NR = [110, 45, 45];
  const rack = p => { noisy(NR, 0.1, 0.2)(p); for (let i = 0; i < 40; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), vary([80, 30, 30], p.r, 0.1)); };
  const specks = (p, col, n, big) => {
    for (let i = 0; i < n; i++) {
      const x = p.r.nextInt(15), y = p.r.nextInt(15);
      p.set(x, y, vary(col, p.r, 0.1));
      if (big) { p.set(x + 1, y, vary(mul(col, 0.85), p.r, 0.1)); if (p.r.chance(0.5)) p.set(x, y + 1, vary(mul(col, 0.75), p.r, 0.1)); }
    }
  };
  const swirl = (cols, cells) => p => { const n = p.vnoise(cells); for (let i = 0; i < 256; i++) { const v = n[i], k = Math.min(cols.length - 1, Math.floor(v * cols.length)); p.set(i & 15, i >> 4, vary(cols[k], p.r, 0.06)); } };
  const stemSide = (base, streak) => p => {
    const off = []; for (let x = 0; x < 16; x++) off.push(p.r.next());
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      let c = mul(base, 0.85 + off[x] * 0.3);
      if ((x * 5 + Math.floor(y / 3)) % 7 === 0) c = streak;
      p.set(x, y, vary(c, p.r, 0.07));
    }
  };
  const stemTop = (inner, ring, bark) => p => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), r = Math.hypot(x - 7.5, y - 7.5);
      p.set(x, y, vary(d > 6.6 ? bark : Math.floor(r) % 3 === 0 ? ring : inner, p.r, 0.06));
    }
  };
  const sporeturf = (top, dark) => p => { const n = p.vnoise(8); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(n[i] > 0.6 ? mul(top, 1.15) : n[i] < 0.3 ? dark : top, p.r, 0.08)); };
  const sporeturfSide = (top, dark) => p => {
    rack(p);
    const h = []; for (let x = 0; x < 16; x++) h.push(3 + p.r.nextInt(3) + (x % 5 === 2 ? 2 : 0));
    for (let x = 0; x < 16; x++) for (let y = 0; y < h[x]; y++) p.set(x, y, vary(y === h[x] - 1 ? dark : top, p.r, 0.08));
  };
  const wart = (base, light) => p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(n[i] > 0.65 ? light : mul(base, 0.8 + n[i] * 0.4), p.r, 0.08)); };
  const plant = draw => p => { p.clear(); draw(p); };
  const strands = (col, tip, up) => plant(p => {
    for (const x of [3, 7, 11, 13]) {
      let cx = x;
      for (let y = 0; y < 16; y++) {
        if (p.r.chance(0.2)) cx += p.r.chance(0.5) ? 1 : -1;
        cx = Math.max(1, Math.min(14, cx));
        const yy = up ? 15 - y : y;
        p.set(cx, yy, vary(y > 12 ? tip : col, p.r, 0.1));
        if (y % 4 === 2) p.set(cx + 1, yy, vary(mul(col, 0.8), p.r, 0.1));
      }
    }
  });
  const fungus = (cap, spots, stem) => plant(p => {
    for (let y = 9; y < 16; y++) { p.set(7, y, vary(stem, p.r, 0.06)); p.set(8, y, vary(mul(stem, 0.85), p.r, 0.06)); }
    for (let y = 3; y < 9; y++) for (let x = 2; x < 14; x++) {
      const w = y < 5 ? 3 + (y - 3) * 2 : 6;
      if (Math.abs(x - 7.5) <= w) p.set(x, y, vary(p.r.chance(0.18) ? spots : cap, p.r, 0.08));
    }
  });
  const roots = (col, tip) => plant(p => {
    for (let k = 0; k < 7; k++) {
      let x = 2 + p.r.nextInt(12);
      const h = 6 + p.r.nextInt(8);
      for (let y = 15; y > 15 - h; y--) { if (p.r.chance(0.25)) x += p.r.chance(0.5) ? 1 : -1; p.set(x, y, vary(15 - y > h - 3 ? tip : col, p.r, 0.1)); }
    }
  });
  const wartCrop = stage => plant(p => {
    const n = [3, 5, 7][stage], h = [3, 5, 8][stage];
    for (let k = 0; k < n; k++) {
      const x = 2 + p.r.nextInt(12), top = 15 - h + p.r.nextInt(3);
      for (let y = 15; y >= top; y--) p.set(x, y, vary([120, 20, 25], p.r, 0.1));
      p.set(x, top, [170, 40, 40]); p.set(x + 1, top, [150, 30, 30]); p.set(x - 1, top + 1, [150, 30, 30]);
    }
  });
  const flame = (core, mid, tip) => p => {
    p.clear();
    const h = []; for (let x = 0; x < 16; x++) h.push(6 + Math.round(8 * Math.abs(Math.sin(x * 0.85 + 2.1)) * (0.6 + p.r.next() * 0.4)));
    for (let x = 0; x < 16; x++) for (let y = 15; y > 15 - h[x]; y--) {
      const t = (15 - y) / h[x];
      if (t > 0.85 && p.r.chance(0.5)) continue;
      p.set(x, y, vary(t < 0.3 ? core : t < 0.6 ? mid : tip, p.r, 0.08));
    }
  };
  const PB = [52, 46, 56], PBM = [28, 24, 32];
  const tiles = {
    cinder_portal: p => { // purple swirl, see-through (alpha 175; 200 would be the tint marker)
      const n = p.vnoise(4);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const a = Math.sin((x + n[y * 16 + x] * 9) * 0.7 + y * 0.35) * 0.5 + 0.5;
        p.set(x, y, vary(mix([70, 10, 160], [190, 110, 255], a), p.r, 0.06), 175);
      }
    },
    cinder_bricks: bricks([62, 30, 36], [30, 14, 18], 4, 8),
    red_cinder_bricks: bricks([96, 12, 16], [48, 6, 8], 4, 8),
    cinder_quartz_ore: p => { rack(p); specks(p, [235, 228, 215], 14, true); },
    cinder_gold_ore: p => { rack(p); specks(p, [250, 205, 70], 12, true); },
    relic_slag_side: p => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const band = Math.floor((y + Math.sin(x * 0.7) * 1.5) / 3) % 2;
        p.set(x, y, vary(band ? [98, 72, 64] : [78, 56, 50], p.r, 0.08));
      }
      specks(p, [130, 105, 95], 8, false);
    },
    relic_slag_top: p => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const r = Math.hypot(x - 7.5, y - 7.5) + Math.atan2(y - 7.5, x - 7.5) * 0.8;
        p.set(x, y, vary(Math.floor(r) % 3 === 0 ? [120, 92, 82] : [86, 62, 56], p.r, 0.07));
      }
    },
    lightstone: p => { const n = p.vnoise(5); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(n[i] > 0.62 ? [255, 236, 160] : n[i] < 0.3 ? [150, 105, 55] : [215, 170, 95], p.r, 0.08)); },
    magma_block: p => {
      const n = p.vnoise(4);
      for (let i = 0; i < 256; i++) { const v = n[i], crack = Math.abs(v - 0.5) < 0.06; p.set(i & 15, i >> 4, vary(crack ? [255, 150, 40] : v > 0.5 ? [95, 30, 15] : [60, 18, 10], p.r, 0.1)); }
      specks(p, [250, 110, 20], 10, false);
    },
    basalt_side: p => { const off = []; for (let x = 0; x < 16; x++) off.push(p.r.next()); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(mul([80, 80, 88], 0.8 + off[x] * 0.35), p.r, 0.06)); },
    basalt_top: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); p.set(x, y, vary(d > 6.6 ? [60, 60, 66] : Math.floor(d) % 2 ? [78, 78, 86] : [92, 92, 100], p.r, 0.06)); } },
    polished_basalt_side: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x === 0 || x === 15 ? [70, 70, 78] : (x % 5 === 2 ? [96, 96, 104] : [108, 108, 116]), p.r, 0.04)); },
    polished_basalt_top: bordered([100, 100, 108], [70, 70, 78], (x, y) => (x === 7 || x === 8) && (y === 7 || y === 8) ? [80, 80, 88] : null),
    charstone: p => { noisy([42, 36, 44], 0.1, 0.18)(p); specks(p, [64, 56, 66], 14, false); },
    charstone_top: P.cobble([48, 42, 50], 0.55),
    polished_charstone_bricks: bricks(PB, PBM, 4, 8),
    cracked_polished_charstone_bricks: bricks(PB, PBM, 4, 8, (p, x, y) => (Math.abs(x - 5 - (y >> 1)) < 1 && y > 0 && y < 15) || (Math.abs(x - 12 + (y >> 2)) < 1 && y > 6) ? [18, 15, 20] : null),
    chiseled_polished_charstone: bordered([56, 50, 60], [30, 26, 34], (x, y) => {
      const dx = Math.abs(x - 7.5), dy = Math.abs(y - 7.5);
      return (dx < 4 && dy < 4 && (Math.floor(dx) === 3 || Math.floor(dy) === 3)) || (dx < 1 && dy < 1) ? [34, 30, 38] : null;
    }),
    gilded_charstone: p => { noisy([42, 36, 44], 0.1, 0.18)(p); specks(p, [250, 200, 60], 18, true); },
    scarlet_sporeturf: sporeturf([140, 20, 22], [90, 10, 14]),
    scarlet_sporeturf_side: sporeturfSide([140, 20, 22], [90, 10, 14]),
    gloam_sporeturf: sporeturf([30, 120, 110], [20, 80, 75]),
    gloam_sporeturf_side: sporeturfSide([30, 120, 110], [20, 80, 75]),
    scarlet_stem: stemSide([110, 36, 58], [190, 50, 40]),
    scarlet_stem_top: stemTop([120, 48, 66], [96, 34, 52], [92, 26, 44]),
    gloam_stem: stemSide([60, 70, 90], [40, 170, 150]),
    gloam_stem_top: stemTop([56, 120, 118], [44, 96, 96], [58, 60, 82]),
    scarlet_planks: planks([112, 52, 76]),
    gloam_planks: planks([48, 116, 110]),
    cinder_wart_block: wart([125, 12, 14], [170, 30, 26]),
    gloam_wart_block: wart([24, 125, 122], [50, 170, 160]),
    glowcap: p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(n[i] > 0.6 ? [255, 220, 140] : n[i] < 0.35 ? [215, 110, 50] : [245, 160, 80], p.r, 0.07)); },
    scarlet_fungus: fungus([180, 30, 30], [250, 170, 60], [200, 130, 90]),
    gloam_fungus: fungus([30, 150, 140], [240, 120, 40], [220, 120, 60]),
    scarlet_roots: roots([150, 30, 40], [200, 60, 60]),
    gloam_roots: roots([30, 140, 130], [60, 190, 170]),
    bleeding_vines: strands([140, 20, 25], [200, 50, 40], false),
    spiral_vines: strands([30, 140, 130], [70, 200, 180], true),
    cinder_wart_0: wartCrop(0), cinder_wart_1: wartCrop(1), cinder_wart_2: wartCrop(2),
    cinder_wart: p => { blob([150, 25, 30], 4.5, [190, 55, 50])(p); },
    quartz_block_side: p => { noisy([232, 226, 218], 0.025, 0.05)(p); for (let x = 0; x < 16; x++) { p.set(x, 0, [212, 205, 196]); p.set(x, 15, [205, 198, 188]); } },
    quartz_block_top: bordered([236, 230, 222], [214, 207, 198]),
    bone_block_side: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x % 4 === 0 ? [196, 190, 168] : [228, 222, 200], p.r, 0.04)); },
    bone_block_top: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); p.set(x, y, vary(d > 6.6 ? [228, 222, 200] : d > 3.6 ? [212, 206, 184] : d > 1.6 ? [190, 182, 160] : [150, 140, 118], p.r, 0.04)); } },
    wraith_fire: flame([200, 255, 255], [70, 210, 230], [30, 120, 160]),
    chain: plant(p => { // links alternate face-on (an outlined ring) and edge-on (a thin bar)
      const D = [46, 50, 62], Lc = [92, 98, 116];
      for (let y = 0; y < 16; y++) {
        const k = y & 7, face = k < 4;
        if (face) { for (const x of [6, 9]) p.set(x, y, k === 0 || k === 3 ? D : Lc); if (k === 0 || k === 3) for (const x of [7, 8]) p.set(x, y, k === 0 ? Lc : D); }
        else { p.set(7, y, Lc); p.set(8, y, D); }
      }
    }),
    // items
    quartz: p => { p.clear(); for (const [x, y, c] of [[7, 3, 0], [8, 3, 1], [6, 4, 0], [7, 4, 1], [8, 4, 1], [9, 4, 2], [5, 5, 0], [6, 5, 1], [7, 5, 1], [8, 5, 1], [9, 5, 2], [10, 5, 2]]) p.set(x, y, [[250, 248, 240], [228, 222, 210], [200, 192, 180]][c]); for (let y = 6; y < 13; y++) for (let x = 4 + (y - 6) / 3 | 0; x < 12 - (y - 6) / 2; x++) p.set(x, y, vary(x < 7 ? [245, 240, 232] : [215, 208, 196], p.r, 0.03)); p.outline(OUT); },
    cinder_brick: p => { p.clear(); for (let y = 5; y < 11; y++) for (let x = 2; x < 14; x++) p.set(x, y, vary(y === 5 ? [96, 46, 54] : y === 10 ? [42, 20, 24] : [68, 32, 38], p.r, 0.07)); p.outline(OUT); },
    blackforge_scrap: p => { p.clear(); for (let y = 4; y < 13; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 7.5, (y - 8.5) * 1.2) < 5) p.set(x, y, vary(y < 7 ? [110, 86, 80] : (x + y) % 4 === 0 ? [60, 44, 40] : [84, 62, 56], p.r, 0.08)); p.outline(OUT); },
    flamewisp_rod: p => { p.clear(); for (let i = 0; i < 12; i++) { p.set(2 + i, 13 - i, [255, 210, 70]); p.set(3 + i, 13 - i, [230, 140, 30]); p.set(2 + i, 12 - i, [255, 245, 170]); } p.outline([90, 40, 10]); },
    wailer_tear: p => { p.clear(); for (let y = 3; y < 13; y++) for (let x = 4; x < 12; x++) { const r = y < 8 ? (y - 3) * 0.6 : 3.2 - Math.max(0, y - 10) * 0.8; if (Math.abs(x - 7.5) < r) p.set(x, y, vary(x < 7 && y < 10 ? [250, 252, 255] : [205, 225, 235], p.r, 0.03)); } p.outline([110, 130, 145]); },
    magma_cream: p => { blob([215, 110, 30], 4.5, [255, 210, 80])(p); p.set(6, 6, [255, 245, 170]); p.set(7, 6, [255, 230, 140]); },
    fireball: p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(n[i] > 0.6 ? [255, 240, 150] : n[i] > 0.35 ? [250, 150, 40] : [180, 60, 20], p.r, 0.08)); },
    small_fireball: p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(n[i] > 0.5 ? [255, 220, 90] : [240, 110, 20], p.r, 0.08)); },
  };
  for (const [n, f] of Object.entries(tiles)) add(n, f);
  // spawn eggs (base, spots)
  const EGGS = { wailer: [[245, 245, 245], [190, 190, 190]], flamewisp: [[245, 180, 20], [255, 250, 150]], snoutkin: [[200, 125, 110], [240, 200, 120]],
    rotted_snoutkin: [[225, 140, 140], [80, 110, 50]], lava_slime: [[60, 10, 8], [250, 200, 20]], tuskbeast: [[190, 110, 90], [95, 100, 100]],
    strider: [[155, 50, 50], [120, 110, 110]], charred_skeleton: [[25, 25, 25], [70, 75, 75]] };
  for (const [m, [a, b]] of Object.entries(EGGS)) add(m + '_spawn_egg', egg(a, b));
  // mob tiles (16x16, stretched over model faces)
  const K = [20, 20, 20];
  const M = (name, base, fn, amt = 0.06, bl = 0.1) => add(name, p => { noisy(base, amt, bl)(p); if (fn) fn(p); });
  M('mob_wailer', [240, 240, 240], p => specks(p, [215, 215, 215], 12, false), 0.03, 0.05);
  M('mob_wailer_face', [240, 240, 240], p => { rect(p, 3, 5, 6, 5, [60, 60, 60]); rect(p, 9, 5, 12, 5, [60, 60, 60]); rect(p, 6, 10, 9, 10, [60, 60, 60]); }, 0.03, 0.05);
  M('mob_wailer_shoot', [240, 240, 240], p => {
    rect(p, 3, 4, 6, 6, K); rect(p, 9, 4, 12, 6, K); rect(p, 4, 7, 4, 9, [170, 170, 180]); rect(p, 11, 7, 11, 9, [170, 170, 180]);
    rect(p, 5, 10, 10, 13, [40, 10, 10]); rect(p, 6, 11, 9, 12, [130, 20, 20]);
  }, 0.03, 0.05);
  M('mob_wailer_leg', [225, 225, 225], null, 0.04, 0.05);
  M('mob_flamewisp', [240, 170, 30], p => specks(p, [255, 230, 110], 30, false), 0.08, 0.15);
  M('mob_flamewisp_face', [240, 170, 30], p => { rect(p, 2, 6, 5, 7, [60, 20, 0]); rect(p, 10, 6, 13, 7, [60, 20, 0]); rect(p, 4, 11, 11, 11, [140, 60, 0]); }, 0.08, 0.15);
  M('mob_flamewisp_rod', [255, 200, 60], p => { for (let y = 0; y < 16; y += 3) for (let x = 0; x < 16; x++) p.set(x, y, [230, 130, 20]); });
  M('mob_magma', [70, 18, 10], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x * 3 + y * 5) % 11 === 0 || p.r.chance(0.06)) p.set(x, y, vary([240, 120, 30], p.r, 0.1)); }, 0.1, 0.15);
  M('mob_magma_face', [70, 18, 10], p => { rect(p, 2, 5, 5, 6, [255, 170, 40]); rect(p, 10, 5, 13, 6, [255, 170, 40]); rect(p, 3, 5, 3, 6, [255, 240, 150]); rect(p, 11, 5, 11, 6, [255, 240, 150]); }, 0.1, 0.15);
  M('mob_magma_core', [255, 170, 40], p => specks(p, [255, 240, 150], 30, false), 0.08, 0.1);
  const PIG = [225, 150, 135];
  M('mob_snoutkin', PIG, p => specks(p, [200, 125, 110], 14, false));
  M('mob_snoutkin_face', PIG, p => { rect(p, 3, 5, 4, 6, K); rect(p, 11, 5, 12, 6, K); rect(p, 2, 5, 2, 6, [245, 245, 245]); rect(p, 13, 5, 13, 6, [245, 245, 245]); rect(p, 2, 13, 3, 15, [245, 240, 220]); rect(p, 12, 13, 13, 15, [245, 240, 220]); });
  M('mob_snoutkin_snout', [235, 160, 145], p => { rect(p, 4, 6, 5, 9, [120, 60, 60]); rect(p, 10, 6, 11, 9, [120, 60, 60]); });
  M('mob_snoutkin_shirt', [120, 80, 45], p => { rect(p, 0, 12, 15, 13, [200, 160, 50]); specks(p, [90, 60, 35], 10, false); });
  M('mob_snoutkin_pants', [110, 75, 45], p => { rect(p, 0, 0, 15, 2, [70, 50, 30]); rect(p, 6, 0, 9, 2, [230, 190, 60]); });
  M('mob_snoutkin_ear', [215, 140, 125]);
  const ZP = [215, 140, 135], ROT = [110, 150, 80];
  M('mob_rsnoutkin', ZP, p => { for (let k = 0; k < 4; k++) { const x = p.r.nextInt(12), y = p.r.nextInt(12); rect(p, x, y, x + 3, y + 2, vary(ROT, p.r, 0.1)); } });
  M('mob_rsnoutkin_face', ZP, p => { rect(p, 3, 5, 4, 6, K); rect(p, 11, 5, 12, 6, K); rect(p, 8, 1, 14, 4, [235, 230, 215]); rect(p, 0, 9, 4, 13, ROT); rect(p, 12, 13, 13, 15, [245, 240, 220]); });
  M('mob_rsnoutkin_shirt', [100, 85, 55], p => { for (let k = 0; k < 6; k++) { const x = p.r.nextInt(14), y = p.r.nextInt(14); rect(p, x, y, x + 1, y + 1, ZP); } rect(p, 0, 12, 15, 13, [180, 145, 50]); });
  M('mob_tuskbeast', [190, 115, 95], p => specks(p, [160, 90, 72], 22, true), 0.08, 0.12);
  M('mob_tuskbeast_face', [190, 115, 95], p => { rect(p, 2, 3, 3, 4, K); rect(p, 12, 3, 13, 4, K); rect(p, 4, 8, 11, 15, [215, 150, 135]); rect(p, 5, 11, 6, 12, [90, 45, 40]); rect(p, 9, 11, 10, 12, [90, 45, 40]); }, 0.08, 0.12);
  M('mob_tuskbeast_mane', [115, 70, 55], p => specks(p, [85, 50, 40], 20, false), 0.1, 0.12);
  M('mob_tusk', [240, 235, 215]);
  M('mob_strider', [165, 45, 45], p => specks(p, [130, 30, 30], 20, false));
  M('mob_strider_face', [165, 45, 45], p => { rect(p, 3, 4, 5, 6, [250, 240, 200]); rect(p, 10, 4, 12, 6, [250, 240, 200]); rect(p, 4, 5, 4, 6, K); rect(p, 11, 5, 11, 6, K); rect(p, 4, 10, 11, 11, [90, 20, 20]); });
  M('mob_strider_cold', [130, 95, 130], p => specks(p, [100, 75, 105], 20, false));
  M('mob_strider_cold_face', [130, 95, 130], p => { rect(p, 3, 4, 5, 6, [230, 230, 240]); rect(p, 10, 4, 12, 6, [230, 230, 240]); rect(p, 4, 5, 4, 6, K); rect(p, 11, 5, 11, 6, K); rect(p, 5, 10, 10, 10, [60, 40, 60]); });
  M('mob_strider_leg', [120, 110, 110], p => specks(p, [95, 85, 85], 16, false));
  M('mob_strider_hair', [70, 40, 40], p => { for (let x = 0; x < 16; x += 2) for (let y = 0; y < 16; y++) p.set(x, y, [40, 25, 25]); });
  const WS = [42, 42, 44];
  M('mob_wskel', WS, null, 0.1, 0.12);
  add('mob_wskel_ribs', p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const rib = y % 3 === 1 || x === 7 || x === 8; p.set(x, y, rib ? vary(WS, p.r, 0.08) : [12, 12, 12]); } });
  M('mob_wskel_face', WS, p => { rect(p, 3, 6, 5, 8, [8, 8, 8]); rect(p, 10, 6, 12, 8, [8, 8, 8]); rect(p, 7, 10, 8, 11, [8, 8, 8]); rect(p, 4, 13, 11, 13, [8, 8, 8]); }, 0.1, 0.12);
})();

// ================================================================== loot tables (entries whose item does not exist are dropped)
if (VF.LOOT) {
  const L = {
    cinder_bridge: { rolls: [2, 4], entries: [['diamond', 5, 1, 3], ['iron_ingot', 5, 1, 5], ['gold_ingot', 15, 1, 3], ['golden_sword', 5, 1, 1], ['golden_chestplate', 5, 1, 1],
      ['flint_and_steel', 5, 1, 1], ['cinder_wart', 5, 3, 7], ['saddle', 10, 1, 1], ['obsidian', 2, 2, 4], ['golden_horse_armor', 8, 1, 1], ['iron_horse_armor', 5, 1, 1], ['diamond_horse_armor', 3, 1, 1]] },
    bastion_treasure: { rolls: [3, 5], entries: [['blackforge_ingot', 15, 1, 1], ['relic_slag', 10, 1, 1], ['blackforge_scrap', 8, 1, 1], ['relic_slag', 4, 2, 2],
      ['diamond_sword', 6, 1, 1, 'random'], ['diamond_chestplate', 6, 1, 1, 'random'], ['diamond_helmet', 6, 1, 1, 'random'], ['diamond_leggings', 6, 1, 1, 'random'], ['diamond_boots', 6, 1, 1, 'random'],
      ['diamond', 5, 2, 6], ['gold_block', 5, 2, 5], ['gold_ingot', 6, 3, 9], ['iron_ingot', 6, 3, 9], ['tearstone', 5, 3, 5], ['magma_cream', 3, 3, 8], ['gilded_charstone', 5, 5, 15]] },
    bastion_other: { rolls: [4, 7], entries: [['diamond_pickaxe', 6, 1, 1, 'random'], ['diamond_shovel', 6, 1, 1], ['crossbow', 6, 1, 1, 'random'], ['relic_slag', 6, 1, 1], ['blackforge_scrap', 3, 1, 1],
      ['golden_apple', 6, 1, 1], ['book', 6, 1, 1, { only: ['wraith_stride'] }], ['iron_sword', 4, 1, 1], ['iron_block', 2, 1, 1], ['golden_boots', 2, 1, 1, { only: ['wraith_stride'] }],
      ['golden_axe', 2, 1, 1, 'random'], ['gold_block', 2, 1, 1], ['gold_ingot', 6, 1, 6], ['iron_ingot', 6, 1, 6], ['golden_sword', 2, 1, 1], ['golden_chestplate', 2, 1, 1],
      ['golden_helmet', 2, 1, 1], ['golden_leggings', 2, 1, 1], ['tearstone', 8, 1, 5], ['gilded_charstone', 6, 2, 5], ['magma_cream', 6, 2, 6], ['bone_block', 8, 3, 6],
      ['iron_nugget', 6, 2, 8], ['obsidian', 6, 4, 6], ['gold_nugget', 8, 2, 8], ['string', 4, 4, 6], ['arrow', 8, 5, 17], ['cooked_porkchop', 4, 2, 5]] },
    snoutkin_barter: { rolls: [1, 1], entries: [['book', 5, 1, 1, { only: ['wraith_stride'] }], ['iron_boots', 8, 1, 1, { only: ['wraith_stride'] }], ['iron_nugget', 10, 10, 36],
      ['warp_pearl', 10, 2, 4], ['string', 20, 3, 9], ['quartz', 20, 5, 12], ['obsidian', 40, 1, 1], ['tearstone', 40, 1, 3], ['fire_charge', 40, 1, 1], ['leather', 40, 2, 4],
      ['wraith_sand', 40, 2, 8], ['cinder_brick', 40, 2, 8], ['arrow', 40, 6, 12], ['gravel', 40, 8, 16], ['charstone', 40, 8, 16]] },
  };
  L.bastion_treasure.extra = [['blackforge_upgrade_smithing_template', 1]];   // always one in the treasure chest
  L.bastion_other.extra = [['blackforge_upgrade_smithing_template', 0.1]];     // 10% in every other bastion chest
  for (const [k, t] of Object.entries(L)) { t.entries = t.entries.filter(e => VF.I[e[0]] !== undefined); VF.LOOT[k] = t; }
}

// ================================================================== terrain generator
// biome climate points [biome, temperature, humidity, offset] (classic multi-noise style: nearest point wins)
const CLIMATE = [['cinder_wastes', 0, 0, 0], ['wraith_sand_valley', 0, -0.5, 0.01], ['scarlet_forest', 0.5, 0, 0.01], ['gloam_forest', 0, 0.5, 0.02], ['basalt_deltas', -0.5, 0, 0.015]];
const fastHash = (seed, x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ seed; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) & 255; };
const NY = (TOP + 1) / 4 + 1; // coarse density grid layers (every 4 blocks from y 0 to 128)

class CinderGen {
  constructor(seed) {
    this.seed = seed >>> 0; this.cinder = true;
    const N = s => new VF.Noise(VF.hash2(this.seed, s, 0x4e7e5));
    this.nCave = N(1); this.nDetail = N(2); this.nTemp = N(3); this.nHum = N(4); this.nSurf = N(5); this.nPatch = N(6); this.nJit = N(7);
    this.pts = CLIMATE.map(([n, t, h, o]) => [VF.BI[n], t, h, o]);
    this.structs = new VF.StructureManager(this, CINDER_TYPES);
    this._col = {};
  }
  biomeAt(x, z) {
    const j = this.nJit.noise2(x / 11, z / 11) * 0.025;
    const t = this.nTemp.fbm2(x / 420, z / 420, 3) + j, h = this.nHum.fbm2(x / 420, z / 420, 3) - j;
    let best = this.pts[0][0], bd = Infinity;
    for (const [b, pt, ph, o] of this.pts) { const d = (t - pt) * (t - pt) + (h - ph) * (h - ph) + o; if (d < bd) { bd = d; best = b; } }
    return best;
  }
  height() { return TOP; } // the ceiling: structures and spawning find their own floors
  column(x, z, o) { o = o || {}; o.h = TOP + 1; o.biome = this.biomeAt(x, z); o.amp3 = 0; return o; }
  // raw density: > 0 is solid. Big flattened caverns, a solid floor under the lava sea and a solid roof
  density(x, y, z) {
    let d = this.nCave.fbm3(x / 96, y / 40, z / 96, 3) + this.nDetail.noise3(x / 28, y / 20, z / 28) * 0.22 + 0.03;
    if (y < 22) d += (22 - y) * 0.05;
    if (y > 98) d += (y - 98) * 0.045;
    return d;
  }
  generateTerrain(chunk) {
    const x0 = chunk.cx * 16, z0 = chunk.cz * 16, blocks = chunk.blocks, seed = this.seed;
    const G = new Float32Array(25 * NY);
    for (let gy = 0; gy < NY; gy++) for (let gz = 0; gz < 5; gz++) for (let gx = 0; gx < 5; gx++)
      G[(gy * 5 + gz) * 5 + gx] = this.density(x0 + gx * 4, gy * 4, z0 + gz * 4);
    const RACK = B.cinderstone, BED = B.bedrock, LAVA = B.lava;
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const ci = (lz << 4) | lx, gx = lx >> 2, gz = lz >> 2, fx = (lx & 3) / 4, fz = (lz & 3) / 4;
      chunk.biomes[ci] = this.biomeAt(x0 + lx, z0 + lz);
      for (let y = 0; y <= TOP; y++) {
        let b;
        if (y === 0 || y === TOP || (y < 5 && fastHash(seed, x0 + lx, y, z0 + lz) < (5 - y) * 51) || (y > TOP - 5 && fastHash(seed ^ 0x77, x0 + lx, y, z0 + lz) < (y - TOP + 5) * 51)) b = BED;
        else {
          const gy = y >> 2, fy = (y & 3) / 4, i = (gy * 5 + gz) * 5 + gx;
          const a0 = G[i] + (G[i + 1] - G[i]) * fx, a1 = G[i + 5] + (G[i + 6] - G[i + 5]) * fx;
          const b0 = G[i + 25] + (G[i + 26] - G[i + 25]) * fx, b1 = G[i + 30] + (G[i + 31] - G[i + 30]) * fx;
          const c0 = a0 + (a1 - a0) * fz, c1 = b0 + (b1 - b0) * fz;
          b = c0 + (c1 - c0) * fy > 0 ? RACK : y <= LAVA_Y ? LAVA : 0;
        }
        if (b) blocks[((y + 64) << 8) | ci] = b;
      }
    }
    this.surface(chunk);
  }
  // biome surfaces: sporeturf tops, wraith sand / wraith soil floors, basalt and charstone in the deltas, gravel and wraith sand by the lava
  surface(chunk) {
    const x0 = chunk.cx * 16, z0 = chunk.cz * 16, bl = chunk.blocks, RACK = B.cinderstone;
    const I = (y, ci) => ((y + 64) << 8) | ci;
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const ci = (lz << 4) | lx, x = x0 + lx, z = z0 + lz, name = VF.BIOMES[chunk.biomes[ci]].name;
      const depthMax = 2 + Math.floor((this.nSurf.noise2(x / 9, z / 9) + 1) * 1.5), patch = this.nPatch.noise2(x / 14, z / 14);
      let depth = -1, open = false;
      for (let y = TOP - 1; y > 0; y--) {
        const i = I(y, ci), b = bl[i];
        if (b === 0 || b === B.lava) { depth = -1; open = b === 0; continue; }
        depth++;
        if (b !== RACK) continue;
        const under = bl[I(y - 1, ci)], ceilingFace = under === 0;
        let nb = 0;
        if (name === 'basalt_deltas') {
          if ((open && depth < depthMax + 3) || ceilingFace) nb = this.nPatch.noise3(x / 7, y / 7, z / 7) > -0.1 ? B.basalt : B.charstone;
        } else if (name === 'wraith_sand_valley') {
          if (open && depth < depthMax) nb = (patch + this.nSurf.noise3(x / 5, y / 5, z / 5) * 0.4) > 0 ? B.wraith_sand : B.wraith_soil;
        } else if (name === 'scarlet_forest' || name === 'gloam_forest') {
          if (open && depth === 0) nb = name === 'scarlet_forest' ? B.scarlet_sporeturf : B.gloam_sporeturf;
        } else if (open && depth === 0 && y >= LAVA_Y - 3 && y <= LAVA_Y + 4) {
          if (patch > 0.35) nb = B.gravel; else if (patch < -0.45) nb = B.wraith_sand;
        }
        if (nb) bl[i] = nb;
      }
      chunk.surf[ci] = TOP;
    }
  }

  // ------------------------------------------------------------ decoration (A writes into this chunk and unfinished neighbours)
  decorate(world, chunk, A) {
    const cx = chunk.cx, cz = chunk.cz, x0 = cx * 16, z0 = cz * 16;
    const rng = new VF.Random(VF.hash2(this.seed ^ 0x4e7dec, cx, cz));
    const name = VF.BIOMES[chunk.biomes[8 * 16 + 8]].name;
    const RACK = B.cinderstone, rackLike = b => b === RACK || b === B.basalt || b === B.charstone || b === B.wraith_soil;
    const blob = (n, size, ylo, yhi, block, rep = s => id(s) === RACK) => {
      const st = S(B[block]);
      for (let k = 0; k < n; k++) {
        const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16), y = rng.range(ylo, yhi);
        VF.WorldGen.prototype.oreBlob.call(this, A, rng, x, y, z, size, s => rep(s) ? st : 0);
      }
    };
    blob(2, 33, 5, 41, 'gravel'); blob(2, 33, 5, 31, 'charstone'); blob(3, 33, 27, 36, 'magma_block');
    blob(16, 14, 10, 117, 'cinder_quartz_ore'); blob(10, 10, 10, 117, 'cinder_gold_ore');
    if (name === 'basalt_deltas') { blob(8, 12, 10, 117, 'cinder_gold_ore', s => rackLike(id(s))); blob(10, 14, 10, 117, 'cinder_quartz_ore', s => rackLike(id(s))); }
    // relic slag: small hidden veins (never touching air or lava), mostly around y 15
    const hidden = (x, y, z) => { for (const [dx, dy, dz] of N6) { const b = id(A.get(x + dx, y + dy, z + dz)); if (b === 0 || b === B.lava) return false; } return true; };
    for (const [size, lo, hi] of [[3, 8, 24], [2, 8, 119]]) {
      const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16), y = size === 3 ? lo + rng.nextInt(9) + rng.nextInt(9) : rng.range(lo, hi);
      for (let k = 0; k < size * 2; k++) {
        const px = x + rng.range(-1, 1), py = y + rng.range(-1, 1), pz = z + rng.range(-1, 1);
        if (rackLike(id(A.get(px, py, pz))) && hidden(px, py, pz)) A.set(px, py, pz, S(B.relic_slag));
      }
    }
    // structures (fortresses and bastions)
    this.structs.generateInChunk(world, chunk);
    const blocked = (x, z) => VF.Structures.blocksVegetation(chunk, x, z);

    // floors (air block above a solid one) and ceilings (air block under a solid one) per column, from the chunk itself
    const at = (lx, y, lz) => chunk.blocks[((y + 64) << 8) | (lz << 4) | lx] & 1023;
    const FL = [], CE = [];
    const floors = (lx, lz) => {
      const k = (lz << 4) | lx; if (FL[k]) return FL[k];
      const out = []; for (let y = TOP - 2; y > 1; y--) { const b = at(lx, y - 1, lz); if (at(lx, y, lz) === 0 && VF.SOLID[b] && b !== B.bedrock) out.push(y); }
      return FL[k] = out;
    };
    const ceilings = (lx, lz) => {
      const k = (lz << 4) | lx; if (CE[k]) return CE[k];
      const out = []; for (let y = TOP - 2; y > LAVA_Y; y--) { const b = at(lx, y + 1, lz); if (at(lx, y, lz) === 0 && VF.SOLID[b] && b !== B.bedrock) out.push(y); }
      return CE[k] = out;
    };
    const pickFloor = (minY = LAVA_Y + 1) => { // random floor spot in this chunk: [x, y, z] with y the air block
      const lx = rng.nextInt(16), lz = rng.nextInt(16), f = floors(lx, lz).filter(y => y >= minY);
      return f.length ? [x0 + lx, f[rng.nextInt(f.length)], z0 + lz] : null;
    };
    const pickCeil = () => { const lx = rng.nextInt(16), lz = rng.nextInt(16), c = ceilings(lx, lz); return c.length ? [x0 + lx, c[rng.nextInt(c.length)], z0 + lz] : null; };

    // lightstone clusters hanging from the roof (the classic rules: grow where exactly one neighbour is lightstone)
    const GLOW = S(B.lightstone);
    for (let k = 0; k < 7; k++) {
      if (!rng.chance(0.55)) continue;
      const p = pickCeil(); if (!p || blocked(p[0], p[2])) continue;
      const [x, y, z] = p;
      if (!rackLike(id(A.get(x, y + 1, z)))) continue;
      A.set(x, y, z, GLOW);
      for (let i = 0; i < 260; i++) {
        const px = x + rng.nextInt(7) - rng.nextInt(7), py = y - rng.nextInt(10), pz = z + rng.nextInt(7) - rng.nextInt(7);
        if (A.get(px, py, pz) !== 0) continue;
        let n = 0; for (const [dx, dy, dz] of N6) if (id(A.get(px + dx, py + dy, pz + dz)) === B.lightstone && ++n > 1) break;
        if (n === 1) A.set(px, py, pz, GLOW);
      }
    }
    // fire patches on cinderstone (wraith fire on wraith sand / wraith soil)
    const fires = name === 'wraith_sand_valley' ? 3 : name === 'cinder_wastes' || name === 'basalt_deltas' ? rng.range(0, 2) : 0;
    for (let k = 0; k < fires; k++) {
      const p = pickFloor(); if (!p) continue;
      for (let i = 0; i < 10; i++) {
        const x = p[0] + rng.range(-3, 3), y = p[1], z = p[2] + rng.range(-3, 3), below = id(A.get(x, y - 1, z));
        if (A.get(x, y, z) !== 0 || blocked(x, z)) continue;
        if (below === RACK) A.set(x, y, z, S(B.fire, 15));
        else if (below === B.wraith_sand || below === B.wraith_soil) A.set(x, y, z, S(B.wraith_fire));
      }
    }
    // mushrooms
    if (name !== 'basalt_deltas' && rng.chance(0.4)) {
      const p = pickFloor(), m = S(rng.chance(0.5) ? B.red_mushroom : B.brown_mushroom);
      if (p) for (let i = 0; i < 6; i++) {
        const x = p[0] + rng.range(-2, 2), y = p[1], z = p[2] + rng.range(-2, 2);
        if (A.get(x, y, z) === 0 && VF.OPAQUE[id(A.get(x, y - 1, z))] && !blocked(x, z)) A.set(x, y, z, m);
      }
    }
    const forest = name === 'scarlet_forest' ? 'scarlet' : name === 'gloam_forest' ? 'gloam' : null;
    if (forest) {
      const NYL = B[forest + '_sporeturf'];
      for (let k = 0; k < 8; k++) {
        const p = pickFloor(); if (!p || blocked(p[0], p[2])) continue;
        if (id(A.get(p[0], p[1] - 1, p[2])) === NYL) CinderGen.hugeFungus(A, rng, p[0], p[1], p[2], forest, false);
      }
      for (let k = 0; k < 48; k++) {
        const p = pickFloor(); if (!p || blocked(p[0], p[2])) continue;
        if (id(A.get(p[0], p[1] - 1, p[2])) !== NYL || A.get(p[0], p[1], p[2]) !== 0) continue;
        const r = rng.next(), other = forest === 'scarlet' ? 'gloam' : 'scarlet';
        A.set(p[0], p[1], p[2], S(B[r < 0.82 ? forest + '_roots' : r < 0.96 ? forest + '_fungus' : other + '_fungus']));
      }
      // bleeding vines hang from the roof (scarlet); spiral vines grow up from the floor (gloam)
      for (let k = 0; k < 10; k++) {
        const up = forest === 'gloam', p = up ? pickFloor() : pickCeil(); if (!p || blocked(p[0], p[2])) continue;
        const st = S(B[up ? 'spiral_vines' : 'bleeding_vines']), len = 1 + rng.nextInt(rng.chance(0.2) ? 14 : 6);
        for (let i = 0, y = p[1]; i < len && A.get(p[0], y, p[2]) === 0; i++, y += up ? 1 : -1) A.set(p[0], y, p[2], st);
      }
    }
    if (name === 'wraith_sand_valley') {
      if (rng.chance(0.35)) { // basalt pillar from floor to roof
        const p = pickFloor();
        if (p && !blocked(p[0], p[2])) for (let y = p[1]; y < TOP && A.get(p[0], y, p[2]) === 0; y++) {
          A.set(p[0], y, p[2], S(B.basalt));
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (rng.chance(0.3) && A.get(p[0] + dx, y, p[2] + dz) === 0) A.set(p[0] + dx, y, p[2] + dz, S(B.basalt));
        }
      }
      if (rng.chance(0.12)) this.fossil(A, rng, pickFloor(), blocked);
    }
    if (name === 'basalt_deltas') {
      for (let k = 0; k < 5; k++) this.deltaPool(A, rng, pickFloor(), blocked);
      for (let k = 0; k < 7; k++) { // basalt columns: short stumps, now and then one up to the roof
        const p = pickFloor(); if (!p || blocked(p[0], p[2])) continue;
        const h = rng.chance(0.15) ? 64 : 1 + rng.nextInt(4), r = rng.chance(0.3) ? 1 : 0;
        for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++)
          for (let i = 0, y = p[1]; i < h - (dx || dz ? rng.nextInt(3) : 0) && A.get(p[0] + dx, y, p[2] + dz) === 0; i++, y++) A.set(p[0] + dx, y, p[2] + dz, S(B.basalt));
      }
    }
  }
  // lava pool sunk into a flat floor, rimmed with magma blocks
  deltaPool(A, rng, p, blocked) {
    if (!p || blocked(p[0], p[2])) return;
    const [x, y, z] = p, r = 2 + rng.nextInt(3), fy = y - 1;
    const ok = (px, pz) => A.get(px, y, pz) === 0 && VF.SOLID[id(A.get(px, fy, pz))] && VF.SOLID[id(A.get(px, fy - 1, pz))];
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const d = Math.hypot(dx, dz); if (d > r + 0.5) continue;
      const px = x + dx, pz = z + dz; if (!ok(px, pz)) continue;
      let edge = false; for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.hypot(dx + ex, dz + ez) > r + 0.5 || !ok(px + ex, pz + ez)) edge = true;
      A.set(px, fy, pz, edge ? S(B.magma_block) : S(B.lava));
    }
  }
  // bone-block skeleton: ribs arching over a spine
  fossil(A, rng, p, blocked) {
    if (!p || blocked(p[0], p[2])) return;
    const [x, y, z] = p, ax = rng.nextInt(2), n = 3 + rng.nextInt(3), r = 3 + rng.nextInt(2), BONE = S(B.bone_block, ax ? 2 : 1);
    const put = (a, yy, b) => { const px = ax ? x + b : x + a, pz = ax ? z + a : z + b; const c = id(A.get(px, yy, pz)); if (c === 0 || c === B.wraith_sand || c === B.wraith_soil) A.set(px, yy, pz, BONE); };
    for (let i = 0; i < n * 2; i++) put(i, y + r - 1, 0);
    for (let k = 0; k < n; k++) for (let s = 0; s <= 12; s++) {
      const a = Math.PI * s / 12, b = Math.round(Math.cos(a) * r), yy = y - 1 + Math.round(Math.sin(a) * r);
      put(k * 2, yy, b);
    }
  }
  finalize() { /* no snow or ice in the Cinderdeep */ }
  findSpawn() { // gen-only search (chunks may not exist yet): a floor near the origin
    for (let r = 0; r < 64; r += 4) for (let a = 0; a < 8; a++) {
      const x = Math.round(Math.cos(a * TAU / 8) * r), z = Math.round(Math.sin(a * TAU / 8) * r);
      for (let y = 100; y > LAVA_Y + 1; y--) if (this.density(x, y - 1, z) > 0 && this.density(x, y, z) <= 0 && this.density(x, y + 1, z) <= 0) return [x + 0.5, y, z + 0.5];
    }
    return [0.5, 70, 0.5];
  }

  // huge scarlet / gloam fungus (the classic rules, simplified). planted: grown from a fungus, needs free space
  static hugeFungus(A, r, x, y, z, type, planted) {
    const scarlet = type === 'scarlet', STEM = S(B[type + '_stem']), HAT = S(B[scarlet ? 'cinder_wart_block' : 'gloam_wart_block']), LIGHT = S(B.glowcap), VINE = S(B.bleeding_vines);
    const free = s => { const b = id(s); return b === 0 || (VF.REPLACEABLE[b] && !VF.FLUID[b]) || !!BL[b].fungus; };
    let h = r.range(4, 13); if (r.nextInt(12) === 0) h *= 2;
    h = Math.min(h, TOP - 3 - y);
    if (h < 4) return false;
    if (planted) for (let i = 1; i <= h + 1; i++) if (!free(A.get(x, y + i, z))) return false;
    for (let i = 0; i < h; i++) if (free(A.get(x, y + i, z))) A.set(x, y + i, z, STEM);
    const top = y + h, hatH = Math.min(r.nextInt(1 + Math.floor(h / 3)) + 3, h - 1);
    for (let yy = top - hatH; yy <= top; yy++) {
      const isTop = yy === top, full = yy >= top - 1, rad = isTop ? 2 : 3;
      for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
        const edge = Math.abs(dx) === rad || Math.abs(dz) === rad, corner = Math.abs(dx) === rad && Math.abs(dz) === rad;
        if (!dx && !dz && !isTop) continue; // the stem
        const px = x + dx, pz = z + dz;
        if (!free(A.get(px, yy, pz))) continue;
        if (corner && (isTop || r.chance(0.7))) continue;
        if (full || edge) {
          if (!full && yy < top - hatH + 2 && r.chance(0.3)) continue; // ragged lower rim
          A.set(px, yy, pz, r.chance(0.05) ? LIGHT : HAT);
          if (scarlet && edge && yy === top - hatH && r.chance(0.3)) for (let i = 1, n = 1 + r.nextInt(3); i <= n && free(A.get(px, yy - i, pz)); i++) A.set(px, yy - i, pz, VINE);
        } else if (r.chance(0.1)) A.set(px, yy, pz, r.chance(0.35) ? LIGHT : HAT);
      }
    }
    return true;
  }
}
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// ================================================================== structures: Cinder fortress and bastion remnant
// Both share one random-spread grid (the classic rules: spacing 27, separation 4); each region holds a fortress (2 in 5) or a bastion.
const st = (n, m) => VF.StructKit.st(n, m);
const complexRoll = (seed, rx, rz) => (VF.hash3(seed ^ 0x5e1ec7, rx, 0, rz) >>> 0) % 5;
const FDX = [0, 1, 0, -1], FDZ = [-1, 0, 1, 0];

// ---------------------------------------------------------------- Cinder fortress
// Grown piece by piece like the classic: open bridges (on pillars down to the ground) with crossings,
// small rooms, stair rooms and flamewisp thrones; a castle entrance leads into enclosed corridors, turns, stairs,
// balconies and cinder wart rooms. Pieces never overlap and stay within 112 blocks of the start.
// Each piece uses a local frame: u = right, v = forward (away from its entrance), y = up, with the floor's top block at y 0.
const FORT_BRIDGE = [['bridge', 30, 0], ['bridge_cross', 10, 4], ['room_cross', 10, 4], ['stairs_room', 10, 3], ['throne', 5, 2], ['castle_entrance', 5, 1]];
const FORT_CASTLE = [['corridor', 25, 0], ['corridor_cross', 15, 5], ['turn_right', 5, 10], ['turn_left', 5, 10], ['corridor_stairs', 10, 3], ['t_balcony', 7, 2], ['stalk_room', 5, 2]];
// u range, length (v 0..len-1), y range, exits [u, y, v, local dir (0 ahead, 1 right, 3 left), castle]: where the next piece's entrance goes
const FORT_PIECES = {
  bridge:          { u: [-2, 2], len: 19, y: [-3, 4], exits: [[0, 0, 19, 0]] },
  bridge_cross:    { u: [-9, 9], len: 19, y: [-3, 4], exits: [[0, 0, 19, 0], [-10, 0, 9, 3], [10, 0, 9, 1]] },
  room_cross:      { u: [-3, 3], len: 7, y: [-2, 5], exits: [[0, 0, 7, 0], [-4, 0, 3, 3], [4, 0, 3, 1]] },
  stairs_room:     { u: [-3, 3], len: 9, y: [-2, 11], exits: [[0, 5, 9, 0]] },
  throne:          { u: [-3, 3], len: 9, y: [-2, 6], exits: [] },
  castle_entrance: { u: [-6, 6], len: 13, y: [-2, 10], exits: [[0, 0, 13, 0, 1], [-7, 0, 6, 3, 1], [7, 0, 6, 1, 1]] },
  corridor:        { u: [-2, 2], len: 5, y: [-1, 5], exits: [[0, 0, 5, 0, 1]] },
  corridor_cross:  { u: [-2, 2], len: 5, y: [-1, 5], exits: [[0, 0, 5, 0, 1], [-3, 0, 2, 3, 1], [3, 0, 2, 1, 1]] },
  turn_right:      { u: [-2, 2], len: 5, y: [-1, 5], exits: [[3, 0, 2, 1, 1]] },
  turn_left:       { u: [-2, 2], len: 5, y: [-1, 5], exits: [[-3, 0, 2, 3, 1]] },
  corridor_stairs: { u: [-2, 2], len: 10, y: [-1, 12], exits: [[0, 7, 10, 0, 1]] },
  t_balcony:       { u: [-4, 4], len: 9, y: [-1, 5], exits: [[-5, 0, 4, 3, 1], [5, 0, 4, 1, 1]] },
  stalk_room:      { u: [-6, 6], len: 13, y: [-2, 9], exits: [[0, 0, 13, 0, 1]] },
};
const FORT_REACH = 112, FORT_MAX_PIECES = 150, FORT_MAX_DEPTH = 30;

function buildFortress(gen, b, s, rng) {
  const y0 = 48 + rng.nextInt(23);
  const NB = st('cinder_bricks'), FENCE = st('cinder_brick_fence'), AIR = 0, LAVA = st('lava');
  const boxes = [], counts = {}, queue = [];
  // local -> world frame for a piece whose entrance centre is (ox, oy, oz), facing dir
  const frame = (ox, oy, oz, dir) => {
    const fx = FDX[dir], fz = FDZ[dir], rx = FDX[(dir + 1) & 3], rz = FDZ[(dir + 1) & 3];
    const X = (u, v) => ox + fx * v + rx * u, Z = (u, v) => oz + fz * v + rz * u;
    const P = {
      X, Z, oy, dir,
      set: (u, y, v, s) => b.set(X(u, v), oy + y, Z(u, v), s),
      box(u0, ya, v0, u1, yb, v1, s) {
        for (let u = Math.min(u0, u1); u <= Math.max(u0, u1); u++) for (let v = Math.min(v0, v1); v <= Math.max(v0, v1); v++)
          for (let y = Math.min(ya, yb); y <= Math.max(ya, yb); y++) P.set(u, y, v, typeof s === 'function' ? s(u, y, v) : s);
      },
      down: (u, y, v) => b.fillDown(X(u, v), oy + y, Z(u, v), NB),
      downBox(u0, y, v0, u1, v1) { for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) P.down(u, y, v); },
      stair: (u, y, v, ld, top) => P.set(u, y, v, st('cinder_brick_stairs', ((ld + dir) & 3) | (top ? 4 : 0))),
      chest: (u, y, v, ld) => b.chest(X(u, v), oy + y, Z(u, v), (ld + dir) & 3, 'cinder_bridge'),
    };
    return P;
  };
  const worldBox = (P, d, u0 = d.u[0], u1 = d.u[1], len = d.len, ylo = d.y[0], yhi = d.y[1]) => {
    const xa = P.X(u0, 0), xb = P.X(u1, len - 1), za = P.Z(u0, 0), zb = P.Z(u1, len - 1);
    return [Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb), P.oy + ylo, P.oy + yhi];
  };
  const fits = bx => {
    if (bx[0] < s.x - FORT_REACH || bx[2] > s.x + FORT_REACH || bx[1] < s.z - FORT_REACH || bx[3] > s.z + FORT_REACH) return false;
    if (bx[4] < LAVA_Y - 6 || bx[5] > TOP - 8) return false;
    for (const o of boxes) if (bx[0] <= o[2] && bx[2] >= o[0] && bx[1] <= o[3] && bx[3] >= o[1] && bx[4] <= o[5] && bx[5] >= o[4]) return false;
    return true;
  };
  // walls of a castle piece: brick with fence windows every other block at y 2..3
  const castleWall = (P, u, v, ylo, yhi, win) => {
    for (let y = ylo; y <= yhi; y++) P.set(u, y, v, win && (y === ylo + 1 || y === ylo + 2) ? FENCE : NB);
  };
  const DRAW = {
    bridge(P) {
      const L = 19;
      P.box(-2, -1, 0, 2, 0, L - 1, NB);
      P.box(-1, 1, 0, 1, 4, L - 1, AIR);
      for (const u of [-2, 2]) { P.box(u, 1, 0, u, 1, L - 1, NB); P.box(u, 2, 0, u, 2, L - 1, FENCE); P.box(u, 3, 0, u, 4, L - 1, AIR); }
      P.box(-2, -2, 0, 2, -2, 4, NB); P.box(-2, -2, L - 5, 2, -2, L - 1, NB);   // thicker deck near the pillars
      P.box(-2, -3, 0, 2, -3, 2, NB); P.box(-2, -3, L - 3, 2, -3, L - 1, NB);   // arch springers
      P.box(-2, -2, 8, 2, -2, 10, NB);                                          // keystone under the middle
      P.downBox(-2, -4, 0, 2, 2); P.downBox(-2, -4, L - 3, 2, L - 1);           // 5x3 pillars to the ground
    },
    bridge_cross(P) {
      P.box(-2, -1, 0, 2, 0, 18, NB); P.box(-9, -1, 7, 9, 0, 11, NB);
      P.box(-1, 1, 0, 1, 4, 18, AIR); P.box(-9, 1, 8, 9, 4, 10, AIR); P.box(-2, 1, 7, 2, 4, 11, AIR);
      const rail = (u, v) => { P.set(u, 1, v, NB); P.set(u, 2, v, FENCE); P.set(u, 3, v, AIR); P.set(u, 4, v, AIR); };
      for (let v = 0; v <= 18; v++) if (v < 7 || v > 11) { rail(-2, v); rail(2, v); }
      for (let u = -9; u <= 9; u++) if (u < -2 || u > 2) { rail(u, 7); rail(u, 11); }
      for (const [u, v] of [[-2, 7], [2, 7], [-2, 11], [2, 11]]) { P.set(u, 1, v, NB); P.set(u, 2, v, NB); P.set(u, 3, v, FENCE); } // corner posts
      P.box(-2, -2, 0, 2, -2, 3, NB); P.box(-2, -2, 15, 2, -2, 18, NB); P.box(-9, -2, 7, -6, -2, 11, NB); P.box(6, -2, 7, 9, -2, 11, NB);
      P.box(-2, -2, 6, 2, -2, 12, NB); P.box(-3, -2, 7, 3, -2, 11, NB); P.box(-2, -3, 7, 2, -3, 11, NB);
      P.downBox(-2, -4, 7, 2, 11); P.downBox(-2, -3, 0, 2, 1); P.downBox(-2, -3, 17, 2, 18); P.downBox(-9, -3, 7, -8, 11); P.downBox(8, -3, 7, 9, 11);
    },
    room_cross(P) {
      P.box(-3, -1, 0, 3, 0, 6, NB); P.box(-3, 1, 0, 3, 4, 6, AIR); P.box(-3, 5, 0, 3, 5, 6, NB);
      for (let u = -3; u <= 3; u++) for (let v = 0; v <= 6; v++) {
        const eu = Math.abs(u) === 3, ev = v === 0 || v === 6;
        if (!eu && !ev) continue;
        const door = (ev && Math.abs(u) <= 1) || (eu && v >= 2 && v <= 4);
        if (door) { P.set(u, 4, v, NB); continue; }
        castleWall(P, u, v, 1, 4, (eu && ev) ? false : true);
      }
      for (const [u, v] of [[-3, 0], [3, 0], [-3, 6], [3, 6], [0, 3]]) P.down(u, -2, v);
      P.box(-3, -2, 0, 3, -2, 6, NB);
    },
    stairs_room(P) {
      P.box(-3, -1, 0, 3, 0, 8, NB); P.box(-3, 1, 0, 3, 10, 8, NB); P.box(-2, 1, 1, 2, 10, 7, AIR);
      P.box(-3, 11, 0, 3, 11, 8, NB);
      for (const u of [-3, 3]) for (const v of [3, 5]) { P.set(u, 2, v, FENCE); P.set(u, 3, v, FENCE); P.set(u, 7, v, FENCE); P.set(u, 8, v, FENCE); }
      P.box(-1, 1, 0, 1, 3, 0, AIR);                       // entrance
      for (let k = 1; k <= 5; k++) { const v = k + 1; if (k > 1) P.box(-2, 1, v, 2, k - 1, v, NB); for (let u = -2; u <= 2; u++) P.stair(u, k, v, 0); }
      P.box(-2, 1, 7, 2, 5, 7, NB);                         // landing, top at y 5
      P.box(-1, 6, 8, 1, 8, 8, AIR);                        // exit, one floor up
      P.box(-3, -2, 0, 3, -2, 8, NB);
      for (const [u, v] of [[-3, 0], [3, 0], [-3, 8], [3, 8], [0, 4]]) P.down(u, -3, v);
    },
    throne(P) {
      P.box(-3, -1, 0, 3, 0, 8, NB); P.box(-3, 1, 0, 3, 6, 8, AIR);
      for (let u = -3; u <= 3; u++) for (let v = 0; v <= 8; v++) {
        if (Math.abs(u) !== 3 && v !== 8 && v !== 0) continue;
        if (v === 0 && Math.abs(u) <= 1) continue;          // way in
        P.set(u, 1, v, NB); P.set(u, 2, v, FENCE);
      }
      P.box(-2, 1, 5, 2, 1, 7, NB);                         // raised dais
      for (let u = -1; u <= 1; u++) P.stair(u, 1, 4, 0);
      P.set(0, 2, 6, st('spawner', 6));                    // flamewisp spawner
      for (const [u, v] of [[-2, 5], [2, 5], [-2, 7], [2, 7]]) { P.set(u, 2, v, FENCE); P.set(u, 3, v, FENCE); }
      for (const [u, v] of [[-3, 8], [3, 8]]) { P.set(u, 3, v, FENCE); P.set(u, 4, v, FENCE); }
      P.box(-3, -2, 0, 3, -2, 8, NB);
      for (const [u, v] of [[-3, 0], [3, 0], [-3, 8], [3, 8], [0, 4]]) P.down(u, -3, v);
    },
    castle_entrance(P) {
      P.box(-6, -1, 0, 6, 0, 12, NB); P.box(-6, 1, 0, 6, 9, 12, NB); P.box(-5, 1, 1, 5, 9, 11, AIR); P.box(-6, 10, 0, 6, 10, 12, NB);
      for (let a = -5; a <= 5; a++) if (a % 2 === 0 && Math.abs(a) >= 2) for (const y of [2, 3, 6, 7]) {
        P.set(a, y, 0, FENCE); P.set(a, y, 12, FENCE);
      }
      for (let v = 1; v <= 11; v++) if (v % 2 === 0 && Math.abs(v - 6) >= 2) for (const y of [2, 3, 6, 7]) { P.set(-6, y, v, FENCE); P.set(6, y, v, FENCE); }
      P.box(-1, 1, 0, 1, 3, 0, AIR); P.box(-1, 1, 12, 1, 3, 12, AIR); P.box(-6, 1, 5, -6, 3, 7, AIR); P.box(6, 1, 5, 6, 3, 7, AIR);
      for (const [u, v] of [[-3, 3], [3, 3], [-3, 9], [3, 9]]) P.box(u, 1, v, u, 9, v, NB);   // inner columns
      // lava well in the middle: a brick rim, fence posts on its corners
      for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) P.set(du, 1, 6 + dv, du || dv ? NB : LAVA);
      P.set(0, 0, 6, NB);
      for (const [du, dv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { P.set(du, 2, 6 + dv, FENCE); P.set(du, 3, 6 + dv, FENCE); }
      P.downBox(-6, -2, 0, 6, 12);
    },
    corridor(P) {
      P.box(-2, -1, 0, 2, 0, 4, NB); P.box(-1, 1, 0, 1, 4, 4, AIR); P.box(-2, 5, 0, 2, 5, 4, NB);
      for (const u of [-2, 2]) for (let v = 0; v <= 4; v++) castleWall(P, u, v, 1, 4, v % 2 === 1);
      P.downBox(-2, -2, 0, 2, 4);
    },
    corridor_cross(P) {
      DRAW.corridor(P);
      for (const u of [-2, 2]) P.box(u, 1, 1, u, 3, 3, AIR);
    },
    turn_right(P) { turn(P, 1); },
    turn_left(P) { turn(P, -1); },
    corridor_stairs(P) {
      for (let v = 0; v <= 9; v++) {
        const h = v <= 1 ? 0 : v >= 9 ? 7 : v - 1;
        P.box(-2, -1, v, 2, h, v, NB);
        if (v >= 2 && v <= 8) for (let u = -1; u <= 1; u++) P.stair(u, h, v, 0);
        P.box(-1, h + 1, v, 1, h + 4, v, AIR);
        for (const u of [-2, 2]) castleWall(P, u, v, h + 1, h + 4, v % 3 === 1);
        P.box(-2, h + 5, v, 2, h + 5, v, NB);
      }
      P.downBox(-2, -2, 0, 2, 9);
    },
    t_balcony(P) {
      P.box(-4, -1, 0, 4, 0, 8, NB); P.box(-4, 1, 0, 4, 5, 8, NB);
      P.box(-1, 1, 0, 1, 4, 2, AIR);                        // stub from the entrance
      P.box(-4, 1, 3, 4, 4, 5, AIR);                        // cross corridor, open at both ends
      P.box(-1, 1, 6, 1, 4, 7, AIR);                        // balcony room
      P.box(-1, 1, 8, 1, 1, 8, NB); P.box(-1, 2, 8, 1, 2, 8, FENCE); P.box(-1, 3, 8, 1, 4, 8, AIR); // looking out
      for (const u of [-3, 3]) { P.set(u, 2, 2, FENCE); P.set(u, 3, 2, FENCE); P.set(u, 2, 6, FENCE); P.set(u, 3, 6, FENCE); }
      for (const u of [-2, 2]) { P.set(u, 2, 0, FENCE); P.set(u, 3, 0, FENCE); }
      P.downBox(-4, -2, 0, 4, 8);
    },
    stalk_room(P) {
      P.box(-6, -1, 0, 6, 0, 12, NB); P.box(-6, 1, 0, 6, 8, 12, NB); P.box(-5, 1, 1, 5, 8, 11, AIR); P.box(-6, 9, 0, 6, 9, 12, NB);
      for (const v of [3, 5, 7, 9]) for (let y = 3; y <= 5; y++) { P.set(-6, y, v, FENCE); P.set(6, y, v, FENCE); }
      for (const u of [-4, -3, 3, 4]) for (let y = 3; y <= 5; y++) P.set(u, y, 12, FENCE);
      P.box(-1, 1, 0, 1, 3, 0, AIR); P.box(-1, 1, 12, 1, 3, 12, AIR);
      // two raised beds of cinder wart in wraith sand, edged with stairs
      for (const side of [-1, 1]) {
        for (let v = 2; v <= 10; v++) {
          P.stair(side * 3, 1, v, side > 0 ? 3 : 1, false);
          for (const a of [4, 5]) { P.set(side * a, 1, v, st('wraith_sand')); P.set(side * a, 2, v, st('cinder_wart', rng.nextInt(4))); }
        }
        for (const a of [3, 4, 5]) { P.set(side * a, 1, 1, NB); P.set(side * a, 1, 11, NB); }
      }
      // a brick walkway with a stair up to a fenced middle platform
      P.box(-1, 1, 5, 1, 1, 7, NB); for (let u = -1; u <= 1; u++) P.stair(u, 1, 4, 0);
      for (const [u, v] of [[-1, 7], [1, 7]]) { P.set(u, 2, v, FENCE); P.set(u, 3, v, FENCE); }
      P.downBox(-6, -2, 0, 6, 12);
    },
  };
  function turn(P, side) {
    DRAW.corridor(P);
    P.box(-1, 1, 4, 1, 4, 4, NB); P.box(-1, 2, 4, 1, 3, 4, FENCE); P.set(0, 2, 4, NB); // closed end with a window
    P.box(2 * side, 1, 1, 2 * side, 3, 3, AIR);
    if (rng.chance(1 / 3)) P.chest(-side, 1, 3, 2);
  }
  // dead ends: bridges end in broken stubs, castle openings are bricked up
  const endFiller = (x, y, z, dir, castle) => {
    const P = frame(x, y, z, dir);
    if (castle) {
      const bx = worldBox(P, FORT_PIECES.corridor, -2, 2, 1, -1, 5);
      if (!fits(bx)) return;
      boxes.push(bx); P.box(-2, -1, 0, 2, 5, 0, NB);
      return;
    }
    const len = 2 + rng.nextInt(4), bx = worldBox(P, FORT_PIECES.bridge, -2, 2, len, -3, 2);
    if (!fits(bx)) return;
    boxes.push(bx);
    for (let v = 0; v < len; v++) for (let u = -2; u <= 2; u++) {
      if (!rng.chance(0.95 - v * 0.2)) continue;
      P.set(u, 0, v, NB); if (rng.chance(0.8)) P.set(u, -1, v, NB);
      if (Math.abs(u) === 2 && rng.chance(0.6)) { P.set(u, 1, v, NB); if (rng.chance(0.5)) P.set(u, 2, v, FENCE); }
    }
  };
  const place = (kind, x, y, z, dir, depth) => {
    const d = FORT_PIECES[kind], P = frame(x, y, z, dir), bx = worldBox(P, d);
    if (!fits(bx)) return false;
    boxes.push(bx); b.pieces.push(bx);
    counts[kind] = (counts[kind] || 0) + 1;
    DRAW[kind](P);
    for (const [eu, ey, ev, ld, castle] of d.exits)
      queue.push({ x: P.X(eu, ev), y: y + ey, z: P.Z(eu, ev), dir: (dir + ld) & 3, castle: !!castle, depth: depth + 1 });
    return true;
  };
  // start: a bridge crossing centred on the start position, with a fourth arm going back the other way
  place('bridge_cross', s.x, y0, s.z - 9, 2, 0);
  queue.push({ x: s.x, y: y0, z: s.z - 10, dir: 0, castle: false, depth: 1 });
  b.tp = [s.x + 0.5, y0 + 1, s.z + 0.5];
  while (queue.length) {
    const q = queue.splice(rng.nextInt(queue.length), 1)[0];
    let done = false;
    if (q.depth <= FORT_MAX_DEPTH && boxes.length < FORT_MAX_PIECES) {
      const list = (q.castle ? FORT_CASTLE : FORT_BRIDGE).filter(([k, , max]) => (!max || (counts[k] || 0) < max) &&
        (k !== 'stairs_room' && k !== 'corridor_stairs' || q.y < 92));
      for (let tries = 0; tries < 5 && !done && list.length; tries++) {
        let tot = 0;
        const wt = e => e[0] === 'castle_entrance' && !counts.castle_entrance && q.depth >= 3 ? 25 : e[0] === 'throne' && !counts.throne && q.depth >= 2 ? 15 : e[1];
        for (const e of list) tot += wt(e);
        let r = rng.next() * tot, pick = list[0];
        for (const e of list) if ((r -= wt(e)) < 0) { pick = e; break; }
        done = place(pick[0], q.x, q.y, q.z, q.dir, q.depth);
      }
    }
    if (!done && !q.castle && (counts.throne || 0) < 2) done = place('throne', q.x, q.y, q.z, q.dir, q.depth);
    if (!done) endFiller(q.x, q.y, q.z, q.dir, q.castle);
  }
  return true;
}

// ---------------------------------------------------------------- bastion remnant
// Four layouts, as in the classic rules: treasure room, bridge, tuskbeast stables and housing units. Charstone and polished charstone
// bricks (cracked, gilded), basalt pillars, ramparts with walkways, hanging chains with wraith lanterns, gold, magma and lava.
function buildBastion(gen, b, s, rng) {
  const y0 = 33 + rng.nextInt(4), cx = s.x, cz = s.z, rot = rng.nextInt(4);
  const PBB = st('polished_charstone_bricks'), CRACK = st('cracked_polished_charstone_bricks'), BLACK = st('charstone'), GILD = st('gilded_charstone'),
    BAS = st('basalt'), PBAS = st('polished_basalt'), CHIS = st('chiseled_polished_charstone'), GOLD = st('gold_block'), SLAB = st('polished_charstone_brick_slab'),
    MAGMA = st('magma_block'), LAVA = st('lava'), CHAIN = st('chain'), LANTERN = st('wraith_lantern', 1), AIR = 0;
  const brick = () => { const r = rng.next(); return r < 0.16 ? CRACK : r < 0.3 ? BLACK : r < 0.32 ? GILD : PBB; };
  const R = (x, z) => { for (let k = 0; k < rot; k++) [x, z] = [-z, x]; return [x, z]; };
  const set = (x, y, z, v) => { const [rx, rz] = R(x, z); b.set(cx + rx, y0 + y, cz + rz, typeof v === 'function' ? v(x, y, z) : v); };
  const fill = (xa, ya, za, xb, yb, zb, v) => {
    for (let x = Math.min(xa, xb); x <= Math.max(xa, xb); x++) for (let z = Math.min(za, zb); z <= Math.max(za, zb); z++)
      for (let y = Math.min(ya, yb); y <= Math.max(ya, yb); y++) set(x, y, z, v);
  };
  const found = (x, z, y = -1) => { const [rx, rz] = R(x, z); b.fillDown(cx + rx, y0 + y, cz + rz, rng.chance(0.75) ? BLACK : BAS); };
  const stair = (x, y, z, f, top) => set(x, y, z, st('polished_charstone_brick_stairs', ((f + rot) & 3) | (top ? 4 : 0)));
  const chest = (x, y, z, f, table) => { const [rx, rz] = R(x, z); b.chest(cx + rx, y0 + y, cz + rz, (f + rot) & 3, table); };
  const world = (x, y, z) => { const [rx, rz] = R(x, z); return [cx + rx, y0 + y, cz + rz]; };
  const piece = (xa, za, xb, zb, ya, yb) => { const [ax, az] = R(xa, za), [bx, bz] = R(xb, zb); b.pieces.push([cx + Math.min(ax, bx), cz + Math.min(az, bz), cx + Math.max(ax, bx), cz + Math.max(az, bz), y0 + ya, y0 + yb]); };
  const mobs = b.mobs = [];
  const mob = (type, x, y, z) => { const [wx, wy, wz] = world(x, y, z); mobs.push([type, wx, wy, wz]); };
  const ring = (x, z) => Math.max(Math.abs(x), Math.abs(z));
  // ragged top: how many blocks a wall column loses
  const worn = (x, z) => { const h = (VF.hash3(s.cx * 31 + s.cz, x, 3, z) >>> 0) % 16; return h < 9 ? 0 : h < 13 ? 1 : h < 15 ? 2 : 3; };
  const hang = (x, ytop, z, len) => { for (let k = 1; k <= len; k++) set(x, ytop - k, z, CHAIN); set(x, ytop - len - 1, z, LANTERN); };
  const goldPile = (x, y, z) => { set(x, y, z, GOLD); if (rng.chance(0.5)) set(x + 1, y, z, rng.chance(0.5) ? GOLD : GILD); if (rng.chance(0.3)) set(x, y + 1, z, GOLD); };
  // square rampart: walls from half-size `h0` out to `h1` (thick), `top` high, with a walkway, crenellations and basalt bands
  const rampart = (h0, h1, top) => {
    for (let x = -h1; x <= h1; x++) for (let z = -h1; z <= h1; z++) {
      const r = ring(x, z); if (r < h0 || r > h1) continue;
      found(x, z);
      const cornerish = Math.abs(Math.abs(x) - Math.abs(z)) <= h1 - h0;
      const t = top - (cornerish ? 0 : worn(x, z) > 2 ? 1 : 0);
      for (let y = 0; y <= t; y++) set(x, y, z, cornerish && r === h1 ? PBAS : (x + z) % 9 === 0 && r === h1 && y % 4 === 2 ? CHIS : brick());
      if (r === h1 && (x + z) % 2 === 0 && worn(x, z) < 2) set(x, t + 1, z, brick());   // crenellations
      for (let y = t + (r === h1 ? 2 : 1); y <= top + 4; y++) set(x, y, z, AIR);
    }
  };
  const gate = (side, y, h, t0, t1) => { // opening (3 wide) on side 0 (north, -z) .. 3 (west), from t0 to t1 blocks out
    const half = 1;
    for (let t = t0; t <= t1; t++) for (let a = -half; a <= half; a++) {
      const x = side === 1 ? t : side === 3 ? -t : a, z = side === 0 ? -t : side === 2 ? t : a;
      for (let yy = y; yy < y + h; yy++) set(x, yy, z, AIR);
    }
  };
  // a run of stairs climbing n blocks from (x, y, z) in direction f, solid underneath down to `base`
  const stairRun = (x, y, z, f, n, width, base) => {
    const dx = FDX[f], dz = FDZ[f], rx = FDX[(f + 1) & 3], rz = FDZ[(f + 1) & 3];
    for (let k = 0; k < n; k++) for (let w = 0; w < width; w++) {
      const px = x + dx * k + rx * w, pz = z + dz * k + rz * w;
      for (let yy = base; yy < y + k; yy++) set(px, yy, pz, brick());
      stair(px, y + k, pz, f);
      for (let yy = y + k + 1; yy <= y + k + 4; yy++) set(px, yy, pz, AIR);
    }
  };
  const types = ['treasure', 'bridge', 'stables', 'housing'], kind = types[rng.nextInt(4)];
  b.variant = kind;

  if (kind === 'treasure') {
    // a tall square keep around a lava-and-magma pit; four bridges lead to a gold-capped core holding the treasure chest
    const H = 30, MID = 14, IN = 16;            // walls from 17 to 19 thick, inner space up to 16
    fill(-IN, 1, -IN, IN, H + 4, IN, AIR);
    for (let x = -IN; x <= IN; x++) for (let z = -IN; z <= IN; z++) {
      found(x, z);
      const r = ring(x, z);
      set(x, 0, z, r <= 5 ? PBB : rng.chance(0.3) ? LAVA : rng.chance(0.7) ? MAGMA : BLACK);
      if (r > 5) set(x, -1, z, BLACK);
    }
    rampart(17, 19, H);
    for (const [x, z] of [[-19, -19], [19, -19], [-19, 19], [19, 19]]) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) fill(x + dx, 0, z + dz, x + dx, H + 2, z + dz, PBAS);
    // core
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
      const corner = Math.abs(x) === 4 && Math.abs(z) === 4;
      for (let y = 1; y < MID; y++) set(x, y, z, corner ? PBAS : ring(x, z) === 4 ? brick() : BLACK);
      set(x, MID, z, ring(x, z) <= 1 ? PBB : rng.chance(0.45) ? GOLD : rng.chance(0.5) ? GILD : PBB);
    }
    for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) set(x, MID + 1, z, SLAB);
    chest(0, MID + 1, 0, rng.nextInt(4), 'bastion_treasure');
    for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) set(x, MID + 1, z, GOLD);
    set(0, MID + 1, 2, MAGMA); set(0, MID + 1, -2, MAGMA);
    // walkway rings along the inner walls (mid level and high level) with low slab parapets
    for (const [lv, w] of [[MID, 4], [MID + 8, 3]]) for (let x = -IN; x <= IN; x++) for (let z = -IN; z <= IN; z++) {
      const r = ring(x, z); if (r <= IN - w) continue;
      set(x, lv, z, brick()); set(x, lv - 1, z, rng.chance(0.5) ? BLACK : PBB);
      if (r === IN - w + 1 && rng.chance(0.85)) set(x, lv + 1, z, SLAB);
    }
    // bridges from the mid ring to the core, held up by arches
    for (let f = 0; f < 4; f++) for (let t = 5; t <= IN - 4; t++) for (let a = -1; a <= 1; a++) {
      const x = FDX[f] * t + (FDX[f] ? 0 : a), z = FDZ[f] * t + (FDZ[f] ? 0 : a);
      set(x, MID, z, brick()); set(x, MID + 1, z, AIR);
      if (t === 8 || t === 9) { set(x, MID - 1, z, BLACK); if (t === 8) set(x, MID - 2, z, BLACK); }
    }
    // stair runs from the mid ring up to the high ring, two corners
    stairRun(-IN + 1, MID + 1, -6, 0, 7, 3, MID + 1);
    stairRun(IN - 1, MID + 1, 6, 2, 7, 3, MID + 1);
    // gate: a big outer staircase climbs the north wall to a doorway onto the mid ring
    for (let x = -16; x <= 3; x++) for (let z = -25; z <= -20; z++) found(x, z);
    stairRun(-16, 1, -25, 1, MID - 1, 6, 0);
    fill(-3, 0, -25, 3, MID, -20, () => brick()); fill(-3, MID + 1, -25, 3, MID + 4, -20, AIR);
    gate(0, MID + 1, 3, 14, 25);
    // hanging chains with wraith lanterns under the high ring
    for (const [x, z] of [[-12, -12], [12, -12], [-12, 12], [12, 12], [0, -14], [0, 14]]) hang(x, MID + 7, z, 2 + rng.nextInt(3));
    chest(-14, MID + 1, -14, 2, 'bastion_other'); chest(14, MID + 9, 14, 0, 'bastion_other');
    for (let k = 0; k < 5; k++) goldPile(rng.range(-14, 13), MID + 1, rng.nextInt(2) ? -15 + rng.nextInt(2) : 14 - rng.nextInt(2));
    piece(-19, -25, 19, 19, 0, H + 2);
    b.tp = world(0, MID + 1, -IN + 1).map((v, i) => i === 1 ? v : v + 0.5);
    for (const [x, z] of [[-12, -14], [12, -14], [-14, 0], [14, 0], [-12, 14], [12, 14], [2, 0], [-2, 0]]) mob('snoutkin', x, MID + 1, z);
  } else if (kind === 'bridge') {
    // a gate tower joined by a long arched bridge to a three-storey keep
    const KZ = -16, KH = 12, TZ = 28, TH = 5, DECK = 16;
    // keep: walls x -12..12, z -28..-4
    fill(-KH + 2, 1, KZ - KH + 2, KH - 2, 24, KZ + KH - 2, AIR);
    for (let x = -KH; x <= KH; x++) for (let z = KZ - KH; z <= KZ + KH; z++) {
      const r = ring(x, z - KZ); found(x, z);
      set(x, 0, z, brick());
      if (r >= KH - 1) { const top = 22 - worn(x, z); for (let y = 1; y <= top; y++) set(x, y, z, r === KH && Math.abs(x) === KH && Math.abs(z - KZ) === KH ? PBAS : brick()); if (r === KH && (x + z) % 2 === 0) set(x, top + 1, z, brick()); }
      else for (const fl of [8, DECK]) if (rng.chance(0.97)) set(x, fl, z, brick());
    }
    stairRun(-9, 1, KZ + 6, 0, 7, 3, 1);        // ground -> floor 8 (west side, climbing north)
    stairRun(9, 9, KZ - 6, 2, 7, 3, 9);         // floor 8 -> deck level (east side, climbing south)
    for (const [x, z] of [[-6, KZ - 6], [6, KZ + 6], [0, KZ]]) for (let y = 1; y < 8; y++) set(x, y, z, PBAS);
    fill(-1, 1, KZ - KH, 1, 3, KZ - KH + 1, AIR);  // ground doorway at the back
    fill(-1, DECK + 1, KZ + KH - 1, 1, DECK + 3, KZ + KH, AIR); // doorway onto the bridge
    chest(-6, 9, KZ - 9, 2, 'bastion_other'); chest(7, 1, KZ + 9, 0, 'bastion_other');
    goldPile(-9, 1, KZ - 9); goldPile(5, DECK + 1, KZ - 8);
    for (const [x, z] of [[-5, KZ - 3], [5, KZ + 3], [0, KZ + 8]]) hang(x, DECK, z, 3 + rng.nextInt(3));
    // gate tower
    fill(-TH + 2, 1, TZ - TH + 2, TH - 2, 26, TZ + TH - 2, AIR);
    for (let x = -TH; x <= TH; x++) for (let z = TZ - TH; z <= TZ + TH; z++) {
      const r = ring(x, z - TZ); found(x, z); set(x, 0, z, brick());
      if (r >= TH - 1) { const top = 24 - (r === TH ? worn(x, z) : 0); for (let y = 1; y <= top; y++) set(x, y, z, Math.abs(x) === TH && Math.abs(z - TZ) === TH ? PBAS : brick()); if (r === TH && (x + z) % 2 === 0) set(x, top + 1, z, brick()); }
      else if (rng.chance(0.98)) { set(x, 8, z, brick()); set(x, DECK, z, brick()); }
    }
    // tower stairs: two zig-zag runs (ground -> 8 -> deck), with holes above them
    stairRun(-3, 1, TZ + 3, 0, 7, 1, 1);
    stairRun(3, 9, TZ - 3, 2, 7, 1, 9);
    fill(-1, 1, TZ + TH - 1, 1, 3, TZ + TH, AIR);   // ground door
    fill(-1, DECK + 1, TZ - TH, 1, DECK + 3, TZ - TH + 1, AIR);
    chest(0, DECK + 1, TZ + 2, 2, 'bastion_other');
    // the bridge
    for (let z = KZ + KH + 1; z < TZ - TH; z++) {
      for (let x = -2; x <= 2; x++) { set(x, DECK, z, brick()); set(x, DECK - 1, z, BLACK); for (let y = DECK + 1; y <= DECK + 4; y++) set(x, y, z, AIR); }
      for (const x of [-2, 2]) if (rng.chance(0.85)) set(x, DECK + 1, z, (z & 1) ? SLAB : BLACK);
      const k = z - (KZ + KH + 1);
      if (k % 8 === 4) for (let x = -2; x <= 2; x++) { for (let y = DECK - 2; y >= DECK - 3; y--) set(x, y, z, BLACK); found(x, z, DECK - 4); }
      else if (k % 8 === 3 || k % 8 === 5) for (let x = -2; x <= 2; x++) set(x, DECK - 2, z, BLACK);
    }
    goldPile(-1, DECK + 1, 10); goldPile(1, DECK + 1, 15); chest(1, DECK + 1, 6, 3, 'bastion_other');
    for (const z of [8, 16]) hang(0, DECK - 1, z, 2);
    piece(-KH, KZ - KH, KH, TZ + TH, 0, 26);
    b.tp = world(0, DECK + 1, 12).map((v, i) => i === 1 ? v : v + 0.5);
    for (const [x, y, z] of [[-5, 1, KZ], [5, 1, KZ + 4], [-4, 9, KZ - 2], [4, 9, KZ + 5], [0, DECK + 1, KZ + 2], [0, DECK + 1, 3], [0, DECK + 1, 20], [0, 1, TZ], [0, 9, TZ]]) mob('snoutkin', x, y, z);
  } else if (kind === 'stables') {
    // ramparts with a broad ramp climbing three inner walls; tuskbeast pens below a raised platform
    const OUT = 21, IN = 18, TOPY = 16;
    fill(-IN, 1, -IN, IN, TOPY + 6, IN, AIR);
    for (let x = -IN; x <= IN; x++) for (let z = -IN; z <= IN; z++) { found(x, z); set(x, 0, z, rng.chance(0.15) ? st('wraith_soil') : brick()); }
    rampart(IN + 1, OUT, TOPY);
    for (let x = -IN; x <= IN; x++) for (let z = -IN; z <= IN; z++) {
      const r = ring(x, z); if (r < IN - 3) continue;
      let side, t;
      if (-z >= Math.abs(x)) { side = 0; t = x + IN; } else if (x >= Math.abs(z)) { side = 1; t = 2 * IN + z + IN; }
      else if (z >= Math.abs(x)) { side = 2; t = 4 * IN + IN - x; } else continue;
      const h = Math.min(TOPY, Math.floor(t / 6) + 1), hPrev = t > 0 ? Math.min(TOPY, Math.floor((t - 1) / 6) + 1) : 1;
      for (let y = 1; y < h; y++) set(x, y, z, brick());
      if (h > hPrev && h < TOPY) stair(x, h, z, (side + 1) & 3); else set(x, h, z, brick());
      if (r === IN - 3 && h > 2 && (x + z) % 3 === 0) set(x, h + 1, z, SLAB);
    }
    // central platform on basalt pillars, joined to the ramp by a bridge
    const PL = 10;                                  // the ramp's height where the bridge meets it (east side, z 0)
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) set(x, PL, z, Math.abs(x) === 4 || Math.abs(z) === 4 ? brick() : rng.chance(0.2) ? GILD : PBB);
    for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) fill(x, 1, z, x, PL - 1, z, PBAS);
    for (let x = 5; x <= IN - 4; x++) for (let z = -1; z <= 1; z++) set(x, PL, z, brick());
    chest(0, PL + 1, 0, 3, 'bastion_other'); goldPile(-2, PL + 1, 2);
    for (const [x, z] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) set(x, PL + 1, z, SLAB);
    // pens: low walls along the axes split the floor into four, with gaps between them
    for (let a = -12; a <= 12; a++) for (let y = 1; y <= 2; y++) {
      if (Math.abs(Math.abs(a) - 8) <= 1) continue;
      if (Math.abs(a) > 0 || y === 1) { set(a, y, 0, brick()); set(0, y, a, brick()); }
    }
    for (let a = -12; a <= 12; a++) for (const e of [-12, 12]) { if (Math.abs(a) <= 1) continue; set(a, 1, e, brick()); set(e, 1, a, brick()); }
    // ground gate through the west wall (the side without the ramp)
    gate(3, 1, 4, 14, 25);
    chest(-20, TOPY + 1, 3, 1, 'bastion_other');
    for (const x of [7, 11]) hang(x, PL, 0, 2);
    piece(-OUT, -OUT, OUT, OUT, 0, TOPY + 2);
    b.tp = world(-IN + 2, 1, 0).map((v, i) => i === 1 ? v : v + 0.5);
    for (const [x, z] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [-9, 4], [9, -4]]) mob('tuskbeast', x, 1, z);
    for (const [x, y, z] of [[0, PL + 1, 2], [-IN + 1, 2, -IN + 1], [IN - 1, PL + 1, 0], [-14, 1, -3]]) mob('snoutkin', x, y, z);
  } else {
    // housing units: rows of small rooms on two levels round a courtyard, a walkway between them, ramparts outside
    const OUT = 22, IN = 19, TOPY = 12, WALK = 6;
    fill(-IN, 1, -IN, IN, TOPY + 6, IN, AIR);
    for (let x = -IN; x <= IN; x++) for (let z = -IN; z <= IN; z++) { found(x, z); set(x, 0, z, brick()); }
    rampart(IN + 1, OUT, TOPY);
    const unit = (ux, uz, by) => {
      const face = Math.abs(ux) >= Math.abs(uz) ? (ux > 0 ? 3 : 1) : (uz > 0 ? 0 : 2); // door faces the courtyard
      for (let x = ux - 3; x <= ux + 3; x++) for (let z = uz - 3; z <= uz + 3; z++) {
        const e = Math.abs(x - ux) === 3 || Math.abs(z - uz) === 3, c = Math.abs(x - ux) === 3 && Math.abs(z - uz) === 3;
        set(x, by, z, brick());
        for (let y = by + 1; y <= by + 5; y++) set(x, y, z, e ? (c ? PBAS : brick()) : AIR);
        set(x, by + 6, z, brick());
      }
      const fx = FDX[face], fz = FDZ[face];
      for (let w = -1; w <= 0; w++) for (let y = by + 1; y <= by + 3; y++) set(ux + fx * 3 + (fz ? w : 0), y, uz + fz * 3 + (fx ? w : 0), AIR);
      // a window on each side wall
      set(ux + (fz ? 3 : 0), by + 3, uz + (fx ? 3 : 0), AIR); set(ux - (fz ? 3 : 0), by + 3, uz - (fx ? 3 : 0), AIR);
      if (rng.chance(0.5)) chest(ux - fx * 2, by + 1, uz - fz * 2 + (fx ? 1 : 0), face, 'bastion_other');
      if (rng.chance(0.3)) set(ux + (fz ? 2 : -fx), by + 1, uz + (fx ? 2 : -fz), GOLD);
      hang(ux, by + 6, uz, 1);
      mob('snoutkin', ux + fx, by + 1, uz + fz);
    };
    // an upper deck over the alleys between the lower rooms, open over the courtyard
    for (let x = -16; x <= 16; x++) for (let z = -16; z <= 16; z++) {
      const r = ring(x, z); if (r < 8) continue;
      set(x, WALK, z, brick()); if (r === 8 && rng.chance(0.8) && (x + z) % 2 === 0) set(x, WALK + 1, z, SLAB);
    }
    for (const ux of [-13, 0, 13]) for (const uz of [-13, 0, 13]) if (ux || uz) unit(ux, uz, 0);
    for (const [ux, uz] of [[-13, -13], [13, 13], [13, -13], [-13, 13]]) if (rng.chance(0.85)) unit(ux, uz, WALK);
    for (const [x, z] of [[6, -13], [-6, 13], [-13, 6], [13, -6]]) hang(x, WALK, z, 1);   // lanterns in the alleys
    stairRun(-1, 1, -2, 0, WALK, 2, 1);            // courtyard -> deck, north and south
    stairRun(0, 1, 2, 2, WALK, 2, 1);
    // bridges from the upper corner rooms out to the rampart walk
    for (const [sx, sz] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) for (let t = 17; t <= IN; t++) for (let w = -1; w <= 1; w++) set(sx * t, TOPY, sz * 13 + w, brick());
    // courtyard: a basalt column with chains and lanterns hanging from the walkway, gold
    fill(-1, 1, -1, 1, 3, 1, PBAS); set(0, 4, 0, GOLD); set(0, 5, 0, rng.chance(0.5) ? GOLD : GILD);
    for (const [x, z] of [[-8, -4], [8, 4], [4, -8], [-4, 8]]) hang(x, WALK, z, 2);
    goldPile(-5, 1, 4); goldPile(4, 1, -5);
    gate(0, 1, 4, 14, 25); gate(2, 1, 4, 14, 25);
    piece(-OUT, -OUT, OUT, OUT, 0, TOPY + 2);
    b.tp = world(-4, 1, -3).map((v, i) => i === 1 ? v : v + 0.5);
    for (const [x, z] of [[-4, 3], [4, -3], [3, 4]]) mob('snoutkin', x, 1, z);
    if (rng.chance(0.5)) mob('tuskbeast', -4, 1, -4);
  }
  return true;
}

const CINDER_TYPES = {
  fortress: { spacing: 27, sep: 4, salt: 30084232, radius: 8, build: buildFortress, select: (seed, rx, rz) => complexRoll(seed, rx, rz) < 2, display: 'Cinder Fortress' },
  bastion: { spacing: 27, sep: 4, salt: 30084232, radius: 4, build: buildBastion, select: (seed, rx, rz) => complexRoll(seed, rx, rz) >= 2, display: 'Bastion Remnant',
    biomes: ['cinder_wastes', 'wraith_sand_valley', 'scarlet_forest', 'gloam_forest'] },
};
CINDER_TYPES.bastion.biomeSet = new Set(CINDER_TYPES.bastion.biomes.map(n => VF.BI[n]));
CinderGen.TYPES = CINDER_TYPES;

// ================================================================== Cinder portals
// The Sere's portals (sere.js) reuse this object with their own frame block, portal block, worlds and registry list.
const Portal = {
  dims: ['frontier', 'cinder'], frameId: () => B.obsidian, portalId: () => B.cinder_portal, listKey: 'portals', lightSound: 'portal_light',
  list(w) { return w[this.listKey] || (w[this.listKey] = []); },
  // fire placed at (x, y, z): if it sits in an empty obsidian frame (inside 2x3 up to 21x21), fill the frame with portal
  tryLight(w, x, y, z) {
    if (!this.dims.includes(w.dim)) return false;
    for (const ax of [0, 1]) { const f = this.frame(w, x, y, z, ax); if (f) { this.fill(w, f); return true; } }
    return false;
  },
  frame(w, x, y, z, ax) {
    const dx = ax ? 0 : 1, dz = ax ? 1 : 0, g = (a, b, c) => id(w.getBlock(a, b, c)), OB = this.frameId(), PB = this.portalId();
    const empty = b => b === 0 || b === B.fire || b === B.wraith_fire || b === PB;
    if (!empty(g(x, y, z))) return null;
    let by = y; while (by > y - 21 && empty(g(x, by - 1, z))) by--;
    if (g(x, by - 1, z) !== OB) return null;
    let lx = x, lz = z, n = 0;
    while (n < 21 && empty(g(lx - dx, by, lz - dz))) { lx -= dx; lz -= dz; n++; }
    if (g(lx - dx, by, lz - dz) !== OB) return null;
    let wd = 1; while (wd <= 21 && empty(g(lx + dx * wd, by, lz + dz * wd))) wd++;
    if (wd < 2 || wd > 21 || g(lx + dx * wd, by, lz + dz * wd) !== OB) return null;
    let h = 0;
    for (; h <= 21; h++) {
      const yy = by + h;
      let top = true; for (let i = 0; i < wd; i++) if (g(lx + dx * i, yy, lz + dz * i) !== OB) { top = false; break; }
      if (top) break;
      for (let i = 0; i < wd; i++) if (!empty(g(lx + dx * i, yy, lz + dz * i))) return null;
      if (g(lx - dx, yy, lz - dz) !== OB || g(lx + dx * wd, yy, lz + dz * wd) !== OB) return null;
    }
    if (h < 3 || h > 21) return null;
    for (let i = 0; i < wd; i++) if (g(lx + dx * i, by - 1, lz + dz * i) !== OB) return null;
    return { x: lx, y: by, z: lz, ax, w: wd, h };
  },
  fill(w, f) {
    const dx = f.ax ? 0 : 1, dz = f.ax ? 1 : 0, P = S(this.portalId(), f.ax);
    for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) w.setBlock(f.x + dx * i, f.y + j, f.z + dz * i, P, { quiet: true });
    this.register(w, f.x, f.y, f.z, f.ax);
    VF.sfx(this.lightSound, f.x + 0.5, f.y + 1, f.z + 0.5, 1);
  },
  register(w, x, y, z, ax) {
    w[this.listKey] = this.list(w).filter(p => !(p[0] === x && p[1] === y && p[2] === z));
    w[this.listKey].push([x, y, z, ax]);
  },
  // nearest registered portal within r blocks (square) of (x, z)
  nearest(w, x, z, r) {
    let best = null, bd = Infinity;
    for (const p of this.list(w)) {
      if (Math.abs(p[0] - x) > r || Math.abs(p[2] - z) > r) continue;
      const d = (p[0] - x) ** 2 + (p[2] - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  },
  standPos(p) { return p[3] ? [p[0] + 0.5, p[1], p[2] + 1] : [p[0] + 1, p[1], p[2] + 0.5]; },
  // the chunks around the waiting player are loaded: use the linked portal if it is still there, else build one right there
  arrive(w, pend) {
    if (pend.portal) {
      const p = pend.portal;
      if (id(w.getBlock(p[0], p[1], p[2])) === this.portalId()) return this.standPos(p);
      w[this.listKey] = this.list(w).filter(q => q !== p); // broken since: forget it
    }
    return this.standPos(this.build(w, Math.floor(pend.x), Math.floor(pend.y), Math.floor(pend.z), pend.ax || 0));
  },
  // a 4x5 obsidian frame (2x3 inside) on a spot with a solid 4x3 floor, or on a new obsidian platform
  build(w, tx, ty, tz, ax) {
    const dx = ax ? 0 : 1, dz = ax ? 1 : 0, sx = ax ? 1 : 0, sz = ax ? 0 : 1, cinder = w.dim === 'cinder';
    const g = (a, b, c) => id(w.getBlock(a, b, c));
    const fits = (x, y, z) => { // frame bottom row at y, floor at y - 1
      for (let i = -1; i <= 2; i++) for (let s = -1; s <= 1; s++) {
        const bx = x + dx * i + sx * s, bz = z + dz * i + sz * s, fl = g(bx, y - 1, bz);
        if (!VF.SOLID[fl] || VF.FLUID[fl]) return false;
        for (let yy = y; yy <= y + 4; yy++) { const c = g(bx, yy, bz); if (c !== 0 && !(VF.REPLACEABLE[c] && !VF.FLUID[c])) return false; }
      }
      return true;
    };
    let spot = null;
    for (let r = 0; r <= 16 && !spot; r++) for (let ox = -r; ox <= r && !spot; ox++) for (let oz = -r; oz <= r && !spot; oz++) {
      if (Math.max(Math.abs(ox), Math.abs(oz)) !== r) continue;
      const x = tx + ox, z = tz + oz;
      if (cinder) {
        let bestY = null;
        for (let y = 120; y > LAVA_Y + 1; y--) {
          if (g(x, y, z) !== 0 || !VF.SOLID[g(x, y - 1, z)]) continue;
          if ((bestY === null || Math.abs(y - ty) < Math.abs(bestY - ty)) && fits(x, y, z)) bestY = y;
        }
        if (bestY !== null) spot = [x, bestY, z];
      } else {
        const y = w.topY(x, z);
        if (y > -60 && y < 300 && fits(x, y, z)) spot = [x, y, z];
      }
    }
    if (!spot) { // forced: an obsidian platform with air cleared around the frame
      const y = cinder ? Math.max(LAVA_Y + 4, Math.min(ty, 110)) : Math.max(70, Math.min(ty, 300));
      spot = [tx, y, tz];
      for (let i = -1; i <= 2; i++) for (let s = -1; s <= 1; s++) {
        const bx = tx + dx * i + sx * s, bz = tz + dz * i + sz * s;
        w.setBlock(bx, y - 1, bz, S(this.frameId()));
        for (let yy = y; yy <= y + 4; yy++) w.setBlock(bx, yy, bz, 0);
      }
    }
    const [x, y, z] = spot, OB = S(this.frameId());
    for (let i = -1; i <= 2; i++) for (let j = 0; j <= 4; j++) {
      if (i >= 0 && i <= 1 && j >= 1 && j <= 3) continue;
      w.setBlock(x + dx * i, y + j, z + dz * i, OB);
    }
    for (let i = 0; i <= 1; i++) for (let j = 1; j <= 3; j++) w.setBlock(x + dx * i, y + j, z + dz * i, S(this.portalId(), ax), { quiet: true });
    this.register(w, x, y + 1, z, ax);
    return [x, y + 1, z, ax];
  },
};
VF.CinderPortal = Portal;
VF.CinderGen = CinderGen;

// ================================================================== fireballs (wailer: explodes; flamewisp: small, sets fire)
if (VF.THROWN) {
  const fireTick = (t, em) => {
    if (t.age % 2 === 0) em.effectParticle(t.x - t.vx, t.y - t.vy, t.z - t.vz, [0.35, 0.35, 0.35]);
    const P = em.player;
    if (t.kind === 'fireball' && P && P.alive && P.swingTime === 1) { // punched back by the player
      const ey = P.eyeY, d = Math.hypot(t.x - P.x, t.y - ey, t.z - P.z);
      if (d < 4) {
        const [lx, ly, lz] = P.lookDir();
        if ((lx * (t.x - P.x) + ly * (t.y - ey) + lz * (t.z - P.z)) / d > 0.75) {
          const sp = Math.max(0.6, Math.hypot(t.vx, t.vy, t.vz));
          t.vx = lx * sp; t.vy = ly * sp; t.vz = lz * sp; t.shooter = P; t.age = 0;
          VF.sfx('hit', t.x, t.y, t.z, 0.8);
        }
      }
    }
  };
  const fireRender = (tex, r) => (t, R, x, y, z, a) => {
    const uv = VF.Textures.uv(tex), ang = (t.age + a) * 0.3, c = Math.cos(ang), s = Math.sin(ang);
    R.boxXf(-r, -r, -r, r, r, r, () => uv, null, 15, 15, (px, py, pz) => [x + px * c + pz * s, y + py, z - px * s + pz * c]);
  };
  VF.THROWN.fireball = {
    grav: 0, drag: 1, life: 300, tick: fireTick, render: fireRender('fireball', 0.4),
    impact(t, em, e, bh, hit) {
      const P = em.player, w = t.world;
      if (e && e.type === 'wailer' && t.shooter === P) e.hurt(1000, false, 0, 0, 0, null, P, true); // its own fireball, sent back
      else hit(6, 'mob');
      VF.explode(w, em, t.x, t.y, t.z, 1, w.rules.mobGriefing, t.shooter);
      if (w.rules.mobGriefing) for (let i = 0; i < 10; i++) {
        const x = Math.floor(t.x + (Math.random() - 0.5) * 4), y = Math.floor(t.y + (Math.random() - 0.5) * 3), z = Math.floor(t.z + (Math.random() - 0.5) * 4);
        if (Math.random() < 0.4 && w.canPlaceFire(x, y, z)) w.setFire(x, y, z);
      }
    },
  };
  VF.THROWN.small_fireball = {
    grav: 0, drag: 1, life: 100, tick: fireTick, render: fireRender('small_fireball', 0.15),
    impact(t, em, e, bh, hit) {
      const w = t.world, P = em.player;
      if (e) {
        if (e.def && e.def.fireImmune) return;
        if (hit(5, 'mob') === false) return; // blocked by a shield
        if (e === P) { if (!VF.Effects.has(P, 'fire_resistance')) P.fire = Math.max(P.fire, 100); } else e.fire = Math.max(e.fire || 0, 100);
      } else if (bh && w.rules.mobGriefing) {
        const x = bh.x + bh.nx, y = bh.y + bh.ny, z = bh.z + bh.nz;
        if (w.canPlaceFire(x, y, z)) w.setFire(x, y, z);
      }
      em.puff(t.x, t.y, t.z, 4, [1, 0.6, 0.2], 0.3, 0.06);
    },
  };
}

// ================================================================== mobs
if (VF.defineMob) (function () {
  const def = VF.defineMob, MOBS = VF.MOBS, HOOKS = VF.MOB_HOOKS, E = () => VF.Effects;
  const { part, legs4, headRot, humanoid, rnd, clamp, angDiff, yawTo, isPlayer, spaceFree } = VF.MobKit;
  const TX = (all, front, more) => Object.assign({ all, front }, more || {});
  const swing = st => Math.cos(st.limb * 0.6662) * 1.4 * st.amt;
  // steer a flyer toward a point without turning its body (fwd/side are relative to its yaw)
  const flyToward = (m, gx, gy, gz, mod) => {
    const dx = gx - m.x, dz = gz - m.z, dy = gy - m.y, l = Math.hypot(dx, dz), sn = Math.sin(m.yaw), cs = Math.cos(m.yaw);
    if (l > 0.3) { const ux = dx / l, uz = dz / l; m.fwd = -ux * sn - uz * cs; m.side = ux * cs - uz * sn; } else { m.fwd = 0; m.side = 0; }
    m.vert = clamp(dy * 0.5, -1, 1); m.mod = mod;
  };
  const wearsGold = P => P.inv.armor.some(a => a && VF.ITEMS[a.id].name.startsWith('golden_'));
  const convert = (m, em, into) => {
    m.dead = true;
    const n = em.spawnMob(into, m.x, m.y, m.z, m.yaw, { baby: m.baby, persistent: m.persistent });
    if (n) { n.hp = Math.min(n.maxHp, m.hp); E().add(n, 'nausea', 200, 0); }
    em.puff(m.x, m.y + 1, m.z, 12, [0.5, 0.6, 0.3], 0.8, 0.1);
  };
  const shake = (p, st) => { const a = Math.sin(st.age * 2.5) * 0.06; for (const q of p) q.rot = [(q.rot ? q.rot[0] : 0), (q.rot ? q.rot[1] : 0) + a, 0]; return p; };

  // ---- wailer: drifts about, shoots exploding fireballs from far away
  def('wailer', { hp: 10, w: 4, h: 4, speed: 0.1, flySpeed: 0.07, flyAccel: 0.05, flies: true, noFall: true, fireImmune: true, follow: 64, attack: 'fireball', modelScale: 4,
    drops: [['wailer_tear', 0, 1], ['gunpowder', 0, 2]] },
  st => {
    const m = st.mob, face = m.charge > 10 ? 'mob_wailer_shoot' : 'mob_wailer_face', p = [part([-8, 0, -8, 8, 16, 8], TX('mob_wailer', face))];
    for (let i = 0; i < 9; i++) {
      const x = -5 + (i % 3) * 5 + (i > 2 && i < 6 ? 0.5 : 0), z = -5 + Math.floor(i / 3) * 5, len = 7 + ((i * 7) % 5);
      p.push(part([x - 1, -len, z - 1, x + 1, 0, z + 1], 'mob_wailer_leg', [x, 0, z], [Math.sin(st.age * 0.1 + i) * 0.25, 0, Math.cos(st.age * 0.08 + i * 2) * 0.15]));
    }
    return p;
  },
  {
    ai(m, em) {
      m.updateTarget(em);
      const T = m.target, w = m.world;
      if (!m.goal3 || ++m.goalTicks > 120 || Math.hypot(m.goal3[0] - m.x, m.goal3[1] - m.y, m.goal3[2] - m.z) < 2 || (m.hCol && m.goalTicks > 10)) {
        m.goal3 = [m.x + rnd(-16, 16), clamp(m.y + rnd(-6, 6), LAVA_Y + 3, 118), m.z + rnd(-16, 16)]; m.goalTicks = 0;
      }
      flyToward(m, m.goal3[0], m.goal3[1], m.goal3[2], 1);
      if (T && m.dist(T) < 64 && m.canSee(T)) {
        m.yaw = yawTo(T.x - m.x, T.z - m.z); m.lookAt(T);
        m.charge = (m.charge || 0) + 1;
        if (m.charge === 10) VF.sfxMob(m, 'amb');
        if (m.charge >= 20) { // the fireball leaves from 4 blocks in front of the face
          const dx = T.x - m.x, dy = T.y + (T.h || 1.8) * 0.5 - (m.y + 2), dz = T.z - m.z, l = Math.hypot(dx, dy, dz) || 1;
          em.spawnThrown('fireball', m.x + dx / l * 2.5, m.y + 2, m.z + dz / l * 2.5, dx / l * 0.75, dy / l * 0.75, dz / l * 0.75, m);
          VF.sfx('fireball', m.x, m.y + 2, m.z, 1.2);
          m.charge = -40;
        }
      } else {
        if (m.charge > 0) m.charge--;
        if (Math.hypot(m.vx, m.vz) > 0.01) m.yaw += angDiff(m.yaw, yawTo(m.vx, m.vz)) * 0.1;
      }
      void w;
      return true;
    },
  });

  // ---- flamewisp: hovers, sets itself alight, then fires three small fireballs
  def('flamewisp', { hp: 20, w: 0.6, h: 1.8, speed: 0.23, flySpeed: 0.12, flyAccel: 0.1, flies: true, noFall: true, fireImmune: true, waterHurts: true, armor: 6, damage: 6, follow: 48,
    drops: [['flamewisp_rod', 0, 1, null, undefined, true]] },
  st => {
    const m = st.mob, t = st.age * 0.12, p = [part([-4, 20, -4, 4, 28, 4], TX('mob_flamewisp', 'mob_flamewisp_face'), [0, 20, 0], headRot(st), null, true)];
    for (const [n, y, r, sp] of [[4, 13, 8, 1], [4, 7, 6, -1.4], [4, 1, 4, 1.8]]) for (let i = 0; i < n; i++) {
      const a = t * sp + i * TAU / n + y, x = Math.cos(a) * r, z = Math.sin(a) * r;
      p.push(part([x - 1, y, z - 1, x + 1, y + 8, z + 1], 'mob_flamewisp_rod', null, null, null, true));
    }
    void m;
    return p;
  },
  {
    tick(m, em) {
      if (m.age % 4 === 0) em.effectParticle(m.x + (Math.random() - 0.5) * 0.6, m.y + Math.random() * 1.8, m.z + (Math.random() - 0.5) * 0.6, [0.3, 0.3, 0.3]);
      if (m.atk > 0 && m.atk < 60 && m.age % 2 === 0) em.effectParticle(m.x + (Math.random() - 0.5) * 0.8, m.y + Math.random() * 1.8, m.z + (Math.random() - 0.5) * 0.8, [1, 0.55, 0.1]);
    },
    ai(m, em) {
      m.updateTarget(em);
      const T = m.target, w = m.world;
      if (!T) {
        if (!m.goal3 || ++m.goalTicks > 100 || Math.hypot(m.goal3[0] - m.x, m.goal3[2] - m.z) < 1) {
          const gx = m.x + rnd(-6, 6), gz = m.z + rnd(-6, 6);
          let gy = Math.floor(m.y); while (gy > 1 && !VF.SOLID[id(w.getBlock(Math.floor(gx), gy - 1, Math.floor(gz)))] && gy > m.y - 8) gy--;
          m.goal3 = [gx, gy + 1 + Math.random(), gz]; m.goalTicks = 0;
        }
        m.moveTo(m.goal3[0], m.goal3[1], m.goal3[2], 0.5);
        m.atk = 0;
        return true;
      }
      const d = m.dist(T), sees = m.canSee(T);
      m.lookAt(T); m.yaw = yawTo(T.x - m.x, T.z - m.z);
      if (d < 2.2) { flyToward(m, T.x, T.y, T.z, 1); if (m.attackCd <= 0 && sees) m.meleeHit(T, em, 6); return true; }
      const orbit = (m.uid % 2 ? 1 : -1) * 0.02 * m.age, keep = 7;
      flyToward(m, T.x + Math.cos(orbit) * keep, T.y + 2.2 + Math.sin(m.age * 0.05), T.z + Math.sin(orbit) * keep, d > 12 ? 1 : 0.5);
      if (!sees || d > 48) { m.atk = Math.max(0, (m.atk || 0) - 1); return true; }
      m.atk = (m.atk || 0) + 1;
      if (m.atk === 1) VF.sfxMob(m, 'amb');
      if (m.atk >= 60 && (m.atk - 60) % 6 === 0) { // three shots, 6 ticks apart (the classic rules)
        const sp = Math.sqrt(d) * 0.5 * 0.08;
        const dx = T.x - m.x + (Math.random() - 0.5) * sp * 20, dy = T.y + (T.h || 1.8) * 0.5 - (m.y + 1), dz = T.z - m.z + (Math.random() - 0.5) * sp * 20, l = Math.hypot(dx, dy, dz) || 1;
        em.spawnThrown('small_fireball', m.x, m.y + 1, m.z, dx / l * 0.6, dy / l * 0.6, dz / l * 0.6, m);
        VF.sfx('flamewisp_shoot', m.x, m.y + 1, m.z, 0.8);
        if (m.atk >= 72) m.atk = -100;
      }
      return true;
    },
  });

  // ---- lava slime: a slime of fire. Splits on death; big and medium ones may drop magma cream
  def('lava_slime', { hp: 1, w: 0.52, h: 0.52, speed: 0.4, hop: [0.55, 0.28, [10, 30]], damage: 3, attack: 'melee', follow: 16, noFall: true, fireImmune: true, drops: [] },
  st => {
    const m = st.mob, sq = clamp(-m.vy * 6 + (m.onGround ? 0 : 1.5), 0, 3), p = [];
    for (let i = 0; i < 4; i++) p.push(part([-4, i * 2 + sq * i * 0.5, -4, 4, i * 2 + 2 + sq * i * 0.5, 4], i === 2 ? TX('mob_magma', 'mob_magma_face') : 'mob_magma'));
    p.push(part([-2, 2, -2, 2, 6 + sq, 2], 'mob_magma_core', null, null, null, true));
    return p;
  },
  {
    init(m, o) { m.size = o.size || [1, 2, 4][rnd(0, 2)]; m.baseHp = m.maxHp = m.hp = m.size * m.size; },
    damage(m) { return m.size >= 4 ? 6 : m.size >= 2 ? 4 : 3; },
    hurt(m, a) { return a * (1 - Math.min(20, m.size * 3) / 25); }, // armor 3 per size
    die(m, attacker, em) {
      if (!em) return;
      if (m.size > 1) {
        for (let i = rnd(2, 4); i > 0; i--) em.spawnMob('lava_slime', m.x + (Math.random() - 0.5) * m.size / 2, m.y + 0.3, m.z + (Math.random() - 0.5) * m.size / 2, Math.random() * TAU, { size: m.size / 2, persistent: m.persistent });
        if (Math.random() < 0.25) em.spawnItem(m.x, m.y + 0.3, m.z, VF.makeStack('magma_cream'));
      }
    },
  });

  // ---- strider: walks on lava, shivers (and slows) on land; breeds and is tempted with gloam fungus
  // Ridden (classic Strider): saddle it, then steer with a gloam fungus on a stick; speed x 0.55 on lava, slower when cold.
  def('strider', { hp: 20, w: 0.9, h: 1.7, speed: 0.175, passive: true, fireImmune: true, waterHurts: true, panic: 1.6, tempt: ['gloam_fungus', 'gloam_fungus_on_a_stick'], temptSpeed: 1.4,
    steer: 'gloam_fungus_on_a_stick', steerMod: m => m.cold ? 0.58 : 0.55, riderY: 1.3, // (cold: base 0.07 here, so about the classic x 0.35)
    cat: 'creature', despawns: true, drops: [['string', 2, 5]] },
  st => {
    const m = st.mob, s = swing(st), cold = m.cold, sh = cold ? Math.sin(st.age * 3) * 0.04 : 0, body = cold ? 'mob_strider_cold' : 'mob_strider';
    const hair = a => [Math.sin(st.age * 0.2 + a) * 0.15, 0, cold ? 0.6 : 0];
    return [
      part([-6, 0, -2, -2, 15, 2], 'mob_strider_leg', [-4, 15, 0], [s, 0, 0]),
      part([2, 0, -2, 6, 15, 2], 'mob_strider_leg', [4, 15, 0], [-s, 0, 0]),
      part([-8, 15, -8, 8, 27, 8], TX(body, cold ? 'mob_strider_cold_face' : 'mob_strider_face'), [0, 15, 0], [0, sh, 0]),
      part([-12, 18, -0.5, -8, 27, 0.5], 'mob_strider_hair', [-8, 22, 0], hair(0)), part([8, 18, -0.5, 12, 27, 0.5], 'mob_strider_hair', [8, 22, 0], hair(1).map((v, i) => i === 2 ? -v : v)),
      part([-6, 27, -0.5, 6, 32, 0.5], 'mob_strider_hair', [0, 27, 0], [hair(2)[0], 0, 0]),
      ...(m.saddled ? [part([-5.5, 27, -5, 5.5, 28, 5], 'mob_saddle', [0, 15, 0], [0, sh, 0]), part([-8.6, 20, -0.6, -8, 27, 0.6], 'mob_saddle', [0, 15, 0], [0, sh, 0]), part([8, 20, -0.6, 8.6, 27, 0.6], 'mob_saddle', [0, 15, 0], [0, sh, 0])] : []),
    ];
  },
  {
    init(m) {
      m.move = function (dx, dy, dz) { // the surface of lava holds it up like ground
        const y0 = this.y, r = VF.Entity.prototype.move.call(this, dx, dy, dz), w = this.world;
        const bx = Math.floor(this.x), bz = Math.floor(this.z), ly = Math.floor(this.y);
        if (dy < 0 && id(w.getBlock(bx, ly, bz)) === B.lava && id(w.getBlock(bx, ly + 1, bz)) !== B.lava && y0 >= ly + 1 - 0.01) {
          this.y = ly + 1; this.vy = 0; this.onGround = true; this.fallDistance = 0;
        }
        return r;
      };
    },
    tick(m) {
      const w = m.world, bx = Math.floor(m.x), bz = Math.floor(m.z);
      if (id(w.getBlock(bx, Math.floor(m.y + 0.05), bz)) === B.lava) m.vy = Math.max(m.vy, 0.12); // rise out of the lava
      const under = id(w.getBlock(bx, Math.floor(m.y - 0.05), bz));
      m.cold = under !== B.lava && id(w.getBlock(bx, Math.floor(m.y + 0.05), bz)) !== B.lava;
      m.moveSpeed = m.cold ? 0.07 : 0.175;
    },
    interact(m, P, hd) { // saddle an adult, then use it to ride (gloam fungus: breeding, generic)
      const name = hd && hd.name;
      if (m.baby || name === 'gloam_fungus') return undefined;
      if (name === 'saddle' && !m.saddled) { m.saddled = true; m.persistent = true; if (!P.creative) P.inv.consumeHeld(); VF.sfx('saddle', m.x, m.y + 1, m.z, 0.8); return true; }
      if (m.saddled && !m.rider && !P.sneaking) { P.startRiding(m); return true; }
      return undefined;
    },
    die(m, attacker, ents) { if (m.saddled && ents) ents.spawnItem(m.x, m.y + 1, m.z, VF.makeStack('saddle')); m.saddled = false; },
    idle(m) { // wander, preferring the lava
      const w = m.world;
      if (!m.goal || ++m.goalTicks > 160 || Math.hypot(m.goal[0] - m.x, m.goal[1] - m.z) < 1) {
        m.goal = null; m.goalTicks = 0;
        if (Math.random() < 0.3) return false;
        for (let k = 0; k < 8 && !m.goal; k++) {
          const x = Math.floor(m.x) + rnd(-8, 8), z = Math.floor(m.z) + rnd(-8, 8), y = Math.floor(m.y);
          for (let dy = 2; dy >= -3; dy--) if (id(w.getBlock(x, y + dy - 1, z)) === B.lava && id(w.getBlock(x, y + dy, z)) === 0) { m.goal = [x + 0.5, z + 0.5]; break; }
        }
        if (!m.goal) return false;
      }
      m.moveTo(m.goal[0], m.y, m.goal[1], 1);
      return true;
    },
  });

  // ---- tuskbeast: tosses what it hits into the air; afraid of gloam fungus
  def('tuskbeast', { hp: 40, w: 1.4, h: 1.4, speed: 0.3, damage: 6, kbRes: 0.6, kb: 0.8, follow: 16, babyChance: 0.15, tempt: ['scarlet_fungus'], temptSpeed: 1.0, cat: 'monster',
    drops: [['porkchop', 2, 4, 'cooked_porkchop'], ['leather', 0, 1]] },
  st => {
    const hr = headRot(st), m = st.mob, bite = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) * 0.6 : 0, H = [0, 19, -10], rot = [hr[0] * 0.5 + 0.35 - bite, hr[1], 0];
    return [
      ...legs4(5, -7, 8, 5, 10, 'mob_tuskbeast', st),
      part([-7, 10, -10, 7, 23, 12], 'mob_tuskbeast'),
      part([-1, 23, -10, 1, 29, 8], 'mob_tuskbeast_mane'),
      part([-6, 11, -25, 6, 22, -10], TX('mob_tuskbeast', 'mob_tuskbeast_face'), H, rot),
      part([-8, 12, -25, -6, 17, -23], 'mob_tusk', H, rot), part([6, 12, -25, 8, 17, -23], 'mob_tusk', H, rot),
      part([-10, 19, -14, -6, 20, -11], 'mob_tuskbeast', H, [rot[0], rot[1], -0.5]), part([6, 19, -14, 10, 20, -11], 'mob_tuskbeast', H, [rot[0], rot[1], 0.5]),
    ];
  },
  {
    damage(m) { return m.baby ? 1 : rnd(3, 8); },
    onHit(m, T) { T.vy = Math.max(T.vy || 0, m.baby ? 0.2 : 0.55); },
    ai(m) { // flee from gloam fungus within 7 blocks
      if (m.age % 20 === (m.uid % 20)) {
        m.fear = null;
        const w = m.world, x0 = Math.floor(m.x), y0 = Math.floor(m.y), z0 = Math.floor(m.z);
        for (let dx = -7; dx <= 7 && !m.fear; dx++) for (let dz = -7; dz <= 7 && !m.fear; dz++) for (let dy = -2; dy <= 2; dy++)
          if (id(w.getBlock(x0 + dx, y0 + dy, z0 + dz)) === B.gloam_fungus) { m.fear = [x0 + dx, z0 + dz]; break; }
      }
      if (!m.fear) return false;
      const a = yawTo(m.x - m.fear[0], m.z - m.fear[1]);
      m.target = null; m.moveTo(m.x - Math.sin(a) * 4, m.y, m.z - Math.cos(a) * 4, 1.3);
      return true;
    },
  });

  // ---- snoutkin: hostile unless you wear gold; barters for gold ingots; turns into a rotted snoutkin outside the Cinderdeep
  const snoutkinModel = (zomb) => st => {
    const m = st.mob, hr = headRot(st), barter = m.barter > 0;
    const p = humanoid(st, { legs: zomb ? 'mob_rsnoutkin_shirt' : 'mob_snoutkin_pants', body: zomb ? 'mob_rsnoutkin_shirt' : 'mob_snoutkin_shirt', arms: zomb ? 'mob_rsnoutkin' : 'mob_snoutkin',
      head: TX(zomb ? 'mob_rsnoutkin' : 'mob_snoutkin', zomb ? 'mob_rsnoutkin_face' : 'mob_snoutkin_face'), limbW: 4, legX: 2,
      armsForward: zomb || !!m.target || barter, held: barter ? 'gold_ingot' : m.weapon || undefined, bow: false });
    p[5] = part([-5, 24, -4, 5, 32, 4], TX(zomb ? 'mob_rsnoutkin' : 'mob_snoutkin', zomb ? 'mob_rsnoutkin_face' : 'mob_snoutkin_face'), [0, 24, 0], hr);
    const ear = zomb ? 'mob_rsnoutkin' : 'mob_snoutkin_ear', flap = Math.sin(st.age * 0.15) * 0.1;
    p.push(part([-2.5, 25, -5, 2.5, 29, -4], 'mob_snoutkin_snout', [0, 24, 0], hr),
      part([-6, 25, -1.5, -5, 31, 1.5], ear, [0, 24, 0], [hr[0], hr[1], 0.35 + flap]), part([5, 25, -1.5, 6, 31, 1.5], ear, [0, 24, 0], [hr[0], hr[1], -0.35 - flap]));
    return m.zomb > 0 ? shake(p, st) : p;
  };
  def('snoutkin', { hp: 16, w: 0.6, h: 1.95, speed: 0.35, damage: 5, follow: 16, babyChance: 0.2, babySpeed: 1.3, pack: ['snoutkin'], cat: 'monster', despawns: true, drops: [] },
  snoutkinModel(false),
  {
    init(m, o) { m.weapon = o.weapon || (m.baby ? null : Math.random() < 0.5 ? 'crossbow' : 'golden_sword'); },
    canTarget(m, e) { return !isPlayer(e) || m.provoked || !wearsGold(e); },
    interact(m, P, hd) {
      if (!hd || hd.name !== 'gold_ingot' || m.baby || m.barter > 0 || (m.target && m.provoked)) return undefined;
      if (!P.creative) P.inv.consumeHeld();
      m.barter = 120; m.target = null; VF.sfxMob(m, 'amb');
      return true;
    },
    tick(m, em) {
      if (m.barter > 0 && --m.barter === 0) {
        const loot = VF.rollLoot('snoutkin_barter', (Math.random() * 4294967296) >>> 0).filter(Boolean);
        for (const s of loot) em.spawnItem(m.x, m.y + 1.2, m.z, s, [-Math.sin(m.yaw) * 0.2, 0.2, -Math.cos(m.yaw) * 0.2]);
      }
      if (m.world.dim !== 'cinder') { if ((m.zomb = (m.zomb || 0) + 1) > 300) convert(m, em, 'rotted_snoutkin'); } // 15 s outside the Cinderdeep
      else m.zomb = 0;
    },
    ai(m) { if (m.barter > 0) { m.fwd = 0; m.side = 0; m.target = null; return true; } return false; },
    combat(m, T, em, dist, sees) {
      if (m.weapon !== 'crossbow') return false;
      if (dist > 8 || !sees) m.pathTo(T.x, T.y, T.z, 1);
      else { m.turnTo(yawTo(T.x - m.x, T.z - m.z)); m.fwd = dist < 4 ? -0.5 : 0; m.mod = 1; }
      if (sees && dist <= 12 && ++m.draw >= 25 && m.attackCd <= 0) {
        m.shoot(em, T, 1.9); m.draw = 0; m.attackCd = 40;
        VF.sfx('crossbow_shoot', m.x, m.y + 1.5, m.z, 0.8);
      }
      return true;
    },
  });
  def('rotted_snoutkin', { hp: 20, w: 0.6, h: 1.95, speed: 0.23, armor: 2, damage: 5, kind: 'neutral', cat: 'monster', despawns: true, pack: true, follow: 35, undead: true, fireImmune: true,
    babyChance: 0.05, babySpeed: 1.5, drops: [['rotten_flesh', 0, 1], ['gold_nugget', 0, 1]], rare: ['gold_ingot'] },
  snoutkinModel(true), { init(m) { m.weapon = 'golden_sword'; } });

  // ---- charred skeleton: tall, stone sword, blights what it hits
  def('charred_skeleton', { hp: 20, w: 0.7, h: 2.4, speed: 0.25, damage: 8, follow: 16, undead: true, fireImmune: true, modelScale: 1.2, cat: 'monster',
    onHit: [['blight', 200, 0]], drops: [['coal', 0, 1], ['bone', 0, 2]] },
  st => humanoid(st, { legs: 'mob_wskel', body: 'mob_wskel_ribs', arms: 'mob_wskel', head: TX('mob_wskel', 'mob_wskel_face'), limbW: 2, legX: 2, armsForward: !!st.mob.target, held: 'stone_sword' }));

  // tuskbeasts and striders breed (mobs.js BREED); summoned-only list stays as it is
  for (const n of ['wailer', 'flamewisp', 'lava_slime', 'strider', 'tuskbeast', 'snoutkin', 'rotted_snoutkin', 'charred_skeleton']) MOBS[n].cinder = true;
  void HOOKS;
})();

// ================================================================== Cinder spawning (mobs.js MobSpawner calls this while in the Cinderdeep)
// [type, weight, min, max] per biome (classic natural spawns); striders spawn on the lava sea anywhere
const SPAWNS = {
  cinder_wastes: [['rotted_snoutkin', 100, 4, 4], ['wailer', 50, 4, 4], ['lava_slime', 2, 4, 4], ['farwalker', 1, 4, 4], ['snoutkin', 15, 4, 4]],
  wraith_sand_valley: [['skeleton', 20, 5, 5], ['wailer', 50, 4, 4], ['farwalker', 1, 4, 4]],
  scarlet_forest: [['rotted_snoutkin', 1, 2, 4], ['tuskbeast', 9, 3, 4], ['snoutkin', 5, 3, 4]],
  gloam_forest: [['farwalker', 1, 4, 4]],
  basalt_deltas: [['wailer', 40, 1, 1], ['lava_slime', 100, 2, 5]],
};
const FORTRESS = [['flamewisp', 10, 2, 3], ['rotted_snoutkin', 5, 4, 4], ['charred_skeleton', 8, 5, 5], ['skeleton', 2, 5, 5], ['lava_slime', 3, 4, 4]];
const pickW = list => { let t = 0; for (const e of list) t += e[1]; let r = Math.random() * t; for (const e of list) if ((r -= e[1]) < 0) return e; return list[0]; };
const rndI = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
function inFortress(w, x, y, z) {
  const mgr = w.gen.structs; if (!mgr) return false;
  for (const s of mgr.startsNear(x >> 4, z >> 4)) {
    if (s.type !== 'fortress') continue;
    for (const p of mgr.layout(s).pieces) if (x >= p[0] && x <= p[2] && z >= p[1] && z <= p[3] && y >= p[4] && y <= p[5]) return true;
  }
  return false;
}
VF.CinderSpawn = {
  tick(sp, em, P) {
    const w = em.world, cap = Math.max(10, Math.round(70 * sp.capScale(w)));
    let near = sp.count(em, P, e => e.def.cat === 'monster');
    for (let k = 0; k < 3 && near < cap; k++) near += this.pack(sp, em, P, false);
    if (sp.count(em, P, e => e.type === 'strider') < 6 && Math.random() < 0.2) this.pack(sp, em, P, true);
  },
  pack(sp, em, P, strider) {
    const w = em.world, R = Math.min(w.renderDist * 16 - 8, 96), ang = Math.random() * TAU, dist = 24 + Math.random() * Math.max(8, R - 24);
    const x = Math.floor(P.x + Math.cos(ang) * dist), z = Math.floor(P.z + Math.sin(ang) * dist);
    if (!w.isReady(x, z)) return 0;
    // a floor (or the lava surface for striders) below a random height
    let y = rndI(LAVA_Y + 1, 120);
    for (; y > 1; y--) {
      const below = id(w.getBlock(x, y - 1, z)), here = id(w.getBlock(x, y, z));
      if (here === 0 && (strider ? below === B.lava : VF.SOLID[below] && below !== B.bedrock)) break;
    }
    if (y <= 1) return 0;
    const fort = !strider && inFortress(w, x, y, z), name = VF.BIOMES[w.biomeAt(x, z)].name;
    const list = strider ? [['strider', 1, 1, 2]] : fort ? FORTRESS : SPAWNS[name];
    if (!list) return 0;
    const [type, , mn, mx] = pickW(list), def = VF.MOBS[type];
    if (!def) return 0;
    const test = (xx, yy, zz) => {
      if (!w.isReady(xx, zz) || Math.hypot(xx - P.x, yy - P.y, zz - P.z) < 24) return false;
      const below = id(w.getBlock(xx, yy - 1, zz));
      if (strider ? below !== B.lava : !VF.SOLID[below] || below === B.bedrock || below === B.cinder_wart_block) return false;
      if (fort && (type === 'flamewisp' || type === 'charred_skeleton') && w.lightAt(xx, yy, zz, true) > 11) return false;
      return VF.MobKit.spaceFree(w, xx, yy, zz, def);
    };
    return sp.spawnGroup(em, w, type, rndI(mn, mx), x, y, z, test);
  },
  // snoutkins (and a few tuskbeasts) living in a bastion, placed when its start chunk is ready
  // snoutkins and tuskbeasts living in a bastion: the layout lists their spots; each is filled when its chunk is first ready
  structureMobs(em, c) {
    const w = em.world, mgr = w.gen.structs; if (!mgr) return;
    for (const s of mgr.startsNear(c.cx, c.cz)) {
      if (s.type !== 'bastion') continue;
      const L = mgr.layout(s);
      for (const [type, x, y, z] of L.mobs || []) {
        if (x >> 4 !== c.cx || z >> 4 !== c.cz) continue;
        const def = VF.MOBS[type];
        if (!def || !VF.MobKit.spaceFree(w, x, y, z, def)) continue;
        const m = em.spawnMob(type, x + 0.5, y, z + 0.5, Math.random() * TAU, { persistent: true });
        if (m) m.home = [x + 0.5, y, z + 0.5];
      }
    }
  },
};
})(globalThis.VF = globalThis.VF || {});
