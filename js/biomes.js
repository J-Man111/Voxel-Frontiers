// Voxel Frontier - biome definitions and climate -> biome selection (modelled on the 1.18+ multi-noise table).
(function (VF) {
'use strict';

const hex = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

// trees: [type, weight]; treeCount: avg attempts per chunk; grass: grass attempts; flowers: list
const DEFS = [
  ['ocean',              { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, ocean: true, floor: 'sand' }],
  ['deep_ocean',         { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, ocean: true, floor: 'gravel' }],
  ['warm_ocean',         { grass: 0x8EB971, foliage: 0x71A74D, water: 0x43D5EE, ocean: true, floor: 'sand' }],
  ['lukewarm_ocean',     { grass: 0x8EB971, foliage: 0x71A74D, water: 0x45ADF2, ocean: true, floor: 'sand' }],
  ['deep_lukewarm_ocean',{ grass: 0x8EB971, foliage: 0x71A74D, water: 0x45ADF2, ocean: true, floor: 'sand' }],
  ['cold_ocean',         { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3D57D6, ocean: true, floor: 'gravel' }],
  ['deep_cold_ocean',    { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3D57D6, ocean: true, floor: 'gravel' }],
  ['frozen_ocean',       { grass: 0x80B497, foliage: 0x60A17B, water: 0x3938C9, ocean: true, floor: 'gravel', snow: true, freezeWater: true }],
  ['deep_frozen_ocean',  { grass: 0x80B497, foliage: 0x60A17B, water: 0x3938C9, ocean: true, floor: 'gravel', snow: true, freezeWater: true }],
  ['river',              { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, river: true, floor: 'sand', canes: 4 }],
  ['frozen_river',       { grass: 0x80B497, foliage: 0x60A17B, water: 0x3938C9, river: true, floor: 'gravel', snow: true, freezeWater: true }],
  ['beach',              { grass: 0x91BD59, foliage: 0x77AB2F, water: 0x3F76E4, top: 'sand', filler: 'sand', under: 'sandstone', canes: 3 }],
  ['snowy_beach',        { grass: 0x80B497, foliage: 0x60A17B, water: 0x3D57D6, top: 'sand', filler: 'sand', snow: true }],
  ['stony_shore',        { grass: 0x8AB689, foliage: 0x6DA36B, water: 0x3F76E4, top: 'stone', filler: 'stone' }],
  ['plains',             { grass: 0x91BD59, foliage: 0x77AB2F, water: 0x3F76E4, trees: [['oak', 9], ['fancy_oak', 1]], treeCount: 0.06, grassCount: 24, flowers: ['dandelion', 'poppy', 'oxeye_daisy', 'azure_bluet', 'cornflower'], flowerCount: 3, pumpkins: true, canes: 2 }],
  ['flower_forest',      { grass: 0x79C05A, foliage: 0x59AE30, water: 0x3F76E4, trees: [['oak', 6], ['birch', 3], ['fancy_oak', 1]], treeCount: 5, grassCount: 6, flowers: ['dandelion', 'poppy', 'allium', 'azure_bluet', 'oxeye_daisy', 'cornflower', 'blue_orchid'], flowerCount: 20 }],
  ['forest',             { grass: 0x79C05A, foliage: 0x59AE30, water: 0x3F76E4, trees: [['oak', 8], ['birch', 2], ['fancy_oak', 1]], treeCount: 10, grassCount: 6, flowers: ['dandelion', 'poppy'], flowerCount: 2, pumpkins: true, canes: 2 }],
  ['birch_forest',       { grass: 0x88BB67, foliage: 0x6BA941, water: 0x3F76E4, trees: [['birch', 1]], treeCount: 10, grassCount: 6, flowers: ['dandelion', 'poppy', 'allium'], flowerCount: 2 }],
  ['dark_forest',        { grass: 0x507A32, foliage: 0x4A8A24, water: 0x3F76E4, trees: [['dark_oak', 10], ['oak', 1], ['birch', 1]], treeCount: 16, grassCount: 4, mushrooms: 2, flowers: ['poppy'], flowerCount: 1 }],
  ['taiga',              { grass: 0x86B783, foliage: 0x68A464, water: 0x3F76E4, trees: [['spruce', 2], ['pine', 1]], treeCount: 10, grassCount: 6, ferns: true, mushrooms: 1, pumpkins: true, canes: 2 }],
  ['old_growth_taiga',   { grass: 0x86B783, foliage: 0x68A464, water: 0x3F76E4, trees: [['mega_spruce', 3], ['spruce', 2]], treeCount: 10, grassCount: 6, ferns: true, mushrooms: 3, top: 'podzol', podzol: true }],
  ['snowy_taiga',        { grass: 0x80B497, foliage: 0x60A17B, water: 0x3D57D6, trees: [['spruce', 2], ['pine', 1]], treeCount: 6, grassCount: 3, ferns: true, snow: true }],
  ['snowy_plains',       { grass: 0x80B497, foliage: 0x60A17B, water: 0x3D57D6, trees: [['spruce', 1]], treeCount: 0.08, grassCount: 2, snow: true, freezeWater: true }],
  ['desert',             { grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, top: 'sand', filler: 'sand', under: 'sandstone', cactus: 2, deadBush: 2, canes: 3, dry: true }],
  ['savanna',            { grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, trees: [['acacia', 4], ['oak', 1]], treeCount: 1.2, grassCount: 30, flowers: ['dandelion'], flowerCount: 1, dry: true }],
  ['jungle',             { grass: 0x59C93C, foliage: 0x30BB0B, water: 0x3F76E4, trees: [['mega_jungle', 2], ['jungle', 4], ['jungle_bush', 5], ['fancy_oak', 1]], treeCount: 24, grassCount: 20, ferns: true, melons: true, canes: 2 }],
  ['sparse_jungle',      { grass: 0x64C73F, foliage: 0x3EB80F, water: 0x3F76E4, trees: [['jungle', 3], ['jungle_bush', 2]], treeCount: 2, grassCount: 15, ferns: true, melons: true }],
  ['swamp',              { grass: 0x6A7039, foliage: 0x6A7039, water: 0x617B64, trees: [['swamp_oak', 1]], treeCount: 2, grassCount: 5, mushrooms: 2, lilies: true, flowers: ['blue_orchid'], flowerCount: 1, canes: 6 }],
  ['badlands',           { grass: 0x90814D, foliage: 0x9E814D, water: 0x3F76E4, top: 'red_sand', filler: 'red_sand', badlands: true, deadBush: 3, cactus: 0.3, dry: true }],
  ['meadow',             { grass: 0x83BB6D, foliage: 0x63A948, water: 0x0E4ECF, trees: [['birch', 1], ['oak', 1]], treeCount: 0.05, grassCount: 30, flowers: ['dandelion', 'poppy', 'allium', 'azure_bluet', 'oxeye_daisy', 'cornflower'], flowerCount: 8 }],
  ['grove',              { grass: 0x80B497, foliage: 0x60A17B, water: 0x3D57D6, trees: [['spruce', 1]], treeCount: 8, grassCount: 1, snow: true, top: 'snow_block' }],
  ['snowy_slopes',       { grass: 0x80B497, foliage: 0x60A17B, water: 0x3D57D6, snow: true, top: 'snow_block' }],
  ['jagged_peaks',       { grass: 0x80B497, foliage: 0x60A17B, water: 0x3D57D6, snow: true, top: 'snow_block', filler: 'stone', mountain: true }],
  ['frozen_peaks',       { grass: 0x80B497, foliage: 0x60A17B, water: 0x3D57D6, snow: true, top: 'snow_block', filler: 'packed_ice', mountain: true }],
  ['stony_peaks',        { grass: 0x9ABE4B, foliage: 0x82AC1E, water: 0x3F76E4, top: 'stone', filler: 'stone', mountain: true, calcite: true }],
  ['highwind_hills',    { grass: 0x8AB689, foliage: 0x6DA36B, water: 0x3F76E4, trees: [['spruce', 1], ['oak', 1]], treeCount: 0.4, grassCount: 6, gravelPatches: true, mountain: true }],
  // appended later (keep order): the Cinderdeep (cinder.js picks these; pickBiome never returns them). fog: classic fog colour
  ['cinder_wastes',    { grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, top: 'cinderstone', filler: 'cinderstone', cinder: true, fog: 0x330808, dry: true }],
  ['wraith_sand_valley', { grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, top: 'wraith_sand', filler: 'wraith_soil', cinder: true, fog: 0x1B4745, dry: true }],
  ['scarlet_forest',   { grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, top: 'scarlet_sporeturf', filler: 'cinderstone', cinder: true, fog: 0x330303, dry: true }],
  ['gloam_forest',    { grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, top: 'gloam_sporeturf', filler: 'cinderstone', cinder: true, fog: 0x1A051A, dry: true }],
  ['basalt_deltas',    { grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, top: 'basalt', filler: 'basalt', cinder: true, fog: 0x685F70, dry: true }],
  // the Starreach (starreach.js)
  ['the_starreach',          { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, top: 'starstone', filler: 'starstone', starreach: true, fog: 0x0F0A14, dry: true }],
  // the outer Starreach islands (starreach.js; picked from the island height value, as in the classic rules)
  ['starreach_highlands', { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, top: 'starstone', filler: 'starstone', starreach: true, fog: 0x0F0A14, dry: true }],
  ['starreach_midlands', { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, top: 'starstone', filler: 'starstone', starreach: true, fog: 0x0F0A14, dry: true }],
  ['starreach_barrens', { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, top: 'starstone', filler: 'starstone', starreach: true, fog: 0x0F0A14, dry: true }],
  ['small_starreach_islands', { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, top: 'starstone', filler: 'starstone', starreach: true, fog: 0x0F0A14, dry: true }],
  // 2026-12-10: Frontier variants (wildgen.js picks them on top of pickBiome, only in chunks generated after the update).
  // parent: the biome it varies; spawn tables and other by-name lookups fall back to it
  ['sunflower_plains',  { parent: 'plains', grass: 0x91BD59, foliage: 0x77AB2F, water: 0x3F76E4, trees: [['oak', 9], ['fancy_oak', 1]], treeCount: 0.05, grassCount: 24, flowers: ['dandelion', 'poppy', 'oxeye_daisy', 'azure_bluet'], flowerCount: 2, pumpkins: true, tall: [['sunflower', 1]], tallCount: 10, canes: 2 }],
  ['ice_spikes',        { parent: 'snowy_plains', grass: 0x80B497, foliage: 0x60A17B, water: 0x3D57D6, top: 'snow_block', snow: true, freezeWater: true, iceSpikes: true }],
  ['old_growth_birch_forest', { parent: 'birch_forest', grass: 0x88BB67, foliage: 0x6BA941, water: 0x3F76E4, trees: [['tall_birch', 3], ['birch', 1]], treeCount: 10, grassCount: 6, flowers: ['dandelion', 'poppy', 'allium'], flowerCount: 2, tall: [['lilac', 1], ['rose_bush', 1], ['peony', 1]], tallCount: 1 }],
  ['old_growth_spruce_taiga', { parent: 'old_growth_taiga', grass: 0x86B783, foliage: 0x68A464, water: 0x3F76E4, trees: [['mega_spruce', 3], ['spruce', 2]], treeCount: 10, grassCount: 6, ferns: true, mushrooms: 3, top: 'podzol', podzol: true, tall: [['large_fern', 1]], tallCount: 3 }],
  ['savanna_plateau',   { parent: 'savanna', grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, trees: [['acacia', 4], ['oak', 1]], treeCount: 1.6, grassCount: 30, tall: [['tall_grass', 1]], tallCount: 4, dry: true }],
  ['highwind_savanna', { parent: 'savanna', grass: 0xBFB755, foliage: 0xAEA42A, water: 0x3F76E4, trees: [['acacia', 1]], treeCount: 0.6, grassCount: 12, coarse: true, dry: true, mountain: true }],
  ['highwind_forest',  { parent: 'highwind_hills', grass: 0x8AB689, foliage: 0x6DA36B, water: 0x3F76E4, trees: [['spruce', 2], ['oak', 1]], treeCount: 6, grassCount: 6, gravelPatches: true, mountain: true }],
  ['highwind_gravelly_hills', { parent: 'highwind_hills', grass: 0x8AB689, foliage: 0x6DA36B, water: 0x3F76E4, trees: [['spruce', 1], ['oak', 1]], treeCount: 0.2, grassCount: 3, gravelly: true, mountain: true }],
  ['bamboo_jungle',     { parent: 'jungle', grass: 0x59C93C, foliage: 0x30BB0B, water: 0x3F76E4, trees: [['jungle', 2], ['jungle_bush', 5], ['fancy_oak', 1]], treeCount: 8, grassCount: 12, ferns: true, melons: true, bamboo: 48, podzol: true }],
  ['mangrove_swamp',    { parent: 'swamp', grass: 0x6A7039, foliage: 0x8DB127, water: 0x3A7A6A, top: 'mud', filler: 'mud', grassCount: 2, lilies: true, mangroves: 7, canes: 2 }],
  ['wooded_badlands',   { parent: 'badlands', grass: 0x90814D, foliage: 0x9E814D, water: 0x3F76E4, top: 'red_sand', filler: 'red_sand', badlands: true, woodedTop: true, trees: [['oak', 1]], treeCount: 3, grassCount: 4, deadBush: 2, dry: true }],
  ['eroded_badlands',   { parent: 'badlands', grass: 0x90814D, foliage: 0x9E814D, water: 0x3F76E4, top: 'red_sand', filler: 'red_sand', badlands: true, hoodoos: true, deadBush: 3, cactus: 0.3, dry: true }],
  ['mushroom_fields',   { grass: 0x55C93F, foliage: 0x2BBB0F, water: 0x3F76E4, top: 'mycelium', trees: [['huge_red_mushroom', 1], ['huge_brown_mushroom', 1]], treeCount: 1, mushrooms: 4, noMonsters: true }],
  ['cherry_grove',      { parent: 'meadow', grass: 0xB6DB61, foliage: 0xB6DB61, water: 0x5DB7EF, trees: [['cherry', 1]], treeCount: 3, grassCount: 18, petals: 10, flowers: ['dandelion', 'oxeye_daisy'], flowerCount: 1 }],
  ['ghostwood_garden',       { parent: 'dark_forest', grass: 0x778272, foliage: 0x878D76, water: 0x76889D, trees: [['ghost_oak', 12], ['dark_oak', 1]], treeCount: 14, grassCount: 2, ghostMoss: true }],
  // cave biomes (wildgen.js caveBiomeAt; chunk.biomes stays the surface biome)
  ['lush_caves',        { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, cave: true }],
  ['dripstone_caves',   { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, cave: true }],
  ['hushed_depths',         { grass: 0x8EB971, foliage: 0x71A74D, water: 0x3F76E4, cave: true, noMonsters: true }],
];

const BIOMES = [];
const BI = {};
DEFS.forEach(([name, p], id) => {
  const b = Object.assign({ id, name, top: 'grass_block', filler: 'dirt', trees: [], treeCount: 0, grassCount: 0, flowers: [], flowerCount: 0 }, p);
  b.display = name.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ');
  b.grassTint = hex(p.grass); b.foliageTint = hex(p.foliage); b.waterTint = hex(p.water);
  BIOMES.push(b); BI[name] = id;
});

// ---- the Sere (2026-12-16, sere.js): one Sere biome per Frontier biome. It copies the Frontier biome's settings (the Sere
// is generated by the Frontier generator, then remapped) with its own name and colours: grass and leaves teal where the
// Frontier is green, amber where it is dry, lavender where it is cold; water sea-glass teal. sereOf = the Frontier biome
// (spawn tables use it); parent = that biome's parent or itself (by-name checks in mobtypes.js).
const SERE_NAMES = {
  ocean: 'sere_sea', deep_ocean: 'deep_sere_sea', warm_ocean: 'amber_shallows', lukewarm_ocean: 'sere_shallows', deep_lukewarm_ocean: 'deep_sere_shallows',
  cold_ocean: 'ashen_sea', deep_cold_ocean: 'deep_ashen_sea', frozen_ocean: 'pale_sea', deep_frozen_ocean: 'deep_pale_sea', river: 'sere_river',
  frozen_river: 'pale_river', beach: 'sere_strand', snowy_beach: 'ashen_strand', stony_shore: 'veilstone_shore', plains: 'dusk_meadows',
  flower_forest: 'bloomwood', forest: 'duskwood_forest', birch_forest: 'glimmerbark_forest', dark_forest: 'deep_duskwood', taiga: 'ashpine_taiga',
  old_growth_taiga: 'old_ashpine_taiga', snowy_taiga: 'ashfall_taiga', snowy_plains: 'ashfall_plains', desert: 'sere_dunes', savanna: 'ember_savanna',
  jungle: 'dusk_jungle', sparse_jungle: 'sparse_dusk_jungle', swamp: 'murk_fen', badlands: 'rust_canyons', meadow: 'high_dusk_meadow',
  grove: 'ashpine_grove', snowy_slopes: 'ashfall_slopes', jagged_peaks: 'jagged_spires', frozen_peaks: 'pale_spires', stony_peaks: 'veilstone_spires',
  highwind_hills: 'windworn_hills', sunflower_plains: 'ember_meadows', ice_spikes: 'salt_spikes', old_growth_birch_forest: 'tall_glimmerbark_forest',
  old_growth_spruce_taiga: 'giant_ashpine_taiga', savanna_plateau: 'ember_plateau', highwind_savanna: 'windworn_savanna', highwind_forest: 'windworn_forest',
  highwind_gravelly_hills: 'windworn_gravel_hills', bamboo_jungle: 'reed_jungle', mangrove_swamp: 'root_fen', wooded_badlands: 'wooded_rust_canyons',
  eroded_badlands: 'eroded_rust_canyons', mushroom_fields: 'spore_fields', cherry_grove: 'glimmer_grove', ghostwood_garden: 'hollow_garden',
  lush_caves: 'glow_hollows', dripstone_caves: 'drip_hollows', hushed_depths: 'the_silence',
};
const hsl = c => { const mx = Math.max(...c), mn = Math.min(...c), l = (mx + mn) / 2, d = mx - mn; if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1)), h = mx === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4; return [h * 60, s, l]; };
const rgb = ([h, s, l]) => { h = ((h % 360) + 360) % 360; const C = (1 - Math.abs(2 * l - 1)) * s, X = C * (1 - Math.abs((h / 60) % 2 - 1)), m = l - C / 2;
  const [r, g, b] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X]; return [r + m, g + m, b + m]; };
