// Voxel Frontier - the Sere's own mobs (2026-12-16): original designs that only live in the Sere.
//   serecaller     summoner: keeps its distance and calls up grainlings out of the sand
//   grainling      the serecaller's minion: a small sand imp that crumbles after a while or when its caller dies
//   dunemaw        burrowing ambusher: waits unseen under soft ground, tunnels toward footsteps, erupts under its prey
//   glassback      shielding brute: a fused-glass shield turns frontal hits and projectiles; an axe cracks it for 5 s
//   mirage_weaver  ranged caster: fires homing glimmer bolts and blinks away when you close in or hurt it
//   hourward       mini-boss: guards the sunken vault (a Sere-only structure); its vault key opens the vault
// Tiles are named 'seremob_*' (not 'mob_*'), so sere.js neither regrades them nor adds crystal shards (def.sereNative).
(function (VF) {
'use strict';
if (!VF.MobKit) return; // (needs mobs.js: the Node world tests run without it)
const T = VF.Textures, { noisy, mul, mix, rect, egg } = T.paint, add = T.add;
const { part, legs4, headRot, rnd, clamp, yawTo, TAU, id, isPlayer, living, findFloor, spaceFree, darkEnough } = VF.MobKit;
const def = VF.defineMob, B = VF.B, E = () => VF.Effects;
const SAND = [0.86, 0.72, 0.48], AMBER = [1, 0.78, 0.4], TEAL = [0.45, 0.95, 0.88];

// ================================================================== textures
// soft top-lit gradient like the other mob skins; glow() pixels are drawn after it so they stay bright
const shade = p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = p.get(x, y); if (c[3] === 255) p.set(x, y, mul(c, 1.07 - y * 0.012)); } };
const S = (name, base, fn, glow, amt = 0.07, blot = 0.1) => add(name, p => { noisy(base, amt, blot)(p); if (fn) fn(p); shade(p); if (glow) glow(p); });
const specks = (p, col, n) => { for (let i = 0; i < n; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), col); };
const px = (p, list, c) => { for (const [x, y] of list) p.set(x, y, c); };

// serecaller: deep plum robe with amber hems, a shadowed hood with two teal eyes, an hourglass worn on the chest
S('seremob_caller_robe', [86, 48, 84], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x += 5) p.set(x, y, [62, 32, 62]); rect(p, 0, 14, 15, 15, [214, 150, 70]); specks(p, [200, 170, 120], 6); });
S('seremob_caller_hood', [68, 36, 68], p => specks(p, [96, 56, 92], 10));
S('seremob_caller_face', [68, 36, 68], p => rect(p, 3, 3, 12, 14, [20, 12, 24]), p => { px(p, [[5, 8], [6, 8], [9, 8], [10, 8]], [90, 240, 220]); px(p, [[5, 9], [10, 9]], [40, 140, 130]); });
S('seremob_caller_chest', [86, 48, 84], p => { rect(p, 7, 0, 8, 15, [214, 150, 70]); rect(p, 0, 14, 15, 15, [214, 150, 70]); }, p => {
  rect(p, 4, 3, 11, 3, [200, 150, 60]); rect(p, 4, 12, 11, 12, [200, 150, 60]);
  for (let y = 4; y <= 11; y++) { const w = y < 8 ? 11 - y : y - 4; rect(p, 7 - Math.min(3, w >> 1), y, 8 + Math.min(3, w >> 1), y, y < 6 || y > 8 ? [250, 214, 130] : [220, 236, 240]); }
  p.set(7, 8, [250, 214, 130]); p.set(8, 7, [250, 214, 130]);
});
S('seremob_caller_hand', [196, 164, 144], null);
// grainling: packed sand with darker grains and two ember eyes
S('seremob_grain', [212, 178, 118], p => { specks(p, [170, 130, 80], 22); specks(p, [240, 216, 160], 14); });
S('seremob_grain_face', [212, 178, 118], p => { specks(p, [170, 130, 80], 14); rect(p, 5, 11, 10, 11, [110, 70, 40]); }, p => { rect(p, 3, 6, 5, 7, [255, 190, 80]); rect(p, 10, 6, 12, 7, [255, 190, 80]); p.set(3, 6, [255, 240, 200]); p.set(10, 6, [255, 240, 200]); });
// dunemaw: banded rust-ochre carapace, a pale belly, a round maw ringed with teeth
S('seremob_maw_shell', [150, 92, 60], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { if (y % 4 === 0) p.set(x, y, [96, 56, 38]); else if (y % 4 === 1) p.set(x, y, [192, 128, 86]); } specks(p, [120, 70, 48], 10); });
S('seremob_maw_belly', [210, 172, 132], p => { for (let y = 2; y < 16; y += 4) rect(p, 0, y, 15, y, [176, 138, 100]); });
S('seremob_maw_mouth', [150, 92, 60], p => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d < 5) p.set(x, y, d < 2 ? [150, 60, 34] : [40, 16, 20]);
    else if (d < 6.2) p.set(x, y, (Math.atan2(y - 7.5, x - 7.5) * 4 / Math.PI + 8) % 2 < 1 ? [238, 226, 200] : [60, 26, 26]);
  }
});
S('seremob_maw_fang', [232, 216, 182], p => rect(p, 0, 12, 15, 15, [150, 110, 80]));
S('seremob_maw_leg', [118, 68, 46], p => rect(p, 0, 13, 15, 15, [70, 40, 28]));
// glassback: dull plum-grey hide, rust plates, a brow over ember eyes, tusks; a shield of fused teal glass in an amber frame
S('seremob_brute_hide', [104, 86, 100], p => specks(p, [84, 66, 82], 18));
S('seremob_brute_leg', [88, 72, 86], p => rect(p, 0, 13, 15, 15, [60, 48, 58]));
S('seremob_brute_plate', [150, 84, 56], p => { rect(p, 0, 0, 15, 0, [196, 124, 84]); rect(p, 0, 0, 0, 15, [186, 114, 76]); rect(p, 0, 15, 15, 15, [96, 50, 34]); rect(p, 15, 0, 15, 15, [100, 54, 36]); px(p, [[3, 3], [12, 3], [3, 12], [12, 12]], [220, 180, 120]); });
S('seremob_brute_face', [104, 86, 100], p => { rect(p, 2, 4, 13, 6, [70, 56, 68]); rect(p, 5, 9, 10, 10, [60, 44, 56]); px(p, [[4, 11], [4, 12], [11, 11], [11, 12]], [236, 222, 196]); },
  p => { rect(p, 4, 7, 5, 7, [255, 176, 70]); rect(p, 10, 7, 11, 7, [255, 176, 70]); });
