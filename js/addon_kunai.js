// Voxel Frontier - the Kunai add-on (an original weapon). Switched on per world (Create New World, or Add-ons... in the world list).
// Kunai tiers (items.js): wooden, stone, copper, iron, golden, diamond, blackforge (smithing upgrade) and dragon scale.
//  - Left click: a quick close-range slash (normal melee, reach 2.5, fast attack speed).
//  - Hold right click: spin the kunai on its lead (damage builds up to full over FULL_SPIN ticks), release to throw it;
//    it flies out to the end of the lead and snaps back to the hand.
//  - Enchantments (enchant.js): Grapple (pull yourself to the block or heavy mob hit), Snatch (yank the mob or dropped item
//    hit back to you), Momentum (faster spin-up, a light knockback around you while spinning), Ricochet (bounce to another
//    nearby target), Whirlwind (the spin becomes a wide horizontal circle that hits everything around you).
(function (VF) {
'use strict';
const id = s => s & 1023, TAU = Math.PI * 2;

// ------------------------------------------------------------------ tuning
const FULL_SPIN = 30;          // ticks of spinning for full throw damage (Momentum: -6 per level, at least 10)
const MIN_SPIN = 5;            // shorter holds don't throw
const LEAD = b => 14 + b;      // lead length (blocks) by tier bonus
const GRAPPLE_RANGE = (L, b) => 12 + 6 * L + 1.5 * b; // up to 40 blocks (Grapple III, dragon scale)
const WHIRL_R = (L, b) => 1.5 + L + 0.3 * b;           // up to ~6.6 blocks
const heavy = m => (m.maxHp || 0) >= 50 || (m.w || 0) >= 1.9 || !!(m.def && (m.def.selfMove || m.def.noPush));
const kdef = st => st && VF.ITEMS[st.id] && VF.ITEMS[st.id].kunai;
const lv = (st, n) => VF.Ench.level(st, n);
const fullSpin = st => Math.max(10, FULL_SPIN - 6 * lv(st, 'momentum'));

// ------------------------------------------------------------------ textures: icons, blade / wrap / rope tiles
const COL = {
  wood: [[150, 115, 65], [105, 76, 40], [190, 150, 95]],
  stone: [[135, 135, 135], [92, 92, 92], [175, 175, 175]],
  copper: [[205, 115, 72], [150, 76, 46], [242, 165, 124]],
  iron: [[215, 215, 215], [150, 150, 158], [248, 248, 248]],
  gold: [[250, 215, 60], [196, 146, 20], [255, 246, 150]],
  diamond: [[85, 225, 215], [36, 150, 150], [185, 255, 250]],
  blackforge: [[78, 68, 74], [44, 37, 41], [118, 106, 112]],
  dragon: [[78, 44, 120], [36, 20, 62], [186, 130, 240]],
};
if (VF.Textures) (function () {
  const T = VF.Textures, { vary, OUT } = T.paint, add = T.add;
  const WRAP = [[62, 38, 30], [104, 66, 44]], ROPE = [[160, 128, 84], [118, 90, 56]], RING = [110, 112, 120];
  // the icon lies on the diagonal: ring bottom left, wrapped grip, leaf blade to the top right. s = along, q = across
  const icon = col => p => {
    p.clear();
    const [m, M, L] = COL[col];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const s = x - y, q = x + y - 15, aq = Math.abs(q);
      const ring = Math.hypot(x - 2.5, y - 12.5);
      if (Math.abs(ring - 1.6) < 0.6) p.set(x, y, RING);
      else if (s >= -7 && s <= -2 && aq <= 1) p.set(x, y, WRAP[((s + 9) >> 1) & 1]);
      else if (s >= -1 && s <= 13) {
        const bw = s < 1 ? 1.2 : s < 4 ? 2.6 : 2.6 * (13 - s) / 9;
        if (aq <= bw) p.set(x, y, aq <= 0.5 ? L : q < 0 ? m : M);
      }
    }
    for (const [x, y] of [[0, 15], [1, 14]]) p.set(x, y, ROPE[0]); // the lead tied to the ring
    p.outline(OUT);
  };
  for (const it of VF.ITEM_LIST) if (it.kunai) add(it.name, icon(it.kunai.color));
  for (const c of Object.keys(COL)) add('kunai_blade_' + c, p => { const [m, , L] = COL[c]; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary((x + y) % 7 === 0 ? L : m, p.r, 0.05)); });
  add('kunai_wrap', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(WRAP[(y >> 1) & 1], p.r, 0.06)); });
  add('kunai_rope', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(ROPE[((x + y) >> 1) & 1], p.r, 0.06)); });
  add('lead', p => { p.clear(); // a coil of rope with a loop
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, (y - 8.5) * 1.15);
      if (Math.abs(d - 4.6) < 1.1) p.set(x, y, ROPE[(x + y) & 1]);
    }
    for (let i = 0; i < 4; i++) p.set(11 + i, 11 + i, ROPE[i & 1]);
    p.outline(OUT); });
  const scale = sharp => p => { p.clear(); // a rounded scale, darker at the root; the honed one has a bright point and edge
    const [m, M, L] = COL.dragon;
    for (let y = 1; y < 15; y++) for (let x = 2; x < 14; x++) {
      const w = y < 8 ? 5.5 : 5.5 - (y - 8) * (sharp ? 0.85 : 0.6); if (Math.abs(x - 7.5) > w) continue;
      const edge = Math.abs(x - 7.5) > w - 1.2 || y === 1;
      p.set(x, y, edge ? (sharp ? [230, 205, 255] : L) : vary(y < 5 ? M : m, p.r, 0.08));
    }
    for (let y = 3; y < 12; y++) p.set(7, y, M);
    p.outline(OUT); };
  add('dragon_scale', scale(false)); add('sharpened_dragon_scale', scale(true));
})();

