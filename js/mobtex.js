// Voxel Frontier - procedural textures for the extra mobs, their drops and spawn eggs (registered before the atlas is built).
// Mob tiles are 16x16 and stretched over each model face; plain white tiles are tinted per mob for colour variants.
(function (VF) {
'use strict';
const T = VF.Textures, { noisy, vary, mul, mix, rect, egg, blob, meat, OUT, HANDLE } = T.paint;
const add = T.add;
const K = [20, 20, 20], W = [250, 250, 250], PINK = [230, 150, 160];

// base skin + optional features
const S = (name, base, fn, amt = 0.06, blot = 0.1) => add(name, p => { noisy(base, amt, blot)(p); if (fn) fn(p); });
// eyes: two w x h rectangles at row y (left eye at x l, right eye at x r); optional white part on the outer side
function eyes(p, y, l, r, col = K, w = 2, h = 2, white) {
  if (white) { rect(p, l - 1, y, l + w - 1, y + h - 1, white); rect(p, r, y, r + w, y + h - 1, white); }
  rect(p, l, y, l + w - 1, y + h - 1, col); rect(p, r, y, r + w - 1, y + h - 1, col);
  if (w >= 2 && h >= 2) { const g = mix(col, W, 0.85); p.set(l, y, g); p.set(r, y, g); } // a glint in each eye (art direction: light from the top left)
}
const spots = (p, col, n, size = 1) => { for (let i = 0; i < n; i++) { const x = p.r.nextInt(16), y = p.r.nextInt(16), c = vary(col, p.r, 0.08); rect(p, x, y, x + size - 1, y + size - 1, c); if (y + size < 16) rect(p, x, y + size, x + size - 1, y + size, mix(c, p.get(x, y + size), 0.55)); } }; // each spot has a soft lower edge
const stripes = (p, col, every, from = 0) => { for (let y = from; y < 16; y++) if (Math.floor(y / every) % 2) for (let x = 0; x < 16; x++) p.set(x, y, vary(col, p.r, 0.06)); };

// ---------------------------------------------------------------- plain tiles
S('mob_white', [245, 245, 245], null, 0.04, 0.06);
S('mob_black', [28, 28, 30], null, 0.08, 0.1);

// ---------------------------------------------------------------- fish & water mobs
const fishEye = (base, y = 5, x = 4) => p => { rect(p, x, y, x + 2, y + 2, W); rect(p, x + 1, y + 1, x + 2, y + 2, K); };
S('mob_cod', [180, 155, 110], p => spots(p, [130, 110, 80], 18));
S('mob_cod_eye', [180, 155, 110], fishEye());
S('mob_cod_fin', [205, 185, 145]);
S('mob_salmon', [160, 75, 70], p => { for (let x = 0; x < 16; x++) for (let y = 0; y < 5; y++) p.set(x, y, vary([95, 110, 105], p.r, 0.08)); spots(p, [60, 70, 70], 10); });
S('mob_salmon_eye', [160, 75, 70], fishEye());
S('mob_salmon_fin', [125, 60, 55]);
S('mob_tfish', [240, 240, 240], null, 0.03, 0.05);
S('mob_tfish_eye', [240, 240, 240], fishEye(null, 5, 6));
S('mob_tfish_stripe', [240, 240, 240], p => { for (let x = 0; x < 16; x++) if (x % 6 < 2) for (let y = 0; y < 16; y++) p.set(x, y, [70, 70, 75]); });
S('mob_puffer', [225, 185, 40], p => { for (let i = 0; i < 14; i++) { const x = p.r.nextInt(15), y = p.r.nextInt(15); p.set(x, y, [245, 235, 200]); p.set(x + 1, y + 1, [150, 120, 40]); } });
S('mob_puffer_face', [225, 185, 40], p => { eyes(p, 4, 2, 12, K, 2, 3); rect(p, 6, 10, 9, 11, [120, 80, 30]); });
S('mob_squid', [50, 75, 100], p => spots(p, [40, 60, 85], 20));
S('mob_squid_eye', [50, 75, 100], p => { eyes(p, 9, 3, 11, K, 2, 2, [230, 230, 230]); });
S('mob_squid_t', [40, 60, 80]);
S('mob_gsquid', [40, 160, 160], p => spots(p, [120, 240, 210], 22));
S('mob_gsquid_eye', [40, 160, 160], p => { eyes(p, 9, 3, 11, [10, 40, 40], 2, 2, [190, 255, 235]); });
S('mob_gsquid_t', [30, 130, 130], p => spots(p, [110, 230, 200], 12));
S('mob_dolphin', [115, 130, 150], p => { for (let y = 11; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([205, 210, 215], p.r, 0.04)); });
S('mob_dolphin_face', [115, 130, 150], p => { eyes(p, 7, 2, 12, K, 2, 2); });
S('mob_turtle_shell', [60, 100, 40], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + (Math.floor(y / 4) % 2) * 2) % 4 === 0 || y % 4 === 0) p.set(x, y, vary([95, 75, 40], p.r, 0.1)); });
S('mob_turtle_skin', [115, 165, 95], p => spots(p, [150, 190, 120], 12));
S('mob_turtle_face', [115, 165, 95], p => { eyes(p, 5, 2, 12, K); rect(p, 5, 11, 10, 11, [70, 110, 60]); });
S('mob_axo', [245, 240, 240], null, 0.03, 0.05);
S('mob_axo_face', [245, 240, 240], p => { eyes(p, 6, 2, 12, K); rect(p, 6, 11, 9, 11, [150, 120, 130]); }, 0.03, 0.05);
S('mob_frog', [235, 235, 230], p => spots(p, [200, 200, 195], 14), 0.04, 0.08);
S('mob_frog_face', [235, 235, 230], p => { rect(p, 6, 12, 9, 12, [120, 120, 110]); }, 0.04, 0.08);
S('mob_frog_eye', [235, 235, 230], p => { rect(p, 3, 3, 12, 12, [250, 250, 240]); rect(p, 6, 6, 9, 9, K); });
S('mob_frog_belly', [250, 245, 225]);
S('mob_tadpole', [70, 55, 40], p => { eyes(p, 5, 3, 11, [15, 10, 5]); });
S('mob_bat', [75, 60, 45], null, 0.1, 0.12);
S('mob_bat_face', [75, 60, 45], p => { eyes(p, 6, 3, 11, K, 2, 1); rect(p, 6, 9, 9, 9, [50, 35, 30]); });
S('mob_bat_wing', [42, 34, 30], p => { for (let x = 0; x < 16; x += 4) for (let y = 0; y < 16; y++) p.set(x, y, [70, 55, 45]); });