S('seremob_glass_shield', [96, 180, 172], p => {
  for (let i = -16; i < 16; i += 6) for (let k = 0; k < 16; k++) { const x = k, y = k + i; if (y >= 0 && y < 16) p.set(x, y, [170, 232, 222]); }
  rect(p, 0, 0, 15, 0, [196, 140, 64]); rect(p, 0, 15, 15, 15, [196, 140, 64]); rect(p, 0, 0, 0, 15, [196, 140, 64]); rect(p, 15, 0, 15, 15, [196, 140, 64]);
  rect(p, 7, 1, 8, 14, [176, 124, 56]); rect(p, 1, 7, 14, 8, [176, 124, 56]);
}, null, 0.04, 0.05);
S('seremob_glass_edge', [196, 140, 64], null);
S('seremob_brute_club', [168, 150, 188], p => { specks(p, [130, 112, 150], 20); specks(p, [205, 190, 222], 8); });
// mirage weaver: lavender robe shot with teal and gold threads, a polished silver mask with glowing slits
S('seremob_weaver_robe', [150, 140, 190], p => { for (let i = 0; i < 16; i++) { p.set(i, (i * 3) % 16, [120, 210, 200]); p.set(15 - i, (i * 5 + 3) % 16, [230, 196, 110]); } rect(p, 0, 15, 15, 15, [230, 196, 110]); });
S('seremob_weaver_hood', [96, 86, 140], p => specks(p, [120, 110, 170], 10));
S('seremob_weaver_mask', [212, 216, 226], p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, mix([236, 240, 248], [150, 156, 172], (x + y) / 30)); rect(p, 7, 1, 8, 14, [214, 176, 90]); rect(p, 2, 6, 6, 7, [24, 20, 34]); rect(p, 9, 6, 13, 7, [24, 20, 34]); },
  p => { rect(p, 3, 6, 5, 6, [110, 250, 230]); rect(p, 10, 6, 12, 6, [110, 250, 230]); }, 0.02, 0.03);
// hourward: a construct of rose sere bricks; an hourglass core glows in its chest, a T-slit visor in its helm
const bricksOn = p => { for (let x = 0; x < 16; x++) { p.set(x, 0, [70, 40, 46]); p.set(x, 8, [70, 40, 46]); p.set(x, 1, [156, 102, 112]); p.set(x, 9, [156, 102, 112]); } for (let y = 1; y < 8; y++) { p.set(0, y, [70, 40, 46]); p.set(8, y + 8, [70, 40, 46]); } };
S('seremob_ward_stone', [128, 78, 88], p => { bricksOn(p); specks(p, [104, 60, 70], 10); });
S('seremob_ward_core', [128, 78, 88], p => { bricksOn(p); rect(p, 4, 3, 11, 13, [52, 30, 38]); }, p => {
  for (let y = 4; y <= 12; y++) { const w = Math.abs(y - 8); rect(p, 7 - (w >> 1), y, 8 + (w >> 1), y, y > 8 ? [255, 206, 110] : [255, 236, 180]); }
});
S('seremob_ward_face', [128, 78, 88], p => { bricksOn(p); rect(p, 2, 5, 13, 8, [40, 22, 28]); rect(p, 6, 5, 9, 12, [40, 22, 28]); }, p => { rect(p, 3, 6, 12, 7, [90, 240, 220]); rect(p, 7, 6, 8, 11, [90, 240, 220]); });
S('seremob_ward_glow', [255, 200, 100], p => rect(p, 5, 5, 10, 10, [255, 240, 196]), null, 0.03, 0.04);
S('seremob_bolt', [255, 232, 160], p => rect(p, 4, 4, 11, 11, [255, 252, 236]), null, 0.03, 0.03);
// the sunken vault's lock: dark plum metal, gold rivets, an hourglass keyhole; open = a lit interior
const vaultBase = p => { noisy([70, 44, 70], 0.06, 0.08)(p); rect(p, 0, 0, 15, 1, [196, 150, 70]); rect(p, 0, 14, 15, 15, [196, 150, 70]); px(p, [[2, 3], [13, 3], [2, 12], [13, 12]], [240, 206, 120]); };
add('sere_vault_side', p => { vaultBase(p); rect(p, 4, 4, 11, 11, [60, 120, 120]); for (let x = 4; x <= 11; x += 2) rect(p, x, 4, x, 11, [40, 30, 44]); });
add('sere_vault_top', p => { vaultBase(p); rect(p, 5, 5, 10, 10, [196, 150, 70]); rect(p, 6, 6, 9, 9, [80, 200, 190]); });
add('sere_vault_front', p => { vaultBase(p); for (let y = 4; y <= 11; y++) { const w = Math.abs(y - 7.5) | 0; rect(p, 7 - (w >> 1), y, 8 + (w >> 1), y, [16, 10, 18]); } rect(p, 4, 3, 11, 3, [214, 170, 80]); rect(p, 4, 12, 11, 12, [214, 170, 80]); });
add('sere_vault_front_open', p => { vaultBase(p); rect(p, 3, 3, 12, 12, [255, 214, 130]); rect(p, 5, 5, 10, 10, [255, 244, 210]); });
// the vault key: a gold key with a teal gem in its bow
add('vault_key', p => {
  p.clear();
  for (let i = 0; i < 9; i++) { p.set(5 + i, 12 - i, [222, 176, 80]); p.set(6 + i, 12 - i, [170, 120, 50]); }
  rect(p, 11, 8, 12, 9, [222, 176, 80]); rect(p, 9, 10, 10, 11, [222, 176, 80]);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 4, y - 12); if (d < 3.6 && d > 1.6) p.set(x, y, [236, 192, 96]); else if (d <= 1.6) p.set(x, y, [90, 230, 210]); }
  p.outline([60, 40, 20]);
});
const rgb = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
for (const [m, a, b] of [['serecaller', 0x56305A, 0xD69646], ['grainling', 0xD4B276, 0x8A5A30], ['dunemaw', 0x965C3C, 0xEEE2C8],
  ['glassback', 0x68566A, 0x60B4AC], ['mirage_weaver', 0x968CBE, 0xD4D8E2], ['hourward', 0x804E58, 0xFFC864]]) add(m + '_spawn_egg', egg(rgb(a), rgb(b)));

// ================================================================== sounds (procedural, like the rest)
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { osc, nz, R } = VF.Sound.synth;
  Object.assign(VF.Sound.recipes, {
    sere_whisper: (o, p) => { nz(o, { filt: 'bandpass', f: [1800, 3200, 1400], q: 2, dur: 0.45, a: 0.12, g: 0.18 }, p); osc(o, { type: 'triangle', f: [330, 290, 350], dur: 0.4, a: 0.1, g: 0.04, vib: [5, 8] }, p); },
    sere_rasp: (o, p) => { nz(o, { filt: 'lowpass', f: [600, 250], dur: 0.5, a: 0.05, g: 0.35 }, p); osc(o, { type: 'sawtooth', f: [70, 55], dur: 0.45, a: 0.05, g: 0.12, filt: ['lowpass', 300] }, p); },
    sere_grind: (o, p) => { for (let i = 0; i < 5; i++) nz(o, { at: i * 0.06, filt: 'bandpass', f: R(300, 700), q: 3, dur: 0.08, g: 0.25 }, p); osc(o, { type: 'sawtooth', f: [60, 48], dur: 0.4, a: 0.05, g: 0.15, filt: ['lowpass', 250] }, p); },
    sere_chime: (o, p) => { [988, 1319, 1568].forEach((f, i) => osc(o, { f, at: i * 0.07, dur: 0.5, a: 0.01, g: 0.08 }, p)); },
    sere_erupt: (o, p) => { nz(o, { filt: 'lowpass', f: [1500, 200], dur: 0.6, a: 0.01, g: 0.6 }, p); osc(o, { f: [90, 40], dur: 0.5, a: 0.01, g: 0.5 }, p); },
    sere_burrow: (o, p) => { nz(o, { filt: 'lowpass', f: [400, 900, 300], dur: 0.7, a: 0.15, g: 0.3 }, p); },
    sere_cast: (o, p) => { nz(o, { filt: 'bandpass', f: [600, 3000], q: 2, dur: 0.8, a: 0.3, g: 0.2 }, p); [523, 659, 784, 1047].forEach((f, i) => osc(o, { type: 'triangle', f, at: i * 0.1, dur: 0.35, a: 0.02, g: 0.06 }, p)); },
    sere_bolt: (o, p) => { osc(o, { type: 'square', f: [1400, 500], dur: 0.18, a: 0.005, g: 0.07, filt: ['lowpass', 2500] }, p); nz(o, { filt: 'highpass', f: 3000, dur: 0.12, g: 0.1 }, p); },
    sere_blink: (o, p) => { osc(o, { f: [300, 1800], dur: 0.25, a: 0.01, g: 0.15 }, p); nz(o, { filt: 'bandpass', f: [4000, 800], q: 3, dur: 0.3, g: 0.15 }, p); },
    sere_slam: (o, p) => { osc(o, { f: [70, 30], dur: 0.7, a: 0.005, g: 0.8 }, p); nz(o, { filt: 'lowpass', f: [900, 120], dur: 0.8, a: 0.01, g: 0.6 }, p); },
    sere_glass: (o, p) => { [2100, 2800, 3500].forEach((f, i) => osc(o, { f: f * R(0.95, 1.05), at: i * 0.02, dur: 0.25, a: 0.002, g: 0.06 }, p)); nz(o, { filt: 'highpass', f: 2500, dur: 0.1, g: 0.15 }, p); },
  });
  Object.assign(VF.Sound.VOICE, { serecaller: ['sere_whisper', 0.8], grainling: ['sere_rasp', 1.8], dunemaw: ['sere_rasp', 0.7], glassback: ['sere_grind', 1],
    mirage_weaver: ['sere_chime', 1], hourward: ['sere_grind', 0.6] });
}
const sfx = (n, m, vol = 1, pitch = 1) => VF.sfx(n, m.x, m.y + m.h * 0.5, m.z, vol, pitch);

