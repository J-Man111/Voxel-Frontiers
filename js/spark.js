// Voxel Frontier - spark (classic mechanics, simplified where noted).
// Power: every block can send a weak signal and a strong signal to each neighbour. A conductor (an opaque full block that is
// not a component, plus lamps, tone blocks, dispensers, droppers, crafters and TNT) passes on the strongest strong signal it
// receives; wire never feeds wire through blocks (the classic "shouldSignal" trick). Wire networks are recomputed as a whole.
// Updates: world.neighborChanged -> R.queue (a FIFO flushed at once); delays (torches, repeaters, comparators, observers,
// lamps, buttons, plates, pistons in motion, dispensers) use their own scheduler (world.rs.sched, run from World.tick).
// Block definitions: blocks.js (`rs` = kind). Shapes: R.shape (model 'rs'). Recipes: recipes.js. Hooks into other files:
// world.js (neighborChanged, shapes, breakBlock spills containers), player.js (use, placement), ui.js (container screens,
// trapped chest viewers), mobs.js (projectiles hit targets), mesher.js (per-box tint), textures.js (icons).
(function (VF) {
'use strict';
const B = VF.B, BL = VF.BLOCKS, S = VF.state, W = VF.World;
const id = s => s & 1023, meta = s => s >>> 10;
const D6 = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]; // 0 down 1 up 2 N 3 S 4 W 5 E
const H4 = [2, 5, 3, 4];             // facing (0 N, 1 E, 2 S, 3 W) -> direction
const F4 = [-1, -1, 0, 2, 3, 1];     // direction -> facing
const opp = d => d ^ 1;
const pk = (x, y, z) => x + ',' + y + ',' + z;
const unpk = k => k.split(',').map(Number);
const T16 = v => v / 16;

// ------------------------------------------------------------------ block classes
const N = 1024, COND = new Uint8Array(N), SOURCE = new Uint8Array(N), RSB = new Uint8Array(N);
const CONDUCT_RS = new Set(['lamp', 'note', 'dispenser', 'dropper', 'crafter', 'tnt']);
const SOURCE_RS = new Set(['wire', 'torch', 'lever', 'button', 'plate', 'repeater', 'comparator', 'observer', 'block', 'daylight', 'target', 'hook', 'trapped',
  'hush', 'lectern', 'jukebox', 'detector']);
for (const d of BL) {
  COND[d.id] = VF.OPAQUE[d.id] && (!d.rs || CONDUCT_RS.has(d.rs)) ? 1 : 0;
  SOURCE[d.id] = d.rs && SOURCE_RS.has(d.rs) ? 1 : 0;
  RSB[d.id] = d.rs || d.door ? 1 : 0;
}
const isWire = s => id(s) === B.spark_wire;
const isDiode = s => id(s) === B.repeater || id(s) === B.comparator;

// state kept per world (not saved: rebuilt from the edits when chunks load)
function st(w) {
  if (!w.rs) w.rs = { sched: new Map(), set: new Set(), queue: [], qset: new Set(), flushing: false, computed: new Set(), wireWriting: false,
    hoppers: new Set(), sensors: new Set(), comparators: new Set(), viewers: new Map(), burn: new Map(),
    hush: new Set(), hushPending: new Map(), hushFreq: new Map(), jukes: new Set() };
  return w.rs;
}

// ------------------------------------------------------------------ signals
let noWire = false; // while computing a wire's input: wires give nothing (the classic rules)
function attachDir(s) { // the block a torch / lever / button / hook / plate hangs on
  const d = BL[id(s)], m = meta(s);
  switch (d.rs) {
    case 'torch': return m === 0 ? 0 : H4[(m - 1) & 3];
    case 'lever': case 'button': return m & 7;
    case 'hook': return H4[((m & 3) + 2) & 3];
    case 'plate': case 'wire': case 'repeater': case 'comparator': case 'daylight': return 0;
  }
  return -1;
}
// weak signal the block (x,y,z) sends to its neighbour in direction d
function weak(w, x, y, z, s, d) {
  const def = BL[id(s)], m = meta(s);
  switch (def.rs) {
    case 'wire': {
      if (noWire || d === 1) return 0;
      const p = m & 15; if (!p) return 0;
      return d === 0 || wirePoints(w, x, y, z).includes(d) ? p : 0;
    }
    case 'torch': return id(s) === B.spark_torch && d !== attachDir(s) ? 15 : 0;
    case 'lever': case 'button': return (m & 8) ? 15 : 0;
    case 'plate': case 'daylight': case 'target': return m & 15;
    case 'repeater': return (m & 16) && d === H4[m & 3] ? 15 : 0;
    case 'comparator': return d === H4[m & 3] ? cmpOut(w, x, y, z) : 0;
    case 'observer': return (m & 8) && d === opp(m & 7) ? 15 : 0;
    case 'block': return 15;
    case 'hook': return (m & 8) ? 15 : 0;
    case 'trapped': return Math.min(15, st(w).viewers.get(pk(x, y, z)) || 0);
    case 'hush': return (m & 16) ? m & 15 : 0;            // active: power by the vibration's distance
    case 'lectern': case 'detector': return (m & 8) ? 15 : 0; // page turned / railcart on it
    case 'jukebox': return (m & 1) ? 15 : 0;               // playing
  }
  return 0;
}
// strong signal (powers the conductor it points into)
function strong(w, x, y, z, s, d) {
  const def = BL[id(s)], m = meta(s);
  switch (def.rs) {
    case 'wire': return weak(w, x, y, z, s, d);
    case 'torch': return id(s) === B.spark_torch && d === 1 ? 15 : 0;
    case 'lever': case 'button': return (m & 8) && d === (m & 7) ? 15 : 0;
    case 'plate': return d === 0 ? m & 15 : 0;
    case 'repeater': case 'comparator': case 'observer': return weak(w, x, y, z, s, d);
    case 'hook': return (m & 8) && d === attachDir(s) ? 15 : 0;
    case 'trapped': case 'hush': case 'lectern': case 'detector': return d === 0 ? weak(w, x, y, z, s, d) : 0; // strong only into the block below
  }
  return 0;
}
// strongest strong signal going into a conductor
function strongInto(w, x, y, z) {
  let best = 0;
  for (let d = 0; d < 6; d++) {
    const nx = x + D6[d][0], ny = y + D6[d][1], nz = z + D6[d][2], s = w.getBlock(nx, ny, nz);
    if (!SOURCE[id(s)]) continue;
    const v = strong(w, nx, ny, nz, s, opp(d));
    if (v > best && (best = v) >= 15) return 15;
  }
  return best;
}
// the signal the block at (x,y,z) gives toward direction d
function sig(w, x, y, z, d) {
  const s = w.getBlock(x, y, z), b = id(s);
  if (COND[b]) return strongInto(w, x, y, z);
  return SOURCE[b] ? weak(w, x, y, z, s, d) : 0;
}
// strongest signal arriving at (x,y,z) from any side (skip: a direction to ignore)
function input(w, x, y, z, skip = -1) {
  let best = 0;
  for (let d = 0; d < 6; d++) {
    if (d === skip) continue;
    const v = sig(w, x + D6[d][0], y + D6[d][1], z + D6[d][2], opp(d));
    if (v > best && (best = v) >= 15) return 15;
  }
  return best;
}
const powered = (w, x, y, z, skip) => input(w, x, y, z, skip) > 0;
// pistons, dispensers and droppers also look at the block above them (quasi-connectivity)
const qcPowered = (w, x, y, z, skip = -1) => powered(w, x, y, z, skip) || powered(w, x, y + 1, z, 0);

// ------------------------------------------------------------------ wire
// wire neighbours a wire links with (same level, up a step if nothing solid is above, down a step past a non-conductor)
function wireLinks(w, x, y, z) {
  const out = [], upFree = !COND[id(w.getBlock(x, y + 1, z))];
  for (const d of [2, 3, 4, 5]) {
    const nx = x + D6[d][0], nz = z + D6[d][2], n = w.getBlock(nx, y, nz);
    if (isWire(n)) { out.push([nx, y, nz, d, 0]); continue; }
    if (upFree && isWire(w.getBlock(nx, y + 1, nz))) out.push([nx, y + 1, nz, d, 1]);
    if (!COND[id(n)] && isWire(w.getBlock(nx, y - 1, nz))) out.push([nx, y - 1, nz, d, -1]);
  }
  return out;
}
// does the wire at (x,y,z) visually connect toward direction d (2-5)?
function wireConnects(w, x, y, z, d, links) {
  if (links.some(l => l[3] === d)) return true;
  const nx = x + D6[d][0], nz = z + D6[d][2], n = w.getBlock(nx, y, nz), def = BL[id(n)];
  if (!def.rs) return false;
  if (def.rs === 'repeater') return (H4[meta(n) & 3] >> 1) === (d >> 1); // along its axis
  if (def.rs === 'observer') return (meta(n) & 7) === d;                 // only its output side
  return SOURCE[id(n)] && def.rs !== 'wire';
}
function wireConns(w, x, y, z) {
  const links = wireLinks(w, x, y, z), c = [];
  for (const d of [2, 3, 4, 5]) if (wireConnects(w, x, y, z, d, links)) c.push(d);
  return { c, links };
}
// the sides a wire powers: its connections; one connection = a line both ways; none = all four (a cross)
function wirePoints(w, x, y, z) {
  const { c } = wireConns(w, x, y, z);
  if (!c.length) return [2, 3, 4, 5];
  if (c.length === 1) return [c[0], opp(c[0])];
  return c;
}
// recompute the whole connected network containing (x,y,z)
function wireUpdate(w, x, y, z) {
  const R = st(w), start = pk(x, y, z);
  if (R.computed.has(start)) return;
  const nodes = [[x, y, z]], index = new Map([[start, 0]]);
  for (let i = 0; i < nodes.length && nodes.length < 4096; i++) {
    for (const l of wireLinks(w, nodes[i][0], nodes[i][1], nodes[i][2])) {
      const k = pk(l[0], l[1], l[2]);
      if (!index.has(k)) { index.set(k, nodes.length); nodes.push([l[0], l[1], l[2]]); }
    }
  }
  const n = nodes.length, pw = new Int8Array(n);
  noWire = true;
  try { for (let i = 0; i < n; i++) pw[i] = input(w, nodes[i][0], nodes[i][1], nodes[i][2]); } finally { noWire = false; }
  // spread: each step along the wire loses 1 (bucket order, strongest first)
  const buckets = Array.from({ length: 16 }, () => []);
  for (let i = 0; i < n; i++) if (pw[i] > 1) buckets[pw[i]].push(i);
  for (let p = 15; p > 1; p--) for (const i of buckets[p]) {
    if (pw[i] !== p) continue;
    for (const l of wireLinks(w, nodes[i][0], nodes[i][1], nodes[i][2])) {
      const j = index.get(pk(l[0], l[1], l[2]));
      if (j !== undefined && pw[j] < p - 1) { pw[j] = p - 1; buckets[p - 1].push(j); }
    }
  }
  const changed = [];
  R.wireWriting = true;
  try {
    for (let i = 0; i < n; i++) {
      const [a, b, c] = nodes[i], s = w.getBlock(a, b, c);
      R.computed.add(pk(a, b, c));
      if ((meta(s) & 15) !== pw[i]) { w.setBlock(a, b, c, S(B.spark_wire, pw[i]), { quiet: true }); changed.push(nodes[i]); }
    }
  } finally { R.wireWriting = false; }
  for (const [a, b, c] of changed) notifyPower(w, a, b, c);
}

// ------------------------------------------------------------------ the update queue
function queue(w, x, y, z) {
  const R = st(w), k = pk(x, y, z);
  if (R.qset.has(k)) return;
  R.qset.add(k); R.queue.push(x, y, z);
  if (!R.flushing) flush(w);
}
function flush(w) {
  const R = st(w);
  R.flushing = true;
  let n = 0;
  try {
    for (let i = 0; i < R.queue.length; i += 3) {
      const x = R.queue[i], y = R.queue[i + 1], z = R.queue[i + 2];
      R.qset.delete(pk(x, y, z));
      if (++n > 50000) { console.warn('spark: too many updates in one tick'); break; }
      update(w, x, y, z);
    }
  } finally { R.queue.length = 0; R.qset.clear(); R.computed.clear(); R.flushing = false; }
}
// a component's output changed: update its neighbours and theirs (signals pass through one conductor)
function notifyPower(w, x, y, z) {
  const R = st(w);
  for (let d = 0; d < 6; d++) {
    const ax = x + D6[d][0], ay = y + D6[d][1], az = z + D6[d][2];
    if (RSB[id(w.getBlock(ax, ay, az))] && !R.computed.has(pk(ax, ay, az))) queue(w, ax, ay, az);
    for (let e = 0; e < 6; e++) {
      if (e === opp(d)) continue;
      const bx = ax + D6[e][0], by = ay + D6[e][1], bz = az + D6[e][2];
      if (RSB[id(w.getBlock(bx, by, bz))] && !R.computed.has(pk(bx, by, bz))) queue(w, bx, by, bz);
    }
  }
}
// scheduler: delayed component ticks
function schedule(w, x, y, z, delay) {
  const R = st(w), k = pk(x, y, z);
  if (R.set.has(k)) return false;
  R.set.add(k);
  const t = w.ticks + Math.max(1, delay);
  let a = R.sched.get(t); if (!a) R.sched.set(t, a = []);
  a.push(k);
  return true;
}
const scheduled = (w, x, y, z) => st(w).set.has(pk(x, y, z));

// ------------------------------------------------------------------ immediate reactions (neighbour changed)
function update(w, x, y, z) {
  const s = w.getBlock(x, y, z), def = BL[id(s)], m = meta(s);
  if (!def.rs && !def.door) return;
  switch (def.rs || 'door') {
    case 'wire': return wireUpdate(w, x, y, z);
    case 'torch': { const a = D6[attachDir(s)], lit = id(s) === B.spark_torch; if (powered(w, x + a[0], y + a[1], z + a[2]) === lit) schedule(w, x, y, z, 2); return; }
    case 'repeater': {
      const lock = repLocked(w, x, y, z, s);
      if (lock !== !!(m & 32)) { w.setBlock(x, y, z, s ^ S(0, 32)); return; }
      if (lock) return;
      if (repInput(w, x, y, z, s) !== !!(m & 16)) schedule(w, x, y, z, (((m >> 2) & 3) + 1) * 2);
      return;
    }
    case 'comparator': { const o = cmpCompute(w, x, y, z, s); if (o !== cmpOut(w, x, y, z) || (o > 0) !== !!(m & 8)) schedule(w, x, y, z, 2); return; }
    case 'lamp': {
      const p = powered(w, x, y, z), lit = id(s) === B.lit_spark_lamp;
      if (p && !lit) w.setBlock(x, y, z, S(B.lit_spark_lamp));
      else if (!p && lit) schedule(w, x, y, z, 4);
      return;
    }
    case 'piston': return pistonCheck(w, x, y, z, s);
    case 'head': { // a head without its piston goes
      const b = D6[opp((m & 7) % 6)], base = w.getBlock(x + b[0], y + b[1], z + b[2]);
      if (!(BL[id(base)].rs === 'piston' && (meta(base) & 8) && (meta(base) & 7) === (m & 7))) w.setBlock(x, y, z, 0);
      return;
    }
    case 'dispenser': case 'dropper': case 'crafter': {
      const p = qcPowered(w, x, y, z);
      if (p && !(m & 8)) { w.setBlock(x, y, z, s | S(0, 8), { quiet: true }); schedule(w, x, y, z, 4); }
      else if (!p && (m & 8)) w.setBlock(x, y, z, s & ~S(0, 8), { quiet: true });
      return;
    }
    case 'hopper': { const p = powered(w, x, y, z); if (p !== !!(m & 8)) w.setBlock(x, y, z, p ? s | S(0, 8) : s & ~S(0, 8), { quiet: true }); return; }
    case 'note': {
      const p = powered(w, x, y, z);
      if (p !== !!(m & 32)) { w.setBlock(x, y, z, p ? s | S(0, 32) : s & ~S(0, 32), { quiet: true }); if (p) playNote(w, x, y, z); }
      return;
    }
    case 'tnt': if (powered(w, x, y, z)) w.primeTnt(x, y, z, 80); return;
    case 'door': {
      let lx = x, ly = y, ls = s;
      if (m & 8) { ly = y - 1; ls = w.getBlock(x, ly, z); if (!BL[id(ls)].door) return; }
      const lm = meta(ls), p = powered(w, lx, ly, z) || powered(w, lx, ly + 1, z);
      if (p === !!(lm & 16)) return;
      const open = !!(lm & 4);
      w.setBlock(lx, ly, z, ls ^ S(0, 16), { quiet: true });
      if (open !== p) { w.toggleDoor(lx, ly, z); VF.sfx(p ? 'door' : 'door_close', x + 0.5, ly + 1, z + 0.5, 0.8, def.rs === 'door' ? 0.8 : 1); }
      return;
    }
    case 'trapdoor': case 'gate': {
      const p = powered(w, x, y, z);
      if (p === !!(m & 16)) return;
      let ns = s ^ S(0, 16);
      if (!!(m & 4) !== p) { ns ^= S(0, 4); VF.sfx(p ? 'door' : 'door_close', x + 0.5, y + 0.5, z + 0.5, 0.7, def.iron ? 0.8 : 1.1); }
      w.setBlock(x, y, z, ns);
      return;
    }
    case 'hook': return hookUpdate(w, x, y, z);
    case 'prail': if (VF.Rails) VF.Rails.powerUpdate(w, x, y, z); return;
  }
}

// ------------------------------------------------------------------ scheduled ticks
function tick(w, x, y, z) {
  const s = w.getBlock(x, y, z), def = BL[id(s)], m = meta(s);
  switch (def.rs) {
    case 'torch': {
      const a = D6[attachDir(s)], p = powered(w, x + a[0], y + a[1], z + a[2]), lit = id(s) === B.spark_torch, R = st(w), k = pk(x, y, z);
      if (lit && p) { // turning off: too many flips in 3 seconds burns it out for 8 s (the classic rules)
        const L = (R.burn.get(k) || []).filter(t => w.ticks - t < 60); L.push(w.ticks); R.burn.set(k, L);
        w.setBlock(x, y, z, S(B.unlit_spark_torch, m));
        if (L.length >= 8) { VF.sfx('fizz', x + 0.5, y + 0.6, z + 0.5, 0.5); smoke(w, x, y, z); R.burn.set(k, [-1e9]); R.burnt = R.burnt || new Map(); R.burnt.set(k, w.ticks + 160); schedule(w, x, y, z, 160); }
      } else if (!lit && !p) {
        const bt = R.burnt && R.burnt.get(k);
        if (bt && w.ticks < bt) { schedule(w, x, y, z, bt - w.ticks); return; }
        if (bt) R.burnt.delete(k);
        w.setBlock(x, y, z, S(B.spark_torch, m));
      }
      return;
    }
    case 'repeater': {
      if (m & 32) return;
      const inp = repInput(w, x, y, z, s);
      if ((m & 16) && !inp) setOut(w, x, y, z, s & ~S(0, 16), H4[m & 3]);
      else if (!(m & 16)) { setOut(w, x, y, z, s | S(0, 16), H4[m & 3]); if (!inp) schedule(w, x, y, z, (((m >> 2) & 3) + 1) * 2); }
      return;
    }
    case 'comparator': {
      const o = cmpCompute(w, x, y, z, s), be = cmpBE(w, x, y, z);
      const changed = be && be.out !== o;
      if (be) be.out = o;
      const ns = o > 0 ? s | S(0, 8) : s & ~S(0, 8);
      if (ns !== s) w.setBlock(x, y, z, ns, { quiet: true });
      if (changed || ns !== s) notifyOut(w, x, y, z, H4[m & 3]);
      return;
    }
    case 'lamp': if (id(s) === B.lit_spark_lamp && !powered(w, x, y, z)) w.setBlock(x, y, z, S(B.spark_lamp)); return;
    case 'button': if (m & 8) { w.setBlock(x, y, z, s & ~S(0, 8)); VF.sfx('click', x + 0.5, y + 0.5, z + 0.5, 0.5, 0.6); } return;
    case 'plate': return plateCheck(w, x, y, z, s);
    case 'target': if (m & 15) w.setBlock(x, y, z, S(B.target)); return;
    case 'observer': {
      if (!(m & 8)) { w.setBlock(x, y, z, s | S(0, 8)); schedule(w, x, y, z, 2); }
      else w.setBlock(x, y, z, s & ~S(0, 8));
      notifyOut(w, x, y, z, opp(m & 7));
      return;
    }
    case 'moving': return finishMove(w, x, y, z);
    case 'piston': if (m & 16) { w.setBlock(x, y, z, s & ~S(0, 16), { quiet: true }); w.markDirtyBox(x, y, z, x, y, z); } return;
    case 'dispenser': case 'dropper': return dispense(w, x, y, z, s);
    case 'crafter': return craft(w, x, y, z, s);
    case 'tripwire': return tripCheck(w, x, y, z, s);
    case 'detector': if (VF.Rails) VF.Rails.detectorTick(w, x, y, z); return;
    case 'lectern': if (m & 8) w.setBlock(x, y, z, s & ~S(0, 8)); return; // the 2-tick pulse ends
    case 'hush': return hushTick(w, x, y, z, s);
  }
}
// a diode or observer changed its output: update the block in front and that block's neighbours
function setOut(w, x, y, z, ns, d) { w.setBlock(x, y, z, ns, { quiet: true }); w.markDirtyBox(x, y, z, x, y, z); notifyOut(w, x, y, z, d); }
function notifyOut(w, x, y, z, d) {
  const fx = x + D6[d][0], fy = y + D6[d][1], fz = z + D6[d][2];
  queue(w, fx, fy, fz);
  for (let e = 0; e < 6; e++) if (e !== opp(d)) { const a = fx + D6[e][0], b = fy + D6[e][1], c = fz + D6[e][2]; if (RSB[id(w.getBlock(a, b, c))]) queue(w, a, b, c); }
  w.neighborChanged(fx, fy, fz);
}
function smoke(w, x, y, z) { const em = w.rsEnts; if (em) em.puff(x + 0.5, y + 0.7, z + 0.5, 6, [0.4, 0.4, 0.4], 0.3, 0.05); }

// ------------------------------------------------------------------ repeaters and comparators
function repInput(w, x, y, z, s) {
  const out = H4[meta(s) & 3], b = D6[opp(out)];
  return sig(w, x + b[0], y + b[1], z + b[2], out) > 0;
}
function sideDirs(s) { const f = meta(s) & 3; return [H4[(f + 1) & 3], H4[(f + 3) & 3]]; }
function repLocked(w, x, y, z, s) { // a powered repeater or comparator pointing into its side
  for (const d of sideDirs(s)) {
    const nx = x + D6[d][0], nz = z + D6[d][2], n = w.getBlock(nx, y, nz);
    if (isDiode(n) && H4[meta(n) & 3] === opp(d) && weak(w, nx, y, nz, n, opp(d)) > 0) return true;
  }
  return false;
}
function cmpBE(w, x, y, z) {
  const c = w.chunkAt(x, z); if (!c || c.state < 2) return null;
  const i = ((y + 64) << 8) | ((z & 15) << 4) | (x & 15);
  let be = c.blockEntities.get(i);
  if (!be && id(c.blocks[i]) === B.comparator) c.blockEntities.set(i, be = { type: 'comparator', out: 0 });
  return be;
}
function cmpOut(w, x, y, z) { const be = cmpBE(w, x, y, z); return be ? be.out : 0; }
// what a comparator reads from a block behind it: containers by fullness (the classic rules), a star portal frame with its eye: 15
function analog(w, x, y, z) {
  const s = w.getBlock(x, y, z), def = BL[id(s)];
  if (id(s) === B.star_portal_frame) return (meta(s) & 4) ? 15 : 0;
  if (def.rs === 'hush') return (meta(s) & 16) ? st(w).hushFreq.get(pk(x, y, z)) || 0 : 0; // the last vibration's frequency
  if (def.rs === 'lectern') { const be = w.getBlockEntity(x, y, z); return be && be.book ? be.page + 1 : 0; } // pages 1-15
  if (def.rs === 'jukebox') { const be = w.getBlockEntity(x, y, z), d = be && be.items[0] && VF.ITEMS[be.items[0].id].disc; return d ? d.n : 0; }
  if (def.rs === 'detector') { // the railcart on it: how full its chest or hopper is
    const c = (meta(s) & 8) && VF.Rails && VF.Rails.cartsAt(w, x, y, z).find(e => e.cartItems);
    return c ? fullness(c.cartItems) : 0;
  }
  if (def.interact === 'chest' || def.interact === 'furnace' || def.interact === 'container' || def.interact === 'brewing') {
    const be = w.getBlockEntity(x, y, z); if (!be) return 0;
    return fullness(be.items);
  }
  return -1;
}
function fullness(items) { // classic comparator formula
  let f = 0, any = false;
  for (const it of items) if (it) { any = true; f += it.count / VF.maxStack(it); }
  return any ? Math.floor(1 + f / items.length * 14) : 0;
}
function cmpCompute(w, x, y, z, s) {
  const m = meta(s), out = H4[m & 3], b = D6[opp(out)], bx = x + b[0], bz = z + b[2];
  let a = sig(w, bx, y, bz, out);
  const an = analog(w, bx, y, bz);
  if (an >= 0) a = an;
  else if (a < 15 && COND[id(w.getBlock(bx, y, bz))]) { const a2 = analog(w, bx + b[0], y, bz + b[2]); if (a2 >= 0) a = Math.max(a, a2); }
  let side = 0;
  for (const d of sideDirs(s)) {
    const nx = x + D6[d][0], nz = z + D6[d][2], n = w.getBlock(nx, y, nz), nd = BL[id(n)];
    const v = nd.rs === 'wire' ? meta(n) & 15 : nd.rs === 'block' ? 15 : isDiode(n) ? weak(w, nx, y, nz, n, opp(d)) : SOURCE[id(n)] ? strong(w, nx, y, nz, n, opp(d)) : 0;
    side = Math.max(side, v);
  }
  return (m & 4) ? Math.max(0, a - side) : (a >= side ? a : 0);
}
// a container changed: comparators next to it (or one block further through a conductor) look again
function containerChanged(w, x, y, z) {
  for (let d = 2; d < 6; d++) {
    for (const k of [1, 2]) {
      const nx = x + D6[d][0] * k, nz = z + D6[d][2] * k;
      if (id(w.getBlock(nx, y, nz)) === B.comparator) queue(w, nx, y, nz);
    }
  }
}

// ------------------------------------------------------------------ observers
function observe(w, x, y, z) { // the block at (x,y,z) changed: observers looking at it fire
  for (let d = 0; d < 6; d++) {
    const ox = x + D6[d][0], oy = y + D6[d][1], oz = z + D6[d][2], o = w.getBlock(ox, oy, oz);
    if (id(o) === B.observer && (meta(o) & 7) === opp(d) && !(meta(o) & 8)) schedule(w, ox, oy, oz, 2);
  }
}

// ------------------------------------------------------------------ pressure plates, tripwire, targets
function plateWant(w, x, y, z, s, ents) {
  const def = BL[id(s)], em = w.rsEnts;
  if (!em) return 0;
  const box = [x + T16(1), y, z + T16(1), x + T16(15), y + 0.25, z + T16(15)];
  let n = 0;
  for (const e of ents || [em.player, ...em.list]) {
    if (!e || e instanceof MovingBlock || e.dead || e.deathTime || (e === em.player && (!e.alive || e.mode === 'spectator'))) continue;
    if (def.mobsOnly && !(e === em.player || e.isMob)) continue;
    const b = e.bb();
    if (b[0] < box[3] && b[3] > box[0] && b[1] < box[4] && b[4] > box[1] && b[2] < box[5] && b[5] > box[2]) n++;
  }
  if (!n) return 0;
  return def.weighted ? Math.min(15, Math.ceil(n / def.weighted)) : 15;
}
function plateCheck(w, x, y, z, s) {
  const want = plateWant(w, x, y, z, s), have = meta(s) & 15;
  if (want !== have) {
    w.setBlock(x, y, z, S(id(s), want));
    if (!want !== !have) VF.sfx('click', x + 0.5, y + 0.1, z + 0.5, 0.4, want ? 0.6 : 0.5);
  }
  if (want) schedule(w, x, y, z, BL[id(s)].weighted ? 10 : 20);
}
// entities touching plates and tripwire (called each tick)
function entityScan(w, em) {
  const R = st(w), list = [em.player, ...em.list];
  for (const e of list) {
    if (!e || e instanceof MovingBlock || e.dead || e.deathTime) continue;
    if (e === em.player && !e.alive) continue;
    const b = e.bb(), x0 = Math.floor(b[0]), x1 = Math.floor(b[3] - 1e-6), z0 = Math.floor(b[2]), z1 = Math.floor(b[5] - 1e-6), y = Math.floor(b[1] + 0.01);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const s = w.getBlock(x, y, z), r = BL[id(s)].rs;
      if (r === 'plate') { if (!(meta(s) & 15) && !scheduled(w, x, y, z)) plateCheck(w, x, y, z, s); }
      else if (r === 'tripwire' && !(meta(s) & 1) && b[1] < y + 0.15) {
        w.setBlock(x, y, z, s | S(0, 1), { quiet: true }); tripChanged(w, x, y, z); schedule(w, x, y, z, 10);
      }
    }
  }
}
function tripCheck(w, x, y, z, s) {
  const em = w.rsEnts;
  let on = false;
  if (em) for (const e of [em.player, ...em.list]) {
    if (!e || e.dead || e.deathTime || (e === em.player && !e.alive)) continue;
    const b = e.bb();
    if (b[0] < x + 1 && b[3] > x && b[2] < z + 1 && b[5] > z && b[1] < y + 0.15 && b[4] > y) { on = true; break; }
  }
  if (on) { schedule(w, x, y, z, 10); return; }
  if (meta(s) & 1) { w.setBlock(x, y, z, s & ~S(0, 1), { quiet: true }); tripChanged(w, x, y, z); }
}
// find the hooks on the line through a tripwire and update them
function tripChanged(w, x, y, z) {
  for (const d of [2, 3, 4, 5]) for (let i = 1; i <= 41; i++) {
    const nx = x + D6[d][0] * i, nz = z + D6[d][2] * i, n = w.getBlock(nx, y, nz);
    if (id(n) === B.tripwire) continue;
    if (id(n) === B.tripwire_hook) hookUpdate(w, nx, y, nz);
    break;
  }
}
// a hook looks along its facing for a hook facing back with only tripwire between (up to 40); then both are hooked up,
// and on while any tripwire between them is pressed
function hookUpdate(w, x, y, z) {
  const s = w.getBlock(x, y, z); if (id(s) !== B.tripwire_hook) return;
  const f = meta(s) & 3, d = H4[f], wires = [];
  let other = null;
  for (let i = 1; i <= 41; i++) {
    const nx = x + D6[d][0] * i, nz = z + D6[d][2] * i, n = w.getBlock(nx, y, nz);
    if (id(n) === B.tripwire) { wires.push([nx, nz, n]); continue; }
    if (id(n) === B.tripwire_hook && (meta(n) & 3) === ((f + 2) & 3) && wires.length) other = [nx, nz, n];
    break;
  }
  const att = !!other, on = att && wires.some(q => meta(q[2]) & 1);
  const set = (hx, hz, hs) => {
    const ns = (hs & ~S(0, 12)) | S(0, (att ? 4 : 0) | (on ? 8 : 0));
    if (ns !== hs) {
      w.setBlock(hx, y, hz, ns, { quiet: true }); notifyPower(w, hx, y, hz); w.markDirtyBox(hx, y, hz, hx, y, hz);
      if (!!(ns >>> 10 & 8) !== !!(meta(hs) & 8)) VF.sfx('click', hx + 0.5, y + 0.5, hz + 0.5, 0.4, on ? 0.6 : 0.5);
      else if (!!(meta(ns) & 4) !== !!(meta(hs) & 4)) VF.sfx('click', hx + 0.5, y + 0.5, hz + 0.5, 0.3, att ? 0.9 : 0.7);
    }
  };
  set(x, z, s);
  if (other) set(other[0], other[1], other[2]);
  for (const [nx, nz, n] of wires) { const ns = att ? n | S(0, 2) : n & ~S(0, 2); if (ns !== n) w.setBlock(nx, y, nz, ns, { quiet: true }); }
}
// a projectile hit a block (mobs.js): targets light up by how close to the middle of the face it landed
function projectileHit(w, bh, proj) {
  if (!bh || id(bh.state) !== B.target) return;
  const px = bh.px !== undefined ? bh.px : proj.x, py = bh.py !== undefined ? bh.py : proj.y, pz = bh.pz !== undefined ? bh.pz : proj.z;
  const fx = Math.abs(px - bh.x - 0.5), fy = Math.abs(py - bh.y - 0.5), fz = Math.abs(pz - bh.z - 0.5);
  const dd = bh.nx ? Math.max(fy, fz) : bh.ny ? Math.max(fx, fz) : Math.max(fx, fy);
  const p = Math.max(1, Math.ceil(15 * Math.max(0, Math.min(1, (0.5 - dd) / 0.5))));
  w.setBlock(bh.x, bh.y, bh.z, S(B.target, p));
  const R = st(w); R.set.delete(pk(bh.x, bh.y, bh.z));
  schedule(w, bh.x, bh.y, bh.z, proj instanceof VF.Arrow ? 20 : 8);
}

