// Voxel Frontier - crafting (shaped / shapeless, 2x2 and 3x3) and smelting.
// Ingredients are item names or tags (#planks, #logs, #coal, #stone_craft).
(function (VF) {
'use strict';
const I = VF.I;
const WOODS = VF.WOODS;
const TAGS = {
  '#planks': [...WOODS.map(w => w + '_planks'), 'scarlet_planks', 'gloam_planks', 'mangrove_planks', 'cherry_planks', 'ghost_oak_planks', 'duskwood_planks', 'ashpine_planks', 'glimmerbark_planks'],
  '#logs': [...WOODS.map(w => w + '_log'), 'mangrove_log', 'cherry_log', 'ghost_oak_log', 'duskwood_log', 'ashpine_log', 'glimmerbark_log'],
  '#coal': ['coal', 'charcoal'],
  '#stone_craft': ['cobblestone', 'cobbled_darkslate', 'cobbled_serestone', 'cobbled_deep_serestone'],
  '#sandstone': ['sandstone', 'cut_sandstone', 'chiseled_sandstone', 'siltstone'],
  '#wool': ['white_wool', 'red_wool', 'blue_wool', 'gray_wool'],
};
const TAG_IDS = {};
for (const t in TAGS) TAG_IDS[t] = new Set(TAGS[t].map(n => I[n]).filter(v => v !== undefined));
function matches(ing, id) {
  if (ing === null) return id === null;
  if (id === null) return false;
  return ing[0] === '#' ? TAG_IDS[ing].has(id) : I[ing] === id;
}

const SHAPED = [], SHAPELESS = [];
// keep: an ingredient item name whose enchantments, custom name and prior work carry over to the result (dragon wings)
function shaped(pattern, keys, out, count = 1, keep) {
  if (I[out] === undefined) return;
  const rows = pattern.map(r => [...r].map(ch => ch === ' ' ? null : keys[ch]));
  SHAPED.push({ w: rows[0].length, h: rows.length, rows, out: I[out], count, keep: keep ? I[keep] : undefined });
}
function shapeless(ings, out, count = 1, data) { if (I[out] !== undefined) SHAPELESS.push({ ings, out: I[out], count, data }); } // data: extra stack fields

// ---- basics
WOODS.forEach(w => shapeless([w + '_log'], w + '_planks', 4));
shaped(['#', '#'], { '#': '#planks' }, 'stick', 4);
shaped(['##', '##'], { '#': '#planks' }, 'crafting_table');
shaped(['###', '# #', '###'], { '#': '#stone_craft' }, 'furnace');
shaped(['###', '# #', '###'], { '#': '#planks' }, 'chest');
shaped(['C', 'S'], { C: '#coal', S: 'stick' }, 'torch', 4);
shaped(['S S', 'SSS', 'S S'], { S: 'stick' }, 'ladder', 3);
// ---- tools & weapons
const MATS = { wooden: '#planks', stone: '#stone_craft', iron: 'iron_ingot', golden: 'gold_ingot', diamond: 'diamond' };
for (const [tier, m] of Object.entries(MATS)) {
  const k = { M: m, S: 'stick' };
  shaped(['MMM', ' S ', ' S '], k, tier + '_pickaxe');
  shaped(['MM', 'MS', ' S'], k, tier + '_axe');
  shaped(['MM', 'SM', 'S '], k, tier + '_axe');
  shaped(['M', 'S', 'S'], k, tier + '_shovel');
  shaped(['M', 'M', 'S'], k, tier + '_sword');
  shaped(['MM', ' S', ' S'], k, tier + '_hoe');
  shaped(['MM', 'S ', 'S '], k, tier + '_hoe');
}
// blackforge gear is made at the smithing table (Blackforge Upgrade template + diamond item + blackforge ingot): see VF.Recipes.smith
shaped(['II', 'PP', 'PP'], { I: 'iron_ingot', P: '#planks' }, 'smithing_table');
// villager job sites
shaped(['PSP', 'P P', 'PSP'], { P: '#planks', S: 'oak_slab' }, 'barrel');
shaped([' L ', 'LFL', ' L '], { L: '#logs', F: 'furnace' }, 'smoker');
shaped(['III', 'IFI', 'SSS'], { I: 'iron_ingot', F: 'furnace', S: 'smooth_stone' }, 'blast_furnace');
shaped(['PP', 'WW', 'WW'], { P: 'paper', W: '#planks' }, 'cartography_table');
shaped(['FF', 'WW', 'WW'], { F: 'flint', W: '#planks' }, 'fletching_table');
shaped(['SS', 'WW'], { S: 'string', W: '#planks' }, 'loom');
shaped([' I ', 'SSS'], { I: 'iron_ingot', S: 'stone' }, 'stonecutter');
shaped(['I I', 'I I', 'III'], { I: 'iron_ingot' }, 'cauldron');
shaped([' B ', 'CCC'], { B: 'flamewisp_rod', C: 'cobblestone' }, 'brewing_stand');
shaped(['S S', 'S S', 'SSS'], { S: 'oak_slab' }, 'composter');
shaped(['SSS', ' B ', ' S '], { S: 'oak_slab', B: 'bookshelf' }, 'lectern');
shaped(['NNN', 'NCN', 'NNN'], { N: 'gold_nugget', C: 'carrot' }, 'golden_carrot');
shaped(['DTD', 'DND', 'DDD'], { D: 'diamond', T: 'blackforge_upgrade_smithing_template', N: 'cinderstone' }, 'blackforge_upgrade_smithing_template', 2);
shapeless(['blackforge_scrap', 'blackforge_scrap', 'blackforge_scrap', 'blackforge_scrap', 'gold_ingot', 'gold_ingot', 'gold_ingot', 'gold_ingot'], 'blackforge_ingot');
shaped([' I', 'I '], { I: 'iron_ingot' }, 'shears');
// ---- armor
for (const [mat, m] of Object.entries({ golden: 'gold_ingot', iron: 'iron_ingot', diamond: 'diamond' })) {
  const k = { M: m };
  shaped(['MMM', 'M M'], k, mat + '_helmet');
  shaped(['M M', 'MMM', 'MMM'], k, mat + '_chestplate');
  shaped(['MMM', 'M M', 'M M'], k, mat + '_leggings');
  shaped(['M M', 'M M'], k, mat + '_boots');
}
{ const k = { M: 'iron_nugget' }; // chainmail from nuggets (no chains in this game)
  shaped(['MMM', 'M M'], k, 'chainmail_helmet'); shaped(['M M', 'MMM', 'MMM'], k, 'chainmail_chestplate');
  shaped(['MMM', 'M M', 'M M'], k, 'chainmail_leggings'); shaped(['M M', 'M M'], k, 'chainmail_boots'); }
// ---- storage blocks & nuggets
for (const [blk, it] of [['iron_block', 'iron_ingot'], ['gold_block', 'gold_ingot'], ['diamond_block', 'diamond'], ['emerald_block', 'emerald'],
  ['coal_block', 'coal'], ['lapis_block', 'lapis_lazuli'], ['spark_block', 'spark'], ['copper_block', 'copper_ingot']]) {
  shaped(['MMM', 'MMM', 'MMM'], { M: it }, blk); shapeless([blk], it, 9);
}
shaped(['MMM', 'MMM', 'MMM'], { M: 'iron_nugget' }, 'iron_ingot'); shapeless(['iron_ingot'], 'iron_nugget', 9);
shaped(['MMM', 'MMM', 'MMM'], { M: 'gold_nugget' }, 'gold_ingot'); shapeless(['gold_ingot'], 'gold_nugget', 9);
shaped(['MMM', 'MMM', 'MMM'], { M: 'wheat' }, 'hay_block'); shapeless(['hay_block'], 'wheat', 9);
// ---- building
const stairs = (mat, out) => { shaped(['M  ', 'MM ', 'MMM'], { M: mat }, out, 4); shaped(['  M', ' MM', 'MMM'], { M: mat }, out, 4); };
const slab = (mat, out) => shaped(['MMM'], { M: mat }, out, 6);
for (const w of WOODS) { stairs(w + '_planks', w + '_stairs'); slab(w + '_planks', w + '_slab'); }
stairs('cobblestone', 'cobblestone_stairs'); slab('cobblestone', 'cobblestone_slab');
stairs('sandstone', 'sandstone_stairs'); slab('sandstone', 'sandstone_slab');
stairs('stone_bricks', 'stone_brick_stairs'); slab('stone_bricks', 'stone_brick_slab');
slab('smooth_stone', 'smooth_stone_slab');
// ---- the Cinderdeep
shaped(['NN', 'NN'], { N: 'cinder_brick' }, 'cinder_bricks');
shaped(['BNB', 'BNB'], { B: 'cinder_bricks', N: 'cinder_brick' }, 'cinder_brick_fence', 6);
shaped(['N', 'I', 'N'], { N: 'iron_nugget', I: 'iron_ingot' }, 'chain');
stairs('cinder_bricks', 'cinder_brick_stairs'); slab('cinder_bricks', 'cinder_brick_slab');
shaped(['WN', 'NW'], { W: 'cinder_wart', N: 'cinder_brick' }, 'red_cinder_bricks'); shaped(['NW', 'WN'], { W: 'cinder_wart', N: 'cinder_brick' }, 'red_cinder_bricks');
shapeless(['scarlet_stem'], 'scarlet_planks', 4); shapeless(['gloam_stem'], 'gloam_planks', 4);
shaped(['QQ', 'QQ'], { Q: 'quartz' }, 'quartz_block');
shaped(['GG', 'GG'], { G: 'lightstone_dust' }, 'lightstone');
shaped(['MM', 'MM'], { M: 'magma_cream' }, 'magma_block');
shapeless(['flamewisp_powder', 'slime_ball'], 'magma_cream');
shapeless(['gust_rod'], 'wind_charge', 4);
shaped(['BB', 'BB'], { B: 'basalt' }, 'polished_basalt', 4);
shaped(['BB', 'BB'], { B: 'charstone' }, 'polished_charstone_bricks', 4);
stairs('polished_charstone_bricks', 'polished_charstone_brick_stairs'); slab('polished_charstone_bricks', 'polished_charstone_brick_slab');
shaped(['WWW', 'WWW', 'WWW'], { W: 'cinder_wart' }, 'cinder_wart_block');
shaped(['BBB', 'BBB', 'BBB'], { B: 'bone_meal' }, 'bone_block'); shapeless(['bone_block'], 'bone_meal', 9);
for (const w of ['oak', 'spruce', 'dark_oak', 'acacia']) shaped(['PSP', 'PSP'], { P: w + '_planks', S: 'stick' }, w + '_fence', 3);
for (const w of ['oak', 'spruce', 'dark_oak']) shaped(['PP', 'PP', 'PP'], { P: w + '_planks' }, w + '_door', 3);
shaped(['SS', 'SS'], { S: 'stone' }, 'stone_bricks', 4);
shaped(['S', 'S'], { S: 'stone_brick_slab' }, 'chiseled_stone_bricks');
shaped(['SS', 'SS'], { S: 'sand' }, 'sandstone');
shaped(['SS', 'SS'], { S: 'sandstone' }, 'cut_sandstone', 4);
shaped(['S', 'S'], { S: 'sandstone_slab' }, 'chiseled_sandstone');
shaped(['SS', 'SS'], { S: 'red_sand' }, 'red_sandstone');
shaped(['GGG', 'GGG'], { G: 'glass' }, 'glass_pane', 16);
shaped(['PPP', 'BBB', 'PPP'], { P: '#planks', B: 'book' }, 'bookshelf');
shaped(['SS', 'SS'], { S: 'string' }, 'white_wool');
shaped(['WW'], { W: 'white_wool' }, 'white_carpet', 3); shaped(['WW'], { W: 'red_wool' }, 'red_carpet', 3);
shaped(['WW'], { W: 'blue_wool' }, 'blue_carpet', 3); shaped(['WW'], { W: 'gray_wool' }, 'gray_carpet', 3);
shapeless(['white_wool', 'spark'], 'red_wool'); shapeless(['white_wool', 'lapis_lazuli'], 'blue_wool'); shapeless(['white_wool', 'coal'], 'gray_wool');
shapeless(['cobblestone', 'vine'], 'mossy_cobblestone'); shapeless(['stone_bricks', 'vine'], 'mossy_stone_bricks');
shaped(['SS'], { S: 'stone' }, 'stone_pressure_plate');
shaped(['I I', 'ISI', 'I I'], { I: 'iron_ingot', S: 'stick' }, 'rail', 16);
shaped(['DD', 'DD'], { D: 'dirt' }, 'coarse_dirt', 4);
shaped(['II'], { I: 'snow' }, 'snow_block');
shaped(['MMM'], { M: 'snow_block' }, 'snow', 6);
shaped(['GSG', 'SGS', 'GSG'], { G: 'gunpowder', S: 'sand' }, 'tnt');
// ---- food & misc
shaped(['WWW'], { W: 'wheat' }, 'bread');
shaped(['GGG', 'GAG', 'GGG'], { G: 'gold_ingot', A: 'apple' }, 'golden_apple');
shapeless(['wheat'], 'wheat_seeds');
shaped(['I I', ' I '], { I: 'iron_ingot' }, 'bucket');
for (const c of ['red', 'blue', 'gray', 'white']) shaped(['WWW', 'PPP'], { W: c + '_wool', P: '#planks' }, c + '_bed');
// ---- mob drops
shaped([' SW', 'S W', ' SW'], { S: 'stick', W: 'string' }, 'bow');
shaped(['F', 'S', 'E'], { F: 'flint', S: 'stick', E: 'feather' }, 'arrow', 4);
shaped(['HH', 'HH'], { H: 'rabbit_hide' }, 'leather');
shaped(['SS', 'SS'], { S: 'snowball' }, 'snow_block');
shapeless(['sugar_cane'], 'sugar');
shaped(['P P', ' P '], { P: '#planks' }, 'bowl', 4);
shapeless(['bowl', 'red_mushroom', 'brown_mushroom'], 'mushroom_stew');
shaped(['G G', ' G '], { G: 'glass' }, 'glass_bottle', 3);
// ---- fire, strongholds
shapeless(['iron_ingot', 'flint'], 'flint_and_steel');
shapeless(['gunpowder', 'flamewisp_powder', '#coal'], 'fire_charge', 3);
shapeless(['warp_pearl', 'flamewisp_powder'], 'seeker_eye');
shaped(['GGG', 'GEG', 'GTG'], { G: 'glass', E: 'seeker_eye', T: 'wailer_tear' }, 'star_crystal');
// the outer Starreach: violite from popped chime fruit, starstone bricks; the violite pillar is two violite blocks stacked
// (house rule: classic stacks two violite slabs, and there are no violite slabs here)
shaped(['PP', 'PP'], { P: 'popped_chime_fruit' }, 'violite_block', 4);
shaped(['P', 'P'], { P: 'violite_block' }, 'violite_pillar', 2);
stairs('violite_block', 'violite_stairs');
shaped(['EE', 'EE'], { E: 'starstone' }, 'starstone_bricks', 4);
shaped(['WIW', 'WWW', ' W '], { W: '#planks', I: 'iron_ingot' }, 'shield');
// firework rockets: paper + 1-3 gunpowder -> 3 rockets of that flight duration (no firework stars)
for (let n = 1; n <= 3; n++) shapeless(['paper', ...Array(n).fill('gunpowder')], 'firework_rocket', 3, { flight: n });
// the Kunai add-on: a lead (classic recipe) and kunai crafted on a diagonal (blade top right, lead bottom left; mirrorable).
// Blackforge kunai come from the smithing table; the dragon scale kunai uses a scale honed on a grindstone.
shaped(['SS ', 'SS ', '  S'], { S: 'string' }, 'lead', 2); // house rule: 5 string, no slime ball
for (const [m, out] of [['#planks', 'wooden_kunai'], ['#stone_craft', 'stone_kunai'], ['copper_ingot', 'copper_kunai'], ['iron_ingot', 'iron_kunai'],
  ['gold_ingot', 'golden_kunai'], ['diamond', 'diamond_kunai'], ['sharpened_dragon_scale', 'dragon_scale_kunai']]) shaped([' M', 'L '], { M: m, L: 'lead' }, out);
// the Dragon Wings add-on: a glider ringed with 8 dragon wing membranes (its enchantments and name carry over)
shaped(['MMM', 'MEM', 'MMM'], { M: 'dragon_wing_membrane', E: 'glider' }, 'dragon_wings', 1, 'glider');
// the Dragon Scale Gear add-on: tools from sharpened dragon scales (armor comes from the smithing table), and the
// template duplicated like the classic (7 diamonds, the template and the dimension's block: starstone)
{ const k = { M: 'sharpened_dragon_scale', S: 'stick' };
  shaped(['MMM', ' S ', ' S '], k, 'dragon_scale_pickaxe'); shaped(['MM', 'MS', ' S'], k, 'dragon_scale_axe'); shaped(['MM', 'SM', 'S '], k, 'dragon_scale_axe');
  shaped(['M', 'S', 'S'], k, 'dragon_scale_shovel'); shaped(['MM', ' S', ' S'], k, 'dragon_scale_hoe'); shaped(['MM', 'S ', 'S '], k, 'dragon_scale_hoe'); }
shaped(['DTD', 'DED', 'DDD'], { D: 'diamond', T: 'dragon_armor_upgrade_smithing_template', E: 'starstone' }, 'dragon_armor_upgrade_smithing_template', 2);
// the Starsteel add-on: 9 nuggets <-> 1 ingot; armor crafted directly from ingots (24 for a set: 5 + 8 + 7 + 4)
shaped(['NNN', 'NNN', 'NNN'], { N: 'starsteel_nugget' }, 'starsteel_ingot');
shapeless(['starsteel_ingot'], 'starsteel_nugget', 9);
{ const k = { I: 'starsteel_ingot' };
  shaped(['III', 'I I'], k, 'starsteel_helmet'); shaped(['I I', 'III', 'III'], k, 'starsteel_chestplate');
  shaped(['III', 'I I', 'I I'], k, 'starsteel_leggings'); shaped(['I I', 'I I'], k, 'starsteel_boots');
  const t = { M: 'starsteel_ingot', S: 'stick' };
  shaped(['M', 'M', 'S'], t, 'starsteel_sword'); shaped(['MMM', ' S ', ' S '], t, 'starsteel_pickaxe');
  shaped(['MM', 'MS', ' S'], t, 'starsteel_axe'); shaped(['MM', 'SM', 'S '], t, 'starsteel_axe');
  shaped(['M', 'S', 'S'], t, 'starsteel_shovel'); shaped(['MM', ' S', ' S'], t, 'starsteel_hoe'); shaped(['MM', 'S ', 'S '], t, 'starsteel_hoe'); }
shapeless(['flamewisp_rod'], 'flamewisp_powder', 2);
// ---- enchanting, anvils, mace, spears, ranged weapons
shaped(['SSS'], { S: 'sugar_cane' }, 'paper', 3);
shapeless(['paper', 'paper', 'paper', 'leather'], 'book');
shaped([' B ', 'DOD', 'OOO'], { B: 'book', D: 'diamond', O: 'obsidian' }, 'enchanting_table');
shaped(['III', ' i ', 'iii'], { I: 'iron_block', i: 'iron_ingot' }, 'anvil');
shaped(['SLS', 'P P'], { S: 'stick', L: 'smooth_stone_slab', P: '#planks' }, 'grindstone');
shaped(['H', 'R'], { H: 'ballast_core', R: 'gust_rod' }, 'mace');
for (const [tier, m] of Object.entries(MATS)) shaped(['  M', ' S ', 'S  '], { M: m, S: 'stick' }, tier + '_spear');
shaped(['SIS', 'TJT', ' S '], { S: 'stick', I: 'iron_ingot', T: 'string', J: 'iron_ingot' }, 'crossbow'); // the classic version uses a tripwire hook for J
shaped(['  S', ' ST', 'S T'], { S: 'stick', T: 'string' }, 'fishing_rod');
shaped([' L ', 'LIL'], { L: 'leather', I: 'iron_ingot' }, 'saddle'); // classic craftable saddle // Frontier substitute: there are no flamewisps without the Cinderdeep
// ---- tide temple and hushed depths blocks
shaped(['SS', 'SS'], { S: 'tidestone_shard' }, 'tidestone');
shaped(['SSS', 'SSS', 'SSS'], { S: 'tidestone_shard' }, 'tidestone_bricks');
shaped(['SSS', 'SIS', 'SSS'], { S: 'tidestone_shard', I: 'ink_sac' }, 'dark_tidestone');
shaped(['SCS', 'CCC', 'SCS'], { S: 'tidestone_shard', C: 'tidestone_crystals' }, 'tide_lantern');
shaped(['DD', 'DD'], { D: 'cobbled_darkslate' }, 'polished_darkslate', 4);
shaped(['DD', 'DD'], { D: 'polished_darkslate' }, 'darkslate_bricks', 4);
shaped(['DD', 'DD'], { D: 'darkslate_bricks' }, 'darkslate_tiles', 4);
stairs('darkslate_bricks', 'darkslate_brick_stairs'); slab('darkslate_bricks', 'darkslate_brick_slab');
shaped(['S', 'S'], { S: 'darkslate_brick_slab' }, 'chiseled_darkslate');
shaped(['III', 'III'], { I: 'iron_ingot' }, 'iron_bars', 16);

// ---- smelting: input name -> [output name, count]
// ---- the 2026-12-10 blocks (wildgen.js, structures_new.js): classic recipes, house rules marked
for (const w of ['mangrove', 'cherry', 'ghost_oak']) shapeless([w + '_log'], w + '_planks', 4);
shaped(['B', 'B'], { B: 'bamboo' }, 'stick');
shapeless(['mud', 'wheat'], 'packed_mud');
shaped(['MM', 'MM'], { M: 'packed_mud' }, 'mud_bricks', 4);
shaped(['MM'], { M: 'moss_block' }, 'moss_carpet', 3); shaped(['MM'], { M: 'ghost_moss_block' }, 'ghost_moss_carpet', 3);
shaped(['TT', 'TT'], { T: 'tuff' }, 'polished_tuff', 4); shaped(['TT', 'TT'], { T: 'polished_tuff' }, 'tuff_bricks', 4);
shaped(['T', 'T'], { T: 'tuff_brick_slab' }, 'chiseled_tuff_bricks'); shaped(['T', 'T'], { T: 'polished_tuff' }, 'chiseled_tuff', 2); // (house rule: no tuff slabs)
stairs('tuff_bricks', 'tuff_brick_stairs'); slab('tuff_bricks', 'tuff_brick_slab');
shaped(['CC', 'CC'], { C: 'copper_block' }, 'cut_copper', 4); shaped(['C', 'C'], { C: 'cut_copper' }, 'chiseled_copper', 2); // (house rule: no copper slabs)
shaped([' C ', 'C C', ' C '], { C: 'copper_block' }, 'copper_grate', 4);
shaped([' C ', 'CBC', ' R '], { C: 'copper_block', B: 'flamewisp_rod', R: 'spark' }, 'copper_bulb', 4);
for (const [blk, it] of [['raw_iron_block', 'raw_iron'], ['raw_copper_block', 'raw_copper'], ['raw_gold_block', 'raw_gold']]) { shaped(['MMM', 'MMM', 'MMM'], { M: it }, blk); shapeless([blk], it, 9); }
shaped(['AA', 'AA'], { A: 'amethyst_shard' }, 'amethyst_block');
shaped(['F', 'C', 'S'], { F: 'feather', C: 'copper_ingot', S: 'stick' }, 'brush');
const SMELT = {};
const smelt = (inp, out, n = 1) => { if (I[inp] !== undefined && I[out] !== undefined) SMELT[I[inp]] = { id: I[out], count: n }; };
for (const [o, ing] of [['iron', 'iron_ingot'], ['gold', 'gold_ingot'], ['copper', 'copper_ingot']]) {
  smelt('raw_' + o, ing); smelt(o + '_ore', ing); smelt('darkslate_' + o + '_ore', ing);
}
for (const [o, it] of [['coal', 'coal'], ['diamond', 'diamond'], ['emerald', 'emerald'], ['lapis', 'lapis_lazuli'], ['spark', 'spark']]) {
  smelt(o + '_ore', it); smelt('darkslate_' + o + '_ore', it);
}
smelt('sand', 'glass'); smelt('chime_fruit', 'popped_chime_fruit');
smelt('relic_slag', 'blackforge_scrap'); smelt('cinder_quartz_ore', 'quartz'); smelt('cinder_gold_ore', 'gold_ingot'); smelt('cinderstone', 'cinder_brick');
smelt('polished_charstone_bricks', 'cracked_polished_charstone_bricks'); smelt('red_sand', 'glass');
smelt('cobblestone', 'stone'); smelt('stone', 'smooth_stone'); smelt('cobbled_darkslate', 'darkslate');
smelt('stone_bricks', 'cracked_stone_bricks'); smelt('clay', 'terracotta');
smelt('potato', 'baked_potato');
for (const m of ['porkchop', 'beef', 'mutton', 'chicken', 'cod', 'salmon', 'rabbit']) smelt(m, 'cooked_' + m);
// ---- the Sere (2026-12-16): its blocks craft and smelt like the Frontier blocks they stand for
for (const w of ['duskwood', 'ashpine', 'glimmerbark']) shapeless([w + '_log'], w + '_planks', 4);
shaped(['SS', 'SS'], { S: 'serestone' }, 'sere_bricks', 4);
shaped(['SS', 'SS'], { S: 'sere_sand' }, 'siltstone');
shaped(['SS', 'SS'], { S: 'rust_sand' }, 'rust_siltstone');
shaped(['AAA'], { A: 'ashfall' }, 'ashfall_block');
shaped(['S', 'S'], { S: 'sere_bricks' }, 'chiseled_sere_bricks');
shaped(['NSN', 'SGS', 'NSN'], { N: 'gold_nugget', S: '#sandstone', G: 'glass' }, 'sieve_frame', 4);   // a Sere portal frame (4x5, like a Cinder portal)
shaped(['NNN', 'GSG', 'NNN'], { N: 'gold_nugget', G: 'glass', S: 'sand' }, 'hourglass');               // lights it
shaped(['NNN', 'GSG', 'NNN'], { N: 'gold_nugget', G: 'glass', S: 'sere_sand' }, 'hourglass');
shaped(['GSG', 'S S', 'GSG'], { G: 'glimmer_shard', S: 'glass' }, 'glimmer_lamp');
shaped(['G', 'S'], { G: 'glimmer_shard', S: 'stick' }, 'torch', 8);                                   // a glimmer shard burns like coal, twice as long
for (const [o, ing] of [['iron', 'iron_ingot'], ['gold', 'gold_ingot'], ['copper', 'copper_ingot'], ['coal', 'coal'], ['diamond', 'diamond'], ['emerald', 'emerald'], ['lapis', 'lapis_lazuli'], ['spark', 'spark']]) {
  smelt('sere_' + o + '_ore', ing); smelt('deep_sere_' + o + '_ore', ing);
}
smelt('glimmer_ore', 'glimmer_shard'); smelt('deep_glimmer_ore', 'glimmer_shard');
smelt('sere_sand', 'glass'); smelt('rust_sand', 'glass'); smelt('sere_clay', 'terracotta');
smelt('cobbled_serestone', 'serestone'); smelt('serestone', 'smooth_serestone'); smelt('cobbled_deep_serestone', 'deep_serestone');
smelt('sere_bricks', 'cracked_sere_bricks');
WOODS.forEach(w => smelt(w + '_log', 'charcoal'));
for (const w of ['mangrove', 'cherry', 'ghost_oak']) smelt(w + '_log', 'charcoal');
smelt('cactus', 'dead_bush');
smelt('wet_sponge', 'sponge');
smelt('darkslate_bricks', 'cracked_darkslate_bricks');
for (const t of ['sword', 'pickaxe', 'axe', 'shovel', 'hoe', 'helmet', 'chestplate', 'leggings', 'boots']) {
  smelt('iron_' + t, 'iron_nugget'); smelt('golden_' + t, 'gold_nugget'); smelt('chainmail_' + t, 'iron_nugget');
}

// ---- matching. grid: array of stacks (or null), size w*w (w = 2 or 3)
function match(grid, w) {
  const ids = grid.map(s => (s && s.count > 0) ? s.id : null);
  // bounding box
  let x0 = w, y0 = w, x1 = -1, y1 = -1;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (ids[y * w + x] !== null) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 < 0) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const at = (x, y) => ids[(y0 + y) * w + x0 + x];
  for (const r of SHAPED) {
    if (r.w !== bw || r.h !== bh) continue;
    for (const mirror of [false, true]) {
      let ok = true;
      for (let y = 0; y < bh && ok; y++) for (let x = 0; x < bw && ok; x++) if (!matches(r.rows[y][mirror ? bw - 1 - x : x], at(x, y))) ok = false;
      if (ok) return r.keep !== undefined ? { id: r.out, count: r.count, keep: r.keep } : { id: r.out, count: r.count };
    }
  }
  const items = ids.filter(v => v !== null);
  for (const r of SHAPELESS) {
    if (r.ings.length !== items.length) continue;
    const left = items.slice();
    let ok = true;
    for (const ing of r.ings) { const k = left.findIndex(id => matches(ing, id)); if (k < 0) { ok = false; break; } left.splice(k, 1); }
    if (ok) return r.data ? { id: r.out, count: r.count, data: r.data } : { id: r.out, count: r.count };
  }
  return null;
}

// items switched off (hidden: the training dummy, add-ons that are off) can't be crafted
function matchOn(grid, w) { const r = match(grid, w); return r && !VF.ITEMS[r.id].hidden ? r : null; }
VF.Recipes = { match: matchOn, smelt: id => SMELT[id] || null, SHAPED, SHAPELESS, SMELT, TAGS, TAG_IDS, matches };
// smithing table: template + base + addition -> result (keeps enchantments, name, prior work and wear), or null
const SMITH_BASES = ['sword', 'pickaxe', 'axe', 'shovel', 'hoe', 'spear', 'kunai', 'helmet', 'chestplate', 'leggings', 'boots'];
// upgrade templates: base name prefix -> result prefix, the addition item, which item types (Dragon Scale Gear add-on: armor only)
const UPGRADES = {
  blackforge_upgrade: { from: 'diamond_', to: 'blackforge_', add: 'blackforge_ingot', types: SMITH_BASES },
  dragon_upgrade: { from: 'blackforge_', to: 'dragon_scale_', add: 'dragon_scale', types: ['helmet', 'chestplate', 'leggings', 'boots'] },
};
const upgradeOf = (u, st) => { // the result item id for this base under upgrade u, or undefined
  const n = VF.ITEMS[st.id].name;
  if (!n.startsWith(u.from) || !u.types.includes(n.slice(u.from.length))) return undefined;
  const out = VF.I[u.to + n.slice(u.from.length)];
  return out !== undefined && !VF.ITEMS[out].hidden ? out : undefined;
};
function smith(tpl, base, add) {
  if (!tpl || !base || !add) return null;
  const u = UPGRADES[VF.ITEMS[tpl.id].template];
  if (!u || add.id !== VF.I[u.add] || VF.ITEMS[tpl.id].hidden) return null;
  const to = upgradeOf(u, base); if (to === undefined) return null;
  const out = VF.copyStack(base, 1); out.id = to;
  return out;
}
// ---- spark (classic shapes)
shaped(['R', 'S'], { R: 'spark', S: 'stick' }, 'spark_torch');
shaped(['S', 'C'], { S: 'stick', C: 'cobblestone' }, 'lever');
shapeless(['stone'], 'stone_button'); shapeless(['oak_planks'], 'oak_button');
shaped(['PP'], { P: 'oak_planks' }, 'oak_pressure_plate');
shaped(['GG'], { G: 'gold_ingot' }, 'light_weighted_pressure_plate');
shaped(['II'], { I: 'iron_ingot' }, 'heavy_weighted_pressure_plate');
shaped(['TRT', 'SSS'], { T: 'spark_torch', R: 'spark', S: 'stone' }, 'repeater');
shaped([' T ', 'TQT', 'SSS'], { T: 'spark_torch', Q: 'quartz', S: 'stone' }, 'comparator');
shaped(['CCC', 'RRQ', 'CCC'], { C: 'cobblestone', R: 'spark', Q: 'quartz' }, 'observer');
shaped(['PPP', 'CIC', 'CRC'], { P: '#planks', C: 'cobblestone', I: 'iron_ingot', R: 'spark' }, 'piston');
shaped(['S', 'P'], { S: 'slime_ball', P: 'piston' }, 'sticky_piston');
shaped(['CCC', 'CBC', 'CRC'], { C: 'cobblestone', B: 'bow', R: 'spark' }, 'dispenser');
shaped(['CCC', 'C C', 'CRC'], { C: 'cobblestone', R: 'spark' }, 'dropper');
shaped(['I I', 'ICI', ' I '], { I: 'iron_ingot', C: 'chest' }, 'hopper');
shaped([' R ', 'RGR', ' R '], { R: 'spark', G: 'lightstone' }, 'spark_lamp');
shaped(['PPP', 'PRP', 'PPP'], { P: '#planks', R: 'spark' }, 'tone_block');
shaped(['GGG', 'QQQ', 'SSS'], { G: 'glass', Q: 'quartz', S: 'oak_slab' }, 'daylight_detector');
shaped([' R ', 'RHR', ' R '], { R: 'spark', H: 'hay_block' }, 'target');
shaped(['I', 'S', 'P'], { I: 'iron_ingot', S: 'stick', P: '#planks' }, 'tripwire_hook', 2);
shapeless(['chest', 'tripwire_hook'], 'trapped_chest');
shaped(['II', 'II', 'II'], { I: 'iron_ingot' }, 'iron_door', 3);
shaped(['PPP', 'PPP'], { P: 'oak_planks' }, 'oak_trapdoor', 2);
shaped(['II', 'II'], { I: 'iron_ingot' }, 'iron_trapdoor');
shaped(['SPS', 'SPS'], { S: 'stick', P: 'oak_planks' }, 'oak_fence_gate');
shaped(['SSS', 'SSS', 'SSS'], { S: 'slime_ball' }, 'slime_block'); shapeless(['slime_block'], 'slime_ball', 9);
shaped(['HH', 'HH'], { H: 'honey_bottle' }, 'honey_block');
shaped(['III', 'ICI', 'RDR'], { I: 'iron_ingot', C: 'crafting_table', R: 'spark', D: 'dropper' }, 'crafter');

// ---- railcarts and rails (classic shapes), jukebox
shaped(['I I', 'III'], { I: 'iron_ingot' }, 'railcart');
for (const [b, out] of [['chest', 'chest_railcart'], ['hopper', 'hopper_railcart'], ['tnt', 'tnt_railcart'], ['furnace', 'furnace_railcart']]) shapeless([b, 'railcart'], out);
shaped(['G G', 'GSG', 'GRG'], { G: 'gold_ingot', S: 'stick', R: 'spark' }, 'powered_rail', 6);
shaped(['I I', 'IPI', 'IRI'], { I: 'iron_ingot', P: 'stone_pressure_plate', R: 'spark' }, 'detector_rail', 6);
shaped(['ISI', 'ITI', 'ISI'], { I: 'iron_ingot', S: 'stick', T: 'spark_torch' }, 'activator_rail', 6);
shaped(['PPP', 'PDP', 'PPP'], { P: '#planks', D: 'diamond' }, 'jukebox');
// ---- brewing (brewing.js) and boats (boats.js), classic shapes
shapeless(['spider_eye', 'brown_mushroom', 'sugar'], 'fermented_spider_eye');
shaped(['GGG', 'GMG', 'GGG'], { G: 'gold_nugget', M: 'melon_slice' }, 'gilded_melon_slice');
shaped(['MMM', 'MMM', 'MMM'], { M: 'melon_slice' }, 'melon');
shaped(['SSS', 'S S'], { S: 'turtle_scute' }, 'turtle_helmet');
shaped(['F ', ' C'], { F: 'fishing_rod', C: 'carrot' }, 'carrot_on_a_stick'); // classic shape (mirrorable)
shaped(['F ', ' W'], { F: 'fishing_rod', W: 'gloam_fungus' }, 'gloam_fungus_on_a_stick');
shaped(['L L', 'LLL', 'L L'], { L: 'leather' }, 'leather_horse_armor'); // the classic rules; the other horse armors are loot only
shaped(['AAA', 'ALA', 'AAA'], { A: 'arrow', L: 'lingering_potion' }, 'tipped_arrow', 8, 'lingering_potion'); // the potion type carries over (ui.js)
for (const w of VF.WOODS) { shaped(['P P', 'PPP'], { P: w + '_planks' }, w + '_boat'); shapeless(['chest', w + '_boat'], w + '_chest_boat'); }

VF.Recipes.smith = smith;
VF.Recipes.smithBase = st => Object.values(UPGRADES).some(u => upgradeOf(u, st) !== undefined);
VF.Recipes.smithAddition = st => Object.values(UPGRADES).some(u => st.id === VF.I[u.add] && !VF.ITEMS[st.id].hidden);
})(globalThis.VF = globalThis.VF || {});