// ================================================================== shared helpers
const msg = (P, text) => P && P.events && P.events.push({ type: 'msg', text });
// hit everything around a point (not the source or its own kind's allies): falls off with distance, throws them up and away
function shockwave(m, em, r, dmg, up, slow) {
  const P = em.player, hitOne = e => {
    const dx = e.x - m.x, dz = e.z - m.z, d = Math.hypot(dx, dz);
    if (d > r || Math.abs(e.y - m.y) > 2.5) return;
    const f = 1 - d / (r + 2), l = d || 1;
    if (e === P) { P.lastAttackerName = m.def.display; P.lastAttacker = m; P.hurtFrom = [m.x, m.z]; if (!P.hurt(dmg * f, 'mob') && P.isBlocking()) return; }
    else if (e.hurt(dmg * f, false, dx, dz, 0, null, m) === null) return;
    e.vy = Math.max(e.vy, up); e.vx += dx / l * 0.5 * f; e.vz += dz / l * 0.5 * f;
    if (slow) E().add(e, 'slowness', slow, 1);
  };
  if (P && P.alive && !P.creative) hitOne(P);
  for (const e of em.mobs) if (e !== m && living(e) && !e.def.sereNative) hitOne(e);
}
function dust(em, x, y, z, n, col = SAND, spread = 0.6) { em.puff(x, y, z, n, col, spread, 0.1); }
// a few grainlings rise out of the ground around a caller (serecaller, hourward)
function callGrainlings(m, em, n, T) {
  const w = m.world;
  for (let i = 0; i < n; i++) for (let t = 0; t < 6; t++) {
    const a = Math.random() * TAU, r = 1.5 + Math.random() * 2, x = Math.floor(m.x + Math.cos(a) * r), z = Math.floor(m.z + Math.sin(a) * r);
    const y = findFloor(w, x, z, Math.floor(m.y) - 2);
    if (y === null || Math.abs(y - m.y) > 3) continue;
    const g = em.spawnMob('grainling', x + 0.5, y, z + 0.5, m.yaw);
    if (g) { g.owner = m; g.target = T || m.target; dust(em, x + 0.5, y + 0.2, z + 0.5, 10); }
    break;
  }
}
function crumble(m, em) { dust(em, m.x, m.y + 0.4, m.z, 12); sfx('sere_burrow', m, 0.5, 1.6); m.dead = true; }
function crumbleMinions(m, em) { if (em) for (const e of em.mobs) if (e.type === 'grainling' && e.owner === m && !e.deathTime) e.crumble = rnd(10, 40); }

// ================================================================== serecaller (summoner)
const CALLER_HEAD = { all: 'seremob_caller_hood', front: 'seremob_caller_face' }, CALLER_BODY = { all: 'seremob_caller_robe', front: 'seremob_caller_chest' };
def('serecaller', { hp: 24, w: 0.6, h: 1.95, speed: 0.3, attack: 'melee', damage: 0, follow: 24, avoid: [[['player'], 7, 1.1]], sereNative: true, xp: 10,
  drops: [['glimmer_shard', 1, 3], ['hourglass', 1, 1, null, 0.12, true]] },
  st => {
    const m = st.mob, s = Math.cos(st.limb * 0.6662) * 1.4 * st.amt, up = m.casting > 0, sway = Math.sin(st.age * 0.08) * 0.08;
    const arm = up ? Math.PI - 0.4 + sway : s * 0.5;
    const out = [
      part([-5, 0, -3, 5, 13, 3], 'seremob_caller_robe', [0, 13, 0], [s * 0.08, 0, 0]),
      part([-4, 13, -2, 4, 24, 2], CALLER_BODY),
      part([-7, 13, -2, -4, 24, 2], 'seremob_caller_robe', [-5.5, 23, 0], [arm, 0, 0.1]),
      part([4, 13, -2, 7, 24, 2], 'seremob_caller_robe', [5.5, 23, 0], [up ? arm : -s * 0.5, 0, -0.1]),
      part([-6.5, 11, -1.5, -4.5, 13, 1.5], 'seremob_caller_hand', [-5.5, 23, 0], [arm, 0, 0.1]),
      part([4.5, 11, -1.5, 6.5, 13, 1.5], 'seremob_caller_hand', [5.5, 23, 0], [up ? arm : -s * 0.5, 0, -0.1]),
      part([-4, 24, -4, 4, 32, 4], CALLER_HEAD, [0, 24, 0], headRot(st)),
      part([-2, 32, -1, 2, 35, 3], 'seremob_caller_hood', [0, 24, 0], headRot(st)),
    ];
    if (up) { // a small glowing hourglass turns above its raised hands
      const r = st.age * 0.2, y = 40 + Math.sin(st.age * 0.3);
      out.push(part([-1.5, y, -1.5, 1.5, y + 1.5, 1.5], 'seremob_ward_glow', [0, y, 0], [0, r, 0], null, true),
        part([-1.5, y + 2, -1.5, 1.5, y + 3.5, 1.5], 'seremob_ward_glow', [0, y, 0], [0, r, 0], null, true));
    }
    return out;
  },
  {
    init(m) { m.callCd = 60; m.casting = 0; },
    tick(m, em) {
      if (m.casting > 0 && m.age % 2 === 0) { const a = m.age * 0.5; em.effectParticle(m.x + Math.cos(a) * 1.2, m.y + 0.3 + (30 - m.casting) * 0.08, m.z + Math.sin(a) * 1.2, AMBER); }
    },
    combat(m, T, em, dist, sees) {
      m.fwd = 0; m.side = 0;
      if (m.casting > 0) {
        m.turnTo(yawTo(T.x - m.x, T.z - m.z));
        if (--m.casting === 8) callGrainlings(m, em, 3, T);
        return true;
      }
      if (--m.callCd <= 0 && sees) {
        const n = em.mobs.filter(e => e.type === 'grainling' && e.owner === m && !e.deathTime).length;
        if (n < 6) { m.casting = 30; m.callCd = rnd(200, 260); sfx('sere_cast', m, 1, 0.9); } else m.callCd = 40;
        return true;
      }
      if (dist > 12 || !sees) m.pathTo(T.x, T.y, T.z, 0.9);
      return true;
    },
    die(m, attacker, ents) { crumbleMinions(m, ents); },
  });