// ------------------------------------------------------------------ tone blocks (classic instruments by the block below)
const INSTR = n => {
  const b = BL[id(n)], nm = b.name;
  if (nm === 'gold_block') return 'bell'; if (nm === 'clay') return 'flute'; if (nm === 'packed_ice') return 'chime';
  if (nm.endsWith('_wool')) return 'guitar'; if (nm === 'bone_block') return 'xylophone'; if (nm === 'iron_block') return 'iron_xylophone';
  if (nm === 'wraith_sand') return 'cow_bell'; if (nm === 'pumpkin' || nm === 'carved_pumpkin') return 'didgeridoo'; if (nm === 'emerald_block') return 'bit';
  if (nm === 'hay_block') return 'banjo'; if (nm === 'lightstone') return 'pling';
  if (b.gravity && b.tool === 'shovel') return 'snare';
  if (nm.includes('glass') || nm === 'tide_lantern') return 'hat';
  if (b.tool === 'axe' && b.fuel) return 'bass';
  if (b.tool === 'pickaxe' && VF.OPAQUE[b.id]) return 'basedrum';
  return 'harp';
};
function playNote(w, x, y, z) {
  if (id(w.getBlock(x, y + 1, z))) return; // needs air above
  const n = meta(w.getBlock(x, y, z)) & 31, ins = INSTR(w.getBlock(x, y - 1, z));
  VF.sfx('note_' + ins, x + 0.5, y + 0.5, z + 0.5, 3, Math.pow(2, (n - 12) / 12), true); // exact pitch, heard 48 blocks away
  const em = w.rsEnts, h = n / 24;
  if (em) em.effectParticle(x + 0.5, y + 1.2, z + 0.5, [Math.max(0, Math.sin(h * 6.28) * 0.65 + 0.35), Math.max(0, Math.sin((h + 0.333) * 6.28) * 0.65 + 0.35), Math.max(0, Math.sin((h + 0.667) * 6.28) * 0.65 + 0.35)]);
}