// ------------------------------------------------------------------ sounds
// (WebAudio synthesis through VF.Sound.synth; p = pitch multiplier. A small steel blade on a cord: bright, light, quick.)
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { osc, nz, R } = VF.Sound.synth;
  Object.assign(VF.Sound.recipes, {
    // one turn of the spin: an airy swish that rises and falls as the blade passes, with a faint hum from the cord
    kunai_whoosh: (o, p) => { nz(o, { filt: 'bandpass', f: [900, 2800, 1100], q: 3, dur: 0.18, a: 0.07, g: 0.22 }, p); osc(o, { type: 'triangle', f: [170, 240, 190], dur: 0.16, a: 0.05, g: 0.035 }, p); },
    // one turn of Whirlwind: a deeper, wider sweep and a heavier cord drone
    kunai_whirl: (o, p) => { nz(o, { filt: 'bandpass', f: [380, 1500, 520], q: 1.4, dur: 0.32, a: 0.12, g: 0.34 }, p); nz(o, { filt: 'highpass', f: [2500, 4500, 2500], dur: 0.25, a: 0.1, g: 0.06 }, p);
      osc(o, { type: 'sawtooth', f: [95, 120, 100], dur: 0.3, a: 0.1, g: 0.05, filt: ['lowpass', 500] }, p); },
    // the throw: a sharp "fwip", then the cord paying out as a quick ratchet of tiny clicks
    kunai_throw: (o, p) => { nz(o, { filt: 'bandpass', f: [1600, 5200], q: 4, dur: 0.12, g: 0.36 }, p);
      for (let i = 0; i < 7; i++) nz(o, { at: 0.05 + i * 0.028, filt: 'bandpass', f: R(2600, 3400), q: 6, dur: 0.014, g: 0.09 * (1 - i / 9) }, p); },
    // a hit on a mob: a short thud with a small metallic tick on top
    kunai_hit: (o, p) => { nz(o, { filt: 'lowpass', f: [900, 220], dur: 0.09, g: 0.5 }, p); osc(o, { f: [190, 85], dur: 0.1, g: 0.32 }, p); osc(o, { type: 'triangle', f: 2500, dur: 0.06, g: 0.08 }, p); },
    // the blade striking stone or catching an item: a bright ping with inharmonic ringing
    kunai_clink: (o, p) => { nz(o, { filt: 'bandpass', f: 5200, q: 2, dur: 0.03, g: 0.28 }, p); osc(o, { f: 2900, dur: 0.3, g: 0.11 }, p); osc(o, { f: 4330, dur: 0.2, g: 0.06 }, p);
      osc(o, { type: 'square', f: [1950, 1720], dur: 0.05, g: 0.035, filt: ['lowpass', 3200] }, p); },
    // the cord snapping taut and starting to reel in: a crack and a rising twang
    kunai_snap: (o, p) => { nz(o, { filt: 'bandpass', f: [700, 2600], q: 2, dur: 0.05, g: 0.42 }, p); osc(o, { type: 'triangle', f: [230, 540], dur: 0.14, g: 0.1, vib: [40, 18] }, p); },
    // caught back in the hand: a falling whir and a soft leather "tock"
    kunai_catch: (o, p) => { nz(o, { filt: 'bandpass', f: [2600, 900], q: 3, dur: 0.14, g: 0.1 }, p); nz(o, { at: 0.11, filt: 'lowpass', f: 700, dur: 0.05, g: 0.4 }, p); osc(o, { at: 0.11, type: 'triangle', f: [520, 380], dur: 0.06, g: 0.12 }, p); },
    // Grapple: the blade bites and the cord stretches under your weight as the pull starts (a crack and a creak)
    kunai_grapple: (o, p) => { osc(o, { type: 'sawtooth', f: [85, 140, 120], dur: 0.45, a: 0.03, g: 0.12, filt: ['lowpass', 650], vib: [23, 9] }, p);
      nz(o, { filt: 'lowpass', f: [350, 1300], dur: 0.35, a: 0.05, g: 0.18 }, p); nz(o, { filt: 'bandpass', f: [700, 2600], q: 2, dur: 0.05, g: 0.35 }, p); },
    // Snatch: a quick yank on the cord
    kunai_yank: (o, p) => { nz(o, { filt: 'bandpass', f: [1200, 400], q: 1.5, dur: 0.12, g: 0.35 }, p); osc(o, { type: 'triangle', f: [420, 180], dur: 0.12, g: 0.12 }, p); },
    // Ricochet: a hard ricochet ping that bends downwards
    kunai_ricochet: (o, p) => { osc(o, { f: [3600, 1500], dur: 0.22, g: 0.11 }, p); osc(o, { type: 'triangle', f: [2400, 1100], dur: 0.15, g: 0.06 }, p); nz(o, { filt: 'highpass', f: 4000, dur: 0.04, g: 0.2 }, p); },
    // the left-click slash: a short, high blade swipe
    kunai_slash: (o, p) => { nz(o, { filt: 'bandpass', f: [2800, 6500], q: 2.5, dur: 0.08, g: 0.3 }, p); nz(o, { at: 0.03, filt: 'highpass', f: 5000, dur: 0.04, g: 0.1 }, p); },
  });
}

