// Leads and llama caravans (classic Mob leash + LeashFenceKnotEntity + LlamaFollowCaravanGoal).
// A mob is held by the player (m.leashP), tied to a fence post (m.leashKnot = [x, y, z]) or, for a trader llama,
// led by its wandering trader (m.leader). Beyond 6 blocks the lead pulls it; beyond 10 it snaps and drops.
// Llamas near a leashed llama (or the tail of a caravan) follow in a line, up to 10 llamas.
(function (VF) {
'use strict';
const Mob = VF.Mob, id = VF.blockId;
const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
const LEASHABLE = new Set(['pig', 'cow', 'fungal_cow', 'sheep', 'chicken', 'frog', 'rabbit', 'fox', 'ocelot', 'cat', 'wolf', 'goat', 'horse', 'donkey', 'mule',
  'skeleton_horse', 'zombie_horse', 'camel', 'llama', 'trader_llama', 'armadillo', 'strider', 'tuskbeast', 'axolotl', 'dolphin', 'bee', 'parrot', 'fetchling',
  'panda', 'polar_bear', 'snuffler', 'snow_sentinel', 'iron_sentinel', 'camel_husk']);
const SNAP = 10, PULL = 6, CARAVAN = 10;

const leashed = m => !!(m.leashP || m.leashKnot || m.leader);
const isKnotBlock = (w, x, y, z) => { const d = VF.BLOCKS[id(w.getBlock(x, y, z))]; return !!d && d.model === 'fence'; };
// what holds the lead: the player, a knot ({x, y, z, knot}) or the trader; null = gone
function holder(m, em) {
  if (m.leashKnot) { const k = m.leashKnot; return { x: k[0] + 0.5, y: k[1] + 0.5, z: k[2] + 0.5, knot: true }; }
  if (m.leashP) { const P = em && em.player; return P && P.alive && P.world === m.world ? P : null; }
  if (m.leader) return m.leader.dead || m.leader.deathTime ? null : m.leader;
  return null;
}
// let go; drop = leave a lead on the ground
function unleash(m, drop) {
  const had = leashed(m);
  m.leashP = false; m.leashKnot = null; m.leader = null;
  if (had && drop && m.ents) m.ents.spawnItem(m.x, m.y + m.h / 2, m.z, VF.makeStack('lead'));
}
function snap(m) { unleash(m, true); VF.sfx('lead_snap', m.x, m.y + m.h / 2, m.z, 0.8); }

// ------------------------------------------------------------------ per tick: the pull and the snap
function leashTick(m, em) {
  if (m.leader && (m.leader.dead || m.leader.deathTime)) { // the trader is gone: a despawned trader takes its llamas, a dead one drops the leads
    if (!m.leader.despawned) snap(m); else m.leader = null;
    return;
  }
  if (m.leashKnot && !isKnotBlock(m.world, m.leashKnot[0], m.leashKnot[1], m.leashKnot[2])) { snap(m); return; } // the fence was broken
  const h = holder(m, em);
  if (!h) { snap(m); return; } // the player died or left the dimension
  if (m.cart) return; // sitting in a railcart or boat: it carries the mob
  const dx = h.x - m.x, dy = h.y - m.y, dz = h.z - m.z, d = Math.hypot(dx, dy, dz);
  if (d > SNAP) { snap(m); return; }
  if (d > PULL) { // the classic rules: each axis pulls with (offset / distance)^2 x 0.4
    const ux = dx / d, uy = dy / d, uz = dz / d;
    m.vx += Math.sign(ux) * ux * ux * 0.4; m.vy += Math.sign(uy) * uy * uy * 0.4; m.vz += Math.sign(uz) * uz * uz * 0.4;
    const hs = Math.hypot(m.vx, m.vz); if (hs > 0.8) { m.vx *= 0.8 / hs; m.vz *= 0.8 / hs; }
    m.vy = Math.min(m.vy, 0.5);
    m.fallDistance = 0;
  }
}
// after the AI: walk toward whatever holds the lead (a knot lets it graze within 4 blocks)
function leashSteer(m, em) {
  const h = holder(m, em);
  if (!h || m.target || m.panic > 0 || m.sitting || m.rider) return;
  const d = Math.hypot(h.x - m.x, h.z - m.z);
  if (d > (h.knot ? 4 : 2.5) || Math.abs(h.y - m.y) > 3 && d > 1) m.pathTo(h.x, h.knot ? h.y - 0.5 : h.y, h.z, d > PULL ? 1.3 : 1.0);
}

// ------------------------------------------------------------------ llama caravans (the classic rules)
// a caravan only holds while its first llama is on a lead; depth = llamas counted so far
function headLeashed(m, depth) {
  for (let n = m, i = depth; n; n = n.caravanHead, i++) {
    if (i >= CARAVAN) return false;
    if (leashed(n)) return true;
    if (!n.caravanHead || n.caravanHead.dead || n.caravanHead.deathTime) return false;
  }
  return false;
}
function leaveCaravan(m) {
  if (m.caravanHead && m.caravanHead.caravanTail === m) m.caravanHead.caravanTail = null;
  m.caravanHead = null;
}
function caravanTick(m, em) {
  if (m.rider || leashed(m)) { leaveCaravan(m); return; }
  const H = m.caravanHead;
  if (H) {
    if (H.dead || H.deathTime || H.caravanTail !== m || H.world !== m.world || !headLeashed(H, 1) || m.dist(H) > 26) { leaveCaravan(m); return; }
    if (m.target || m.panic > 0) return;
    const dx = H.x - m.x, dz = H.z - m.z, d = Math.hypot(dx, dz);
    if (d > 2) { // walk to a spot 2 blocks behind the llama in front (classic speed modifier 2.1, eased when close)
      const k = (d - 2) / d;
      m.pathTo(m.x + dx * k, H.y, m.z + dz * k, d > 4 ? 2.1 : 1.0);
    } else { m.fwd = 0; m.side = 0; m.goal = null; m.lookAt(H); }
    return;
  }
  if ((m.age + m.uid) % 10) return;
  // join: the nearest caravan tail within 9 blocks (4 up/down) whose caravan leads back to a lead, else the nearest leashed llama
  let best = null, bestD = 1e9, bestIn = false;
  for (const e of em.list) {
    if (e === m || !e.isMob || !e.def.llama || e.dead || e.deathTime || e.caravanTail || e.world !== m.world) continue;
    if (Math.abs(e.y - m.y) > 4 || Math.abs(e.x - m.x) > 9 || Math.abs(e.z - m.z) > 9) continue;
    const inC = !!e.caravanHead && headLeashed(e, 1);
    if (!inC && !leashed(e)) continue;
    let loop = false; for (let n = e; n; n = n.caravanHead) if (n === m) { loop = true; break; }
    if (loop) continue;
    const dd = m.dist(e);
    if ((inC && !bestIn) || (inC === bestIn && dd < bestD)) { best = e; bestD = dd; bestIn = inC; }
  }
  if (best) { m.caravanHead = best; best.caravanTail = m; }
}

// ------------------------------------------------------------------ wraps
const tick0 = Mob.prototype.tick;
Mob.prototype.tick = function (em) {
  if (!this.deathTime && leashed(this)) leashTick(this, em);
  tick0.call(this, em);
  if ((this.deathTime || this.dead) && leashed(this)) unleash(this, !this.despawned); // dying (or turning into another mob) drops the lead
  if ((this.deathTime || this.dead) && this.caravanHead) leaveCaravan(this);
};
const ai0 = Mob.prototype.ai;
Mob.prototype.ai = function (em) {
  ai0.call(this, em);
  if (this.deathTime || this.dead) return;
  if (leashed(this)) leashSteer(this, em);
  if (this.def.llama) caravanTick(this, em);
};
const interact0 = Mob.prototype.interact;
Mob.prototype.interact = function (P, hd) {
  if (this.leashP) { // using a mob on your lead takes the lead off (back as an item outside creative)
    unleash(this, !P.creative); VF.sfx('lead_untie', this.x, this.y + this.h / 2, this.z, 0.7); return true;
  }
  if (hd && hd.name === 'lead' && LEASHABLE.has(this.type) && !leashed(this) && !this.deathTime) {
    if (this.leashKnot || this.leader) return false;
    this.leashP = true; this.persistent = true; leaveCaravan(this);
    if (!P.creative) P.inv.consumeHeld();
    VF.sfx('lead_tie', this.x, this.y + this.h / 2, this.z, 0.7); return true;
  }
  return interact0.call(this, P, hd);
};

// ------------------------------------------------------------------ fence knots (player.js calls this when a fence is used)
// Using a fence while holding mobs on leads ties all of them (within 7 blocks) to it. Using it with nothing on a lead
// takes the mobs tied there back into your hand (house rule; classic pops the knot and drops the leads).
function fence(P, x, y, z) {
  const w = P.world;
  if (!isKnotBlock(w, x, y, z)) return false;
  const list = P.ents ? P.ents.list : [];
  let n = 0;
  for (const e of list) if (e.isMob && e.leashP && !e.dead && e.world === w && Math.abs(e.x - P.x) <= 7 && Math.abs(e.y - P.y) <= 7 && Math.abs(e.z - P.z) <= 7) {
    e.leashP = false; e.leashKnot = [x, y, z]; n++;
  }
  if (n) { VF.sfx('lead_tie', x + 0.5, y + 0.5, z + 0.5, 0.8); return true; }
  for (const e of list) if (e.isMob && e.leashKnot && !e.dead && e.leashKnot[0] === x && e.leashKnot[1] === y && e.leashKnot[2] === z) {
    e.leashKnot = null; e.leashP = true; n++;
  }
  if (n) { VF.sfx('lead_untie', x + 0.5, y + 0.5, z + 0.5, 0.8); return true; }
  return false;
}

// ------------------------------------------------------------------ drawing: a sagging rope, and the knot on the post
const fwdOf = P => P.lookDir();
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
function frame(pos, d) {
  d = norm(d);
  const r = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), u = cross(r, d);
  return (px, py, pz) => [pos[0] + r[0] * px + u[0] * py + d[0] * pz, pos[1] + r[1] * px + u[1] * py + d[1] * pz, pos[2] + r[2] * px + u[2] * py + d[2] * pz];
}
// where the player holds it: low right of the view in first person, the right hand otherwise
function handAt(P, a) {
  const [x, y, z] = P.lerp ? P.lerp(a) : [P.x, P.y, P.z], f = fwdOf(P), r = [Math.cos(P.yaw), 0, -Math.sin(P.yaw)], u = cross(r, f), eye = P.eyeY - P.y;
  if (Leash.fp) return [x + f[0] * 0.5 + r[0] * 0.32 - u[0] * 0.3, y + eye + f[1] * 0.5 - u[1] * 0.3, z + f[2] * 0.5 + r[2] * 0.32 - u[2] * 0.3];
  return [x + r[0] * 0.38 + f[0] * 0.3, y + 0.75, z + r[2] * 0.38 + f[2] * 0.3];
}
function drawLeash(m, R, a) {
  const h = m.leashKnot ? holder(m) : m.leashP ? (m.ents && m.ents.player) : m.leader;
  if (!h || !R.boxXf || !VF.Textures) return;
  const [x, y, z] = m.lerp(a), yaw = m.pyaw + angDiff(m.pyaw, m.yaw) * a, fw = m.w * 0.45;
  const from = [x - Math.sin(yaw) * fw, y + m.h * 0.7, z - Math.cos(yaw) * fw];
  let to;
  if (h.knot) to = [h.x, h.y - 0.05, h.z];
  else if (h === (m.ents && m.ents.player)) to = handAt(h, a);
  else { const p = h.lerp ? h.lerp(a) : [h.x, h.y, h.z]; to = [p[0], p[1] + h.h * 0.55, p[2]]; } // the trader's hand
  const rope = VF.Textures.uv('lead_rope'), L = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  if (L < 0.05) return;
  const sag = Math.min(0.7, 0.06 + 0.12 * Math.max(0, PULL - L)) * Math.min(1, L / 1.5), n = 12;
  let prev = from;
  for (let i = 1; i <= n; i++) {
    const t = i / n, p = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - 4 * t * (1 - t) * sag, from[2] + (to[2] - from[2]) * t];
    const sd = [p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]], sl = Math.hypot(sd[0], sd[1], sd[2]);
    if (sl > 1e-4) {
      const [sky, blk] = VF.lightAt(m.world, (p[0] + prev[0]) / 2, (p[1] + prev[1]) / 2, (p[2] + prev[2]) / 2);
      R.boxXf(-0.03, -0.03, 0, 0.03, 0.03, sl, () => rope, null, sky, blk, frame(prev, sd));
    }
    prev = p;
  }
  if (h.knot) { // the knot around the post (6 x 8 x 6 pixels)
    const k = m.leashKnot, [sky, blk] = VF.lightAt(m.world, h.x, h.y, h.z), knot = VF.Textures.uv('lead_knot');
    R.boxXf(k[0] + 0.3125, k[1] + 0.25, k[2] + 0.3125, k[0] + 0.6875, k[1] + 0.75, k[2] + 0.6875, () => knot, null, sky, blk, (px, py, pz) => [px, py, pz]);
  }
}
const render0 = Mob.prototype.render;
Mob.prototype.render = function (R, a) {
  render0.call(this, R, a);
  if (leashed(this) && !this.deathTime) drawLeash(this, R, a);
};

