// Voxel Frontier - optional add-ons (title screen > Add-ons). An add-on's items carry `addon: '<key>'` (items.js) and its
// enchantments the flag 'addon:<key>' (enchant.js). While an add-on is off its items are hidden (creative palette, recipe
// book, crafting, /give, loot) and its enchantments are left out of every list (table, loot, trades, books, /enchant).
// Items already in a world keep working. Per world: world metadata `addons` = { key: true }, applied by main.js start();
// game.settings.addons only holds the defaults ticked on the Create New World screen.
(function (VF) {
'use strict';
VF.ADDONS = [
  { key: 'kunai', name: 'Kunai', desc: 'A tiered throwing knife on a lead: wood, stone, copper, iron, gold, diamond, blackforge and dragon scale. ' +
    'Left click slashes; hold right click to spin it, release to throw it and snap it back. New enchantments: Grapple, Snatch, Momentum, Ricochet, Whirlwind. ' +
    'The star dragon and star city chests drop dragon scales (hone one on a grindstone).' },
  { key: 'dragon_wings', name: 'Dragon Wings', desc: 'An upgraded glider: ring a glider with 8 dragon wing membranes (dropped by the star dragon and found in star city chests). ' +
    'Gives light chest armor. While gliding: hold Sneak to tuck into a steep falcon dive, tap Sneak again near the ground to flare and brake for a safe landing, ' +
    'press Jump to flap for height (costs hunger, or durability when you are hungry).' },
  { key: 'dragon_gear', name: 'Dragon Scale Gear', desc: 'A tier beyond blackforge. Hone dragon scales (from the star dragon, rarely in star city chests) on a grindstone ' +
    'and craft dragon scale pickaxes, axes, shovels and hoes: faster, tougher, and safe from lava and the void. Upgrade blackforge armor at a smithing table ' +
    'with a dragon scale and the Dragon Armor Upgrade template (only in star ship chests) for more toughness, knockback resistance and magic resistance.' },
  { key: 'starsteel', name: 'Starsteel', desc: 'Starsteel ore hides deep inside the outer Starreach islands (generated while the add-on is on). Each ore drops 4-5 nuggets (Bounty helps); ' +
    '9 nuggets make an ingot and 24 ingots a full armor set, crafted with no template. Wearing the full set, press R (Phase Teleport) to teleport up to 20 blocks ' +
    'where you are looking; like a warp pearl it costs hunger and a little health, more the further you go.' },
];
VF.addonOn = key => !!(VF.ADDONS_ON && VF.ADDONS_ON[key]);
VF.applyAddons = on => {
  on = on || {}; VF.ADDONS_ON = on;
  for (const d of VF.ITEM_LIST) if (d.addon) d.hidden = ![].concat(d.addon).some(k => on[k]); // (an item may belong to several add-ons)
  const E = VF.Ench; if (!E) return;
  if (!E.ALL) E.ALL = E.NAMES.slice();
  E.NAMES.length = 0;
  for (const n of E.ALL) { const d = E.DEFS[n]; d.off = !!(d.addon && !on[d.addon]); if (!d.off) E.NAMES.push(n); }
};
VF.applyAddons({});
})(globalThis.VF = globalThis.VF || {});