// ------------------------------------------------------------------ daylight detectors (classic formula)
function daylightPower(w, x, y, z, inverted) {
  if (w.dim !== 'frontier' && w.dim !== 'sere') return inverted ? 15 : 0; // (the Sere has a sun)
  let sky = w.topY(x, z) <= y + 1 ? 15 : 0;
  if (!sky) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.topY(x + dx, z + dz) <= y + 1) { sky = 14; break; }
  const t = VF.solarTime(w.time), d0 = ((t / 24000 - 0.25) % 1 + 1) % 1, ang = (d0 * 2 + (0.5 - Math.cos(d0 * Math.PI) / 2)) / 3; // celestial angle
  const wt = w.weather || {}, rain = wt.rainLevel || 0, thunder = wt.thunderLevel || 0;
  const bright = Math.max(0, Math.min(1, Math.cos(ang * Math.PI * 2) * 2 + 0.5));
  const darken = Math.floor((1 - bright * (1 - rain * 5 / 16) * (1 - thunder * 5 / 16)) * 11);
  let i = sky - darken;
  if (inverted) i = 15 - i;
  else if (i > 0) { let f = ang * Math.PI * 2; f += ((f < Math.PI ? 0 : Math.PI * 2) - f) * 0.2; i = Math.round(i * Math.cos(f)); }
  return Math.max(0, Math.min(15, i));
}

// ------------------------------------------------------------------ containers (dispensers, droppers, hoppers, crafters)
function container(w, x, y, z) {
  const def = BL[id(w.getBlock(x, y, z))];
  if (def.rs === 'jukebox') return w.getBlockEntity(x, y, z);
  if (def.interact !== 'chest' && def.interact !== 'furnace' && def.interact !== 'container' && def.interact !== 'brewing') {
    const c = VF.Rails && !COND[id(w.getBlock(x, y, z))] && VF.Rails.cartsAt(w, x, y, z).find(e => e.cartItems); // a chest or hopper railcart in that block
    return c ? { items: c.cartItems, cart: c } : null;
  }
  return w.getBlockEntity(x, y, z);
}
// put one item of `stack` into a container (from direction `from`: furnaces take input from above, fuel from the sides)
function insertOne(w, x, y, z, stack, from) {
  const be = container(w, x, y, z); if (!be) return false;
  const def = BL[id(w.getBlock(x, y, z))], one = VF.copyStack(stack, 1);
  let slots = be.items.map((_, i) => i);
  if (def.rs === 'jukebox') { // one disc, and it starts playing
    if (be.items[0] || !VF.ITEMS[stack.id].disc) return false;
    be.items[0] = one; jukeStart(w, x, y, z, be); return true;
  }
  if (def.interact === 'furnace') {
    if (from === 1) { if (!VF.Recipes.smelt(stack.id) || !VF.cookable(def.cook, stack.id)) return false; slots = [0]; }
    else { if (!(VF.ITEMS[stack.id].fuel > 0)) return false; slots = [1]; }
  }
  if (def.interact === 'brewing') { // brewing.js: ingredient from above; flamewisp powder and bottles from the sides
    const B2 = VF.Brewing; if (!B2) return false;
    if (from === 1) { if (!B2.isIngredient(stack)) return false; slots = [3]; }
    else if (stack.id === VF.I.flamewisp_powder) slots = [4];
    else if (B2.isBottle(stack)) { const i = [0, 1, 2].find(k => !be.items[k]); if (i === undefined) return false; be.items[i] = one; containerChanged(w, x, y, z); return true; }
    else return false;
  }
  for (const i of slots) {
    const c = be.items[i];
    if (c && VF.sameItem(c, one) && c.count < VF.maxStack(c)) { c.count++; containerChanged(w, x, y, z); return true; }
  }
  for (const i of slots) if (!be.items[i]) { be.items[i] = one; containerChanged(w, x, y, z); return true; }
  return false;
}
function dropFrom(w, x, y, z, d, stack) {
  const em = w.rsEnts; if (!em) return;
  const v = D6[d];
  em.spawnItem(x + 0.5 + v[0] * 0.7, y + 0.5 + v[1] * 0.7 - (d >= 2 ? 0.15 : 0), z + 0.5 + v[2] * 0.7, stack,
    [v[0] * 0.2 + (Math.random() - 0.5) * 0.04, v[1] * 0.2 + (d >= 2 ? 0.1 : 0), v[2] * 0.2 + (Math.random() - 0.5) * 0.04]);
}
function pickSlot(be) { const full = be.items.map((s, i) => s ? i : -1).filter(i => i >= 0); return full.length ? full[Math.floor(Math.random() * full.length)] : -1; }
function take1(be, i) { const s = be.items[i], one = VF.copyStack(s, 1); if (--s.count <= 0) be.items[i] = null; return one; }
function dispense(w, x, y, z, s) {
  const be = w.getBlockEntity(x, y, z); if (!be) return;
  const d = meta(s) & 7, v = D6[d], fx = x + v[0], fy = y + v[1], fz = z + v[2], i = pickSlot(be);
  if (i < 0) { VF.sfx('click', x + 0.5, y + 0.5, z + 0.5, 0.5, 1.2); return; }
  const stack = be.items[i], def = VF.ITEMS[stack.id], em = w.rsEnts, cx = x + 0.5 + v[0] * 0.7, cy = y + 0.5 + v[1] * 0.7, cz = z + 0.5 + v[2] * 0.7;
  const done = (snd = 'click', pitch = 1) => { VF.sfx(snd, x + 0.5, y + 0.5, z + 0.5, 0.6, pitch); containerChanged(w, x, y, z); if (em) em.puff(cx, cy, cz, 4, [0.5, 0.5, 0.5], 0.2, 0.03); };
  if (BL[id(s)].rs === 'dropper') { // droppers only drop, or pass the item into a container in front
    if (container(w, fx, fy, fz)) { if (insertOne(w, fx, fy, fz, stack, opp(d))) take1(be, i); done(); return; }
    dropFrom(w, x, y, z, d, take1(be, i)); done(); return;
  }
  const spread = () => (Math.random() - 0.5) * 0.06, fb = id(w.getBlock(fx, fy, fz));
  if (em && def.cart && VF.Rails) { const ry = VF.Rails.isRail(w.getBlock(fx, fy, fz)) ? fy : VF.Rails.isRail(w.getBlock(fx, fy - 1, fz)) ? fy - 1 : null; // railcarts onto a rail in front
    if (ry !== null && VF.Rails.placeCart(w, em, fx, ry, fz, def.cart, 0)) { take1(be, i); done(); return; } }
  if (em && def.boat && VF.Boats && VF.Boats.dispense(w, em, fx, fy, fz, def.name)) { take1(be, i); done(); return; } // boats onto water in front (boats.js)
  if (em && (def.name === 'arrow' || def.tipped)) { const a = em.spawnArrow(cx, cy, cz, v[0] * 1.1 + spread(), v[1] * 1.1 + 0.1 + spread(), v[2] * 1.1 + spread(), null, 2, true, false); if (stack.potion) a.potion = stack.potion; take1(be, i); done('bow', 1.2); return; }
  if (em && def.name === 'fire_charge' && VF.THROWN.small_fireball) { em.spawnThrown('small_fireball', cx, cy, cz, v[0] * 0.5 + spread(), v[1] * 0.5 + spread(), v[2] * 0.5 + spread(), null); take1(be, i); done('charge'); return; }
  if (em && def.firework) { em.spawnThrown('firework', cx, cy, cz, v[0] * 0.5, v[1] * 0.5 + 0.05, v[2] * 0.5, null, { life: 10 * ((stack.flight || 1) + 1) + Math.floor(Math.random() * 12) }); take1(be, i); done('firework_launch'); return; }
  if (em && def.throwable && def.throwable !== 'warp_pearl') { em.spawnThrown(def.throwable, cx, cy, cz, v[0] * 1.1 + spread(), v[1] * 1.1 + 0.1 + spread(), v[2] * 1.1 + spread(), null, def.potionItem ? { potion: stack.potion || 'water', lingering: def.potionItem === 'lingering' } : undefined); take1(be, i); done('bow', 1.4); return; }
  if (def.name === 'water_bucket' || def.name === 'lava_bucket') {
    if (VF.REPLACEABLE[fb] && !(VF.FLUID[fb] && meta(w.getBlock(fx, fy, fz)) === 0)) {
      if (def.name === 'water_bucket' && w.dim === 'cinder') VF.sfx('fizz', fx + 0.5, fy + 0.5, fz + 0.5, 0.8);
      else w.setBlock(fx, fy, fz, S(def.name === 'water_bucket' ? B.water : B.lava));
      be.items[i] = VF.makeStack('bucket'); done(def.name === 'water_bucket' ? 'bucket_empty' : 'lava'); return;
    }
  }
  if (def.name === 'bucket' && VF.FLUID[fb] && meta(w.getBlock(fx, fy, fz)) === 0) {
    w.setBlock(fx, fy, fz, 0);
    const full = VF.makeStack(fb === B.water ? 'water_bucket' : 'lava_bucket');
    take1(be, i);
    if (!be.items[i]) be.items[i] = full; else if (!insertOne(w, x, y, z, full)) dropFrom(w, x, y, z, d, full);
    done('bucket_fill'); return;
  }
  if (def.igniter === 'flint') {
    if (fb === B.tnt) w.primeTnt(fx, fy, fz, 80);
    else if (w.canPlaceFire(fx, fy, fz)) w.setFire(fx, fy, fz);
    else { done('click', 1.2); return; }
    stack.damage = (stack.damage || 0) + 1; if (stack.damage >= def.durability) be.items[i] = null;
    done('ignite'); return;
  }
  if (def.isBlock && def.block === B.tnt && w.hooks.primeTnt) { if (!fb || VF.REPLACEABLE[fb]) { take1(be, i); w.hooks.primeTnt(fx + 0.5, fy, fz + 0.5, 80); done('fuse'); return; } }
  if (em && def.spawnEgg) { em.spawnMob(def.spawnEgg, fx + 0.5, fy + (d === 0 ? -0.5 : 0), fz + 0.5, Math.random() * 6.28, { persistent: true }); take1(be, i); done(); return; }
  if (em && (def.horseArmor || def.name === 'saddle' || def.name === 'chest' || def.name.endsWith('_carpet')) && VF.HorseGear && VF.HorseGear.dispense(em, fx, fy, fz, stack)) { take1(be, i); done(); return; } // onto a tamed horse in front
  if (em && (def.armor || def.glider)) { // armor onto the player in front
    const P = em.player, slot = def.armor ? def.armor.slot : 1;
    if (P && P.alive && Math.floor(P.x) === fx && Math.floor(P.z) === fz && (Math.floor(P.y) === fy || Math.floor(P.y + 1) === fy) && !P.inv.armor[slot]) {
      P.inv.armor[slot] = take1(be, i); VF.sfx('armor_equip', P.x, P.y + 1, P.z, 0.8); done(); return;
    }
  }
  if (em && def.name === 'shears') {
    const sheep = em.list.find(e => e.isMob && e.type === 'sheep' && !e.sheared && !e.deathTime && Math.floor(e.x) === fx && Math.floor(e.z) === fz && Math.abs(e.y - fy) < 1.5);
    if (sheep) {
      const wool = (VF.SHEEP_COLORS && VF.SHEEP_COLORS[sheep.color] && VF.SHEEP_COLORS[sheep.color][0]) || 'white_wool';
      sheep.sheared = true; em.spawnItem(sheep.x, sheep.y + 1, sheep.z, VF.makeStack(wool, 1 + Math.floor(Math.random() * 3)));
      VF.sfx('shears', sheep.x, sheep.y + 1, sheep.z, 0.8);
      stack.damage = (stack.damage || 0) + 1; if (stack.damage >= def.durability) be.items[i] = null;
      done(); return;
    }
  }
  dropFrom(w, x, y, z, d, take1(be, i)); done();
}
// crafter (the classic rules): on a pulse, crafts its 3x3 grid once and puts the result out of its face
function craft(w, x, y, z, s) {
  const be = w.getBlockEntity(x, y, z); if (!be) return;
  const r = VF.Recipes.match(be.items, 3), d = meta(s) & 7, v = D6[d];
  if (!r || (VF.ITEMS[r.id] && VF.ITEMS[r.id].hidden)) { VF.sfx('click', x + 0.5, y + 0.5, z + 0.5, 0.5, 1.2); return; }
  const out = Object.assign({ id: r.id, count: r.count, damage: 0 }, r.data || null);
  for (let i = 0; i < 9; i++) if (be.items[i]) {
    const it = be.items[i], nm = VF.ITEMS[it.id].name;
    if (--it.count <= 0) be.items[i] = /_bucket$/.test(nm) && nm !== 'bucket' ? VF.makeStack('bucket') : null;
  }
  const fx = x + v[0], fy = y + v[1], fz = z + v[2];
  if (container(w, fx, fy, fz)) { let n = out.count; while (n > 0 && insertOne(w, fx, fy, fz, out, opp(d))) n--; if (n > 0) dropFrom(w, x, y, z, d, VF.copyStack(out, n)); }
  else dropFrom(w, x, y, z, d, out);
  VF.sfx('crafter', x + 0.5, y + 0.5, z + 0.5, 0.7); containerChanged(w, x, y, z);
}
// hoppers: every 8 ticks pass one item on (out of the spout) and take one in (from the container above or items lying on top)
function hopperTick(w, x, y, z) {
  const s = w.getBlock(x, y, z);
  if (id(s) !== B.hopper) return false;
  const be = w.getBlockEntity(x, y, z); if (!be) return false;
  if (be.cd > 0) { be.cd--; return true; }
  if (meta(s) & 8) return true; // locked by spark
  let did = false;
  const d = meta(s) & 7, v = D6[d], fx = x + v[0], fy = y + v[1], fz = z + v[2];
  if (container(w, fx, fy, fz)) {
    for (let i = 0; i < be.items.length; i++) {
      const it = be.items[i];
      if (it && insertOne(w, fx, fy, fz, it, opp(d))) { if (--it.count <= 0) be.items[i] = null; did = true; break; }
    }
  }
  const up = container(w, x, y + 1, z);
  if (up) {
    const def = BL[id(w.getBlock(x, y + 1, z))], from = def.interact === 'furnace' ? [2] : def.interact === 'brewing' ? [0, 1, 2] : up.items.map((_, i) => i);
    for (const i of from) { const it = up.items[i]; if (it && insertOne(w, x, y, z, it, 1)) { if (--it.count <= 0) up.items[i] = null; containerChanged(w, x, y + 1, z); did = true; break; } }
  } else if (!COND[id(w.getBlock(x, y + 1, z))] && w.rsEnts) {
    for (const e of w.rsEnts.list) {
      if (!(e instanceof VF.ItemEntity) || e.dead || !e.stack) continue;
      if (e.x < x || e.x > x + 1 || e.z < z || e.z > z + 1 || e.y < y + 0.6 || e.y > y + 1.7) continue;
      while (e.stack.count > 0 && insertOne(w, x, y, z, e.stack, 1)) e.stack.count--;
      if (e.stack.count <= 0) e.dead = true;
      did = true; break;
    }
  }
  if (did) { be.cd = 8; containerChanged(w, x, y, z); }
  return true;
}