// ---------------------------------------------------------------- small land / flying mobs
S('mob_parrot', [245, 245, 245], p => spots(p, [215, 215, 215], 12), 0.04, 0.06);
S('mob_parrot_face', [245, 245, 245], p => { eyes(p, 5, 2, 12, K, 2, 2); }, 0.04, 0.06);
S('mob_parrot_beak', [70, 65, 60]);
S('mob_bee', [235, 190, 50], p => { for (let x = 0; x < 16; x++) if (Math.floor(x / 3) % 2) for (let y = 0; y < 16; y++) p.set(x, y, vary([60, 40, 25], p.r, 0.08)); });
S('mob_bee_face', [235, 190, 50], p => { rect(p, 1, 4, 4, 10, K); rect(p, 11, 4, 14, 10, K); rect(p, 2, 5, 2, 6, [90, 90, 90]); rect(p, 12, 5, 12, 6, [90, 90, 90]); });
S('mob_bee_angry', [235, 190, 50], p => { rect(p, 1, 4, 4, 10, K); rect(p, 11, 4, 14, 10, K); rect(p, 2, 6, 3, 8, [200, 20, 20]); rect(p, 12, 6, 13, 8, [200, 20, 20]); });
S('mob_bee_wing', [215, 230, 245], null, 0.03, 0.05);
S('mob_bee_sting', [190, 190, 190]);
S('mob_fetchling', [95, 190, 250], p => spots(p, [160, 225, 255], 14));
S('mob_fetchling_face', [95, 190, 250], p => { eyes(p, 7, 3, 11, [20, 40, 110], 2, 3); });
S('mob_fetchling_wing', [225, 240, 255], null, 0.03, 0.05);
S('mob_rabbit', [245, 245, 245], p => spots(p, [220, 220, 220], 16), 0.04, 0.06);
S('mob_rabbit_face', [245, 245, 245], p => { eyes(p, 6, 2, 12, K); rect(p, 7, 10, 8, 10, PINK); }, 0.04, 0.06);
S('mob_rabbit_ear', [245, 245, 245], p => rect(p, 4, 2, 11, 15, [240, 190, 195]));
S('mob_fox', [220, 120, 50], p => { for (let y = 12; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([240, 235, 225], p.r, 0.04)); });
S('mob_fox_face', [220, 120, 50], p => { rect(p, 0, 9, 15, 15, [240, 235, 225]); eyes(p, 6, 3, 11, K, 2, 1); });
S('mob_fox_tail', [220, 120, 50], p => { for (let y = 11; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([245, 240, 230], p.r, 0.04)); });
S('mob_fox_snow', [235, 235, 238], p => spots(p, [210, 210, 215], 10));
S('mob_fox_snow_face', [235, 235, 238], p => { eyes(p, 6, 3, 11, K, 2, 1); rect(p, 7, 13, 8, 14, [60, 55, 55]); });
S('mob_wolf', [205, 200, 192], p => spots(p, [175, 170, 160], 20));
S('mob_wolf_mane', [185, 180, 170], p => spots(p, [160, 155, 145], 20));
S('mob_wolf_face', [205, 200, 192], p => { eyes(p, 5, 3, 11, K, 2, 2); });
S('mob_wolf_angry', [205, 200, 192], p => { eyes(p, 5, 3, 11, [190, 20, 20], 2, 2); rect(p, 3, 4, 5, 4, [90, 80, 75]); rect(p, 10, 4, 12, 4, [90, 80, 75]); });
S('mob_wolf_snout', [205, 200, 192], p => { rect(p, 5, 2, 10, 5, [35, 30, 30]); rect(p, 4, 12, 11, 13, [120, 110, 105]); });
S('mob_cat', [245, 245, 245], p => { for (let x = 0; x < 16; x++) if (x % 5 === 0) for (let y = 0; y < 16; y++) p.set(x, y, [205, 205, 205]); }, 0.04, 0.06);
S('mob_cat_face', [245, 245, 245], p => { eyes(p, 5, 3, 11, [70, 170, 60], 2, 2); p.set(4, 5, K); p.set(11, 5, K); rect(p, 7, 9, 8, 9, PINK); }, 0.04, 0.06);
S('mob_ocelot', [230, 190, 90], p => spots(p, [80, 55, 30], 18, 2));
S('mob_ocelot_face', [230, 190, 90], p => { eyes(p, 5, 3, 11, [70, 170, 60], 2, 2); rect(p, 7, 9, 8, 9, PINK); });
S('mob_silverfish', [140, 140, 145], p => { for (let x = 0; x < 16; x += 4) for (let y = 0; y < 16; y++) p.set(x, y, [100, 100, 105]); });
S('mob_warpmite', [70, 40, 100], p => { for (let x = 0; x < 16; x += 4) for (let y = 0; y < 16; y++) p.set(x, y, [45, 25, 70]); });
S('mob_armadillo', [180, 110, 100], p => { for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x++) p.set(x, y, [130, 75, 70]); });
S('mob_arm_skin', [225, 175, 155]);
S('mob_arm_face', [225, 175, 155], p => { eyes(p, 6, 3, 11, K, 2, 2); });