// ================================================================== grainling (the summoned minion)
const GRAIN_HEAD = { all: 'seremob_grain', front: 'seremob_grain_face' };
def('grainling', { hp: 6, w: 0.5, h: 0.75, speed: 0.34, damage: 2, follow: 24, cat: 'misc', sereNative: true, xp: 1, chase: 1.2, drops: [] },
  st => {
    const s = Math.cos(st.limb * 0.6662) * 1.4 * st.amt, sw = st.mob.swingT > 0 ? -1.2 : 0;
    return [
      part([-2.5, 0, -1, -0.5, 4, 1], 'seremob_grain', [-1.5, 4, 0], [s, 0, 0]), part([0.5, 0, -1, 2.5, 4, 1], 'seremob_grain', [1.5, 4, 0], [-s, 0, 0]),
      part([-3, 4, -2, 3, 8.5, 2], 'seremob_grain'),
      part([-4.5, 3.5, -1, -3, 8, 1], 'seremob_grain', [-3.5, 8, 0], [-s + sw, 0, 0]), part([3, 3.5, -1, 4.5, 8, 1], 'seremob_grain', [3.5, 8, 0], [s + sw, 0, 0]),
      part([-2.5, 8.5, -2.5, 2.5, 12.5, 2.5], GRAIN_HEAD, [0, 8.5, 0], headRot(st)),
    ];
  },
  {
    init(m, o) { if (!o.restoring && m.life === undefined) m.life = rnd(600, 900); },
    tick(m, em) {
      if ((m.crumble > 0 && --m.crumble === 0) || (m.life !== undefined && --m.life <= 0)) return crumble(m, em);
      if (m.owner) {
        if (!living(m.owner) && m.crumble === undefined) m.crumble = rnd(10, 40);
        else if (m.owner.target && !m.target) m.target = m.owner.target;
      }
      if (m.age % 6 === 0 && Math.hypot(m.x - m.px, m.z - m.pz) > 0.03) em.effectParticle(m.x, m.y + 0.1, m.z, SAND);
    },
  });

// ================================================================== dunemaw (burrowing ambusher)
const SOFT = new Set();
for (const n of ['sand', 'red_sand', 'gravel', 'dirt', 'grass_block', 'coarse_dirt', 'podzol', 'rooted_dirt', 'mud', 'wraith_sand', 'wraith_soil', 'clay', 'snow_block', 'mycelium',
  'sere_sand', 'rust_sand', 'sere_soil', 'dusk_grass', 'sere_gravel', 'sere_clay', 'ashfall_block']) if (B[n] !== undefined) { SOFT.add(B[n]); if (VF.SERE_OF && VF.SERE_OF[B[n]] >= 0) SOFT.add(VF.SERE_OF[B[n]]); }
const softAt = (w, x, y, z) => SOFT.has(id(w.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))));
const onSoft = m => softAt(m.world, m.x, m.y - 0.5, m.z);
const groundCol = m => { const b = VF.BLOCKS[id(m.world.getBlock(Math.floor(m.x), Math.floor(m.y - 0.5), Math.floor(m.z)))]; return b && /rust|red/.test(b.name) ? [0.75, 0.45, 0.3] : /soil|dirt|grass|mud/.test(b.name || '') ? [0.45, 0.3, 0.35] : SAND; };
const SANDY = new Set(['sere_dunes', 'sere_strand', 'ashen_strand', 'rust_canyons', 'wooded_rust_canyons', 'eroded_rust_canyons', 'ember_savanna', 'ember_plateau', 'windworn_savanna']);
const MAW_HEAD = { all: 'seremob_maw_shell', front: 'seremob_maw_mouth', bottom: 'seremob_maw_belly' }, MAW_BODY = { all: 'seremob_maw_shell', bottom: 'seremob_maw_belly' };
def('dunemaw', { hp: 30, w: 1.2, h: 1.0, speed: 0.26, damage: 6, armor: 4, kbRes: 0.5, follow: 20, sereNative: true, xp: 10, attackInterval: 25,
  drops: [['glimmer_shard', 0, 2], ['bone', 0, 2], ['sere_sand', 1, 3]],
  spawnTest(w, x, y, z, bn) { // under soft ground, by day too in the sandy biomes (it hides); elsewhere only in the dark
    return w.isReady(x, z) && SOFT.has(id(w.getBlock(x, y - 1, z))) && spaceFree(w, x, y, z, this) && (SANDY.has(bn) || darkEnough(w, x, y, z));
  } },
  st => {
    const m = st.mob;
    if (m.burrow && m.rise <= 0) return [];
    const dy = -(1 - (m.rise === undefined ? 1 : m.rise)) * 18, o = m.jaw > 0 ? Math.sin(m.jaw / 10 * Math.PI) * 2.5 : m.swingT > 0 ? 1.5 : 0.3;
    const wob = Math.sin(st.age * 0.15) * 0.05, hr = [st.pitch * 0.5 - (m.erupt > 0 ? 0.5 : 0), st.headRel * 0.6, 0];
    const parts = [
      ...legs4(6, -3, 5, 3, 4, 'seremob_maw_leg', st),
      part([-7, 3, -5, 7, 13, 6], MAW_BODY, [0, 8, 0], [0, 0, wob]),
      part([-5, 3, 6, 5, 10, 11], 'seremob_maw_shell', [0, 8, 6], [0.15, Math.sin(st.age * 0.12) * 0.15, 0]),
      part([-3, 4, 11, 3, 8, 15], 'seremob_maw_shell', [0, 8, 6], [0.25, Math.sin(st.age * 0.12) * 0.25, 0]),
      part([-6, 3, -12, 6, 14, -5], MAW_HEAD, [0, 8, -5], hr),
      part([-6 - o, 2, -15, -3 - o, 9, -11], 'seremob_maw_fang', [0, 8, -5], hr), part([3 + o, 2, -15, 6 + o, 9, -11], 'seremob_maw_fang', [0, 8, -5], hr),
      part([-5, 12, -10, 5, 15, 2], 'seremob_maw_shell', [0, 8, -5], hr), // the crest over its head
    ];
    if (dy) for (const p of parts) { p.box = [p.box[0], p.box[1] + dy, p.box[2], p.box[3], p.box[4] + dy, p.box[5]]; if (p.pivot) p.pivot = [p.pivot[0], p.pivot[1] + dy, p.pivot[2]]; }
    return parts;
  },
  {
    init(m, o) { if (!o.restoring) m.burrow = 1; m.rise = m.burrow ? 0 : 1; m.upT = 0; },
    tick(m, em) {
      m.hidden = !!m.burrow;
      if (m.burrow) {
        m.rise = Math.max(0, m.rise - 0.15);
        const moving = Math.hypot(m.x - m.px, m.z - m.pz) > 0.02;
        if (moving ? m.age % 2 === 0 : m.age % 50 === 0) dust(em, m.x, m.y + 0.1, m.z, moving ? 3 : 2, groundCol(m), 0.8); // the only tell
        if (m.age % 40 === 0) m.heal(1);
      } else m.rise = Math.min(1, m.rise + 0.12);
      if (m.jaw > 0) m.jaw--;
      if (m.erupt > 0) m.erupt--;
      if (m.stun > 0) m.stun--;
    },
    hurt(m, amount, magic) { return m.burrow && magic !== 'kill' && magic !== 'void' ? null : amount; }, // safe underground
    ai(m, em) {
      if (m.stun > 0) { m.fwd = 0; m.side = 0; return true; }
      if (!m.burrow) { // surfaced: fights normally, then goes back under when it can
        if (m.upT > 0) m.upT--;
        const T = m.target;
        if (m.upT <= 0 && m.onGround && onSoft(m) && (!T || m.dist(T) > 3.5 || m.hp < m.maxHp * 0.35)) { burrow(m, em); return true; }
        return false;
      }
      m.updateTarget(em);
      let T = m.target;
      if (T && isPlayer(T) && T.sneaking && m.dist(T) > 3) T = null; // it hunts by tremor: sneaking makes none
      if (!T) { m.fwd = 0; m.side = 0; return true; }
      if (m.dist(T) < 2.2 && m.attackCd <= 0) { erupt(m, em); return true; }
      m.moveTo(T.x, T.y, T.z, 1.5);
      if (m.onGround && !onSoft(m)) { surface(m, em); m.upT = rnd(60, 90); m.stun = 30; } // driven out onto hard ground: dazed for a moment
      return true;
    },
    attacked(m) { if (m.burrow) return false; },
  });
