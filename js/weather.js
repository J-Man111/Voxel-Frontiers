// Weather (classic rules): clear / rain / thunderstorm cycle, rain and snow rendering, lightning.
// State lives in world.weather (saved with the world). VF.Weather.tick runs once per game tick for the Frontier.
(function (VF) {
'use strict';
const B = VF.B, id = s => s & 1023;

// ---------------------------------------------------------------- textures (registered before the atlas is built)
const T = VF.Textures;
if (T && T.add) {
  T.add('weather_rain', p => { // thin blue-gray streaks; alpha 140 (never 200, which is the tint marker)
    p.clear();
    for (const [x, y0, len] of [[1, 0, 7], [5, 9, 6], [9, 3, 8], [13, 11, 5], [3, 12, 4], [11, 0, 3], [7, 1, 5], [15, 4, 6]])
      for (let k = 0; k < len; k++) p.set(x, (y0 + k) & 15, [190, 205, 235], 140);
  });
  T.add('weather_snow', p => { // scattered flakes
    p.clear();
    for (const [x, y] of [[2, 1], [9, 3], [13, 7], [5, 8], [11, 12], [1, 13], [7, 15], [14, 1]]) {
      p.set(x, y, [250, 250, 255], 230); p.set(x + 1 & 15, y, [235, 240, 250], 230); p.set(x, y + 1 & 15, [235, 240, 250], 230);
    }
  });
  T.add('weather_bolt', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, [235, 240, 255]); });
}

// ---------------------------------------------------------------- state
const DUR = { // classic / WeatherCommand ranges (ticks)
  clearSpell: [12000, 180000], rain: [12000, 24000], thunder: [3600, 15600], calm: [12000, 180000],
};
const rnd = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));
function state(w) {
  if (!w.weather) w.weather = { rain: false, thunder: false, clearTime: 0, rainTime: 0, thunderTime: 0, rainLevel: 0, thunderLevel: 0, flash: 0 };
  return w.weather;
}
const rainLevel = w => w && w.weather ? w.weather.rainLevel : 0;
const thunderLevel = w => w && w.weather ? w.weather.thunderLevel * w.weather.rainLevel : 0;

// /weather: the classic rules (clearTime, rainTime, raining, thundering)
function set(w, kind, dur) {
  const s = state(w);
  if (kind === 'clear') { s.clearTime = dur || rnd(DUR.clearSpell); s.rainTime = 0; s.thunderTime = 0; s.rain = false; s.thunder = false; }
  else if (kind === 'rain') { const d = dur || rnd(DUR.rain); s.clearTime = 0; s.rainTime = d; s.thunderTime = d; s.rain = true; s.thunder = false; }
  else if (kind === 'thunder') { const d = dur || rnd(DUR.thunder); s.clearTime = 0; s.rainTime = d; s.thunderTime = d; s.rain = true; s.thunder = true; }
  return s;
}
function name(w) { const s = state(w); return s.thunder && s.rain ? 'thunder' : s.rain ? 'rain' : 'clear'; }

// what falls at a spot: null (dry biome), 'snow' (cold biome or above the snow line) or 'rain'
function precip(w, x, y, z) {
  const b = VF.BIOMES[w.biomeAt(Math.floor(x), Math.floor(z))];
  if (!b || b.dry) return null;
  return b.snow || y > 172 ? 'snow' : 'rain';
}
// the classic rules: raining, open to the sky and not a dry or snowy spot
function rainingAt(w, x, y, z) {
  if (!w || !w.weather || w.weather.rainLevel < 0.2) return false;
  if (Math.floor(y) < w.topY(Math.floor(x), Math.floor(z))) return false;
  return precip(w, x, y, z) === 'rain';
}

