// Voxel Frontier - the Dragon Wings add-on (original). Switched on per world (Create New World, or
// Add-ons... in the world list). Dragon wings (items.js) are an upgraded glider worn in the chest slot: they glide the same,
// give 4 armor points and add three moves while gliding (player.js calls VF.Wings.glide from its gliding branch):
//  - Falcon dive: hold Sneak to tuck the wings into a steep, fast dive (up to ~70 blocks/s).
//  - Air-brake flare: tap Sneak again near the ground (within 24 blocks) during or just after a dive, or whenever you are
//    fast, to flare the wings: about a second of hard braking and no fall damage, for a controlled landing.
//  - Wing flap: press Jump while gliding to beat upward (every half second; costs hunger, or wing durability when hungry).
// Dragon wing membranes: 2-4 from every star dragon kill, and in star city chests.
(function (VF) {
'use strict';
const id = s => s & 1023;

// ------------------------------------------------------------------ tuning
const DIVE_PULL = 0.09;      // extra downward pull per tick while tucked
const DIVE_MAX = 3.6;        // top dive speed, blocks per tick
const DIVE_ANGLE = 1.05;     // a dive is at least this steep (radians below level, about 60 degrees)
const FLARE_TICKS = 22;      // braking time
const FLARE_DRAG = 0.82;     // speed kept per tick while flared
const FLARE_NEAR = 24;       // flare only within this many blocks of the ground (higher up a second tap dives again)
const FLAP_CD = 10;          // ticks between flaps
const FLAP_UP = 0.32;        // upward speed a flap gives (about 3 blocks of height)
const FLAP_HUNGER = 0.8;     // exhaustion per flap (4 = one hunger point: 5 flaps)
const FLAP_WEAR = 10;        // durability per flap when food is 6 or lower

// ------------------------------------------------------------------ textures
if (VF.Textures) (function () {
  const T = VF.Textures, { vary, OUT, noisy } = T.paint, add = T.add;
  const SKIN = [74, 40, 104], DARK = [38, 20, 58], VEIN = [120, 74, 160], BONE = [30, 24, 36];
  add('dragon_wing_membrane', p => { p.clear(); // a torn triangle of dark membrane with a bone edge and veins
    for (let y = 2; y < 15; y++) for (let x = 1; x < 15; x++) {
      if (x + (14 - y) * 0.95 > 15 || (y > 11 && (x * 3 + y) % 5 === 0)) continue;
      p.set(x, y, x <= 2 ? BONE : (x * 2 - y) % 6 === 0 ? VEIN : vary(y < 6 ? DARK : SKIN, p.r, 0.07));
    }
    p.outline(OUT); });
  add('dragon_wings', p => { p.clear(); // the glider shape, larger, in dragon colours with bony leading edges
    for (let y = 1; y < 15; y++) for (let x = 0; x < 16; x++) {
      const side = x < 8 ? 7.5 - x : x - 7.5, ok = side >= 0.5 && y >= 1 + side * 0.3 && y <= 14 - Math.max(0, side - 4.5) * 1.3;
      if (!ok) continue;
      const edge = y <= 2 + side * 0.3;
      p.set(x, y, edge ? BONE : (y + Math.round(side * 1.5)) % 5 === 0 ? VEIN : vary(y < 5 ? DARK : SKIN, p.r, 0.06));
    }
    p.outline(OUT); });
  add('mob_dragon_wings', p => {
    if (noisy) noisy(SKIN, 0.07, 0.12)(p); else for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(SKIN, p.r, 0.07));
    for (let x = 0; x < 16; x++) { p.set(x, 15, BONE); p.set(x, 14, DARK); }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x * 2 + y) % 8 === 0) p.set(x, y, vary(VEIN, p.r, 0.05));
  });
})();

