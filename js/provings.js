// Voxel Frontier - mechanics for the 2026-12-10 blocks: proving spawners (waves, rewards, 30-minute cooldown), vaults (proving
// key), brushing suspicious sand / gravel, picking glow berries from cave vines, and barkstalker hearts (a barkstalker at night in
// the ghostwood garden that can't be hurt while its heart stands).
// Hooks: player.js (VF.Provings.brush from useMain; VF.BLOCK_USE[blockId](player, world, target) from block interaction).
// Wraps World.prototype.finalizeChunk (finding spawners and hearts), Entities.prototype.tick and Mob.prototype.hurt.
(function (VF) {
'use strict';
const B = VF.B, S = VF.state, BL = VF.BLOCKS;
const id = s => s & 1023, meta = s => s >>> 10;
const pk = (x, y, z) => x + ',' + y + ',' + z;
const TAU = Math.PI * 2;

// per-world registry of positions to tick (found when chunks finish loading)
const reg = w => w._provings || (w._provings = { spawners: new Set(), hearts: new Set() });
const fin0 = VF.World.prototype.finalizeChunk;
VF.World.prototype.finalizeChunk = function (c) {
  fin0.call(this, c);
  if (this.dim !== 'frontier' && this.dim !== 'sere') return; // (the Sere has proving halls and ghostwood gardens too)
  const R = reg(this), bl = c.blocks, x0 = c.cx * 16, z0 = c.cz * 16;
  for (let y = -50; y <= -10; y++) for (let i = 0; i < 256; i++) if ((bl[((y + 64) << 8) | i] & 1023) === B.proving_spawner) R.spawners.add(pk(x0 + (i & 15), y, z0 + (i >> 4)));
  if (c.biomes.includes(VF.BI.ghostwood_garden) || c.biomes.includes(VF.BI.hollow_garden)) for (let y = 60; y < 200; y++) for (let i = 0; i < 256; i++) if ((bl[((y + 64) << 8) | i] & 1023) === B.barkstalker_heart) R.hearts.add(pk(x0 + (i & 15), y, z0 + (i >> 4)));
};

// ---------------------------------------------------------------- proving spawners
// meta: mob kind (VF.PROVING_MOBS index) | 32 while cooling down. Block entity { type: 'proving', state, spawned, total, next, cool }
const COOLDOWN = 36000; // 30 minutes (the classic rules)
const be0 = VF.World.prototype.getBlockEntity;
VF.World.prototype.getBlockEntity = function (x, y, z) {
  const be = be0.call(this, x, y, z);
  if (be) return be;
  const c = this.chunkAt(x, z);
  if (!c || c.state < 2 || id(this.getBlock(x, y, z)) !== B.proving_spawner) return null;
  const n = { type: 'proving', state: 'idle', spawned: 0, total: 0, next: 0, cool: 0 };
  c.blockEntities.set(VF.chunkIdx(x & 15, y, z & 15), n);
  return n;
};
function spawnerTick(w, em, P, x, y, z) {
  const s = w.getBlock(x, y, z);
  if (id(s) !== B.proving_spawner) return false;
  const be = w.getBlockEntity(x, y, z); if (!be) return true;
  const m = meta(s), kind = VF.PROVING_MOBS[m & 31] || 'zombie', key = pk(x, y, z);
  const d = P ? Math.hypot(P.x - x - 0.5, P.y - y, P.z - z - 0.5) : 1e9;
  if (be.state === 'cool') {
    if (w.ticks >= be.cool) { be.state = 'idle'; w.setBlock(x, y, z, S(B.proving_spawner, m & 31)); }
    return true;
  }
  if (be.state === 'idle') {
    if (!P || !P.alive || P.creative || d > 14) return true;
    be.state = 'active'; be.spawned = 0; be.next = w.ticks + 20;
    be.total = kind === 'gustling' ? 2 : 6; be.simul = kind === 'gustling' ? 1 : 2;
    VF.sfx('ignite', x + 0.5, y + 0.5, z + 0.5, 0.8, 0.6);
    return true;
  }
  // active: spawn up to the wave size, two at a time; beaten when all are spawned and dead
  const alive = em.list.filter(e => e.isMob && e.proving === key && !e.dead && !e.deathTime);
  if (!P || !P.alive || d > 48) { // everyone left: the wave resets (its mobs stay)
    if (alive.length === 0) { be.state = 'idle'; be.spawned = 0; }
    return true;
  }
  if (be.spawned < be.total && alive.length < be.simul && w.ticks >= be.next) {
    const def = VF.MOBS[kind], kit = VF.MobKit;
    for (let k = 0; k < 12; k++) {
      const sx = x + Math.floor(Math.random() * 9) - 4, sz = z + Math.floor(Math.random() * 9) - 4, sy = y + Math.floor(Math.random() * 3) - 1;
      if (!VF.SOLID[id(w.getBlock(sx, sy - 1, sz))] || !kit.spaceFree(w, sx, sy, sz, def)) continue;
      const mob = em.spawnMob(kind, sx + 0.5, sy, sz + 0.5, Math.random() * TAU, { persistent: true });
      if (!mob) break;
      mob.proving = key; mob.target = P;
      em.puff(sx + 0.5, sy + 0.5, sz + 0.5, 10, [1, 0.55, 0.15], 0.6, 0.06);
      VF.sfx('ignite', sx + 0.5, sy + 0.5, sz + 0.5, 0.6, 1.4);
      be.spawned++; be.next = w.ticks + 40;
      break;
    }
    if (w.ticks % 20 === 0) em.puff(x + 0.5, y + 1, z + 0.5, 3, [1, 0.6, 0.2], 0.3, 0.03);
    return true;
  }
  if (be.spawned >= be.total && alive.length === 0) { // beaten: rewards, then cool down
    const seed = VF.hash3(w.seed ^ w.ticks, x, y, z);
    const drops = [...VF.rollLoot('proving_spawner_key', seed), ...VF.rollLoot('proving_spawner_consumables', seed + 1)].filter(Boolean);
    for (const st of drops) em.spawnItem(x + 0.5, y + 1.2, z + 0.5, st, [(Math.random() - 0.5) * 0.1, 0.25, (Math.random() - 0.5) * 0.1]);
    VF.sfx('levelup', x + 0.5, y + 1, z + 0.5, 0.6, 0.8);
    be.state = 'cool'; be.cool = w.ticks + COOLDOWN;
    w.setBlock(x, y, z, S(B.proving_spawner, (m & 31) | 32));
  }
  return true;
}

// ---------------------------------------------------------------- vaults (meta: facing | 4 opened)
const BLOCK_USE = VF.BLOCK_USE || (VF.BLOCK_USE = {});
BLOCK_USE[B.vault] = (P, w, t) => {
  const s = w.getBlock(t.x, t.y, t.z), m = meta(s), held = P.inv.held;
  if (m & 4) { VF.sfx('click', t.x + 0.5, t.y + 0.5, t.z + 0.5, 0.5, 0.5); P.events.push({ type: 'msg', text: 'This vault has already been opened' }); return true; }
  if (!held || VF.ITEMS[held.id].name !== 'proving_key') { VF.sfx('click', t.x + 0.5, t.y + 0.5, t.z + 0.5, 0.4, 0.6); return true; }
  if (!P.creative) P.inv.consumeHeld();
  w.setBlock(t.x, t.y, t.z, S(B.vault, (m & 3) | 4));
  const items = VF.rollLoot('proving_vault', VF.hash3(w.seed ^ 0x7a017, t.x, t.y, t.z)).filter(Boolean);
  const f = m & 3, fx = VF.FACING_DX[f], fz = VF.FACING_DZ[f];
  items.forEach((st, i) => P.ents.later(i * 8 + 10, () => {
    P.ents.spawnItem(t.x + 0.5 + fx * 0.7, t.y + 0.7, t.z + 0.5 + fz * 0.7, st, [fx * 0.12, 0.15, fz * 0.12]);
    VF.sfx('pop', t.x + 0.5, t.y + 0.7, t.z + 0.5, 0.6, 1.2);
  }));
  VF.sfx('chest_open', t.x + 0.5, t.y + 0.5, t.z + 0.5, 0.8, 0.8);
  return true;
};

// ---------------------------------------------------------------- cave vines: glow berries
BLOCK_USE[B.cave_vines_lit] = (P, w, t) => {
  w.setBlock(t.x, t.y, t.z, S(B.cave_vines));
  P.ents.spawnItem(t.x + 0.5, t.y + 0.3, t.z + 0.5, VF.makeStack('glow_berries'), [0, 0, 0]);
  VF.sfx('pick_berries', t.x + 0.5, t.y + 0.5, t.z + 0.5, 0.7);
  return true;
};

// ---------------------------------------------------------------- a water bottle poured on dirt makes mud (the classic rules)
for (const b of [B.dirt, B.coarse_dirt, B.rooted_dirt]) BLOCK_USE[b] = (P, w, t, held, hd) => {
  if (!held || !hd || hd.potionItem !== 'drink' || (held.potion || 'water') !== 'water') return false;
  w.setBlock(t.x, t.y, t.z, S(B.mud));
  if (!P.creative) P.inv.held = VF.makeStack('glass_bottle');
  VF.sfx('splash', t.x + 0.5, t.y + 1, t.z + 0.5, 0.5, 1.4);
  return true;
};

// ---------------------------------------------------------------- brushing
const BRUSH_TICKS = 50;
function brush(P, inp) {
  const t = P.target, w = P.world;
  if (!inp.use || !t) { P.brushT = 0; return; }
  const b = id(t.state);
  if (P.brushPos !== pk(t.x, t.y, t.z)) { P.brushPos = pk(t.x, t.y, t.z); P.brushT = 0; }
  P.brushT = (P.brushT || 0) + 1;
  if (P.brushT % 5 === 1) { P.swing(); VF.sfx(b === B.suspicious_gravel || b === B.gravel ? 'brush_gravel' : 'brush_sand', t.x + 0.5, t.y + 0.5, t.z + 0.5, 0.5); }
  if (P.brushT % 3 === 0) P.ents.puff(t.x + 0.5 + t.nx * 0.55, t.y + 0.5 + t.ny * 0.55, t.z + 0.5 + t.nz * 0.55, 2, b === B.suspicious_gravel || b === B.gravel ? [0.55, 0.52, 0.5] : [0.86, 0.8, 0.62], 0.2, 0.03);
  if (b !== B.suspicious_sand && b !== B.suspicious_gravel) return; // brushing anything else only makes dust
  if (P.brushT < BRUSH_TICKS) return;
  P.brushT = 0;
  const st = VF.archLoot(meta(t.state), VF.hash3(w.seed ^ 0xa4c4, t.x, t.y, t.z));
  w.setBlock(t.x, t.y, t.z, S(b === B.suspicious_sand ? B.sand : B.gravel));
  if (st) P.ents.spawnItem(t.x + 0.5 + t.nx * 0.7, t.y + 0.5 + t.ny * 0.7, t.z + 0.5 + t.nz * 0.7, st, [t.nx * 0.05, 0.1, t.nz * 0.05]);
  VF.sfx('brush_done', t.x + 0.5, t.y + 0.5, t.z + 0.5, 0.8);
  P.damageHeld(1);
}

// ---------------------------------------------------------------- barkstalker hearts
// A heart between ghost oak logs (above and below) wakes at night (meta bit 2) and keeps one barkstalker within 32 blocks;
// the barkstalker can't be hurt while its heart stands (a hit shows a trail of particles back to it); breaking the heart
// kills it. By day the heart sleeps and its barkstalker crumbles.
const night = w => VF.isNight(w.time);
function heartTick(w, em, P, x, y, z) {
  const s = w.getBlock(x, y, z);
  if (id(s) !== B.barkstalker_heart) return false;
  const logs = id(w.getBlock(x, y + 1, z)) === B.ghost_oak_log && id(w.getBlock(x, y - 1, z)) === B.ghost_oak_log;
  const m = meta(s), awake = !!(m & 4), key = pk(x, y, z);
  const want = logs && night(w);
  if (want !== awake) w.setBlock(x, y, z, S(B.barkstalker_heart, want ? m | 4 : m & 3), { quiet: true });
  const mine = em.list.find(e => e.isMob && e.type === 'barkstalker' && e.heart === key && !e.dead);
  if (!want) { if (mine) crumble(em, mine); return true; }
  if (mine || !P || P.creative || Math.hypot(P.x - x, P.z - z) > 32) return true;
  if (Math.random() > 0.05) return true;
  if (em.list.filter(e => e.type === 'barkstalker' && !e.dead && Math.hypot(e.x - P.x, e.z - P.z) < 48).length >= 3) return true; // a few at a time
  for (let k = 0; k < 16; k++) { // spawn on a floor nearby, out of the light
    const sx = x + Math.floor(Math.random() * 17) - 8, sz = z + Math.floor(Math.random() * 17) - 8, sy = w.topY(sx, sz);
    if (Math.abs(sy - y) > 12 || !VF.MobKit.spaceFree(w, sx, sy, sz, VF.MOBS.barkstalker)) continue;
    const c = em.spawnMob('barkstalker', sx + 0.5, sy, sz + 0.5, Math.random() * TAU, { persistent: true });
    if (c) { c.heart = key; VF.sfx('barkstalker_spawn', sx + 0.5, sy + 1, sz + 0.5, 0.8); }
    break;
  }
  return true;
}
function crumble(em, c) {
  em.puff(c.x, c.y + 1.3, c.z, 24, [0.45, 0.4, 0.36], 1, 0.08);
  VF.sfx('barkstalker_crumble', c.x, c.y + 1, c.z, 0.8);
  c.dead = true;
}
const hurt0 = VF.Mob.prototype.hurt;
VF.Mob.prototype.hurt = function (dmg, ...rest) {
  if (this.type === 'barkstalker' && this.heart) {
    const [x, y, z] = this.heart.split(',').map(Number), w = this.world;
    if (id(w.getBlock(x, y, z)) === B.barkstalker_heart) {
      const em = this.ents, n = 8;
      if (em) for (let i = 1; i <= n; i++) { const t = i / n; em.puff(this.x + (x + 0.5 - this.x) * t, this.y + 1.5 + (y + 0.5 - this.y - 1.5) * t, this.z + (z + 0.5 - this.z) * t, 1, [0.95, 0.55, 0.2], 0.1, 0.01); }
      VF.sfx('barkstalker_hit', this.x, this.y + 1.5, this.z, 0.7);
      this.hurtTime = 10;
      return false;
    }
  }
  return hurt0.call(this, dmg, ...rest);
};
// breaking a heart kills its barkstalker
const break0 = VF.World.prototype.breakBlock;
VF.World.prototype.breakBlock = function (x, y, z, ...rest) {
  const was = id(this.getBlock(x, y, z));
  const r = break0.call(this, x, y, z, ...rest);
  if (was === B.barkstalker_heart && this.onBarkstalkerHeartBroken) this.onBarkstalkerHeartBroken(pk(x, y, z));
  return r;
};
VF.MOB_SAVE_KEYS.push('proving', 'heart');

// ---------------------------------------------------------------- ticking
const etick0 = VF.Entities.prototype.tick;
VF.Entities.prototype.tick = function (P, ...rest) {
  etick0.call(this, P, ...rest);
  const w = this.world;
  if (w.dim !== 'frontier' && w.dim !== 'sere') return;
  if (!w.onBarkstalkerHeartBroken) w.onBarkstalkerHeartBroken = k => { for (const e of this.list) if (e.isMob && e.type === 'barkstalker' && e.heart === k) crumble(this, e); };
  if (this._laters && this._laters.length) { // delayed actions (vault ejecting items one by one)
    const now = w.ticks, keep = [];
    for (const l of this._laters) if (l[0] <= now) l[1](); else keep.push(l);
    this._laters = keep;
  }
  if (w.ticks % 5) return;
  const R = reg(w), pl = P && P.alive ? P : null;
  for (const k of R.spawners) {
    const [x, y, z] = k.split(',').map(Number);
    if (!w.isReady(x, z)) { if (!w.chunkAt(x, z)) R.spawners.delete(k); continue; }
    if (!spawnerTick(w, this, pl, x, y, z)) R.spawners.delete(k);
  }
  if (w.ticks % 20) return;
  for (const k of R.hearts) {
    const [x, y, z] = k.split(',').map(Number);
    if (!w.isReady(x, z)) { if (!w.chunkAt(x, z)) R.hearts.delete(k); continue; }
    if (!heartTick(w, this, pl, x, y, z)) R.hearts.delete(k);
  }
};
VF.Entities.prototype.later = function (ticks, fn) { (this._laters || (this._laters = [])).push([this.world.ticks + ticks, fn]); };

// sounds
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { nz, osc } = VF.Sound.synth;
  Object.assign(VF.Sound.recipes, {
    brush_sand: (o, p) => nz(o, { f: [2500, 4000, 1500], q: 0.8, dur: 0.18, a: 0.01, g: 0.18 }, p),
    brush_gravel: (o, p) => nz(o, { f: [1200, 2200, 900], q: 0.8, dur: 0.2, a: 0.01, g: 0.22 }, p),
    brush_done: (o, p) => { nz(o, { f: [1800, 2600, 800], q: 1, dur: 0.3, a: 0.01, g: 0.25 }, p); osc(o, { type: 'triangle', f: [880, 1320], dur: 0.25, g: 0.12 }, p); },
    pick_berries: (o, p) => nz(o, { f: [3000, 1800, 1200], q: 2, dur: 0.12, a: 0.005, g: 0.25 }, p),
    barkstalker_spawn: (o, p) => nz(o, { f: [180, 90, 120], q: 6, dur: 0.9, a: 0.1, g: 0.35 }, p),
    barkstalker_hit: (o, p) => nz(o, { f: [260, 140, 200], q: 8, dur: 0.35, a: 0.01, g: 0.35 }, p),
    barkstalker_crumble: (o, p) => nz(o, { f: [600, 200, 300], q: 1, dur: 0.8, a: 0.02, g: 0.35 }, p),
    proving_spawn: (o, p) => { nz(o, { filt: 'lowpass', f: [400, 1600, 300], dur: 0.4, a: 0.05, g: 0.3 }, p); osc(o, { type: 'triangle', f: [220, 440], dur: 0.3, g: 0.08 }, p); },
  });
}

VF.Provings = { brush, spawnerTick, heartTick, COOLDOWN, BRUSH_TICKS };
})(globalThis.VF = globalThis.VF || {});