// ---------------------------------------------------------------- big animals
S('mob_panda_w', [235, 235, 230], null, 0.04, 0.06);
S('mob_panda_b', [35, 35, 38], null, 0.08, 0.1);
S('mob_panda_face', [235, 235, 230], p => { rect(p, 2, 5, 5, 9, [35, 35, 38]); rect(p, 10, 5, 13, 9, [35, 35, 38]); p.set(4, 6, W); p.set(11, 6, W); rect(p, 7, 10, 8, 11, K); }, 0.04, 0.06);
S('mob_pbear', [240, 240, 235], null, 0.04, 0.06);
S('mob_pbear_face', [240, 240, 235], p => { eyes(p, 4, 3, 11, K, 2, 2); }, 0.04, 0.06);
S('mob_pbear_snout', [235, 232, 225], p => rect(p, 5, 2, 10, 5, K));
S('mob_goat', [228, 222, 208], p => spots(p, [205, 200, 185], 14));
S('mob_goat_face', [228, 222, 208], p => { eyes(p, 5, 1, 12, [190, 160, 60], 3, 1); rect(p, 6, 12, 9, 15, [200, 195, 180]); });
S('mob_goat_horn', [200, 195, 180], p => { for (let y = 0; y < 16; y += 3) for (let x = 0; x < 16; x++) p.set(x, y, [170, 165, 150]); });
S('mob_llama', [245, 245, 245], p => spots(p, [225, 225, 225], 18), 0.05, 0.08);
S('mob_llama_face', [245, 245, 245], p => { eyes(p, 6, 2, 12, K, 2, 2); rect(p, 6, 12, 9, 13, [90, 80, 75]); }, 0.05, 0.08);
S('mob_horse', [245, 245, 245], p => spots(p, [228, 228, 228], 18), 0.04, 0.06);
S('mob_horse_face', [245, 245, 245], p => { eyes(p, 4, 1, 13, K, 2, 2); rect(p, 6, 12, 7, 13, [60, 50, 45]); rect(p, 9, 12, 10, 13, [60, 50, 45]); }, 0.04, 0.06);
S('mob_horse_mane', [55, 42, 32], null, 0.12, 0.12);
// horse armor plates (white, tinted per material by the model) and donkey / mule saddlebags
S('mob_harmor', [235, 235, 238], p => { for (let x = 0; x < 16; x++) { p.set(x, 0, [175, 175, 180]); p.set(x, 15, [175, 175, 180]); p.set(x, 7, [205, 205, 210]); } for (const x of [3, 12]) for (const y of [3, 11]) p.set(x, y, [255, 255, 255]); }, 0.04, 0.05);
S('mob_hchest', [150, 105, 50], p => { for (let x = 0; x < 16; x++) { p.set(x, 5, [70, 45, 20]); p.set(x, 0, [90, 60, 25]); p.set(x, 15, [90, 60, 25]); } rect(p, 7, 4, 8, 7, [200, 200, 205]); }, 0.06, 0.1);
S('mob_saddle', [120, 66, 32], p => { for (let x = 0; x < 16; x++) { p.set(x, 0, [80, 45, 20]); p.set(x, 15, [80, 45, 20]); } }, 0.06, 0.1);
S('mob_horse_hoof', [70, 60, 50]);
// horse coats (variant 0-4): black & white, white, brown & white, black, brown. Each has a body, eye (skull sides),
// nose (snout front) and mane tile; pintos are white with irregular patches.
const patches = (p, col, n) => { for (let i = 0; i < n; i++) { const cx = p.r.nextInt(16), cy = p.r.nextInt(16), r = 2 + p.r.nextInt(3);
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (x >= 0 && y >= 0 && x < 16 && y < 16 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r + p.r.nextInt(3)) p.set(x, y, vary(col, p.r, 0.06)); } };
const HW = [238, 236, 230], HB = [32, 30, 32], HN = [112, 70, 40];
[[HW, HB, HB], [HW, null, [205, 203, 196]], [HW, HN, [70, 44, 26]], [HB, null, [18, 17, 18]], [HN, null, [48, 30, 18]]].forEach(([base, patch, mane], i) => {
  const coat = p => { if (patch) patches(p, patch, 4); };
  const eyeCol = base === HB ? [95, 70, 45] : [25, 18, 14];
  S('mob_horse_v' + i, base, coat, 0.05, 0.08);
  S('mob_horse_v' + i + '_eye', base, p => { coat(p); rect(p, 5, 4, 8, 7, eyeCol); p.set(6, 5, [220, 220, 220]); }, 0.05, 0.08);
  S('mob_horse_v' + i + '_nose', base === HB ? [45, 42, 44] : base, p => { rect(p, 3, 6, 5, 9, [20, 16, 14]); rect(p, 10, 6, 12, 9, [20, 16, 14]); rect(p, 4, 13, 11, 13, [40, 32, 28]); }, 0.05, 0.08);
  S('mob_horse_v' + i + '_mane', mane, p => { for (let x = 0; x < 16; x += 2) for (let y = 0; y < 16; y++) if (p.r.nextInt(3) === 0) p.set(x, y, vary(mane, p.r, 0.2)); }, 0.12, 0.12);
});
// eye and nose tiles for the other horse-like mobs
for (const [n, base, eye, nose] of [['donkey', [130, 115, 100], [25, 18, 14], [185, 175, 165]], ['mule', [92, 62, 42], [20, 14, 10], [60, 40, 30]],
  ['zhorse', [75, 115, 72], [20, 35, 20], [50, 70, 45]], ['shorse', [212, 212, 202], [40, 40, 40], [60, 60, 55]]]) {
  S('mob_' + n + '_eye', base, p => rect(p, 5, 4, 8, 7, eye));
  S('mob_' + n + '_nose', nose, p => { rect(p, 3, 6, 5, 9, [25, 20, 18]); rect(p, 10, 6, 12, 9, [25, 20, 18]); });
}
S('mob_donkey', [130, 115, 100], p => spots(p, [110, 95, 85], 16));
S('mob_donkey_face', [130, 115, 100], p => { eyes(p, 4, 1, 13, K, 2, 2); rect(p, 4, 10, 11, 15, [185, 175, 165]); });
S('mob_mule', [92, 62, 42], p => spots(p, [75, 50, 35], 16));
S('mob_mule_face', [92, 62, 42], p => { eyes(p, 4, 1, 13, K, 2, 2); rect(p, 4, 11, 11, 15, [60, 40, 30]); });
S('mob_zhorse', [75, 115, 72], p => spots(p, [55, 85, 50], 18, 2));
S('mob_zhorse_face', [75, 115, 72], p => { eyes(p, 4, 1, 13, [20, 35, 20], 2, 2); rect(p, 3, 11, 12, 13, [50, 70, 45]); });
S('mob_shorse', [212, 212, 202], p => { for (let y = 1; y < 16; y += 3) for (let x = 0; x < 16; x++) p.set(x, y, [60, 60, 55]); });
S('mob_shorse_face', [212, 212, 202], p => { rect(p, 1, 3, 3, 6, [40, 40, 40]); rect(p, 12, 3, 14, 6, [40, 40, 40]); for (let x = 3; x <= 12; x++) p.set(x, 13, x % 2 ? [60, 60, 60] : W); });
S('mob_camel', [215, 175, 110], p => spots(p, [195, 155, 95], 18));
S('mob_camel_face', [215, 175, 110], p => { eyes(p, 4, 2, 12, K, 2, 2); rect(p, 5, 12, 10, 12, [150, 115, 70]); });
S('mob_camel_husk', [160, 142, 108], p => { spots(p, [124, 108, 82], 22, 2); // dried, patchy hide with cracks and a little bone showing
  for (const [x, y] of [[3, 5], [11, 9], [6, 13]]) { p.set(x, y, [70, 60, 46]); p.set(x + 1, y + 1, [70, 60, 46]); p.set(x + 2, y + 1, [70, 60, 46]); }
  rect(p, 12, 2, 13, 3, [214, 206, 182]); rect(p, 2, 10, 2, 11, [214, 206, 182]); });