function surface(m, em) {
  m.burrow = 0; m.hidden = false; m.erupt = 10; m.jaw = 10;
  dust(em, m.x, m.y + 0.3, m.z, 18, groundCol(m), 1.2);
  sfx('sere_erupt', m, 0.8, 1.1);
}
function erupt(m, em) {
  surface(m, em);
  m.upT = rnd(80, 120); m.attackCd = 20; m.swingT = 6;
  dust(em, m.x, m.y + 0.6, m.z, 20, groundCol(m), 1.6);
  sfx('sere_erupt', m, 1.2, 0.9);
  shockwave(m, em, 2.5, 7, 0.55, 0);
}
function burrow(m, em) {
  m.burrow = 1; m.hidden = true;
  dust(em, m.x, m.y + 0.3, m.z, 16, groundCol(m), 1.2);
  sfx('sere_burrow', m, 0.9, 0.9);
}

// ================================================================== glassback (shielding brute)
const BRUTE_HEAD = { all: 'seremob_brute_hide', front: 'seremob_brute_face' }, SHIELD = { all: 'seremob_glass_edge', front: 'seremob_glass_shield', back: 'seremob_glass_shield' };
def('glassback', { hp: 40, w: 1.0, h: 2.4, speed: 0.22, damage: 9, armor: 6, kbRes: 0.7, kb: 0.9, follow: 24, attackInterval: 30, sereNative: true, xp: 12,
  drops: [['glimmer_shard', 0, 2], ['glass', 0, 2], ['iron_ingot', 0, 1, null, 0.15, true]] },
  st => {
    const m = st.mob, s = Math.cos(st.limb * 0.6662) * 1.4 * st.amt;
    const sw = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) : 0, up = !(m.guardCd > 0 || m.lowT > 0), flash = m.blockT > 0;
    const out = [
      part([-6, 0, -2.5, -1, 13, 2.5], 'seremob_brute_leg', [-3.5, 13, 0], [s * 0.7, 0, 0]), part([1, 0, -2.5, 6, 13, 2.5], 'seremob_brute_leg', [3.5, 13, 0], [-s * 0.7, 0, 0]),
      part([-8, 12, -4, 8, 29, 5], 'seremob_brute_hide', [0, 12, 0], [0.18, 0, 0]),
      part([-9, 26, -5, -3, 31, 4], 'seremob_brute_plate', [0, 12, 0], [0.18, 0, 0]), part([3, 26, -5, 9, 31, 4], 'seremob_brute_plate', [0, 12, 0], [0.18, 0, 0]),
      part([-3.5, 23, -9, 3.5, 30, -3], BRUTE_HEAD, [0, 26, -4], headRot(st)),
      part([8, 10, -2.5, 12, 29, 2.5], 'seremob_brute_hide', [10, 27, 0], [-0.25 + sw * 1.6 - s * 0.3, 0, -0.08]), // club arm
      part([8.5, 0, -2, 11.5, 11, 2], 'seremob_brute_club', [10, 27, 0], [-0.25 + sw * 1.6 - s * 0.3, 0, -0.08]),
      part([7.5, -3, -3.5, 12.5, 4, 3.5], 'seremob_brute_club', [10, 27, 0], [-0.25 + sw * 1.6 - s * 0.3, 0, -0.08]),
    ];
    if (up) out.push( // guard up: the arm forward, the shield across the front
      part([-12, 12, -7, -8, 29, -2], 'seremob_brute_hide', [-10, 27, -4], [0.9, 0, 0]),
      part([-11, 6, -13, 5, 30, -10.5], SHIELD, null, null, flash ? [1.6, 1.6, 1.6] : null));
    else out.push( // lowered (after a swing) or cracked by an axe: hanging at its side
      part([-12, 10, -2.5, -8, 29, 2.5], 'seremob_brute_hide', [-10, 27, 0], [s * 0.3, 0, 0.1]),
      part([-14.5, 4, -8, -12, 28, 8], SHIELD, [-10, 27, 0], [s * 0.3, 0, 0.1], m.guardCd > 0 ? [0.6, 0.6, 0.65] : null));
    return out;
  },
  {
    init(m) { m.guardCd = 0; m.lowT = 0; m.blockT = 0; },
    tick(m) { if (m.guardCd > 0) m.guardCd--; if (m.lowT > 0) m.lowT--; if (m.blockT > 0) m.blockT--; },
    damage(m) { m.lowT = 18; return m.def.damage; }, // swinging opens its guard for a moment
    hurt(m, amount, magic, attacker, proj) {
      if (magic || !attacker || m.guardCd > 0 || m.lowT > 0) return amount;
      const fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw), dx = attacker.x - m.x, dz = attacker.z - m.z, l = Math.hypot(dx, dz) || 1;
      if ((dx * fx + dz * fz) / l < 0.4) return amount; // from the side or behind
      m.blockT = 5; sfx('shield_block', m, 0.9, 0.8); sfx('sere_glass', m, 0.6, 1);
      if (isPlayer(attacker) && !proj) {
        const hd = attacker.inv && attacker.inv.held && VF.ITEMS[attacker.inv.held.id];
        if (hd && hd.tool && hd.tool.type === 'axe') { // an axe cracks the shield: no guard for 5 s
          m.guardCd = 100; sfx('shield_break', m, 1, 0.9);
          m.ents && m.ents.puff(m.x - Math.sin(m.yaw) * 0.8, m.y + 1.2, m.z - Math.cos(m.yaw) * 0.8, 14, [0.55, 0.9, 0.85], 0.8, 0.1);
        } else attacker.knockback && attacker.knockback(0.5, dx, dz);
      }
      if (!m.target && attacker !== m) m.onAttacked(attacker);
      return null;
    },
  });

