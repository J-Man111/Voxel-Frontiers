// Voxel Frontier - chest loot tables for generated structures.
// entry: [itemName, weight, min, max, enchant?]; rolls: [min, max]. Tools/armor get random wear.
// enchant: 'random' (classic enchant_randomly: one enchantment, any level; 'book' becomes an enchanted book),
// a number (enchant_with_levels, treasure allowed), { lv: [min, max] } or { only: [names] } (enchant_randomly from that list).
(function (VF) {
'use strict';
const T = {
  village_house: { rolls: [3, 8], entries: [['bread', 15, 1, 4], ['apple', 10, 1, 5], ['wheat', 10, 1, 7], ['wheat_seeds', 8, 1, 5], ['potato', 8, 1, 7], ['carrot', 6, 1, 7], ['oak_sapling', 6, 1, 2], ['torch', 4, 1, 6], ['iron_ingot', 3, 1, 3], ['emerald', 2, 1, 4], ['gold_nugget', 2, 1, 3]] },
  village_desert_house: { rolls: [3, 8], entries: [['bread', 12, 1, 4], ['cactus', 10, 1, 4], ['dead_bush', 6, 1, 3], ['wheat', 10, 1, 7], ['potato', 8, 1, 6], ['emerald', 3, 1, 3], ['gold_nugget', 4, 1, 4], ['sand', 6, 4, 12]] },
  village_weaponsmith: { rolls: [3, 8], entries: [['iron_ingot', 10, 1, 5], ['gold_ingot', 5, 1, 3], ['bread', 15, 1, 3], ['apple', 15, 1, 3], ['iron_pickaxe', 5, 1, 1], ['iron_sword', 5, 1, 1], ['iron_chestplate', 5, 1, 1], ['iron_helmet', 5, 1, 1], ['iron_leggings', 5, 1, 1], ['iron_boots', 5, 1, 1], ['saddle', 3, 1, 1], ['obsidian', 5, 3, 7], ['oak_sapling', 5, 3, 7], ['diamond', 3, 1, 3], ['iron_horse_armor', 1, 1, 1], ['golden_horse_armor', 1, 1, 1], ['diamond_horse_armor', 1, 1, 1]] },
  village_toolsmith: { rolls: [3, 8], entries: [['iron_ingot', 5, 1, 5], ['diamond', 1, 1, 3], ['bread', 15, 1, 3], ['iron_pickaxe', 5, 1, 1], ['coal', 1, 1, 3], ['stick', 20, 1, 3], ['iron_shovel', 5, 1, 1]] },
  village_temple: { rolls: [3, 8], entries: [['spark', 2, 1, 4], ['bread', 7, 1, 4], ['lapis_lazuli', 1, 1, 4], ['gold_ingot', 1, 1, 4], ['emerald', 1, 1, 4]] },
  manor: { rolls: [1, 3], entries: [['iron_ingot', 20, 1, 4], ['gold_ingot', 10, 1, 4], ['bread', 20, 1, 1], ['wheat', 20, 1, 4], ['coal', 15, 1, 4], ['spark', 15, 1, 4], ['golden_apple', 15, 1, 1], ['chainmail_chestplate', 10, 1, 1], ['diamond_hoe', 15, 1, 1], ['diamond', 4, 1, 2], ['emerald', 4, 1, 2], ['lapis_lazuli', 8, 1, 5], ['diamond_chestplate', 5, 1, 1], ['book', 10, 1, 1, 'random'], ['saddle', 5, 1, 1]] },
  desert_pyramid: { rolls: [2, 4], entries: [['diamond', 5, 1, 3], ['iron_ingot', 15, 1, 5], ['gold_ingot', 15, 2, 7], ['emerald', 15, 1, 3], ['golden_apple', 20, 1, 1], ['string', 25, 1, 8], ['sand', 15, 1, 8], ['iron_sword', 5, 1, 1], ['golden_chestplate', 4, 1, 1], ['book', 20, 1, 1, 'random'], ['saddle', 20, 1, 1], ['iron_horse_armor', 15, 1, 1], ['golden_horse_armor', 10, 1, 1], ['diamond_horse_armor', 5, 1, 1]] },
  jungle_temple: { rolls: [2, 6], entries: [['diamond', 3, 1, 3], ['iron_ingot', 10, 1, 5], ['gold_ingot', 15, 2, 7], ['emerald', 2, 1, 3], ['string', 20, 1, 8], ['golden_apple', 3, 1, 1], ['iron_helmet', 2, 1, 1], ['golden_leggings', 2, 1, 1], ['book', 1, 1, 1, 'random'], ['saddle', 3, 1, 1], ['iron_horse_armor', 1, 1, 1], ['golden_horse_armor', 1, 1, 1], ['diamond_horse_armor', 1, 1, 1]] },
  igloo: { rolls: [2, 8], entries: [['apple', 15, 1, 3], ['coal', 15, 1, 4], ['gold_nugget', 10, 1, 3], ['stone_axe', 2, 1, 1], ['wheat', 10, 2, 3], ['golden_apple', 1, 1, 1]] },
  outpost: { rolls: [2, 3], entries: [['wheat', 7, 3, 5], ['potato', 5, 2, 5], ['carrot', 5, 3, 5], ['dark_oak_log', 10, 2, 3], ['string', 4, 1, 6], ['iron_ingot', 3, 1, 3], ['iron_sword', 2, 1, 1], ['iron_chestplate', 1, 1, 1], ['experience_bottle', 3, 1, 3], ['crossbow', 2, 1, 1], ['book', 1, 1, 1, 'random']] },
  shipwreck_supply: { rolls: [3, 10], entries: [['wheat', 7, 8, 21], ['carrot', 7, 4, 8], ['potato', 7, 2, 6], ['coal', 6, 2, 8], ['bread', 5, 1, 4], ['pumpkin', 2, 1, 3], ['tnt', 1, 1, 2], ['iron_helmet', 3, 1, 1], ['chainmail_boots', 3, 1, 1], ['stone_axe', 2, 1, 1]] },
  shipwreck_treasure: { rolls: [3, 6], entries: [['iron_ingot', 90, 1, 5], ['gold_ingot', 10, 1, 5], ['emerald', 40, 1, 5], ['diamond', 5, 1, 1], ['iron_nugget', 50, 1, 10], ['gold_nugget', 50, 1, 10], ['lapis_lazuli', 20, 1, 10], ['experience_bottle', 5, 1, 1]] },
  ocean_ruin: { rolls: [2, 5], entries: [['coal', 25, 1, 4], ['wheat', 25, 2, 3], ['gold_nugget', 25, 1, 3], ['emerald', 10, 1, 2], ['iron_ingot', 10, 1, 3], ['golden_apple', 5, 1, 1], ['stone_axe', 5, 1, 1]] },
  buried_treasure: { rolls: [5, 8], entries: [['iron_ingot', 20, 1, 4], ['gold_ingot', 10, 1, 4], ['emerald', 10, 4, 8], ['diamond', 5, 1, 2], ['tnt', 5, 1, 2], ['iron_sword', 5, 1, 1], ['iron_chestplate', 5, 1, 1], ['golden_apple', 3, 1, 1], ['coal', 10, 1, 4]] },
  mineshaft: { rolls: [3, 6], entries: [['golden_apple', 20, 1, 1], ['iron_ingot', 10, 1, 5], ['gold_ingot', 5, 1, 3], ['spark', 5, 4, 9], ['lapis_lazuli', 5, 4, 9], ['diamond', 3, 1, 2], ['coal', 10, 3, 8], ['bread', 15, 1, 3], ['iron_pickaxe', 1, 1, 1], ['rail', 20, 4, 8], ['torch', 15, 1, 16], ['melon', 10, 1, 2], ['pumpkin', 10, 1, 2], ['book', 10, 1, 1, 'random']] },
  stronghold_corridor: { rolls: [2, 3], entries: [['warp_pearl', 10, 1, 1], ['diamond', 3, 1, 3], ['iron_ingot', 10, 1, 5], ['gold_ingot', 5, 1, 3], ['spark', 5, 4, 9], ['bread', 15, 1, 3], ['apple', 15, 1, 3], ['iron_pickaxe', 5, 1, 1], ['iron_sword', 5, 1, 1], ['iron_chestplate', 5, 1, 1], ['iron_helmet', 5, 1, 1], ['iron_leggings', 5, 1, 1], ['iron_boots', 5, 1, 1], ['golden_apple', 1, 1, 1], ['book', 1, 1, 1, 30], ['iron_horse_armor', 1, 1, 1], ['golden_horse_armor', 1, 1, 1], ['diamond_horse_armor', 1, 1, 1]] },
  stronghold_crossing: { rolls: [1, 4], entries: [['iron_ingot', 10, 1, 5], ['gold_ingot', 5, 1, 3], ['spark', 5, 4, 9], ['coal', 10, 3, 8], ['bread', 15, 1, 3], ['apple', 15, 1, 3], ['iron_pickaxe', 1, 1, 1]] },
  stronghold_library: { rolls: [2, 10], entries: [['book', 20, 1, 3], ['paper', 20, 2, 7], ['bookshelf', 10, 1, 3], ['warp_pearl', 6, 1, 2], ['lapis_lazuli', 8, 2, 6], ['gold_ingot', 4, 1, 3], ['diamond', 1, 1, 2], ['book', 10, 1, 1, 30]] },
  hushed_city: { rolls: [5, 10], entries: [['music_disc_tundra', 3, 1, 1], ['music_disc_undertow', 3, 1, 1], ['music_disc_starfall', 2, 1, 1], ['music_disc_ember', 2, 1, 1], ['golden_apple', 6, 1, 2], ['hush', 10, 4, 10], ['hush_sensor', 6, 1, 3], ['wraith_lantern', 6, 1, 2], ['diamond_hoe', 4, 1, 1], ['diamond_leggings', 2, 1, 1], ['iron_leggings', 4, 1, 1], ['diamond', 4, 1, 3], ['emerald', 6, 1, 4], ['bone', 10, 1, 15], ['coal', 7, 6, 15], ['warp_pearl', 4, 1, 3], ['lifeward_totem', 1, 1, 1], ['glow_ink_sac', 4, 1, 3],
    ['diamond_hoe', 3, 1, 1, { lv: [30, 50] }], ['diamond_leggings', 2, 1, 1, { lv: [30, 50] }], ['book', 5, 1, 1, { only: ['renewal'] }], ['book', 3, 1, 1, { only: ['prowl'] }],
    ['book', 6, 1, 1, 30], ['experience_bottle', 3, 1, 3], ['lapis_lazuli', 4, 1, 10],
    ['book', 2, 1, 1, { only: ['wind_burst'] }], ['ballast_core', 1, 1, 1]] }, // wind burst + ballast core: stand-ins for the classic proving-chamber vaults
  ruined_portal: { rolls: [4, 8], entries: [['obsidian', 40, 1, 2], ['flint', 40, 1, 4], ['iron_nugget', 40, 9, 18], ['flint_and_steel', 40, 1, 1], ['fire_charge', 40, 1, 1], ['golden_apple', 15, 1, 1], ['gold_nugget', 15, 4, 24], ['golden_sword', 15, 1, 1, 'random'], ['golden_axe', 15, 1, 1, 'random'], ['golden_hoe', 15, 1, 1, 'random'], ['golden_shovel', 15, 1, 1, 'random'], ['golden_pickaxe', 15, 1, 1, 'random'], ['golden_boots', 15, 1, 1, 'random'], ['golden_chestplate', 15, 1, 1, 'random'], ['golden_helmet', 15, 1, 1, 'random'], ['golden_leggings', 15, 1, 1, 'random'],
    ['book', 5, 1, 1, { only: ['wraith_stride'] }], ['wraith_sand', 5, 2, 6], ['gold_ingot', 5, 2, 8], ['gold_block', 1, 1, 2]] },
  dungeon: { rolls: [3, 7], entries: [['music_disc_lantern', 3, 1, 1], ['music_disc_driftwood', 3, 1, 1], ['music_disc_railway', 2, 1, 1], ['music_disc_mossway', 2, 1, 1], ['bread', 20, 1, 1], ['wheat', 20, 1, 4], ['coal', 15, 1, 4], ['spark', 15, 1, 4], ['string', 10, 1, 8], ['iron_ingot', 10, 1, 4], ['gold_ingot', 5, 1, 4], ['golden_apple', 15, 1, 1], ['diamond', 2, 1, 1], ['iron_chestplate', 3, 1, 1], ['book', 10, 1, 1, 'random'], ['saddle', 20, 1, 1], ['iron_horse_armor', 15, 1, 1], ['golden_horse_armor', 10, 1, 1], ['diamond_horse_armor', 5, 1, 1]] },
};

function rollLoot(table, seed) {
  const t = T[table];
  const slots = new Array(27).fill(null);
  if (!t) return slots;
  const rng = new VF.Random(seed);
  const n = rng.range(t.rolls[0], t.rolls[1]);
  const picks = [];
  for (let i = 0; i < n; i++) picks.push(rng.weighted(t.entries));
  for (const [name, chance, mn, mx] of t.extra || []) if (rng.next() < chance && !(VF.ITEMS[VF.I[name]] || {}).hidden) picks.push([name, 1, mn || 1, mx || 1]); // extra pools (the classic rules: a separate roll per pool)
  for (const e of picks) {
    const st = VF.makeStack(e[0], rng.range(e[2], e[3]));
    if (!st) continue;
    const def = VF.ITEMS[st.id];
    if (st.count > def.maxStack) st.count = def.maxStack;
    if (def.durability && !def.noLootWear) st.damage = Math.floor(def.durability * rng.float(0.1, 0.8));
    const en = e[4], E = VF.Ench;
    if (en !== undefined && E) {
      if (en === 'random') E.enchantRandomly(st, rng);
      else if (typeof en === 'number') E.enchantWithLevels(st, en, true, rng);
      else if (en.lv) E.enchantWithLevels(st, rng.range(en.lv[0], en.lv[1]), true, rng);
      else if (en.only) E.enchantRandomly(st, rng, en.only);
    }
    // spread stacks like the classic version does: put in random empty slot
    for (let tries = 0; tries < 30; tries++) {
      const s = rng.nextInt(27);
      if (!slots[s]) { slots[s] = st; break; }
    }
  }
  return slots;
}

VF.LOOT = T; VF.rollLoot = rollLoot;
})(globalThis.VF = globalThis.VF || {});