// ------------------------------------------------------------------ pistons (the classic rules, simplified)
const IMMOVABLE = new Set(['obsidian', 'tearstone', 'enchanting_table', 'star_portal_frame', 'lectern', 'daylight_detector', 'respawn_anchor']);
const DESTROY_MODELS = new Set(['cross', 'torch', 'flat', 'rail', 'vine', 'fire', 'door', 'bed', 'carpet', 'snow', 'lantern', 'cactus', 'chime', 'portal']);
const DESTROY_RS = new Set(['wire', 'torch', 'lever', 'button', 'plate', 'repeater', 'comparator', 'hook', 'tripwire']);
function destroyable(s) {
  const b = id(s), d = BL[b];
  if (d.rs === 'moving') return false;
  return !!VF.FLUID[b] || (!d.solid && d.model !== 'rs') || DESTROY_MODELS.has(d.model) || DESTROY_RS.has(d.rs) || b === B.pumpkin || b === B.melon || b === B.dragon_egg || b === B.cobweb;
}
function movable(s) {
  const b = id(s), d = BL[b];
  if (!b || d.hardness < 0 || IMMOVABLE.has(d.name)) return false;
  if (d.interact === 'chest' || d.interact === 'furnace' || d.interact === 'container' || d.interact === 'brewing' || d.rs === 'head') return false;
  if (d.rs === 'piston' && (meta(s) & 24)) return false;
  return true;
}
const sticks = (a, b) => { const sa = BL[id(a)].sticky, sb = BL[id(b)].sticky; return (sa || sb) && !(sa && sb && sa !== sb); };
function resolve(w, px, py, pz, f, ext) {
  const pd = ext ? f : opp(f), k0 = pk(px, py, pz), v = D6[f];
  const sx = px + v[0] * (ext ? 1 : 2), sy = py + v[1] * (ext ? 1 : 2), sz = pz + v[2] * (ext ? 1 : 2), s0 = w.getBlock(sx, sy, sz);
  const list = [], set = new Set(), destroy = [], dset = new Set();
  if (!id(s0)) return { list, destroy };
  if (destroyable(s0)) { if (ext) destroy.push([sx, sy, sz]); return { list, destroy }; } // pulling leaves it; pushing breaks it
  if (!movable(s0)) return ext ? null : { list, destroy };
  const q = [[sx, sy, sz]];
  while (q.length) {
    const c = q.pop(), k = pk(c[0], c[1], c[2]);
    if (set.has(k)) continue;
    set.add(k); list.push(c);
    if (list.length > 12) return null;
    const s = w.getBlock(c[0], c[1], c[2]);
    for (let d = 0; d < 6; d++) {
      const nx = c[0] + D6[d][0], ny = c[1] + D6[d][1], nz = c[2] + D6[d][2], nk = pk(nx, ny, nz);
      if (set.has(nk)) continue;
      const n = w.getBlock(nx, ny, nz);
      if (d === pd) { // in front: must move too, or be broken, or it blocks
        if (nk === k0) return null;
        if (!id(n) || dset.has(nk)) continue;
        if (destroyable(n)) { destroy.push([nx, ny, nz]); dset.add(nk); continue; }
        if (!movable(n)) return null;
        q.push([nx, ny, nz]); continue;
      }
      if (nk === k0 || !id(n) || !movable(n) || destroyable(n) || !sticks(s, n)) continue; // slime and honey drag their neighbours
      q.push([nx, ny, nz]);
    }
  }
  return { list, destroy };
}
function pistonCheck(w, x, y, z, s) {
  const m = meta(s), f = m & 7, want = qcPowered(w, x, y, z, f), ext = !!(m & 8);
  if ((m & 16) && !ext && want) { s &= ~S(0, 16); } // re-extending mid-retraction
  if (want && !ext) extend(w, x, y, z, s, f);
  else if (!want && ext) retract(w, x, y, z, s, f);
  else if (ext) { // extended with no head (broken): the piston breaks too
    const v = D6[f], hs = w.getBlock(x + v[0], y + v[1], z + v[2]);
    if (id(hs) !== B.piston_head && id(hs) !== B.moving_piston) w.breakBlock(x, y, z, null);
  }
}
function moveBlocks(w, list, destroy, pd, extra) {
  const em = w.rsEnts, v = D6[pd];
  for (const [a, b, c] of destroy) w.breakBlock(a, b, c, null);
  const states = list.map(([a, b, c]) => w.getBlock(a, b, c));
  for (const [a, b, c] of list) w.setBlock(a, b, c, 0, { quiet: true });
  const moves = list.map((p, i) => [p, states[i]]);
  if (extra) moves.push(extra);
  for (const [[a, b, c], s] of moves) {
    const dx = a + v[0], dy = b + v[1], dz = c + v[2];
    w.setBlock(dx, dy, dz, S(B.moving_piston), { quiet: true });
    const ch = w.chunkAt(dx, dz);
    if (ch) ch.blockEntities.set(((dy + 64) << 8) | ((dz & 15) << 4) | (dx & 15), { type: 'moving', state: s });
    schedule(w, dx, dy, dz, 2);
    if (em) em.add(new MovingBlock(w, a, b, c, v, s, dx, dy, dz));
  }
  for (const [[a, b, c]] of moves) { w.notifyAround(a, b, c); observe(w, a, b, c); }
  // entities in the way ride along (slime blocks fling them)
  if (em) {
    const ents = [em.player, ...em.list].filter(e => e && !e.dead && !(e instanceof MovingBlock));
    for (const e of ents) {
      const eb = e.bb();
      let hit = false, slime = false;
      for (const [[a, b, c], s] of moves) {
        const dx = a + v[0], dy = b + v[1], dz = c + v[2];
        if (eb[0] < dx + 1 && eb[3] > dx && eb[1] < dy + 1.01 && eb[4] > dy && eb[2] < dz + 1 && eb[5] > dz) { hit = true; if (BL[id(s)].bounce) slime = true; }
      }
      if (!hit) continue;
      const nb = [eb[0] + v[0], eb[1] + v[1], eb[2] + v[2], eb[3] + v[0], eb[4] + v[1], eb[5] + v[2]];
      if (VF.Physics.boxFree(w, nb) || pd === 1) { e.x += v[0]; e.y += v[1]; e.z += v[2]; }
      if (slime) { e.vx += v[0]; e.vy += v[1] * 1; e.vz += v[2]; if (e === em.player) e.fallDistance = 0; }
      if (pd === 1 && e.vy < 0) e.vy = 0;
    }
  }
}
function extend(w, x, y, z, s, f) {
  const r = resolve(w, x, y, z, f, true);
  if (!r) return;
  w.setBlock(x, y, z, s | S(0, 8), { quiet: true });
  w.markDirtyBox(x, y, z, x, y, z);
  const head = S(B.piston_head, f | (BL[id(s)].sticky ? 8 : 0));
  moveBlocks(w, r.list, r.destroy, f, [[x, y, z], head]);
  VF.sfx('piston_out', x + 0.5, y + 0.5, z + 0.5, 0.6, 0.8 + Math.random() * 0.25);
}
function retract(w, x, y, z, s, f) {
  const v = D6[f], hx = x + v[0], hy = y + v[1], hz = z + v[2];
  w.setBlock(x, y, z, (s & ~S(0, 8)) | S(0, 16), { quiet: true }); // bit 16: still drawn extended while the head slides in
  w.markDirtyBox(x, y, z, x, y, z);
  schedule(w, x, y, z, 2);
  const hs = w.getBlock(hx, hy, hz);
  if (id(hs) === B.piston_head || id(hs) === B.moving_piston) {
    w.setBlock(hx, hy, hz, 0, { quiet: true });
    if (w.rsEnts && id(hs) === B.piston_head) w.rsEnts.add(new MovingBlock(w, hx, hy, hz, D6[opp(f)], hs, x, y, z));
  }
  if (BL[id(s)].sticky) {
    const r = resolve(w, x, y, z, f, false);
    if (r && r.list.length) moveBlocks(w, r.list, r.destroy, opp(f));
  }
  w.notifyAround(hx, hy, hz);
  VF.sfx('piston_in', x + 0.5, y + 0.5, z + 0.5, 0.6, 0.8 + Math.random() * 0.15);
}
function finishMove(w, x, y, z) {
  const c = w.chunkAt(x, z); if (!c) return;
  const i = ((y + 64) << 8) | ((z & 15) << 4) | (x & 15), be = c.blockEntities.get(i);
  const ns = be && be.type === 'moving' ? be.state : 0;
  c.blockEntities.delete(i);
  if (id(ns) === B.piston_head) { // the head arrives only if its piston is still out
    const b = D6[opp(meta(ns) & 7)], base = w.getBlock(x + b[0], y + b[1], z + b[2]);
    if (!(BL[id(base)].rs === 'piston' && (meta(base) & 8))) { w.setBlock(x, y, z, 0); return; }
  }
  w.setBlock(x, y, z, ns);
  observe(w, x, y, z);
  if (id(ns) === B.observer) schedule(w, x, y, z, 2); // a moved observer fires
}
// the block sliding between two cells: classic moves pistoned blocks over 2 ticks (progress 0.5 a tick), drawn
// interpolated between ticks. It stays at the end until the destination cell holds the real block (so the
// remeshed chunk never shows a gap), and is drawn with the block's own shape.
class MovingBlock extends VF.Entity {
  constructor(world, x, y, z, v, state, tx, ty, tz) {
    super(world, x + 0.5, y, z + 0.5, 0.98, 0.98);
    this.v = v; this.state = state; this.noPhysics = true; this.savePrev();
    this.ex = x + 0.5 + v[0]; this.ey = y + v[1]; this.ez = z + 0.5 + v[2]; // end position
    this.cell = tx === undefined ? null : [tx, ty, tz];
    this.boxes = null;
  }
  tick() {
    this.savePrev(); this.age++;
    const t = Math.min(1, this.age / 2);
    this.x = this.ex - this.v[0] * (1 - t); this.y = this.ey - this.v[1] * (1 - t); this.z = this.ez - this.v[2] * (1 - t);
    if (this.age < 3) return;
    const c = this.cell;
    if (!c || this.age > 8 || id(this.world.getBlock(c[0], c[1], c[2])) !== B.moving_piston) {
      if (this.age > 3 || !c) this.dead = true; // one extra tick at the end covers the remesh
    }
  }
  bb() { return [this.x - 0.49, this.y, this.z - 0.49, this.x + 0.49, this.y + 0.98, this.z + 0.49]; }
  render(R, a) {
    const [x, y, z] = this.lerp(a), [sky, blk] = VF.lightAt(this.world, x, y + 0.5, z), def = BL[id(this.state)], m = meta(this.state);
    if (!this.boxes) {
      try {
        this.boxes = def.model === 'rs' ? rsShape(this.world, 0, 0, 0, this.state, true)
          : def.model === 'cube' || !VF.blockShapes ? [[0, 0, 0, 1, 1, 1]] : VF.blockShapes(this.world, 0, -999, 0, this.state, true);
      } catch (e) { this.boxes = null; }
      if (!this.boxes || !this.boxes.length) this.boxes = [[0, 0, 0, 1, 1, 1]];
    }
    for (const b of this.boxes) R.box(x - 0.5 + b[0], y + b[1], z - 0.5 + b[2], x - 0.5 + b[3], y + b[4], z - 0.5 + b[5],
      f => VF.Textures.uv(b[6] || VF.faceTexName(def, f, m)), b[7] || null, sky, blk);
  }
}

