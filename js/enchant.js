// Voxel Frontier - enchantments (classic data and algorithms) and experience.
// A stack carries its enchantments in stack.ench = { name: level } (an enchanted book stores them the same way),
// its anvil prior-work penalty in stack.repairCost and an optional custom name in stack.name.
// VF.Ench: registry, applicability, compatibility, enchanting-table options, anvil and grindstone results,
// random loot enchanting, protection factor (EPF) and the XP level curve.
(function (VF) {
'use strict';

// [weight, maxLevel, minCost [base, perLevel], maxCost [base, perLevel], anvilCost, supported, primary (table), flags]
// Costs: cost(level) = base + perLevel * (level - 1). Supported = anvil / commands; primary = enchanting table (default: supported).
// Item categories: armor helmet chestplate leggings boots pumpkin sword axe mining shears bow crossbow trident fishing_rod mace spear durable
const RAW = {
  protection:            [10, 4, [1, 11], [12, 11], 1, ['armor']],
  fire_protection:       [5, 4, [10, 8], [18, 8], 2, ['armor']],
  soft_landing:       [5, 4, [5, 6], [11, 6], 2, ['boots']],
  blast_protection:      [2, 4, [5, 8], [13, 8], 4, ['armor']],
  projectile_protection: [5, 4, [3, 6], [9, 6], 2, ['armor']],
  deep_breath:           [2, 3, [10, 10], [40, 10], 4, ['helmet']],
  deep_digger:         [2, 1, [1, 0], [41, 0], 4, ['helmet']],
  thorns:                [1, 3, [10, 20], [60, 20], 8, ['armor'], ['chestplate']],
  tidewalker:         [2, 3, [10, 10], [25, 10], 4, ['boots']],
  icestep:          [2, 2, [10, 10], [25, 10], 4, ['boots'], null, 'treasure'],
  clinging_curse:         [1, 1, [25, 0], [50, 0], 8, ['armor', 'pumpkin', 'glider'], null, 'treasure curse'],
  wraith_stride:            [1, 3, [10, 10], [25, 10], 8, ['boots'], null, 'treasure noloot'],
  prowl:           [1, 3, [25, 25], [75, 25], 8, ['leggings'], null, 'treasure noloot'],
  sharpness:             [10, 5, [1, 11], [21, 11], 1, ['sword', 'axe', 'spear'], ['sword', 'spear']],
  smite:                 [5, 5, [5, 8], [25, 8], 2, ['sword', 'axe', 'mace', 'spear'], ['sword', 'mace', 'spear']],
  bane_of_crawlers:    [5, 5, [5, 8], [25, 8], 2, ['sword', 'axe', 'mace', 'spear'], ['sword', 'mace', 'spear']],
  knockback:             [5, 2, [5, 20], [55, 20], 2, ['sword', 'spear']],
  searing:           [2, 2, [10, 20], [60, 20], 4, ['sword', 'mace', 'spear']],
  plunder:               [2, 3, [15, 9], [65, 9], 4, ['sword', 'spear']],
  wide_arc:         [2, 3, [5, 9], [20, 9], 4, ['sword']],
  efficiency:            [10, 5, [1, 10], [51, 10], 1, ['mining', 'shears'], ['mining']],
  gentle_hand:            [1, 1, [15, 0], [65, 0], 8, ['mining']],
  steadfast:            [5, 3, [5, 8], [55, 8], 2, ['durable']],
  bounty:               [2, 3, [15, 9], [65, 9], 4, ['mining']],
  power:                 [10, 5, [1, 10], [16, 10], 1, ['bow']],
  punch:                 [2, 2, [12, 20], [37, 20], 4, ['bow']],
  flame:                 [2, 1, [20, 0], [50, 0], 4, ['bow']],
  infinity:              [1, 1, [20, 0], [50, 0], 8, ['bow']],
  anglers_luck:       [2, 3, [15, 9], [65, 9], 4, ['fishing_rod']],
  lure:                  [2, 3, [15, 9], [65, 9], 4, ['fishing_rod']],
  loyalty:               [5, 3, [12, 7], [50, 0], 1, ['trident']],
  harpooning:              [2, 5, [1, 8], [21, 8], 4, ['trident']],
  surge:               [2, 3, [17, 7], [50, 0], 4, ['trident']],
  stormcall:            [1, 1, [25, 0], [50, 0], 8, ['trident']],
  multishot:             [2, 1, [20, 0], [50, 0], 4, ['crossbow']],
  quick_charge:          [5, 3, [12, 20], [50, 0], 2, ['crossbow']],
  piercing:              [10, 4, [1, 10], [50, 0], 1, ['crossbow']],
  density:               [5, 5, [5, 8], [25, 8], 2, ['mace']],
  breach:                [2, 4, [15, 9], [65, 9], 4, ['mace']],
  wind_burst:            [2, 3, [15, 9], [65, 9], 4, ['mace'], null, 'treasure noloot'],
  renewal:               [2, 1, [0, 25], [50, 25], 4, ['durable'], null, 'treasure'],
  fading_curse:       [1, 1, [25, 0], [50, 0], 8, ['durable', 'pumpkin'], null, 'treasure curse'],
  lunge:                 [5, 3, [5, 8], [25, 8], 2, ['spear']],
  // the Kunai add-on (addon_kunai.js); only offered while the add-on is on
  grapple:               [2, 3, [15, 9], [65, 9], 4, ['kunai'], null, 'addon:kunai'],
  snatch:                [2, 2, [15, 9], [65, 9], 4, ['kunai'], null, 'addon:kunai'],
  momentum:              [5, 3, [5, 8], [25, 8], 2, ['kunai'], null, 'addon:kunai'],
  ricochet:              [2, 2, [12, 20], [50, 0], 4, ['kunai'], null, 'addon:kunai'],
  whirlwind:             [2, 3, [10, 10], [40, 10], 4, ['kunai'], null, 'addon:kunai'],
};
// kunai also take the sword's damage enchantments (sharpness, smite, bane, knockback, searing, plunder)
for (const n of ['sharpness', 'smite', 'bane_of_crawlers', 'knockback', 'searing', 'plunder']) { RAW[n][5].push('kunai'); if (RAW[n][6]) RAW[n][6].push('kunai'); }
// dragon wings (Dragon Wings add-on) take the four Protections (anvil and books: like a glider they have no table enchantability)
for (const n of ['protection', 'fire_protection', 'blast_protection', 'projectile_protection']) RAW[n][5].push('wings');
// mutually exclusive sets (classic exclusive_set tags)
const EXCLUSIVE = [
  ['protection', 'fire_protection', 'blast_protection', 'projectile_protection'],
  ['sharpness', 'smite', 'bane_of_crawlers', 'harpooning', 'density', 'breach'],
  ['tidewalker', 'icestep'],
  ['gentle_hand', 'bounty'],
  ['infinity', 'renewal'],
  ['surge', 'loyalty'], ['surge', 'stormcall'],
  ['multishot', 'piercing'],
  ['grapple', 'snatch'],
];

const DEFS = {}, NAMES = [];
for (const [name, r] of Object.entries(RAW)) {
  const flags = r[7] || '';
  DEFS[name] = {
    name, weight: r[0], max: r[1], minC: r[2], maxC: r[3], anvil: r[4], sup: new Set(r[5]), pri: new Set(r[6] || r[5]),
    treasure: flags.includes('treasure'), curse: flags.includes('curse'), noLoot: flags.includes('noloot'), addon: (/addon:(\w+)/.exec(flags) || [])[1],
    display: name === 'clinging_curse' ? 'Curse of Clinging' : name === 'fading_curse' ? 'Curse of Fading'
      : name.split('_').map(s => s === 'of' || s === 'the' ? s : s[0].toUpperCase() + s.slice(1)).join(' '),
  };
  NAMES.push(name);
}
const minCost = (d, l) => d.minC[0] + d.minC[1] * (l - 1);
const maxCost = (d, l) => d.maxC[0] + d.maxC[1] * (l - 1);
function compatible(a, b) {
  if (a === b) return false;
  for (const s of EXCLUSIVE) if (s.includes(a) && s.includes(b)) return false;
  return true;
}

// ------------------------------------------------------------------ item categories
const TOOL_ENCH = { wooden: 15, stone: 5, iron: 14, golden: 22, diamond: 10, blackforge: 15, dragon: 18, starsteel: 15 };
const ARMOR_ENCH = { golden: 25, chainmail: 12, iron: 9, diamond: 10, blackforge: 15, turtle: 9, leather: 15, dragon_scale: 18, starsteel: 15 };
function cats(def) {
  const c = new Set();
  if (!def) return c;
  if (def.durability) c.add('durable');
  if (def.glider) { c.add('glider'); if (def.dragonWings) c.add('wings'); return c; } // Steadfast, Renewal and the curses only (the classic rules); dragon wings also the Protections
  if (def.armor) {
    if (def.name === 'carved_pumpkin') { c.add('pumpkin'); return c; }
    c.add('armor'); c.add(VF.ARMOR_SLOTS[def.armor.slot]);
  }
  const t = def.tool && def.tool.type;
  if (t === 'sword') c.add('sword');
  if (t === 'axe') { c.add('axe'); c.add('mining'); }
  if (t === 'pickaxe' || t === 'shovel' || t === 'hoe') c.add('mining');
  if (t === 'shears') c.add('shears');
  if (def.bow) c.add('bow');
  if (def.crossbow) c.add('crossbow');
  if (def.trident) c.add('trident');
  if (def.fishingRod) c.add('fishing_rod');
  if (def.mace) c.add('mace');
  if (def.spear) c.add('spear');
  if (def.kunai) c.add('kunai');
  return c;
}
function enchantability(def) {
  if (!def) return 0;
  if (def.enchantability !== undefined) return def.enchantability;
  if (def.tool && def.tool.type !== 'shears') return TOOL_ENCH[def.tool.material] || 0;
  if (def.spear) return TOOL_ENCH[def.spear.material] || 0; // spears use their material's tool enchantability
  if (def.armor && def.name !== 'carved_pumpkin') return ARMOR_ENCH[def.name.slice(0, def.name.lastIndexOf('_'))] || 0;
  return 0;
}
const isBook = def => def && (def.name === 'book' || def.name === 'enchanted_book');
// can this enchantment go on this item? table = enchanting table rules (primary items, no treasure)
function canApply(name, def, table) {
  const d = DEFS[name];
  if (!d || !def || d.off) return false;
  if (isBook(def)) return !table || !d.treasure;
  if (table && d.treasure) return false;
  const c = cats(def), set = table ? d.pri : d.sup;
  for (const k of set) if (c.has(k)) return true;
  return false;
}
// the repair material of an item (anvil), as an item id test
function repairMaterial(def) {
  if (!def || !def.durability) return null;
  const I = VF.I, tag = n => (VF.Recipes && VF.Recipes.TAG_IDS && VF.Recipes.TAG_IDS[n]) || null;
  let m = null;
  const mat = def.tool ? def.tool.material : def.spear ? def.spear.material : def.kunai ? def.kunai.material : def.armor ? def.name.slice(0, def.name.lastIndexOf('_')) : null;
  if (def.mace) return id => id === I.gust_rod;
  if (def.dragonWings) return id => id === I.dragon_wing_membrane;
  if (def.glider) return id => id === I.phantom_membrane;
  if (def.shield) { const t = tag('#planks'); return id => t ? t.has(id) : VF.ITEMS[id] && VF.ITEMS[id].name.endsWith('_planks'); }
  if (def.name === 'turtle_helmet') return id => id === I.turtle_scute;
  if (mat === 'wooden') { const t = tag('#planks'); return id => t ? t.has(id) : VF.ITEMS[id] && VF.ITEMS[id].name.endsWith('_planks'); }
  if (mat === 'stone') { const t = tag('#stone_craft'); return id => t ? t.has(id) : id === I.cobblestone; }
  m = { iron: 'iron_ingot', chainmail: 'iron_ingot', golden: 'gold_ingot', diamond: 'diamond', blackforge: 'blackforge_ingot', copper: 'copper_ingot', dragon: 'dragon_scale', dragon_scale: 'dragon_scale', starsteel: 'starsteel_ingot' }[mat];
  return m ? id => id === I[m] : null;
}

// ------------------------------------------------------------------ stack helpers
const level = (stack, name) => (stack && stack.ench && stack.ench[name]) || 0;
const has = stack => !!(stack && stack.ench && Object.keys(stack.ench).length);
function roman(n) {
  const R = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return n <= 10 ? R[n] : String(n);
}
function label(name, lvl) {
  const d = DEFS[name]; if (!d) return name;
  return d.display + (d.max === 1 && lvl === 1 ? '' : ' ' + roman(lvl));
}
// tooltip lines [{text, curse}]
function lines(stack) {
  if (!stack || !stack.ench) return [];
  return Object.entries(stack.ench).map(([n, l]) => ({ text: label(n, l), curse: DEFS[n] && DEFS[n].curse }));
}
function setEnch(stack, name, lvl) {
  stack.ench = Object.assign({}, stack.ench);
  if (lvl > 0) stack.ench[name] = lvl; else delete stack.ench[name];
  if (!Object.keys(stack.ench).length) delete stack.ench;
}
// glint: enchanted items and every enchanted book
const glint = stack => has(stack) || !!(stack && VF.ITEMS[stack.id] && VF.ITEMS[stack.id].name === 'enchanted_book');
const display = stack => (stack && stack.name) || (stack && VF.ITEMS[stack.id] ? VF.ITEMS[stack.id].display : '');

// ------------------------------------------------------------------ enchanting (the classic rules)
// enchantments available at modified level L, each at its highest fitting level
function available(L, def, treasure, table) {
  const out = [];
  for (const n of NAMES) {
    const d = DEFS[n];
    if (d.treasure && !treasure) continue;
    if (!canApply(n, def, table && !treasure)) continue;
    for (let l = d.max; l >= 1; l--) if (L >= minCost(d, l) && L <= maxCost(d, l)) { out.push([n, l, d.weight]); break; }
  }
  return out;
}
function pickWeighted(rng, list) {
  let total = 0; for (const e of list) total += e[2];
  let r = rng.nextInt(total);
  for (const e of list) { r -= e[2]; if (r < 0) return e; }
  return list[list.length - 1];
}
// select enchantments for an item at a level (table cost, or loot "enchant_with_levels"); returns [[name, level], ...]
function select(rng, def, lvl, treasure, table = true) {
  const ench = enchantability(def) || (isBook(def) ? 1 : 0);
  if (ench <= 0) return [];
  let L = lvl + 1 + rng.nextInt((ench >> 2) + 1) + rng.nextInt((ench >> 2) + 1);
  const f = (rng.next() + rng.next() - 1) * 0.15;
  L = Math.max(1, Math.round(L + L * f));
  let list = available(L, def, treasure, table);
  const out = [];
  if (!list.length) return out;
  let e = pickWeighted(rng, list); out.push([e[0], e[1]]);
  while (rng.nextInt(50) <= L) {
    list = list.filter(x => out.every(o => compatible(o[0], x[0])));
    if (!list.length) break;
    e = pickWeighted(rng, list); out.push([e[0], e[1]]);
    L >>= 1;
  }
  return out;
}
// three table offers: [{cost, ench: [[n,l]...], clue: [n,l]} | null]; seed = the player's enchantment seed
function tableOptions(stack, shelves, seed) {
  const def = stack && VF.ITEMS[stack.id];
  if (!def || has(stack) || def.name === 'enchanted_book') return [null, null, null];
  if (!isBook(def) && !enchantability(def)) return [null, null, null];
  const b = Math.min(15, shelves), rng = new VF.Random(seed >>> 0);
  const costs = [0, 1, 2].map(slot => {
    const i = rng.nextInt(8) + 1 + (b >> 1) + rng.nextInt(b + 1);
    const c = slot === 0 ? Math.max((i / 3) | 0, 1) : slot === 1 ? ((i * 2 / 3) | 0) + 1 : Math.max(i, b * 2);
    return c < slot + 1 ? 0 : c;
  });
  return costs.map((cost, slot) => {
    if (!cost) return null;
    const r = new VF.Random((seed + slot * 0x9e3779b1) >>> 0);
    const list = select(r, def, cost, false);
    if (def.name === 'book' && list.length > 1) list.splice(r.nextInt(list.length), 1);
    if (!list.length) return null;
    return { cost, ench: list, clue: list[r.nextInt(list.length)] };
  });
}
// enchant a stack in place with a level (loot tables "enchant_with_levels"); a book becomes an enchanted book
function enchantWithLevels(stack, lvl, treasure, rng) {
  let def = VF.ITEMS[stack.id];
  const list = select(rng, def, lvl, treasure, false);
  if (def.name === 'book') { if (!list.length) return stack; stack.id = VF.I.enchanted_book; }
  for (const [n, l] of list) setEnch(stack, n, l);
  return stack;
}
// loot "enchant_randomly": one random applicable enchantment at a random level (books: any; noLoot ones excluded)
function enchantRandomly(stack, rng, only) {
  const def = VF.ITEMS[stack.id];
  const pool = (only || NAMES).filter(n => (only || !DEFS[n].noLoot) && canApply(n, def, false));
  if (!pool.length) return stack;
  const n = pool[rng.nextInt(pool.length)], l = 1 + rng.nextInt(DEFS[n].max);
  if (def.name === 'book') stack.id = VF.I.enchanted_book;
  setEnch(stack, n, l);
  return stack;
}

// ------------------------------------------------------------------ anvil (the classic rules)
// returns {out, cost, use (how many of the right stack are used, 0 = all)} or null. name: new custom name ('' clears), undefined = keep
function anvil(left, right, name, creative) {
  if (!left) return null;
  const ld = VF.ITEMS[left.id];
  const out = VF.copyStack(left, left.count);
  let cost = 0, renameCost = 0, use = 0;
  const base = (left.repairCost || 0) + (right ? right.repairCost || 0 : 0);
  if (right) {
    const rd = VF.ITEMS[right.id], rBook = rd.name === 'enchanted_book' && has(right);
    const mat = repairMaterial(ld);
    if (ld.durability && mat && mat(right.id)) {
      let d = Math.min(out.damage || 0, Math.floor(ld.durability / 4));
      if (d <= 0) return null;
      let n = 0;
      for (; d > 0 && n < right.count; n++) { out.damage -= d; cost++; d = Math.min(out.damage, Math.floor(ld.durability / 4)); }
      use = n;
    } else {
      if (!rBook && (right.id !== left.id || !ld.durability)) return null;
      if (ld.durability && !rBook) {
        const a = ld.durability - (left.damage || 0), b = ld.durability - (right.damage || 0);
        const nd = Math.max(0, ld.durability - (a + b + Math.floor(ld.durability * 12 / 100)));
        if (nd < (out.damage || 0)) { out.damage = nd; cost += 2; }
      }
      let anyOk = false, anyBad = false;
      for (const [n, lv] of Object.entries(right.ench || {})) {
        const d = DEFS[n]; if (!d) continue;
        const cur = level(out, n);
        let nl = cur === lv ? lv + 1 : Math.max(lv, cur);
        let ok = canApply(n, ld, false) || creative || ld.name === 'enchanted_book';
        for (const o of Object.keys(out.ench || {})) if (o !== n && !compatible(n, o)) { ok = false; cost++; }
        if (!ok) { anyBad = true; continue; }
        anyOk = true;
        nl = Math.min(nl, d.max);
        setEnch(out, n, nl);
        let mult = d.anvil; if (rBook) mult = Math.max(1, mult >> 1);
        cost += mult * nl;
        if (left.count > 1) cost = 40;
      }
      if (anyBad && !anyOk) return null;
    }
  }
  if (name !== undefined && name !== null) {
    const cur = left.name || '';
    if (name.trim() !== cur && !(name.trim() === ld.display && !cur)) {
      renameCost = 1; cost += 1;
      if (name.trim() && name.trim() !== ld.display) out.name = name.trim().slice(0, 50); else delete out.name;
    }
  }
  if (cost <= 0) return null;
  let total = base + cost;
  if (renameCost === cost && renameCost > 0 && total >= 40) total = 39;
  if (total >= 40 && !creative) return { out: null, cost: total, tooExpensive: true };
  let rc = Math.max(left.repairCost || 0, right ? right.repairCost || 0 : 0);
  if (renameCost !== cost || renameCost === 0) rc = rc * 2 + 1;
  out.repairCost = rc;
  return { out, cost: total, use };
}

// ------------------------------------------------------------------ grindstone (the classic rules)
// returns {out, xp} or null; xp is rolled when the output is taken (pass rng)
function grind(a, b, rng) {
  if (!a && !b) return null;
  let out;
  if (a && b) {
    const da = VF.ITEMS[a.id];
    if (a.id !== b.id || !da.durability || a.count > 1 || b.count > 1) return null;
    out = VF.copyStack(a, 1);
    const x = da.durability - (a.damage || 0), y = da.durability - (b.damage || 0);
    out.damage = Math.max(0, da.durability - (x + y + Math.floor(da.durability * 5 / 100)));
    for (const [n, l] of Object.entries(b.ench || {})) if (DEFS[n] && DEFS[n].curse) setEnch(out, n, Math.max(l, level(out, n)));
  } else {
    const s = a || b;
    if (!has(s)) return null;
    out = VF.copyStack(s, s.count);
  }
  for (const n of Object.keys(out.ench || {})) if (!DEFS[n] || !DEFS[n].curse) setEnch(out, n, 0);
  if (VF.ITEMS[out.id].name === 'enchanted_book' && !has(out)) out.id = VF.I.book;
  delete out.repairCost;
  if (has(out)) out.repairCost = 0;
  // experience: half to all of the summed minimum costs of the removed enchantments
  let sum = 0;
  for (const s of [a, b]) if (s) for (const [n, l] of Object.entries(s.ench || {})) if (DEFS[n] && !DEFS[n].curse) sum += minCost(DEFS[n], l);
  const half = Math.ceil(sum / 2);
  const xp = sum > 0 ? half + (rng ? rng.nextInt(half) : Math.floor(Math.random() * half)) : 0;
  return { out, xp };
}

// ------------------------------------------------------------------ protection factor (applied after armor, classic EPF)
// src: player damage source name. Returns the reduced damage.
function protect(armor, amount, src) {
  if (src === 'void' || src === 'kill' || src === 'starve') return amount;
  let epf = 0;
  for (const a of armor) {
    if (!a || !a.ench) continue;
    epf += level(a, 'protection');
    if (src === 'fire' || src === 'fire_block' || src === 'lava') epf += 2 * level(a, 'fire_protection');
    if (src === 'explosion') epf += 2 * level(a, 'blast_protection');
    if (src === 'arrow' || src === 'projectile') epf += 2 * level(a, 'projectile_protection');
    if (src === 'fall') epf += 3 * level(a, 'soft_landing');
  }
  epf = Math.min(20, epf);
  return amount * (1 - epf / 25);
}
const armorMax = (armor, name) => armor.reduce((m, a) => Math.max(m, level(a, name)), 0);

// ------------------------------------------------------------------ experience (classic Player)
const xpToNext = L => L >= 30 ? 112 + (L - 30) * 9 : L >= 15 ? 37 + (L - 15) * 5 : 7 + L * 2;
function xpForLevel(L) { let t = 0; for (let i = 0; i < L; i++) t += xpToNext(i); return t; }
// orb sizes used when a value is split into several orbs
const ORB_SIZES = [2477, 1237, 617, 307, 149, 73, 37, 17, 7, 3, 1];
function splitXp(v) {
  const out = [];
  while (v > 0) { const s = ORB_SIZES.find(k => k <= v) || 1; out.push(s); v -= s; }
  return out;
}
// smelting experience per result (classic recipe values)
const SMELT_XP = {
  iron_ingot: 0.7, gold_ingot: 1, copper_ingot: 0.7, diamond: 1, emerald: 1, lapis_lazuli: 0.2, spark: 0.3, coal: 0.1,
  blackforge_scrap: 2, charcoal: 0.15, glass: 0.1, stone: 0.1, smooth_stone: 0.1, terracotta: 0.35, brick: 0.3, sponge: 0.15,
  cooked_porkchop: 0.35, cooked_beef: 0.35, cooked_mutton: 0.35, cooked_chicken: 0.35, cooked_rabbit: 0.35, cooked_cod: 0.35,
  cooked_salmon: 0.35, baked_potato: 0.35, dried_kelp: 0.1, green_dye: 1, cracked_stone_bricks: 0.1, cracked_darkslate_bricks: 0.1,
};
const smeltXp = itemId => { const d = VF.ITEMS[itemId]; return d ? (SMELT_XP[d.name] !== undefined ? SMELT_XP[d.name] : 0.1) : 0; };
// experience from mining a block without gentle hand: [min, max]
const BLOCK_XP = {
  coal_ore: [0, 2], darkslate_coal_ore: [0, 2], diamond_ore: [3, 7], darkslate_diamond_ore: [3, 7], emerald_ore: [3, 7],
  darkslate_emerald_ore: [3, 7], lapis_ore: [2, 5], darkslate_lapis_ore: [2, 5], spark_ore: [1, 5], darkslate_spark_ore: [1, 5],
  cinder_quartz_ore: [2, 5], cinder_gold_ore: [0, 1], starsteel_ore: [3, 7], spawner: [15, 43], hush: [1, 1], hush_sensor: [5, 5], hush_shrieker: [5, 5],
};
function blockXp(blockId, m = 0) {
  const d = VF.BLOCKS[blockId] && (VF.blockDef ? VF.blockDef(blockId | (m << 10)) : VF.BLOCKS[blockId]), r = BLOCK_XP[d && d.name];
  return r ? r[0] + Math.floor(Math.random() * (r[1] - r[0] + 1)) : 0;
}

// a fractional amount of stored experience: the whole part plus a chance for one more point
const rollXp = v => Math.floor(v) + (Math.random() < v - Math.floor(v) ? 1 : 0);

VF.Ench = {
  DEFS, NAMES, EXCLUSIVE, compatible, cats, enchantability, canApply, repairMaterial, isBook,
  level, has, roman, label, lines, setEnch, glint, display, minCost, maxCost,
  select, tableOptions, enchantWithLevels, enchantRandomly, anvil, grind, protect, armorMax,
  xpToNext, xpForLevel, splitXp, smeltXp, blockXp, rollXp,
};
})(globalThis.VF = globalThis.VF || {});
