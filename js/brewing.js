// Voxel Frontier - brewing and potions (classic rules): the potion table, brewing stand mixes, the brewing stand
// block entity (flamewisp powder fuel, 400-tick brews), drinking, splash and lingering potions (area clouds), tipped
// arrows, glass bottles filled from water or dragon's breath, potion names/tooltips and tinted icons.
// A potion stack is { id: potion | splash_potion | lingering_potion | tipped_arrow, potion: '<key>' }.
// Loaded after mobs/mobtypes (uses VF.THROWN, VF.Mob) and before player.js.
(function (VF) {
'use strict';
const B = VF.B, BL = VF.BLOCKS, W = VF.World;
const id = s => s & 1023;
const I = () => VF.I;

// ------------------------------------------------------------------ potion types: key -> effects [[effect, ticks, amp]]
const POTIONS = {
  water: [], mundane: [], thick: [], awkward: [],
};
const NAMES = { water: 'Water', mundane: 'Mundane', thick: 'Thick', awkward: 'Awkward' };
// base, effects, long effects, strong effects, display ("Potion of ...")
const EFFECT_POTIONS = [
  ['night_vision', [['night_vision', 3600, 0]], [['night_vision', 9600, 0]], null, 'Night Vision'],
  ['invisibility', [['invisibility', 3600, 0]], [['invisibility', 9600, 0]], null, 'Invisibility'],
  ['leaping', [['jump_boost', 3600, 0]], [['jump_boost', 9600, 0]], [['jump_boost', 1800, 1]], 'Leaping'],
  ['fire_resistance', [['fire_resistance', 3600, 0]], [['fire_resistance', 9600, 0]], null, 'Fire Resistance'],
  ['swiftness', [['speed', 3600, 0]], [['speed', 9600, 0]], [['speed', 1800, 1]], 'Swiftness'],
  ['slowness', [['slowness', 1800, 0]], [['slowness', 4800, 0]], [['slowness', 400, 3]], 'Slowness'],
  ['turtle_master', [['slowness', 400, 3], ['resistance', 400, 2]], [['slowness', 800, 3], ['resistance', 800, 2]], [['slowness', 400, 5], ['resistance', 400, 3]], 'the Turtle Master'],
  ['water_breathing', [['water_breathing', 3600, 0]], [['water_breathing', 9600, 0]], null, 'Water Breathing'],
  ['healing', [['instant_health', 1, 0]], null, [['instant_health', 1, 1]], 'Healing'],
  ['harming', [['instant_damage', 1, 0]], null, [['instant_damage', 1, 1]], 'Harming'],
  ['poison', [['poison', 900, 0]], [['poison', 1800, 0]], [['poison', 432, 1]], 'Poison'],
  ['regeneration', [['regeneration', 900, 0]], [['regeneration', 1800, 0]], [['regeneration', 450, 1]], 'Regeneration'],
  ['strength', [['strength', 3600, 0]], [['strength', 9600, 0]], [['strength', 1800, 1]], 'Strength'],
  ['weakness', [['weakness', 1800, 0]], [['weakness', 4800, 0]], null, 'Weakness'],
  ['luck', [['luck', 6000, 0]], null, null, 'Luck'],
  ['slow_falling', [['slow_falling', 1800, 0]], [['slow_falling', 4800, 0]], null, 'Slow Falling'],
  ['wind_charged', [['wind_charged', 3600, 0]], null, null, 'Wind Charging'],
  ['weaving', [['weaving', 3600, 0]], null, null, 'Weaving'],
  ['oozing', [['oozing', 3600, 0]], null, null, 'Oozing'],
  ['infested', [['infested', 3600, 0]], null, null, 'Infestation'],
];
const BASE = {}; // key -> base key (for colours/icons and names)
for (const k of ['water', 'mundane', 'thick', 'awkward']) BASE[k] = k;
for (const [k, n, l, s, disp] of EFFECT_POTIONS) {
  POTIONS[k] = n; NAMES[k] = disp; BASE[k] = k;
  if (l) { POTIONS['long_' + k] = l; NAMES['long_' + k] = disp; BASE['long_' + k] = k; }
  if (s) { POTIONS['strong_' + k] = s; NAMES['strong_' + k] = disp; BASE['strong_' + k] = k; }
}
const KEYS = Object.keys(POTIONS);

// ------------------------------------------------------------------ brewing mixes (the classic rules)
const MIX = {}; // potion key -> { ingredient item name -> result key }
const mix = (from, ing, to) => { if (!POTIONS[from] || !POTIONS[to]) return; (MIX[from] = MIX[from] || {})[ing] = to; };
for (const ing of ['gilded_melon_slice', 'wailer_tear', 'rabbit_foot', 'flamewisp_powder', 'spider_eye', 'sugar', 'magma_cream', 'spark']) mix('water', ing, 'mundane');
mix('water', 'lightstone_dust', 'thick');
mix('water', 'cinder_wart', 'awkward');
mix('water', 'fermented_spider_eye', 'weakness');
// awkward + ingredient -> base; then spark (long), lightstone (strong), fermented spider eye (corrupted)
const FROM_AWKWARD = { golden_carrot: 'night_vision', magma_cream: 'fire_resistance', rabbit_foot: 'leaping', turtle_helmet: 'turtle_master', sugar: 'swiftness',
  pufferfish: 'water_breathing', gilded_melon_slice: 'healing', spider_eye: 'poison', wailer_tear: 'regeneration', flamewisp_powder: 'strength',
  phantom_membrane: 'slow_falling', gust_rod: 'wind_charged', cobweb: 'weaving', slime_block: 'oozing', stone: 'infested' };
for (const [ing, k] of Object.entries(FROM_AWKWARD)) mix('awkward', ing, k);
for (const [k] of EFFECT_POTIONS) { mix(k, 'spark', 'long_' + k); mix(k, 'lightstone_dust', 'strong_' + k); }
const CORRUPT = [['night_vision', 'invisibility'], ['long_night_vision', 'long_invisibility'], ['swiftness', 'slowness'], ['long_swiftness', 'long_slowness'],
  ['leaping', 'slowness'], ['long_leaping', 'long_slowness'], ['healing', 'harming'], ['strong_healing', 'strong_harming'],
  ['poison', 'harming'], ['long_poison', 'harming'], ['strong_poison', 'strong_harming']];
for (const [a, b] of CORRUPT) mix(a, 'fermented_spider_eye', b);
const INGREDIENTS = new Set(['gunpowder', 'dragon_breath']);
for (const k in MIX) for (const ing in MIX[k]) INGREDIENTS.add(ing);

const CONTAINER = { potion: 'drink', splash_potion: 'splash', lingering_potion: 'lingering' };
const isBottle = st => !!st && (VF.ITEMS[st.id].potionItem !== undefined || st.id === I().glass_bottle);
const isIngredient = st => !!st && INGREDIENTS.has(VF.ITEMS[st.id].name) && !VF.ITEMS[st.id].hidden;
// one bottle + ingredient -> the new bottle (or null)
function brewOne(st, ingName) {
  if (!st) return null;
  const d = VF.ITEMS[st.id], kind = d.potionItem, key = st.potion || 'water';
  if (!kind) return null;
  if (ingName === 'gunpowder') return kind === 'drink' ? make('splash_potion', key) : null;
  if (ingName === 'dragon_breath') return kind === 'splash' ? make('lingering_potion', key) : null;
  const to = MIX[key] && MIX[key][ingName];
  return to ? make(d.name, to) : null;
}
function make(item, key, count = 1) { const s = VF.makeStack(item, count); if (s) s.potion = key; return s; }

// ------------------------------------------------------------------ colours (the classic rules: effect colours averaged, weighted by level)
const WATER_COL = [0.22, 0.36, 0.78];
function colorOf(key) {
  const eff = POTIONS[key] || [];
  if (!eff.length) return WATER_COL.slice();
  let r = 0, g = 0, b = 0, n = 0;
  for (const [name, , amp] of eff) { const c = VF.EFFECTS[name] ? VF.EFFECTS[name].color : [1, 1, 1], w = amp + 1; r += c[0] * w; g += c[1] * w; b += c[2] * w; n += w; }
  return [r / n, g / n, b / n];
}

// ------------------------------------------------------------------ names and tooltips
const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI'];
const SCALE = { drink: 1, splash: 1, lingering: 0.25, arrow: 0.125 };
function kindOf(st) { const d = VF.ITEMS[st.id]; return d.tipped ? 'arrow' : d.potionItem; }
function nameOf(st) {
  const d = VF.ITEMS[st.id], kind = kindOf(st);
  if (!kind) return d.display;
  const key = st.potion || 'water', base = NAMES[key] || 'Uncraftable';
  if (key === 'water') return { drink: 'Water Bottle', splash: 'Splash Water Bottle', lingering: 'Lingering Water Bottle', arrow: 'Arrow of Splashing' }[kind];
  if (key === 'mundane' || key === 'thick' || key === 'awkward') return kind === 'arrow' ? 'Tipped Arrow' : base + ' ' + { drink: 'Potion', splash: 'Splash Potion', lingering: 'Lingering Potion' }[kind];
  return { drink: 'Potion of ', splash: 'Splash Potion of ', lingering: 'Lingering Potion of ', arrow: 'Arrow of ' }[kind] + base;
}
function loreOf(st) {
  const kind = kindOf(st); if (!kind) return [];
  const eff = POTIONS[st.potion || 'water'] || [];
  if (!eff.length) return [{ text: 'No Effects', bad: false }];
  return eff.map(([name, t, amp]) => {
    const E = VF.EFFECTS[name], disp = (E ? E.display : name) + (ROMAN[amp] || ' ' + (amp + 1));
    const tt = Math.max(1, Math.floor(t * SCALE[kind]));
    return { text: E && E.instant ? disp : disp + ' (' + VF.Effects.formatTime(tt) + ')', bad: E && E.kind === 'bad' };
  });
}
// ui.js asks these for every stack (name, extra lines); other files may wrap them
const name0 = VF.stackName, lore0 = VF.stackLore;
VF.stackName = st => (st && VF.ITEMS[st.id] && kindOf(st)) ? nameOf(st) : name0 ? name0(st) : VF.ITEMS[st.id].display;
VF.stackLore = st => (st && VF.ITEMS[st.id] && kindOf(st)) ? loreOf(st) : lore0 ? lore0(st) : [];

// ------------------------------------------------------------------ applying effects
const isPlayer = e => !!e && e.inv !== undefined && e.isMob === undefined;
const alive = (e, P) => e === P ? P && P.alive && P.mode !== 'spectator' : (e && e.isMob && !e.dead && !e.deathTime && !e.def.cart && !e.def.boat && e.effects);
// one effect on one entity; f scales splash/cloud strength (instant effects scale their amount, others their time)
function applyEffect(e, name, ticks, amp, f, source, P) {
  const E = VF.EFFECTS[name]; if (!E) return;
  if (E.instant && (name === 'instant_health' || name === 'instant_damage')) {
    const undead = e.def && e.def.undead, harm = (name === 'instant_damage') !== !!undead, p2 = 2 ** amp;
    if (harm) {
      const dmg = Math.floor(6 * p2 * f + 0.5); if (dmg <= 0) return;
      if (e === P) { P.lastAttackerName = source && source.def ? source.def.display : 'Potion'; P.hurt(dmg, 'magic'); }
      else e.hurt(dmg, false, 0, 0, 0, 'magic', source);
    } else { const h = Math.floor(4 * p2 * f + 0.5); if (h > 0) e.heal(h); }
    return;
  }
  if (E.instant) { VF.Effects.add(e, name, 1, amp); return; }
  const t = Math.floor(ticks * f + 0.5);
  if (t > 20 || f >= 1) VF.Effects.add(e, name, Math.max(1, t), amp);
}
function drink(P, st) { for (const [n, t, a] of POTIONS[st.potion || 'water'] || []) applyEffect(P, n, t, a, 1, null, P); }
function arrowHit(e, key, shooter, P) { for (const [n, t, a] of POTIONS[key] || []) applyEffect(e, n, VF.EFFECTS[n] && VF.EFFECTS[n].instant ? t : Math.max(1, Math.floor(t / 8)), a, 1, shooter, P); }

// a splash or lingering potion breaks at (x, y, z); `direct` = the entity it hit
function shatter(em, x, y, z, key, source, direct, lingering) {
  const P = em.player, eff = POTIONS[key] || [], col = colorOf(key), w = em.world;
  em.puff(x, y, z, 30, col, 2.5, 0.12);
  VF.sfx('glass_break', x, y, z, 1);
  if (!eff.length) { // water: puts out fires and burning things, hurts water-hating mobs
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const bx = Math.floor(x) + dx, by = Math.floor(y) + dy, bz = Math.floor(z) + dz, b = id(w.getBlock(bx, by, bz));
      if (b === B.fire || b === B.wraith_fire) w.setBlock(bx, by, bz, 0);
    }
    for (const e of [P, ...em.list]) {
      if (!alive(e, P)) continue;
      const d2 = (e.x - x) ** 2 + (e.y - y) ** 2 + (e.z - z) ** 2;
      if (d2 > 16) continue;
      e.fire = 0;
      if (e !== P && e.def.waterHurts) e.hurt(1, false, 0, 0, 0, 'drown', source);
    }
    if (!lingering) return;
  }
  if (lingering) { // the classic rules: radius 3, shrinks to nothing over 30 s and by 0.5 each time it affects something
    let gy = y; for (let i = 0; i < 4 && gy > -63 && !VF.SOLID[id(w.getBlock(Math.floor(x), Math.floor(gy) - 1, Math.floor(z)))]; i++) gy--;
    em.add(new Cloud(w, x, Math.floor(gy), z, key, source));
    return;
  }
  for (const e of [P, ...em.list]) {
    if (!alive(e, P)) continue;
    const d = Math.hypot(e.x - x, e.y + (e.h || 1.8) / 2 - y, e.z - z);
    if (d > 4 && e !== direct) continue;
    const f = e === direct ? 1 : 1 - d / 4;
    for (const [n, t, a] of eff) applyEffect(e, n, t, a, f, source, P);
  }
}

// ------------------------------------------------------------------ lingering cloud (the classic rules)
const Cloud = VF.Entity && class extends VF.Entity {
  constructor(world, x, y, z, key, owner) {
    super(world, x, y, z, 0, 0);
    Object.assign(this, { key, owner, r: 3, life: 600, wait: 10, hitT: new Map(), col: colorOf(key), isCloud: true });
    this.eff = (POTIONS[key] || []).map(([n, t, a]) => [n, VF.EFFECTS[n] && VF.EFFECTS[n].instant ? t : Math.max(1, Math.floor(t / 4)), a]);
  }
  bb() { return [this.x - this.r, this.y, this.z - this.r, this.x + this.r, this.y + 0.5, this.z + this.r]; }
  tick(em) {
    this.savePrev();
    if (++this.age > this.life + this.wait) { this.dead = true; return; }
    if (this.age > this.wait) this.r -= 3 / this.life;
    if (this.r < 0.5) { this.dead = true; return; }
    const r = this.r;
    for (let i = 0, n = Math.ceil(r * r * 0.3); i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
      em.effectParticle(this.x + Math.cos(a) * d, this.y + Math.random() * 0.3, this.z + Math.sin(a) * d, this.col.map(v => v * (0.8 + Math.random() * 0.2)));
    }
    if (this.age < this.wait || this.age % 5 || !this.eff.length) return;
    const P = em.player;
    for (const e of [P, ...em.list]) {
      if (!alive(e, P)) continue;
      const dx = e.x - this.x, dz = e.z - this.z;
      if (dx * dx + dz * dz > r * r || e.y + (e.h || 1.8) < this.y || e.y > this.y + 0.5) continue;
      const k = e === P ? 'player' : e, last = this.hitT.get(k);
      if (last !== undefined && this.age - last < 20) continue;
      this.hitT.set(k, this.age);
      for (const [n, t, a] of this.eff) applyEffect(e, n, t, a, VF.EFFECTS[n] && VF.EFFECTS[n].instant ? 0.5 : 1, this.owner, P);
      this.r -= 0.5;
      if (this.r < 0.5) { this.dead = true; return; }
    }
  }
  render() { /* particles only */ }
};

// ------------------------------------------------------------------ thrown splash / lingering potions
if (VF.THROWN) VF.THROWN.brew = {
  grav: 0.05,
  impact(t, em, e) { shatter(em, t.x, t.y, t.z, t.opts.potion || 'water', t.shooter, e, !!t.opts.lingering); },
  render(t, R, x, y, z, a, sky, blk) {
    R.sprite3D(t.opts.lingering ? 'lingering_potion' : 'splash_potion', x, y - 0.12, z, 0.25, Math.atan2(R.cam.x - x, R.cam.z - z) + Math.PI / 2, colorOf(t.opts.potion || 'water').map(v => 0.5 + v * 0.5), sky, blk);
  },
};

// ------------------------------------------------------------------ the brewing stand (block entity { type: 'brewing', items[5], fuel, time, ing })
// slots 0-2 bottles, 3 ingredient, 4 flamewisp powder. 20 brews per flamewisp powder, 400 ticks a brew.
const BREW_TIME = 400;
const pk = (x, y, z) => x + ',' + y + ',' + z;
const stands = w => w.brewStands || (w.brewStands = new Set());
function canBrew(be) {
  const ing = be.items[3];
  if (!isIngredient(ing)) return false;
  const n = VF.ITEMS[ing.id].name;
  return [0, 1, 2].some(k => brewOne(be.items[k], n));
}
function tickStand(w, x, y, z, be) {
  const it = be.items;
  if (be.fuel <= 0 && it[4] && it[4].id === I().flamewisp_powder) { be.fuel = 20; if (--it[4].count <= 0) it[4] = null; }
  const ok = canBrew(be);
  if (be.time > 0) {
    be.time--;
    if (be.time === 0 && ok) finish(w, x, y, z, be);
    else if (!ok || !it[3] || it[3].id !== be.ing) be.time = 0;
    else if (be.time % 40 === 0) VF.sfx('brew_bubble', x + 0.5, y + 0.6, z + 0.5, 0.25);
  } else if (ok && be.fuel > 0) {
    be.fuel--; be.time = BREW_TIME; be.ing = it[3].id;
  }
}
function finish(w, x, y, z, be) {
  const ing = be.items[3], n = VF.ITEMS[ing.id].name;
  for (const k of [0, 1, 2]) { const r = brewOne(be.items[k], n); if (r) be.items[k] = r; }
  if (--ing.count <= 0) be.items[3] = null;
  if (n === 'dragon_breath') { // the classic rules: the bottle is left over
    const bot = VF.makeStack('glass_bottle');
    if (!be.items[3]) be.items[3] = bot; else if (w.rsEnts) w.rsEnts.spawnItem(x + 0.5, y + 1, z + 0.5, bot);
  }
  VF.sfx('brew', x + 0.5, y + 0.5, z + 0.5, 0.8);
  if (VF.Spark && VF.Spark.containerChanged) VF.Spark.containerChanged(w, x, y, z);
}
const getBE0 = W.prototype.getBlockEntity;
W.prototype.getBlockEntity = function (x, y, z) {
  const be = getBE0.call(this, x, y, z);
  if (be) return be;
  if (BL[id(this.getBlock(x, y, z))].interact !== 'brewing') return null;
  const c = this.chunkAt(x, z); if (!c || c.state < 2) return null;
  const i = ((y + 64) << 8) | ((z & 15) << 4) | (x & 15);
  const nb = { type: 'brewing', items: [null, null, null, null, null], fuel: 0, time: 0, ing: null };
  c.blockEntities.set(i, nb);
  let ed = this.edits.get(c.key); if (!ed) this.edits.set(c.key, ed = new Map());
  ed.set(i, c.blocks[i]);
  stands(this).add(pk(x, y, z));
  return nb;
};
const finalize0 = W.prototype.finalizeChunk;
W.prototype.finalizeChunk = function (c) {
  finalize0.call(this, c);
  for (const [i, d] of c.blockEntities) if (d && d.type === 'brewing') stands(this).add(this.posOf(c, i).join(','));
};
const tick0 = W.prototype.tick;
W.prototype.tick = function () {
  tick0.call(this);
  const S = this.brewStands; if (!S || !S.size) return;
  for (const k of S) {
    const [x, y, z] = k.split(',').map(Number), c = this.chunkAt(x, z);
    if (!c || c.state < 2) { S.delete(k); continue; } // re-added when the chunk comes back
    const be = c.blockEntities.get(((y + 64) << 8) | ((z & 15) << 4) | (x & 15));
    if (!be || be.type !== 'brewing' || BL[id(this.getBlock(x, y, z))].interact !== 'brewing') { S.delete(k); continue; }
    tickStand(this, x, y, z, be);
  }
};

// ------------------------------------------------------------------ glass bottles: water, dragon's breath
// returns true if the bottle was used
function fillBottle(P, w) {
  const [dx, dy, dz] = P.lookDir();
  // dragon's breath: a breath cloud in front
  for (const e of P.ents.list) {
    if (!e.isCloud || e.dead || e.key) continue; // (lingering clouds carry `key`; dragon breath clouds don't)
    const r = e.radius !== undefined ? e.radius : e.r;
    for (let t = 0.5; t <= 4; t += 0.5) {
      const px = P.x + dx * t, py = P.eyeY + dy * t, pz = P.z + dz * t;
      if ((px - e.x) ** 2 + (pz - e.z) ** 2 < r * r && py > e.y - 0.5 && py < e.y + 1.5) { give(P, VF.makeStack('dragon_breath')); VF.sfx('bottle_fill', px, py, pz, 0.7, 1.4); return true; }
    }
  }
  const h = w.raycast(P.x, P.eyeY, P.z, dx, dy, dz, 4.5, true);
  if (h && id(h.state) === B.water) { give(P, make('potion', 'water')); VF.sfx('bottle_fill', h.x + 0.5, h.y + 0.5, h.z + 0.5, 0.7); return true; }
  return false;
}
function give(P, st) {
  if (P.creative) { if (P.inv.add(st)) P.ents.spawnItem(P.x, P.eyeY, P.z, st); P.swing(); return; }
  if (P.inv.held.count === 1) P.inv.held = st;
  else { P.inv.consumeHeld(); if (P.inv.add(st)) P.ents.spawnItem(P.x, P.eyeY, P.z, st); }
  P.swing();
}

// ------------------------------------------------------------------ turtles: a baby turtle growing up drops a scute (the classic rules)
if (VF.Mob) {
  const mt0 = VF.Mob.prototype.tick;
  VF.Mob.prototype.tick = function (em) {
    const was = this.type === 'turtle' && this.baby;
    mt0.call(this, em);
    if (was && !this.baby && !this.dead && em && em.spawnItem) em.spawnItem(this.x, this.y + 0.3, this.z, VF.makeStack('turtle_scute'));
  };
}

// ------------------------------------------------------------------ textures (procedural, original) and tinted icons
const LIQ = 200; // liquid pixels: tinted per potion in the icons (alpha 200 = the tint marker)
function bottleArt(set, kind) { // set(x, y, rgb, alpha)
  const G = [205, 225, 235], GL = [235, 245, 250], CORK = [140, 100, 60];
  const body = kind === 'splash' ? (x, y) => Math.hypot(x - 7.5, (y - 10.5) * 1.1) < 4.4 : (x, y) => Math.hypot(x - 7.5, (y - 10.5) * 0.95) < 4.2;
  for (let y = 5; y < 16; y++) for (let x = 3; x < 13; x++) {
    if (!body(x, y)) continue;
    const edge = !body(x - 1, y) || !body(x + 1, y) || !body(x, y + 1) || !body(x, y - 1);
    if (edge) set(x, y, G, 255);
    else if (y >= 8) set(x, y, x < 7 && y < 11 ? [255, 255, 255] : [180, 180, 180], LIQ);
    else set(x, y, GL, 120);
  }
  if (kind === 'splash') { for (let x = 6; x <= 9; x++) { set(x, 3, G, 255); set(x, 4, G, 255); } for (let x = 6; x <= 9; x++) set(x, 2, CORK, 255); }
  else if (kind === 'lingering') { for (let y = 2; y <= 5; y++) { set(6, y, G, 255); set(9, y, G, 255); set(7, y, GL, 140); set(8, y, GL, 140); } for (let x = 5; x <= 10; x++) set(x, 1, CORK, 255); }
  else { for (let y = 2; y <= 5; y++) for (let x = 6; x <= 9; x++) set(x, y, G, 255); for (let x = 6; x <= 9; x++) set(x, 1, CORK, 255); }
}
function arrowArt(set) {
  for (let i = 2; i < 13; i++) set(i, 15 - i, [110, 85, 50], 255); // shaft
  for (let i = 0; i < 3; i++) { set(12 + (i ? 1 : 0), 1 + i, [200, 200, 205], 255); set(13, 2, [230, 230, 235], 255); }
  set(12, 3, [200, 200, 205], 255); set(14, 1, [230, 230, 235], 255); set(13, 1, [230, 230, 235], 255); set(14, 2, [200, 200, 205], 255);
  for (const [x, y] of [[2, 11], [3, 12], [4, 13], [2, 12], [3, 13], [1, 12], [3, 14]]) set(x, y, [220, 220, 220], LIQ); // fletching: tinted
  for (const [x, y] of [[10, 4], [9, 5], [11, 5], [10, 6]]) set(x, y, [210, 210, 210], LIQ); // tipped band
}
const outline = (get, set, OUT) => {
  const mark = [];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (!get(x, y)) {
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => x + a >= 0 && x + a < 16 && y + b >= 0 && y + b < 16 && get(x + a, y + b))) mark.push([x, y]);
  }
  for (const [x, y] of mark) set(x, y, OUT, 255);
};
const DEFAULT_LIQ = { potion: WATER_COL, splash_potion: WATER_COL, lingering_potion: WATER_COL, tipped_arrow: [0.9, 0.9, 0.9] };
if (VF.Textures) (function () {
  const T = VF.Textures, add = T.add, { vary, mul, OUT, rect } = T.paint;
  const painter = (draw, liq) => p => { // atlas tile: liquid drawn in a default colour (held/dropped items)
    p.clear();
    const seen = new Set();
    draw((x, y, c, a) => { seen.add(x + y * 16); p.set(x, y, a === LIQ ? c.map((v, i) => Math.round(v * liq[i])) : c, a === LIQ ? 255 : a); });
    p.outline(OUT);
  };
  add('potion', painter(s => bottleArt(s, 'drink'), DEFAULT_LIQ.potion));
  add('splash_potion', painter(s => bottleArt(s, 'splash'), DEFAULT_LIQ.splash_potion));
  add('lingering_potion', painter(s => bottleArt(s, 'lingering'), DEFAULT_LIQ.lingering_potion));
  add('tipped_arrow', painter(arrowArt, DEFAULT_LIQ.tipped_arrow));
  add('fermented_spider_eye', p => { p.clear(); for (let y = 4; y < 13; y++) for (let x = 3; x < 13; x++) { const d = Math.hypot(x - 7.5, (y - 8.5) * 1.15); if (d < 4.6) p.set(x, y, vary(d < 2 ? [60, 20, 30] : [150, 60, 70], p.r, 0.1)); } for (const [x, y] of [[5, 6], [9, 10], [10, 6], [6, 10]]) p.set(x, y, [200, 160, 120]); rect(p, 6, 2, 9, 4, [180, 140, 90]); p.outline(OUT); });
  add('melon_slice', p => { p.clear(); for (let y = 3; y < 15; y++) for (let x = 2; x < 15; x++) { const d = Math.hypot(x - 8, y - 2); if (d < 12 && y > 2 + (x - 2) * 0) { const c = d > 10.6 ? [70, 140, 40] : d > 9.8 ? [190, 220, 150] : [220, 60, 50]; if (d > 5 || y > 6) p.set(x, y, vary(c, p.r, 0.06)); } } for (const [x, y] of [[6, 9], [9, 10], [11, 7], [7, 12]]) p.set(x, y, [30, 20, 15]); p.outline(OUT); });
  add('gilded_melon_slice', p => { p.clear(); for (let y = 3; y < 15; y++) for (let x = 2; x < 15; x++) { const d = Math.hypot(x - 8, y - 2); if (d < 12 && (d > 5 || y > 6)) { const c = d > 10.6 ? [230, 190, 50] : d > 9.8 ? [250, 230, 150] : [240, 120, 70]; p.set(x, y, vary(c, p.r, 0.08)); } } for (const [x, y] of [[6, 9], [9, 10], [11, 7], [7, 12]]) p.set(x, y, [255, 240, 120]); p.outline(OUT); });
  add('dragon_breath', painter(s => bottleArt(s, 'drink'), [0.85, 0.45, 0.8]));
  add('turtle_scute', p => { p.clear(); for (let y = 3; y < 14; y++) for (let x = 3; x < 13; x++) { const d = Math.hypot(x - 7.5, (y - 8.5) * 0.9); if (d < 5) p.set(x, y, vary((x + y) % 4 === 0 ? [60, 130, 50] : [90, 170, 70], p.r, 0.08)); } p.outline(OUT); });
  add('turtle_helmet', p => { p.clear(); for (let y = 3; y < 12; y++) for (let x = 2; x < 14; x++) { const inner = y > 7 && x > 4 && x < 11; if (!inner) p.set(x, y, vary((x * 3 + y) % 5 === 0 ? [55, 120, 45] : [85, 165, 70], p.r, 0.07)); } p.outline(OUT); });
})();
// extra icons for the icon sheet: one per (container, potion base) with the liquid tinted (textures.js buildIcons reads VF.EXTRA_ICONS)
VF.EXTRA_ICONS = VF.EXTRA_ICONS || [];
const ICON_BASES = Array.from(new Set(Object.values(BASE)));
for (const item of ['potion', 'splash_potion', 'lingering_potion', 'tipped_arrow']) for (const base of ICON_BASES) {
  VF.EXTRA_ICONS.push({ key: item + ':' + base, draw(set) {
    const px = new Map(), col = colorOf(base), kind = item === 'potion' ? 'drink' : item === 'splash_potion' ? 'splash' : 'lingering';
    const put = (x, y, c, a) => px.set(x + y * 16, a === LIQ ? [c.map((v, i) => Math.round(v * col[i])), 255] : [c, a]);
    if (item === 'tipped_arrow') arrowArt(put); else bottleArt(put, kind);
    for (const [k, [c, a]] of px) set(k % 16, Math.floor(k / 16), c, a);
    outline((x, y) => px.has(x + y * 16), (x, y, c, a) => set(x, y, c, a), [30, 28, 26]);
  } });
}
const iconKey0 = VF.iconKey;
VF.iconKey = st => { const d = VF.ITEMS[st.id]; if ((d.potionItem || d.tipped)) return d.name + ':' + (BASE[st.potion || 'water'] || 'water'); return iconKey0 ? iconKey0(st) : st.id; };

