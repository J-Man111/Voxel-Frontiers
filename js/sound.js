// Voxel Frontier - procedural sound effects (WebAudio synthesis; no audio files).
// VF.Sound.play(name, x, y, z, vol, pitch): positional when x is given (distance falloff + stereo pan), otherwise played as-is.
// VF.Sound.block(kind, blockId, x, y, z): break / place / step / hit sounds by block material.
// VF.Sound.mob(mob, kind): ambient / hurt / death voice for a mob type.
// Every call is a no-op until init() runs after a user gesture (browsers block audio before that), and in Node.
(function (VF) {
'use strict';

let ctx = null, master = null, noiseBuf = null, active = 0;
let volume = 1;
const L = { x: 0, y: 0, z: 0, yaw: 0 }; // listener (camera)
const MAX_VOICES = 48, RANGE = 16;

function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor(); // keeps explosions and crowds from clipping
  master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function setVolume(v) { volume = v; if (master) master.gain.value = v; }
function listener(cam) { L.x = cam.x; L.y = cam.y; L.z = cam.z; L.yaw = cam.yaw; }

// ---------------------------------------------------------------- synth primitives
// env: 0 -> g over a seconds, then exponential decay to silence at t0 + dur
function env(g, t0, a, dur, peak) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}
// frequency path: number, or array of points spread evenly over the duration
function path(param, f, t0, dur) {
  if (typeof f === 'number') { param.setValueAtTime(f, t0); return; }
  param.setValueAtTime(f[0], t0);
  for (let i = 1; i < f.length; i++) param.exponentialRampToValueAtTime(Math.max(1, f[i]), t0 + dur * i / (f.length - 1));
}
// o: { type, f, at (delay), dur, a, g, vib: [rate, depth], trem: [rate, depth], filt: [type, freq, q] }
function osc(out, o, p) {
  const t0 = ctx.currentTime + (o.at || 0), dur = o.dur || 0.2;
  const s = ctx.createOscillator(); s.type = o.type || 'sine';
  path(s.frequency, typeof o.f === 'number' ? o.f * p : o.f.map(v => v * p), t0, dur);
  const g = ctx.createGain(); env(g, t0, o.a || 0.005, dur, o.g || 0.3);
  let node = s;
  if (o.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1] * p; l.connect(lg); lg.connect(s.frequency); l.start(t0); l.stop(t0 + dur + 0.05); }
  if (o.filt) { const f = ctx.createBiquadFilter(); f.type = o.filt[0]; f.frequency.value = o.filt[1] * p; f.Q.value = o.filt[2] || 1; node.connect(f); node = f; }
  if (o.trem) {
    const tg = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
    tg.gain.value = 1 - o.trem[1]; l.frequency.value = o.trem[0]; lg.gain.value = o.trem[1]; l.connect(lg); lg.connect(tg.gain); l.start(t0); l.stop(t0 + dur + 0.05);
    node.connect(tg); node = tg;
  }
  node.connect(g); g.connect(out);
  s.start(t0); s.stop(t0 + dur + 0.05);
  return s;
}
// o: { at, dur, a, g, filt: type, f (number or path), q }
function nz(out, o, p) {
  const t0 = ctx.currentTime + (o.at || 0), dur = o.dur || 0.1;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const off = Math.random() * 1.5;
  const f = ctx.createBiquadFilter(); f.type = o.filt || 'bandpass'; f.Q.value = o.q || 1;
  path(f.frequency, typeof o.f === 'number' ? o.f * p : o.f.map(v => v * p), t0, dur);
  const g = ctx.createGain(); env(g, t0, o.a || 0.003, dur, o.g || 0.3);
  s.connect(f); f.connect(g); g.connect(out);
  s.start(t0, off); s.stop(t0 + dur + 0.05);
  return s;
}
const R = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- block materials
// each: [base filter freq, q, filter type, grains, length, tone (thump) freq]
const MAT = {
  stone:  { f: 1500, q: 1.2, t: 'bandpass', n: 1, d: 0.07, tone: 160 },
  wood:   { f: 650,  q: 2.5, t: 'bandpass', n: 1, d: 0.08, tone: 190, tt: 'triangle' },
  gravel: { f: 1100, q: 0.8, t: 'lowpass',  n: 3, d: 0.05 },
  dirt:   { f: 900,  q: 0.8, t: 'lowpass',  n: 2, d: 0.06 },
  grass:  { f: 3200, q: 0.7, t: 'bandpass', n: 2, d: 0.07 },
  sand:   { f: 4200, q: 0.5, t: 'bandpass', n: 3, d: 0.06 },
  snow:   { f: 2200, q: 0.6, t: 'lowpass',  n: 2, d: 0.08 },
  cloth:  { f: 700,  q: 0.7, t: 'lowpass',  n: 1, d: 0.09 },
  glass:  { f: 2600, q: 1.5, t: 'bandpass', n: 1, d: 0.06, tone: 1900 },
  metal:  { f: 2400, q: 3,   t: 'bandpass', n: 1, d: 0.1, tone: 700, tt: 'square' },
  plant:  { f: 3600, q: 0.6, t: 'highpass', n: 2, d: 0.05 },
};
function matOf(b) {
  if (!b) return MAT.stone;
  if (b.sound) return MAT[b.sound] || MAT.stone;
  const n = b.name;
  if (n.includes('glass') || n === 'ice' || n.includes('_ice')) return MAT.glass;
  if (n.includes('wool') || n.includes('carpet') || n.includes('_bed')) return MAT.cloth;
  if (n.includes('snow') || n === 'powder_snow') return MAT.snow;
  if (n.includes('sand') && !n.includes('stone')) return MAT.sand;
  if (n === 'gravel') return MAT.gravel;
  if (n === 'grass_block' || n === 'mycelium' || n === 'podzol' || b.isLeaves || n === 'hay_block' || n.includes('moss')) return MAT.grass;
  if (b.model === 'cross' || b.crop || n === 'vine' || n.includes('sapling')) return MAT.plant;
  if (n.includes('iron') || n.includes('gold_block') || n === 'rail' || n.includes('anvil') || n === 'bucket') return MAT.metal;
  if (b.tool === 'axe') return MAT.wood;
  if (b.tool === 'shovel') return MAT.dirt;
  return MAT.stone;
}
// kind: break (loud), place, step (quiet), hit (mining tick), fall
function blockRecipe(out, m, kind, p) {
  const k = { break: [1.6, 0.55], place: [1.1, 0.45], step: [0.8, 0.16], hit: [0.6, 0.18], fall: [1.3, 0.5] }[kind] || [1, 0.3];
  const len = m.d * k[0], g = k[1];
  for (let i = 0; i < m.n + (kind === 'break' ? 1 : 0); i++)
    nz(out, { at: i * len * 0.7 + R(0, 0.015), dur: len, filt: m.t, f: m.f * R(0.85, 1.15), q: m.q, g: g * R(0.7, 1) }, p);
  if (m.tone && kind !== 'step') osc(out, { type: m.tt || 'sine', f: [m.tone, m.tone * 0.7], dur: len * 1.2, g: g * 0.5 }, p);
  if (m === MAT.glass && kind === 'break') for (let i = 0; i < 5; i++) osc(out, { f: R(2000, 5000), at: R(0, 0.12), dur: R(0.1, 0.3), g: 0.12 }, p);
}