// ------------------------------------------------------------------ shapes (model 'rs'); a box may carry [6] texture, [7] tint
const rotY = (b, f) => { // canonical: facing north (-z); f = 0 N, 1 E, 2 S, 3 W
  const t = (x, z) => f === 0 ? [x, z] : f === 1 ? [1 - z, x] : f === 2 ? [1 - x, 1 - z] : [z, 1 - x];
  const [ax, az] = t(b[0], b[2]), [cx, cz] = t(b[3], b[5]);
  return [Math.min(ax, cx), b[1], Math.min(az, cz), Math.max(ax, cx), b[4], Math.max(az, cz), ...b.slice(6)];
};
const rot6 = (b, d) => { // canonical: facing north (-z)
  if (d >= 2) return rotY(b, F4[d]);
  const t = (x, y, z) => d === 1 ? [x, 1 - z, y] : [x, z, 1 - y];
  const p = t(b[0], b[1], b[2]), q = t(b[3], b[4], b[5]);
  return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2]), ...b.slice(6)];
};
const onFace = (b, att, alongX) => { // canonical: hanging on the floor (attached below)
  let [x0, y0, z0, x1, y1, z1] = b; const rest = b.slice(6);
  if (alongX) [x0, z0, x1, z1] = [z0, x0, z1, x1];
  const P = (x, y, z) => att === 0 ? [x, y, z] : att === 1 ? [x, 1 - y, z] : att === 2 ? [x, z, y] : att === 3 ? [x, z, 1 - y] : att === 4 ? [y, z, x] : [1 - y, z, x];
  const p = P(x0, y0, z0), q = P(x1, y1, z1);
  return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2]), Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2]), ...rest];
};
const DUST = p => { const f = p / 15; return [p ? f * 0.6 + 0.4 : 0.3, Math.max(0, f * f * 0.7 - 0.5), Math.max(0, f * f * 0.6 - 0.7)]; };
function rsShape(w, x, y, z, s, sel) {
  const def = BL[id(s)], m = meta(s), H = T16;
  switch (def.rs) {
    case 'wire': {
      const tint = DUST(m & 15), a = H(5), c = H(11), t = 0.02, out = [[a, 0, a, c, t, c, 'spark_dust', tint]];
      if (!w || !w.getBlock) return out;
      const { c: con, links } = wireConns(w, x, y, z), dirs = con.length ? (con.length === 1 ? [con[0], opp(con[0])] : con) : [2, 3, 4, 5];
      for (const d of dirs) {
        const b = d === 2 ? [a, 0, 0, c, t, a] : d === 3 ? [a, 0, c, c, t, 1] : d === 4 ? [0, 0, a, a, t, c] : [c, 0, a, 1, t, c];
        out.push([...b, 'spark_dust', tint]);
      }
      for (const l of links) if (l[4] === 1) { // climbing the side of the next block
        const d = l[3], e = 0.02;
        out.push(d === 2 ? [a, 0, 0, c, 1, e, 'spark_dust', tint] : d === 3 ? [a, 0, 1 - e, c, 1, 1, 'spark_dust', tint] : d === 4 ? [0, 0, a, e, 1, c, 'spark_dust', tint] : [1 - e, 0, a, 1, 1, c, 'spark_dust', tint]);
      }
      return out;
    }
    case 'lever': {
      const on = !!(m & 8), att = m & 7, ax = !!(m & 16);
      return [onFace([H(5), 0, H(4), H(11), H(3), H(12)], att, ax),
        onFace([H(7), H(3), on ? H(4) : H(10), H(9), H(10), on ? H(6) : H(12), 'lever'], att, ax)];
    }
    case 'button': return [onFace([H(5), 0, H(6), H(11), (m & 8) ? H(1) : H(2), H(10)], m & 7, !!(m & 16))];
    case 'plate': return [[H(1), 0, H(1), H(15), (m & 15) ? H(0.5) : H(1), H(15)]];
    case 'repeater': case 'comparator': {
      if (!sel) return [[0, 0, 0, 1, H(2), 1]];
      const on = def.rs === 'repeater' ? !!(m & 16) : !!(m & 8), f = m & 3, nub = (lit, x0, z0) => [x0, H(2), z0, x0 + H(2), H(lit ? 7 : 5), z0 + H(2), lit ? 'rs_nub_on' : 'rs_nub_off'];
      const out = [[0, 0, 0, 1, H(2) - 0.002, 1, 'smooth_stone'], [0, H(2) - 0.002, 0, 1, H(2), 1, def.rs + (on ? '_on' : '')]];
      if (def.rs === 'repeater') {
        const dz = 2 + 2 * ((m >> 2) & 3);
        out.push(nub(on, H(7), H(12)));
        if (m & 32) out.push([H(2), H(2), H(dz), H(14), H(4), H(dz + 2), 'bedrock']); else out.push(nub(on, H(7), H(dz)));
      } else { out.push(nub(!!(m & 4), H(7), H(2)), nub(on, H(3), H(12)), nub(on, H(11), H(12))); }
      return out.map(b => rotY(b, f));
    }
    case 'piston': {
      const f = (m & 7) % 6;
      return [(m & 24) ? rot6([0, 0, H(4), 1, 1, 1], f) : [0, 0, 0, 1, 1, 1]];
    }
    case 'head': {
      const f = (m & 7) % 6;
      return [rot6([0, 0, 0, 1, 1, H(4)], f), rot6([H(6), H(6), H(4), H(10), H(10), 1, 'piston_arm'], f)];
    }
    case 'moving': return sel ? [] : [[0, 0, 0, 1, 1, 1]];
    case 'hopper': {
      const d = m & 7, out = [[0, H(10), 0, 1, 1, 1], [H(4), H(4), H(4), H(12), H(10), H(12)]];
      out.push(d === 0 ? [H(6), 0, H(6), H(10), H(4), H(10)] : rot6([H(6), H(4), 0, H(10), H(8), H(4)], d));
      return out;
    }
    case 'daylight': return [[0, 0, 0, 1, H(6) - 0.002, 1], [0, H(6) - 0.002, 0, 1, H(6), 1, (m & 16) ? 'daylight_detector_inverted_top' : 'daylight_detector_top']];
    case 'hook': {
      const f = m & 3, att = !!(m & 4), dy = att ? H(1) : 0;
      return [[H(6), H(1), H(14), H(10), H(9), 1, 'oak_planks'], [H(7.5), H(3) - dy, H(8), H(8.5), H(4) - dy, H(14), 'iron_block'],
        [H(6.5), H(2) - dy, H(5), H(9.5), H(5) - dy, H(8), 'iron_block']].map(b => rotY(b, f));
    }
    case 'tripwire': {
      if (!sel) return [];
      const yy = (m & 2) ? H(1) : H(1.5), t = 0.015, out = [];
      let xs = false, zs = false;
      if (w && w.getBlock) {
        const c = n => { const b = id(n); return b === B.tripwire || b === B.tripwire_hook; };
        xs = c(w.getBlock(x + 1, y, z)) || c(w.getBlock(x - 1, y, z)); zs = c(w.getBlock(x, y, z + 1)) || c(w.getBlock(x, y, z - 1));
      }
      if (xs || !zs) out.push([0, yy, H(7.75), 1, yy + t, H(8.25), 'tripwire']);
      if (zs) out.push([H(7.75), yy, 0, H(8.25), yy + t, 1, 'tripwire']);
      return out;
    }
    case 'trapdoor': {
      const open = !!(m & 4), top = !!(m & 8);
      if (open) { const d = m & 3, t = H(3); return [[[0, 0, 0, 1, 1, t], [1 - t, 0, 0, 1, 1, 1], [0, 0, 1 - t, 1, 1, 1], [0, 0, 0, t, 1, 1]][d]]; }
      return [top ? [0, H(13), 0, 1, 1, 1] : [0, 0, 0, 1, H(3), 1]];
    }
    case 'gate': {
      const f = m & 3, open = !!(m & 4);
      if (!sel) return open ? [] : [rotY([0, 0, H(6), 1, 1.5, H(10)], f)];
      const out = [[0, H(5), H(7), H(2), 1, H(9)], [H(14), H(5), H(7), 1, 1, H(9)]];
      if (open) out.push([0, H(6), H(9), H(2), H(9), H(15)], [0, H(12), H(9), H(2), H(15), H(15)], [H(14), H(6), H(9), 1, H(9), H(15)], [H(14), H(12), H(9), 1, H(15), H(15)]);
      else out.push([H(2), H(6), H(7), H(14), H(9), H(9)], [H(2), H(12), H(7), H(14), H(15), H(9)], [H(6), H(9), H(7), H(10), H(12), H(9)]);
      return out.map(b => rotY(b, f));
    }
    case 'lectern': { // the slab on top shows the open book while it holds one
      const top = (m & 4) ? 'lectern_top' : 'lectern_base';
      return [[0, 0, 0, 1, H(2), 1, 'lectern_base'], [H(4), H(2), H(4), H(12), H(13), H(12)], [0, H(13), 0, 1, 1, 1, top]];
    }
  }
  return [[0, 0, 0, 1, 1, 1]];
}

// ------------------------------------------------------------------ placement and use
// the state a component is placed with (t: the targeted face, P: the player); null = can't go there
function placeState(P, b, t) {
  const def = BL[b], look = VF.yawToFacing(P.yaw), up = t.ny > 0, down = t.ny < 0;
  const faceDir = t.nx > 0 ? 4 : t.nx < 0 ? 5 : t.ny > 0 ? 0 : t.ny < 0 ? 1 : t.nz > 0 ? 2 : 3; // direction toward the clicked block
  const lookDir6 = () => { const [, dy] = P.lookDir(); return dy > 0.7 ? 1 : dy < -0.7 ? 0 : H4[look]; };
  switch (def.rs) {
    case 'lever': case 'button': return S(b, faceDir | (faceDir < 2 && (look & 1) ? 16 : 0));
    case 'repeater': case 'comparator': return S(b, look);
    case 'observer': return S(b, lookDir6()); // the face looks away from the player, the output dot toward them (the classic rules)
    case 'piston': case 'dispenser': case 'dropper': case 'crafter': return S(b, opp(lookDir6()));
    case 'hopper': return S(b, faceDir === 1 ? 0 : faceDir); // out of the spout toward the clicked block (never up)
    case 'hook': { if (faceDir < 2) return null; return S(b, (F4[faceDir] + 2) & 3); }
    case 'trapdoor': {
      const topHalf = down || (!up && t.py - t.y > 0.5);
      const hinge = faceDir >= 2 ? F4[faceDir] : (look + 2) & 3;
      return S(b, hinge | (topHalf ? 8 : 0));
    }
    case 'gate': return S(b, look);
    case 'note': case 'daylight': return S(b, 0);
  }
  return undefined; // the usual placement
}
// right-click on a component; returns true if it did something
function use(w, x, y, z, P) {
  const s = w.getBlock(x, y, z), def = BL[id(s)], m = meta(s);
  switch (def.rs) {
    case 'lectern': return lecternUse(w, x, y, z, s, P);
    case 'jukebox': return jukeUse(w, x, y, z, P);
    case 'lever': { w.setBlock(x, y, z, s ^ S(0, 8)); VF.sfx('click', x + 0.5, y + 0.5, z + 0.5, 0.4, (m & 8) ? 0.5 : 0.6); return true; }
    case 'button': {
      if (m & 8) return true;
      w.setBlock(x, y, z, s | S(0, 8)); VF.sfx('click', x + 0.5, y + 0.5, z + 0.5, 0.5, def.arrows ? 0.7 : 0.6);
      st(w).set.delete(pk(x, y, z)); schedule(w, x, y, z, def.press); return true;
    }
    case 'repeater': { w.setBlock(x, y, z, (s & ~S(0, 12)) | S(0, ((((m >> 2) & 3) + 1) & 3) << 2), { quiet: true }); VF.sfx('click', x + 0.5, y + 0.2, z + 0.5, 0.3, 0.55); return true; }
    case 'comparator': { w.setBlock(x, y, z, s ^ S(0, 4), { quiet: true }); VF.sfx('click', x + 0.5, y + 0.2, z + 0.5, 0.3, (m & 4) ? 0.5 : 0.55); schedule(w, x, y, z, 1); return true; }
    case 'note': { w.setBlock(x, y, z, (s & ~S(0, 31)) | S(0, ((m & 31) + 1) % 25), { quiet: true }); playNote(w, x, y, z); return true; }
    case 'daylight': { w.setBlock(x, y, z, S(id(s), (m & 16) ^ 16)); sensorTick(w, x, y, z); return true; }
    case 'trapdoor': case 'gate': {
      if (def.iron) return false;
      let ns = s ^ S(0, 4);
      if (def.rs === 'gate' && !(m & 4)) { const lf = VF.yawToFacing(P.yaw); if (((m & 3) + 2) % 4 === lf) ns = (ns & ~S(0, 3)) | S(0, lf); }
      w.setBlock(x, y, z, ns); VF.sfx((m & 4) ? 'door_close' : 'door', x + 0.5, y + 0.5, z + 0.5, 0.7, 1.1); return true;
    }
  }
  return false;
}
function sensorTick(w, x, y, z) {
  const s = w.getBlock(x, y, z); if (id(s) !== B.daylight_detector) return false;
  const p = daylightPower(w, x, y, z, !!(meta(s) & 16));
  if ((meta(s) & 15) !== p) w.setBlock(x, y, z, (s & ~S(0, 15)) | S(0, p));
  return true;
}