const serePlant = c => { const [h, s, l] = hsl(c); return rgb(h >= 75 ? [170 + (h - 95) * 0.8, s * 0.8, l] : [36 + (h - 55) * 0.5, Math.min(1, s * 1.1), l * 1.05]); };
const sereWater = c => { const [h, s, l] = hsl(c); return rgb([172 + (h - 220) * 0.45, Math.min(1, s * 0.9), Math.min(0.62, l * 1.1)]); };
for (const ow of BIOMES.slice()) {
  const name = SERE_NAMES[ow.name]; if (!name) continue;
  const b = Object.assign({}, ow, { id: BIOMES.length, name, sere: true, sereOf: ow.name, parent: ow.parent || ow.name });
  b.display = name.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ');
  b.grassTint = serePlant(ow.grassTint); b.foliageTint = serePlant(ow.foliageTint); b.waterTint = sereWater(ow.waterTint);
  BIOMES.push(b); BI[name] = b.id;
}
const SERE_BIOME = new Int16Array(BIOMES.length).fill(-1); // Frontier biome id -> its Sere biome
for (const b of BIOMES) if (b.sere) SERE_BIOME[BI[b.sereOf]] = b.id;
VF.SERE_BIOME = SERE_BIOME;

// climate -> biome (c=continentalness, e=erosion 0..1, t=temperature, hu=humidity, pv=peaks/valleys)
function pickBiome(c, eN, w, t, hu, h, river, mount, pv, swamp) {
  const ti = t < -0.45 ? 0 : t < -0.15 ? 1 : t < 0.2 ? 2 : t < 0.55 ? 3 : 4;
  const hi = hu < -0.35 ? 0 : hu < -0.1 ? 1 : hu < 0.1 ? 2 : hu < 0.3 ? 3 : 4;
  if (h < 62 && c < -0.1) {
    const deep = h < 44;
    if (ti === 0) return deep ? BI.deep_frozen_ocean : BI.frozen_ocean;
    if (ti === 1) return deep ? BI.deep_cold_ocean : BI.cold_ocean;
    if (ti === 2) return deep ? BI.deep_ocean : BI.ocean;
    if (ti === 3) return deep ? BI.deep_lukewarm_ocean : BI.lukewarm_ocean;
    return deep ? BI.deep_lukewarm_ocean : BI.warm_ocean;
  }
  if (river > 0.45 && h < 63.5) return ti === 0 ? BI.frozen_river : BI.river;
  if (mount > 25 && h > 150) {
    if (t < 0.25) return pv > 0.55 ? BI.jagged_peaks : BI.frozen_peaks;
    return BI.stony_peaks;
  }
  if (mount > 15 && h > 112) {
    if (t < -0.15) return BI.snowy_slopes;
    if (t < 0.2 && hu > 0) return BI.grove;
    return BI.meadow;
  }
  if (c < 0.02 && h < 66.5 && mount < 4) {
    if (ti === 0) return BI.snowy_beach;
    if (eN < 0.25) return BI.stony_shore;
    if (ti === 4 && hi <= 1) return BI.desert;
    return BI.beach;
  }
  if (mount > 8 && h > 92) return ti === 0 ? BI.snowy_slopes : BI.highwind_hills;
  if (swamp && h < 66) return BI.swamp;
  switch (ti) {
    case 0: return [BI.snowy_plains, BI.snowy_plains, BI.snowy_plains, BI.snowy_taiga, BI.snowy_taiga][hi];
    case 1: return [BI.plains, BI.plains, BI.forest, BI.taiga, BI.old_growth_taiga][hi];
    case 2: return [w > 0.2 ? BI.flower_forest : BI.plains, BI.plains, BI.forest, BI.birch_forest, BI.dark_forest][hi];
    case 3: return [BI.savanna, BI.savanna, BI.forest, w > 0 ? BI.sparse_jungle : BI.jungle, BI.jungle][hi];
    default: return (hi <= 2 && eN < 0.55 && c > 0.08) ? BI.badlands : BI.desert;
  }
}

VF.BIOMES = BIOMES; VF.BI = BI; VF.pickBiome = pickBiome;
})(globalThis.VF = globalThis.VF || {});