// ------------------------------------------------------------------ textures and sounds
if (VF.Textures) {
  const T = VF.Textures, { vary } = T.paint;
  const ROPE = [[176, 140, 92], [124, 92, 56], [92, 66, 40]];
  T.add('lead_rope', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(ROPE[(((x + y) >> 1) & 1) + ((x + y) % 4 === 3 ? 1 : 0)], p.r, 0.05)); });
  T.add('lead_knot', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const band = (y >> 2) & 1, twist = ((x + y * 2) >> 1) & 1;
    p.set(x, y, vary(ROPE[band ? 2 - twist : twist], p.r, 0.06));
  } });
}
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { osc, nz } = VF.Sound.synth;
  Object.assign(VF.Sound.recipes, {
    // tying: a rough rope rasp and a soft tug
    lead_tie: (o, p) => { nz(o, { filt: 'bandpass', f: [900, 1800], q: 1.5, dur: 0.16, a: 0.02, g: 0.28 }, p); osc(o, { type: 'triangle', f: [180, 120], dur: 0.1, g: 0.08 }, p); },
    // untying: the rasp the other way
    lead_untie: (o, p) => { nz(o, { filt: 'bandpass', f: [1800, 800], q: 1.5, dur: 0.14, a: 0.02, g: 0.24 }, p); },
    // snapping: a sharp crack and a twang
    lead_snap: (o, p) => { nz(o, { filt: 'highpass', f: 2500, dur: 0.04, g: 0.45 }, p); osc(o, { type: 'triangle', f: [520, 160], dur: 0.18, g: 0.12, vib: [30, 20] }, p); },
  });
}

const Leash = { fp: false, LEASHABLE, leashed, holder, unleash, fence, headLeashed };
VF.Leash = Leash;
VF.MOB_SAVE_KEYS.push('leashP', 'leashKnot');
})(globalThis.VF = globalThis.VF || {});