// ------------------------------------------------------------------ hush sensors (the classic rules: vibrations within 8 blocks)
// A game event at (x,y,z) with frequency 1-15 reaches every idle sensor within 8 blocks, travelling 1 block a tick. The sensor is
// then active for 30 ticks (power 15 nearby down to 1 at 8 blocks; strong power into the block below; a comparator reads the
// frequency), then cools down for 10 ticks. Sneaking hides steps and landings. Events come from sounds (see VIBES below).
const HUSH_R = 8;
// wool stops vibrations passing through it; wool and carpets also muffle what happens on them (classic block tags
// occludes_vibration_signals / dampens_vibrations)
const WOOL = new Uint8Array(1024), DAMPEN = new Uint8Array(1024);
for (const d of BL) { if (/_wool$/.test(d.name)) WOOL[d.id] = DAMPEN[d.id] = 1; if (/_carpet$/.test(d.name)) DAMPEN[d.id] = 1; }
// is there wool on the straight line between two points? (the cells holding the two ends don't count)
function occluded(w, x0, y0, z0, x1, y1, z1) {
  const ax = Math.floor(x0), ay = Math.floor(y0), az = Math.floor(z0), bx = Math.floor(x1), by = Math.floor(y1), bz = Math.floor(z1);
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 4);
  let lx = ax, ly = ay, lz = az;
  for (let i = 1; i < n; i++) {
    const t = i / n, cx = Math.floor(x0 + (x1 - x0) * t), cy = Math.floor(y0 + (y1 - y0) * t), cz = Math.floor(z0 + (z1 - z0) * t);
    if (cx === lx && cy === ly && cz === lz) continue;
    lx = cx; ly = cy; lz = cz;
    if ((cx === ax && cy === ay && cz === az) || (cx === bx && cy === by && cz === bz)) continue;
    if (WOOL[id(w.getBlock(cx, cy, cz))]) return true;
  }
  return false;
}
// does an entity standing at (x,y,z) stand on (or in) wool or carpet?
const muffled = (w, x, y, z) => !!(DAMPEN[id(w.getBlock(Math.floor(x), Math.floor(y + 0.01), Math.floor(z)))] || DAMPEN[id(w.getBlock(Math.floor(x), Math.floor(y - 0.2), Math.floor(z)))]);
function vibrate(w, x, y, z, freq) {
  const R = st(w); if (!R.hush.size) return;
  for (const k of R.hush) {
    const [sx, sy, sz] = unpk(k), s = w.getBlock(sx, sy, sz);
    if (id(s) !== B.hush_sensor) { if (w.isReady(sx, sz)) R.hush.delete(k); continue; }
    if ((meta(s) & 48) || R.hushPending.has(k)) continue;
    const d = Math.hypot(sx + 0.5 - x, sy + 0.5 - y, sz + 0.5 - z);
    if (d > HUSH_R || d < 0.4) continue; // (not its own clicks)
    if (occluded(w, x, y, z, sx + 0.5, sy + 0.5, sz + 0.5)) continue;
    R.hushPending.set(k, { freq, d });
    schedule(w, sx, sy, sz, Math.max(1, Math.floor(d)));
  }
}
function hushTick(w, x, y, z, s) {
  const R = st(w), k = pk(x, y, z), m = meta(s), p = R.hushPending.get(k);
  if (m & 16) { w.setBlock(x, y, z, S(B.hush_sensor, 32)); containerChanged(w, x, y, z); schedule(w, x, y, z, 10); return; } // active -> cooldown
  if (m & 32) { w.setBlock(x, y, z, S(B.hush_sensor, 0)); return; }                                                         // cooldown -> idle
  if (!p) return;
  R.hushPending.delete(k);
  const pow = Math.max(1, 15 - Math.floor(15 * p.d / HUSH_R));
  R.hushFreq.set(k, p.freq);
  w.setBlock(x, y, z, S(B.hush_sensor, pow | 16));
  containerChanged(w, x, y, z);
  if (VF.Sound) VF.Sound.play('hush', x + 0.5, y + 0.5, z + 0.5, 0.8); // (straight to the sound engine: no vibration of its own)
  const em = w.rsEnts; if (em) for (let i = 0; i < 4; i++) em.effectParticle(x + 0.2 + Math.random() * 0.6, y + 0.6, z + 0.2 + Math.random() * 0.6, [0.2, 0.75, 0.85]);
  schedule(w, x, y, z, 30);
}
// sound -> vibration frequency (classic game event frequencies)
const VIBES = { swim: 1, splash: 2, arrow_hit: 2, trident_land: 2, bow: 3, crossbow_shoot: 3, throw: 3, trident_throw: 3, firework_launch: 3,
  shield_raise: 4, glider: 4, saddle: 6, shear: 6, milk: 6, hurt: 7, hit: 7, crit: 7, weak: 7, sweep: 7, eat: 8, drink: 8, burp: 8,
  chest_close: 9, door_close: 9, piston_in: 9, shellguard: 9, chest_open: 10, door: 10, click: 10, piston_out: 10, fuse: 10, crafter: 10,
  bucket_fill: 12, glass_break: 12, bucket_empty: 13, lava: 13, ignite: 13, fire: 13, anvil_land: 13, teleport: 14, lightning: 14, vwoop: 14,
  explode: 15, firework_blast: 15 };
function vibeFromSound(name, x, y, z) {
  const w = R_cur; if (!w || x === undefined || !st(w).hush.size) return;
  const f = VIBES[name] || (name.startsWith('note_') ? 10 : 0);
  if (f) vibrate(w, x, y, z, f);
}
let R_cur = null; // the world that ticked last (the one the player is in)
if (VF.sfx) {
  const sfx0 = VF.sfx, sfxBlock0 = VF.sfxBlock, sfxMob0 = VF.sfxMob;
  VF.sfx = (name, x, y, z, vol, pitch, exact) => { sfx0(name, x, y, z, vol, pitch, exact); vibeFromSound(name, x, y, z); };
  VF.sfxBlock = (kind, state, x, y, z) => {
    sfxBlock0(kind, state, x, y, z);
    const w = R_cur; if (!w || !st(w).hush.size) return;
    const f = kind === 'step' ? 1 : kind === 'fall' ? 2 : kind === 'break' ? 12 : kind === 'place' ? 13 : 0;
    if (!f || DAMPEN[id(state)]) return;                                      // wool and carpets are quiet to step on, place and break
    if (f <= 2 && DAMPEN[id(w.getBlock(x, y + 1, z))]) return;               // (a carpet on the block stepped on)
    const P = w.rsEnts && w.rsEnts.player;
    if (f <= 2 && P && P.sneaking && Math.abs(P.x - x - 0.5) < 1.5 && Math.abs(P.z - z - 0.5) < 1.5 && Math.abs(P.y - y - 1) < 1.5) return; // sneaking is silent
    vibrate(w, x + 0.5, y + 1, z + 0.5, f);
  };
  VF.sfxMob = (mob, kind) => { sfxMob0(mob, kind); if (kind === 'death' && R_cur && mob && mob.world === R_cur) vibrate(R_cur, mob.x, mob.y + 0.5, mob.z, 15); };
}

// ------------------------------------------------------------------ lecterns
// A book on a lectern has 15 pages (house rule: there are no written books; any book works). Right-click turns the page, sneak +
// right-click with an empty hand takes the book. Each page turn gives a 2-tick pulse; a comparator reads the page (1-15).
const LECTERN_PAGES = 15;
function lecternBE(w, x, y, z) { return w.getBlockEntity(x, y, z); }
function lecternPulse(w, x, y, z) {
  const s = w.getBlock(x, y, z);
  if (!(meta(s) & 8)) w.setBlock(x, y, z, s | S(0, 8));
  st(w).set.delete(pk(x, y, z)); schedule(w, x, y, z, 2);
  containerChanged(w, x, y, z);
}
function lecternUse(w, x, y, z, s, P) {
  const be = lecternBE(w, x, y, z); if (!be) return false;
  const h = P.inv.held;
  if (!(meta(s) & 4)) {
    if (!h || h.id !== VF.I.book) return false;
    be.book = VF.copyStack(h, 1); be.page = 0;
    if (!P.creative) P.inv.consumeHeld();
    w.setBlock(x, y, z, s | S(0, 4));
    VF.sfx('click', x + 0.5, y + 1, z + 0.5, 0.4, 0.5);
    lecternPulse(w, x, y, z);
    if (P.events) P.events.push({ type: 'msg', text: 'Page 1 of ' + LECTERN_PAGES + ' (use to turn, sneak + use to take the book)' });
    return true;
  }
  if (P.sneaking && !h) { // take the book
    const b = be.book || VF.makeStack('book'); be.book = null; be.page = 0;
    const left = P.inv.add(b); if (left) P.throwStack(VF.copyStack(b, left));
    w.setBlock(x, y, z, (s & ~S(0, 12)));
    containerChanged(w, x, y, z);
    return true;
  }
  be.page = ((be.page || 0) + 1) % LECTERN_PAGES;
  VF.sfx('click', x + 0.5, y + 1, z + 0.5, 0.3, 0.75); // (page turn: a container-open vibration)
  lecternPulse(w, x, y, z);
  if (P.events) P.events.push({ type: 'msg', text: 'Page ' + (be.page + 1) + ' of ' + LECTERN_PAGES });
  return true;
}

// ------------------------------------------------------------------ jukeboxes and music discs
// A disc plays its song once (power 15 while it plays; a comparator reads the disc number). Use with a disc puts it in, use
// again takes it out. Hoppers can put discs in. The songs are original and procedural: each disc has its own scale, tempo and
// instruments (the tone block voices), and the same disc always plays the same song.
function jukeStart(w, x, y, z, be) {
  be.t = 0; st(w).jukes.add(pk(x, y, z));
  w.setBlock(x, y, z, S(B.jukebox, 1));
  containerChanged(w, x, y, z);
}
function jukeStop(w, x, y, z, be) {
  if (be) be.t = -1;
  if (meta(w.getBlock(x, y, z)) & 1) w.setBlock(x, y, z, S(B.jukebox, 0));
  containerChanged(w, x, y, z);
}
function jukeUse(w, x, y, z, P) {
  const be = w.getBlockEntity(x, y, z); if (!be) return false;
  if (be.items[0]) { // eject
    const d = be.items[0]; be.items[0] = null;
    if (w.rsEnts) w.rsEnts.spawnItem(x + 0.5, y + 1.1, z + 0.5, d, [0, 0.15, 0]);
    jukeStop(w, x, y, z, be);
    return true;
  }
  const h = P.inv.held, hd = h && VF.ITEMS[h.id];
  if (!hd || !hd.disc) return false;
  be.items[0] = VF.copyStack(h, 1);
  if (!P.creative) P.inv.consumeHeld();
  jukeStart(w, x, y, z, be);
  if (P.events) P.events.push({ type: 'msg', text: 'Now playing: Voxel Frontier - ' + hd.disc.title });
  return true;
}
function jukeTick(w, x, y, z) {
  const s = w.getBlock(x, y, z); if (id(s) !== B.jukebox) return false;
  const be = w.getBlockEntity(x, y, z);
  const disc = be && be.items[0] && VF.ITEMS[be.items[0].id].disc;
  if (!disc) { jukeStop(w, x, y, z, be); return false; } // taken out (a hopper, or broken)
  if (!(be.t >= 0)) { if (meta(s) & 1) jukeStop(w, x, y, z, be); return false; }
  const song = songOf(disc.n), evs = song.at.get(be.t);
  if (evs && VF.Sound) for (const [v, p, g] of evs) VF.Sound.play('note_' + v, x + 0.5, y + 0.5, z + 0.5, 4 * g, p, true); // heard 64 blocks away
  if (be.t % 8 === 0 && w.rsEnts && evs) w.rsEnts.effectParticle(x + 0.5, y + 1.2, z + 0.5, [0.3 + Math.random() * 0.7, 0.3 + Math.random() * 0.7, 0.3 + Math.random() * 0.7]);
  if (++be.t >= song.len) { jukeStop(w, x, y, z, be); return false; }
  return true;
}
// ---- the song generator
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11], harmonic: [0, 2, 3, 5, 7, 8, 11], pentaMaj: [0, 2, 4, 7, 9], pentaMin: [0, 3, 5, 7, 10] };
// per disc: ticks per eighth note, scale, key (semitones from F#3), lead, arpeggio, bass, drums (0 none, 1 soft, 2 full), progressions
const STYLES = {
  1: { e: 4, sc: 'major', key: 0, lead: 'harp', arp: 'chime', bass: 'bass', drums: 1, progs: [[0, 4, 5, 3], [3, 4, 0, 0], [5, 3, 0, 4]] },
  2: { e: 3, sc: 'dorian', key: -2, lead: 'guitar', arp: 'harp', bass: 'bass', drums: 2, progs: [[0, 3, 0, 3], [6, 3, 4, 0], [0, 2, 3, 4]] },
  3: { e: 3, sc: 'harmonic', key: 2, lead: 'xylophone', arp: 'bell', bass: 'bass', drums: 2, progs: [[0, 5, 3, 4], [0, 3, 4, 4], [5, 2, 3, 4]] },
  4: { e: 5, sc: 'pentaMin', key: -3, lead: 'chime', arp: 'flute', bass: 'didgeridoo', drums: 0, progs: [[0, 2, 3, 0], [3, 2, 0, 4], [0, 4, 3, 2]] },
  5: { e: 3, sc: 'mixo', key: 3, lead: 'banjo', arp: 'guitar', bass: 'bass', drums: 2, progs: [[0, 6, 3, 0], [0, 3, 6, 4], [3, 3, 0, 0]] },
  6: { e: 4, sc: 'pentaMaj', key: 5, lead: 'flute', arp: 'harp', bass: 'bass', drums: 1, progs: [[0, 3, 1, 4], [0, 2, 3, 0], [3, 4, 2, 0]] },
  7: { e: 3, sc: 'lydian', key: 1, lead: 'pling', arp: 'bell', bass: 'bit', drums: 1, progs: [[0, 1, 0, 1], [4, 5, 1, 0], [5, 1, 4, 0]] },
  8: { e: 4, sc: 'minor', key: -5, lead: 'iron_xylophone', arp: 'bell', bass: 'didgeridoo', drums: 1, progs: [[0, 5, 6, 0], [0, 3, 4, 0], [5, 6, 0, 0]] },
};
const SONGS = new Map();
function songOf(n) {
  let so = SONGS.get(n);
  if (!so) SONGS.set(n, so = makeSong(n));
  return so;
}
function makeSong(n) {
  const Y = STYLES[n] || STYLES[1], sc = SCALES[Y.sc], L = sc.length;
  let seed = (n * 2654435761 + 12345) >>> 0;
  const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const semi = d => sc[((d % L) + L) % L] + 12 * Math.floor(d / L) + Y.key, pitch = d => Math.pow(2, semi(d) / 12);
  const at = new Map(), add = (t, v, d, g, octave = 0) => { const k = t; let a = at.get(k); if (!a) at.set(k, a = []); a.push([v, pitch(d) * Math.pow(2, octave), g]); };
  // a motif: one bar of eighths, each note an offset from the chord root (scale steps), chord tones on the strong beats
  const RHY = ['x.x.x.xx', 'x..x..x.', 'x.xxx.x.', 'x...x.x.', 'xx.x.xx.', 'x.x..xx.', 'x..xx.x.'];
  const motif = () => {
    const rh = RHY[ri(0, RHY.length - 1)], out = []; let o = [0, 2, 4][ri(0, 2)];
    for (let i = 0; i < 8; i++) if (rh[i] === 'x') {
      if (i === 0 || i === 4) o = [0, 2, 4, 7][ri(0, 3)];
      else { o += [-2, -1, -1, 1, 1, 2, 3][ri(0, 6)]; o = Math.max(-3, Math.min(9, o)); }
      out.push([i, o]);
    }
    return out;
  };
  const sections = [], prog = () => Y.progs[ri(0, Y.progs.length - 1)];
  const A = { prog: Y.progs[0], m: [motif(), motif()] }, Bs = { prog: Y.progs[1], m: [motif(), motif()] }, C = { prog: prog(), m: [motif(), motif()] };
  const vary = s => ({ prog: s.prog, m: [s.m[0], motif()] });
  sections.push({ intro: true, prog: A.prog }, A, A, Bs, vary(Bs), A, { brk: true, prog: C.prog }, vary(A), C, Bs, A, { outro: true, prog: A.prog });
  let bar = 0;
  for (const sec of sections) {
    for (let b = 0; b < 4; b++, bar++) {
      const root = sec.prog[b], t0 = bar * 8 * Y.e, last = sec.outro && b === 3;
      // bass: the root on beats, the fifth on the off beat; a held root to end
      if (last) add(t0, Y.bass, root, 0.8);
      else for (let q = 0; q < 4; q++) add(t0 + q * 2 * Y.e, Y.bass, q === 2 && !sec.intro ? root + 4 : root, q === 0 ? 0.8 : 0.55);
      // arpeggio: the chord broken up in eighths (quieter), not in the break
      if (!sec.brk && !last) for (let i = 0; i < 8; i += sec.intro || sec.outro ? 2 : 1) add(t0 + i * Y.e, Y.arp, root + [0, 2, 4, 7, 4, 2, 4, 2][i], 0.25);
      // drums
      if (Y.drums && !sec.intro && !last) for (let i = 0; i < 8; i++) {
        const t = t0 + i * Y.e;
        if (i === 0 || (i === 4 && Y.drums > 1) || (i === 5 && sec.brk)) add(t, 'basedrum', 0, 0.6);
        if ((i === 2 || i === 6) && Y.drums > 1) add(t, 'snare', 0, 0.45);
        if (i % 2 === 0 && (Y.drums > 1 || sec.brk)) add(t, 'hat', 0, 0.18);
      }
      // lead: the section's motifs over the chords; the last bar of a section ends on the root
      if (sec.m) {
        const mo = sec.m[b & 1];
        for (const [i, o] of mo) if (!(b === 3 && i > 4)) add(t0 + i * Y.e, Y.lead, root + 7 + o, 0.7);
        if (b === 3) add(t0 + 6 * Y.e, Y.lead, root + 7, 0.7);
      }
      if (last) add(t0, Y.lead, root + 7, 0.7);
    }
  }
  return { at, len: bar * 8 * Y.e + 40 };
}