S('mob_camel_husk_face', [160, 142, 108], p => { rect(p, 3, 1, 6, 4, [52, 44, 34]); rect(p, 10, 1, 13, 4, [52, 44, 34]); // sunken sockets, a faint glint
  p.set(4, 2, [150, 190, 120]); p.set(11, 2, [150, 190, 120]); rect(p, 5, 12, 10, 13, [90, 74, 56]); for (let x = 5; x <= 10; x += 2) p.set(x, 13, [214, 206, 182]); });
S('mob_snuffler', [140, 50, 40], p => { spots(p, [110, 35, 30], 16); for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([80, 135, 65], p.r, 0.12)); });
S('mob_snuffler_moss', [80, 135, 65], p => spots(p, [60, 105, 50], 30));
S('mob_snuffler_face', [140, 50, 40], p => { eyes(p, 5, 2, 12, [40, 160, 140], 2, 2); });
S('mob_snuffler_nose', [205, 150, 60], p => rect(p, 4, 10, 11, 15, [120, 80, 40]));
S('mob_moosh', [165, 30, 25], p => { const n = p.vnoise(3); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (n[y * 16 + x] > 0.64) p.set(x, y, vary([225, 225, 220], p.r, 0.04)); });
S('mob_moosh_face', [165, 30, 25], p => { rect(p, 6, 0, 9, 9, [225, 225, 220]); eyes(p, 5, 2, 12, K, 2, 2, W); });
S('mob_mush', [200, 30, 30], p => { for (let i = 0; i < 7; i++) { const x = p.r.nextInt(14), y = p.r.nextInt(14); rect(p, x, y, x + 1, y + 1, [240, 235, 225]); } });
S('mob_mush_brown', [150, 110, 80], p => spots(p, [125, 90, 65], 12));