// ------------------------------------------------------------------ sounds (VF.Sound.synth; p = pitch multiplier)
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { osc, nz } = VF.Sound.synth;
  Object.assign(VF.Sound.recipes, {
    // a big leathery beat: a low whump of air and a soft membrane snap
    wing_flap: (o, p) => { nz(o, { filt: 'lowpass', f: [1100, 180], dur: 0.32, a: 0.03, g: 0.6 }, p); osc(o, { f: [95, 55], dur: 0.22, g: 0.3 }, p);
      nz(o, { at: 0.02, filt: 'bandpass', f: 1800, q: 1.5, dur: 0.04, g: 0.18 }, p); },
    // tucking in: a fabric rustle and the wind starting to whistle
    wing_tuck: (o, p) => { nz(o, { filt: 'bandpass', f: [700, 1600], q: 1.2, dur: 0.15, g: 0.3 }, p); nz(o, { at: 0.08, filt: 'bandpass', f: [900, 2600], q: 6, dur: 0.5, a: 0.2, g: 0.12 }, p); },
    // diving: rushing wind (played every half second, louder and higher the faster you go)
    wing_dive: (o, p) => { nz(o, { filt: 'bandpass', f: [600, 900, 700], q: 0.8, dur: 0.6, a: 0.2, g: 0.3 }, p); nz(o, { filt: 'bandpass', f: [2400, 3000, 2600], q: 8, dur: 0.55, a: 0.2, g: 0.06 }, p); },
    // flaring: the wings crack open against the wind, then a long braking roar that falls away
    wing_flare: (o, p) => { nz(o, { filt: 'bandpass', f: [500, 2200], q: 1.5, dur: 0.06, g: 0.55 }, p); nz(o, { at: 0.03, filt: 'lowpass', f: [1500, 120], dur: 0.9, a: 0.05, g: 0.5 }, p);
      osc(o, { at: 0.03, type: 'sawtooth', f: [110, 60], dur: 0.6, g: 0.08, filt: ['lowpass', 400] }, p); },
  });
}