// ------------------------------------------------------------------ hooking into the world
const setBlock0 = W.prototype.setBlock;
W.prototype.setBlock = function (x, y, z, s, opts) {
  const old = this.getBlock(x, y, z);
  const lect = id(old) === B.lectern && id(s) !== B.lectern ? getBE0.call(this, x, y, z) : null; // a lectern's book drops when it goes
  if (!setBlock0.call(this, x, y, z, s, opts)) return false;
  const ob = id(old), nb = id(s), R = st(this);
  if (lect && lect.book && this.rsEnts) this.rsEnts.spawnItem(x + 0.5, y + 0.8, z + 0.5, lect.book);
  if (nb === B.hush_sensor) R.hush.add(pk(x, y, z));
  if (!R.wireWriting) {
    if (R.flushing && ob !== nb) R.computed.clear();
    if ((SOURCE[ob] || SOURCE[nb]) && !(opts && opts.quiet && ob === nb && nb === B.spark_wire)) notifyPower(this, x, y, z);
    else if (COND[ob] !== COND[nb]) notifyPower(this, x, y, z);
  }
  observe(this, x, y, z);
  if (ob !== nb) {
    if (nb === B.hopper) R.hoppers.add(pk(x, y, z));
    else if (nb === B.daylight_detector) R.sensors.add(pk(x, y, z));
    else if (nb === B.comparator) { R.comparators.add(pk(x, y, z)); queue(this, x, y, z); }
    if (ob === B.tripwire || nb === B.tripwire) tripChanged(this, x, y, z);
    if (nb === B.tripwire_hook) hookUpdate(this, x, y, z);
    if (ob === B.tripwire_hook) { const f = meta(old) & 3, d = H4[f]; for (let i = 1; i <= 41; i++) { const n = this.getBlock(x + D6[d][0] * i, y, z + D6[d][2] * i); if (id(n) === B.tripwire) continue; if (id(n) === B.tripwire_hook) hookUpdate(this, x + D6[d][0] * i, y, z + D6[d][2] * i); break; } }
    if (BL[nb].rs && !BL[nb].door && RSB[nb] && nb !== B.moving_piston) queue(this, x, y, z);
  }
  return true;
};
const neighborChanged0 = W.prototype.neighborChanged;
W.prototype.neighborChanged = function (x, y, z) {
  neighborChanged0.call(this, x, y, z);
  if (RSB[id(this.getBlock(x, y, z))]) queue(this, x, y, z);
};
const tick0 = W.prototype.tick;
W.prototype.tick = function () {
  tick0.call(this);
  R_cur = this;
  const R = st(this), due = R.sched.get(this.ticks);
  if (due) {
    R.sched.delete(this.ticks);
    for (const k of due) { R.set.delete(k); const [x, y, z] = unpk(k); if (this.isReady(x, z)) tick(this, x, y, z); }
  }
  for (const k of R.hoppers) { const [x, y, z] = unpk(k); if (this.isReady(x, z) && !hopperTick(this, x, y, z)) R.hoppers.delete(k); }
  for (const k of R.jukes) { const [x, y, z] = unpk(k); if (this.isReady(x, z) && !jukeTick(this, x, y, z)) R.jukes.delete(k); }
  if (this.ticks % 20 === 0) for (const k of R.sensors) { const [x, y, z] = unpk(k); if (this.isReady(x, z) && !sensorTick(this, x, y, z)) R.sensors.delete(k); }
  if (this.ticks % 10 === 5) for (const k of R.comparators) { // containers changed by hand: comparators look again
    const [x, y, z] = unpk(k);
    if (!this.isReady(x, z)) continue;
    if (id(this.getBlock(x, y, z)) !== B.comparator) { R.comparators.delete(k); continue; }
    queue(this, x, y, z);
  }
};
// new block entities: dispensers, droppers, hoppers and crafters keep items
const getBE0 = W.prototype.getBlockEntity;
W.prototype.getBlockEntity = function (x, y, z) {
  const be = getBE0.call(this, x, y, z);
  if (be) return be;
  const def = BL[id(this.getBlock(x, y, z))];
  if (!def.container && def.rs !== 'lectern') return null;
  const c = this.chunkAt(x, z); if (!c || c.state < 2) return null;
  const i = ((y + 64) << 8) | ((z & 15) << 4) | (x & 15);
  const nb = def.rs === 'lectern' ? { type: 'lectern', book: null, page: 0 } : { type: 'container', items: new Array(def.container).fill(null), cd: 0 };
  c.blockEntities.set(i, nb);
  let ed = this.edits.get(c.key); if (!ed) this.edits.set(c.key, ed = new Map());
  ed.set(i, c.blocks[i]);
  return nb;
};
// chunks coming in: register tickers and finish what was in motion (scheduled ticks are not saved)
const finalize0 = W.prototype.finalizeChunk;
W.prototype.finalizeChunk = function (c) {
  finalize0.call(this, c);
  const R = st(this);
  if (this.dim === 'frontier' || this.dim === 'sere') { // hush sensors from world generation (hushed cities, below y 0)
    const bl = c.blocks, n = 64 << 8;
    for (let i = 0; i < n; i++) if ((bl[i] & 1023) === B.hush_sensor) R.hush.add(this.posOf(c, i).join(','));
  }
  const ed = this.edits.get(c.key); if (!ed) return;
  for (const [i, s] of ed) {
    const b = id(c.blocks[i]), r = BL[b].rs; if (!r) continue;
    const [x, y, z] = this.posOf(c, i), m = meta(c.blocks[i]);
    if (r === 'hopper') R.hoppers.add(pk(x, y, z));
    else if (r === 'daylight') R.sensors.add(pk(x, y, z));
    else if (r === 'comparator') R.comparators.add(pk(x, y, z));
    else if (r === 'moving') schedule(this, x, y, z, 1);
    else if ((r === 'button' && (m & 8)) || (r === 'observer' && (m & 8)) || ((r === 'plate' || r === 'target') && (m & 15)) || (r === 'tripwire' && (m & 1))) schedule(this, x, y, z, 2);
    else if (r === 'repeater' || r === 'torch') schedule(this, x, y, z, 2);
    else if (r === 'hush') { R.hush.add(pk(x, y, z)); if (m & 48) schedule(this, x, y, z, 2); }
    else if ((r === 'lectern' || r === 'detector') && (m & 8)) schedule(this, x, y, z, 2);
    else if (r === 'jukebox') { const be = this.getBlockEntity(x, y, z); if (be && be.t >= 0) R.jukes.add(pk(x, y, z)); }
  }
};
// mobs walking on the ground are heard by hush sensors (sneaking players are not: see VF.sfxBlock above)
if (VF.Mob) {
  const mtick0 = VF.Mob.prototype.tick;
  VF.Mob.prototype.tick = function (em) {
    const x0 = this.x, z0 = this.z;
    mtick0.call(this, em);
    if (R_cur !== this.world || !this.onGround || this.dead || this.deathTime || this.def.cart || !st(this.world).hush.size) return;
    if (muffled(this.world, this.x, this.y, this.z)) return;
    if ((this.vibeD = (this.vibeD || 0) + Math.hypot(this.x - x0, this.z - z0)) > 1.7) { this.vibeD = 0; vibrate(this.world, this.x, this.y + 0.1, this.z, 1); }
  };
}
// entities: plates and tripwire react to what touches them; slime blocks bounce what lands on them
if (VF.Entities) {
  const etick0 = VF.Entities.prototype.tick;
  VF.Entities.prototype.tick = function (...a) {
    this.world.rsEnts = this;
    const r = etick0.apply(this, a);
    entityScan(this.world, this);
    return r;
  };
}