if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { nz, osc } = VF.Sound.synth;
  VF.Sound.recipes.brew = (o, p) => { for (let i = 0; i < 5; i++) osc(o, { at: i * 0.06, type: 'sine', f: [500 + Math.random() * 400, 900 + Math.random() * 500], dur: 0.06, g: 0.12 }, p); nz(o, { filt: 'bandpass', f: 1200, q: 2, dur: 0.3, g: 0.05 }, p); };
  VF.Sound.recipes.brew_bubble = (o, p) => { for (let i = 0; i < 3; i++) osc(o, { at: i * 0.09, type: 'sine', f: [300 + Math.random() * 200, 600 + Math.random() * 300], dur: 0.05, g: 0.08 }, p); };
  VF.Sound.recipes.bottle_fill = (o, p) => { osc(o, { type: 'sine', f: [300, 900], dur: 0.35, g: 0.15 }, p); nz(o, { filt: 'bandpass', f: 900, q: 3, dur: 0.3, g: 0.08 }, p); };
}

VF.Brewing = { POTIONS, NAMES, KEYS, MIX, INGREDIENTS, BASE, BREW_TIME, isBottle, isIngredient, brewOne, make, colorOf, nameOf, loreOf,
  applyEffect, drink, arrowHit, shatter, Cloud, canBrew, tickStand, finish, fillBottle };
})(globalThis.VF = globalThis.VF || {});