// ------------------------------------------------------------------ flight
const near = (P, max) => { // blocks of air below the feet (to max), counting water as ground
  const w = P.world, x = Math.floor(P.x), z = Math.floor(P.z), y0 = Math.floor(P.y);
  for (let d = 0; d <= max; d++) { const s = w.getBlock(x, y0 - d, z); if (VF.SOLID[id(s)] || VF.FLUID[id(s)]) return d; }
  return Infinity;
};
const Wings = {
  // called each gliding tick, after the glider physics and before the move
  glide(P, inp, jumpEdge) {
    const sneakEdge = !!inp.sneak && !P.wingSneak; P.wingSneak = !!inp.sneak;
    if (P.wingFlapCd > 0) P.wingFlapCd--;
    if (P.wingFlapT > 0) P.wingFlapT--;
    if (P.wingDiveRecent > 0) P.wingDiveRecent--;
    const sp = Math.hypot(P.vx, P.vy, P.vz);
    // ---- the second tap: flare (near the ground, during/just after a dive or when fast); otherwise a tap starts a dive
    if (sneakEdge && !(P.wingFlareT > 0)) {
      if ((P.wingDive || P.wingDiveRecent > 0 || sp > 1.2) && near(P, FLARE_NEAR) <= FLARE_NEAR) {
        P.wingFlareT = FLARE_TICKS; P.wingDive = false; P.wingDiveRecent = 0;
        VF.sfx('wing_flare', P.x, P.y + 1, P.z, 0.9);
        if (P.ents) P.ents.puff(P.x, P.y + 1, P.z, 10, [0.9, 0.9, 0.95], 2, 0.1);
      } else if (!P.wingDive) { P.wingDive = true; VF.sfx('wing_tuck', P.x, P.y + 1, P.z, 0.7); }
    }
    if (P.wingDive && !inp.sneak) { P.wingDive = false; P.wingDiveRecent = 30; } // let go: the dive ends (a tap soon after flares)
    // ---- flare: shed speed fast, sink gently, no fall damage
    if (P.wingFlareT > 0) {
      P.wingFlareT--;
      P.vx *= FLARE_DRAG; P.vz *= FLARE_DRAG;
      P.vy = P.vy < -0.15 ? P.vy * 0.65 : Math.max(P.vy * FLARE_DRAG, -0.15);
      P.fallDistance = 0;
      return;
    }
    // ---- falcon dive: wings tucked, the pull of a stoop, almost no drag
    if (P.wingDive) {
      P.vy -= DIVE_PULL; P.vx /= 0.99; P.vz /= 0.99;
      // steep: the flight path is steered to at least DIVE_ANGLE below level (steeper if you look further down)
      const [lx, ly, lz] = P.lookDir(), hl = Math.hypot(lx, lz) || 1, s0 = Math.hypot(P.vx, P.vy, P.vz);
      const down = Math.max(Math.sin(DIVE_ANGLE), -ly), across = Math.sqrt(1 - down * down);
      P.vx += (lx / hl * across * s0 - P.vx) * 0.15; P.vy += (-down * s0 - P.vy) * 0.15; P.vz += (lz / hl * across * s0 - P.vz) * 0.15;
      const s = Math.hypot(P.vx, P.vy, P.vz);
      if (s > DIVE_MAX) { const k = DIVE_MAX / s; P.vx *= k; P.vy *= k; P.vz *= k; }
      if (P.ents && s > 1.5 && P.age % 2 === 0) P.ents.effectParticle(P.x - P.vx * 0.5, P.y + 1 - P.vy * 0.5, P.z - P.vz * 0.5, [0.85, 0.88, 0.95]);
      if (P.age % 10 === 0) VF.sfx('wing_dive', P.x, P.y + 1, P.z, Math.min(1, 0.2 + s * 0.25), 0.7 + Math.min(0.8, s * 0.2));
    }
    // ---- wing flap: a beat upward (and a little forward)
    if (jumpEdge && P.glideT > 4 && !(P.wingFlapCd > 0) && !P.wingDive) {
      const st = P.inv.armor[1], d = st && VF.ITEMS[st.id];
      if (!P.creative) {
        if (P.food > 6) P.exhaust(FLAP_HUNGER);
        else if (d && d.durability) { // hungry: the wings take the strain (they never break: they stop at 1 left)
          if ((st.damage || 0) >= d.durability - 1 - FLAP_WEAR) return;
          P.damageItem(st, FLAP_WEAR); st.damage = Math.min(st.damage, d.durability - 1);
        }
      }
      const [lx, , lz] = P.lookDir(), hl = Math.hypot(lx, lz) || 1;
      P.vy = Math.max(P.vy, 0) * 0.5 + FLAP_UP;
      P.vx += lx / hl * 0.15; P.vz += lz / hl * 0.15;
      P.wingFlapCd = FLAP_CD; P.wingFlapT = 8; P.fallDistance = 0;
      VF.sfx('wing_flap', P.x, P.y + 1, P.z, 0.8, 0.9 + Math.random() * 0.15);
      if (P.ents) P.ents.puff(P.x, P.y + 0.6, P.z, 5, [0.9, 0.9, 0.95], 1.5, 0.08);
    }
  },
  // third-person wing pose (view.js): spread 0 = folded .. 1 = gliding, tilt = extra sweep (back +, forward -)
  pose(P, a) {
    if (!P.gliding) { P.wingDive = false; P.wingFlareT = 0; P.wingFlapT = 0; return { spread: 0, tilt: 0 }; }
    if (P.wingFlareT > 0) return { spread: 1.35, tilt: -0.55 };
    if (P.wingDive) return { spread: 0.2, tilt: 0.7 };
    if (P.wingFlapT > 0) { const t = (8 - P.wingFlapT + a) / 8; return { spread: 1 + 0.45 * Math.sin(t * Math.PI * 2), tilt: -0.25 * Math.sin(t * Math.PI) }; }
    return { spread: 1, tilt: 0 };
  },
};
VF.Wings = Wings;

// ------------------------------------------------------------------ membranes: 10-16 per dragon kill (was 2-4 until 2026-12-14), and star city loot
if (VF.Starreach && VF.Starreach.dragonDied) {
  const died = VF.Starreach.dragonDied;
  VF.Starreach.dragonDied = function (w, em, m) {
    died.call(this, w, em, m);
    if (w.dim !== 'starreach' || VF.ITEMS[VF.I.dragon_wing_membrane].hidden) return;
    const x = m ? m.x : 0.5, y = m ? m.y : 80, z = m ? m.z : 0.5, n = 10 + Math.floor(Math.random() * 7);
    for (let left = n; left > 0;) { const k = Math.min(left, 2 + Math.floor(Math.random() * 3)); left -= k; em.spawnItem(x, y, z, VF.makeStack('dragon_wing_membrane', k), [(Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4]); } // a few small stacks
  };
}
for (const t of ['star_city_treasure', 'star_ship_glider']) if (VF.LOOT && VF.LOOT[t]) (VF.LOOT[t].extra = VF.LOOT[t].extra || []).push(['dragon_wing_membrane', 0.35, 1, 2]);
})(globalThis.VF = globalThis.VF || {});