// ---------------------------------------------------------------- ticking
function tick(w, em, P) {
  const s = state(w);
  if (s.flash > 0) s.flash--;
  for (let i = bolts.length - 1; i >= 0; i--) if (--bolts[i].life <= 0 || bolts[i].world !== w) bolts.splice(i, 1);
  if (w.rules.doWeatherCycle !== false) {
    if (s.clearTime > 0) { s.clearTime--; s.thunderTime = 0; s.rainTime = 1; s.rain = s.thunder = false; } // the clear spell ends in rain; thunder keeps its own timer
    else {
      if (s.thunderTime > 0) { if (--s.thunderTime === 0) s.thunder = !s.thunder; }
      else s.thunderTime = s.thunder ? rnd(DUR.thunder) : rnd(DUR.calm);
      if (s.rainTime > 0) { if (--s.rainTime === 0) s.rain = !s.rain; }
      else s.rainTime = s.rain ? rnd(DUR.rain) : rnd(DUR.clearSpell);
    }
  }
  // levels ease in and out over 5 seconds
  s.rainLevel = Math.max(0, Math.min(1, s.rainLevel + (s.rain ? 0.01 : -0.01)));
  s.thunderLevel = Math.max(0, Math.min(1, s.thunderLevel + (s.thunder ? 0.01 : -0.01)));
  // lightning: the classic version tries each loaded chunk with a 1 in 100000 chance per tick while thundering
  if (thunderLevel(w) > 0.9 && w.chunks.size) {
    const n = w.chunks.size;
    if (Math.random() < n / 100000) {
      const keys = [...w.chunks.values()].filter(c => c.state >= 2);
      const c = keys[Math.floor(Math.random() * keys.length)];
      if (c) {
        let x = c.cx * 16 + Math.floor(Math.random() * 16), z = c.cz * 16 + Math.floor(Math.random() * 16), y = w.topY(x, z);
        // the classic rules: a living thing in the column (± 3 blocks) under open sky draws the strike
        const near = [P, ...em.mobs].filter(e => e && e.alive !== false && !e.dead && Math.abs(e.x - x - 0.5) < 3.5 && Math.abs(e.z - z - 0.5) < 3.5 && e.y >= w.topY(Math.floor(e.x), Math.floor(e.z)));
        if (near.length) { const e = near[Math.floor(Math.random() * near.length)]; x = Math.floor(e.x); z = Math.floor(e.z); y = Math.floor(e.y); }
        if (rainingAt(w, x + 0.5, y, z + 0.5)) strike(w, em, P, x + 0.5, y, z + 0.5);
      }
    }
  }
  // rain ambience near the player
  if (P && s.rainLevel > 0.1 && w.ticks % 15 === 0) {
    let open = 0, n = 0;
    for (let dx = -8; dx <= 8; dx += 4) for (let dz = -8; dz <= 8; dz += 4) {
      const x = Math.floor(P.x) + dx, z = Math.floor(P.z) + dz;
      if (precip(w, x, P.y, z) !== 'rain') continue;
      n++; if (w.topY(x, z) <= P.y + 1) open++;
    }
    if (n) VF.sfx('rain', undefined, undefined, undefined, s.rainLevel * (0.25 + 0.75 * open / 25) * 0.8);
  }
}