// ------------------------------------------------------------------ textures (procedural, original)
if (VF.Textures) (function () {
  const T = VF.Textures, add = T.add, { vary, mul, mix, OUT, TINT_A, planks, bordered, cobble, noisy, rect } = T.paint;
  const RED = [230, 30, 20], REDL = [255, 110, 80], REDD = [110, 14, 10], STONE = [150, 150, 150], STONED = [100, 100, 100], DARK = [62, 62, 66];
  const WOOD = [160, 125, 75], WOODD = [110, 84, 50], IRON = [200, 200, 205], IROND = [120, 120, 128], SLIME = [110, 200, 90];
  const fillN = (p, c, amt = 0.07) => { const n = p.vnoise(4); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(mul(c, 0.9 + n[y * 16 + x] * 0.2), p.r, amt)); };
  const frame = (p, c, w = 1) => { for (let i = 0; i < 16; i++) for (let k = 0; k < w; k++) { p.set(i, k, c); p.set(i, 15 - k, c); p.set(k, i, c); p.set(15 - k, i, c); } };
  add('spark_dust', p => { p.clear(); const n = p.vnoise(5); for (let i = 0; i < 256; i++) if (n[i] > 0.22 || p.r.next() < 0.5) { const g = 175 + n[i] * 70 + p.r.nextInt(15); p.set(i & 15, i >> 4, [g, g, g], TINT_A); } });
  add('rs_nub_on', p => { fillN(p, [255, 60, 40]); for (let i = 0; i < 6; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [255, 190, 150]); });
  add('rs_nub_off', p => fillN(p, [100, 26, 18]));
  const torch = head => p => { p.clear(); for (let y = 6; y < 16; y++) { p.set(7, y, [120, 90, 50]); p.set(8, y, [100, 75, 40]); }
    rect(p, 6, 4, 9, 6, head[1]); p.set(7, 4, head[0]); p.set(8, 5, head[0]); p.set(7, 6, head[2]); };
  add('spark_torch', torch([REDL, RED, [200, 20, 15]])); add('spark_torch_off', torch([[120, 40, 30], REDD, [80, 10, 8]]));
  add('lever', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x % 4 === 0 ? WOODD : WOOD, p.r, 0.06)); });
  const icon = draw => p => { p.clear(); draw(p); p.outline(OUT); };
  add('stone_button_icon', icon(p => { rect(p, 4, 6, 11, 10, STONE); rect(p, 4, 10, 11, 10, STONED); }));
  add('oak_button_icon', icon(p => { rect(p, 4, 6, 11, 10, WOOD); rect(p, 4, 10, 11, 10, WOODD); }));
  const slabTop = (line, extra) => p => { bordered([165, 165, 165], [125, 125, 125])(p); for (let y = 2; y < 14; y++) { p.set(7, y, line); p.set(8, y, mul(line, 0.85)); } if (extra) extra(p, line); };
  const arrow = (p, c) => { p.set(6, 3, c); p.set(9, 3, c); p.set(5, 4, c); p.set(10, 4, c); };
  add('repeater', slabTop(REDD, arrow)); add('repeater_on', slabTop(RED, arrow));
  const tri = (p, c) => { for (let i = 0; i < 6; i++) { p.set(3 + i, 13 - i, c); p.set(12 - i, 13 - i, c); } for (let x = 3; x < 13; x++) p.set(x, 13, c); };
  add('comparator', slabTop(REDD, tri)); add('comparator_on', slabTop(RED, tri));
  const diodeIcon = nubs => icon(p => { rect(p, 1, 10, 14, 12, STONE); rect(p, 1, 13, 14, 13, STONED); for (const [x, h] of nubs) { rect(p, x, 10 - h, x + 1, 9, [120, 90, 50]); rect(p, x, 9 - h, x + 1, 9 - h + 1, RED); } });
  add('repeater_icon', diodeIcon([[3, 5], [11, 4]])); add('comparator_icon', diodeIcon([[2, 4], [7, 5], [12, 4]]));
  // observer: a dark stone block with a face; the back has the output dot
  add('observer_side', p => { fillN(p, DARK); frame(p, [45, 45, 48]); for (let y = 3; y < 13; y++) p.set(7, y, [90, 90, 95]); p.set(6, 4, [90, 90, 95]); p.set(8, 4, [90, 90, 95]); });
  add('observer_top', p => { fillN(p, DARK); frame(p, [45, 45, 48]); for (let x = 3; x < 13; x++) { p.set(x, 5, [80, 80, 84]); p.set(x, 10, [80, 80, 84]); } });
  add('observer_front', p => { fillN(p, [74, 74, 78]); frame(p, [45, 45, 48]); rect(p, 3, 4, 6, 6, [20, 20, 22]); rect(p, 9, 4, 12, 6, [20, 20, 22]); rect(p, 4, 10, 11, 11, [30, 30, 32]); p.set(4, 5, [140, 140, 150]); p.set(10, 5, [140, 140, 150]); });
  add('observer_back', p => { fillN(p, DARK); frame(p, [45, 45, 48]); rect(p, 6, 6, 9, 9, [30, 30, 32]); rect(p, 7, 7, 8, 8, REDD); });
  add('observer_back_on', p => { fillN(p, DARK); frame(p, [45, 45, 48]); rect(p, 6, 6, 9, 9, [30, 30, 32]); rect(p, 7, 7, 8, 8, [255, 70, 50]); });
  // pistons: a wooden face on a cobblestone body (the sides have no up or down, so they look right any way round)
  add('piston_top', p => { planks(WOOD)(p); frame(p, [120, 120, 120]); rect(p, 6, 6, 9, 9, [150, 150, 155]); });
  add('piston_top_sticky', p => { planks(WOOD)(p); frame(p, [120, 120, 120]); const n = p.vnoise(4); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) if (n[y * 16 + x] > 0.3) p.set(x, y, vary(SLIME, p.r, 0.12)); });
  add('piston_side', p => { cobble([125, 125, 125])(p); for (let x = 0; x < 16; x++) { p.set(x, 7, [90, 90, 95]); p.set(x, 8, [170, 170, 175]); } });
  add('piston_bottom', p => { cobble([125, 125, 125])(p); rect(p, 5, 5, 10, 10, [70, 70, 74]); rect(p, 6, 6, 9, 9, [150, 150, 155]); });
  add('piston_inner', p => { cobble([110, 110, 110])(p); rect(p, 3, 3, 12, 12, [40, 40, 42]); rect(p, 6, 6, 9, 9, [150, 120, 80]); });
  add('piston_arm', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(y % 5 === 0 ? WOODD : WOOD, p.r, 0.06)); });
  const mouth = (r, hole) => p => { bordered([120, 120, 120], [90, 90, 90])(p); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < r) p.set(x, y, d < hole ? [20, 20, 22] : [60, 60, 64]); } };
  add('dispenser_front', mouth(4.6, 2.6)); add('dispenser_front_vertical', mouth(5.5, 3.2)); add('dropper_front', mouth(3.2, 1.6)); add('dropper_front_vertical', mouth(4, 2));
  add('hopper_outside', p => { fillN(p, [72, 72, 76]); frame(p, [50, 50, 54]); });
  add('hopper_top', p => { fillN(p, [72, 72, 76]); frame(p, [95, 95, 100], 2); rect(p, 2, 2, 13, 13, [28, 28, 30]); rect(p, 6, 6, 9, 9, [40, 40, 44]); });
  add('hopper_icon', icon(p => { rect(p, 1, 3, 14, 6, [80, 80, 84]); rect(p, 2, 3, 13, 3, [110, 110, 116]); rect(p, 4, 7, 11, 10, [70, 70, 74]); rect(p, 6, 11, 9, 13, [60, 60, 64]); }));
  const lamp = (glass, line) => p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const edge = x === 0 || y === 0 || x === 15 || y === 15, grid = x % 5 === 0 || y % 5 === 0; p.set(x, y, vary(edge ? [90, 60, 35] : grid ? line : glass, p.r, 0.08)); } };
  add('spark_lamp', lamp([110, 70, 40], [70, 45, 25])); add('spark_lamp_on', lamp([255, 205, 120], [200, 120, 50]));
  add('tone_block', p => { planks([120, 80, 50])(p); frame(p, [80, 52, 32]); rect(p, 5, 5, 10, 10, [70, 45, 28]); p.set(8, 6, [30, 20, 12]); p.set(8, 7, [30, 20, 12]); p.set(8, 8, [30, 20, 12]); p.set(7, 9, [30, 20, 12]); p.set(6, 9, [30, 20, 12]); });
  const dl = (glass, edge) => p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x < 2 || y < 2 || x > 13 || y > 13 ? edge : (x - 2) % 4 === 3 || (y - 2) % 4 === 3 ? mul(glass, 0.7) : glass, p.r, 0.06)); };
  add('daylight_detector_top', dl([170, 200, 225], [225, 220, 205])); add('daylight_detector_inverted_top', dl([70, 90, 140], [200, 195, 180]));
  add('daylight_detector_side', p => planks([150, 115, 70])(p));
  const rings = base => p => { noisy(base, 0.06, 0.1)(p); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < 1.6 || (d > 3.2 && d < 4.8) || (d > 6.4 && d < 7.6)) p.set(x, y, vary([215, 40, 35], p.r, 0.06)); else if (d < 8) p.set(x, y, vary([235, 225, 210], p.r, 0.04)); } };
  add('target_top', rings([200, 175, 110])); add('target_side', rings([200, 175, 110]));
  add('tripwire', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([205, 205, 205], p.r, 0.05)); });
  add('tripwire_hook_icon', icon(p => { rect(p, 7, 1, 8, 9, WOOD); for (let a = 0; a < 12; a++) { const t = a / 12 * 6.283; p.set(Math.round(7.5 + Math.cos(t) * 3), Math.round(11.5 + Math.sin(t) * 3), IRON); } }));
  add('trapped_chest_front', p => { planks([150, 105, 50])(p); frame(p, [90, 62, 30]); for (let x = 1; x < 15; x++) p.set(x, 5, [90, 62, 30]); rect(p, 7, 4, 8, 7, [200, 200, 200]); p.set(7, 6, [200, 40, 30]); p.set(8, 6, [200, 40, 30]); });
  const ironPanel = (holes) => p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x === 0 || x === 15 || y === 0 || y === 15 ? IROND : IRON, p.r, 0.04)); for (const [x0, y0, x1, y1] of holes) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) p.set(x, y, [0, 0, 0], 0); };
  add('iron_door_top', ironPanel([[3, 3, 6, 8], [9, 3, 12, 8]])); add('iron_door_bottom', p => { ironPanel([])(p); for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) p.set(x, y, IROND); rect(p, 3, 7, 12, 8, [175, 175, 182]); });
  add('oak_trapdoor', p => { planks(WOOD)(p); frame(p, WOODD, 2); for (const [x, y] of [[4, 4], [5, 4], [10, 4], [11, 4], [4, 11], [5, 11], [10, 11], [11, 11], [4, 5], [11, 5], [4, 10], [11, 10]]) p.set(x, y, [0, 0, 0], 0); });
  add('iron_trapdoor', ironPanel([[3, 3, 5, 5], [10, 3, 12, 5], [3, 10, 5, 12], [10, 10, 12, 12]]));
  add('oak_fence_gate_icon', icon(p => { rect(p, 1, 3, 2, 13, WOOD); rect(p, 13, 3, 14, 13, WOOD); rect(p, 3, 5, 12, 6, WOODD); rect(p, 3, 10, 12, 11, WOODD); rect(p, 7, 7, 8, 9, WOODD); }));
  add('slime_block', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const inner = x > 2 && x < 13 && y > 2 && y < 13, edge = x === 0 || y === 0 || x === 15 || y === 15; p.set(x, y, vary(edge ? mul(SLIME, 0.75) : inner ? mul(SLIME, 0.85) : SLIME, p.r, 0.06), inner ? 230 : 170); } });
  const honey = top => p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const edge = x === 0 || y === 0 || x === 15 || y === 15; p.set(x, y, vary(edge ? [200, 120, 20] : top ? [250, 180, 40] : [240, 165, 35], p.r, 0.05), edge ? 230 : 190); } };
  add('honey_block_top', honey(true)); add('honey_block_side', honey(false));
  add('crafter_side', p => { fillN(p, [110, 110, 114]); frame(p, [70, 70, 74]); rect(p, 3, 3, 12, 6, [150, 115, 70]); rect(p, 6, 9, 9, 12, REDD); });
  add('crafter_bottom', p => { fillN(p, [90, 90, 94]); frame(p, [60, 60, 64]); });
  add('crafter_front', p => { fillN(p, [110, 110, 114]); frame(p, [70, 70, 74], 2); for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) rect(p, 3 + x * 4, 3 + y * 4, 4 + x * 4, 4 + y * 4, [40, 40, 44]); });
  add('honey_bottle', icon(p => { rect(p, 6, 2, 9, 4, [200, 200, 210]); rect(p, 7, 1, 8, 1, [140, 100, 60]); for (let y = 5; y < 15; y++) for (let x = 4; x < 12; x++) if (Math.hypot(x - 7.5, y - 10) < 4.6) p.set(x, y, y > 7 ? [240, 170, 40] : [220, 230, 240]); }));
})();

// ------------------------------------------------------------------ sounds (procedural)
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { osc, nz } = VF.Sound.synth, Rr = VF.Sound.recipes;
  Object.assign(Rr, {
    piston_out: (o, p) => { nz(o, { filt: 'bandpass', f: [600, 1400], q: 1.5, dur: 0.18, g: 0.35 }, p); osc(o, { type: 'square', f: [90, 140], dur: 0.12, g: 0.06, filt: ['lowpass', 500] }, p); nz(o, { at: 0.08, filt: 'lowpass', f: 900, dur: 0.08, g: 0.3 }, p); },
    piston_in: (o, p) => { nz(o, { filt: 'bandpass', f: [1300, 500], q: 1.5, dur: 0.18, g: 0.3 }, p); osc(o, { type: 'square', f: [140, 80], dur: 0.12, g: 0.05, filt: ['lowpass', 500] }, p); },
    crafter: (o, p) => { nz(o, { filt: 'bandpass', f: [1800, 900], q: 2, dur: 0.12, g: 0.25 }, p); osc(o, { at: 0.05, type: 'triangle', f: [660, 880], dur: 0.12, g: 0.08 }, p); },
    slime_bounce: (o, p) => { nz(o, { filt: 'lowpass', f: [700, 250], dur: 0.15, g: 0.35 }, p); osc(o, { f: [160, 320], dur: 0.18, g: 0.2 }, p); },
  });
  // tone block instruments: F#3 at pitch 1 (the classic rules: 0.5..2 over two octaves), each with its own timbre
  const F0 = 185, note = (fn) => (o, p) => fn(o, p, F0 * p);
  const tone = (o, f, type, dur, g, opt = {}) => osc(o, Object.assign({ type, f, dur, g, a: 0.003 }, opt), 1);
  Object.assign(Rr, {
    note_harp: note((o, p, f) => { tone(o, f, 'triangle', 0.9, 0.22); tone(o, f * 2, 'sine', 0.5, 0.06); }),
    note_bass: note((o, p, f) => { tone(o, f / 4, 'triangle', 0.6, 0.35); tone(o, f / 2, 'sine', 0.3, 0.1); }),
    note_basedrum: note((o, p, f) => { osc(o, { f: [f / 2, f / 6], dur: 0.25, g: 0.45 }, 1); nz(o, { filt: 'lowpass', f: 400, dur: 0.06, g: 0.2 }, 1); }),
    note_snare: note((o, p, f) => { nz(o, { filt: 'bandpass', f: f * 6, q: 0.8, dur: 0.15, g: 0.35 }, 1); tone(o, f, 'triangle', 0.08, 0.1); }),
    note_hat: note((o, p, f) => { nz(o, { filt: 'highpass', f: f * 25, dur: 0.06, g: 0.3 }, 1); }),
    note_bell: note((o, p, f) => { tone(o, f * 2, 'sine', 1.4, 0.18); tone(o, f * 4.2, 'sine', 0.8, 0.07); tone(o, f * 5.4, 'sine', 0.5, 0.04); }),
    note_flute: note((o, p, f) => { tone(o, f, 'sine', 0.7, 0.2, { a: 0.04, vib: [5, 4] }); nz(o, { filt: 'bandpass', f: f * 2, q: 4, dur: 0.4, g: 0.04 }, 1); }),
    note_chime: note((o, p, f) => { tone(o, f * 4, 'sine', 1.6, 0.14); tone(o, f * 8.1, 'sine', 0.9, 0.05); }),
    note_guitar: note((o, p, f) => { tone(o, f / 2, 'sawtooth', 0.7, 0.12, { filt: ['lowpass', f * 3] }); tone(o, f, 'triangle', 0.5, 0.08); }),
    note_xylophone: note((o, p, f) => { tone(o, f * 2, 'sine', 0.35, 0.25); tone(o, f * 6, 'sine', 0.12, 0.08); }),
    note_iron_xylophone: note((o, p, f) => { tone(o, f, 'square', 0.6, 0.06, { filt: ['lowpass', f * 4] }); tone(o, f * 2, 'sine', 0.8, 0.12); }),
    note_cow_bell: note((o, p, f) => { tone(o, f * 1.5, 'square', 0.35, 0.07, { filt: ['bandpass', f * 3, 3] }); tone(o, f * 2.25, 'square', 0.3, 0.05, { filt: ['bandpass', f * 4, 3] }); }),
    note_didgeridoo: note((o, p, f) => { tone(o, f / 4, 'sawtooth', 0.9, 0.12, { filt: ['lowpass', f * 1.5, 4], vib: [6, 3] }); }),
    note_bit: note((o, p, f) => { tone(o, f, 'square', 0.5, 0.08); }),
    note_banjo: note((o, p, f) => { tone(o, f, 'sawtooth', 0.4, 0.1, { filt: ['bandpass', f * 3, 2] }); tone(o, f * 2, 'triangle', 0.25, 0.08); }),
    note_pling: note((o, p, f) => { tone(o, f, 'sine', 1.2, 0.18); tone(o, f * 2, 'triangle', 1, 0.1); tone(o, f * 3, 'sine', 0.6, 0.05); }),
  });
}

VF.Spark = { vibrate, occluded, muffled, WOOL, DAMPEN, songOf, fullness, container, jukeStart, jukeStop, LECTERN_PAGES, D6, H4, F4, COND, SOURCE, queue, update, tick, schedule, weak, strong, sig, input, powered, qcPowered, wireUpdate, wirePoints,
  shape: rsShape, placeState, use, projectileHit, containerChanged, insertOne, analog, daylightPower, resolve, movable, destroyable, MovingBlock,
  hookUpdate, tripChanged, DUST, viewer(w, pos, n) { const R = st(w), k = pk(pos[0], pos[1], pos[2]); R.viewers.set(k, Math.max(0, (R.viewers.get(k) || 0) + n)); notifyPower(w, pos[0], pos[1], pos[2]); }, st };
})(globalThis.VF = globalThis.VF || {});
