// Voxel Frontier - status (potion) effects with classic behaviour, for the player and mobs.
// An effect instance is { ticks (-1 = infinite), amp (0-based: 0 = level I), particles }.
(function (VF) {
'use strict';

const hex = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
// name: [color, kind ('good' | 'bad' | 'neutral'), instant?, note shown in /help-style listings when it has no effect yet]
const DEFS = {
  speed: [0x33EBFF, 'good'], slowness: [0x8BAFE0, 'bad'], haste: [0xD9C043, 'good'], mining_fatigue: [0x4A4217, 'bad'],
  strength: [0xFFC700, 'good'], instant_health: [0xF82423, 'good', true], instant_damage: [0xA9656A, 'bad', true],
  jump_boost: [0xFDFF84, 'good'], nausea: [0x551D4A, 'bad'], regeneration: [0xCD5CAB, 'good'], resistance: [0x9146F0, 'good'],
  fire_resistance: [0xFF9900, 'good'], water_breathing: [0x98DAC0, 'good'], invisibility: [0xF6F6F6, 'good'], blindness: [0x1F1F23, 'bad'],
  night_vision: [0xC2FF66, 'good'], hunger: [0x587653, 'bad'], weakness: [0x484D48, 'bad'], poison: [0x87A363, 'bad'],
  blight: [0x736156, 'bad'], health_boost: [0xF87D23, 'good'], absorption: [0x2552A5, 'good'], saturation: [0xF82423, 'good', true],
  glowing: [0x94A061, 'neutral'], levitation: [0xCEFFFF, 'bad'], luck: [0x59C106, 'good', false, 'no loot luck yet'],
  unluck: [0xC0A44D, 'bad', false, 'no loot luck yet'], slow_falling: [0xF3CFB9, 'good'], tidecall: [0x1DC2D1, 'good'],
  swift_current: [0x88A3BE, 'good'], bad_omen: [0x0B6138, 'neutral', false, 'no raids yet'], village_champion: [0x44FF44, 'good', false, 'trading discount only; no raids yet'],
  darkness: [0x292721, 'bad'], proving_omen: [0x16A6A6, 'neutral', false, 'no proving halls yet'], raid_omen: [0xDE4058, 'neutral', false, 'no raids yet'],
  wind_charged: [0xBDC9FF, 'bad'], weaving: [0x78695A, 'bad'], oozing: [0x99FFA3, 'bad'],
  infested: [0x8C9B8C, 'bad'],
};
const NAMES = { unluck: 'Bad Luck', village_champion: 'Village Champion', swift_current: "Swift Current" };
const EFFECTS = {};
for (const k in DEFS) {
  const [c, kind, instant, note] = DEFS[k];
  EFFECTS[k] = { name: k, color: hex(c), css: '#' + c.toString(16).padStart(6, '0'), kind, instant: !!instant, note,
    display: NAMES[k] || k.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ') };
}
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const levelName = amp => ROMAN[amp] || String(amp + 1);
const p2 = amp => 2 ** Math.min(amp, 30);

// ---- helpers that work on any living entity (the player or a mob)
const isPlayer = e => e instanceof VF.Player;
const getHp = e => isPlayer(e) ? e.health : e.hp;
function level(e, name) { const f = e.effects && e.effects.get(name); return f ? f.amp + 1 : 0; }
function has(e, name) { return !!(e.effects && e.effects.has(name)); }
function updateMaxHp(e) {
  e.maxHp = (e.baseHp || e.def && e.def.hp || 20) + 4 * level(e, 'health_boost'); // base: 20 for the player, the mob's own max otherwise
  if (isPlayer(e)) e.health = Math.min(e.health, e.maxHp); else e.hp = Math.min(e.hp, e.maxHp);
}
const heal = (e, v) => e.heal(v);
function hurtMagic(e, v, src) { if (isPlayer(e)) e.hurt(v, src); else e.hurtMagic(v, src); }
// Resistance: -20% damage per level (level 5+ = immune)
function resist(e, dmg) { const l = level(e, 'resistance'); return l ? dmg * Math.max(0, 1 - 0.2 * l) : dmg; }
// Absorption hearts soak damage first; returns what is left
function absorb(e, dmg) { if (e.absorb > 0) { const k = Math.min(e.absorb, dmg); e.absorb -= k; dmg -= k; } return dmg; }

// apply (or re-apply) an effect. ticks: -1 infinite. Returns true when something happened.
function add(e, name, ticks, amp, particles = true) {
  const d = EFFECTS[name]; if (!d || !e.effects) return false;
  const undead = !isPlayer(e) && e.def && e.def.undead;
  if (undead && (name === 'poison' || name === 'regeneration')) return false; // undead mobs are immune
  if (name === 'poison' && !isPlayer(e) && e.def && e.def.poisonImmune) return false;
  if (d.instant && undead && (name === 'instant_health' || name === 'instant_damage')) name = name === 'instant_health' ? 'instant_damage' : 'instant_health';
  if (d.instant) { applyInstant(e, name, amp); return true; }
  e.effects.set(name, { ticks, amp, particles });
  if (name === 'absorption') e.absorb = Math.max(e.absorb || 0, 4 * (amp + 1));
  if (name === 'health_boost') updateMaxHp(e);
  return true;
}
function remove(e, name) {
  if (!e.effects || !e.effects.has(name)) return false;
  e.effects.delete(name);
  if (name === 'absorption') e.absorb = 0;
  if (name === 'health_boost') updateMaxHp(e);
  return true;
}
function clear(e) { if (!e.effects) return 0; const n = e.effects.size; for (const k of [...e.effects.keys()]) remove(e, k); return n; }
function applyInstant(e, name, amp) {
  if (name === 'instant_health') heal(e, 4 * p2(amp));
  else if (name === 'instant_damage') hurtMagic(e, 6 * p2(amp), 'magic');
  else if (name === 'saturation' && isPlayer(e)) { const n = amp + 1; e.food = Math.min(20, e.food + n); e.sat = Math.min(e.food, e.sat + n * 2); }
}

// called once per tick by the entity
function tick(e, ents) {
  if (!e.effects || !e.effects.size) return;
  const age = e.age;
  for (const [name, f] of e.effects) {
    const amp = f.amp;
    switch (name) {
      case 'regeneration': { const iv = Math.max(1, 50 >> amp); if (age % iv === 0 && getHp(e) < e.maxHp) heal(e, 1); break; }
      case 'poison': { const iv = Math.max(1, 25 >> amp); if (age % iv === 0 && getHp(e) > 1) hurtMagic(e, 1, 'poison'); break; }
      case 'blight': { const iv = Math.max(1, 40 >> amp); if (age % iv === 0) hurtMagic(e, 1, 'blight'); break; }
      case 'hunger': if (isPlayer(e)) e.exhaust(0.005 * (amp + 1)); break;
      case 'saturation': applyInstant(e, name, amp); break;
    }
    if (f.ticks > 0 && --f.ticks === 0) remove(e, name);
  }
  // swirl particles in the mixed colour of the effects that show particles
  if (ents && age % (isPlayer(e) ? 8 : 3) === 0) {
    let r = 0, g = 0, b = 0, n = 0;
    for (const [name, f] of e.effects) if (f.particles) { const c = EFFECTS[name].color, w = f.amp + 1; r += c[0] * w; g += c[1] * w; b += c[2] * w; n += w; }
    if (n) {
      const bb = e.bb(), x = bb[0] + Math.random() * (bb[3] - bb[0]), y = bb[1] + Math.random() * (bb[4] - bb[1]), z = bb[2] + Math.random() * (bb[5] - bb[2]);
      ents.effectParticle(x, y, z, [r / n, g / n, b / n]);
    }
  }
}

function serialize(e) { return e.effects ? [...e.effects].map(([k, f]) => [k, f.ticks, f.amp, f.particles]) : []; }
function restore(e, arr) {
  if (!Array.isArray(arr)) return;
  for (const [k, ticks, amp, particles] of arr) if (EFFECTS[k] && !EFFECTS[k].instant) e.effects.set(k, { ticks, amp, particles });
  updateMaxHp(e);
}
function formatTime(ticks) {
  if (ticks < 0) return '∞';
  const s = Math.ceil(ticks / 20), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

VF.EFFECTS = EFFECTS;
VF.Effects = { add, remove, clear, tick, level, has, resist, absorb, serialize, restore, levelName, formatTime, updateMaxHp };
})(globalThis.VF = globalThis.VF || {});