// ================================================================== mirage weaver (ranged caster that blinks)
const WEAVER_HEAD = { all: 'seremob_weaver_hood', front: 'seremob_weaver_mask' };
def('mirage_weaver', { hp: 20, w: 0.6, h: 1.9, speed: 0.28, attack: 'bolt', damage: 0, follow: 28, sereNative: true, xp: 10,
  ranged: { range: 20, draw: 18, interval: 30, keep: [8, 14], strafe: true },
  drops: [['glimmer_shard', 1, 2], ['warp_pearl', 0, 1, null, 0.25, true]] },
  st => {
    const m = st.mob, bob = Math.sin(st.age * 0.1) * 1.2 + 3, aim = m.draw > 0, a = st.age * 0.08;
    const arm = aim ? Math.PI / 2 + 0.2 : Math.sin(st.age * 0.07) * 0.1, Y = y => y + bob;
    const out = [
      part([-3, Y(0), -2, 3, Y(12), 2], 'seremob_weaver_robe', [0, Y(12), 0], [Math.sin(st.age * 0.09) * 0.12, 0, 0]),
      part([-4, Y(12), -2, 4, Y(24), 2], 'seremob_weaver_robe'),
      part([-6.5, Y(12), -1.5, -4, Y(24), 1.5], 'seremob_weaver_robe', [-5, Y(23), 0], [arm, 0, 0.12]),
      part([4, Y(12), -1.5, 6.5, Y(24), 1.5], 'seremob_weaver_robe', [5, Y(23), 0], [arm, 0, -0.12]),
      part([-3.5, Y(24), -3.5, 3.5, Y(31), 3.5], WEAVER_HEAD, [0, Y(24), 0], headRot(st)),
      part([-4, Y(30), -4, 4, Y(32), 4], 'seremob_weaver_hood', [0, Y(24), 0], headRot(st)),
    ];
    for (let i = 0; i < 3; i++) { // glimmer shards orbiting it
      const t = a + i * TAU / 3, x = Math.cos(t) * 9, z = Math.sin(t) * 9, y = Y(18) + Math.sin(t * 2) * 2;
      out.push(part([x - 0.7, y - 1.5, z - 0.7, x + 0.7, y + 1.5, z + 0.7], 'sere_shard', [x, y, z], [0, t, 0.4], null, true));
    }
    return out;
  },
  {
    init(m) { m.blinkCd = 40; },
    tick(m, em) {
      if (m.blinkCd > 0) m.blinkCd--;
      if (m.age % 5 === 0) em.effectParticle(m.x + (Math.random() - 0.5) * 0.8, m.y + 0.2, m.z + (Math.random() - 0.5) * 0.8, TEAL);
      m.fallDistance = 0;
    },
    hurt(m, amount, magic) { if (!magic && m.blinkCd <= 0) m.blinkNow = true; return amount; },
    combat(m, T, em, dist, sees) {
      if ((m.blinkNow || dist < 4) && m.blinkCd <= 0) {
        m.blinkNow = false;
        if (blink(m, em, T)) { m.blinkCd = 60; m.draw = 0; return true; }
        m.blinkCd = 10;
      }
      m.blinkNow = false;
      return false; // def.ranged -> the bolt (ranged hook)
    },
    ranged(m, T, em) { m.throwAt(em, T, 'glimmer_bolt', 0.9, 4, true, { target: T }); sfx('sere_bolt', m, 0.9, 1); },
  });
// blink to a spot 8-13 blocks from the target with a floor and room
function blink(m, em, T) {
  const w = m.world;
  for (let t = 0; t < 16; t++) {
    const a = Math.random() * TAU, r = 8 + Math.random() * 5, x = Math.floor(T.x + Math.cos(a) * r), z = Math.floor(T.z + Math.sin(a) * r);
    if (!w.isReady(x, z)) continue;
    const y = findFloor(w, x, z, Math.floor(T.y) - 4);
    if (y === null || Math.abs(y - T.y) > 6 || !spaceFree(w, x, y, z, m.def) || VF.FLUID[id(w.getBlock(x, y - 1, z))]) continue;
    em.puff(m.x, m.y + 1, m.z, 14, TEAL, 0.8, 0.1); sfx('sere_blink', m, 0.9, 1);
    m.x = x + 0.5; m.y = y; m.z = z + 0.5; m.vx = m.vy = m.vz = 0; m.savePrev(); m.goal = null; m.path = null;
    em.puff(m.x, m.y + 1, m.z, 14, TEAL, 0.8, 0.1); sfx('sere_blink', m, 0.9, 1.3);
    return true;
  }
  return false;
}
// the glimmer bolt: flies straight, curves gently toward its target for the first 2 s; 5 damage + Slowness I for 2 s
if (VF.THROWN) VF.THROWN.glimmer_bolt = {
  grav: 0, drag: 1, life: 70,
  tick(t, em) {
    t.ownerSafe = true;
    const T = t.opts.target;
    if (T && living(T) && t.age < 40) {
      const sp = Math.hypot(t.vx, t.vy, t.vz), dx = T.x - t.x, dy = T.y + (T.h || 1.8) * 0.5 - t.y, dz = T.z - t.z, l = Math.hypot(dx, dy, dz) || 1;
      t.vx += (dx / l * sp - t.vx) * 0.04; t.vy += (dy / l * sp - t.vy) * 0.04; t.vz += (dz / l * sp - t.vz) * 0.04;
    }
    if (t.age % 2 === 0) em.effectParticle(t.x, t.y, t.z, AMBER);
  },
  render(t, R, x, y, z, a) {
    const uv = VF.Textures.uv('seremob_bolt'), ang = (t.age + a) * 0.5, c = Math.cos(ang), s = Math.sin(ang), r = 0.12;
    R.boxXf(-r, -r, -r, r, r, r, () => uv, null, 15, 15, (px, py, pz) => [x + px * c + pz * s, y + py, z - px * s + pz * c]);
  },
  impact(t, em, e, bh, hit) {
    if (e && e.def && e.def.sereNative) return;
    if (e && hit(5, 'mob') !== false) E().add(e, 'slowness', 40, 0);
    em.puff(t.x, t.y, t.z, 8, AMBER, 0.4, 0.08);
    VF.sfx('sere_glass', t.x, t.y, t.z, 0.5, 1.4);
  },
};

