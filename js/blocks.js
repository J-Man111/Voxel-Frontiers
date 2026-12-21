// Voxel Frontier - block registry.
// IDs are assigned by array order. NEVER reorder - append new blocks at the end (saves store ids).
// Block state in chunks = id | (meta << 10).
(function (VF) {
'use strict';

const MODELS = ['cube', 'cross', 'liquid', 'slab', 'stairs', 'fence', 'pane', 'door', 'torch', 'snow', 'path',
  'carpet', 'chest', 'cactus', 'flat', 'vine', 'none', 'plate', 'bed', 'fire', 'frame', 'lantern', 'sensor', 'table', 'anvil', 'grindstone', 'portal', 'custom', 'chime', 'rs', 'rail'];
const M = {}; MODELS.forEach((m, i) => M[m] = i);
const LAYERS = { opaque: 0, cutout: 1, translucent: 2 };
const TINTS = { none: 0, grass: 1, foliage: 2, water: 3, birch: 4, spruce: 5 };

// helper builders ----------------------------------------------------------
const stone = (h, extra) => Object.assign({ hardness: h, tool: 'pickaxe', tier: 0 }, extra);
const wood = (h, extra) => Object.assign({ hardness: h, tool: 'axe' }, extra);
const soil = (h, extra) => Object.assign({ hardness: h, tool: 'shovel' }, extra);
const plant = (extra) => Object.assign({ model: 'cross', layer: 'cutout', solid: false, hardness: 0, replaceable: false, support: 'plant', swordFast: true }, extra);
const ore = (texName, drop, tier, h, extra) => Object.assign({ tex: texName, hardness: h, tool: 'pickaxe', tier, drops: drop }, extra);

const WOODS = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak'];
const leafTint = { oak: 'foliage', spruce: 'spruce', birch: 'birch', jungle: 'foliage', acacia: 'foliage', dark_oak: 'foliage' };

const DEFS = [
  ['air', { model: 'none', solid: false, opaque: false, hardness: 0, replaceable: true, item: false, selectable: false }],
  ['stone', stone(1.5, { drops: 'cobblestone' })],
  ['grass_block', soil(0.6, { tex: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' }, tint: 'grass', drops: 'dirt' })],
  ['dirt', soil(0.5)],
  ['cobblestone', stone(2)],
  ...WOODS.map(w => [w + '_planks', wood(2, { fuel: 300 })]),
  ['bedrock', { hardness: -1 }],
  ['sand', soil(0.5, { gravity: true })],
  ['red_sand', soil(0.5, { gravity: true })],
  ['gravel', soil(0.6, { gravity: true, drops: 'gravel_special' })],
  ['clay', soil(0.6)],
  ...WOODS.map(w => [w + '_log', wood(2, { tex: { end: w + '_log_top', side: w + '_log' }, axis: true, fuel: 300, isLog: true })]),
  ...WOODS.map(w => [w + '_leaves', { hardness: 0.2, tool: 'hoe', layer: 'cutout', opaque: false, tint: leafTint[w], drops: 'leaves_special', swordFast: true, isLeaves: true, shearsFast: true }]),
  ['water', { model: 'liquid', layer: 'translucent', solid: false, opaque: false, hardness: -1, replaceable: true, selectable: false, tint: 'water', item: false, fluid: 'water' }],
  ['lava', { model: 'liquid', layer: 'opaque', solid: false, opaque: false, hardness: -1, replaceable: true, selectable: false, light: 15, item: false, fluid: 'lava' }],
  ['coal_ore', ore('coal_ore', 'coal', 0, 3)],
  ['iron_ore', ore('iron_ore', 'raw_iron', 1, 3)],
  ['copper_ore', ore('copper_ore', 'raw_copper:2-5', 1, 3)],
  ['gold_ore', ore('gold_ore', 'raw_gold', 2, 3)],
  ['spark_ore', ore('spark_ore', 'spark:4-5', 2, 3)],
  ['lapis_ore', ore('lapis_ore', 'lapis_lazuli:4-9', 1, 3)],
  ['diamond_ore', ore('diamond_ore', 'diamond', 2, 3)],
  ['emerald_ore', ore('emerald_ore', 'emerald', 2, 3)],
  ['darkslate', stone(3, { drops: 'cobbled_darkslate', tex: { top: 'darkslate_top', bottom: 'darkslate_top', side: 'darkslate' } })],
  ['cobbled_darkslate', stone(3.5)],
  ['darkslate_coal_ore', ore('darkslate_coal_ore', 'coal', 0, 4.5)],
  ['darkslate_iron_ore', ore('darkslate_iron_ore', 'raw_iron', 1, 4.5)],
  ['darkslate_copper_ore', ore('darkslate_copper_ore', 'raw_copper:2-5', 1, 4.5)],
  ['darkslate_gold_ore', ore('darkslate_gold_ore', 'raw_gold', 2, 4.5)],
  ['darkslate_spark_ore', ore('darkslate_spark_ore', 'spark:4-5', 2, 4.5)],
  ['darkslate_lapis_ore', ore('darkslate_lapis_ore', 'lapis_lazuli:4-9', 1, 4.5)],
  ['darkslate_diamond_ore', ore('darkslate_diamond_ore', 'diamond', 2, 4.5)],
  ['darkslate_emerald_ore', ore('darkslate_emerald_ore', 'emerald', 2, 4.5)],
  ['granite', stone(1.5)], ['diorite', stone(1.5)], ['andesite', stone(1.5)], ['tuff', stone(1.5)],
  ['sandstone', stone(0.8, { tex: { top: 'sandstone_top', bottom: 'sandstone_bottom', side: 'sandstone' } })],
  ['red_sandstone', stone(0.8, { tex: { top: 'red_sandstone_top', bottom: 'red_sandstone_top', side: 'red_sandstone' } })],
  ['cut_sandstone', stone(0.8, { tex: { top: 'sandstone_top', bottom: 'sandstone_top', side: 'cut_sandstone' } })],
  ['chiseled_sandstone', stone(0.8, { tex: { top: 'sandstone_top', bottom: 'sandstone_top', side: 'chiseled_sandstone' } })],
  ['snow_block', soil(0.2, { tex: 'snow', tier: 0 })],
  ['snow', soil(0.1, { model: 'snow', tex: 'snow', opaque: false, solid: false, replaceable: true, drops: 'none', support: 'solid' })],
  ['ice', stone(0.5, { tier: -1, drops: 'none', slippery: 0.98, skyLight: true })],
  ['packed_ice', stone(0.5, { tier: -1, drops: 'none', slippery: 0.98 })],
  ['short_grass', plant({ tint: 'grass', replaceable: true, drops: 'seeds_special' })],
  ['fern', plant({ tint: 'grass', replaceable: true, drops: 'none' })],
  ['dandelion', plant()], ['poppy', plant()], ['blue_orchid', plant()], ['allium', plant()],
  ['azure_bluet', plant()], ['oxeye_daisy', plant()], ['cornflower', plant()],
  ['dead_bush', plant({ replaceable: true, support: 'sand_plant', drops: 'stick:0-2' })],
  ['sugar_cane', plant({ support: 'cane', tint: 'grass' })],
  ['cactus', { model: 'cactus', layer: 'cutout', opaque: false, hardness: 0.4, support: 'cactus', tex: { top: 'cactus_top', bottom: 'cactus_bottom', side: 'cactus_side' }, damageOnTouch: 1 }],
  ['brown_mushroom', plant({ support: 'solid' })], ['red_mushroom', plant({ support: 'solid' })],
  ['lily_pad', { model: 'flat', layer: 'cutout', solid: false, opaque: false, hardness: 0, tint: 'foliage', support: 'water', swordFast: true }],
  ['pumpkin', wood(1, { tex: { top: 'pumpkin_top', bottom: 'pumpkin_top', side: 'pumpkin_side' }, swordFast: true })],
  ['melon', wood(1, { tex: { top: 'melon_top', bottom: 'melon_top', side: 'melon_side' }, swordFast: true, drops: 'melon_slice:3-7' })],
  ['terracotta', stone(1.25)], ['orange_terracotta', stone(1.25)], ['yellow_terracotta', stone(1.25)],
  ['brown_terracotta', stone(1.25)], ['red_terracotta', stone(1.25)], ['white_terracotta', stone(1.25)],
  ['light_gray_terracotta', stone(1.25)],
  ['podzol', soil(0.5, { tex: { top: 'podzol_top', bottom: 'dirt', side: 'podzol_side' }, drops: 'dirt' })],
  ['coarse_dirt', soil(0.5)],
  ['mossy_cobblestone', stone(2)], ['stone_bricks', stone(1.5)], ['mossy_stone_bricks', stone(1.5)],
  ['cracked_stone_bricks', stone(1.5)], ['chiseled_stone_bricks', stone(1.5)],
  ['glass', { hardness: 0.3, layer: 'cutout', opaque: false, drops: 'none', cullSame: true }],
  ['glass_pane', { model: 'pane', hardness: 0.3, layer: 'cutout', opaque: false, drops: 'none', tex: 'glass' }],
  ['crafting_table', wood(2.5, { tex: { top: 'crafting_table_top', bottom: 'oak_planks', side: 'crafting_table_side', front: 'crafting_table_front' }, interact: 'crafting', fuel: 300 })],
  ['furnace', stone(3.5, { tex: { top: 'furnace_top', bottom: 'furnace_top', side: 'furnace_side', front: 'furnace_front' }, facing: true, interact: 'furnace', litFront: 'furnace_front_on' })],
  ['chest', wood(2.5, { model: 'chest', opaque: false, tex: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side', front: 'chest_front' }, facing: true, interact: 'chest', fuel: 300 })],
  ['bookshelf', wood(1.5, { tex: { top: 'oak_planks', bottom: 'oak_planks', side: 'bookshelf' }, fuel: 300 })],
  ['torch', { model: 'torch', layer: 'cutout', solid: false, opaque: false, hardness: 0, light: 14, support: 'torch', selBox: true }],
  ['oak_fence', wood(2, { model: 'fence', opaque: false, tex: 'oak_planks', fuel: 300, fence: true })],
  ['spruce_fence', wood(2, { model: 'fence', opaque: false, tex: 'spruce_planks', fuel: 300, fence: true })],
  ['dark_oak_fence', wood(2, { model: 'fence', opaque: false, tex: 'dark_oak_planks', fuel: 300, fence: true })],
  ['oak_door', wood(3, { model: 'door', layer: 'cutout', opaque: false, tex: { top: 'oak_door_top', bottom: 'oak_door_bottom' }, interact: 'door', door: true })],
  ['spruce_door', wood(3, { model: 'door', layer: 'cutout', opaque: false, tex: { top: 'spruce_door_top', bottom: 'spruce_door_bottom' }, interact: 'door', door: true })],
  ['dark_oak_door', wood(3, { model: 'door', layer: 'cutout', opaque: false, tex: { top: 'dark_oak_door_top', bottom: 'dark_oak_door_bottom' }, interact: 'door', door: true })],
  ['oak_stairs', wood(2, { model: 'stairs', opaque: false, tex: 'oak_planks', facing: true, fuel: 300 })],
  ['spruce_stairs', wood(2, { model: 'stairs', opaque: false, tex: 'spruce_planks', facing: true, fuel: 300 })],
  ['dark_oak_stairs', wood(2, { model: 'stairs', opaque: false, tex: 'dark_oak_planks', facing: true, fuel: 300 })],
  ['cobblestone_stairs', stone(2, { model: 'stairs', opaque: false, tex: 'cobblestone', facing: true })],
  ['sandstone_stairs', stone(0.8, { model: 'stairs', opaque: false, tex: { top: 'sandstone_top', bottom: 'sandstone_bottom', side: 'sandstone' }, facing: true })],
  ['stone_brick_stairs', stone(1.5, { model: 'stairs', opaque: false, tex: 'stone_bricks', facing: true })],
  ['birch_stairs', wood(2, { model: 'stairs', opaque: false, tex: 'birch_planks', facing: true, fuel: 300 })],
  ['acacia_stairs', wood(2, { model: 'stairs', opaque: false, tex: 'acacia_planks', facing: true, fuel: 300 })],
  ['jungle_stairs', wood(2, { model: 'stairs', opaque: false, tex: 'jungle_planks', facing: true, fuel: 300 })],
  ['smooth_stone', stone(2)],
  ['oak_slab', wood(2, { model: 'slab', opaque: false, tex: 'oak_planks', full: 'oak_planks', fuel: 150 })],
  ['spruce_slab', wood(2, { model: 'slab', opaque: false, tex: 'spruce_planks', full: 'spruce_planks', fuel: 150 })],
  ['cobblestone_slab', stone(2, { model: 'slab', opaque: false, tex: 'cobblestone', full: 'cobblestone' })],
  ['stone_brick_slab', stone(2, { model: 'slab', opaque: false, tex: 'stone_bricks', full: 'stone_bricks' })],
  ['sandstone_slab', stone(2, { model: 'slab', opaque: false, tex: { top: 'sandstone_top', bottom: 'sandstone_bottom', side: 'sandstone' }, full: 'sandstone' })],
  ['dark_oak_slab', wood(2, { model: 'slab', opaque: false, tex: 'dark_oak_planks', full: 'dark_oak_planks', fuel: 150 })],
  ['smooth_stone_slab', stone(2, { model: 'slab', opaque: false, tex: { top: 'smooth_stone', bottom: 'smooth_stone', side: 'smooth_stone_slab_side' }, full: 'smooth_stone' })],
  ['dirt_path', soil(0.65, { model: 'path', opaque: false, tex: { top: 'dirt_path_top', bottom: 'dirt', side: 'dirt_path_side' }, drops: 'dirt' })],
  ['farmland', soil(0.6, { model: 'path', opaque: false, tex: { top: 'farmland', bottom: 'dirt', side: 'dirt' }, drops: 'dirt' })],
  ['wheat', plant({ support: 'farmland', drops: 'crop_special', item: false, crop: { stages: 8, tex: ['wheat_0', 'wheat_0', 'wheat_1', 'wheat_1', 'wheat_2', 'wheat_2', 'wheat_2', 'wheat_3'] } })],
  ['carrots', plant({ support: 'farmland', drops: 'crop_special', item: false, crop: { stages: 8, tex: ['carrots_0', 'carrots_0', 'carrots_1', 'carrots_1', 'carrots_2', 'carrots_2', 'carrots_2', 'carrots_3'] } })],
  ['potatoes', plant({ support: 'farmland', drops: 'crop_special', item: false, crop: { stages: 8, tex: ['potatoes_0', 'potatoes_0', 'potatoes_1', 'potatoes_1', 'potatoes_2', 'potatoes_2', 'potatoes_2', 'potatoes_3'] } })],
  ['hay_block', { hardness: 0.5, tool: 'hoe', tex: { top: 'hay_block_top', bottom: 'hay_block_top', side: 'hay_block_side' } }],
  ['white_wool', { hardness: 0.8, shearsFast: true }], ['red_wool', { hardness: 0.8, shearsFast: true }],
  ['blue_wool', { hardness: 0.8, shearsFast: true }], ['gray_wool', { hardness: 0.8, shearsFast: true }],
  ['white_carpet', { model: 'carpet', hardness: 0.1, solid: true, opaque: false, tex: 'white_wool', support: 'any' }],
  ['red_carpet', { model: 'carpet', hardness: 0.1, solid: true, opaque: false, tex: 'red_wool', support: 'any' }],
  ['blue_carpet', { model: 'carpet', hardness: 0.1, solid: true, opaque: false, tex: 'blue_wool', support: 'any' }],
  ['gray_carpet', { model: 'carpet', hardness: 0.1, solid: true, opaque: false, tex: 'gray_wool', support: 'any' }],
  ['obsidian', stone(50, { tier: 3 })],
  ['iron_block', stone(5, { tier: 1 })], ['gold_block', stone(3, { tier: 2 })], ['diamond_block', stone(5, { tier: 2 })],
  ['emerald_block', stone(5, { tier: 2 })], ['coal_block', stone(5, { tier: 0, fuel: 16000 })], ['lapis_block', stone(3, { tier: 1 })],
  ['spark_block', stone(5, { tier: 0, rs: 'block' })], ['copper_block', stone(3, { tier: 1 })],
  ['cobweb', { model: 'cross', layer: 'cutout', solid: false, opaque: false, hardness: 4, tool: 'sword', tier: 0, drops: 'string', web: true, shearsFast: true }],
  ['rail', { model: 'rail', layer: 'cutout', solid: false, opaque: false, hardness: 0.7, tool: 'pickaxe', support: 'rs_floor', rs: 'rail', rail: 'plain', tex: { all: 'rail', corner: 'rail_corner' }, icon: 'rail' }],
  ['tnt', { hardness: 0, rs: 'tnt', tex: { top: 'tnt_top', bottom: 'tnt_bottom', side: 'tnt_side' } }],
  ['vine', { model: 'vine', layer: 'cutout', solid: false, opaque: false, hardness: 0.2, tool: 'axe', tint: 'foliage', replaceable: true, drops: 'none', swordFast: true, facing: true, climbable: true }],
  ['calcite', stone(0.75)],
  ['spawner', stone(5, { layer: 'cutout', opaque: false, drops: 'none' })],
  ...WOODS.map(w => [w + '_sapling', plant({ sapling: w, fuel: 100 })]),
  ['stone_pressure_plate', stone(0.5, { model: 'rs', layer: 'cutout', solid: false, opaque: false, tex: 'stone', support: 'solid', rs: 'plate', mobsOnly: true })],
  ['acacia_fence', wood(2, { model: 'fence', opaque: false, tex: 'acacia_planks', fuel: 300, fence: true })],
  ['ladder', wood(0.4, { model: 'vine', layer: 'cutout', solid: false, opaque: false, facing: true, climbable: true, support: 'wall' })],
  // appended later (keep order). Beds: meta bits 0-1 = facing (foot -> head), bit 2 = head half
  ...['red', 'blue', 'gray', 'white'].map(c => [c + '_bed', { model: 'bed', hardness: 0.2, opaque: false, bed: c, support: 'bed', facing: true, tex: c + '_bed_side', maxStack: 1 }]),
  // appended later (keep order)
  ['carved_pumpkin', wood(1, { tex: { top: 'pumpkin_top', bottom: 'pumpkin_top', side: 'pumpkin_side', front: 'carved_pumpkin_face' }, facing: true, swordFast: true })],
  // appended later (keep order). Fire: meta = age 0-15. Star portal frame: bits 0-1 facing, bit 2 = eye inserted.
  // Wraith lantern: meta 1 = hanging. Hush shrieker: meta 1 = can summon a deepwatcher (generated in hushed cities).
  ['fire', { model: 'fire', layer: 'cutout', solid: false, opaque: false, hardness: 0, light: 15, replaceable: true, item: false, selectable: false, drops: 'none', support: 'fire' }],
  ['cinderstone', stone(0.4, { infiniteFire: true })],
  ['tearstone', stone(50, { tier: 3, light: 10 })],
  ['starstone', stone(3)],
  ['star_portal_frame', { model: 'frame', hardness: -1, opaque: false, facing: true, light: 1, frame: true, tex: { top: 'star_portal_frame_top', bottom: 'starstone', side: 'star_portal_frame_side' } }],
  ['iron_bars', stone(5, { model: 'pane', layer: 'cutout', opaque: false, tex: 'iron_bars', sound: 'metal' })],
  ['tidestone', stone(1.5)], ['tidestone_bricks', stone(1.5)], ['dark_tidestone', stone(1.5)],
  ['tide_lantern', { hardness: 0.3, light: 15, drops: 'tidestone_crystals:2-3', sound: 'glass' }],
  ['sponge', { hardness: 0.6, tool: 'hoe' }], ['wet_sponge', { hardness: 0.6, tool: 'hoe' }],
  ['polished_darkslate', stone(3.5)], ['darkslate_bricks', stone(3.5)], ['cracked_darkslate_bricks', stone(3.5)],
  ['darkslate_tiles', stone(3.5)], ['chiseled_darkslate', stone(3.5)],
  ['darkslate_brick_stairs', stone(3.5, { model: 'stairs', opaque: false, tex: 'darkslate_bricks', facing: true })],
  ['darkslate_brick_slab', stone(3.5, { model: 'slab', opaque: false, tex: 'darkslate_bricks', full: 'darkslate_bricks' })],
  ['hush', { hardness: 0.2, tool: 'hoe', sound: 'cloth' }],
  ['hush_sensor', { model: 'sensor', rs: 'hush', hardness: 1.5, tool: 'hoe', opaque: false, light: 1, hush: true, tex: { top: 'hush_sensor_top', bottom: 'hush', side: 'hush_sensor_side' } }],
  ['hush_shrieker', { model: 'sensor', hardness: 3, tool: 'hoe', opaque: false, hush: true, shrieker: true, tex: { top: 'hush_shrieker_top', bottom: 'hush', side: 'hush_shrieker_side' } }],
  ['wraith_lantern', stone(3.5, { model: 'lantern', layer: 'cutout', opaque: false, light: 10, support: 'lantern', tex: 'wraith_lantern', sound: 'metal' })],
  // appended later (keep order). Anvils: bits 0-1 facing, fall like sand, damage 12% per use (anvil -> chipped -> damaged -> gone).
  // Grindstone: bits 0-1 facing. Frosted ice: meta = age 0-3 (melts into water). Wraith sand/soil: wraith stride works on them.
  ['enchanting_table', stone(5, { model: 'table', opaque: false, light: 7, interact: 'enchanting', tex: { top: 'enchanting_table_top', bottom: 'enchanting_table_bottom', side: 'enchanting_table_side' } })],
  ['anvil', stone(5, { model: 'anvil', opaque: false, facing: true, gravity: true, interact: 'anvil', anvil: 0, sound: 'metal', tex: { top: 'anvil_top', bottom: 'anvil', side: 'anvil' } })],
  ['chipped_anvil', stone(5, { model: 'anvil', opaque: false, facing: true, gravity: true, interact: 'anvil', anvil: 1, sound: 'metal', tex: { top: 'chipped_anvil_top', bottom: 'anvil', side: 'anvil' } })],
  ['damaged_anvil', stone(5, { model: 'anvil', opaque: false, facing: true, gravity: true, interact: 'anvil', anvil: 2, sound: 'metal', tex: { top: 'damaged_anvil_top', bottom: 'anvil', side: 'anvil' } })],
  ['grindstone', stone(2, { model: 'grindstone', opaque: false, facing: true, interact: 'grindstone', tex: { top: 'grindstone_side', bottom: 'grindstone_side', side: 'grindstone_side' } })],
  ['frosted_ice', stone(0.5, { tier: -1, drops: 'none', slippery: 0.98, skyLight: true, item: false, frosted: true })],
  ['wraith_sand', soil(0.5, { speedFactor: 0.4, wraith: true, sound: 'sand' })],
  ['wraith_soil', soil(0.5, { wraith: true })],
  // appended later (keep order): the Cinderdeep (cinder.js). Cinder portal: meta 0 = sheet along x, 1 = along z.
  // Cinder wart: meta = age 0-3. Basalt, stems, bone block: axis like logs. Wraith fire: stays lit on wraith sand/soil.
  ['cinder_portal', { model: 'portal', layer: 'translucent', solid: false, opaque: false, hardness: -1, light: 11, item: false, selectable: false, drops: 'none', support: 'portal', cullSame: true }],
  ['cinder_bricks', stone(2)],
  ['red_cinder_bricks', stone(2)],
  ['cinder_brick_fence', stone(2, { model: 'fence', opaque: false, tex: 'cinder_bricks', fence: true })],
  ['cinder_brick_stairs', stone(2, { model: 'stairs', opaque: false, tex: 'cinder_bricks', facing: true })],
  ['cinder_brick_slab', stone(2, { model: 'slab', opaque: false, tex: 'cinder_bricks', full: 'cinder_bricks' })],
  ['cinder_quartz_ore', ore('cinder_quartz_ore', 'quartz', 0, 3)],
  ['cinder_gold_ore', ore('cinder_gold_ore', 'gold_nugget:2-6', 0, 3)],
  ['relic_slag', stone(30, { tier: 3, tex: { top: 'relic_slag_top', bottom: 'relic_slag_top', side: 'relic_slag_side' }, fireproof: true })],
  ['lightstone', { hardness: 0.3, light: 15, drops: 'lightstone_dust:2-4', sound: 'glass' }],
  ['magma_block', stone(0.5, { light: 3, magma: true })],
  ['basalt', stone(1.25, { tex: { end: 'basalt_top', side: 'basalt_side' }, axis: true })],
  ['polished_basalt', stone(1.25, { tex: { end: 'polished_basalt_top', side: 'polished_basalt_side' }, axis: true })],
  ['charstone', stone(1.5, { tex: { top: 'charstone_top', bottom: 'charstone_top', side: 'charstone' } })],
  ['polished_charstone_bricks', stone(1.5)],
  ['cracked_polished_charstone_bricks', stone(1.5)],
  ['chiseled_polished_charstone', stone(1.5)],
  ['gilded_charstone', stone(1.5, { drops: 'gilded_special' })],
  ['polished_charstone_brick_stairs', stone(1.5, { model: 'stairs', opaque: false, tex: 'polished_charstone_bricks', facing: true })],
  ['polished_charstone_brick_slab', stone(1.5, { model: 'slab', opaque: false, tex: 'polished_charstone_bricks', full: 'polished_charstone_bricks' })],
  ['scarlet_sporeturf', stone(0.4, { tier: 0, tex: { top: 'scarlet_sporeturf', bottom: 'cinderstone', side: 'scarlet_sporeturf_side' }, drops: 'cinderstone', sporeturf: 'scarlet' })],
  ['gloam_sporeturf', stone(0.4, { tier: 0, tex: { top: 'gloam_sporeturf', bottom: 'cinderstone', side: 'gloam_sporeturf_side' }, drops: 'cinderstone', sporeturf: 'gloam' })],
  ['scarlet_stem', wood(2, { tex: { end: 'scarlet_stem_top', side: 'scarlet_stem' }, axis: true, stem: true })],
  ['gloam_stem', wood(2, { tex: { end: 'gloam_stem_top', side: 'gloam_stem' }, axis: true, stem: true })],
  ['scarlet_planks', wood(2)],
  ['gloam_planks', wood(2)],
  ['cinder_wart_block', { hardness: 1, tool: 'hoe' }],
  ['gloam_wart_block', { hardness: 1, tool: 'hoe' }],
  ['glowcap', { hardness: 1, tool: 'hoe', light: 15 }],
  ['scarlet_fungus', plant({ support: 'fungus', fungus: 'scarlet' })],
  ['gloam_fungus', plant({ support: 'fungus', fungus: 'gloam' })],
  ['scarlet_roots', plant({ support: 'fungus', replaceable: true })],
  ['gloam_roots', plant({ support: 'fungus', replaceable: true })],
  ['bleeding_vines', plant({ support: 'ceiling', climbable: true, drops: 'none' })],
  ['spiral_vines', plant({ support: 'twisting', climbable: true, drops: 'none' })],
  ['cinder_wart', plant({ support: 'wraith_sand', drops: 'wart_special', item: false, wart: true, swordFast: false, crop: { stages: 4, tex: ['cinder_wart_0', 'cinder_wart_1', 'cinder_wart_1', 'cinder_wart_2', 'cinder_wart_2', 'cinder_wart_2', 'cinder_wart_2', 'cinder_wart_2'] } })],
  ['quartz_block', stone(0.8, { tex: { top: 'quartz_block_top', bottom: 'quartz_block_top', side: 'quartz_block_side' } })],
  ['bone_block', stone(2, { tex: { end: 'bone_block_top', side: 'bone_block_side' }, axis: true })],
  ['wraith_fire', { model: 'fire', layer: 'cutout', solid: false, opaque: false, hardness: 0, light: 10, replaceable: true, item: false, selectable: false, drops: 'none', support: 'wraith_fire' }],
  ['chain', stone(5, { model: 'cross', layer: 'cutout', solid: false, opaque: false, tex: 'chain', sound: 'metal' })],
  ['smithing_table', wood(2.5, { tex: { top: 'smithing_table_top', bottom: 'smithing_table_bottom', side: 'smithing_table_side', front: 'smithing_table_front' }, interact: 'smithing', fuel: 300 })],
  // villager job sites (2026-12-07). Smoker / blast furnace cook twice as fast but only food / ores and metal; the barrel is a 27-slot container.
  // A 'custom' model takes its boxes from def.shape ([x0,y0,z0,x1,y1,z1, tex?] in block units).
  ['lectern', wood(2.5, { model: 'rs', rs: 'lectern', interact: 'rs', opaque: false, facing: true, tex: { top: 'lectern_top', bottom: 'oak_planks', side: 'lectern_side', front: 'lectern_front' },
    shape: [[0, 0, 0, 1, 0.125, 1, 'lectern_base'], [0.25, 0.125, 0.25, 0.75, 0.8125, 0.75], [0, 0.8125, 0, 1, 1, 1, 'lectern_top']], fuel: 300 })],
  ['composter', wood(0.6, { model: 'custom', opaque: false, tex: { top: 'composter_top', bottom: 'composter_bottom', side: 'composter_side' },
    shape: [[0, 0, 0, 1, 0.125, 1, 'composter_compost'], [0, 0, 0, 0.125, 1, 1], [0.875, 0, 0, 1, 1, 1], [0.125, 0, 0, 0.875, 1, 0.125], [0.125, 0, 0.875, 0.875, 1, 1]], fuel: 300 })],
  ['barrel', wood(2.5, { tex: { top: 'barrel_top', bottom: 'barrel_bottom', side: 'barrel_side' }, interact: 'chest', fuel: 300 })],
  ['smoker', stone(3.5, { tex: { top: 'smoker_top', bottom: 'smoker_bottom', side: 'smoker_side', front: 'smoker_front' }, facing: true, interact: 'furnace', cook: 'food', litFront: 'smoker_front_on' })],
  ['blast_furnace', stone(3.5, { tex: { top: 'blast_furnace_top', bottom: 'blast_furnace_top', side: 'blast_furnace_side', front: 'blast_furnace_front' }, facing: true, interact: 'furnace', cook: 'blast', litFront: 'blast_furnace_front_on' })],
  ['loom', wood(2.5, { tex: { top: 'loom_top', bottom: 'loom_bottom', side: 'loom_side', front: 'loom_front' }, facing: true, fuel: 300 })],
  ['stonecutter', stone(3.5, { model: 'custom', opaque: false, facing: true, tex: { top: 'stonecutter_top', bottom: 'stonecutter_bottom', side: 'stonecutter_side' },
    shape: [[0, 0, 0, 1, 0.5625, 1], [0.0625, 0.5625, 0.4375, 0.9375, 1, 0.5625, 'stonecutter_saw']] })],
  ['cauldron', stone(2, { model: 'custom', opaque: false, tex: { top: 'cauldron_top', bottom: 'cauldron_bottom', side: 'cauldron_side' }, sound: 'metal',
    shape: [[0, 0.1875, 0, 1, 0.3125, 1, 'cauldron_inner'], [0, 0, 0, 0.125, 1, 1], [0.875, 0, 0, 1, 1, 1], [0.125, 0, 0, 0.875, 1, 0.125], [0.125, 0, 0.875, 0.875, 1, 1]] })],
  ['brewing_stand', stone(0.5, { model: 'custom', opaque: false, light: 1, interact: 'brewing', tex: { top: 'brewing_stand_base', bottom: 'brewing_stand_base', side: 'brewing_stand_base' },
    shape: [[0.0625, 0, 0.0625, 0.4375, 0.125, 0.4375], [0.5625, 0, 0.3125, 0.9375, 0.125, 0.6875], [0.0625, 0, 0.5625, 0.4375, 0.125, 0.9375], [0.4375, 0, 0.4375, 0.5625, 0.875, 0.5625, 'brewing_stand_rod']] })],
  ['cartography_table', wood(2.5, { tex: { top: 'cartography_table_top', bottom: 'dark_oak_planks', side: 'cartography_table_side' }, fuel: 300 })],
  ['fletching_table', wood(2.5, { tex: { top: 'fletching_table_top', bottom: 'birch_planks', side: 'fletching_table_side', front: 'fletching_table_front' }, fuel: 300 })],
  // the Starreach (starreach.js). star_portal: the 3/4-high starfield in stronghold portal rooms and the exit portal
  ['star_portal', { model: 'custom', shape: [[0, 0, 0, 1, 0.75, 1]], layer: 'opaque', solid: false, opaque: false, hardness: -1, light: 15, item: false, selectable: false, drops: 'none', cullSame: true }],
  ['dragon_egg', { model: 'custom', layer: 'cutout', opaque: false, hardness: 3, light: 1, gravity: true,
    shape: [[6, 15, 6, 10, 16, 10], [5, 14, 5, 11, 15, 11], [4, 13, 4, 12, 14, 12], [3, 11, 3, 13, 13, 13], [2, 8, 2, 14, 11, 14], [1, 3, 1, 15, 8, 15], [2, 1, 2, 14, 3, 14], [3, 0, 3, 13, 1, 13]].map(b => b.map(v => v / 16)) }],
  // the outer Starreach (starreach.js): gateways, star city blocks, chime plants (meta bit 0 = chime flower)
  ['star_gateway', { model: 'custom', shape: [[0, 0, 0, 1, 1, 1]], layer: 'opaque', solid: false, opaque: false, hardness: -1, light: 15, item: false, selectable: false, drops: 'none', cullSame: true }],
  ['violite_block', stone(1.5)],
  ['violite_pillar', stone(1.5, { tex: { end: 'violite_pillar_top', side: 'violite_pillar' }, axis: true })],
  ['violite_stairs', stone(1.5, { model: 'stairs', opaque: false, tex: 'violite_block', facing: true })],
  ['starstone_bricks', stone(3)],
  ['chime_plant', { model: 'chime', layer: 'cutout', opaque: false, hardness: 0.4, tool: 'axe', support: 'chime', drops: 'chime_special', tex: 'chime_plant' }],
  // ---- block ids 256+ (2026-12-08: states became id | meta << 10, so there are 1024 ids). Blocks 256+ get their items from
  // items.js blockItems(). Spark (spark.js). `rs` = the component kind; `facing6` meta bits 0-2 = direction
  // (0 down, 1 up, 2 north, 3 south, 4 west, 5 east). Model 'rs' takes its boxes from VF.Spark.shape.
  // wire: meta = power 0-15. Torches: meta like torches (0 standing, 1-4 on a wall); unlit torches are their own block.
  ['spark_wire', { model: 'rs', layer: 'cutout', solid: false, opaque: false, hardness: 0, item: false, drops: 'spark', support: 'rs_floor', rs: 'wire', tex: 'spark_dust' }],
  ['spark_torch', { model: 'torch', layer: 'cutout', solid: false, opaque: false, hardness: 0, light: 7, support: 'torch', selBox: true, rs: 'torch' }],
  ['unlit_spark_torch', { model: 'torch', layer: 'cutout', solid: false, opaque: false, hardness: 0, support: 'torch', selBox: true, rs: 'torch', item: false, drops: 'spark_torch', tex: 'spark_torch_off' }],
  // lever / buttons: bits 0-2 = the direction of the block they hang on (facing6), bit 3 = on, bit 4 = turned along x (floor/ceiling)
  ['lever', { model: 'rs', layer: 'cutout', solid: false, opaque: false, hardness: 0.5, support: 'rs_attach', rs: 'lever', interact: 'rs', tex: 'cobblestone', icon: 'lever' }],
  ['stone_button', stone(0.5, { model: 'rs', solid: false, opaque: false, tier: -1, support: 'rs_attach', rs: 'button', interact: 'rs', press: 20, tex: 'stone', icon: 'stone_button_icon' })],
  ['oak_button', wood(0.5, { model: 'rs', solid: false, opaque: false, support: 'rs_attach', rs: 'button', interact: 'rs', press: 30, arrows: true, tex: 'oak_planks', icon: 'oak_button_icon', fuel: 100 })],
  // pressure plates: meta = power 0-15
  ['oak_pressure_plate', wood(0.5, { model: 'rs', layer: 'cutout', solid: false, opaque: false, support: 'solid', rs: 'plate', tex: 'oak_planks', fuel: 300 })],
  ['light_weighted_pressure_plate', stone(0.5, { model: 'rs', layer: 'cutout', solid: false, opaque: false, support: 'solid', rs: 'plate', weighted: 1, tex: 'gold_block', sound: 'metal' })],
  ['heavy_weighted_pressure_plate', stone(0.5, { model: 'rs', layer: 'cutout', solid: false, opaque: false, support: 'solid', rs: 'plate', weighted: 10, tex: 'iron_block', sound: 'metal' })],
  // repeater: bits 0-1 = the way the signal goes out (0 N, 1 E, 2 S, 3 W), bits 2-3 = delay - 1, bit 4 = powered, bit 5 = locked.
  // comparator: bits 0-1 out, bit 2 = subtract mode, bit 3 = powered (its output strength is a block entity)
  ['repeater', { model: 'rs', layer: 'cutout', solid: true, opaque: false, hardness: 0, support: 'rs_floor', rs: 'repeater', interact: 'rs', tex: 'repeater', icon: 'repeater_icon' }],
  ['comparator', { model: 'rs', layer: 'cutout', solid: true, opaque: false, hardness: 0, support: 'rs_floor', rs: 'comparator', interact: 'rs', tex: 'comparator', icon: 'comparator_icon' }],
  // observer: facing6 = the side its face looks at, bit 3 = pulsing (the output is the back)
  ['observer', stone(3, { facing6: true, rs: 'observer', iconMeta: 3, tex: { front: 'observer_front', back: 'observer_back', backOn: 'observer_back_on', side: 'observer_side', top: 'observer_top' } })],
  // pistons: facing6 = the way it pushes, bit 3 = extended. Head: facing6, bit 3 = sticky. A moving block keeps its state in a block entity.
  ['piston', { model: 'rs', hardness: 1.5, tool: 'pickaxe', opaque: false, facing6: true, rs: 'piston', iconMeta: 1, tex: { front: 'piston_top', back: 'piston_bottom', side: 'piston_side', frontOn: 'piston_inner' } }],
  ['sticky_piston', { model: 'rs', hardness: 1.5, tool: 'pickaxe', opaque: false, facing6: true, rs: 'piston', sticky: true, iconMeta: 1, tex: { front: 'piston_top_sticky', back: 'piston_bottom', side: 'piston_side', frontOn: 'piston_inner' } }],
  ['piston_head', { model: 'rs', hardness: 1.5, tool: 'pickaxe', opaque: false, facing6: true, rs: 'head', item: false, drops: 'none', tex: { front: 'piston_top', frontOn: 'piston_top_sticky', back: 'piston_top', side: 'piston_side' } }],
  ['moving_piston', { model: 'rs', hardness: -1, opaque: false, rs: 'moving', item: false, selectable: false, drops: 'none', tex: 'piston_side' }],
  // dispenser / dropper / crafter: facing6, bit 3 = triggered. Hopper: bits 0-2 = output (0 down, 2-5 sides), bit 3 = locked by power.
  ['dispenser', stone(3.5, { facing6: true, rs: 'dispenser', interact: 'container', container: 9, iconMeta: 3, tex: { front: 'dispenser_front', frontV: 'dispenser_front_vertical', side: 'furnace_side', top: 'furnace_top' } })],
  ['dropper', stone(3.5, { facing6: true, rs: 'dropper', interact: 'container', container: 9, iconMeta: 3, tex: { front: 'dropper_front', frontV: 'dropper_front_vertical', side: 'furnace_side', top: 'furnace_top' } })],
  ['hopper', stone(3, { model: 'rs', opaque: false, rs: 'hopper', interact: 'container', container: 5, sound: 'metal', icon: 'hopper_icon', tex: { top: 'hopper_top', side: 'hopper_outside', bottom: 'hopper_outside' } })],
  ['spark_lamp', { hardness: 0.3, rs: 'lamp', sound: 'glass' }],
  ['lit_spark_lamp', { hardness: 0.3, rs: 'lamp', light: 15, item: false, drops: 'spark_lamp', sound: 'glass', tex: 'spark_lamp_on' }],
  // tone block: bits 0-4 = note 0-24, bit 5 = powered
  ['tone_block', wood(0.8, { rs: 'note', interact: 'rs', fuel: 300 })],
  // daylight detector: bits 0-3 = power, bit 4 = inverted
  ['daylight_detector', wood(0.2, { model: 'rs', opaque: false, rs: 'daylight', interact: 'rs', fuel: 300, tex: { top: 'daylight_detector_top', side: 'daylight_detector_side', bottom: 'daylight_detector_side' } })],
  // target: meta = power 0-15 (for a few ticks after a hit)
  ['target', { hardness: 0.5, tool: 'hoe', rs: 'target', tex: { top: 'target_top', bottom: 'target_top', side: 'target_side' } }],
  // tripwire hook: bits 0-1 = the way it faces (out of the wall), bit 2 = hooked up, bit 3 = on. Tripwire: bit 0 = pressed, bit 1 = hooked up.
  ['tripwire_hook', { model: 'rs', layer: 'cutout', solid: false, opaque: false, hardness: 0, support: 'rs_hook', rs: 'hook', tex: 'oak_planks', icon: 'tripwire_hook_icon' }],
  ['tripwire', { model: 'rs', layer: 'cutout', solid: false, opaque: false, hardness: 0, item: false, drops: 'string', rs: 'tripwire', tex: 'tripwire', replaceable: false }],
  ['trapped_chest', wood(2.5, { model: 'chest', opaque: false, tex: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side', front: 'trapped_chest_front' }, facing: true, interact: 'chest', rs: 'trapped', fuel: 300 })],
  ['iron_door', stone(5, { tier: 0, model: 'door', layer: 'cutout', opaque: false, tex: { top: 'iron_door_top', bottom: 'iron_door_bottom' }, door: true, rs: 'door', sound: 'metal' })],
  // trapdoors: bits 0-1 = facing (the hinge is on the far side), bit 2 = open, bit 3 = top half, bit 4 = powered. Gate: bits 0-1, bit 2 open, bit 4 powered.
  ['oak_trapdoor', wood(3, { model: 'rs', layer: 'cutout', opaque: false, rs: 'trapdoor', interact: 'rs', tex: 'oak_trapdoor', icon: 'oak_trapdoor', fuel: 300 })],
  ['iron_trapdoor', stone(5, { tier: 0, model: 'rs', layer: 'cutout', opaque: false, rs: 'trapdoor', iron: true, tex: 'iron_trapdoor', icon: 'iron_trapdoor', sound: 'metal' })],
  ['oak_fence_gate', wood(2, { model: 'rs', opaque: false, rs: 'gate', interact: 'rs', fence: true, tex: 'oak_planks', icon: 'oak_fence_gate_icon', fuel: 300 })],
  ['slime_block', { hardness: 0, layer: 'translucent', opaque: false, cullSame: true, sticky: 'slime', bounce: true, sound: 'cloth' }],
  ['honey_block', { hardness: 0, layer: 'translucent', opaque: false, cullSame: true, sticky: 'honey', speedFactor: 0.4, honey: true, sound: 'cloth', tex: { top: 'honey_block_top', bottom: 'honey_block_top', side: 'honey_block_side' } }],
  ['crafter', stone(1.5, { facing6: true, rs: 'crafter', interact: 'container', container: 9, iconMeta: 1, tex: { front: 'crafter_front', back: 'crafter_bottom', side: 'crafter_side', top: 'crafter_side' } })],
  // railcart rails (railcarts.js): meta = shape 0-5 | 8 powered
  ['powered_rail', { model: 'rail', layer: 'cutout', solid: false, opaque: false, hardness: 0.7, tool: 'pickaxe', support: 'rs_floor', rs: 'prail', rail: 'powered', tex: { all: 'powered_rail', on: 'powered_rail_on' }, icon: 'powered_rail' }],
  ['detector_rail', { model: 'rail', layer: 'cutout', solid: false, opaque: false, hardness: 0.7, tool: 'pickaxe', support: 'rs_floor', rs: 'detector', rail: 'detector', tex: { all: 'detector_rail', on: 'detector_rail_on' }, icon: 'detector_rail' }],
  ['activator_rail', { model: 'rail', layer: 'cutout', solid: false, opaque: false, hardness: 0.7, tool: 'pickaxe', support: 'rs_floor', rs: 'prail', rail: 'activator', tex: { all: 'activator_rail', on: 'activator_rail_on' }, icon: 'activator_rail' }],
  // jukebox (spark.js): meta 1 = playing; the disc is its one container slot
  ['jukebox', wood(2, { rs: 'jukebox', interact: 'rs', container: 1, tex: { top: 'jukebox_top', bottom: 'jukebox_side', side: 'jukebox_side' }, fuel: 300 })],
  // appended 2026-12-10 (keep order): new biomes, cave biomes and structures (wildgen.js, structures_new.js, provings.js).
  // Tall plants (double: true): meta 0 lower half, 1 upper half (variants carry the top textures). Pointed dripstone: bit 0 = hanging,
  // bits 1-2 = thickness (0 tip, 1 frustum, 2 middle, 3 base). Amethyst cluster: meta = stage (0 small bud .. 3 cluster).
  // Glow lichen: like a vine, meta = the side it clings to. Barkstalker heart: axis like a log, bit 2 = awake. Suspicious sand / gravel:
  // meta = archaeology table. Proving spawner: meta = mob kind (provings.js PROVING_MOBS). Vault: meta 1 = already opened.
  ...['mangrove', 'cherry', 'ghost_oak'].map(w => [w + '_log', wood(2, { tex: { end: w + '_log_top', side: w + '_log' }, axis: true, fuel: 300, isLog: true })]),
  ...['mangrove', 'cherry', 'ghost_oak'].map(w => [w + '_planks', wood(2, { fuel: 300 })]),
  ...[['mangrove', 'foliage', 'mangrove_propagule'], ['cherry', 'none'], ['ghost_oak', 'none'], ['azalea', 'none', 'azalea'], ['flowering_azalea', 'none', 'flowering_azalea']].map(([w, t, sap]) =>
    [w + '_leaves', { hardness: 0.2, tool: 'hoe', layer: 'cutout', opaque: false, tint: t, drops: 'leaves_special', sapDrop: sap, swordFast: true, isLeaves: true, shearsFast: true }]),
  ['mangrove_propagule', plant({ sapling: 'mangrove', fuel: 100 })],
  ['cherry_sapling', plant({ sapling: 'cherry', fuel: 100 })],
  ['ghost_oak_sapling', plant({ sapling: 'ghost_oak', fuel: 100 })],
  ['azalea', plant({ model: 'custom', sapling: 'azalea', solid: true, hardness: 0, shape: [[0, 0.5, 0, 1, 1, 1, 'azalea_top'], [0.4375, 0, 0.4375, 0.5625, 0.5, 0.5625, 'azalea_stem']], tex: { top: 'azalea_top', side: 'azalea_side', bottom: 'azalea_top' } })],
  ['flowering_azalea', plant({ model: 'custom', sapling: 'flowering_azalea', solid: true, hardness: 0, shape: [[0, 0.5, 0, 1, 1, 1, 'flowering_azalea_top'], [0.4375, 0, 0.4375, 0.5625, 0.5, 0.5625, 'azalea_stem']], tex: { top: 'flowering_azalea_top', side: 'flowering_azalea_side', bottom: 'azalea_top' } })],
  ['mangrove_roots', wood(0.7, { layer: 'cutout', opaque: false, fuel: 300 })],
  ['muddy_mangrove_roots', soil(0.7, { tex: { top: 'muddy_mangrove_roots_top', bottom: 'muddy_mangrove_roots_top', side: 'muddy_mangrove_roots_side' } })],
  ['mud', soil(0.5)], ['packed_mud', wood(1, { tool: 'pickaxe' })], ['mud_bricks', stone(1.5)],
  ['pink_petals', { model: 'carpet', layer: 'cutout', solid: false, opaque: false, hardness: 0, support: 'plant', replaceable: true, swordFast: true }],
  ['ghost_moss_block', soil(0.1, { tool: 'hoe', sound: 'cloth' })],
  ['ghost_moss_carpet', { model: 'carpet', solid: false, opaque: false, hardness: 0.1, support: 'solid', tex: 'ghost_moss_block', sound: 'cloth' }],
  ['hanging_ghost_moss', plant({ support: 'ceiling', replaceable: true })],
  ['barkstalker_heart', wood(10, { tex: { end: 'barkstalker_heart_top', side: 'barkstalker_heart' }, axis: true, drops: 'resin_clump:1-3' })],
  ['bamboo', plant({ model: 'custom', solid: true, hardness: 1, tool: 'axe', support: 'bamboo', shape: [[0.40625, 0, 0.40625, 0.59375, 1, 0.59375]], tex: { top: 'bamboo_top', bottom: 'bamboo_top', side: 'bamboo_stalk' }, fuel: 50 })],
  ['mycelium', soil(0.6, { tex: { top: 'mycelium_top', bottom: 'dirt', side: 'mycelium_side' }, drops: 'dirt' })],
  ['red_mushroom_block', wood(0.2, { drops: 'red_mushroom:0-2', fuel: 0 })],
  ['brown_mushroom_block', wood(0.2, { drops: 'brown_mushroom:0-2', fuel: 0 })],
  ['mushroom_stem', wood(0.2, { drops: 'none' })],
  ...[['sunflower', 'none'], ['lilac', 'none'], ['rose_bush', 'none'], ['peony', 'none'], ['tall_grass', 'grass'], ['large_fern', 'grass']].map(([n, t]) =>
    [n, plant({ double: true, support: 'double', tint: t, replaceable: t === 'grass', drops: t === 'grass' ? 'seeds_special' : undefined, tex: n + '_bottom' })]),
  ['blue_ice', stone(2.8, { tier: -1, drops: 'none', slippery: 0.989 })],
  ['moss_block', soil(0.1, { tool: 'hoe', sound: 'cloth' })],
  ['moss_carpet', { model: 'carpet', solid: false, opaque: false, hardness: 0.1, support: 'solid', tex: 'moss_block', sound: 'cloth' }],
  ['cave_vines', plant({ support: 'ceiling_vine', drops: 'none' })],
  ['cave_vines_lit', plant({ support: 'ceiling_vine', light: 14, drops: 'glow_berries', item: false })],
  ['spore_blossom', plant({ support: 'ceiling' })],
  ['big_tiltleaf', plant({ model: 'custom', solid: true, hardness: 0.1, tool: 'axe', support: 'tiltleaf', shape: [[0, 0.9375, 0, 1, 1, 1, 'big_tiltleaf_top'], [0.4375, 0, 0.4375, 0.5625, 0.9375, 0.5625, 'big_tiltleaf_stem']], tex: 'big_tiltleaf_top' })],
  ['small_tiltleaf', plant({ support: 'tiltleaf' })],
  ['rooted_dirt', soil(0.5)],
  ['hanging_roots', plant({ support: 'ceiling', replaceable: true })],
  ['glow_lichen', { model: 'vine', layer: 'cutout', solid: false, opaque: false, hardness: 0.2, light: 7, support: 'lichen', replaceable: true, drops: 'none', swordFast: true }],
  ['dripstone_block', stone(1.5)],
  ['pointed_dripstone', { model: 'cross', layer: 'cutout', solid: false, opaque: false, hardness: 1.5, tool: 'pickaxe', support: 'dripstone', tex: 'pointed_dripstone_up_tip' }],
  ['hush_vein', { model: 'carpet', layer: 'cutout', solid: false, opaque: false, hardness: 0.2, tool: 'hoe', support: 'solid', replaceable: true, drops: 'none' }],
  ['hush_catalyst', { hardness: 3, tool: 'hoe', light: 6, tex: { top: 'hush_catalyst_top', bottom: 'hush_catalyst_bottom', side: 'hush_catalyst_side' } }],
  ['amethyst_block', stone(1.5, { sound: 'glass' })], ['budding_amethyst', stone(1.5, { drops: 'none', sound: 'glass' })],
  ['amethyst_cluster', { model: 'cross', layer: 'cutout', solid: false, opaque: false, hardness: 1.5, tool: 'pickaxe', light: 5, drops: 'amethyst_shard:4', sound: 'glass' }],
  ['smooth_basalt', stone(1.25)],
  ['raw_iron_block', stone(5, { tier: 1 })], ['raw_copper_block', stone(5, { tier: 1 })], ['raw_gold_block', stone(5, { tier: 2 })],
  ['tuff_bricks', stone(1.5)], ['polished_tuff', stone(1.5)],
  ['chiseled_tuff', stone(1.5, { tex: { top: 'chiseled_tuff_top', bottom: 'chiseled_tuff_top', side: 'chiseled_tuff' } })],
  ['chiseled_tuff_bricks', stone(1.5, { tex: { top: 'chiseled_tuff_bricks_top', bottom: 'chiseled_tuff_bricks_top', side: 'chiseled_tuff_bricks' } })],
  ['tuff_brick_stairs', stone(1.5, { model: 'stairs', opaque: false, tex: 'tuff_bricks', facing: true })],
  ['tuff_brick_slab', stone(1.5, { model: 'slab', opaque: false, tex: 'tuff_bricks', full: 'tuff_bricks' })],
  ...['cut_copper', 'chiseled_copper', 'weathered_copper', 'weathered_cut_copper', 'oxidized_copper', 'oxidized_cut_copper'].map(n => [n, stone(3, { tier: 1, sound: 'metal' })]),
  ['copper_grate', stone(3, { tier: 1, layer: 'cutout', opaque: false, cullSame: true, sound: 'metal' })],
  ['oxidized_copper_grate', stone(3, { tier: 1, layer: 'cutout', opaque: false, cullSame: true, sound: 'metal' })],
  ['copper_bulb', stone(3, { tier: 1, sound: 'metal' })],
  ['lit_copper_bulb', stone(3, { tier: 1, light: 15, drops: 'copper_bulb', item: false, sound: 'metal' })],
  ['proving_spawner', { hardness: 50, tool: 'pickaxe', layer: 'cutout', opaque: false, drops: 'none', light: 4, sound: 'metal', tex: { top: 'proving_spawner_top', bottom: 'proving_spawner_top', side: 'proving_spawner_side' } }],
  ['vault', { hardness: 50, tool: 'pickaxe', layer: 'cutout', opaque: false, drops: 'none', light: 6, sound: 'metal', tex: { top: 'vault_top', bottom: 'vault_bottom', side: 'vault_side', front: 'vault_front' }, facing: true }],
  ['suspicious_sand', soil(0.25, { drops: 'none', tex: 'suspicious_sand', sound: 'sand' })],
  ['suspicious_gravel', soil(0.25, { drops: 'none', tex: 'suspicious_gravel' })],
];

// ---- the Sere (2026-12-16, js/sere.js): each Sere block copies an Frontier block's properties (hardness, tool, tier, model,
// flags) under its own name and textures. def.sereOf = the Frontier block it stands for; `from` = more Frontier blocks that
// turn into it when a Sere chunk is finished (sere.js remaps every finished chunk). Appended: never reorder.
const RAW = {}; for (const [n, p] of DEFS) RAW[n] = p;
const SERE_DEFS = [];
const sere = (name, base, extra, from) => SERE_DEFS.push([name, Object.assign({}, RAW[base], { tex: name, sereOf: base, sereFrom: from || [] }, extra)]);
sere('serestone', 'stone', { drops: 'cobbled_serestone' });
sere('cobbled_serestone', 'cobblestone', {}, ['mossy_cobblestone']);
sere('deep_serestone', 'darkslate', { drops: 'cobbled_deep_serestone', tex: { top: 'deep_serestone_top', bottom: 'deep_serestone_top', side: 'deep_serestone' } });
sere('cobbled_deep_serestone', 'cobbled_darkslate');
sere('veilstone', 'granite', {}, ['diorite', 'andesite', 'tuff']);
sere('glimmerstone', 'calcite');
sere('smooth_serestone', 'smooth_stone');
sere('sere_bricks', 'stone_bricks');
sere('cracked_sere_bricks', 'cracked_stone_bricks', {}, ['mossy_stone_bricks']);
sere('chiseled_sere_bricks', 'chiseled_stone_bricks');
sere('dusk_grass', 'grass_block', { tex: { top: 'dusk_grass_top', bottom: 'sere_soil', side: 'dusk_grass_side' }, drops: 'sere_soil' });
sere('sere_soil', 'dirt', {}, ['coarse_dirt', 'podzol', 'rooted_dirt']);
sere('sere_sand', 'sand');
sere('rust_sand', 'red_sand');
sere('siltstone', 'sandstone', { tex: { top: 'siltstone_top', bottom: 'siltstone_top', side: 'siltstone' } }, ['cut_sandstone', 'chiseled_sandstone']);
sere('rust_siltstone', 'red_sandstone', { tex: { top: 'rust_siltstone_top', bottom: 'rust_siltstone_top', side: 'rust_siltstone' } });
sere('sere_gravel', 'gravel');
sere('sere_clay', 'clay');
sere('ashfall', 'snow', { tex: 'ashfall_block' });
sere('ashfall_block', 'snow_block');
for (const o of ['coal', 'iron', 'copper', 'gold', 'spark', 'lapis', 'diamond', 'emerald']) {
  sere('sere_' + o + '_ore', o + '_ore');
  sere('deep_sere_' + o + '_ore', 'darkslate_' + o + '_ore');
}
// three Sere woods stand in for the Frontier's nine
const SERE_WOODS = { duskwood: ['oak', 'dark_oak', 'jungle', 'acacia', 'mangrove'], ashpine: ['spruce'], glimmerbark: ['birch', 'cherry', 'ghost_oak'] };
for (const [w, src] of Object.entries(SERE_WOODS)) {
  const b = src[0];
  sere(w + '_log', b + '_log', { tex: { end: w + '_log_top', side: w + '_log' } }, src.slice(1).map(s => s + '_log'));
  sere(w + '_planks', b + '_planks', {}, src.slice(1).map(s => s + '_planks'));
  sere(w + '_leaves', b + '_leaves', { tint: w === 'duskwood' ? 'foliage' : 'none', sapDrop: w + '_sapling' },
    src.slice(1).map(s => s + '_leaves').concat(w === 'duskwood' ? ['azalea_leaves', 'flowering_azalea_leaves'] : []));
  sere(w + '_sapling', b + '_sapling', { sereSapling: true },
    src.slice(1).map(s => s === 'mangrove' ? 'mangrove_propagule' : s + '_sapling').concat(w === 'duskwood' ? ['azalea', 'flowering_azalea'] : []));
}
sere('dusk_tuft', 'short_grass');
sere('ash_fern', 'fern');
sere('emberbell', 'dandelion', {}, ['poppy']);
sere('driftlily', 'blue_orchid', {}, ['azure_bluet', 'cornflower', 'oxeye_daisy']);
sere('serebloom', 'allium');
// Sere-only blocks
SERE_DEFS.push(['sieve_frame', stone(3, { tex: 'sieve_frame', sound: 'stone' })]);
SERE_DEFS.push(['sere_portal', { model: 'portal', layer: 'translucent', solid: false, opaque: false, hardness: -1, light: 12, item: false, selectable: false, drops: 'none', support: 'portal', cullSame: true }]);
SERE_DEFS.push(['glimmer_ore', ore('glimmer_ore', 'glimmer_shard:1-2', 2, 3, { light: 3 })]);
SERE_DEFS.push(['deep_glimmer_ore', ore('deep_glimmer_ore', 'glimmer_shard:1-3', 2, 4.5, { light: 3 })]);
SERE_DEFS.push(['glimmer_lamp', { hardness: 0.3, light: 15, tex: 'glimmer_lamp', sound: 'glass' }]);
// the sunken vault's lock (sere_mobs.js): meta = facing | 4 opened; opened with a vault key from its guardian
SERE_DEFS.push(['sere_vault', { hardness: 50, tool: 'pickaxe', layer: 'cutout', opaque: false, drops: 'none', light: 7, sound: 'metal', facing: true,
  tex: { top: 'sere_vault_top', bottom: 'sere_vault_top', side: 'sere_vault_side', front: 'sere_vault_front' }, litFront: 'sere_vault_front_open' }]);
DEFS.push(...SERE_DEFS);

const BLOCKS = [];
const B = {}; // name -> id
DEFS.forEach(([name, p], id) => {
  const def = Object.assign({
    id, name, model: 'cube', layer: 'opaque', solid: true, hardness: 1, tool: null, tier: -1,
    tint: 'none', replaceable: false, light: 0, item: true, selectable: true, drops: undefined,
  }, p);
  def.display = name.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ');
  if (def.opaque === undefined) def.opaque = def.model === 'cube' && def.layer === 'opaque';
  if (!def.tex) def.tex = name;
  if (typeof def.tex === 'string') def.tex = { all: def.tex };
  def.modelId = M[def.model];
  def.layerId = LAYERS[def.layer];
  def.tintId = TINTS[def.tint];
  // block requires correct tool tier to drop anything (MC "requiresCorrectToolForDrops")
  def.requiresTool = def.tier >= 0;
  BLOCKS.push(def);
  B[name] = id;
});
if (BLOCKS.length > 1023) throw new Error('too many blocks');

// fast lookup tables
const N = 1024;
const OPAQUE = new Uint8Array(N), SOLID = new Uint8Array(N), MODEL = new Uint8Array(N), LAYER = new Uint8Array(N),
  TINT = new Uint8Array(N), LIGHT = new Uint8Array(N), REPLACEABLE = new Uint8Array(N), FLUID = new Uint8Array(N),
  SELECTABLE = new Uint8Array(N), LEAVES = new Uint8Array(N), SKYBLOCK = new Uint8Array(N); // SKYBLOCK: stops sky light (opaque, unless skyLight)
for (const b of BLOCKS) {
  OPAQUE[b.id] = b.opaque ? 1 : 0; SOLID[b.id] = b.solid ? 1 : 0; MODEL[b.id] = b.modelId;
  LAYER[b.id] = b.layerId; TINT[b.id] = b.tintId; LIGHT[b.id] = b.light; REPLACEABLE[b.id] = b.replaceable ? 1 : 0;
  FLUID[b.id] = b.fluid === 'water' ? 1 : b.fluid === 'lava' ? 2 : 0;
  SELECTABLE[b.id] = b.selectable ? 1 : 0; LEAVES[b.id] = b.isLeaves ? 1 : 0;
  SKYBLOCK[b.id] = b.opaque && !b.skyLight ? 1 : 0;
}

// face texture name for block, face index: 0 +x,1 -x,2 +y,3 -y,4 +z,5 -z ; meta for axis/facing
const DIR_FACE = [3, 2, 5, 4, 1, 0]; // facing6 direction -> face index
function faceTexName(def, face, meta) {
  if (def.variants && def.variants[meta]) def = def.variants[meta]; // a variant block (starsteel ore = starstone meta 1) has its own textures
  const t = def.tex;
  if (def.facing6) { // six-way blocks (spark.js): front / back / sides; horizontal ones show `top` on their top and bottom
    const d = meta & 7, front = DIR_FACE[d], back = DIR_FACE[d ^ 1];
    if (face === front) return ((meta & 8) && t.frontOn) || (d < 2 && t.frontV) || t.front;
    if (face === back) return ((meta & 8) && t.backOn) || t.back || t.side;
    if (d >= 2 && (face === 2 || face === 3)) return t.top || t.side;
    return t.side;
  }
  if (def.bed) {
    if (face === 2) return (meta & 4) ? def.bed + '_bed_head_top_' + (meta & 3) : def.bed + '_bed_foot_top';
    return face === 3 ? 'oak_planks' : def.bed + '_bed_side';
  }
  if (t.all) return t.all;
  if (def.axis) {
    const axis = meta & 3; // 0=y 1=x 2=z
    const endFace = axis === 0 ? (face === 2 || face === 3) : axis === 1 ? (face === 0 || face === 1) : (face === 4 || face === 5);
    return endFace ? t.end : t.side;
  }
  if (face === 2) return t.top || t.side;
  if (face === 3) return t.bottom || t.top || t.side;
  if (t.front) {
    // facing meta: 0=N(-z) 1=E(+x) 2=S(+z) 3=W(-x) -> face index
    const f = def.facing ? (meta & 3) : 2;
    const frontFace = [5, 0, 4, 1][f];
    if (face === frontFace) return (def.litFront && (meta & 4)) ? def.litFront : t.front;
  }
  return t.side || t.top;
}

VF.BLOCKS = BLOCKS; VF.B = B; VF.MODEL_IDS = M; VF.LAYERS = LAYERS; VF.TINTS = TINTS;
VF.OPAQUE = OPAQUE; VF.SOLID = SOLID; VF.MODEL = MODEL; VF.LAYER = LAYER; VF.TINT = TINT; VF.LIGHT = LIGHT;
VF.REPLACEABLE = REPLACEABLE; VF.FLUID = FLUID; VF.SELECTABLE = SELECTABLE; VF.LEAVES = LEAVES; VF.SKYBLOCK = SKYBLOCK;
VF.WOODS = WOODS;
// Sere twins: SERE_OF[frontier id] = Sere id (what a finished Sere chunk turns it into); SERE_BASE[Sere id] = the Frontier id
// it copies. VF.baseId(id) lets gameplay checks treat a Sere block like its Frontier one (dusk grass is grass for sheep, hoes, ...)
const SERE_OF = new Int16Array(N).fill(-1), SERE_BASE = new Int16Array(N).fill(-1);
for (const b of BLOCKS) if (b.sereOf) {
  SERE_BASE[b.id] = B[b.sereOf];
  for (const n of [b.sereOf, ...b.sereFrom]) if (B[n] !== undefined && SERE_OF[B[n]] < 0) SERE_OF[B[n]] = b.id;
}
VF.SERE_OF = SERE_OF; VF.SERE_BASE = SERE_BASE; VF.SERE_WOODS = SERE_WOODS;
VF.baseId = b => SERE_BASE[b] >= 0 ? SERE_BASE[b] : b;
VF.faceTexName = faceTexName; VF.DIR_FACE = DIR_FACE;
// block variants: the block table is full (255 of 255), so a new block can live in an existing block's meta. A block may
// carry def.variants = { meta: def }; the variant shares the id's render/collision tables (OPAQUE, SOLID, ...) but has its own
// name, textures, hardness, tool, drops and item (def.itemName). Use VF.blockDef(state) wherever that matters.
VF.blockDef = s => { const d = BLOCKS[s & 1023]; return d.variants ? d.variants[s >>> 10] || d : d; };
VF.blockId = s => s & 1023;
VF.blockMeta = s => s >>> 10;
VF.state = (id, meta = 0) => id | (meta << 10);
})(globalThis.VF = globalThis.VF || {});