// ------------------------------------------------------------------ geometry helpers
const fwdOf = P => P.lookDir();
const rightOf = P => [Math.cos(P.yaw), 0, -Math.sin(P.yaw)];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// where the lead leaves the player: in front of the camera in first person, at the right shoulder otherwise
function handAt(P, a, fp) {
  const [x, y, z] = P.lerp ? P.lerp(a) : [P.x, P.y, P.z], f = fwdOf(P), r = rightOf(P), u = cross(r, f), eye = P.eyeY - P.y;
  if (fp) return [x + f[0] * 0.5 + r[0] * 0.32 - u[0] * 0.3, y + eye + f[1] * 0.5 - u[1] * 0.3, z + f[2] * 0.5 + r[2] * 0.32 - u[2] * 0.3];
  return [x + r[0] * 0.38 + f[0] * 0.25, y + 1.3, z + r[2] * 0.38 + f[2] * 0.25];
}
// a frame (pos, forward d, roll) -> local-to-world transform for R.boxXf
function frame(pos, d, roll = 0) {
  d = norm(d);
  let r = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), u = cross(r, d);
  if (roll) { const c = Math.cos(roll), s = Math.sin(roll); [r, u] = [r.map((v, i) => v * c + u[i] * s), u.map((v, i) => v * c - r[i] * s)]; }
  return (px, py, pz) => [pos[0] + r[0] * px + u[0] * py + d[0] * pz, pos[1] + r[1] * px + u[1] * py + d[1] * pz, pos[2] + r[2] * px + u[2] * py + d[2] * pz];
}