// ================================================================== the hourward (mini-boss of the sunken vault)
const WARD_HEAD = { all: 'seremob_ward_stone', front: 'seremob_ward_face' }, WARD_BODY = { all: 'seremob_ward_stone', front: 'seremob_ward_core' };
def('hourward', { hp: 160, w: 1.6, h: 3.2, speed: 0.2, damage: 12, armor: 8, kbRes: 1, kb: 1.1, follow: 28, attackInterval: 30, sereNative: true, xp: 80,
  despawns: false, fireImmune: true, noFall: true, display: 'The Hourward',
  drops: [['vault_key', 1, 1], ['glimmer_shard', 4, 8], ['diamond', 1, 2, null, undefined, true]] },
  st => {
    const m = st.mob, s = Math.cos(st.limb * 0.6662) * 1.4 * st.amt * 0.6, sw = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) : 0;
    const wind = m.windup > 0 ? Math.min(1, (24 - m.windup) / 12) : 0, dormant = !m.awake;
    const arm = dormant ? 0 : Math.PI * 0.9 * wind + sw * 1.4, glow = dormant ? [0.55, 0.55, 0.6] : null;
    return [
      part([-8, 0, -3.5, -2, 16, 3.5], 'seremob_ward_stone', [-5, 16, 0], [s, 0, 0]), part([2, 0, -3.5, 8, 16, 3.5], 'seremob_ward_stone', [5, 16, 0], [-s, 0, 0]),
      part([-9, 16, -5, 9, 20, 5], 'seremob_ward_stone'),
      part([-11, 20, -6, 11, 40, 6], WARD_BODY),
      part([-3, 25, -6.8, 3, 35, -6], 'seremob_ward_glow', null, null, glow, !dormant), // the hourglass core
      part([-4, 40, -5, 4, 48, 3], WARD_HEAD, [0, 40, -1], headRot(st)),
      part([-16, 34, -6, -10, 42, 6], 'seremob_ward_stone'), part([10, 34, -6, 16, 42, 6], 'seremob_ward_stone'),
      part([-15, 16, -4, -10, 36, 4], 'seremob_ward_stone', [-12.5, 38, 0], [arm - s * 0.5, 0, 0.05]),
      part([-16, 9, -5, -9, 16, 5], 'seremob_ward_stone', [-12.5, 38, 0], [arm - s * 0.5, 0, 0.05]),
      part([10, 16, -4, 15, 36, 4], 'seremob_ward_stone', [12.5, 38, 0], [arm + s * 0.5, 0, -0.05]),
      part([9, 9, -5, 16, 16, 5], 'seremob_ward_stone', [12.5, 38, 0], [arm + s * 0.5, 0, -0.05]),
    ];
  },
  {
    init(m) { m.slamCd = 100; m.callCd = 200; m.boltCd = 80; m.windup = 0; },
    findTarget(m, em) {
      const P = em.player;
      if (P && P.alive && !P.creative && m.dist(P) < (m.awake ? 28 : 12) && (m.awake || m.canSee(P))) return P;
      return null;
    },
    tick(m, em) { if (m.awake && m.age % 3 === 0) em.effectParticle(m.x - Math.sin(m.yaw) * 0.45, m.y + 1.9, m.z - Math.cos(m.yaw) * 0.45, AMBER); },
    hurt(m, amount) { if (!m.awake) wake(m, m.ents); return amount; },
    ai(m, em) {
      const home = m.home;
      if (!m.awake) {
        m.updateTarget(em);
        if (!m.target) { m.fwd = 0; m.side = 0; if (m.age % 20 === 0) m.heal(2); return true; }
        wake(m, em);
      }
      if (home && Math.hypot(m.x - home[0], m.z - home[2]) > 22) { // it won't be drawn far from its vault: walks back, renewal
        m.target = null; m.pathTo(home[0], home[1], home[2], 1.2); if (m.age % 20 === 0) m.heal(2);
        return true;
      }
      if (m.windup > 0) {
        m.fwd = 0; m.side = 0; if (m.target) m.lookAt(m.target);
        if (--m.windup === 0) slam(m, em);
        return true;
      }
      return false;
    },
    combat(m, T, em, dist, sees) {
      const p2 = m.hp < m.maxHp / 2;
      if (--m.slamCd <= 0 && dist < 7 && m.onGround) { m.windup = 24; m.slamCd = p2 ? rnd(90, 130) : rnd(140, 180); sfx('sere_grind', m, 1.2, 0.5); return true; }
      if (p2 && --m.callCd <= 0) { m.callCd = 300; callGrainlings(m, em, 2, T); sfx('sere_cast', m, 1, 0.6); }
      if (--m.boltCd <= 0 && dist > 7 && sees) { // keeps you from fighting it from afar: a fan of three bolts
        m.boltCd = 80;
        for (let i = 0; i < 3; i++) m.throwAt(em, T, 'glimmer_bolt', 0.8, 14, true, { target: i === 1 ? T : null });
        sfx('sere_bolt', m, 1.2, 0.6);
      }
      return false; // melee: 12 damage
    },
    die(m, attacker, ents) {
      crumbleMinions(m, ents);
      if (ents) { dust(ents, m.x, m.y + 1.5, m.z, 40, [0.6, 0.4, 0.45], 2); msg(ents.player, 'The Hourward falls; its vault key drops'); }
      sfx('sere_slam', m, 1.2, 0.7);
    },
  });
function wake(m, em) {
  if (m.awake) return;
  m.awake = 1; m.slamCd = 60;
  sfx('sere_grind', m, 1.5, 0.45); sfx('sere_slam', m, 0.8, 1.2);
  if (em) { dust(em, m.x, m.y + 2, m.z, 30, [0.6, 0.4, 0.45], 1.6); msg(em.player, 'The Hourward stirs'); }
}
function slam(m, em) {
  sfx('sere_slam', m, 1.5, 0.8);
  for (let r = 1; r <= 6; r += 1.25) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + r; em.puff(m.x + Math.cos(a) * r, m.y + 0.2, m.z + Math.sin(a) * r, 2, [0.7, 0.5, 0.5], 0.3, 0.12); }
  shockwave(m, em, 6, 10, 0.65, 60);
}

// ================================================================== saving, the boss bar
VF.MOB_SAVE_KEYS.push('burrow', 'awake');
if (VF.Starreach && VF.Starreach.bossBar) {
  const bossBar0 = VF.Starreach.bossBar;
  VF.Starreach.bossBar = function (game) {
    const r = bossBar0.call(this, game);
    if (r) return r;
    const P = game.player, em = game.ents;
    if (!P || !em) return null;
    for (const m of em.mobs) if (m.type === 'hourward' && m.awake && !m.deathTime && m.dist(P) < 40) return { name: m.def.display, frac: Math.max(0, m.hp / m.maxHp) };
    return null;
  };
}

// ================================================================== spawning: the Sere's biomes get their own lists
const L = VF.SPAWN_LISTS;
if (L) for (const b of VF.BIOMES) {
  if (!b.sere || /sea|shallows|river/.test(b.name) || b.name === 'the_silence') continue;
  const base = L.MONSTER[b.name] || L.MON;
  if (!base.length) continue;
  L.MONSTER[b.name] = [...base, ['serecaller', 12, 1, 1], ['glassback', 20, 1, 2], ['mirage_weaver', 15, 1, 1], ['dunemaw', SANDY.has(b.name) ? 60 : 10, 1, 1]];
}