// ---------------------------------------------------------------- lightning
const bolts = []; // { world, x, y, z, segs: [[x0,y0,z0,x1,y1,z1,width]], life }
function makeBolt(x, y, z) {
  const segs = [], branch = (sx, sy, sz, ey, spread, w) => {
    let cx = sx, cy = sy, cz = sz;
    while (cy > ey) {
      const ny = Math.max(ey, cy - (2 + Math.random() * 4));
      const nx = cx + (Math.random() - 0.5) * spread, nz = cz + (Math.random() - 0.5) * spread;
      segs.push([cx, cy, cz, nx, ny, nz, w]);
      if (w > 0.12 && Math.random() < 0.12) branch(nx, ny, nz, ny - 8 - Math.random() * 12, spread, w * 0.5);
      cx = nx; cy = ny; cz = nz;
    }
    return [cx, cz];
  };
  // the main trunk ends exactly at the strike point
  const top = y + 110;
  const [ex, ez] = branch(x + (Math.random() - 0.5) * 12, top, z + (Math.random() - 0.5) * 12, y, 3, 0.35);
  const fx = x - ex, fz = z - ez; // shear the trunk so it lands on (x, z)
  for (const s of segs) {
    const k0 = 1 - (s[1] - y) / (top - y), k1 = 1 - (s[4] - y) / (top - y);
    s[0] += fx * k0; s[2] += fz * k0; s[3] += fx * k1; s[5] += fz * k1;
  }
  return segs;
}
// the classic rules: fire at the strike, 5 damage + 8 s of fire to entities within 3 blocks, thunder heard from far away
function strike(w, em, P, x, y, z, opts) {
  const s = state(w);
  bolts.push({ world: w, x, y, z, segs: makeBolt(x, y, z), life: 8 });
  s.flash = 3;
  const visual = opts && opts.visual;
  if (!visual && w.rules.doFireTick) {
    const tryFire = (fx, fy, fz) => { if (w.getBlock(fx, fy, fz) === 0 && w.fireCanSurvive && w.fireCanSurvive(fx, fy, fz)) w.setFire(fx, fy, fz); };
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    tryFire(bx, by, bz);
    for (let i = 0; i < 4; i++) tryFire(bx + Math.floor(Math.random() * 3) - 1, by + Math.floor(Math.random() * 3) - 1, bz + Math.floor(Math.random() * 3) - 1);
  }
  if (!visual) {
    const hit = e => Math.abs(e.x - x) < 3 && e.y > y - 3 && e.y < y + 6 && Math.abs(e.z - z) < 3;
    if (P && P.alive && !P.creative && hit(P)) {
      P.lastAttackerName = 'lightning'; P.hurt(5, 'lightning');
      if (!VF.Effects || !VF.Effects.has(P, 'fire_resistance')) P.fire = Math.max(P.fire || 0, 160);
    }
    for (const e of em.mobs) {
      if (e.dead || !hit(e)) continue;
      e.hurt(5, false, 0, 0, 0, 'lightning', null);
      if (!e.def.fireImmune) e.fire = Math.max(e.fire || 0, 160);
    }
    for (const e of em.list) if (VF.ItemEntity && e instanceof VF.ItemEntity && hit(e) && !VF.ITEMS[e.stack.id].fireproof) e.dead = true; // items burn up (not fireproof ones)
  }
  // sound: the crack is immediate, the rumble arrives later the farther away the strike is
  const d = P ? Math.hypot(P.x - x, P.y - y, P.z - z) : 0;
  if (d < 40) VF.sfx('lightning', x, y, z, 6);
  setTimeout(() => VF.sfx('thunder', P ? P.x + (x - P.x) / Math.max(1, d) * Math.min(d, 20) : x, P ? P.y : y, P ? P.z + (z - P.z) / Math.max(1, d) * Math.min(d, 20) : z, d < 60 ? 3 : 1.5), Math.min(3000, d / 343 * 1000));
}

