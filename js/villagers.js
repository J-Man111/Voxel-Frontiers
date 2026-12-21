// Villager jobs and trading (classic rules, adapted to the items this game has).
// - Jobs: an unemployed adult villager claims a free job site block nearby and takes its profession. If the block goes,
//   a villager that never traded becomes unemployed again; one that has traded keeps its profession and looks for a new site.
// - Levels: Novice, Apprentice, Journeyman, Expert, Master (villager XP 0 / 10 / 70 / 150 / 250); each new level adds
//   two trades picked from that level's pool. The level-up happens when the trading screen closes (with Regeneration).
// - Offers: maxUses, villager XP, price multiplier and demand. While working at its job site in work hours (2000-9000)
//   a villager restocks up to twice a day; demand rises with heavy use and raises prices.
// - Reputation (classic gossip, one player): curing a zombie villager (major + minor positive) and trading lower prices;
//   hurting a villager raises them. Village Champion gives its classic discount.
// - Wandering trader: 5 common offers + 1 rare, never restocks.
// Where a classic trade needs an item this game does not have, a close stand-in is used or the trade is left out.
(function (VF) {
'use strict';
const B = VF.B, S = VF.state, id = s => s & 1023, TAU = Math.PI * 2;
const LEVEL_XP = [0, 10, 70, 150, 250];                       // XP needed to reach level 1..5
const LEVEL_NAMES = ['Novice', 'Apprentice', 'Journeyman', 'Expert', 'Master'];
const PROFS = VF.VILLAGER_PROFS || ['none'];                  // index = villager.profession (mobtypes.js)
const PIDX = n => PROFS.indexOf(n);
const JOB_BLOCK = { armorer: 'blast_furnace', butcher: 'smoker', cartographer: 'cartography_table', cleric: 'brewing_stand', farmer: 'composter',
  fisherman: 'barrel', fletcher: 'fletching_table', leatherworker: 'cauldron', librarian: 'lectern', mason: 'stonecutter', shepherd: 'loom',
  toolsmith: 'smithing_table', weaponsmith: 'grindstone' };
const JOB_OF = {}; // block id -> profession name
for (const [p, b] of Object.entries(JOB_BLOCK)) if (B[b] !== undefined) JOB_OF[B[b]] = p;

// ------------------------------------------------------------------ trade tables
// [buy, n, sell, n, maxUses, villagerXp, priceMult, opts]; 'E' = emerald. opts: { b2: [item, n] second cost, ench: true (sell item
// enchanted with level 5-19, price + level), book: true (librarian enchanted book) }.
const E = 'E', BOOK = { book: true };
const T = {
  armorer: [
    [['coal', 15, E, 1, 16, 2, 0.05], [E, 5, 'iron_helmet', 1, 12, 1, 0.2], [E, 9, 'iron_chestplate', 1, 12, 1, 0.2], [E, 7, 'iron_leggings', 1, 12, 1, 0.2], [E, 4, 'iron_boots', 1, 12, 1, 0.2]],
    [['iron_ingot', 4, E, 1, 12, 10, 0.05], [E, 1, 'chainmail_boots', 1, 12, 5, 0.2], [E, 3, 'chainmail_leggings', 1, 12, 5, 0.2]],
    [['lava_bucket', 1, E, 1, 12, 20, 0.05], ['diamond', 1, E, 1, 12, 20, 0.05], [E, 1, 'chainmail_helmet', 1, 12, 10, 0.2], [E, 4, 'chainmail_chestplate', 1, 12, 10, 0.2]],
    [[E, 14, 'diamond_leggings', 1, 3, 15, 0.2, { ench: true }], [E, 8, 'diamond_boots', 1, 3, 15, 0.2, { ench: true }]],
    [[E, 8, 'diamond_helmet', 1, 3, 30, 0.2, { ench: true }], [E, 16, 'diamond_chestplate', 1, 3, 30, 0.2, { ench: true }]],
  ],
  butcher: [
    [['chicken', 14, E, 1, 16, 2, 0.05], ['porkchop', 7, E, 1, 16, 2, 0.05], ['rabbit', 4, E, 1, 16, 2, 0.05]],
    [['coal', 15, E, 1, 16, 10, 0.05], [E, 1, 'cooked_porkchop', 5, 16, 5, 0.05], [E, 1, 'cooked_chicken', 8, 16, 5, 0.05]],
    [['mutton', 7, E, 1, 16, 20, 0.05], ['beef', 10, E, 1, 16, 20, 0.05]],
    [[E, 1, 'cooked_mutton', 4, 12, 15, 0.05], [E, 1, 'cooked_beef', 3, 12, 15, 0.05]],      // stand-ins for dried kelp blocks
    [['cod', 10, E, 1, 12, 30, 0.05], [E, 1, 'cooked_rabbit', 3, 12, 30, 0.05]],              // stand-ins for sweet berries
  ],
  cartographer: [ // no maps, compasses or banners in this game: stand-ins
    [['paper', 24, E, 1, 16, 2, 0.05], [E, 1, 'book', 1, 12, 1, 0.05]],
    [['glass_pane', 11, E, 1, 16, 10, 0.05], [E, 1, 'glass', 4, 12, 5, 0.05]],
    [[E, 13, 'seeker_eye', 1, 12, 10, 0.2]],                                                  // explorer map stand-in: finds a stronghold
    [[E, 2, 'white_carpet', 4, 12, 15, 0.05], [E, 3, 'white_bed', 1, 12, 15, 0.05]],
    [[E, 3, 'bookshelf', 1, 12, 30, 0.05], [E, 4, 'lightstone', 2, 12, 30, 0.05]],
  ],
  cleric: [
    [['rotten_flesh', 32, E, 1, 16, 2, 0.05], [E, 1, 'spark', 2, 12, 1, 0.05]],
    [['gold_ingot', 3, E, 1, 12, 10, 0.05], [E, 1, 'lapis_lazuli', 1, 12, 5, 0.05]],
    [['rabbit_foot', 2, E, 1, 12, 20, 0.05], [E, 4, 'lightstone', 1, 12, 10, 0.05]],
    [['glass_bottle', 9, E, 1, 12, 30, 0.05], [E, 5, 'warp_pearl', 1, 12, 15, 0.05]],
    [['cinder_wart', 22, E, 1, 12, 30, 0.05], [E, 3, 'experience_bottle', 1, 12, 30, 0.05]],
  ],
  farmer: [
    [['wheat', 20, E, 1, 16, 2, 0.05], ['potato', 26, E, 1, 16, 2, 0.05], ['carrot', 22, E, 1, 16, 2, 0.05], [E, 1, 'bread', 6, 16, 1, 0.05]],
    [['pumpkin', 6, E, 1, 12, 10, 0.05], [E, 1, 'apple', 4, 16, 5, 0.05]],
    [['melon', 4, E, 1, 12, 20, 0.05], [E, 1, 'baked_potato', 6, 12, 10, 0.05]],
    [[E, 1, 'mushroom_stew', 1, 12, 15, 0.05], [E, 1, 'cooked_porkchop', 4, 12, 15, 0.05]],
    [[E, 3, 'golden_carrot', 3, 12, 30, 0.05], [E, 12, 'golden_apple', 1, 12, 30, 0.05]],
  ],
  fisherman: [
    [['string', 20, E, 1, 16, 2, 0.05], ['coal', 10, E, 1, 16, 2, 0.05], [E, 1, 'cooked_cod', 6, 16, 1, 0.05, { b2: ['cod', 6] }]],
    [['cod', 15, E, 1, 16, 10, 0.05], [E, 1, 'cooked_salmon', 6, 16, 5, 0.05, { b2: ['salmon', 6] }]],
    [['salmon', 13, E, 1, 16, 20, 0.05], [E, 3, 'fishing_rod', 1, 3, 10, 0.2, { ench: true }]],
    [['tropical_fish', 6, E, 1, 12, 30, 0.05]],
    [['pufferfish', 4, E, 1, 12, 30, 0.05]],
  ],
  fletcher: [
    [['stick', 32, E, 1, 16, 2, 0.05], [E, 1, 'arrow', 16, 12, 1, 0.05], ['gravel', 10, 'flint', 10, 12, 1, 0.05, { b2: [E, 1] }]],
    [['flint', 26, E, 1, 12, 10, 0.05], [E, 2, 'bow', 1, 12, 5, 0.05]],
    [['string', 14, E, 1, 16, 20, 0.05], [E, 3, 'crossbow', 1, 12, 10, 0.05]],
    [['feather', 24, E, 1, 16, 30, 0.05], [E, 2, 'bow', 1, 3, 15, 0.2, { ench: true }]],
    [[E, 3, 'crossbow', 1, 3, 30, 0.2, { ench: true }], [E, 2, 'arrow', 32, 12, 30, 0.05]],
  ],
  leatherworker: [ // no leather armor in this game: stand-ins
    [['leather', 6, E, 1, 16, 2, 0.05], [E, 1, 'leather', 2, 12, 1, 0.05]],
    [['flint', 26, E, 1, 12, 10, 0.05], [E, 2, 'string', 8, 12, 5, 0.05]],
    [['rabbit_hide', 9, E, 1, 12, 20, 0.05], [E, 3, 'feather', 12, 12, 10, 0.05]],
    [['rabbit_foot', 4, E, 1, 12, 30, 0.05], [E, 6, 'leather_horse_armor', 1, 12, 15, 0.2]],
    [[E, 6, 'saddle', 1, 12, 30, 0.2]],
  ],
  librarian: [
    [['paper', 24, E, 1, 16, 2, 0.05], [E, 9, 'bookshelf', 1, 12, 1, 0.05], [E, 0, 'enchanted_book', 1, 12, 1, 0.2, BOOK]],
    [['book', 4, E, 1, 12, 10, 0.05], [E, 0, 'enchanted_book', 1, 12, 5, 0.2, BOOK], [E, 1, 'torch', 8, 12, 5, 0.05]],
    [['ink_sac', 5, E, 1, 12, 20, 0.05], [E, 1, 'glass', 4, 12, 10, 0.05], [E, 0, 'enchanted_book', 1, 12, 10, 0.2, BOOK]],
    [[E, 0, 'enchanted_book', 1, 12, 15, 0.2, BOOK], [E, 4, 'seeker_eye', 1, 12, 15, 0.2]],
    [[E, 0, 'enchanted_book', 1, 12, 30, 0.2, BOOK]],
  ],
  mason: [
    [['stone', 20, E, 1, 16, 2, 0.05], [E, 1, 'stone_bricks', 10, 16, 1, 0.05]],
    [['granite', 16, E, 1, 16, 10, 0.05], ['andesite', 16, E, 1, 16, 10, 0.05], ['diorite', 16, E, 1, 16, 10, 0.05], [E, 1, 'chiseled_stone_bricks', 4, 16, 5, 0.05]],
    [[E, 1, 'white_terracotta', 1, 12, 10, 0.05], [E, 1, 'orange_terracotta', 1, 12, 10, 0.05], [E, 1, 'terracotta', 1, 12, 10, 0.05]],
    [['quartz', 12, E, 1, 12, 30, 0.05], [E, 1, 'smooth_stone', 4, 12, 15, 0.05]],
    [[E, 1, 'quartz_block', 1, 12, 30, 0.05]],
  ],
  shepherd: [
    [['white_wool', 18, E, 1, 16, 2, 0.05], ['gray_wool', 18, E, 1, 16, 2, 0.05], [E, 2, 'shears', 1, 12, 1, 0.05]],
    [[E, 1, 'white_wool', 1, 16, 5, 0.05], [E, 1, 'gray_wool', 1, 16, 5, 0.05], [E, 1, 'white_carpet', 4, 16, 5, 0.05]],
    [[E, 3, 'white_bed', 1, 12, 10, 0.05], [E, 3, 'red_bed', 1, 12, 10, 0.05]],
    [[E, 3, 'blue_bed', 1, 12, 15, 0.05], [E, 3, 'gray_bed', 1, 12, 15, 0.05]],
    [[E, 2, 'white_carpet', 12, 12, 30, 0.05]],
  ],
  toolsmith: [
    [['coal', 15, E, 1, 16, 2, 0.05], [E, 1, 'stone_axe', 1, 12, 1, 0.2], [E, 1, 'stone_shovel', 1, 12, 1, 0.2], [E, 1, 'stone_pickaxe', 1, 12, 1, 0.2], [E, 1, 'stone_hoe', 1, 12, 1, 0.2]],
    [['iron_ingot', 4, E, 1, 12, 10, 0.05], [E, 2, 'iron_shovel', 1, 12, 5, 0.2]],
    [['flint', 30, E, 1, 12, 20, 0.05], [E, 1, 'iron_axe', 1, 3, 10, 0.2, { ench: true }], [E, 2, 'iron_shovel', 1, 3, 10, 0.2, { ench: true }], [E, 3, 'iron_pickaxe', 1, 3, 10, 0.2, { ench: true }], [E, 4, 'diamond_hoe', 1, 3, 10, 0.2]],
    [['diamond', 1, E, 1, 12, 30, 0.05], [E, 12, 'diamond_axe', 1, 3, 15, 0.2, { ench: true }], [E, 5, 'diamond_shovel', 1, 3, 15, 0.2, { ench: true }]],
    [[E, 13, 'diamond_pickaxe', 1, 3, 30, 0.2, { ench: true }]],
  ],
  weaponsmith: [
    [['coal', 15, E, 1, 16, 2, 0.05], [E, 3, 'iron_axe', 1, 12, 1, 0.2], [E, 2, 'iron_sword', 1, 3, 1, 0.2, { ench: true }]],
    [['iron_ingot', 4, E, 1, 12, 10, 0.05], [E, 4, 'iron_sword', 1, 12, 5, 0.2]],
    [['flint', 24, E, 1, 12, 20, 0.05], [E, 6, 'crossbow', 1, 12, 10, 0.2]],
    [['diamond', 1, E, 1, 12, 30, 0.05], [E, 12, 'diamond_axe', 1, 3, 15, 0.2, { ench: true }]],
    [[E, 8, 'diamond_sword', 1, 3, 30, 0.2, { ench: true }]],
  ],
};
// wandering trader: [emeralds, item, count, maxUses]
const TRADER_COMMON = [[1, 'dandelion', 1, 12], [1, 'poppy', 1, 12], [1, 'cornflower', 1, 12], [1, 'allium', 1, 12], [1, 'blue_orchid', 1, 12], [1, 'oxeye_daisy', 1, 12],
  [1, 'fern', 1, 12], [1, 'sugar_cane', 1, 8], [1, 'pumpkin', 1, 4], [3, 'cactus', 1, 8], [1, 'vine', 3, 4], [1, 'lily_pad', 2, 5], [1, 'brown_mushroom', 1, 4],
  [1, 'red_mushroom', 1, 4], [1, 'sand', 8, 8], [1, 'red_sand', 4, 6], [5, 'oak_sapling', 1, 8], [5, 'birch_sapling', 1, 8], [5, 'spruce_sapling', 1, 8],
  [5, 'jungle_sapling', 1, 8], [5, 'acacia_sapling', 1, 8], [5, 'dark_oak_sapling', 1, 8], [2, 'lightstone', 1, 5], [4, 'slime_ball', 1, 5], [1, 'wheat_seeds', 1, 12],
  [1, 'coarse_dirt', 2, 6], [1, 'clay', 2, 6], [1, 'podzol', 3, 6]];
const TRADER_RARE = [[3, 'packed_ice', 1, 6], [1, 'gunpowder', 1, 8], [3, 'podzol', 3, 6], [5, 'tropical_fish', 1, 4], [5, 'pufferfish', 1, 4], [6, 'ice', 8, 4]];
const NO_TRADE_BOOK = new Set(['wraith_stride', 'prowl', 'density', 'breach', 'wind_burst', 'lunge']);

const has = n => n === E || VF.I[n] !== undefined;
const stackOf = (n, c) => ({ id: n === E ? VF.I.emerald : VF.I[n], count: c, damage: 0 });
const rng = () => new VF.Random((Math.random() * 2 ** 31) | 0);

function makeOffer(e, level) {
  const [buy, bn, sell, sn, maxUses, xp, mult, o = {}] = e;
  if (!has(buy) || (!o.book && !has(sell)) || (o.b2 && !has(o.b2[0]))) return null;
  const off = { buy: stackOf(buy, bn), sell: stackOf(o.book ? 'book' : sell, sn), uses: 0, maxUses, xp, mult, demand: 0 };
  if (o.b2) off.buy2 = stackOf(o.b2[0], o.b2[1]);
  if (o.ench) { // the classic rules: enchanted with level 5-19, price + level (max 64)
    const r = rng(), lv = 5 + r.nextInt(15);
    VF.Ench.enchantWithLevels(off.sell, lv, false, r);
    off.buy.count = Math.min(64, bn + lv);
  }
  if (o.book) { // the classic rules: 2 + rand(5 + 10*level) + 3*level emeralds, doubled for treasure, plus a book
    const r = rng(), D = VF.Ench.DEFS, pool = VF.Ench.NAMES.filter(n => !NO_TRADE_BOOK.has(n));
    const n = pool[r.nextInt(pool.length)], lvl = 1 + r.nextInt(D[n].max);
    let cost = 2 + r.nextInt(5 + lvl * 10) + 3 * lvl;
    if (D[n].treasure) cost *= 2;
    off.sell = { id: VF.I.enchanted_book, count: 1, damage: 0, ench: { [n]: lvl } };
    off.buy.count = Math.min(64, cost);
    off.buy2 = stackOf('book', 1);
  }
  return off;
}
// two new offers from a level's pool (fewer if the pool is smaller), never the same sell item twice
function addLevelOffers(m, level) {
  const prof = PROFS[m.profession], pools = T[prof];
  if (!pools || !pools[level - 1]) return;
  const pool = pools[level - 1].slice();
  let added = 0;
  while (pool.length && added < 2) {
    const e = pool.splice(Math.floor(Math.random() * pool.length), 1)[0], off = makeOffer(e, level);
    if (!off) continue;
    if (m.trades.some(t => t.sell.id === off.sell.id && t.buy.id === off.buy.id && !off.sell.ench)) continue;
    m.trades.push(off); added++;
  }
}
function ensureTrades(m) {
  if (m.type === 'wandering_trader') {
    if (m.trades) return m.trades;
    m.trades = [];
    const common = TRADER_COMMON.filter(e => has(e[1])), rare = TRADER_RARE.filter(e => has(e[1]));
    for (let k = 0; k < 5 && common.length; k++) { const [p, n, c, u] = common.splice(Math.floor(Math.random() * common.length), 1)[0]; m.trades.push({ buy: stackOf(E, p), sell: stackOf(n, c), uses: 0, maxUses: u, xp: 1, mult: 0.05, demand: 0 }); }
    if (rare.length) { const [p, n, c, u] = rare[Math.floor(Math.random() * rare.length)]; m.trades.push({ buy: stackOf(E, p), sell: stackOf(n, c), uses: 0, maxUses: u, xp: 1, mult: 0.05, demand: 0 }); }
    return m.trades;
  }
  if (!m.trades) { m.trades = []; m.vlevel = 1; m.vxp = 0; addLevelOffers(m, 1); }
  return m.trades;
}
const canTrade = m => m.type === 'wandering_trader' || (!m.baby && T[PROFS[m.profession]]);

// ------------------------------------------------------------------ prices and reputation
const reputation = m => (m.repMajor || 0) * 5 + (m.repMinor || 0) + (m.repTrade || 0) - (m.repNeg || 0);
function price(m, o, P) {
  const base = o.buy.count;
  let p = base + Math.max(0, Math.floor(base * (o.demand || 0) * o.mult));
  if (m.type === 'villager') {
    p -= Math.floor(reputation(m) * o.mult);
    const hero = P && VF.Effects && VF.Effects.level ? VF.Effects.level(P, 'village_champion') : 0; // 1-based level, 0 = none
    if (hero) p -= Math.max(1, Math.floor((0.3 + 0.0625 * (hero - 1)) * base));
  }
  return Math.max(1, Math.min(VF.ITEMS[o.buy.id].maxStack, p));
}
// the offer the two payment stacks satisfy (the selected one first), with what it costs
function match(m, a, b, sel, P) {
  const list = ensureTrades(m), order = sel >= 0 && list[sel] ? [sel, ...list.keys()] : [...list.keys()];
  for (const i of order) {
    const o = list[i]; if (o.uses >= o.maxUses) continue;
    const p = price(m, o, P);
    if (!a || a.id !== o.buy.id || a.count < p) continue;
    if (o.buy2 && (!b || b.id !== o.buy2.id || b.count < o.buy2.count)) continue;
    return { i, o, p };
  }
  return null;
}
// a trade went through: stock, villager XP, player XP, reputation; levels up when the screen closes
function traded(m, o, em) {
  o.uses++;
  m.vxp = (m.vxp || 0) + o.xp;
  if (m.type === 'villager') m.repTrade = Math.min(25, (m.repTrade || 0) + 2);
  if (em) em.spawnXp(m.x, m.y + 0.5, m.z, 3 + Math.floor(Math.random() * 4)); // the classic rules: 3-6 XP per trade
  VF.sfxMob && VF.sfxMob(m, 'ambient');
  if (m.type === 'villager' && (m.vlevel || 1) < 5 && m.vxp >= LEVEL_XP[m.vlevel || 1]) m.levelPending = true;
}
function endTrade(m, em) {
  m.tradingWith = null;
  while (m.levelPending && (m.vlevel || 1) < 5) {
    m.vlevel = (m.vlevel || 1) + 1; addLevelOffers(m, m.vlevel);
    m.levelPending = m.vlevel < 5 && m.vxp >= LEVEL_XP[m.vlevel];
    if (VF.Effects) VF.Effects.add(m, 'regeneration', 200, 0);
    if (em) for (let k = 0; k < 12; k++) em.effectParticle(m.x + (Math.random() - 0.5), m.y + 1 + Math.random() * 1.2, m.z + (Math.random() - 0.5), [0.3, 1, 0.3]);
  }
  m.levelPending = false;
}
// restock: classic demand update, then every offer is full again
function restock(m) {
  for (const o of m.trades || []) { o.demand = Math.max(0, (o.demand || 0) + o.uses - (o.maxUses - o.uses)); o.uses = 0; }
}

// ------------------------------------------------------------------ jobs
const keyOf = p => p[0] + ',' + p[1] + ',' + p[2];
function claimedSites(em, except) {
  const s = new Set();
  for (const o of em.mobs || em.list) if (o !== except && o.type === 'villager' && o.jobSite && !o.dead) s.add(keyOf(o.jobSite));
  return s;
}
// the nearest free job site within 20 blocks (and 6 up/down); only `want` profession if given
function findSite(m, em, want) {
  const w = m.world, x0 = Math.floor(m.x), y0 = Math.floor(m.y), z0 = Math.floor(m.z), taken = claimedSites(em, m);
  let best = null, bd = Infinity;
  for (let dx = -20; dx <= 20; dx++) for (let dz = -20; dz <= 20; dz++) {
    if (!w.isReady(x0 + dx, z0 + dz)) continue;
    for (let dy = -6; dy <= 6; dy++) {
      const b = id(w.getBlock(x0 + dx, y0 + dy, z0 + dz)), p = JOB_OF[b];
      if (!p || (want && p !== want)) continue;
      const d = dx * dx + dy * dy * 4 + dz * dz;
      if (d < bd && !taken.has((x0 + dx) + ',' + (y0 + dy) + ',' + (z0 + dz))) { bd = d; best = [x0 + dx, y0 + dy, z0 + dz, p]; }
    }
  }
  return best;
}
const isWork = t => t >= 2000 && t < 9000;
// called from the villager hooks every tick
function villagerTick(m, em) {
  const w = m.world, P = em.player;
  if (m.tradingWith) {
    const T2 = m.tradingWith;
    if (!T2.alive || Math.hypot(T2.x - m.x, T2.z - m.z) > 8 || !VF.tradeOpen || !VF.tradeOpen(m)) endTrade(m, em);
  }
  // daily bookkeeping: restock counter and fading gossip
  const day = Math.floor(w.ticks / 24000);
  if (m.restockDay !== day) {
    if (m.restockDay !== undefined) { m.repNeg = Math.max(0, (m.repNeg || 0) - 10); m.repTrade = Math.max(0, (m.repTrade || 0) - 2); m.repMinor = Math.max(0, (m.repMinor || 0) - 1); }
    m.restockDay = day; m.restocks = 0;
  }
  if (m.baby || (m.age + m.uid) % 100 !== 0) return;
  summonSentinel(m, em);
  const prof = PROFS[m.profession];
  if (m.jobSite) { // still there?
    const [x, y, z] = m.jobSite;
    if (w.isReady(x, z) && JOB_OF[id(w.getBlock(x, y, z))] !== prof) {
      m.jobSite = null;
      if (!m.vxp) { m.profession = PIDX('none'); m.trades = null; m.vlevel = 0; puff(m, em, [0.6, 0.6, 0.6]); }
    }
  } else if (prof === 'none' || (prof !== 'nitwit' && JOB_BLOCK[prof])) {
    if ((m.age + m.uid) % 200 !== 0) return; // look for work every 10 s
    const site = findSite(m, em, prof === 'none' ? null : prof);
    if (site) {
      m.jobSite = site.slice(0, 3);
      if (prof === 'none') { m.profession = PIDX(site[3]); m.trades = null; ensureTrades(m); }
      puff(m, em, [0.3, 1, 0.3]);
      VF.sfx && VF.sfx('click', site[0] + 0.5, site[1] + 0.5, site[2] + 0.5, 0.4, 0.8);
    }
  }
  void P;
}
// classic-style sentinel summoning (simplified): when 3+ villagers are within 10 blocks and none of them has seen an iron sentinel
// within 16 blocks, one is summoned near them. A villager tries at most every 30 s (every 5 s while fleeing a zombie or illager).
function summonSentinel(m, em) {
  const w = m.world;
  if (w.dim === 'cinder' || !VF.MOBS.iron_sentinel) return;
  if (w.ticks - (m.sentinelTry || -1e9) < (m.fleeFrom ? 100 : 600)) return;
  m.sentinelTry = w.ticks;
  let villagers = 0;
  for (const o of em.list) {
    if (!o.isMob || o.dead || o.deathTime) continue;
    const d = Math.hypot(o.x - m.x, o.z - m.z);
    if (o.type === 'iron_sentinel' && d < 16 && Math.abs(o.y - m.y) < 10) return;
    if (o.type === 'villager' && !o.baby && d < 10) villagers++;
  }
  if (villagers < 3) return;
  const def = VF.MOBS.iron_sentinel, spaceFree = VF.MobKit.spaceFree;
  for (let t = 0; t < 10; t++) {
    const x = Math.floor(m.x) + Math.floor(Math.random() * 17) - 8, z = Math.floor(m.z) + Math.floor(Math.random() * 17) - 8;
    if (!w.isReady(x, z)) continue;
    for (let y = Math.floor(m.y) + 6; y >= Math.floor(m.y) - 6; y--) {
      if (!VF.SOLID[id(w.getBlock(x, y - 1, z))] || VF.FLUID[id(w.getBlock(x, y, z))] || !spaceFree(w, x, y, z, def)) continue;
      const g = em.spawnMob('iron_sentinel', x + 0.5, y, z + 0.5, Math.random() * TAU, { persistent: true });
      if (g) { g.home = [x + 0.5, y, z + 0.5]; em.puff && em.puff(x + 0.5, y + 1, z + 0.5, 12, [0.8, 0.8, 0.8], 0.8, 0.1); }
      return;
    }
  }
}
function puff(m, em, col) { for (let k = 0; k < 8; k++) em.effectParticle(m.x + (Math.random() - 0.5) * 0.8, m.y + 1.6 + Math.random() * 0.6, m.z + (Math.random() - 0.5) * 0.8, col); }
// AI layer: stand still while trading; during work hours walk to the job site and restock there. Returns true when it steered.
function villagerAI(m, em) {
  if (m.tradingWith) { m.goal = null; m.path = null; m.lookAt(m.tradingWith); return true; }
  if (m.panic > 0 || m.fleeFrom || m.baby) return false;
  if (m.def.avoid && (m.age + m.uid) % 5 === 0) { m.fleeFrom = m.findAvoid(em); if (m.fleeFrom) return false; }
  const w = m.world, js = m.jobSite;
  if (!js || !isWork(w.time) || w.dim === 'cinder') return false;
  const d = Math.hypot(js[0] + 0.5 - m.x, js[2] + 0.5 - m.z);
  if (d > 2.2) {
    if (!m.jobStand || m.age % 200 === 0) m.jobStand = standBy(w, js);
    const t = m.jobStand || [js[0] + 0.5, js[1], js[2] + 0.5];
    m.pathTo(t[0], t[1], t[2], m.def.wanderSpeed || 1);
    return true;
  }
  m.goal = null; m.path = null;
  m.lookAt({ x: js[0] + 0.5, y: js[1] + 0.5, z: js[2] + 0.5, eyeY: js[1] + 0.5 });
  if (m.trades && m.trades.some(o => o.uses > 0) && (m.restocks || 0) < 2 && w.ticks - (m.lastRestock || -1e9) > 1200) {
    restock(m); m.restocks = (m.restocks || 0) + 1; m.lastRestock = w.ticks;
  }
  return true;
}
// an open floor cell next to the job site
function standBy(w, js) {
  for (const [dx, dz] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (const dy of [0, -1, 1]) {
    const x = js[0] + dx, y = js[1] + dy, z = js[2] + dz;
    if (!VF.SOLID[id(w.getBlock(x, y, z))] && !VF.SOLID[id(w.getBlock(x, y + 1, z))] && VF.SOLID[id(w.getBlock(x, y - 1, z))]) return [x + 0.5, y, z + 0.5];
  }
  return null;
}

// ------------------------------------------------------------------ hook into the villager and wandering trader definitions
const H = VF.MOB_HOOKS;
if (H && H.villager) {
  const V = H.villager, oldTick = V.tick, oldInit = V.init, oldDie = V.die;
  V.init = (m, o) => {
    oldInit(m, o);
    if (o.profession === undefined && !o.restoring) m.profession = Math.random() < 0.05 ? PIDX('nitwit') : PIDX('none'); // new villagers look for a job
  };
  V.tick = (m, em) => { if (oldTick) oldTick(m, em); villagerTick(m, em); };
  V.ai = (m, em) => villagerAI(m, em);
  V.interact = (m, P, hd) => {
    if (hd && (hd.spawnEgg || hd.name === 'name_tag')) return undefined;
    if (!canTrade(m)) { m.shake = 25; m.lookAt(P); VF.sfxMob && VF.sfxMob(m, 'ambient'); return true; } // unemployed, nitwit or baby: shakes its head
    ensureTrades(m); m.tradingWith = P; m.goal = null;
    P.events.push({ type: 'open', ui: 'trade', mob: m });
    return true;
  };
  V.attacked = (m, a) => { if (a && a.inv) m.repNeg = Math.min(200, (m.repNeg || 0) + 25); return undefined; };
  V.die = (m, attacker, em) => {
    const before = em ? em.list.length : 0, r = oldDie ? oldDie(m, attacker, em) : undefined;
    if (em && em.list.length > before) { const z = em.list[em.list.length - 1]; if (z.type === 'zombie_villager') copyTrade(m, z); } // a zombie villager keeps the trades
    return r;
  };
}
if (H && H.wandering_trader) {
  const W = H.wandering_trader, oldTick = W.tick;
  W.tick = (m, em) => { if (oldTick) oldTick(m, em); if (m.tradingWith && (!m.tradingWith.alive || Math.hypot(m.tradingWith.x - m.x, m.tradingWith.z - m.z) > 8 || !VF.tradeOpen || !VF.tradeOpen(m))) endTrade(m, em); };
  W.ai = m => { if (m.tradingWith) { m.goal = null; m.path = null; m.lookAt(m.tradingWith); return true; } return false; };
  W.interact = (m, P, hd) => {
    if (hd && hd.spawnEgg) return undefined;
    ensureTrades(m); m.tradingWith = P; m.goal = null;
    P.events.push({ type: 'open', ui: 'trade', mob: m });
    return true;
  };
}
// curing a zombie villager: it keeps its trades and gives a big, lasting discount
if (H && H.zombie_villager) {
  const Z = H.zombie_villager, oldTick = Z.tick;
  Z.tick = (m, em) => {
    const n = em.list.length, was = m.convert;
    oldTick(m, em);
    if (was === 1 && m.dead && em.list.length > n) {
      const v = em.list[em.list.length - 1];
      if (v.type === 'villager') { copyTrade(m, v); v.repMajor = Math.min(100, (v.repMajor || 0) + 20); v.repMinor = Math.min(200, (v.repMinor || 0) + 25); }
    }
  };
}
const TRADE_KEYS = ['trades', 'vxp', 'vlevel', 'repMajor', 'repMinor', 'repTrade', 'repNeg'];
function copyTrade(from, to) { for (const k of TRADE_KEYS) if (from[k] !== undefined) to[k] = from[k]; }

VF.Villagers = { T, LEVEL_XP, LEVEL_NAMES, JOB_BLOCK, JOB_OF, PROFS, ensureTrades, canTrade, price, match, traded, endTrade, restock, reputation, findSite, TRADE_KEYS };

// ------------------------------------------------------------------ textures for the job site blocks and new items
if (VF.Textures) (function () {
  const Tx = VF.Textures, P = Tx.paint, { noisy, vary, mix, planks, bordered, OUT } = P, add = Tx.add;
  const OAK = [162, 130, 78], SPRUCE = [114, 84, 48], BIRCH = [192, 175, 121], DARK = [66, 43, 20], STONE = [125, 125, 125], IRON = [60, 60, 66];
  const frame = (p, c) => { for (let i = 0; i < 16; i++) { p.set(i, 0, c); p.set(i, 15, c); p.set(0, i, c); p.set(15, i, c); } };
  const tiles = {
    lectern_top: p => { planks(OAK)(p); for (let y = 2; y < 14; y++) for (let x = 3; x < 13; x++) p.set(x, y, vary(x === 8 ? [180, 170, 150] : [235, 228, 205], p.r, 0.03)); frame(p, [100, 78, 44]); },
    lectern_side: p => { planks(OAK)(p); for (let y = 0; y < 16; y++) { p.set(0, y, [100, 78, 44]); p.set(15, y, [100, 78, 44]); } },
    lectern_front: p => { planks(OAK)(p); for (let y = 2; y < 14; y++) for (let x = 5; x < 11; x++) if ((x + y) % 4 === 0) p.set(x, y, [200, 170, 110]); },
    lectern_base: p => { planks(OAK)(p); frame(p, [100, 78, 44]); },
    composter_side: p => { planks(SPRUCE)(p); for (let x = 0; x < 16; x++) { p.set(x, 0, [70, 50, 26]); p.set(x, 15, [70, 50, 26]); p.set(x, 7, [80, 58, 30]); } },
    composter_top: p => { p.clear(); for (let i = 0; i < 16; i++) for (const j of [0, 1, 14, 15]) { p.set(i, j, vary(SPRUCE, p.r, 0.05)); p.set(j, i, vary(SPRUCE, p.r, 0.05)); } },
    composter_bottom: p => planks(SPRUCE)(p),
    composter_compost: p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(n[i] > 0.6 ? [90, 120, 40] : [70, 50, 30], p.r, 0.1)); },
    barrel_side: p => { planks(SPRUCE)(p); for (let x = 0; x < 16; x++) for (const y of [2, 13]) p.set(x, y, vary([55, 55, 60], p.r, 0.05)); },
    barrel_top: p => { planks(SPRUCE)(p); frame(p, [80, 58, 30]); for (let y = 6; y < 10; y++) for (let x = 4; x < 12; x++) p.set(x, y, [50, 36, 20]); },
    barrel_bottom: p => { planks(SPRUCE)(p); frame(p, [80, 58, 30]); },
    smoker_side: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(y < 4 ? [90, 70, 50] : y > 12 ? [70, 70, 72] : [128, 124, 118], p.r, 0.06)); },
    smoker_top: p => { noisy([95, 90, 85], 0.05, 0.1)(p); for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) p.set(x, y, [40, 38, 36]); },
    smoker_bottom: p => noisy([100, 98, 96], 0.05, 0.1)(p),
    smoker_front: p => { tiles.smoker_side(p); for (let y = 7; y < 12; y++) for (let x = 4; x < 12; x++) p.set(x, y, [30, 28, 26]); for (let x = 3; x < 13; x++) p.set(x, 6, [60, 60, 62]); },
    smoker_front_on: p => { tiles.smoker_front(p); for (let y = 9; y < 12; y++) for (let x = 4; x < 12; x++) p.set(x, y, vary(y === 9 ? [255, 210, 60] : [240, 110, 20], p.r, 0.1)); },
    blast_furnace_side: p => { bordered([110, 110, 114], [80, 80, 84])(p); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if ((x + y) % 3 === 0) p.set(x, y, [70, 70, 74]); },
    blast_furnace_top: p => { bordered([100, 100, 104], [70, 70, 74])(p); for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) p.set(x, y, vary(IRON, p.r, 0.05)); },
    blast_furnace_front: p => { tiles.blast_furnace_side(p); for (let y = 7; y < 13; y++) for (let x = 4; x < 12; x++) p.set(x, y, (x % 2) ? [20, 20, 22] : [55, 55, 60]); },
    blast_furnace_front_on: p => { tiles.blast_furnace_front(p); for (let y = 9; y < 13; y++) for (let x = 4; x < 12; x += 2) p.set(x, y, vary([255, 150, 40], p.r, 0.1)); },
    loom_side: p => { planks(OAK)(p); for (let y = 0; y < 16; y++) p.set(7, y, [110, 85, 50]); },
    loom_top: p => { planks(OAK)(p); for (let y = 3; y < 13; y++) for (let x = 2; x < 14; x++) if (x % 2 === 0) p.set(x, y, vary([235, 235, 235], p.r, 0.03)); },
    loom_bottom: p => planks(OAK)(p),
    loom_front: p => { planks(OAK)(p); for (let y = 2; y < 9; y++) for (let x = 3; x < 13; x++) p.set(x, y, vary((x + y) % 2 ? [235, 235, 235] : [200, 60, 50], p.r, 0.04)); },
    stonecutter_side: p => { noisy(STONE, 0.05, 0.1)(p); for (let x = 0; x < 16; x++) p.set(x, 0, [90, 90, 90]); },
    stonecutter_top: p => { noisy([140, 140, 140], 0.05, 0.1)(p); frame(p, [95, 95, 95]); },
    stonecutter_bottom: p => noisy([110, 110, 110], 0.05, 0.1)(p),
    stonecutter_saw: p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const r = Math.hypot(x - 7.5, y - 7.5); if (r < 7.5) p.set(x, y, r > 6.5 && (x + y) % 2 ? [220, 220, 225] : [150, 150, 158]); } },
    cauldron_side: p => { noisy([62, 62, 68], 0.06, 0.1)(p); for (let x = 0; x < 16; x++) { p.set(x, 0, [40, 40, 44]); p.set(x, 15, [40, 40, 44]); } for (let y = 12; y < 16; y++) for (let x = 5; x < 11; x++) p.set(x, y, [0, 0, 0], 0); },
    cauldron_top: p => { p.clear(); for (let i = 0; i < 16; i++) for (const j of [0, 1, 14, 15]) { p.set(i, j, vary([70, 70, 76], p.r, 0.05)); p.set(j, i, vary([70, 70, 76], p.r, 0.05)); } },
    cauldron_bottom: p => noisy([50, 50, 55], 0.06, 0.1)(p),
    cauldron_inner: p => noisy([40, 40, 44], 0.06, 0.1)(p),
    brewing_stand_base: p => noisy([110, 110, 110], 0.06, 0.1)(p),
    brewing_stand_rod: p => noisy([210, 160, 60], 0.06, 0.1)(p),
    cartography_table_top: p => { planks(DARK)(p); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) p.set(x, y, vary(mix([225, 210, 170], [170, 150, 110], ((x * 7 + y * 3) % 5) / 5), p.r, 0.03)); for (let x = 4; x < 12; x++) p.set(x, 8, [120, 90, 60]); },
    cartography_table_side: p => { planks(DARK)(p); for (let x = 0; x < 16; x++) for (let y = 0; y < 3; y++) p.set(x, y, vary([205, 190, 150], p.r, 0.04)); },
    fletching_table_top: p => { planks(BIRCH)(p); for (let k = 3; k < 13; k++) p.set(k, k, [110, 80, 50]); for (const [x, y] of [[11, 3], [12, 4], [12, 3]]) p.set(x, y, [235, 235, 235]); },
    fletching_table_side: p => { planks(BIRCH)(p); for (let x = 0; x < 16; x++) for (let y = 0; y < 3; y++) p.set(x, y, vary([150, 120, 80], p.r, 0.05)); },
    fletching_table_front: p => { tiles.fletching_table_side(p); for (let y = 5; y < 13; y++) p.set(8, y, [110, 80, 50]); for (const [x, y] of [[7, 5], [9, 5], [8, 4]]) p.set(x, y, [235, 235, 235]); },
    golden_carrot: p => { p.clear(); for (let y = 3; y < 15; y++) { const w = Math.max(0.6, (15 - y) * 0.35); for (let x = 0; x < 16; x++) if (Math.abs(x - (12 - y * 0.6)) < w) p.set(x, y, vary(y % 3 ? [250, 210, 50] : [210, 160, 20], p.r, 0.05)); } for (const [x, y] of [[11, 1], [12, 2], [10, 2], [12, 0]]) p.set(x, y, [240, 230, 120]); p.outline(OUT); },
  };
  for (const [n, f] of Object.entries(tiles)) add(n, f);
})();
})(globalThis.VF = globalThis.VF || {});