// ---------------------------------------------------------------- sound recipes
const S = {
  hurt:     (o, p) => { osc(o, { type: 'triangle', f: [330, 170], dur: 0.2, g: 0.45, filt: ['lowpass', 1400] }, p); nz(o, { f: 600, q: 2, dur: 0.08, g: 0.2 }, p); },
  hit:      (o, p) => { nz(o, { f: 450, q: 1.5, dur: 0.1, g: 0.5 }, p); osc(o, { f: [140, 60], dur: 0.12, g: 0.4 }, p); },
  weak:     (o, p) => { nz(o, { f: 500, q: 1, dur: 0.07, g: 0.25 }, p); },
  crit:     (o, p) => { S.hit(o, p); nz(o, { filt: 'highpass', f: 3500, dur: 0.12, g: 0.35 }, p); },
  sweep:    (o, p) => { nz(o, { f: [700, 3200], q: 2, dur: 0.25, a: 0.05, g: 0.4 }, p); },
  knockback:(o, p) => { S.hit(o, p); nz(o, { f: [300, 900], q: 1, dur: 0.2, g: 0.3 }, p); },
  explode:  (o, p) => { nz(o, { filt: 'lowpass', f: [500, 60], dur: 1.6, g: 1.2 }, p); osc(o, { f: [70, 25], dur: 1.0, g: 0.8 }, p); nz(o, { filt: 'highpass', f: 2000, dur: 0.3, g: 0.3 }, p); },
  bow:      (o, p) => { osc(o, { type: 'sawtooth', f: [260, 200], dur: 0.25, g: 0.25, filt: ['lowpass', 900] }, p); nz(o, { f: [800, 2000], q: 1.5, dur: 0.2, g: 0.2 }, p); },
  arrow_hit:(o, p) => { nz(o, { f: 1500, q: 2, dur: 0.05, g: 0.35 }, p); osc(o, { type: 'triangle', f: [320, 200], dur: 0.08, g: 0.2 }, p); },
  pop:      (o, p) => { osc(o, { f: [500, 1100], dur: 0.07, g: 0.2 }, p); },
  eat:      (o, p) => { nz(o, { f: R(900, 1500), q: 2, dur: 0.07, g: 0.3 }, p); nz(o, { at: 0.05, f: R(900, 1500), q: 2, dur: 0.06, g: 0.2 }, p); },
  drink:    (o, p) => { for (let i = 0; i < 2; i++) osc(o, { at: i * 0.07, f: [R(250, 350), R(500, 700)], dur: 0.06, g: 0.15 }, p); },
  burp:     (o, p) => { osc(o, { type: 'sawtooth', f: [130, 95], dur: 0.35, g: 0.3, filt: ['lowpass', 500], vib: [20, 8] }, p); },
  splash:   (o, p) => { nz(o, { filt: 'lowpass', f: [2200, 400], dur: 0.6, g: 0.6 }, p); for (let i = 0; i < 6; i++) osc(o, { at: R(0.05, 0.4), f: [R(300, 600), R(700, 1200)], dur: 0.05, g: 0.08 }, p); },
  swim:     (o, p) => { nz(o, { filt: 'lowpass', f: [1100, 500], dur: 0.3, a: 0.05, g: 0.18 }, p); },
  bubble:   (o, p) => { osc(o, { f: [R(300, 500), R(800, 1200)], dur: 0.06, g: 0.12 }, p); },
  bucket_fill:  (o, p) => { S.swim(o, p); osc(o, { type: 'triangle', f: [500, 380], dur: 0.15, g: 0.15 }, p); },
  bucket_empty: (o, p) => { S.splash(o, p * 1.2); },
  lava:     (o, p) => { nz(o, { filt: 'lowpass', f: 300, dur: 0.15, g: 0.3 }, p); osc(o, { f: [200, 90], dur: 0.1, g: 0.2 }, p); },
  fizz:     (o, p) => { nz(o, { filt: 'highpass', f: 4000, dur: 0.5, a: 0.02, g: 0.35 }, p); },
  door:     (o, p) => { osc(o, { type: 'triangle', f: [150, 110], dur: 0.15, g: 0.4 }, p); nz(o, { f: 500, q: 2, dur: 0.12, g: 0.3 }, p); osc(o, { type: 'sawtooth', f: [180, 260], at: 0.02, dur: 0.18, g: 0.06, filt: ['bandpass', 600, 4] }, p); },
  door_close: (o, p) => { osc(o, { type: 'triangle', f: [120, 70], dur: 0.15, g: 0.5 }, p); nz(o, { f: 350, q: 1.5, dur: 0.12, g: 0.35 }, p); },
  chest_open: (o, p) => { osc(o, { type: 'sawtooth', f: [170, 240, 200], dur: 0.45, g: 0.12, filt: ['bandpass', 650, 5], vib: [14, 10] }, p); osc(o, { type: 'triangle', f: 120, at: 0.35, dur: 0.1, g: 0.2 }, p); },
  chest_close: (o, p) => { osc(o, { type: 'triangle', f: [130, 80], dur: 0.12, g: 0.4 }, p); nz(o, { f: 400, q: 1.5, dur: 0.1, g: 0.3 }, p); },
  fuse:     (o, p) => { nz(o, { filt: 'highpass', f: 3000, dur: 1.5, a: 1.2, g: 0.35 }, p); },
  click:    (o, p) => { osc(o, { type: 'square', f: 900, dur: 0.025, g: 0.06 }, p); },
  throw:    (o, p) => { nz(o, { f: [500, 1600], q: 1.5, dur: 0.2, a: 0.04, g: 0.25 }, p); },
  teleport: (o, p) => { osc(o, { f: [300, 900, 200], dur: 0.45, g: 0.25, vib: [30, 60] }, p); nz(o, { f: [2000, 600], q: 2, dur: 0.4, g: 0.12 }, p); },
  totem:    (o, p) => { [523, 659, 784, 1047, 1319].forEach((f, i) => osc(o, { f, at: i * 0.07, dur: 0.6, g: 0.2 }, p)); nz(o, { filt: 'highpass', f: 5000, dur: 0.8, g: 0.15 }, p); },
  levelup:  (o, p) => { [392, 523, 659].forEach((f, i) => osc(o, { type: 'triangle', f, at: i * 0.09, dur: 0.3, g: 0.2 }, p)); },
  break_item: (o, p) => { nz(o, { f: 2500, q: 3, dur: 0.1, g: 0.4 }, p); osc(o, { type: 'square', f: [900, 300], dur: 0.12, g: 0.15 }, p); },
  shear:    (o, p) => { nz(o, { filt: 'highpass', f: 4000, dur: 0.06, g: 0.3 }, p); nz(o, { at: 0.08, filt: 'highpass', f: 4500, dur: 0.06, g: 0.3 }, p); },
  milk:     (o, p) => { S.drink(o, p * 0.8); },
  sonic:    (o, p) => { osc(o, { type: 'sawtooth', f: [120, 40], dur: 1.0, g: 0.7, filt: ['lowpass', 600] }, p); nz(o, { filt: 'lowpass', f: [3000, 200], dur: 0.8, g: 0.6 }, p); },
  fangs:    (o, p) => { nz(o, { f: 800, q: 4, dur: 0.06, g: 0.4 }, p); osc(o, { type: 'square', f: [200, 80], dur: 0.08, g: 0.15 }, p); },
  wind:     (o, p) => { nz(o, { f: [300, 1500, 400], q: 1, dur: 0.6, a: 0.08, g: 0.45 }, p); },
  spit:     (o, p) => { nz(o, { f: 2000, q: 1, dur: 0.08, g: 0.35 }, p); },
  laser:    (o, p) => { osc(o, { type: 'sine', f: [400, 1200], dur: 1.5, a: 1.2, g: 0.15, vib: [8, 20] }, p); },
  glass_break: (o, p) => { blockRecipe(o, MAT.glass, 'break', p); },
  fire:     (o, p) => { nz(o, { filt: 'lowpass', f: 700, dur: 0.9, a: 0.3, g: 0.12 }, p); for (let i = 0; i < 5; i++) nz(o, { at: R(0, 0.8), f: R(1500, 4000), q: 4, dur: 0.02, g: 0.25 }, p); },
  ignite:   (o, p) => { nz(o, { f: 3500, q: 3, dur: 0.05, g: 0.4 }, p); nz(o, { at: 0.04, filt: 'lowpass', f: [400, 1400], dur: 0.35, a: 0.05, g: 0.3 }, p); },
  charge:   (o, p) => { nz(o, { filt: 'lowpass', f: [300, 1800, 500], dur: 0.5, a: 0.05, g: 0.5 }, p); osc(o, { f: [90, 50], dur: 0.3, g: 0.3 }, p); },
  eye:      (o, p) => { osc(o, { f: [600, 1400], dur: 0.4, g: 0.12, vib: [20, 40] }, p); },
  portal_eye: (o, p) => { [700, 940, 1180].forEach((f, i) => osc(o, { type: 'triangle', f, at: i * 0.05, dur: 0.5, g: 0.15 }, p)); },
  shriek:   (o, p) => { osc(o, { type: 'sawtooth', f: [500, 1800, 900], dur: 2.0, a: 0.3, g: 0.35, filt: ['bandpass', 1500, 2], vib: [7, 120] }, p); nz(o, { filt: 'highpass', f: 2500, dur: 1.8, a: 0.4, g: 0.15 }, p); },
  hush:    (o, p) => { for (let i = 0; i < 4; i++) osc(o, { at: i * 0.08, f: [R(900, 1300), R(500, 700)], dur: 0.08, g: 0.12 }, p); },
  heart:    (o, p) => { osc(o, { f: [900, 1300], dur: 0.12, g: 0.1 }, p); },
  // enchanting, anvils, grindstone, experience, mace, spear, crossbow, trident
  // a camel dash: a heavy push-off thump and a rush of sand
  camel_dash: (o, p) => { osc(o, { f: [120, 55], dur: 0.16, g: 0.4 }, p); nz(o, { filt: 'lowpass', f: [700, 250], dur: 0.12, g: 0.4 }, p); nz(o, { at: 0.05, filt: 'bandpass', f: [1800, 900], q: 0.8, dur: 0.35, a: 0.05, g: 0.2 }, p); },
  saddle:   (o, p) => { nz(o, { filt: 'lowpass', f: 900, dur: 0.18, g: 0.35 }, p); osc(o, { type: 'square', f: [600, 900], at: 0.08, dur: 0.05, g: 0.08 }, p); },
  // weather: rain hiss (overlapping 1.4 s grains, replayed every 0.75 s), distant rumble, close lightning crack (all under the 2 s voice limit)
  rain:      (o, p) => { nz(o, { filt: 'bandpass', f: R(2200, 3200), q: 0.4, dur: 1.4, a: 0.45, g: 0.16 }, p); nz(o, { filt: 'lowpass', f: 700, dur: 1.4, a: 0.45, g: 0.08 }, p);
    for (let i = 0; i < 4; i++) nz(o, { at: R(0, 1), f: R(2500, 6000), q: 6, dur: 0.02, g: 0.05 }, p); },
  thunder:   (o, p) => { nz(o, { filt: 'lowpass', f: [300, 90, 60], dur: 1.9, a: 0.08, g: 1.0 }, p * 0.9); osc(o, { f: [55, 32], dur: 1.6, a: 0.1, g: 0.5 }, p);
    for (let i = 0; i < 3; i++) nz(o, { at: R(0.15, 0.9), filt: 'lowpass', f: R(150, 260), dur: 0.8, a: 0.1, g: 0.6 }, p); },
  lightning: (o, p) => { nz(o, { filt: 'highpass', f: 1800, dur: 0.25, g: 0.9 }, p); nz(o, { filt: 'lowpass', f: [3000, 200], dur: 1.2, g: 1.0 }, p); osc(o, { type: 'square', f: [120, 40], dur: 0.4, g: 0.3, filt: ['lowpass', 600] }, p); },
  // the Cinderdeep: fireballs and portals
  fireball:      (o, p) => { nz(o, { filt: 'lowpass', f: [400, 1600, 300], dur: 0.7, a: 0.05, g: 0.6 }, p); osc(o, { f: [120, 50], dur: 0.5, g: 0.3 }, p); },
  flamewisp_shoot:   (o, p) => { nz(o, { filt: 'bandpass', f: [1500, 500], q: 1, dur: 0.3, g: 0.45 }, p); },
  portal_light:  (o, p) => { for (let i = 0; i < 6; i++) osc(o, { type: 'triangle', at: i * 0.05, f: [250 + i * 90, 700 + i * 150], dur: 0.6, g: 0.07, vib: [7, 20] }, p); nz(o, { filt: 'bandpass', f: [500, 2500], q: 1, dur: 0.7, a: 0.1, g: 0.15 }, p); },
  portal_travel: (o, p) => { osc(o, { type: 'sawtooth', f: [80, 360, 55], dur: 1.6, a: 0.3, g: 0.2, filt: ['lowpass', 700], vib: [5, 15] }, p); nz(o, { filt: 'bandpass', f: [300, 2000, 200], q: 0.7, dur: 1.6, a: 0.4, g: 0.25 }, p); },
  // the Starreach (starreach.js). run() stops every sound after 2 s, so the long ones are kept under that and repeated by the caller
  dragon_growl:   (o, p) => { osc(o, { type: 'sawtooth', f: [70, 95, 60], dur: 1.4, a: 0.2, g: 0.45, filt: ['lowpass', 380], vib: [18, 10] }, p); nz(o, { filt: 'lowpass', f: [300, 180], dur: 1.3, a: 0.3, g: 0.3 }, p); },
  dragon_roar:    (o, p) => { osc(o, { type: 'sawtooth', f: [140, 260, 110], dur: 1.8, a: 0.15, g: 0.5, filt: ['lowpass', 900], vib: [25, 20] }, p); osc(o, { type: 'sawtooth', f: [70, 130, 55], dur: 1.8, a: 0.2, g: 0.4, filt: ['lowpass', 500], vib: [22, 12] }, p); nz(o, { filt: 'bandpass', f: [600, 1400, 300], q: 0.6, dur: 1.7, a: 0.2, g: 0.35 }, p); },
  dragon_flap:    (o, p) => { nz(o, { filt: 'lowpass', f: [900, 200], dur: 0.45, a: 0.08, g: 0.55 }, p); nz(o, { at: 0.12, filt: 'lowpass', f: [400, 120], dur: 0.35, a: 0.05, g: 0.35 }, p); },
  dragon_hurt:    (o, p) => { osc(o, { type: 'sawtooth', f: [320, 520, 200], dur: 0.6, a: 0.02, g: 0.4, filt: ['bandpass', 900, 1.5], vib: [30, 30] }, p); nz(o, { filt: 'bandpass', f: 1200, q: 1, dur: 0.4, g: 0.2 }, p); },
  dragon_death:   (o, p) => { osc(o, { type: 'sawtooth', f: [260, 180, 60], dur: 1.9, a: 0.1, g: 0.5, filt: ['lowpass', 800], vib: [12, 25], trem: [9, 0.4] }, p); nz(o, { filt: 'lowpass', f: [800, 120], dur: 1.9, a: 0.2, g: 0.5 }, p); },
  dragon_shoot:   (o, p) => { nz(o, { filt: 'bandpass', f: [400, 1800, 500], q: 0.8, dur: 0.6, a: 0.05, g: 0.45 }, p); osc(o, { type: 'sawtooth', f: [180, 90], dur: 0.5, g: 0.25, filt: ['lowpass', 600] }, p); },
  dragon_fireball:(o, p) => { nz(o, { filt: 'lowpass', f: [1500, 200], dur: 1.0, a: 0.02, g: 0.6 }, p); osc(o, { f: [120, 40], dur: 0.8, g: 0.35 }, p); },
  dragon_breath:  (o, p) => { nz(o, { filt: 'bandpass', f: [300, 900, 400], q: 0.5, dur: 1.8, a: 0.3, g: 0.45 }, p); },
  star_portal_open:(o, p) => { [262, 330, 392, 523].forEach((f, i) => osc(o, { f, at: i * 0.12, dur: 1.2, a: 0.05, g: 0.15, vib: [5, 4] }, p)); nz(o, { filt: 'lowpass', f: [200, 1200, 150], dur: 1.6, a: 0.4, g: 0.25 }, p); },
  shield_block:   (o, p) => { nz(o, { filt: 'lowpass', f: [1400, 300], dur: 0.18, g: 0.5 }, p); osc(o, { type: 'triangle', f: [190, 110], dur: 0.15, g: 0.3 }, p); },
  shield_raise:   (o, p) => { nz(o, { filt: 'bandpass', f: [600, 1200], q: 1, dur: 0.12, g: 0.12 }, p); },
  shield_break:   (o, p) => { nz(o, { filt: 'lowpass', f: [2500, 300], dur: 0.35, g: 0.55 }, p); osc(o, { type: 'square', f: [300, 80], dur: 0.25, g: 0.15, filt: ['lowpass', 900] }, p); },
  firework_launch:(o, p) => { nz(o, { filt: 'bandpass', f: [500, 2500], q: 0.7, dur: 0.7, a: 0.02, g: 0.4 }, p); },
  firework_blast: (o, p) => { nz(o, { filt: 'lowpass', f: [2500, 200], dur: 0.9, g: 0.8 }, p); osc(o, { f: [90, 40], dur: 0.5, g: 0.4 }, p); for (let i = 0; i < 8; i++) nz(o, { at: 0.25 + i * 0.07 + Math.random() * 0.05, filt: 'highpass', f: 3000, dur: 0.04, g: 0.15 }, p); },
  glider:         (o, p) => { nz(o, { filt: 'lowpass', f: [500, 900, 500], dur: 1.6, a: 0.4, g: 0.18 }, p); },
  gateway:        (o, p) => { osc(o, { f: [200, 700, 300], dur: 0.7, a: 0.05, g: 0.2, vib: [12, 40] }, p); nz(o, { filt: 'bandpass', f: [400, 2400, 600], q: 0.7, dur: 0.8, a: 0.1, g: 0.25 }, p); },
  shellguard:        (o, p) => { osc(o, { type: 'triangle', f: [R(420, 520), R(300, 360)], dur: 0.35, a: 0.03, g: 0.18, vib: [14, 20] }, p); },
  shellguard_open:   (o, p) => { nz(o, { filt: 'bandpass', f: [700, 300], q: 2, dur: 0.25, g: 0.25 }, p); osc(o, { type: 'square', f: [150, 220], dur: 0.15, g: 0.06, filt: ['lowpass', 600] }, p); },
  shellguard_shoot:  (o, p) => { osc(o, { f: [500, 1300], dur: 0.25, g: 0.18, vib: [20, 50] }, p); },
  portal_hum:    (o, p) => { osc(o, { type: 'sine', f: [120, 132, 115], dur: 1.2, a: 0.3, g: 0.12, vib: [3, 6] }, p); osc(o, { type: 'triangle', f: [360, 385, 350], dur: 1.2, a: 0.3, g: 0.04, trem: [6, 0.5] }, p); },
  clop:     (o, p) => { nz(o, { filt: 'bandpass', f: 1500, q: 2.5, dur: 0.04, g: 0.3 }, p); osc(o, { type: 'triangle', f: [240, 140], dur: 0.06, g: 0.25 }, p); },
  orb:      (o, p) => { osc(o, { f: [R(1300, 1700), R(1900, 2300)], dur: 0.09, g: 0.12 }, p); },
  enchant:  (o, p) => { for (let i = 0; i < 7; i++) osc(o, { type: 'triangle', f: R(900, 2400), at: i * 0.06 + R(0, 0.03), dur: 0.35, g: 0.08, vib: [9, 15] }, p); nz(o, { filt: 'highpass', f: 5000, dur: 0.6, a: 0.1, g: 0.08 }, p); },
  anvil_use:  (o, p) => { osc(o, { type: 'square', f: 1650, dur: 0.5, g: 0.12, filt: ['bandpass', 1700, 8] }, p); osc(o, { f: 2480, dur: 0.6, g: 0.1 }, p); nz(o, { f: 3000, q: 4, dur: 0.05, g: 0.4 }, p); },
  anvil_land: (o, p) => { S.anvil_use(o, p * 0.8); osc(o, { f: [120, 60], dur: 0.2, g: 0.5 }, p); },
  anvil_break:(o, p) => { S.anvil_land(o, p * 0.7); nz(o, { filt: 'lowpass', f: [1800, 200], dur: 0.5, g: 0.6 }, p); },
  grindstone: (o, p) => { nz(o, { f: [1800, 2600, 1500], q: 3, dur: 0.6, a: 0.05, g: 0.35, trem: [24, 0.6] }, p); },
  mace_smash: (o, p) => { nz(o, { filt: 'lowpass', f: [900, 80], dur: 0.6, g: 1.0 }, p); osc(o, { f: [110, 35], dur: 0.45, g: 0.9 }, p); nz(o, { f: 2200, q: 2, dur: 0.06, g: 0.5 }, p); },
  wind_burst: (o, p) => { S.wind(o, p * 1.3); },
  lunge:      (o, p) => { nz(o, { f: [400, 1800], q: 1.2, dur: 0.25, a: 0.03, g: 0.35 }, p); },
  spear_hit:  (o, p) => { S.hit(o, p * 1.15); nz(o, { f: 2600, q: 5, dur: 0.06, g: 0.3 }, p); },
  crossbow_load:   (o, p) => { osc(o, { type: 'sawtooth', f: [180, 320], dur: 0.35, g: 0.12, filt: ['bandpass', 900, 3] }, p); },
  crossbow_loaded: (o, p) => { osc(o, { type: 'square', f: 700, dur: 0.04, g: 0.15 }, p); nz(o, { f: 2000, q: 3, dur: 0.05, g: 0.35 }, p); },
  crossbow_shoot:  (o, p) => { nz(o, { f: [1200, 3000], q: 2, dur: 0.15, g: 0.4 }, p); osc(o, { type: 'square', f: [400, 150], dur: 0.1, g: 0.2 }, p); },
  trident_throw:  (o, p) => { nz(o, { f: [600, 2400], q: 1.5, dur: 0.3, a: 0.03, g: 0.35 }, p); osc(o, { f: [700, 1100], dur: 0.2, g: 0.08 }, p); },
  trident_hit:    (o, p) => { S.hit(o, p); osc(o, { type: 'triangle', f: [900, 600], dur: 0.25, g: 0.15 }, p); },
  trident_land:   (o, p) => { osc(o, { type: 'triangle', f: [1400, 1100], dur: 0.35, g: 0.15, vib: [30, 20] }, p); nz(o, { f: 1500, q: 3, dur: 0.05, g: 0.3 }, p); },
  trident_return: (o, p) => { osc(o, { f: [500, 1400], dur: 0.5, g: 0.12, vib: [12, 30] }, p); },
  surge:        (o, p) => { nz(o, { filt: 'lowpass', f: [600, 2400, 500], dur: 0.8, a: 0.05, g: 0.6 }, p); osc(o, { f: [200, 600], dur: 0.6, g: 0.15 }, p); },
};