// ---------------------------------------------------------------- rendering (renderer calls this after the world passes)
// rain/snow: a camera-facing sheet per column within 10 blocks, scrolling down; plus lightning bolts
function render(r, w, cam, a) {
  const s = w.weather, gl = r.gl, P = r.prog;
  const hasBolts = bolts.some(b => b.world === w);
  if ((!s || s.rainLevel <= 0) && !hasBolts) return;
  r.origin = [cam.x, cam.y, cam.z];
  gl.useProgram(P.p); gl.uniform3f(P.u.uOff, 0, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  gl.uniform1f(P.u.uTrans, 1);
  if (s && s.rainLevel > 0) {
    r.beginBatch();
    const RAD = 10, rainUV = VF.Textures.uv('weather_rain'), snowUV = VF.Textures.uv('weather_snow');
    const t = ((w.ticks || 0) + a) / 20, bx = Math.floor(cam.x), bz = Math.floor(cam.z), lvl = s.rainLevel;
    for (let dx = -RAD; dx <= RAD; dx++) for (let dz = -RAD; dz <= RAD; dz++) {
      if (dx * dx + dz * dz > RAD * RAD) continue;
      const x = bx + dx, z = bz + dz;
      const h = VF.hash2(0x7a11, x, z), hv = (h & 1023) / 1023;
      if (hv > lvl) continue; // light rain: fewer sheets
      if (!w.isReady(x, z)) continue;
      const top = w.topY(x, z);
      const y0 = Math.max(top, Math.floor(cam.y) - 10), y1 = Math.max(top, Math.floor(cam.y) + 10);
      if (y1 <= y0) continue;
      const kind = precip(w, x, cam.y, z); if (!kind) continue;
      const snow = kind === 'snow', uv = snow ? snowUV : rainUV;
      // sheet through the column centre, facing the camera
      const cx = x + 0.5 + (snow ? Math.sin(t * 0.8 + hv * 6) * 0.15 : 0), cz = z + 0.5 + (snow ? Math.cos(t * 0.7 + hv * 6) * 0.15 : 0);
      let px = cz - cam.z, pz = -(cx - cam.x); const pl = Math.hypot(px, pz) || 1; px = px / pl * 0.5; pz = pz / pl * 0.5;
      // the texture repeats every SEG blocks and scrolls down
      const SEG = snow ? 2 : 4, speed = snow ? 1.2 : 14, off = ((t * speed + hv * 37) % SEG + SEG) % SEG;
      const [u0, v0, u1, v1] = uv;
      let a0 = Math.floor((y0 + off) / SEG) * SEG - off;
      for (; a0 < y1; a0 += SEG) {
        const lo = Math.max(y0, a0), hi = Math.min(y1, a0 + SEG); if (hi <= lo) continue;
        const vt = v0 + (v1 - v0) * (1 - (hi - a0) / SEG), vb = v0 + (v1 - v0) * (1 - (lo - a0) / SEG);
        r.quad([[cx - px, lo, cz - pz], [cx + px, lo, cz + pz], [cx + px, hi, cz + pz], [cx - px, hi, cz - pz]], [u0, vt, u1, vb], null, snow ? 1 : 0.9, 15, 0);
      }
    }
    r.flush();
  }
  if (hasBolts) {
    r.beginBatch();
    const uv = VF.Textures.uv('weather_bolt');
    for (const b of bolts) {
      if (b.world !== w || (b.life & 1 && b.life < 6)) continue; // flickers out
      for (const [x0, y0, z0, x1, y1, z1, wd] of b.segs) {
        r.quad([[x1 - wd, y1, z1], [x1 + wd, y1, z1], [x0 + wd, y0, z0], [x0 - wd, y0, z0]], uv, [0.75, 0.8, 1], 1, 15, 15);
        r.quad([[x1, y1, z1 - wd], [x1, y1, z1 + wd], [x0, y0, z0 + wd], [x0, y0, z0 - wd]], uv, [0.75, 0.8, 1], 1, 15, 15);
      }
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.uniform1f(P.u.uDay, 1);
    gl.uniform2f(P.u.uFogRange, 1e5, 2e5);
    r.flush();
    const fr = r.fogRange || [w.renderDist * 9.6, w.renderDist * 15.2];
    gl.uniform2f(P.u.uFogRange, fr[0], fr[1]);
    gl.uniform1f(P.u.uDay, r.dayOf(w));
  }
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(P.u.uTrans, 0);
}

VF.Weather = { tick, set, name, state, strike, render, rainingAt, precip, rainLevel, thunderLevel, DUR };
})(globalThis.VF = globalThis.VF || {});