// ---------------------------------------------------------------- villagers & sentinels
S('mob_vskin', [190, 140, 110]);
S('mob_vface', [190, 140, 110], p => { rect(p, 2, 4, 13, 4, [70, 45, 30]); eyes(p, 5, 3, 11, [40, 130, 50], 2, 2, W); });
S('mob_robe', [240, 240, 240], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (y % 5 === 0) p.set(x, y, [205, 205, 205]); }, 0.05, 0.08);
// villager work clothes (villagers.js / mobtypes.js outfits); grey-white tiles are tinted per profession
S('mob_vp_apron', [235, 235, 235], p => { for (let i = 0; i < 16; i++) { p.set(i, 0, [200, 200, 200]); p.set(0, i, [200, 200, 200]); p.set(15, i, [200, 200, 200]); } rect(p, 4, 9, 11, 12, [215, 215, 215]); for (let x = 4; x <= 11; x++) p.set(x, 9, [190, 190, 190]); }, 0.04, 0.06);
S('mob_vp_bloody', [240, 240, 236], p => { for (let k = 0; k < 9; k++) { const x = p.r.nextInt(14), y = 2 + p.r.nextInt(13); rect(p, x, y, x + p.r.nextInt(2), y + p.r.nextInt(2), vary([160, 25, 25], p.r, 0.15)); } for (let i = 0; i < 16; i++) p.set(i, 0, [205, 205, 200]); }, 0.03, 0.05);
S('mob_vp_leather', [200, 200, 200], p => { for (let i = 0; i < 16; i++) { p.set(i, 0, [150, 150, 150]); p.set(i, 15, [150, 150, 150]); p.set(3, i, [165, 165, 165]); p.set(12, i, [165, 165, 165]); } for (const y of [5, 11]) for (let x = 3; x <= 12; x++) p.set(x, y, [235, 235, 235]); }, 0.08, 0.15);
S('mob_vp_mask', [70, 72, 78], p => { rect(p, 2, 2, 13, 3, [20, 30, 45]); for (let i = 0; i < 16; i++) { p.set(i, 0, [45, 45, 50]); p.set(i, 15, [45, 45, 50]); } rect(p, 6, 9, 9, 13, [55, 57, 62]); }, 0.04, 0.06);
S('mob_vp_straw', [215, 185, 100], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + (y >> 1)) % 4 === 0) p.set(x, y, [180, 150, 70]); }, 0.06, 0.08);
S('mob_vp_book', [150, 30, 30], p => { for (let i = 0; i < 16; i++) { p.set(i, 7, [230, 190, 70]); p.set(i, 8, [235, 230, 210]); } rect(p, 6, 3, 9, 5, [230, 190, 70]); }, 0.04, 0.06);
S('mob_vp_cleric', [120, 50, 140], p => { for (let y = 0; y < 16; y++) { p.set(7, y, [235, 195, 70]); p.set(8, y, [235, 195, 70]); } for (let x = 0; x < 16; x++) { p.set(x, 15, [235, 195, 70]); p.set(x, 0, [90, 35, 105]); } }, 0.05, 0.08);
S('mob_vp_wool', [225, 215, 195], p => { for (let k = 0; k < 40; k++) p.set(p.r.nextInt(16), p.r.nextInt(16), [200, 188, 165]); }, 0.08, 0.2);
S('mob_vp_coat', [210, 210, 210], p => { for (let y = 0; y < 16; y++) { p.set(7, y, [150, 150, 150]); if (y % 4 === 2) p.set(6, y, [90, 90, 90]); } }, 0.05, 0.08);
S('mob_vp_feather', [245, 245, 245], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (y > 11) p.set(x, y, [200, 60, 40]); });
S('mob_isentinel', [205, 200, 190], p => { spots(p, [175, 170, 160], 22); for (let i = 0; i < 3; i++) { const x = p.r.nextInt(16); for (let y = 0; y < 16; y++) if (p.r.chance(0.7)) p.set(x + (y % 3 === 0 ? 1 : 0), y, vary([70, 125, 50], p.r, 0.12)); } });
S('mob_isentinel_face', [205, 200, 190], p => { rect(p, 2, 3, 13, 4, [150, 145, 135]); eyes(p, 5, 3, 11, [170, 30, 25], 2, 2); });
S('mob_isentinel_nose', [190, 185, 175]);
S('mob_snow', [245, 250, 255], null, 0.03, 0.05);
S('mob_snow_face', [245, 250, 255], p => { eyes(p, 5, 3, 11, K, 2, 2); for (const [x, y] of [[4, 10], [6, 11], [8, 11], [10, 11], [12, 10]]) p.set(x, y, K); }, 0.03, 0.05);
S('mob_stick', HANDLE, null, 0.08, 0.1);
const pumpkinFace = p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x % 4 === 0 ? [180, 95, 15] : [220, 125, 25], p.r, 0.05));
  const D = [60, 30, 5]; rect(p, 3, 4, 5, 6, D); rect(p, 10, 4, 12, 6, D); rect(p, 3, 10, 12, 11, D); rect(p, 5, 12, 10, 12, D); rect(p, 6, 9, 9, 9, D); };
add('mob_pumpkin_face', pumpkinFace);
add('carved_pumpkin_face', pumpkinFace);