// ------------------------------------------------------------------ the kunai on its lead
// states: spin (vertical circle beside the hand), whirl (wide horizontal circle), fly, anchor (Grapple pull), back (retracting)
class KunaiEntity extends VF.Entity {
  constructor(world, owner, stack, state) {
    super(world, owner.x, owner.y + 1.3, owner.z, 0.3, 0.3);
    Object.assign(this, { owner, shooter: owner, ownerSafe: true, stack, state, ang: 0, angV: 0.25, hits: new Set(), bounces: 0, carry: null, anchor: null, pullT: 0, dealt: 0 });
    this.k = kdef(stack); this.savePrev();
  }
  bb() { return [this.x - 0.15, this.y - 0.15, this.z - 0.15, this.x + 0.15, this.y + 0.15, this.z + 0.15]; }
  get dmg() { return VF.ITEMS[this.stack.id].attackDamage || 1; }
  wear(em, n) { // a hit wears the kunai; if it breaks it is gone (from whichever hand or slot holds it)
    const P = this.owner;
    if (!P.damageItem(this.stack, n)) return;
    const inv = P.inv;
    for (let i = 0; i < inv.slots.length; i++) if (inv.slots[i] === this.stack) inv.slots[i] = null;
    if (inv.offhand === this.stack) inv.offhand = null;
    VF.sfx('break_item', P.x, P.y + 1, P.z, 0.8);
    P.events.push({ type: 'msg', text: 'Your ' + VF.ITEMS[this.stack.id].display + ' broke!' });
    this.dead = true; P.kunaiSpin = 0; if (P.kunaiEnt === this) P.kunaiEnt = null;
  }
  held() { const P = this.owner, inv = P.inv; return inv.held === this.stack || inv.offhand === this.stack || inv.slots.includes(this.stack); }
  tick(em) {
    this.savePrev(); this.age++;
    const P = this.owner;
    if (P) this.seen = P.age;
    if (!P || !P.alive || !this.held()) { this.dead = true; if (P && P.kunaiEnt === this) P.kunaiEnt = null; return; }
    if (this.state === 'spin' || this.state === 'whirl') return this.spinTick(em);
    if (this.state === 'fly') return this.flyTick(em);
    if (this.state === 'anchor') return this.anchorTick(em);
    return this.backTick(em);
  }
  // ---- spinning: the angle speeds up with the charge; Whirlwind hits all around once per turn, Momentum pushes back lightly
  spinTick(em) {
    const P = this.owner;
    if (!(P.kunaiSpin > 0)) { this.dead = true; if (P.kunaiEnt === this) P.kunaiEnt = null; return; }
    const c = Math.min(1, P.kunaiSpin / fullSpin(this.stack));
    this.angV = 0.3 + 0.45 * c;
    const a0 = this.ang; this.ang += this.angV;
    const turned = Math.floor(this.ang / TAU) > Math.floor(a0 / TAU);
    const ww = lv(this.stack, 'whirlwind'), mo = lv(this.stack, 'momentum');
    if (this.state === 'whirl') {
      const r = WHIRL_R(ww, this.k.bonus);
      this.x = P.x + Math.cos(this.ang) * r; this.y = P.y + 1.1; this.z = P.z + Math.sin(this.ang) * r;
      if (turned) {
        let any = false;
        for (const m of em.mobs) {
          if (m === P.vehicle || m.deathTime) continue;
          const dx = m.x - P.x, dz = m.z - P.z, d = Math.hypot(dx, dz);
          if (d > r + m.w / 2 || Math.abs(m.y + m.h / 2 - (P.y + 1)) > 2) continue;
          const dmg = (this.dmg * 0.5 + ww) * (0.4 + 0.6 * c) + P.enchBonus(this.stack, m) * 0.5;
          m.hurt(dmg, false, dx / (d || 1), dz / (d || 1), 0.5 + 0.1 * ww + 0.5 * lv(this.stack, 'knockback'), null, P); // Knockback: +0.5 per level, like a throw
          const fa = lv(this.stack, 'searing'); if (fa && !m.dead && !(m.def && m.def.fireImmune)) m.fire = Math.max(m.fire || 0, 80 * fa); // Searing: 4 s per level, like a slash
          em.ownerAttacked && em.ownerAttacked(m); any = true;
        }
        if (any) this.wear(em, 1);
      }
    } else {
      const h = handAt(P, 1, false);
      this.x = h[0]; this.y = h[1]; this.z = h[2];
    }
    if (turned) VF.sfx(this.state === 'whirl' ? 'kunai_whirl' : 'kunai_whoosh', P.x, P.y + 1.2, P.z, 0.35 + 0.3 * c, 0.8 + 0.6 * c);
    if (mo && P.kunaiSpin % 10 === 0) { // Momentum: a light gust around you
      for (const m of em.mobs) {
        const dx = m.x - P.x, dz = m.z - P.z, d = Math.hypot(dx, dz);
        if (m === P.vehicle || d > 2.5 || d < 1e-3) continue;
        m.knockback(0.15 * mo, dx / d, dz / d);
      }
      em.puff(P.x, P.y + 1, P.z, 3, [0.9, 0.92, 1], 2, 0.08);
    }
  }
  // ---- released: fly straight (light drop) until something is hit or the lead runs out
  throwFrom(P, charge) {
    const f = fwdOf(P), sp = 1.6 + 0.8 * charge, g = lv(this.stack, 'grapple');
    this.charge = charge; this.state = 'fly'; this.age = 0;
    this.x = P.x + f[0] * 0.6; this.y = P.eyeY - 0.1 + f[1] * 0.6; this.z = P.z + f[2] * 0.6; this.savePrev();
    this.vx = f[0] * sp; this.vy = f[1] * sp; this.vz = f[2] * sp;
    this.range = g ? GRAPPLE_RANGE(g, this.k.bonus) : LEAD(this.k.bonus);
    VF.sfx('kunai_throw', P.x, P.eyeY, P.z, 0.8, 1.2);
  }
  flyTick(em) {
    const P = this.owner, w = this.world, sp = Math.hypot(this.vx, this.vy, this.vz);
    const dist = Math.hypot(this.x - P.x, this.y - P.eyeY, this.z - P.z);
    if (dist > this.range || this.age > 60) return this.retract(em);
    if (sp > 1e-4) {
      const dx = this.vx / sp, dy = this.vy / sp, dz = this.vz / sp;
      const bh = w.raycast(this.x, this.y, this.z, dx, dy, dz, sp);
      const tMax = bh && VF.SOLID[id(bh.state)] ? bh.t : sp;
      let best = VF.hitScan(em, this, dx, dy, dz, tMax, 0.3);
      if (best && (best.e === P || this.hits.has(best.e) || best.e === P.vehicle)) best = null;
      // Snatch also catches dropped items along the way
      if (!best && lv(this.stack, 'snatch')) {
        for (const e of em.list) {
          if (!(e instanceof VF.ItemEntity) || e.dead) continue;
          const ox = e.x - this.x, oy = e.y + 0.1 - this.y, oz = e.z - this.z, t = ox * dx + oy * dy + oz * dz;
          if (t < 0 || t > tMax) continue;
          if (Math.hypot(ox - dx * t, oy - dy * t, oz - dz * t) < 0.8) { this.x = e.x; this.y = e.y + 0.1; this.z = e.z; this.carry = e; VF.sfx('kunai_clink', e.x, e.y, e.z, 0.5, 1.6); VF.sfx('kunai_yank', e.x, e.y, e.z, 0.6); return this.retract(em); }
        }
      }
      if (best) { this.x += dx * best.t; this.y += dy * best.t; this.z += dz * best.t; return this.hitMob(em, best.e); }
      if (tMax < sp) {
        this.x += dx * (tMax - 0.05); this.y += dy * (tMax - 0.05); this.z += dz * (tMax - 0.05);
        return this.hitBlock(em, bh);
      }
    }
    this.x += this.vx; this.y += this.vy; this.z += this.vz;
    this.vy -= 0.02;
  }
  hitMob(em, e) {
    const P = this.owner, st = this.stack;
    const dmg = this.dmg * (0.6 + 0.9 * (this.charge || 0)) + P.enchBonus(st, e);
    const kb = 0.4 + 0.5 * lv(st, 'knockback');
    e.hurt(dmg, false, this.vx, this.vz, kb, null, P, true);
    const fa = lv(st, 'searing'); if (fa && !(e.def && e.def.fireImmune)) e.fire = Math.max(e.fire || 0, 80 * fa);
    em.ownerAttacked && em.ownerAttacked(e);
    VF.sfx('kunai_hit', this.x, this.y, this.z, 0.8, 1.3);
    this.hits.add(e); this.wear(em, 1); if (this.dead) return;
    if (lv(st, 'grapple') && heavy(e)) return this.grab(em, null, e);
    if (this.bounce(em)) return;
    if (lv(st, 'snatch') && !heavy(e) && (lv(st, 'snatch') >= 2 || (e.maxHp || 20) <= 20)) { this.carry = e; VF.sfx('kunai_yank', e.x, e.y + 1, e.z, 0.7); }
    this.retract(em);
  }
  hitBlock(em, bh) {
    VF.sfx('kunai_clink', this.x, this.y, this.z, 0.7);
    if (lv(this.stack, 'grapple')) return this.grab(em, [this.x, this.y, this.z], null);
    if (this.bounce(em)) return;
    this.retract(em);
  }
  // Ricochet: one bounce per level, to the nearest mob not hit yet within 8 blocks in sight
  bounce(em) {
    const rc = lv(this.stack, 'ricochet'), P = this.owner;
    if (this.bounces >= rc) return false;
    let best = null, bd = 64;
    for (const m of em.mobs) {
      if (this.hits.has(m) || m === P.vehicle || (m.def && m.def.tamed)) continue;
      const cx = m.x - this.x, cy = m.y + m.h / 2 - this.y, cz = m.z - this.z, d2 = cx * cx + cy * cy + cz * cz;
      if (d2 >= bd) continue;
      const d = Math.sqrt(d2), bh = this.world.raycast(this.x, this.y, this.z, cx / d, cy / d, cz / d, d);
      if (bh && VF.SOLID[id(bh.state)]) continue;
      best = m; bd = d2;
    }
    if (!best) return false;
    this.bounces++;
    VF.sfx('kunai_ricochet', this.x, this.y, this.z, 0.7, 0.9 + Math.random() * 0.2);
    const cx = best.x - this.x, cy = best.y + best.h / 2 - this.y, cz = best.z - this.z, d = Math.hypot(cx, cy, cz) || 1, sp = Math.max(1.4, Math.hypot(this.vx, this.vy, this.vz));
    this.vx = cx / d * sp; this.vy = cy / d * sp; this.vz = cz / d * sp;
    this.range = Math.max(this.range, Math.hypot(best.x - P.x, best.z - P.z) + 3); this.age = Math.min(this.age, 40);
    return true;
  }
  // Grapple: the kunai holds fast and the lead pulls you in
  grab(em, pos, mob) {
    this.state = 'anchor'; this.anchor = pos; this.anchorMob = mob; this.pullT = 0;
    if (mob) { this.ax = this.x - mob.x; this.ay = this.y - mob.y; this.az = this.z - mob.z; }
    this.vx = this.vy = this.vz = 0;
    VF.sfx('kunai_grapple', this.x, this.y, this.z, 0.8);
  }
  anchorTick(em) {
    const P = this.owner, m = this.anchorMob;
    if (m) { if (m.dead || m.deathTime) return this.retract(em); this.x = m.x + this.ax; this.y = m.y + this.ay; this.z = m.z + this.az; }
    const g = lv(this.stack, 'grapple'), dx = this.x - P.x, dy = this.y - (P.y + 0.9), dz = this.z - P.z, d = Math.hypot(dx, dy, dz);
    if (d < 1.6 || ++this.pullT > 80 || P.sneaking || P.vehicle) {
      if (dy > 0 && d < 2.5) P.vy = Math.max(P.vy, 0.42); // a hop at the end pulls you up over a ledge
      return this.retract(em);
    }
    const sp = Math.min(d, 0.9 + 0.2 * g);
    if (this.pullT > 4 && P.hCol && Math.hypot(P.x - P.px, P.z - P.pz) < 0.05 && Math.abs(P.y - P.py) < 0.05) return this.retract(em); // stuck on something
    P.vx = dx / d * sp; P.vy = dy / d * sp + 0.06; P.vz = dz / d * sp; P.fallDistance = 0;
    P.flying = false;
  }
  retract(em) {
    if (this.state !== 'back') VF.sfx('kunai_snap', this.x, this.y, this.z, 0.6, 1.4);
    this.state = 'back'; this.vx = this.vy = this.vz = 0; this.backT = 0;
  }
  // the lead snaps back: fast, straight to the hand, dragging whatever Snatch caught
  backTick(em) {
    const P = this.owner, hx = P.x, hy = P.eyeY - 0.4, hz = P.z;
    const dx = hx - this.x, dy = hy - this.y, dz = hz - this.z, d = Math.hypot(dx, dy, dz);
    const sp = Math.min(d, 2.2 + (this.backT++) * 0.15);
    const c = this.carry;
    if (d < 1.2 || this.backT > 100) {
      this.dead = true; if (P.kunaiEnt === this) P.kunaiEnt = null;
      if (c && !c.dead) {
        if (c instanceof VF.ItemEntity) { c.x = P.x; c.y = P.y + 0.5; c.z = P.z; c.vx = c.vy = c.vz = 0; c.pickupDelay = 0; }
        else { c.vx = 0; c.vy = 0.1; c.vz = 0; }
      }
      VF.sfx('kunai_catch', P.x, P.eyeY, P.z, 0.6);
      return;
    }
    const mx = dx / d * sp, my = dy / d * sp, mz = dz / d * sp;
    this.x += mx; this.y += my; this.z += mz; this.vx = mx; this.vy = my; this.vz = mz;
    if (c && !c.dead && !c.deathTime) { // Snatch: the target rides the lead in (stops about 2 blocks short of you for a mob)
      const cd = Math.hypot(P.x - c.x, P.z - c.z);
      if (c instanceof VF.ItemEntity || cd > 2) {
        if (c.savePrev && c instanceof VF.ItemEntity) { c.x = this.x; c.y = this.y - 0.1; c.z = this.z; c.vx = c.vy = c.vz = 0; }
        else { c.vx = mx * 0.9; c.vy = Math.max(my * 0.9, 0.08); c.vz = mz * 0.9; c.fallDistance = 0; }
      } else this.carry = null;
    }
  }
  // ---- drawing: the blade (three tapering boxes), grip, ring, and the lead back to the hand
  render(R, a) {
    const P = this.owner, fp = !!VF.Kunai.fp;
    const hand = handAt(P, a, fp);
    let pos, dir, roll = 0;
    if (this.state === 'spin') {
      const ang = this.ang + this.angV * a, f = fwdOf(P), r = rightOf(P), u = cross(r, f), R0 = 0.5;
      const c = [hand[0] + f[0] * 0.35, hand[1] + f[1] * 0.35, hand[2] + f[2] * 0.35];
      const ca = Math.cos(ang), sa = Math.sin(ang);
      pos = [0, 1, 2].map(i => c[i] + (f[i] * ca + u[i] * sa) * R0);
      dir = [0, 1, 2].map(i => f[i] * ca + u[i] * sa);
    } else if (this.state === 'whirl') {
      const ang = this.ang + this.angV * a, [x, y, z] = P.lerp(a), r = WHIRL_R(lv(this.stack, 'whirlwind'), this.k.bonus);
      pos = [x + Math.cos(ang) * r, y + 1.1, z + Math.sin(ang) * r]; dir = [Math.cos(ang), 0, Math.sin(ang)];
    } else {
      pos = this.lerp(a);
      dir = this.state === 'back' ? [pos[0] - hand[0], pos[1] - hand[1], pos[2] - hand[2]] : this.state === 'anchor' ? [pos[0] - hand[0], pos[1] - hand[1], pos[2] - hand[2]] : [this.vx, this.vy, this.vz];
      if (Math.hypot(dir[0], dir[1], dir[2]) < 1e-4) dir = [0, 0, 1];
      if (this.state === 'fly') roll = (this.age + a) * 0.6;
    }
    const [sky, blk] = VF.lightAt(this.world, pos[0], pos[1], pos[2]);
    const xf = frame(pos, dir, roll), blade = VF.Textures.uv('kunai_blade_' + this.k.color), wrap = VF.Textures.uv('kunai_wrap'), ring = VF.Textures.uv('iron_block');
    const B = (x0, y0, z0, x1, y1, z1, uv) => R.boxXf(x0, y0, z0, x1, y1, z1, () => uv, null, sky, blk, xf);
    B(-0.08, -0.015, -0.06, 0.08, 0.015, 0.12, blade);
    B(-0.055, -0.015, 0.12, 0.055, 0.015, 0.26, blade);
    B(-0.025, -0.015, 0.26, 0.025, 0.015, 0.36, blade);
    B(-0.03, -0.03, -0.3, 0.03, 0.03, -0.06, wrap);
    B(-0.055, -0.012, -0.4, 0.055, 0.012, -0.3, ring);
    // the lead, from the ring back to the hand (a little sag when slack)
    const end = xf(0, 0, -0.4), rope = VF.Textures.uv('kunai_rope');
    const L = Math.hypot(end[0] - hand[0], end[1] - hand[1], end[2] - hand[2]);
    if (L > 0.05) {
      const sag = this.state === 'back' || this.state === 'fly' ? Math.min(0.6, L * 0.03) : 0, n = sag ? 6 : 1;
      let prev = hand;
      for (let i = 1; i <= n; i++) {
        const t = i / n, p = [hand[0] + (end[0] - hand[0]) * t, hand[1] + (end[1] - hand[1]) * t - Math.sin(t * Math.PI) * sag, hand[2] + (end[2] - hand[2]) * t];
        const sd = [p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]], sl = Math.hypot(sd[0], sd[1], sd[2]);
        if (sl > 1e-4) R.boxXf(-0.015, -0.015, 0, 0.015, 0.015, sl, () => rope, null, sky, blk, frame(prev, sd));
        prev = p;
      }
    }
  }
}

