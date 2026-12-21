// Voxel Frontier - the Dragon Scale Gear add-on (original). Switched on per world.
// Items (items.js): dragon scale pickaxe/axe/shovel/hoe (crafted from sharpened dragon scales; tier 5, speed 11,
// 3072 durability), dragon scale helmet/chestplate/leggings/boots (smithing: Dragon Armor Upgrade template + blackforge
// armor + dragon scale; recipes.js UPGRADES) and the template itself. Dragon scales and the grindstone honing come from
// addon_kunai.js (shared items). Every dragon-scale item is fireproof and voidproof (entities.js ItemEntity, weather.js);
// the armor's knockback and magic resistance live in player.js (knockback, MAGIC_SOURCES).
(function (VF) {
'use strict';
// the template: a slab of starstone with a violet scale inset
if (VF.Textures) (function () {
  const T = VF.Textures, { vary, OUT } = T.paint;
  T.add('dragon_armor_upgrade_smithing_template', p => { p.clear();
    for (let y = 2; y < 14; y++) for (let x = 3; x < 13; x++) {
      const rim = x === 3 || x === 12 || y === 2 || y === 13, sc = Math.abs(x - 7.5) + Math.abs(y - 7.5) * 0.8 < 3.4;
      p.set(x, y, vary(rim ? [176, 170, 120] : sc ? ((x + y) % 3 ? [110, 66, 160] : [186, 130, 240]) : [222, 218, 160], p.r, 0.05));
    }
    p.outline(OUT); });
})();
// loot: the template is only in star ships (the bow chest always has one); dragon scales are rare in city chests (addon_kunai.js)
if (VF.LOOT && VF.LOOT.star_ship_glider) (VF.LOOT.star_ship_glider.extra = VF.LOOT.star_ship_glider.extra || []).push(['dragon_armor_upgrade_smithing_template', 1]);
})(globalThis.VF = globalThis.VF || {});