// ---------------------------------------------------------------- undead & illagers
S('mob_husk', [175, 155, 110]);
S('mob_husk_face', [175, 155, 110], p => { eyes(p, 6, 3, 10, [60, 45, 30], 3, 2); rect(p, 5, 11, 10, 11, [120, 100, 70]); });
S('mob_husk_shirt', [125, 105, 75], p => spots(p, [100, 85, 60], 14));
S('mob_husk_pants', [90, 78, 58]);
S('mob_drowned', [80, 150, 140], p => spots(p, [60, 120, 110], 16));
S('mob_drowned_face', [80, 150, 140], p => { eyes(p, 6, 3, 10, [140, 255, 240], 3, 2); rect(p, 5, 11, 10, 11, [50, 90, 85]); });
S('mob_drowned_shirt', [70, 115, 95], p => { for (let i = 0; i < 6; i++) { const x = p.r.nextInt(16); for (let y = 10; y < 16; y++) p.set(x, y, [80, 150, 140]); } });
S('mob_drowned_pants', [60, 85, 95]);
S('mob_zv_skin', [100, 150, 90]);
S('mob_zv_face', [100, 150, 90], p => { rect(p, 2, 4, 13, 4, [50, 80, 45]); eyes(p, 5, 3, 11, [160, 30, 30], 2, 2); });
S('mob_stray', [190, 205, 210], null, 0.06, 0.12);
S('mob_stray_face', [190, 205, 210], p => { rect(p, 3, 5, 6, 8, [40, 45, 50]); rect(p, 9, 5, 12, 8, [40, 45, 50]); for (let x = 4; x <= 11; x++) p.set(x, 12, x % 2 ? [60, 60, 60] : [230, 235, 240]); });
S('mob_stray_cloth', [130, 150, 155], p => { for (let i = 0; i < 5; i++) { const x = p.r.nextInt(16); for (let y = 11; y < 16; y++) p.set(x, y, [190, 205, 210]); } });
S('mob_bogbones', [150, 160, 110], p => spots(p, [95, 120, 65], 22));
S('mob_bogbones_face', [150, 160, 110], p => { rect(p, 3, 5, 6, 8, [35, 45, 30]); rect(p, 9, 5, 12, 8, [35, 45, 30]); for (let x = 4; x <= 11; x++) p.set(x, 12, x % 2 ? [50, 60, 40] : [200, 205, 170]); });
S('mob_cspider', [30, 62, 72], p => spots(p, [20, 40, 50], 25));
S('mob_cspider_face', [30, 62, 72], p => { for (const [x, y] of [[3, 5], [12, 5], [5, 6], [10, 6], [6, 4], [9, 4], [4, 8], [11, 8]]) { p.set(x, y, [220, 20, 20]); p.set(x + 1, y, [160, 10, 10]); } });
S('mob_cspider_leg', [25, 50, 58]);
S('mob_slime', [110, 190, 90], p => spots(p, [140, 215, 120], 14), 0.04, 0.08);
S('mob_slime_face', [110, 190, 90], p => { eyes(p, 4, 3, 10, [30, 70, 25], 3, 3); rect(p, 9, 10, 10, 11, [30, 70, 25]); }, 0.04, 0.08);
S('mob_farwalker', [25, 22, 30], null, 0.1, 0.1);
S('mob_farwalker_face', [25, 22, 30], p => { rect(p, 1, 9, 5, 10, [215, 110, 255]); rect(p, 10, 9, 14, 10, [215, 110, 255]); rect(p, 2, 9, 3, 10, [250, 200, 255]); rect(p, 12, 9, 13, 10, [250, 200, 255]); }, 0.1, 0.1);
S('mob_witch_robe', [70, 40, 82], p => spots(p, [50, 70, 40], 10));
S('mob_witch_face', [190, 140, 110], p => { eyes(p, 5, 3, 11, [60, 150, 50], 2, 2, W); rect(p, 9, 11, 9, 11, [70, 120, 50]); });
S('mob_witch_hat', [45, 38, 50], p => { for (let x = 0; x < 16; x++) { p.set(x, 13, [80, 140, 60]); p.set(x, 14, [80, 140, 60]); } });
S('mob_phantom', [62, 78, 125], p => spots(p, [90, 110, 160], 16));
S('mob_phantom_face', [62, 78, 125], p => { eyes(p, 6, 1, 11, [150, 255, 110], 4, 2); });
S('mob_phantom_wing', [80, 95, 140], p => { for (let x = 0; x < 16; x += 5) for (let y = 0; y < 16; y++) p.set(x, y, [50, 60, 95]); });
S('mob_ill_skin', [140, 148, 145]);
S('mob_ill_face', [140, 148, 145], p => { rect(p, 2, 4, 13, 5, [40, 40, 45]); eyes(p, 6, 3, 11, [40, 90, 100], 2, 1, W); });
S('mob_pill', [72, 58, 52], p => { for (let x = 0; x < 16; x++) p.set(x, 8, [40, 35, 30]); spots(p, [90, 75, 65], 12); });
S('mob_vind', [55, 60, 70], p => { for (let x = 6; x < 10; x++) for (let y = 0; y < 16; y++) p.set(x, y, [35, 38, 45]); });
S('mob_conjurer', [30, 30, 34], p => { for (let y = 0; y < 16; y++) { p.set(7, y, [200, 160, 40]); p.set(8, y, [200, 160, 40]); } for (let x = 0; x < 16; x++) p.set(x, 15, [200, 160, 40]); });
S('mob_hexling', [140, 160, 190], p => spots(p, [170, 190, 215], 12));
S('mob_hexling_face', [140, 160, 190], p => { eyes(p, 6, 3, 11, [40, 60, 90], 2, 2); rect(p, 6, 11, 9, 11, [60, 70, 90]); });
S('mob_hexling_wing', [225, 235, 245], null, 0.03, 0.05);
S('mob_siegebeast', [95, 90, 85], p => spots(p, [75, 70, 65], 26));
S('mob_siegebeast_face', [95, 90, 85], p => { eyes(p, 5, 2, 12, [230, 200, 60], 2, 2); rect(p, 3, 11, 12, 12, [45, 40, 38]); });
S('mob_siegebeast_horn', [190, 182, 168]);

// ---------------------------------------------------------------- guardians, deepwatcher, gustling, barkstalker
S('mob_guardian', [92, 150, 132], p => { for (let i = 0; i < 16; i += 4) for (let j = 0; j < 16; j++) { p.set(i, j, [70, 115, 105]); p.set(j, i, [70, 115, 105]); } });
S('mob_guardian_eye', [92, 150, 132], p => { rect(p, 4, 4, 11, 11, W); rect(p, 6, 6, 9, 9, [230, 120, 40]); rect(p, 7, 7, 8, 8, K); });
S('mob_guardian_spike', [235, 140, 70]);
S('mob_elder', [205, 202, 185], p => { for (let i = 0; i < 16; i += 4) for (let j = 0; j < 16; j++) { p.set(i, j, [165, 160, 150]); p.set(j, i, [165, 160, 150]); } });
S('mob_elder_eye', [205, 202, 185], p => { rect(p, 4, 4, 11, 11, W); rect(p, 6, 6, 9, 9, [140, 100, 160]); rect(p, 7, 7, 8, 8, K); });
S('mob_elder_spike', [185, 125, 115]);
S('mob_deepwatcher', [15, 48, 58], p => spots(p, [25, 70, 80], 24));
S('mob_deepwatcher_chest', [15, 48, 58], p => { for (let y = 3; y < 13; y++) for (let x = 4; x < 12; x++) if ((x + y) % 3 === 0) p.set(x, y, vary([60, 220, 230], p.r, 0.1)); });
S('mob_deepwatcher_face', [15, 48, 58], p => { rect(p, 3, 10, 12, 14, [5, 20, 25]); for (let x = 4; x <= 11; x += 2) p.set(x, 10, [190, 210, 200]); });
S('mob_deepwatcher_horn', [40, 120, 128], p => spots(p, [90, 230, 230], 8));
S('mob_gustling', [150, 180, 230], p => spots(p, [190, 210, 250], 14));
S('mob_gustling_face', [150, 180, 230], p => { eyes(p, 6, 3, 10, [240, 250, 255], 3, 2); });
S('mob_gust_rod', [195, 210, 250]);
S('mob_gustling_wind', [210, 225, 255], p => { for (let y = 0; y < 16; y += 3) for (let x = 0; x < 16; x++) p.set((x + y) % 16, y, [235, 240, 255]); }, 0.03, 0.05);
S('mob_barkstalker', [78, 64, 50], p => { for (let x = 0; x < 16; x += 3) for (let y = 0; y < 16; y++) if (p.r.chance(0.7)) p.set(x, y, [55, 45, 35]); });
S('mob_barkstalker_face', [78, 64, 50], p => { eyes(p, 5, 3, 10, [255, 140, 40], 3, 2); });
S('mob_spit', [235, 235, 225]);
S('mob_fang', [115, 105, 85], p => { for (let x = 0; x < 16; x += 3) for (let y = 0; y < 4; y++) p.set(x, y, [235, 230, 215]); });