// ------------------------------------------------------------------ use (player.js useMain calls this while a kunai is in hand)
const Kunai = {
  fp: false, // set each frame by main.js: the view is first person
  // the kunai in this hand is out on its lead (spinning or thrown): the hand is drawn empty
  // (a kunai left behind in another dimension's entity list stops counting after a few ticks)
  live(P) { const k = P && P.kunaiEnt; return !!(k && !k.dead && k.world === P.world && P.age - (k.seen === undefined ? P.age : k.seen) < 5); },
  hides(P, st) { return this.live(P) && P.kunaiEnt.stack === st && !!st; },
  use(P, held, hd, inp) {
    if (!this.live(P)) P.kunaiEnt = null;
    const k = P.kunaiEnt, em = P.ents;
    if (k && !k.dead && k.state !== 'spin' && k.state !== 'whirl') { P.kunaiSpin = 0; return; } // still out on the lead
    if (inp.use) {
      if (!P.kunaiSpin) {
        if (k && !k.dead) k.dead = true;
        P.kunaiEnt = em.add(new KunaiEntity(P.world, P, held, lv(held, 'whirlwind') ? 'whirl' : 'spin'));
      }
      P.kunaiSpin++;
      return;
    }
    if (!P.kunaiSpin) return;
    const spin = P.kunaiSpin; P.kunaiSpin = 0;
    const e = P.kunaiEnt;
    if (!e || e.dead) return;
    if (spin < MIN_SPIN) { e.dead = true; P.kunaiEnt = null; return; }
    e.throwFrom(P, Math.min(1, spin / fullSpin(held)));
    P.swing(); P.exhaust(0.1);
  },
  KunaiEntity,
};
VF.Kunai = Kunai;