// ================================================================== the sunken vault (Sere-only structure)
// A stair tunnel leads down 14 blocks into a pillared hall of sere bricks. The hourward stands in the middle; at the far end,
// on a dais between two supply chests, the vault waits for its key. (Built from Frontier blocks; SereGen.finalize turns them
// into their Sere twins.)
function buildVault(gen, b, start, rng) {
  const { Tf, st } = VF.StructKit;
  const rot = rng.nextInt(4), h = gen.height(start.x, start.z);
  if (h < 66) return false; // not under water
  const fy = h - 15;
  const tf0 = new Tf(null, 0, 0, 0, rot);
  const tf = new Tf(b, start.x - tf0.wx(7, 10), fy, start.z - tf0.wz(7, 10), rot);
  const BR = st('stone_bricks'), CR = st('cracked_stone_bricks'), CH = st('chiseled_stone_bricks'), SM = st('smooth_stone'), LAMP = st('glimmer_lamp');
  const brick = () => rng.next() < 0.18 ? CR : BR;
  // the hall: x 0..14, z 0..22, floor y 0, ceiling y 8
  for (let x = 0; x <= 14; x++) for (let z = 0; z <= 22; z++) for (let y = 0; y <= 8; y++) {
    const inner = x > 0 && x < 14 && z > 0 && z < 22;
    if (y === 0) tf.set(x, y, z, inner ? ((x + z) & 1 ? SM : BR) : brick());
    else if (y === 8 || !inner) tf.set(x, y, z, brick());
    else tf.set(x, y, z, 0);
  }
  for (const x of [3, 11]) for (const z of [5, 10, 15]) for (let y = 1; y <= 7; y++) tf.set(x, y, z, CH);
  for (const z of [4, 9, 14, 19]) tf.set(7, 8, z, LAMP);
  for (let i = 0; i < 10; i++) { const x = 1 + rng.nextInt(13), z = 2 + rng.nextInt(14); if (x !== 7 && (x < 3 || x > 11 || (z !== 5 && z !== 10 && z !== 15))) tf.set(x, 1, z, st('sand')); }
  // the dais, the vault and the supply chests
  for (let x = 3; x <= 11; x++) for (let z = 17; z <= 21; z++) tf.set(x, 1, z, (x === 3 || x === 11) && (z === 17 || z === 21) ? CH : BR);
  tf.set(7, 2, 21, st('sere_vault', 0));
  tf.chest(4, 2, 20, 0, 'sere_vault_supply'); tf.chest(10, 2, 20, 0, 'sere_vault_supply');
  tf.set(3, 2, 17, LAMP); tf.set(11, 2, 17, LAMP);
  // the doorway and the stair tunnel (step i: floor at y 14 - i, z -14 + i)
  for (let x = 6; x <= 8; x++) for (let y = 1; y <= 4; y++) tf.set(x, y, 0, 0);
  for (let i = 0; i <= 13; i++) {
    const z = -14 + i, f = 14 - i;
    for (let x = 5; x <= 9; x++) {
      tf.set(x, f, z, BR);
      if (i < 4) tf.fillDown(x, f - 1, z, BR);
      if (x === 5 || x === 9) for (let y = f + 1; y <= f + 4; y++) tf.set(x, y, z, brick());
      else { for (let y = f + 1; y <= f + 3; y++) tf.set(x, y, z, 0); tf.set(x, f + 4, z, brick()); }
    }
  }
  for (let x = 5; x <= 9; x++) { tf.set(x, 14, -15, BR); tf.fillDown(x, 13, -15, BR); tf.clearUp(x, 15, -15, 5); }
  tf.set(5, 19, -14, LAMP); tf.set(9, 19, -14, LAMP); tf.set(7, 18, -14, CH);
  tf.piece(-1, -16, 15, 23);
  b.mobs = [['hourward', tf.wx(7, 12) + 0.5, fy + 1, tf.wz(7, 12) + 0.5]];
  b.tp = [tf.wx(7, -16) + 0.5, fy + 15, tf.wz(7, -16) + 0.5];
  return true;
}
const VAULT_BIOMES = ['plains', 'sunflower_plains', 'forest', 'flower_forest', 'birch_forest', 'dark_forest', 'taiga', 'old_growth_taiga', 'snowy_taiga', 'snowy_plains',
  'savanna', 'savanna_plateau', 'desert', 'badlands', 'wooded_badlands', 'meadow', 'jungle', 'sparse_jungle', 'highwind_hills', 'grove'].filter(n => VF.BI[n] !== undefined);
VF.SERE_TYPES = Object.assign(VF.SERE_TYPES || {}, {
  sere_vault: { spacing: 26, sep: 8, salt: 0x51f7a11, radius: 3, biomes: VAULT_BIOMES, biomeSet: new Set(VAULT_BIOMES.map(n => VF.BI[n])), build: buildVault, display: 'Sunken Vault' },
});
// the hourward is placed once, the first time its chunk is ready (like village sentinels)
if (VF.MobSpawner) {
  const sm0 = VF.MobSpawner.prototype.structureMobs;
  VF.MobSpawner.prototype.structureMobs = function (em, c) {
    sm0.call(this, em, c);
    const w = em.world, mgr = w.dim === 'sere' && w.gen.structs;
    if (!mgr) return;
    for (const s of mgr.startsNear(c.cx, c.cz)) {
      if (s.type !== 'sere_vault') continue;
      const Lay = mgr.layout(s);
      for (const [type, x, y, z] of Lay.mobs || []) if (Math.floor(x / 16) === c.cx && Math.floor(z / 16) === c.cz) {
        const m = em.spawnMob(type, x, y, z, 0, { persistent: true });
        if (m) m.home = [x, y, z];
      }
    }
  };
}

// ================================================================== loot and the vault lock
if (VF.LOOT) Object.assign(VF.LOOT, {
  sere_vault: { rolls: [4, 6], entries: [['diamond', 10, 1, 3], ['emerald', 12, 2, 6], ['glimmer_shard', 15, 4, 10], ['golden_apple', 6, 1, 2], ['enchanted_golden_apple', 1, 1, 1],
    ['enchanted_book', 10, 1, 1, 'random'], ['diamond_sword', 4, 1, 1, { lv: [20, 39] }], ['diamond_pickaxe', 4, 1, 1, { lv: [20, 39] }], ['diamond_chestplate', 3, 1, 1, { lv: [20, 39] }],
    ['blackforge_scrap', 2, 1, 1], ['hourglass', 5, 1, 1], ['experience_bottle', 8, 3, 8], ['gold_block', 3, 1, 1]] },
  sere_vault_supply: { rolls: [3, 6], entries: [['bread', 15, 2, 5], ['glimmer_shard', 12, 1, 4], ['arrow', 10, 4, 12], ['torch', 10, 4, 10], ['iron_ingot', 8, 1, 4], ['gold_ingot', 6, 1, 3],
    ['golden_carrot', 5, 1, 3], ['sere_sand', 6, 4, 12], ['book', 5, 1, 3], ['enchanted_book', 3, 1, 1, 'random'], ['shield', 2, 1, 1]] },
});
const BLOCK_USE = VF.BLOCK_USE || (VF.BLOCK_USE = {});
BLOCK_USE[B.sere_vault] = (P, w, t) => {
  const s = w.getBlock(t.x, t.y, t.z), m = s >>> 10, held = P.inv.held, cx = t.x + 0.5, cy = t.y + 0.5, cz = t.z + 0.5;
  if (m & 4) { VF.sfx('click', cx, cy, cz, 0.5, 0.5); msg(P, 'This vault stands empty'); return true; }
  if (!held || VF.ITEMS[held.id].name !== 'vault_key') { VF.sfx('click', cx, cy, cz, 0.4, 0.6); msg(P, 'The vault needs the key its guardian carries'); return true; }
  if (!P.creative) P.inv.consumeHeld();
  w.setBlock(t.x, t.y, t.z, VF.state(B.sere_vault, (m & 3) | 4));
  const items = VF.rollLoot('sere_vault', VF.hash3(w.seed ^ 0x51f7a, t.x, t.y, t.z)).filter(Boolean);
  const f = m & 3, fx = VF.FACING_DX[f], fz = VF.FACING_DZ[f];
  items.forEach((st, i) => P.ents.later(i * 8 + 10, () => {
    P.ents.spawnItem(cx + fx * 0.7, t.y + 0.7, cz + fz * 0.7, st, [fx * 0.12, 0.15, fz * 0.12]);
    VF.sfx('pop', cx, t.y + 0.7, cz, 0.6, 1.2);
  }));
  VF.sfx('chest_open', cx, cy, cz, 0.8, 0.7); VF.sfx('sere_chime', cx, cy, cz, 0.8, 1);
  return true;
};
})(globalThis.VF = globalThis.VF || {});