// ---------------------------------------------------------------- item icons
function fishIcon(body, belly, fin, eyeCol = K) {
  return p => {
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const u = (x + y - 15) / 2, v = (x - y) / 2; // rotated 45 degrees: u along the body
      if ((u / 6.2) ** 2 + (v / 2.6) ** 2 < 1) p.set(x, y, vary(v > 0.8 ? belly : body, p.r, 0.06));
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) { p.set(1 + j, 12 + i - j - 1, fin); p.set(2 + i, 14 - j, fin); }
    p.set(11, 4, W); p.set(12, 4, eyeCol);
    p.outline(OUT);
  };
}
function dust(col) { return p => { p.clear(); for (let i = 0; i < 60; i++) { const a = p.r.next() * 6.28, d = Math.sqrt(p.r.next()) * 5; p.set(Math.round(7.5 + Math.cos(a) * d), Math.round(9 + Math.sin(a) * d * 0.7), vary(col, p.r, 0.2)); } }; }
function disc(col, hi, r = 4.5) {
  return p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < r) p.set(x, y, vary(d < r - 1.5 && x < 7 && y < 7 ? hi : col, p.r, 0.06)); } p.outline(OUT); };
}
function bottle(fill) {
  return p => {
    p.clear();
    const G = [205, 225, 235];
    for (let y = 6; y < 15; y++) for (let x = 4; x < 12; x++) { const d = Math.hypot(x - 7.5, (y - 10.5) * 0.95); if (d < 4.2) p.set(x, y, fill && y > 8 ? vary(fill, p.r, 0.06) : d > 3.2 ? G : [235, 245, 250], fill && y > 8 ? 255 : (d > 3.2 ? 255 : 120)); }
    rect(p, 6, 2, 9, 5, G); rect(p, 6, 1, 9, 1, [140, 100, 60]);
    p.outline(OUT);
  };
}
function bowl(fill) {
  return p => {
    p.clear();
    for (let y = 7; y < 13; y++) for (let x = 2; x < 14; x++) if (Math.hypot((x - 7.5) / 6, (y - 7) / 5.5) < 1) p.set(x, y, vary(HANDLE, p.r, 0.08));
    if (fill) rect(p, 3, 7, 12, 8, fill);
    p.outline(OUT);
  };
}
const ICONS = {
  cod: fishIcon([175, 150, 105], [215, 200, 160], [150, 125, 85]), cooked_cod: fishIcon([200, 165, 110], [225, 205, 160], [170, 135, 90]),
  salmon: fishIcon([165, 70, 65], [200, 110, 95], [110, 120, 115]), cooked_salmon: fishIcon([200, 110, 70], [220, 150, 110], [150, 90, 60]),
  tropical_fish: fishIcon([240, 130, 40], [250, 245, 235], [250, 245, 235]), pufferfish: p => { disc([225, 185, 40], [245, 215, 90], 5)(p); p.set(10, 6, K); p.set(5, 6, K); for (const [x, y] of [[7, 1], [1, 8], [14, 8], [7, 14], [3, 3], [12, 3]]) p.set(x, y, [240, 230, 200]); },
  rabbit: meat([230, 155, 150], [245, 205, 200]), cooked_rabbit: meat([190, 125, 80], [215, 170, 120]),
  rabbit_hide: p => { p.clear(); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (!((x === 3 || x === 12) && (y === 3 || y === 12))) p.set(x, y, vary([200, 165, 120], p.r, 0.1)); p.outline(OUT); },
  rabbit_foot: p => { p.clear(); rect(p, 5, 3, 9, 11, [205, 175, 135]); rect(p, 4, 10, 10, 13, [215, 185, 145]); rect(p, 6, 2, 8, 3, [160, 130, 95]); p.outline(OUT); },
  ink_sac: blob([35, 35, 45], 4.5), glow_ink_sac: blob([60, 200, 190], 4.5, [190, 255, 240]),
  slime_ball: blob([110, 195, 90], 4.2, [160, 230, 140]), warp_pearl: disc([25, 95, 85], [80, 190, 160]),
  phantom_membrane: p => { p.clear(); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) if (Math.abs(x - y) < 5) p.set(x, y, vary([195, 190, 175], p.r, 0.08)); p.outline(OUT); },
  tidestone_shard: p => { p.clear(); for (let i = 0; i < 10; i++) for (let j = -1; j <= 1; j++) p.set(3 + i + j, 12 - i, vary([100, 170, 155], p.r, 0.1)); p.outline(OUT); },
  tidestone_crystals: p => { p.clear(); for (let i = 0; i < 9; i++) { const x = 3 + p.r.nextInt(10), y = 3 + p.r.nextInt(10); rect(p, x, y, x + 1, y + 1, vary([215, 235, 225], p.r, 0.05)); } p.outline(OUT); },
  glass_bottle: bottle(null), splash_potion: bottle([235, 235, 235]),
  lightstone_dust: dust([240, 200, 90]), sugar: dust([245, 245, 245]),
  lifeward_totem: p => { p.clear(); rect(p, 5, 2, 10, 6, [235, 195, 60]); rect(p, 6, 7, 9, 13, [225, 180, 50]); rect(p, 3, 8, 12, 9, [225, 180, 50]); p.set(6, 4, [40, 160, 60]); p.set(9, 4, [40, 160, 60]); p.outline(OUT); },
  snowball: disc([245, 250, 255], [255, 255, 255], 4.5),
  armadillo_scute: p => { p.clear(); for (let y = 4; y < 12; y++) for (let x = 3; x < 13; x++) if (Math.hypot((x - 7.5) / 5, (y - 8) / 4) < 1) p.set(x, y, vary(y % 3 ? [190, 120, 110] : [150, 90, 85], p.r, 0.06)); p.outline(OUT); },
  wind_charge: p => { p.clear(); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) { const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy); if (r < 5.5) { const a = Math.atan2(dy, dx) + r * 0.7; p.set(x, y, vary(Math.sin(a * 2) > 0.2 ? [225, 235, 255] : [165, 185, 235], p.r, 0.05)); } } p.outline(OUT); },
  gust_rod: p => { p.clear(); for (let i = 0; i < 11; i++) { p.set(3 + i, 13 - i, [200, 215, 250]); p.set(4 + i, 13 - i, [150, 170, 220]); } p.outline(OUT); },
  bowl: bowl(null), mushroom_stew: bowl([150, 105, 70]),
};
for (const [k, fn] of Object.entries(ICONS)) add(k, fn);