// ---------------------------------------------------------------- mob voices
// recipe(out, p, kind) with kind amb | hurt | death
const V = {
  oink:  (o, p, k) => { if (k === 'amb') for (let i = 0; i < 2; i++) osc(o, { type: 'sawtooth', at: i * 0.17, f: [190, 140], dur: 0.13, g: 0.25, filt: ['bandpass', 800, 2] }, p); else osc(o, { type: 'sawtooth', f: [420, 650, 380], dur: k === 'death' ? 0.5 : 0.22, g: 0.3, filt: ['bandpass', 1200, 2] }, p); },
  moo:   (o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? [115, 125, 95] : [170, 120], dur: k === 'amb' ? 1.0 : k === 'death' ? 0.7 : 0.3, a: 0.08, g: 0.35, filt: ['lowpass', 650], vib: [5, 4] }, p); },
  baa:   (o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? [310, 290] : [380, 300], dur: k === 'amb' ? 0.55 : 0.3, a: 0.03, g: 0.25, filt: ['bandpass', 1300, 2], trem: [22, 0.6] }, p); },
  cluck: (o, p, k) => { const n = k === 'amb' ? 3 : 2; for (let i = 0; i < n; i++) osc(o, { type: 'square', at: i * 0.09, f: k === 'amb' ? [750, 520] : [1100, 800], dur: 0.06, g: 0.15, filt: ['bandpass', 1500, 3] }, p); },
  groan: (o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? [95, 110, 75] : [140, 85], dur: k === 'amb' ? 0.9 : k === 'death' ? 0.8 : 0.3, a: 0.06, g: 0.35, filt: ['lowpass', 450], vib: [3, 6] }, p); nz(o, { filt: 'lowpass', f: 300, dur: 0.4, a: 0.1, g: 0.1 }, p); },
  rattle:(o, p, k) => { const n = k === 'amb' ? 5 : k === 'death' ? 9 : 4; for (let i = 0; i < n; i++) nz(o, { at: i * R(0.04, 0.07), f: R(2000, 3500), q: 5, dur: 0.03, g: 0.3 }, p); },
  hiss:  (o, p, k) => { nz(o, { filt: 'highpass', f: k === 'amb' ? 2500 : 1800, dur: k === 'amb' ? 0.5 : 0.25, a: 0.05, g: 0.25 }, p); },
  spider:(o, p, k) => { nz(o, { f: 3000, q: 1, dur: 0.4, a: 0.05, g: 0.2 }, p); for (let i = 0; i < 3; i++) nz(o, { at: 0.1 + i * 0.06, f: 1800, q: 6, dur: 0.02, g: 0.25 }, p); if (k !== 'amb') osc(o, { type: 'square', f: [700, 400], dur: 0.15, g: 0.08 }, p); },
  squeak:(o, p, k) => { const n = k === 'amb' ? 2 : 1; for (let i = 0; i < n; i++) osc(o, { at: i * 0.1, f: k === 'amb' ? [2000, 2600] : [2600, 1800], dur: 0.07, g: 0.12 }, p); },
  bark:  (o, p, k) => { const n = k === 'amb' ? 2 : 1; for (let i = 0; i < n; i++) osc(o, { type: 'sawtooth', at: i * 0.18, f: k === 'amb' ? [420, 260] : [700, 400], dur: k === 'death' ? 0.5 : 0.11, g: 0.3, filt: ['bandpass', 1000, 1.5] }, p); },
  yip:   (o, p, k) => { osc(o, { type: 'sawtooth', f: [950, 650], dur: k === 'death' ? 0.4 : 0.1, g: 0.2, filt: ['bandpass', 1600, 2] }, p); },
  meow:  (o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? [480, 720, 430] : [800, 1000, 600], dur: k === 'amb' ? 0.45 : 0.2, a: 0.03, g: 0.2, filt: ['bandpass', 1600, 3] }, p); },
  // horse: a shaky whinny (falling pitch, fast 'ha-ha-ha' tremolo, octave-down body) or a fluttering lip snort
  neigh: (o, p, k) => {
    if (k === 'amb' && Math.random() < 0.4) { // snort: a burst of breath, then a 'brrr' lip trill
      nz(o, { filt: 'bandpass', f: [1400, 600], q: 0.8, dur: 0.22, a: 0.01, g: 0.28 }, p);
      for (let i = 0; i < 7; i++) nz(o, { at: 0.2 + i * 0.035, filt: 'lowpass', f: 500, dur: 0.025, g: 0.22 - i * 0.02 }, p);
      return;
    }
    const dur = k === 'amb' ? 1.15 : k === 'death' ? 1.3 : 0.35, f = k === 'hurt' ? [900, 1350, 800] : k === 'death' ? [1050, 700, 260] : [1150, 1000, 520];
    osc(o, { type: 'sawtooth', f, dur, a: 0.02, g: 0.22, filt: ['bandpass', 1800, 1.4], vib: [9, 35], trem: k === 'hurt' ? [20, 0.4] : [13, 0.75] }, p);
    osc(o, { type: 'sawtooth', f: f.map(v => v / 2), dur, a: 0.03, g: 0.12, filt: ['lowpass', 900], vib: [9, 18], trem: [13, 0.6] }, p);
    nz(o, { at: dur * 0.85, filt: 'bandpass', f: 900, q: 0.7, dur: 0.25, g: 0.12 }, p);
  },
  bray:  (o, p, k) => { for (let i = 0; i < 2; i++) osc(o, { type: 'sawtooth', at: i * 0.3, f: i ? [300, 250] : [600, 520], dur: 0.25, g: 0.22, filt: ['bandpass', 1100, 2] }, p); },
  hmm:   (o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? [230, 180, 210] : [300, 200], dur: k === 'amb' ? 0.35 : 0.25, a: 0.03, g: 0.25, filt: ['bandpass', 750, 3] }, p); },
  illager:(o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? [170, 150] : [260, 170], dur: 0.3, a: 0.03, g: 0.25, filt: ['bandpass', 600, 3], vib: [6, 8] }, p); },
  witch: (o, p, k) => { const n = k === 'amb' ? 4 : 2; for (let i = 0; i < n; i++) osc(o, { type: 'sawtooth', at: i * 0.11, f: [520, 430], dur: 0.09, g: 0.18, filt: ['bandpass', 1300, 3] }, p); },
  growl: (o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? [70, 80, 60] : [110, 65], dur: k === 'amb' ? 0.8 : 0.4, a: 0.08, g: 0.45, filt: ['lowpass', 320], vib: [22, 8] }, p); nz(o, { filt: 'lowpass', f: 220, dur: 0.5, a: 0.1, g: 0.2 }, p); },
  blub:  (o, p, k) => { const n = k === 'amb' ? 3 : 2; for (let i = 0; i < n; i++) osc(o, { at: i * 0.08, f: [R(300, 450), R(700, 1000)], dur: 0.06, g: 0.15 }, p); if (k === 'death') nz(o, { filt: 'lowpass', f: 800, dur: 0.3, g: 0.2 }, p); },
  dolphin:(o, p, k) => { for (let i = 0; i < 3; i++) osc(o, { at: i * 0.07, f: [R(1800, 2400), R(2600, 3200)], dur: 0.06, g: 0.12 }, p); },
  buzz:  (o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? 210 : 330, dur: k === 'amb' ? 0.7 : 0.25, a: 0.08, g: 0.12, filt: ['lowpass', 1300], vib: [7, 10] }, p); },
  chime: (o, p, k) => { (k === 'amb' ? [880, 1175, 1320] : [1320, 990]).forEach((f, i) => osc(o, { f, at: i * 0.09, dur: 0.35, g: 0.12 }, p)); },
  clank: (o, p, k) => { osc(o, { type: 'square', f: [160, 120], dur: 0.2, g: 0.25, filt: ['lowpass', 900] }, p); nz(o, { f: 900, q: 3, dur: 0.15, g: 0.3 }, p); if (k === 'death') S.break_item(o, p * 0.5); },
  puff:  (o, p, k) => { nz(o, { filt: 'lowpass', f: 1400, dur: 0.15, g: 0.25 }, p); },
  // the Cinderdeep
  wailer: (o, p, k) => k === 'amb' // eerie, child-like wail; hurt/death: a high scream
    ? osc(o, { type: 'sine', f: [520, 700, 430], dur: 1.6, a: 0.25, g: 0.22, vib: [5, 25], trem: [7, 0.4] }, p)
    : (osc(o, { type: 'sawtooth', f: k === 'death' ? [900, 1300, 300] : [800, 1200, 600], dur: k === 'death' ? 1.4 : 0.6, a: 0.03, g: 0.25, filt: ['bandpass', 1300, 2], vib: [12, 60] }, p),
       nz(o, { filt: 'highpass', f: 2500, dur: 0.5, g: 0.1 }, p)),
  flamewisp: (o, p, k) => { nz(o, { filt: 'bandpass', f: k === 'amb' ? [400, 1400, 500] : [900, 300], q: 0.8, dur: k === 'amb' ? 1.4 : 0.4, a: 0.2, g: 0.35 }, p);
    osc(o, { type: 'sawtooth', f: k === 'amb' ? [80, 95, 70] : [150, 60], dur: k === 'amb' ? 1.2 : 0.35, a: 0.15, g: 0.18, filt: ['lowpass', 400], trem: [9, 0.6] }, p); },
  snoutkin: (o, p, k) => { const n = k === 'amb' ? 3 : 1; for (let i = 0; i < n; i++) osc(o, { type: 'sawtooth', at: i * 0.14, f: k === 'death' ? [210, 90] : [R(170, 230), R(110, 140)], dur: k === 'death' ? 0.6 : 0.12, a: 0.01, g: 0.28, filt: ['lowpass', 900], vib: [30, 12] }, p);
    nz(o, { filt: 'lowpass', f: 600, dur: 0.15, g: 0.15 }, p); },
  tuskbeast: (o, p, k) => { osc(o, { type: 'sawtooth', f: k === 'amb' ? [90, 120, 70] : [150, 70], dur: k === 'amb' ? 0.6 : 0.35, a: 0.03, g: 0.5, filt: ['lowpass', 380], vib: [28, 10] }, p); nz(o, { filt: 'lowpass', f: 300, dur: 0.4, a: 0.05, g: 0.3 }, p); },
  strider: (o, p, k) => { for (let i = 0; i < 3; i++) osc(o, { type: 'triangle', at: i * 0.07, f: [R(500, 700), R(300, 400)], dur: 0.08, g: 0.15, trem: [30, 0.5] }, p); },
  squish:(o, p, k) => { nz(o, { filt: 'lowpass', f: [900, 300], dur: 0.15, g: 0.3 }, p); osc(o, { f: [220, 80], dur: 0.15, g: 0.25 }, p); },
  vwoop: (o, p, k) => { if (k === 'amb') osc(o, { type: 'sawtooth', f: [150, 120, 160], dur: 0.6, a: 0.1, g: 0.18, filt: ['lowpass', 500], vib: [30, 30] }, p); else S.teleport(o, p); },
  screech:(o, p, k) => { osc(o, { type: 'sawtooth', f: [1300, 900, 1100], dur: k === 'amb' ? 0.6 : 0.3, a: 0.05, g: 0.18, filt: ['bandpass', 1800, 2], vib: [15, 40] }, p); },
  whoosh:(o, p, k) => { nz(o, { f: [400, 1600, 500], q: 1.5, dur: 0.5, a: 0.1, g: 0.3 }, p); },
  creak: (o, p, k) => { osc(o, { type: 'sawtooth', f: [90, 110, 80], dur: 0.5, a: 0.05, g: 0.25, filt: ['bandpass', 600, 4], trem: [28, 0.7] }, p); },
  tick:  (o, p, k) => { for (let i = 0; i < 2; i++) nz(o, { at: i * 0.06, f: 3200, q: 6, dur: 0.02, g: 0.25 }, p); },
  ribbit:(o, p, k) => { for (let i = 0; i < 2; i++) osc(o, { type: 'square', at: i * 0.12, f: [260, 220], dur: 0.08, g: 0.15, filt: ['bandpass', 800, 3], trem: [60, 0.8] }, p); },
  hoot:  (o, p, k) => { osc(o, { type: 'triangle', f: k === 'amb' ? [700, 500] : [900, 600], dur: 0.2, g: 0.15 }, p); },
  deepwatcher:(o, p, k) => { V.growl(o, p * 0.7, k); nz(o, { filt: 'lowpass', f: 150, dur: 0.8, a: 0.2, g: 0.3 }, p); },
  gustling:(o, p, k) => { nz(o, { f: [800, 2500, 900], q: 2, dur: 0.6, a: 0.1, g: 0.25 }, p); },
};
// mob type -> [voice, pitch]
const VOICE = {
  pig: ['oink', 1], cow: ['moo', 1], fungal_cow: ['moo', 1.05], sheep: ['baa', 1], goat: ['baa', 0.75], chicken: ['cluck', 1], parrot: ['cluck', 1.4],
  zombie: ['groan', 1], husk: ['groan', 0.85], drowned: ['groan', 0.9], zombie_villager: ['groan', 1.1], zombie_horse: ['groan', 0.7],
  skeleton: ['rattle', 1], stray: ['rattle', 0.9], bogbones: ['rattle', 0.8], skeleton_horse: ['rattle', 0.7],
  sizzler: ['hiss', 1], spider: ['spider', 1], cave_spider: ['spider', 1.3],
  bat: ['squeak', 1.2], rabbit: ['squeak', 0.8], silverfish: ['squeak', 1.5], warpmite: ['squeak', 1.7], tadpole: ['bubble'],
  wolf: ['bark', 1], fox: ['yip', 1], cat: ['meow', 1], ocelot: ['meow', 1.15],
  horse: ['neigh', 1], donkey: ['bray', 1], mule: ['bray', 0.9], camel: ['growl', 1.5], camel_husk: ['growl', 1.1], llama: ['bray', 1.3], trader_llama: ['bray', 1.3],
  villager: ['hmm', 1], wandering_trader: ['hmm', 0.9], marauder: ['illager', 1], hatchetman: ['illager', 0.9], conjurer: ['illager', 1.1], witch: ['witch', 1],
  polar_bear: ['growl', 1], panda: ['growl', 1.4], siegebeast: ['growl', 0.7], snuffler: ['growl', 1.8], deepwatcher: ['deepwatcher', 1],
  cod: ['blub', 1], salmon: ['blub', 0.9], tropical_fish: ['blub', 1.2], pufferfish: ['blub', 0.8], squid: ['blub', 0.6], glow_squid: ['blub', 0.7],
  dolphin: ['dolphin', 1], axolotl: ['squeak', 0.7], turtle: ['blub', 0.5], guardian: ['blub', 0.4], elder_guardian: ['growl', 0.6], frog: ['ribbit', 1],
  bee: ['buzz', 1], fetchling: ['chime', 1], hexling: ['chime', 0.8], iron_sentinel: ['clank', 1], snow_sentinel: ['puff', 1], slime: ['squish', 1],
  wailer: ['wailer', 1], flamewisp: ['flamewisp', 1], snoutkin: ['snoutkin', 1], rotted_snoutkin: ['snoutkin', 0.75], tuskbeast: ['tuskbeast', 1],
  strider: ['strider', 1], lava_slime: ['squish', 0.8], charred_skeleton: ['rattle', 0.75],
  farwalker: ['vwoop', 1], phantom: ['screech', 1], gustling: ['gustling', 1], barkstalker: ['creak', 1], armadillo: ['tick', 1],
  shellguard: ['shellguard', 1],
};
const AMBIENT_SILENT = new Set(['sizzler', 'iron_sentinel', 'snow_sentinel', 'slime', 'cod', 'salmon', 'tropical_fish', 'pufferfish', 'turtle', 'armadillo', 'barkstalker']);

