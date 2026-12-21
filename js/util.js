// Voxel Frontier - core utilities: math, deterministic RNG, hashing, matrices.
(function (VF) {
'use strict';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const floorDiv = (a, b) => Math.floor(a / b);
const mod = (a, b) => ((a % b) + b) % b;

// ---------- hashing ----------
function hashInt(h) {
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}
function hash2(seed, x, z) {
  return hashInt(hashInt(hashInt(seed ^ 0x9e3779b9) + Math.imul(x | 0, 0x27d4eb2d)) + Math.imul(z | 0, 0x165667b1));
}
function hash3(seed, x, y, z) {
  return hashInt(hash2(seed, x, z) + Math.imul(y | 0, 0x1b873593));
}
function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// ---------- RNG ----------
class Random {
  constructor(seed) { this.s = (seed >>> 0) || 0x12345678; }
  nextU32() {
    let t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  next() { return this.nextU32() / 4294967296; }
  nextInt(n) { return Math.floor(this.next() * n); }
  range(a, b) { return a + Math.floor(this.next() * (b - a + 1)); } // inclusive
  float(a, b) { return a + this.next() * (b - a); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  triangle(min, max) { // triangular distribution like MC's trapezoid height provider (plateau 0)
    return Math.round(min + (max - min) * (this.next() + this.next()) / 2);
  }
  weighted(entries, wKey = 1) { // entries: arrays with weight at index wKey
    let total = 0; for (const e of entries) total += e[wKey];
    let r = this.next() * total;
    for (const e of entries) { r -= e[wKey]; if (r < 0) return e; }
    return entries[entries.length - 1];
  }
}

// ---------- mat4 (column-major) ----------
const mat4 = {
  identity() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far), m = new Float32Array(16);
    m[0] = f / aspect; m[5] = f; m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
    return m;
  },
  multiply(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  rotX(a) { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  rotY(a) { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  rotZ(a) { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
  translate(x, y, z) { const m = mat4.identity(); m[12] = x; m[13] = y; m[14] = z; return m; },
  scale(x, y, z) { const m = mat4.identity(); m[0] = x; m[5] = y; m[10] = z; return m; },
};

// facing helpers: 0=N(-z) 1=E(+x) 2=S(+z) 3=W(-x)
const FACING_DX = [0, 1, 0, -1];
const FACING_DZ = [-1, 0, 1, 0];
function yawToFacing(yaw) {
  // forward = (-sin yaw, -cos yaw)
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  if (Math.abs(fx) > Math.abs(fz)) return fx > 0 ? 1 : 3;
  return fz > 0 ? 2 : 0;
}

VF.clamp = clamp; VF.lerp = lerp; VF.smoothstep = smoothstep; VF.floorDiv = floorDiv; VF.mod = mod;
VF.hashInt = hashInt; VF.hash2 = hash2; VF.hash3 = hash3; VF.hashString = hashString;
VF.Random = Random; VF.mat4 = mat4;
// Day and night: night falls at time 11000 (house rule; classic 13000) and the sun rises at 23000. solarTime maps the clock onto
// the classic sun (afternoon 6000-11000 stretched to 6000-13000, night 11000-23000 squeezed into 13000-23000), and everything
// that depends on the sun goes through it: sky brightness and colour, the sun's position, burning undead, monster spawning,
// sleeping, farwalkers, phantoms, daylight detectors.
VF.NIGHT_START = 11000; VF.NIGHT_END = 23000;
VF.solarTime = t => t < 6000 ? t : t < 11000 ? 6000 + (t - 6000) * 1.4 : t < 23000 ? 13000 + (t - 11000) * 10000 / 12000 : t;
VF.isNight = t => t >= VF.NIGHT_START && t < VF.NIGHT_END;
VF.FACING_DX = FACING_DX; VF.FACING_DZ = FACING_DZ; VF.yawToFacing = yawToFacing;
VF.WORLD_MIN_Y = -64; VF.WORLD_MAX_Y = 319; VF.WORLD_HEIGHT = 384; VF.SEA_LEVEL = 63;
VF.TICK_MS = 50;
// sound shortcuts: safe to call from any script, also in Node where sound.js is not loaded
VF.sfx = (name, x, y, z, vol, pitch, exact) => { if (VF.Sound) VF.Sound.play(name, x, y, z, vol, pitch, exact); };
VF.sfxBlock = (kind, blockId, x, y, z) => { if (VF.Sound) VF.Sound.block(kind, blockId, x, y, z); };
VF.sfxMob = (mob, kind) => { if (VF.Sound) VF.Sound.mob(mob, kind); };
})(globalThis.VF = globalThis.VF || {});
