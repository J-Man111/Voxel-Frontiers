// Voxel Frontier - item registry. Block items of blocks 0..255 share their ids; other items start at 256. Blocks 256+ (the
// block ids were widened to 10 bits) get ordinary appended item ids through blockItems(); VF.blockItem(blockId) maps them.
// Stats follow classic values (attack damage/speed, durability, mining speeds, armor).
(function (VF) {
'use strict';

const ITEMS = [];   // sparse by id
const I = {};      // name -> id
const ITEM_LIST = []; // ordered list for creative inventory

function register(def) {
  ITEMS[def.id] = def; I[def.name] = def.id; ITEM_LIST.push(def);
  if (!def.display) def.display = def.name.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ');
  if (def.maxStack === undefined) def.maxStack = 64;
  return def;
}

// ---- block items -----------------------------------------------------------
for (const b of VF.BLOCKS) {
  if (!b.item || b.id >= 256) continue; // (blocks 256+: blockItems() below)
  register({ id: b.id, name: b.name, display: b.display, block: b.id, fuel: b.fuel || 0, maxStack: b.maxStack || 64, isBlock: true });
}

// ---- tool tiers --------------------------------------------------------------
const TIERS = {
  wooden:    { level: 0, speed: 2,  durability: 59,   color: 'wood' },
  stone:     { level: 1, speed: 4,  durability: 131,  color: 'stone' },
  iron:      { level: 2, speed: 6,  durability: 250,  color: 'iron' },
  golden:    { level: 0, speed: 12, durability: 32,   color: 'gold' },
  diamond:   { level: 3, speed: 8,  durability: 1561, color: 'diamond' },
  blackforge: { level: 4, speed: 9,  durability: 2031, color: 'blackforge' },
};
// [attackDamage, attackSpeed] per tier, classic values
const TOOL_STATS = {
  sword:   { wooden: [4, 1.6], stone: [5, 1.6], iron: [6, 1.6], golden: [4, 1.6], diamond: [7, 1.6], blackforge: [8, 1.6] },
  axe:     { wooden: [7, 0.8], stone: [9, 0.8], iron: [9, 0.9], golden: [7, 1.0], diamond: [9, 1.0], blackforge: [10, 1.0] },
  pickaxe: { wooden: [2, 1.2], stone: [3, 1.2], iron: [4, 1.2], golden: [2, 1.2], diamond: [5, 1.2], blackforge: [6, 1.2] },
  shovel:  { wooden: [2.5, 1.0], stone: [3.5, 1.0], iron: [4.5, 1.0], golden: [2.5, 1.0], diamond: [5.5, 1.0], blackforge: [6.5, 1.0] },
  hoe:     { wooden: [1, 1.0], stone: [1, 2.0], iron: [1, 3.0], golden: [1, 1.0], diamond: [1, 4.0], blackforge: [1, 4.0] },
};

let nextId = 256;
const item = (name, extra = {}) => register(Object.assign({ id: nextId++, name, icon: name }, extra));
// items for blocks 256+ that have none yet, in block order (call again, at the end, after appending blocks: keeps ids stable)
const BLOCK_ITEM = [];
for (const b of VF.BLOCKS) if (b.item && b.id < 256) BLOCK_ITEM[b.id] = b.id;
function blockItems() {
  for (const b of VF.BLOCKS) if (b.item && b.id >= 256 && BLOCK_ITEM[b.id] === undefined) {
    const d = register({ id: nextId++, name: b.name, display: b.display, block: b.id, fuel: b.fuel || 0, maxStack: b.maxStack || 64, isBlock: true });
    BLOCK_ITEM[b.id] = d.id; if (!b.itemName) b.itemName = b.name;
  }
}
VF.blockItem = b => BLOCK_ITEM[b] !== undefined ? BLOCK_ITEM[b] : b;

// materials
item('stick', { fuel: 100 });
item('coal', { fuel: 1600 });
item('charcoal', { fuel: 1600 });
item('raw_iron'); item('raw_copper'); item('raw_gold');
item('iron_ingot'); item('copper_ingot'); item('gold_ingot'); item('blackforge_ingot');
item('iron_nugget'); item('gold_nugget');
item('diamond'); item('emerald'); item('lapis_lazuli'); item('spark'); item('flint'); item('string');
item('wheat'); item('wheat_seeds', { places: 'wheat' });
// food: [hunger, saturation]
item('apple', { food: [4, 2.4] });
item('bread', { food: [5, 6.0] });
item('carrot', { food: [3, 3.6], places: 'carrots' });
item('potato', { food: [1, 0.6], places: 'potatoes' });
item('baked_potato', { food: [5, 6.0] });
item('golden_apple', { food: [4, 9.6], alwaysEdible: true, effect: 'golden_apple' });

// tools & weapons
const TOOL_TYPES = ['sword', 'pickaxe', 'axe', 'shovel', 'hoe'];
for (const tierName of ['wooden', 'stone', 'iron', 'golden', 'diamond', 'blackforge']) {
  const t = TIERS[tierName];
  for (const type of TOOL_TYPES) {
    const [dmg, spd] = TOOL_STATS[type][tierName];
    item(`${tierName}_${type}`, {
      maxStack: 1,
      tool: { type, tier: t.level, speed: t.speed, material: tierName },
      attackDamage: dmg, attackSpeed: spd, durability: t.durability,
      fuel: tierName === 'wooden' ? 200 : 0,
      iconTemplate: type, iconMaterial: t.color,
    });
  }
}
item('shears', { maxStack: 1, tool: { type: 'shears', tier: 0, speed: 1.5, material: 'iron' }, durability: 238 });

// armor
const ARMOR = {
  golden:    { pts: [2, 5, 3, 1], tough: 0, kb: 0,   mult: 7,  color: 'gold' },
  chainmail: { pts: [2, 5, 4, 1], tough: 0, kb: 0,   mult: 15, color: 'chain' },
  iron:      { pts: [2, 6, 5, 2], tough: 0, kb: 0,   mult: 15, color: 'iron' },
  diamond:   { pts: [3, 8, 6, 3], tough: 2, kb: 0,   mult: 33, color: 'diamond' },
  blackforge: { pts: [3, 8, 6, 3], tough: 3, kb: 0.1, mult: 37, color: 'blackforge' },
};
const ARMOR_SLOTS = ['helmet', 'chestplate', 'leggings', 'boots'];
const ARMOR_BASE_DUR = [11, 16, 15, 13];
for (const [mat, a] of Object.entries(ARMOR)) {
  ARMOR_SLOTS.forEach((slot, si) => {
    item(`${mat}_${slot}`, {
      maxStack: 1, armor: { slot: si, points: a.pts[si], toughness: a.tough, kbRes: a.kb },
      durability: ARMOR_BASE_DUR[si] * a.mult, iconTemplate: slot, iconMaterial: a.color,
    });
  });
}

item('training_dummy', { maxStack: 16 }); // removed (hidden); kept so later item ids don't shift
// appended later (keep order): buckets
item('bucket', { maxStack: 16 });
item('water_bucket', { maxStack: 1, places: 'water', emptiesTo: 'bucket' });
item('lava_bucket', { maxStack: 1, places: 'lava', emptiesTo: 'bucket', fuel: 20000 });
// appended later (keep order): mob drops, gear, spawn eggs. foodEffects: [effect, ticks, amp, chance]
item('porkchop', { food: [3, 1.8] }); item('cooked_porkchop', { food: [8, 12.8] });
item('beef', { food: [3, 1.8] }); item('cooked_beef', { food: [8, 12.8] });
item('mutton', { food: [2, 1.2] }); item('cooked_mutton', { food: [6, 9.6] });
item('chicken', { food: [2, 1.2], foodEffects: [['hunger', 600, 0, 0.3]] }); item('cooked_chicken', { food: [6, 7.2] });
item('rotten_flesh', { food: [4, 0.8], foodEffects: [['hunger', 600, 0, 0.8]] });
item('spider_eye', { food: [2, 3.2], foodEffects: [['poison', 100, 0, 1]] });
item('leather'); item('feather'); item('egg', { maxStack: 16 }); item('bone'); item('gunpowder');
item('arrow');
item('bow', { maxStack: 1, durability: 384, bow: true });
item('milk_bucket', { maxStack: 1, food: [0, 0], alwaysEdible: true, drink: true, emptiesTo: 'bucket', clearsEffects: true });
for (const m of ['pig', 'cow', 'sheep', 'chicken', 'zombie', 'skeleton', 'sizzler', 'spider']) item(m + '_spawn_egg', { spawnEgg: m });
// appended later (keep order): drops and items of the other Frontier mobs
item('cod', { food: [2, 0.4] }); item('cooked_cod', { food: [5, 6] });
item('salmon', { food: [2, 0.4] }); item('cooked_salmon', { food: [6, 9.6] });
item('tropical_fish', { food: [1, 0.2] });
item('pufferfish', { food: [1, 0.2], foodEffects: [['hunger', 300, 2, 1], ['poison', 1200, 1, 1], ['nausea', 300, 0, 1]] });
item('rabbit', { food: [3, 1.8] }); item('cooked_rabbit', { food: [5, 6] });
item('rabbit_hide'); item('rabbit_foot'); item('ink_sac'); item('glow_ink_sac'); item('slime_ball');
item('warp_pearl', { maxStack: 16, throwable: 'warp_pearl' });
item('phantom_membrane'); item('tidestone_shard'); item('tidestone_crystals');
item('glass_bottle'); item('lightstone_dust'); item('sugar');
item('lifeward_totem', { maxStack: 1 });
item('snowball', { maxStack: 16, throwable: 'snowball' });
item('armadillo_scute'); item('gust_rod', { fuel: 1200 });
item('bowl', { fuel: 100 });
item('mushroom_stew', { maxStack: 1, food: [6, 7.2], emptiesTo: 'bowl' });
for (const m of ['cod', 'salmon', 'tropical_fish', 'pufferfish', 'squid', 'glow_squid', 'dolphin', 'turtle', 'axolotl', 'frog', 'tadpole',
  'bat', 'parrot', 'bee', 'fetchling', 'rabbit', 'fox', 'wolf', 'cat', 'ocelot', 'panda', 'polar_bear', 'goat', 'llama', 'trader_llama',
  'horse', 'donkey', 'mule', 'skeleton_horse', 'zombie_horse', 'camel', 'snuffler', 'armadillo', 'fungal_cow', 'villager', 'wandering_trader',
  'iron_sentinel', 'snow_sentinel', 'husk', 'drowned', 'zombie_villager', 'stray', 'bogbones', 'cave_spider', 'silverfish', 'slime', 'farwalker',
  'witch', 'phantom', 'marauder', 'hatchetman', 'conjurer', 'hexling', 'siegebeast', 'guardian', 'elder_guardian', 'deepwatcher', 'gustling', 'barkstalker',
  'warpmite']) item(m + '_spawn_egg', { spawnEgg: m });
// appended later (keep order): fire starters, stronghold finder. igniter: lights fire / primes TNT when used on a block.
item('flint_and_steel', { maxStack: 1, durability: 64, igniter: 'flint' });
item('fire_charge', { igniter: 'charge' });
item('flamewisp_powder');
item('seeker_eye', { throwable: 'seeker_eye' });
// appended later (keep order): mace, spears, enchanting, ranged weapons
item('mace', { maxStack: 1, durability: 500, attackDamage: 6, attackSpeed: 0.6, mace: true, enchantability: 15 });
item('ballast_core', { maxStack: 64 });
// spears (the classic rules): jab damage/speed; charge = damage multiplier per block/s of closing speed, delay before the
// charge starts and how long each stage lasts (dismount+knockback+damage / knockback+damage / damage), in ticks
const SPEARS = {
  // attack speeds raised from the classic (1.54 / 1.33 / 1.05 / 1.05 / 0.95 / 0.87), which felt far too slow
  wooden:    [1, 2.1,  59,   0.7,   15, [100, 100, 100], 'wood'],
  stone:     [2, 1.9,  131,  0.82,  14, [90, 90, 95], 'stone'],
  iron:      [3, 1.7,  250,  0.95,  12, [50, 85, 90], 'iron'],
  golden:    [1, 2.0,  32,   0.7,   14, [70, 100, 105], 'gold'],
  diamond:   [4, 1.6,  1561, 1.075, 10, [60, 70, 70], 'diamond'],
  blackforge: [5, 1.5,  2031, 1.2,   8, [50, 60, 65], 'blackforge'],
};
for (const [tier, [dmg, spd, dur, mult, delay, stages, col]] of Object.entries(SPEARS)) {
  item(tier + '_spear', {
    maxStack: 1, attackDamage: dmg, attackSpeed: spd, durability: dur, fuel: tier === 'wooden' ? 200 : 0,
    // chargeBonus: extra damage on every charge hit (house rule: +2, diamond and blackforge +4)
    // minDmg: what a charge hit does once the spear has risen to vertical (house rule: wood/gold 2, +2 per tier, +4 for
    // diamond and blackforge: stone 4, iron 6, diamond 10, blackforge 14). stages[2] = ticks for the spear to rise.
    spear: { material: tier, mult, delay, stages, chargeBonus: tier === 'diamond' || tier === 'blackforge' ? 4 : 2,
      minDmg: { wooden: 2, golden: 2, stone: 4, iron: 6, diamond: 10, blackforge: 14 }[tier] }, iconTemplate: 'spear', iconMaterial: col,
  });
}
item('paper'); item('book', { enchantability: 1 });
item('enchanted_book', { maxStack: 1 });
item('experience_bottle', { throwable: 'experience_bottle' });
item('crossbow', { maxStack: 1, durability: 465, crossbow: true, enchantability: 1 });
item('trident', { maxStack: 1, durability: 250, attackDamage: 9, attackSpeed: 1.1, trident: true, enchantability: 1 });
item('fishing_rod', { maxStack: 1, durability: 64, fishingRod: true, enchantability: 1, fuel: 300 });
// appended later (keep order): riding
item('saddle', { maxStack: 1 });
// appended later (keep order): the Cinderdeep
item('quartz'); item('cinder_brick'); item('blackforge_scrap'); item('flamewisp_rod', { fuel: 2400 }); item('wailer_tear'); item('magma_cream');
item('cinder_wart', { places: 'cinder_wart' });
for (const m of ['wailer', 'flamewisp', 'snoutkin', 'rotted_snoutkin', 'lava_slime', 'tuskbeast', 'strider', 'charred_skeleton']) item(m + '_spawn_egg', { spawnEgg: m });
item('blackforge_upgrade_smithing_template', { display: 'Blackforge Upgrade', template: 'blackforge_upgrade' });
item('golden_carrot', { food: [6, 14.4] });
item('star_crystal', { starCrystal: true });   // starreach.js: placed on obsidian or bedrock
// appended later (keep order): the outer Starreach (starreach.js). The glider is worn in the chest slot (no armor points) and never breaks:
// at 1 durability left it stops working until repaired with phantom membrane.
item('glider', { maxStack: 1, durability: 432, glider: true, armor: { slot: 1, points: 0, toughness: 0, kbRes: 0 }, noLootWear: true });
item('chime_fruit', { food: [4, 2.4], alwaysEdible: true, chimeTeleport: true });
item('popped_chime_fruit');
item('shellguard_plate');
item('shellguard_spawn_egg', { spawnEgg: 'shellguard' });
// appended later (keep order): off hand. Shield: hold use to block (player.js); planks repair it on an anvil
item('shield', { maxStack: 1, durability: 1008, shield: true, fuel: 300 }); // house rule: 3x the classic 336
// appended later (keep order): glider boosting. Stack field `flight` (1-3, the gunpowder used; missing = 1)
item('firework_rocket', { firework: true });
// appended later (keep order): the Kunai add-on (addon_kunai.js). `addon` items are hidden unless the add-on is on (VF.applyAddons).
// kunai: slash damage / speed, durability, enchantability, tier bonus (whirlwind radius, grapple range), icon colour
item('lead'); // core since leashing (2026-12-10); the kunai add-on also uses it
// (scales are shared with the Dragon Scale Gear add-on: an item may list several add-ons and shows while any is on)
item('dragon_scale', { addon: ['kunai', 'dragon_gear'], hone: 'sharpened_dragon_scale', fireproof: true }); // the star dragon drops these; a grindstone hones one
item('sharpened_dragon_scale', { addon: ['kunai', 'dragon_gear'], fireproof: true });
const KUNAI = {
  wooden:    [3,  2.4, 59,   15, 0, 'wood'],
  stone:     [4,  2.4, 131,  5,  1, 'stone'],
  copper:    [4,  2.4, 190,  13, 2, 'copper'],
  iron:      [5,  2.4, 250,  14, 3, 'iron'],
  golden:    [3,  2.6, 32,   22, 2, 'gold'],
  diamond:   [6,  2.4, 1561, 10, 4, 'diamond'],
  blackforge: [7,  2.4, 2031, 15, 5, 'blackforge'],
  dragon:    [10, 2.4, 3072, 18, 7, 'dragon'],
};
for (const [tier, [dmg, spd, dur, ench, bonus, col]] of Object.entries(KUNAI)) {
  item(tier === 'dragon' ? 'dragon_scale_kunai' : tier + '_kunai', { addon: 'kunai', maxStack: 1, attackDamage: dmg, attackSpeed: spd, durability: dur,
    enchantability: ench, fuel: tier === 'wooden' ? 200 : 0, kunai: { material: tier, bonus, color: col }, fireproof: tier === 'dragon' });
}
// appended later (keep order): the Dragon Wings add-on (addon_wings.js). Dragon wings glide like a glider (and never break
// either: they stop at 1 durability left), give light chest armor, and add the dive, flare and flap (addon_wings.js).
item('dragon_wing_membrane', { addon: 'dragon_wings' });
item('dragon_wings', { addon: 'dragon_wings', maxStack: 1, durability: 4320, glider: true, dragonWings: true, noLootWear: true,
  armor: { slot: 1, points: 4, toughness: 0, kbRes: 0 } });
// appended later (keep order): the Dragon Scale Gear add-on. Post-blackforge tools (crafted from sharpened dragon scales)
// and armor (blackforge armor + dragon scale + template at a smithing table). Every dragon-scale item is fireproof
// (floats on lava, survives fire and lightning) and voidproof (a dropped one that falls into the void comes back).
item('dragon_armor_upgrade_smithing_template', { addon: 'dragon_gear', display: 'Dragon Armor Upgrade', template: 'dragon_upgrade' });
const DRAGON_TIER = { level: 5, speed: 11, durability: 3072 };
for (const [type, dmg, spd] of [['pickaxe', 7, 1.2], ['axe', 11, 1.0], ['shovel', 7.5, 1.0], ['hoe', 1, 4.0]]) {
  item('dragon_scale_' + type, { addon: 'dragon_gear', maxStack: 1, tool: { type, tier: DRAGON_TIER.level, speed: DRAGON_TIER.speed, material: 'dragon' },
    attackDamage: dmg, attackSpeed: spd, durability: DRAGON_TIER.durability, enchantability: 18, iconTemplate: type, iconMaterial: 'dragon', fireproof: true });
}
// armor: blackforge's points, toughness 4 (blackforge 3), knockback resistance 0.15 a piece (blackforge 0.1),
// and 6% less magic damage a piece (poison, blight, instant damage, dragon breath)
ARMOR_SLOTS.forEach((slot, si) => item('dragon_scale_' + slot, { addon: 'dragon_gear', maxStack: 1,
  armor: { slot: si, points: ARMOR.blackforge.pts[si], toughness: 4, kbRes: 0.15, magicRes: 0.06 },
  durability: ARMOR_BASE_DUR[si] * 45, enchantability: 18, iconTemplate: slot, iconMaterial: 'dragon', fireproof: true }));
// appended later (keep order): the Starsteel add-on (addon_starsteel.js). Starsteel ore is starstone meta 1 (a block variant:
// the block table is full); this item places it (Gentle Hand, creative). Armor: blackforge points, toughness 3, crafted from
// 24 ingots with no template; a full set unlocks Phase Teleport.
item('starsteel_ore', { addon: 'starsteel', places: 'starstone', placeMeta: 1 });
item('starsteel_nugget', { addon: 'starsteel' });
item('starsteel_ingot', { addon: 'starsteel' });
ARMOR_SLOTS.forEach((slot, si) => item('starsteel_' + slot, { addon: 'starsteel', maxStack: 1, starsteel: true,
  armor: { slot: si, points: ARMOR.blackforge.pts[si], toughness: 3, kbRes: 0.05 },
  durability: ARMOR_BASE_DUR[si] * 40, enchantability: 15, iconTemplate: slot, iconMaterial: 'starsteel' }));
// appended later (keep order): Starsteel tools (Starsteel add-on). Each has a sneak ability (addon_starsteel.js, `starsteelTool`).
const STARSTEEL_ABILITY = {
  sword: 'Sneak + attack: Void Strike (blink behind a mob up to 16 blocks away and land a critical hit; 5 s cooldown)',
  pickaxe: 'Sneak + mine an ore: Vein Phase (the whole vein, up to 32 ores)',
  axe: 'Sneak + chop a tree log: Timber (the whole tree, up to 160 logs)',
  shovel: 'Sneak + dig: Excavate (a 3×3 area facing you)',
  hoe: 'Sneak + use on crops: Reaping Ring (harvest and replant ripe crops within 4 blocks)',
};
for (const [type, dmg, spd] of [['sword', 8, 1.6], ['pickaxe', 6, 1.2], ['axe', 10, 1.0], ['shovel', 6.5, 1.0], ['hoe', 1, 4.0]]) {
  item('starsteel_' + type, { addon: 'starsteel', maxStack: 1, tool: { type, tier: 4, speed: 10, material: 'starsteel' }, starsteelTool: type,
    ability: STARSTEEL_ABILITY[type] + '. Warp Pocket: broken blocks drop into your inventory',
    attackDamage: dmg, attackSpeed: spd, durability: 2400, enchantability: 15, iconTemplate: type, iconMaterial: 'starsteel' });
}
// appended later (keep order): spark (spark.js). First the items of the blocks 256+, then plain items.
blockItems();
item('honey_bottle', { food: [6, 1.2], alwaysEdible: true }); // bees drop one (there are no beehives); 4 make a honey block
ITEMS[I.spark].places = 'spark_wire'; ITEMS[I.string].places = 'tripwire';
// appended later (keep order): railcarts (railcarts.js) and music discs (spark.js jukebox)
item('railcart', { maxStack: 1, cart: 'railcart' });
item('chest_railcart', { maxStack: 1, cart: 'chest_railcart', display: 'Railcart with Chest' });
item('hopper_railcart', { maxStack: 1, cart: 'hopper_railcart', display: 'Railcart with Hopper' });
item('tnt_railcart', { maxStack: 1, cart: 'tnt_railcart', display: 'Railcart with TNT' });
item('furnace_railcart', { maxStack: 1, cart: 'furnace_railcart', display: 'Railcart with Furnace' });
// original songs (procedural, spark.js); n = the comparator signal from a jukebox holding it
for (const [n, key, title, col] of [[1, 'lantern', 'Lantern', [240, 190, 70]], [2, 'driftwood', 'Driftwood', [170, 120, 70]], [3, 'ember', 'Ember', [230, 80, 40]],
  [4, 'tundra', 'Tundra', [170, 220, 240]], [5, 'railway', 'Railway', [140, 140, 150]], [6, 'mossway', 'Mossway', [90, 170, 70]], [7, 'starfall', 'Starfall', [150, 110, 230]],
  [8, 'undertow', 'Undertow', [40, 120, 170]]])
  item('music_disc_' + key, { maxStack: 1, display: 'Music Disc', disc: { n, key, title, col }, ability: 'Voxel Frontier - ' + title });
blockItems(); // powered/detector/activator rails, jukebox
// appended later (keep order): brewing and potions (brewing.js; the potion type is the stack field `potion`), boats (boats.js)
item('potion', { maxStack: 1, food: [0, 0], alwaysEdible: true, drink: true, emptiesTo: 'glass_bottle', potionItem: 'drink' });
item('splash_potion', { maxStack: 1, throwable: 'brew', potionItem: 'splash' });
item('lingering_potion', { maxStack: 1, throwable: 'brew', potionItem: 'lingering' });
item('tipped_arrow', { tipped: true });
item('fermented_spider_eye');
item('melon_slice', { food: [2, 1.2] });
item('gilded_melon_slice');
item('dragon_breath', { display: "Dragon's Breath" });
item('turtle_scute');
item('turtle_helmet', { maxStack: 1, armor: { slot: 0, points: 2, toughness: 0, kbRes: 0 }, durability: 275, enchantability: 9 });
for (const w of VF.WOODS) {
  const W = w.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ');
  item(w + '_boat', { maxStack: 1, boat: w, fuel: 1200 });
  item(w + '_chest_boat', { maxStack: 1, boat: w, chestBoat: true, display: W + ' Boat with Chest' });
}
// horse armor (classic points; worn by horses only, from the horse screen or by using it on a tamed horse)
item('leather_horse_armor', { maxStack: 1, horseArmor: 3, horseTint: [0.62, 0.4, 0.24] });
item('iron_horse_armor', { maxStack: 1, horseArmor: 5, horseTint: [0.86, 0.86, 0.9] });
item('golden_horse_armor', { maxStack: 1, horseArmor: 7, horseTint: [1, 0.82, 0.3] });
item('diamond_horse_armor', { maxStack: 1, horseArmor: 11, horseTint: [0.45, 0.92, 0.9] });
item('carrot_on_a_stick', { maxStack: 1, durability: 25, steerMob: 'pig', steerCost: 7, steerBreak: 'fishing_rod', enchantability: 1 }); // a boost costs 7; broken -> fishing rod (the classic rules)
item('gloam_fungus_on_a_stick', { maxStack: 1, durability: 100, steerMob: 'strider', steerCost: 1, steerBreak: 'fishing_rod', enchantability: 1 }); // a boost costs 1 (the classic rules)
item('camel_husk_spawn_egg', { spawnEgg: 'camel_husk' });
blockItems(); // new biome / cave / structure blocks (2026-12-10)
// items for the new biomes, caves and structures (wildgen.js, structures_new.js, provings.js)
item('resin_clump'); item('amethyst_shard');
item('glow_berries', { food: [2, 0.4], places: 'cave_vines' });
item('brush', { maxStack: 1, durability: 64, brush: true, enchantability: 1 });
item('proving_key');
for (const n of ['angler', 'archer', 'arms_up', 'blade', 'brewer', 'burn', 'danger', 'explorer', 'friend', 'heart', 'heartbreak', 'howl', 'miner', 'mourner', 'plenty', 'prize', 'sheaf', 'shelter', 'skull', 'snort'])
  item(n + '_pottery_sherd', { sherd: n });
item('wind_charge', { throwable: 'wind_charge' }); // 2026-12-10: thrown by the player (the classic rules)
const SERE_FIRST_ID = nextId; // SERE-OFF: the Sere's items are hidden below
blockItems(); // the Sere's blocks (2026-12-16)
item('hourglass', { maxStack: 1, durability: 64, hourglass: true }); // lights a Sere portal in a sieve frame (sere.js)
item('glimmer_shard', { fuel: 3200 }); // burns twice as long as coal
blockItems(); // sere_vault (2026-12-16)
// the Sere's own mobs (sere_mobs.js) and the key the Hourward drops
for (const m of ['serecaller', 'grainling', 'dunemaw', 'glassback', 'mirage_weaver', 'hourward']) item(m + '_spawn_egg', { spawnEgg: m });
item('vault_key');
// SERE-OFF: delete this line to show the Sere's items again (its block items: every block from serestone on; then hourglass..vault_key)
for (const d of ITEM_LIST) if (d.id >= SERE_FIRST_ID || (d.block !== undefined && d.block >= VF.B.serestone)) d.hidden = d.sereOff = true;
ITEMS[I.egg].throwable = 'egg';
ITEMS[I.carved_pumpkin].armor = { slot: 0, points: 0, toughness: 0, kbRes: 0 }; // wearable; stops farwalkers getting angry
ITEMS[I.training_dummy].hidden = true;
ITEMS[I.bow].enchantability = 1; // the training dummy was removed; the id stays reserved for old saves

// -------- helpers ------------------------------------------------------------
function makeStack(nameOrId, count = 1) {
  const id = typeof nameOrId === 'number' ? nameOrId : I[nameOrId];
  if (id === undefined) return null;
  return { id, count, damage: 0 };
}
function stackDef(s) { return s ? ITEMS[s.id] : null; }
// stacks merge only when nothing sets them apart (durability items, enchantments and custom names never merge)
function sameItem(a, b) { return a && b && a.id === b.id && !(ITEMS[a.id].durability) && !a.ench && !b.ench && !a.name && !b.name && !a.charged && !b.charged && (a.flight || 1) === (b.flight || 1) && (a.potion || '') === (b.potion || ''); }
// a copy that keeps every field (enchantments, custom name, repair cost, crossbow charge)
function copyStack(s, count) {
  if (!s) return null;
  const o = Object.assign({}, s); o.count = count === undefined ? s.count : count; o.damage = s.damage || 0;
  if (s.ench) o.ench = Object.assign({}, s.ench);
  return o;
}
function maxStack(s) { return ITEMS[s.id].maxStack; }

// mining speed of item vs block (classic formula, without enchantments)
function destroySpeed(stack, blockDef) {
  const def = stack ? ITEMS[stack.id] : null;
  const tool = def && def.tool;
  if (!tool) return 1;
  if (tool.type === 'sword') return blockDef.web ? 15 : (blockDef.swordFast ? 1.5 : 1);
  if (tool.type === 'shears') {
    if (blockDef.web || blockDef.isLeaves) return 15;
    if (blockDef.name.endsWith('_wool')) return 5;
    if (blockDef.name === 'vine') return 2;
    return 1;
  }
  return blockDef.tool === tool.type ? tool.speed : 1;
}
// with Efficiency: +level^2+1 when the tool is already faster than the hand (the classic rules)
function destroySpeedEnch(stack, blockDef) {
  let sp = destroySpeed(stack, blockDef);
  const e = stack && stack.ench && stack.ench.efficiency;
  if (e && sp > 1) sp += e * e + 1;
  return sp;
}
function canHarvest(stack, blockDef) {
  if (!blockDef.requiresTool) return true;
  const def = stack ? ITEMS[stack.id] : null;
  const tool = def && def.tool;
  if (!tool) return false;
  if (blockDef.web) return tool.type === 'sword' || tool.type === 'shears';
  return tool.type === blockDef.tool && tool.tier >= blockDef.tier;
}

VF.ITEMS = ITEMS; VF.I = I; VF.ITEM_LIST = ITEM_LIST; VF.TIERS = TIERS; VF.ARMOR_SLOTS = ARMOR_SLOTS;
VF.makeStack = makeStack; VF.copyStack = copyStack; VF.stackDef = stackDef; VF.sameItem = sameItem; VF.maxStack = maxStack;
VF.destroySpeed = destroySpeedEnch; VF.baseDestroySpeed = destroySpeed; VF.canHarvest = canHarvest;
})(globalThis.VF = globalThis.VF || {});