// ---------------------------------------------------------------- playback
function output(x, y, z, vol) {
  const g = ctx.createGain();
  if (x === undefined) { g.gain.value = vol; g.connect(master); return g; }
  const dx = x - L.x, dy = y - L.y, dz = z - L.z, d = Math.hypot(dx, dy, dz);
  const range = RANGE * Math.max(1, vol);
  if (d > range) return null;
  g.gain.value = Math.min(1, vol) * Math.max(0, 1 - d / range);
  // stereo: right vector of the camera is (cos yaw, 0, -sin yaw)
  const pan = d > 0.1 ? (dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw)) / d : 0;
  if (ctx.createStereoPanner) { const sp = ctx.createStereoPanner(); sp.pan.value = pan * 0.8; g.connect(sp); sp.connect(master); }
  else g.connect(master);
  return g;
}
function run(fn, x, y, z, vol, pitch, hold = 2000) {
  if (!ctx || active >= MAX_VOICES || volume <= 0) return;
  const out = output(x, y, z, vol === undefined ? 1 : vol);
  if (!out) return;
  active++;
  setTimeout(() => { active--; out.disconnect(); }, hold);
  try { fn(out); } catch (e) { /* a bad recipe never stops the game */ }
}
// exact: no random pitch (tone blocks and jukebox music)
function play(name, x, y, z, vol, pitch, exact) {
  const r = S[name]; if (!r) return;
  const p = (pitch || 1) * (exact ? 1 : R(0.92, 1.08));
  run(o => r(o, p), x, y, z, vol, p, exact ? 1600 : 2000);
}
function block(kind, blockId, x, y, z) {
  const b = VF.BLOCKS && VF.BLOCKS[blockId & 1023]; if (!b || !b.id) return;
  const m = matOf(b), p = R(0.85, 1.1) * (kind === 'step' ? 1 : 0.9);
  run(o => blockRecipe(o, m, kind, p), x + 0.5, y + 0.5, z + 0.5, kind === 'step' ? 0.6 : 1);
}
function mob(m, kind) {
  if (!ctx) return;
  const v = VOICE[m.type]; if (!v) return;
  if (kind === 'amb' && AMBIENT_SILENT.has(m.type)) return;
  const fn = V[v[0]] || ((o, p) => S[v[0]] && S[v[0]](o, p));
  const p = (v[1] || 1) * (m.baby ? 1.45 : 1) * (m.size ? 1.5 / Math.sqrt(m.size) : 1) * R(0.9, 1.1) * (kind === 'death' ? 0.85 : 1);
  run(o => fn(o, p, kind), m.x, m.y + m.h * 0.7, m.z, kind === 'amb' ? 0.8 : 1);
}

// synth: the primitives, for add-ons that bring their own recipes (only called from inside a recipe, when audio is running)
VF.Sound = { init, play, block, mob, listener, setVolume, get ready() { return !!ctx; }, VOICE, recipes: S, synth: { osc, nz, R } };
})(globalThis.VF = globalThis.VF || {});