// ------------------------------------------------------------------ grindstone: hone a dragon scale (one at a time)
if (VF.Ench && VF.Ench.grind) {
  const grind = VF.Ench.grind;
  VF.Ench.grind = (a, b) => {
    const h = (a && !b) ? a : (b && !a) ? b : null, d = h && VF.ITEMS[h.id];
    if (d && d.hone && !d.hidden) return { out: VF.makeStack(d.hone), xp: 0 };
    return grind(a, b);
  };
}

// ------------------------------------------------------------------ dragon scales: the star dragon drops 16-24 on every kill (was 4-6 until 2026-12-14)
if (VF.Starreach && VF.Starreach.dragonDied) {
  const died = VF.Starreach.dragonDied;
  VF.Starreach.dragonDied = function (w, em, m) {
    died.call(this, w, em, m);
    if (w.dim !== 'starreach' || VF.ITEMS[VF.I.dragon_scale].hidden) return;
    const x = m ? m.x : 0.5, y = m ? m.y : 80, z = m ? m.z : 0.5, n = 16 + Math.floor(Math.random() * 9);
    for (let left = n; left > 0;) { const k = Math.min(left, 2 + Math.floor(Math.random() * 3)); left -= k; em.spawnItem(x, y, z, VF.makeStack('dragon_scale', k), [(Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4]); } // a few small stacks
  };
}
// ...and star cities hide them in their treasure chests (loot.js skips hidden items, so they only appear with the add-on on)
for (const t of ['star_city_treasure', 'star_ship_glider']) if (VF.LOOT && VF.LOOT[t]) (VF.LOOT[t].extra = VF.LOOT[t].extra || []).push(['dragon_scale', 0.15, 1, 2]); // rare (15%, 1-2); shared with Dragon Scale Gear
})(globalThis.VF = globalThis.VF || {});