// spawn eggs (classic egg colours)
const EGG = {
  cod: [0xC1A76A, 0xE5C48B], salmon: [0xA00F10, 0x0E8474], tropical_fish: [0xEF6915, 0xFFF9EF], pufferfish: [0xF6B201, 0x37C3F2],
  squid: [0x223B4D, 0x708899], glow_squid: [0x095656, 0x85F1BC], dolphin: [0x223B4D, 0xF9F9F9], turtle: [0xE7E7E7, 0x00AFAF],
  axolotl: [0xFBC1E3, 0xA62D74], frog: [0xD07444, 0xFFC77C], tadpole: [0x6D533D, 0x160A00], bat: [0x4C3E30, 0x0F0F0F],
  parrot: [0x0DA70B, 0xFF0000], bee: [0xEDC343, 0x43241B], fetchling: [0x00DAFF, 0x00ADFF], rabbit: [0x995F40, 0x734831],
  fox: [0xD5B69F, 0xCC6920], wolf: [0xD7D3D3, 0xCEAF96], cat: [0xEFC88E, 0x957256], ocelot: [0xEFDE7D, 0x564434],
  panda: [0xE7E7E7, 0x1B1B22], polar_bear: [0xEEEEDE, 0xD5D6CD], goat: [0xA5947C, 0x55493E], llama: [0xC09E7D, 0x995F40],
  trader_llama: [0xEAA430, 0x456296], horse: [0xC09E7D, 0xEEE500], donkey: [0x534539, 0x867566], mule: [0x1B0200, 0x51331D],
  skeleton_horse: [0x68684F, 0xE5E5D8], zombie_horse: [0x315234, 0x97C284], camel: [0xFCC369, 0xCB9337], snuffler: [0x871E09, 0x23A275],
  armadillo: [0xAD716D, 0x824848], fungal_cow: [0xA00F10, 0xB7B7B7], villager: [0x563C33, 0xBD8B72], wandering_trader: [0x456296, 0xEAA430],
  iron_sentinel: [0xDBCDC1, 0x74A332], snow_sentinel: [0xD9F2F2, 0x81A4A4], husk: [0x797061, 0xE6CC94], drowned: [0x8FF1D7, 0x799C65],
  zombie_villager: [0x563C33, 0x799C65], stray: [0x617677, 0xDDEAEA], bogbones: [0x8A9C72, 0x314D1B], cave_spider: [0x0C424E, 0xA80E0E],
  silverfish: [0x6E6E6E, 0x303030], slime: [0x51A03E, 0x7EBF6E], farwalker: [0x161616, 0x000000], witch: [0x340000, 0x51A03E],
  phantom: [0x43518A, 0x88FF00], marauder: [0x532F36, 0x959B9B], hatchetman: [0x959B9B, 0x275E61], conjurer: [0x959B9B, 0x1E1C1A],
  hexling: [0x7A90A4, 0xE8EDF1], siegebeast: [0x757470, 0x5B5049], guardian: [0x5A8272, 0xF17D30], elder_guardian: [0xCECCBA, 0x747693],
  deepwatcher: [0x0F4649, 0x39D6E0], gustling: [0xAF94DF, 0x9166DF], barkstalker: [0x5F5F5F, 0xFC7812], warpmite: [0x161616, 0x6E6E6E],
};
const rgb = h => [h >> 16 & 255, h >> 8 & 255, h & 255];
for (const [m, [a, b]] of Object.entries(EGG)) add(m + '_spawn_egg', egg(rgb(a), rgb(b)));
VF.EXTRA_MOB_EGGS = Object.keys(EGG);
add('camel_husk_spawn_egg', egg(rgb(0x9A8A6A), rgb(0x4F6B3A))); // appended item (not part of EXTRA_MOB_EGGS) // the item list appends one spawn egg per entry, in this order
})(globalThis.VF = globalThis.VF || {});
