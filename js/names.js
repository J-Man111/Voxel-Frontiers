// Voxel Frontier - player-facing names: a few hand-picked display names, plus lookups so commands accept the names players
// see (e.g. /give spark_dust or /summon star_dragon) as well as the internal ids.
// Loaded after every script that registers blocks, items, mobs, biomes, structures or add-ons, and before ui.js.
(function (VF) {
'use strict';

// display names that read better than the one made from the id
const EXACT = {
  item: { spark: 'Spark Dust' },
  block: { spark_block: 'Block of Spark' },
  ench: { anglers_luck: "Angler's Luck" },
};
// every name is the game's own, so text needs no rewriting (ui.js still passes log lines through here)
VF.rename = text => text;

const snake = s => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
// snake_case display name -> internal id, so commands accept the names players see (internal ids keep working too)
const Names = VF.Names = { items: {}, mobs: {}, of: {}, enchs: {}, effects: {} };

for (const b of VF.BLOCKS) if (b && EXACT.block[b.name]) b.display = EXACT.block[b.name];
for (const it of VF.ITEMS) if (it) {
  const ex = EXACT.item[it.name] || (it.isBlock && VF.BLOCKS[it.block] && EXACT.block[VF.BLOCKS[it.block].name]);
  if (ex) it.display = ex;
  const n = snake(it.display || it.name);
  if (n !== it.name && VF.I[n] === undefined && !Names.items[n]) Names.items[n] = it.name;
}
for (const k in VF.MOBS) {
  const n = snake(VF.MOBS[k].display || k);
  Names.of[k] = n;
  if (n !== k && !VF.MOBS[n]) Names.mobs[n] = k;
}
if (VF.EFFECTS) for (const k in VF.EFFECTS) { const n = snake(VF.EFFECTS[k].display || k); if (n !== k && !VF.EFFECTS[n]) Names.effects[n] = k; }
if (VF.Ench) for (const k in VF.Ench.DEFS) {
  if (EXACT.ench[k]) VF.Ench.DEFS[k].display = EXACT.ench[k];
  const n = snake(VF.Ench.DEFS[k].display || k); if (n !== k && !VF.Ench.DEFS[n]) Names.enchs[n] = k;
}

// helpers for commands
Names.item = s => VF.I[s] !== undefined ? s : Names.items[s];
Names.mob = s => VF.MOBS[s] ? s : Names.mobs[s];
Names.mobName = k => Names.of[k] || k;
Names.ench = s => VF.Ench && VF.Ench.DEFS[s] ? s : Names.enchs[s] || s;
Names.enchName = k => VF.Ench && VF.Ench.DEFS[k] ? snake(VF.Ench.DEFS[k].display) : k;
Names.effectName = k => VF.EFFECTS && VF.EFFECTS[k] ? snake(VF.EFFECTS[k].display) : k;
Names.effect = s => VF.EFFECTS && VF.EFFECTS[s] ? s : Names.effects[s] || s;
// structure types for /locate are shown by their ids
Names.structure = k => k;
})(globalThis.VF = globalThis.VF || {});
