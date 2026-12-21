// Voxel Frontier - rails and railcarts (classic mechanics: AbstractRailcart.moveAlongTrack, RailState, PoweredRailBlock).
// Rails: meta = shape. Plain rails 0-9 (0 N-S, 1 E-W, 2-5 ascending E/W/N/S, 6-9 curves SE/SW/NW/NE); powered, detector and
// activator rails 0-5 | 8 powered. A placed rail joins the rails around it (and turns them toward itself when they are free).
// Railcarts are mob types (`def.cart`, `ownMove`) so that hitting, riding, saving and /summon work as for mobs; their physics is
// in the tick hook below. Kinds: railcart (ride it; picks up mobs it rolls into), chest_railcart (27 slots), hopper_railcart
// (5 slots, pulls items from above), tnt_railcart (explodes), furnace_railcart (burns coal and pushes itself).
(function (VF) {
'use strict';
const B = VF.B, BL = VF.BLOCKS, S = VF.state, W = VF.World;
const id = s => s & 1023, meta = s => s >>> 10;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];       // facing4: N E S W
const opp4 = f => (f + 2) & 3;
// the two facings a rail shape joins, and (for ascending shapes) the facing it climbs toward
const CONN = [[0, 2], [1, 3], [1, 3], [1, 3], [0, 2], [0, 2], [2, 1], [2, 3], [0, 3], [0, 1]];
const UP = { 2: 1, 3: 3, 4: 0, 5: 2 };
// classic exits (x, y, z) per shape
const EXITS = [
  [[0, 0, -1], [0, 0, 1]], [[-1, 0, 0], [1, 0, 0]], [[-1, -1, 0], [1, 0, 0]], [[-1, 0, 0], [1, -1, 0]], [[0, 0, -1], [0, -1, 1]], [[0, -1, -1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0]], [[0, 0, 1], [-1, 0, 0]], [[0, 0, -1], [-1, 0, 0]], [[0, 0, -1], [1, 0, 0]]];
const isRail = s => !!BL[id(s)].rail;
const shapeOf = s => { const d = BL[id(s)]; return d.rail === 'plain' ? Math.min(9, meta(s) & 15) : Math.min(5, meta(s) & 7); };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

// ------------------------------------------------------------------ rail shapes and placement
// the rail next to (x,y,z) toward facing f: same level, one up, or one down
function neighbour(w, x, y, z, f) {
  const [dx, dz] = DIRS[f];
  for (const dy of [0, 1, -1]) if (isRail(w.getBlock(x + dx, y + dy, z + dz))) return [x + dx, y + dy, z + dz];
  return null;
}
const pointsAt = (w, n, f) => CONN[shapeOf(w.getBlock(n[0], n[1], n[2]))].includes(opp4(f)); // the rail n (lying toward f from us) joins back to us
// how many of a rail's two ends are joined to a rail that joins back
function linked(w, x, y, z) {
  let c = 0;
  for (const f of CONN[shapeOf(w.getBlock(x, y, z))]) { const n = neighbour(w, x, y, z, f); if (n && pointsAt(w, n, f)) c++; }
  return c;
}
// a shape joining the facings in `pair`; straight rails climb toward a rail one block up; only plain rails curve
function shapeFrom(w, x, y, z, pair, plain) {
  const [a, b] = pair;
  if ((a & 1) === (b & 1)) {
    const ns = !(a & 1);
    for (const f of pair) { const [dx, dz] = DIRS[f]; if (isRail(w.getBlock(x + dx, y + 1, z + dz))) return ns ? (f === 0 ? 4 : 5) : (f === 1 ? 2 : 3); }
    return ns ? 0 : 1;
  }
  if (!plain) return shapeFrom(w, x, y, z, [a, opp4(a)], plain);
  const n = pair.includes(0), e = pair.includes(1);
  return n ? (e ? 9 : 8) : (e ? 6 : 7);
}
// the shape for a new rail at (x,y,z) (the classic rules, simplified)
function placeShape(w, x, y, z, plain, yaw) {
  const cand = [];
  for (let f = 0; f < 4; f++) { const n = neighbour(w, x, y, z, f); if (n && (pointsAt(w, n, f) || linked(w, n[0], n[1], n[2]) < 2)) cand.push(f); }
  const has = f => cand.includes(f);
  let pair;
  if (has(0) && has(2)) pair = [0, 2];
  else if (has(1) && has(3)) pair = [1, 3];
  else if (plain && (has(0) || has(2)) && (has(1) || has(3))) pair = [has(2) ? 2 : 0, has(1) ? 1 : 3];
  else if (has(0) || has(2)) pair = [0, 2];
  else if (has(1) || has(3)) pair = [1, 3];
  else pair = (VF.yawToFacing(yaw) & 1) ? [1, 3] : [0, 2];
  return shapeFrom(w, x, y, z, pair, plain);
}
// after placing: free rails next to it turn toward it
function joinNeighbours(w, x, y, z) {
  const s = w.getBlock(x, y, z);
  for (const f of CONN[shapeOf(s)]) {
    const n = neighbour(w, x, y, z, f); if (!n) continue;
    const ns = w.getBlock(n[0], n[1], n[2]), nd = BL[id(ns)], back = opp4(f), plain = nd.rail === 'plain';
    if (pointsAt(w, n, f)) { // already joined: a flat rail one below us now climbs toward us
      const sh = shapeOf(ns);
      if (n[1] === y - 1 && (sh === 0 || sh === 1)) setShape(w, n, ns, shapeFrom(w, n[0], n[1], n[2], CONN[sh], plain));
      continue;
    }
    if (linked(w, n[0], n[1], n[2]) >= 2) continue;
    // keep its one joined end (if any), and add the end toward us
    let keep = -1;
    for (const g of CONN[shapeOf(ns)]) { const m = neighbour(w, n[0], n[1], n[2], g); if (m && !(m[0] === x && m[2] === z) && pointsAt(w, m, g)) keep = g; }
    const pair = keep >= 0 && keep !== back ? [keep, back] : [back, opp4(back)];
    setShape(w, n, ns, shapeFrom(w, n[0], n[1], n[2], pair, plain));
  }
}
function setShape(w, n, ns, sh) {
  const plain = BL[id(ns)].rail === 'plain', m = meta(ns);
  const nm = plain ? sh : sh | (m & 8);
  if (nm !== m) w.setBlock(n[0], n[1], n[2], S(id(ns), nm));
}
const placeBlock0 = W.prototype.placeBlock;
W.prototype.placeBlock = function (x, y, z, s) {
  const d = BL[id(s)];
  if (!d.rail) return placeBlock0.call(this, x, y, z, s);
  const P = this.rsEnts && this.rsEnts.player;
  const sh = placeShape(this, x, y, z, d.rail === 'plain', P ? P.yaw : 0);
  if (!placeBlock0.call(this, x, y, z, S(id(s), sh))) return false;
  joinNeighbours(this, x, y, z);
  if (d.rail === 'powered' || d.rail === 'activator') powerUpdate(this, x, y, z);
  return true;
};

// ------------------------------------------------------------------ powered and activator rails: power runs up to 8 rails along a line
function nextAlong(w, x, y, z, s, f) {
  const [dx, dz] = DIRS[f], up = UP[shapeOf(s)] === f ? 1 : 0;
  for (const dy of up ? [1] : [0, -1]) if (isRail(w.getBlock(x + dx, y + dy, z + dz))) return [x + dx, y + dy, z + dz];
  return null;
}
function railPowered(w, x, y, z, s) {
  const R = VF.Spark;
  if (R.powered(w, x, y, z)) return true;
  for (const f of CONN[shapeOf(s)]) {
    let c = [x, y, z], cs = s;
    for (let i = 0; i < 8; i++) {
      const n = nextAlong(w, c[0], c[1], c[2], cs, f); if (!n) break;
      const ns = w.getBlock(n[0], n[1], n[2]);
      if (id(ns) !== id(s) || !CONN[shapeOf(ns)].includes(opp4(f))) break;
      if (R.powered(w, n[0], n[1], n[2])) return true;
      c = n; cs = ns;
    }
  }
  return false;
}
function powerUpdate(w, x, y, z) {
  const s = w.getBlock(x, y, z), want = railPowered(w, x, y, z, s);
  if (want !== !!(meta(s) & 8)) w.setBlock(x, y, z, want ? s | S(0, 8) : s & ~S(0, 8));
}

// ------------------------------------------------------------------ detector rails: powered while a railcart is on them (checked every 20 ticks)
function cartsAt(w, x, y, z) {
  const em = w.rsEnts; if (!em) return [];
  return em.list.filter(e => e.def && e.def.cart && !e.dead && Math.floor(e.x) === x && Math.floor(e.z) === z && Math.floor(e.y - 0.05) === y);
}
function detect(w, x, y, z) {
  const s = w.getBlock(x, y, z);
  if (id(s) !== B.detector_rail || (meta(s) & 8)) return;
  w.setBlock(x, y, z, s | S(0, 8));
  VF.Spark.containerChanged(w, x, y, z);
  VF.Spark.schedule(w, x, y, z, 20);
}
function detectorTick(w, x, y, z) {
  const s = w.getBlock(x, y, z);
  if (!(meta(s) & 8)) return;
  if (cartsAt(w, x, y, z).length) { VF.Spark.schedule(w, x, y, z, 20); VF.Spark.containerChanged(w, x, y, z); return; }
  w.setBlock(x, y, z, s & ~S(0, 8));
  VF.Spark.containerChanged(w, x, y, z);
}

// ------------------------------------------------------------------ railcart physics (the classic rules)
// the point on the rail under (x,y,z), or null
function getPos(w, x, y, z) {
  const i = Math.floor(x), k = Math.floor(z); let j = Math.floor(y);
  if (isRail(w.getBlock(i, j - 1, k))) j--;
  const s = w.getBlock(i, j, k); if (!isRail(s)) return null;
  const [e0, e1] = EXITS[shapeOf(s)];
  const d0 = i + 0.5 + e0[0] * 0.5, d1 = j + 0.0625 + e0[1] * 0.5, d2 = k + 0.5 + e0[2] * 0.5;
  const d3 = i + 0.5 + e1[0] * 0.5, d4 = j + 0.0625 + e1[1] * 0.5, d5 = k + 0.5 + e1[2] * 0.5;
  const dx = d3 - d0, dy = (d4 - d1) * 2, dz = d5 - d2;
  const t = dx === 0 ? z - k : dz === 0 ? x - i : ((x - d0) * dx + (z - d2) * dz) * 2;
  let Y = d1 + dy * t;
  if (dy < 0) Y += 1; else if (dy > 0) Y += 0.5;
  return [d0 + dx * t, Y, d2 + dz * t];
}
const maxSpeed = m => (m.def.cart === 'furnace_railcart' ? (m.inWater ? 3 : 4) : (m.inWater ? 4 : 8)) / 20;
const carrying = m => !!(m.rider || m.passenger);
function moveAlongTrack(m, w, pos, s) {
  m.fallDistance = 0;
  const old = getPos(w, m.x, m.y, m.z), sh = shapeOf(s), kind = BL[id(s)].rail;
  let y = pos[1], pw = false, brake = false;
  if (kind === 'powered') { pw = !!(meta(s) & 8); brake = !pw; }
  const slope = m.inWater ? 0.0078125 * 0.2 : 0.0078125;
  if (sh === 2) { m.vx -= slope; y++; } else if (sh === 3) { m.vx += slope; y++; } else if (sh === 4) { m.vz += slope; y++; } else if (sh === 5) { m.vz -= slope; y++; }
  const [e0, e1] = EXITS[sh];
  let dx = e1[0] - e0[0], dz = e1[2] - e0[2];
  const len = Math.hypot(dx, dz);
  if (m.vx * dx + m.vz * dz < 0) { dx = -dx; dz = -dz; }
  const sp = Math.min(2, Math.hypot(m.vx, m.vz));
  m.vx = sp * dx / len; m.vz = sp * dz / len;
  // a rider pressing forward gets a stopped cart rolling (slowly)
  const P = m.rider;
  if (P && P.rideInput && P.rideInput.fwd > 0 && m.vx * m.vx + m.vz * m.vz < 0.01) {
    m.vx += -Math.sin(P.yaw) * 0.02; m.vz += -Math.cos(P.yaw) * 0.02; brake = false;
  }
  if (brake) { const h = Math.hypot(m.vx, m.vz); if (h < 0.03) { m.vx = m.vy = m.vz = 0; } else { m.vx *= 0.5; m.vy = 0; m.vz *= 0.5; } }
  const p0x = pos[0] + 0.5 + e0[0] * 0.5, p0z = pos[2] + 0.5 + e0[2] * 0.5, p1x = pos[0] + 0.5 + e1[0] * 0.5, p1z = pos[2] + 0.5 + e1[2] * 0.5;
  const ax = p1x - p0x, az = p1z - p0z;
  const t = ax === 0 ? m.z - pos[2] : az === 0 ? m.x - pos[0] : ((m.x - p0x) * ax + (m.z - p0z) * az) * 2;
  m.x = p0x + ax * t; m.y = y; m.z = p0z + az * t;
  const k = carrying(m) ? 0.75 : 1, mx = maxSpeed(m);
  m.move(clamp(k * m.vx, -mx, mx), 0, clamp(k * m.vz, -mx, mx));
  if (e0[1] !== 0 && Math.floor(m.x) - pos[0] === e0[0] && Math.floor(m.z) - pos[2] === e0[2]) m.y += e0[1];
  else if (e1[1] !== 0 && Math.floor(m.x) - pos[0] === e1[0] && Math.floor(m.z) - pos[2] === e1[2]) m.y += e1[1];
  slowdown(m);
  const nw = getPos(w, m.x, m.y, m.z);
  if (nw && old) {
    const d = (old[1] - nw[1]) * 0.05, h = Math.hypot(m.vx, m.vz);
    if (h > 0) { m.vx *= (h + d) / h; m.vz *= (h + d) / h; }
    m.y = nw[1];
  }
  const j = Math.floor(m.x), i = Math.floor(m.z);
  if (j !== pos[0] || i !== pos[2]) { const h = Math.hypot(m.vx, m.vz); m.vx = h * (j - pos[0]); m.vz = h * (i - pos[2]); }
  if (m.def.cart === 'furnace_railcart') { // the push follows the track
    const v2 = m.vx * m.vx + m.vz * m.vz, p2 = (m.pushX || 0) ** 2 + (m.pushZ || 0) ** 2;
    if (p2 > 1e-4 && v2 > 0.001) { const a = Math.sqrt(v2), b = Math.sqrt(p2); m.pushX = m.vx / a * b; m.pushZ = m.vz / a * b; }
  }
  if (pw) {
    const h = Math.hypot(m.vx, m.vz);
    if (h > 0.01) { m.vx += m.vx / h * 0.06; m.vz += m.vz / h * 0.06; }
    else { // a powered rail starts a stopped cart, away from a solid block at one end
      const C = VF.Spark.COND, b = (dx2, dz2) => C[id(w.getBlock(pos[0] + dx2, pos[1], pos[2] + dz2))];
      if (sh === 1) { if (b(-1, 0)) m.vx = 0.02; else if (b(1, 0)) m.vx = -0.02; }
      else if (sh === 0) { if (b(0, -1)) m.vz = 0.02; else if (b(0, 1)) m.vz = -0.02; }
    }
  }
}
function slowdown(m) {
  if (m.def.cart === 'furnace_railcart') {
    const p = Math.hypot(m.pushX || 0, m.pushZ || 0);
    if (p > 3e-4) { m.pushX /= p; m.pushZ /= p; m.vx = m.vx * 0.8 + m.pushX; m.vz = m.vz * 0.8 + m.pushZ; }
    else { m.vx *= 0.98; m.vz *= 0.98; }
  }
  const f = m.inWater ? 0.95 : carrying(m) ? 0.997 : 0.96;
  m.vx *= f; m.vy = 0; m.vz *= f;
}
function offTrack(m) {
  const mx = maxSpeed(m);
  m.vx = clamp(m.vx, -mx, mx); m.vz = clamp(m.vz, -mx, mx);
  if (m.onGround) { m.vx *= 0.5; m.vy *= 0.5; m.vz *= 0.5; }
  const fall = m.fallDistance;
  m.move(m.vx, m.vy, m.vz);
  if (m.onGround && m.def.cart === 'tnt_railcart' && fall >= 3) { boom(m, Math.min(4, (fall / 10) ** 2 * 4 + 1)); return; } // a TNT railcart that drops 3+ blocks goes off
  if (m.onGround) m.fallDistance = 0;
  if (!m.onGround) { m.vx *= 0.95; m.vy *= 0.95; m.vz *= 0.95; }
}

// ------------------------------------------------------------------ what each kind does
function activate(m, on) { // an activator rail under the cart (every tick)
  const k = m.def.cart;
  if (k === 'railcart' && on) {
    if (m.rider) m.rider.dismount();
    if (m.passenger) { m.passenger.cart = null; m.passenger.pickCd = 40; m.passenger = null; }
  } else if (k === 'tnt_railcart' && on && !(m.tntFuse > 0)) prime(m, 80);
  else if (k === 'hopper_railcart') m.hopperOff = on;
}
function prime(m, t) { m.tntFuse = t; VF.sfx('fuse', m.x, m.y + 0.5, m.z, 1); }
function boom(m, power) {
  if (m.dead) return;
  m.dead = true;
  const em = m.ents, w = m.world;
  if (m.rider) m.rider.dismount();
  if (em) VF.explode(w, em, m.x, m.y + 0.3, m.z, power, w.rules.mobGriefing, { def: { display: 'Railcart with TNT' }, igniter: m.igniter || null });
}
function addItem(items, stack) { // one item into a cart's slots
  for (const it of items) if (it && VF.sameItem(it, stack) && it.count < VF.maxStack(it)) { it.count++; return true; }
  for (let i = 0; i < items.length; i++) if (!items[i]) { items[i] = VF.copyStack(stack, 1); return true; }
  return false;
}
function hopperPull(m, w) { // like a hopper block: from the container above, else items lying in or on the cart
  const x = Math.floor(m.x), y = Math.floor(m.y - 0.05), z = Math.floor(m.z), R = VF.Spark;
  const up = R.container(w, x, y + 1, z);
  if (up && !up.cart) {
    const def = BL[id(w.getBlock(x, y + 1, z))], slots = def.interact === 'furnace' ? [2] : up.items.map((_, i) => i);
    for (const i of slots) { const it = up.items[i]; if (it && addItem(m.cartItems, it)) { if (--it.count <= 0) up.items[i] = null; R.containerChanged(w, x, y + 1, z); return true; } }
    return false;
  }
  const em = m.ents; if (!em) return false;
  for (const e of em.list) {
    if (!(e instanceof VF.ItemEntity) || e.dead || !e.stack) continue;
    if (Math.abs(e.x - m.x) > 0.75 || Math.abs(e.z - m.z) > 0.75 || e.y < m.y - 0.2 || e.y > m.y + 1.2) continue;
    let moved = false;
    while (e.stack.count > 0 && addItem(m.cartItems, e.stack)) { e.stack.count--; moved = true; }
    if (e.stack.count <= 0) e.dead = true;
    if (moved) return true;
  }
  return false;
}
// break the cart: what it carries comes out (creative: nothing drops)
function breakCart(m, drops) {
  if (m.dead) return;
  if (m.rider) m.rider.dismount();
  if (m.passenger) { m.passenger.cart = null; m.passenger = null; }
  m.dead = true;
  const em = m.ents; if (!em) return;
  if (drops) em.spawnItem(m.x, m.y + 0.4, m.z, VF.makeStack(m.type));
  for (const it of m.cartItems || []) if (it) em.spawnItem(m.x, m.y + 0.4, m.z, it);
  VF.sfxBlock('break', S(B.iron_block), Math.floor(m.x), Math.floor(m.y), Math.floor(m.z));
}
// living things and other carts bump into the cart (the classic rules); an empty railcart scoops up a mob
const RIDES = m => m.isMob && !m.def.cart && !m.def.selfMove && !m.def.aquatic && !m.def.flies && m.type !== 'iron_sentinel' && m.type !== 'deepwatcher' && m.type !== 'star_dragon' && !m.rider && !m.cart && !(m.pickCd > 0);
function bump(m, em) {
  const b = m.bb(), P = em.player;
  for (const e of P ? [P, ...em.list] : em.list) {
    if (e === m || e.dead || e.deathTime || e === m.passenger || e.cart) continue;
    if (e === P ? (!P.alive || P.vehicle === m || P.flying) : !e.isMob) continue;
    const eb = e.bb();
    if (eb[0] >= b[3] + 0.2 || eb[3] <= b[0] - 0.2 || eb[2] >= b[5] + 0.2 || eb[5] <= b[2] - 0.2 || eb[1] >= b[4] || eb[4] <= b[1]) continue;
    let dx = e.x - m.x, dz = e.z - m.z, d = dx * dx + dz * dz;
    if (d < 1e-4) continue;
    d = Math.sqrt(d); dx /= d; dz /= d; const k = Math.min(1, 1 / d); dx *= k * 0.05; dz *= k * 0.05;
    if (e.def && e.def.cart) { // carts in line share their speed
      const ax = Math.abs((e.x - m.x) * -Math.sin(m.yaw) + (e.z - m.z) * -Math.cos(m.yaw)) / (d || 1);
      if (ax < 0.8) continue;
      const vx = (e.vx + m.vx) / 2, vz = (e.vz + m.vz) / 2;
      m.vx = m.vx * 0.2 + vx - dx; m.vz = m.vz * 0.2 + vz - dz; e.vx = e.vx * 0.2 + vx + dx; e.vz = e.vz * 0.2 + vz + dz;
      continue;
    }
    if (m.def.cart === 'railcart' && !m.rider && !m.passenger && e !== P && RIDES(e) && m.vx * m.vx + m.vz * m.vz > 0.01) { m.passenger = e; e.cart = m; continue; }
    m.vx -= dx; m.vz -= dz; e.vx += dx / 4; e.vz += dz / 4;
  }
}

// ------------------------------------------------------------------ the cart mob types
const { part } = VF.MobKit;
const BODY = { all: 'mob_cart_side', top: 'mob_cart_floor', bottom: 'mob_cart_side' };
function cartModel(inside) {
  return st => {
    const m = st.mob, wob = m.wobble ? Math.sin((m.wobble - st.a) * 1.2) * (m.wobble / 10) * 0.25 * (m.hurtDir || 1) : 0, r = [0, 0, wob], pv = [0, 6, 0];
    const P = [part([-8, 1, -10, 8, 3, 10], BODY, pv, r), part([-8, 3, -10, -7, 10, 10], BODY, pv, r), part([7, 3, -10, 8, 10, 10], BODY, pv, r),
      part([-7, 3, -10, 7, 10, -9], BODY, pv, r), part([-7, 3, 9, 7, 10, 10], BODY, pv, r),
      part([-8.5, 0, -7, -7.5, 2.5, -4], 'mob_cart_wheel', pv, r), part([7.5, 0, -7, 8.5, 2.5, -4], 'mob_cart_wheel', pv, r),
      part([-8.5, 0, 4, -7.5, 2.5, 7], 'mob_cart_wheel', pv, r), part([7.5, 0, 4, 8.5, 2.5, 7], 'mob_cart_wheel', pv, r)];
    if (inside) P.push(...inside(m, st).map(p => Object.assign(p, { pivot: pv, rot: r })));
    return P;
  };
}
const CARTS = {
  railcart: null,
  chest_railcart: () => [part([-6, 3, -6, 6, 14, 6], { all: 'chest_side', top: 'chest_top', bottom: 'chest_top', front: 'chest_front' })],
  hopper_railcart: () => [part([-7, 8, -7, 7, 14, 7], { all: 'hopper_outside', top: 'hopper_top' }), part([-4, 3, -4, 4, 8, 4], 'hopper_outside')],
  tnt_railcart: m => [Object.assign(part([-7, 3, -7, 7, 17, 7], { all: 'tnt_side', top: 'tnt_top', bottom: 'tnt_bottom' }), { bright: m.tntFuse > 0 && (m.tntFuse >> 2) % 2 === 0 })],
  furnace_railcart: m => [part([-7, 3, -7, 7, 17, 7], { all: 'furnace_side', top: 'furnace_top', bottom: 'furnace_top', front: m.fuel > 0 ? 'furnace_front_on' : 'furnace_front' })],
};
const DISPLAY = { railcart: 'Railcart', chest_railcart: 'Railcart with Chest', hopper_railcart: 'Railcart with Hopper', tnt_railcart: 'Railcart with TNT', furnace_railcart: 'Railcart with Furnace' };
const SLOTS = { chest_railcart: 27, hopper_railcart: 5 };
for (const type of Object.keys(CARTS)) {
  VF.defineMob(type, { hp: 1, w: 0.98, h: 0.7, speed: 0, kind: 'passive', cat: 'misc', despawns: false, attack: 'none', ownMove: true, noPush: true, noFall: true,
    fireImmune: type !== 'tnt_railcart', kbRes: 1, display: DISPLAY[type], drops: [], cart: type, riderY: -0.3, step: 0 },
  cartModel(CARTS[type]),
  {
    init(m) { m.persistent = true; if (SLOTS[type]) m.cartItems = new Array(SLOTS[type]).fill(null); if (type === 'tnt_railcart') m.tntFuse = -1; },
    restore(m) { if (SLOTS[type] && !Array.isArray(m.cartItems)) m.cartItems = new Array(SLOTS[type]).fill(null); },
    ai() { return true; },
    tick: cartTick,
    hurt(m, amount, magic, attacker) {
      if (m.dead) return null;
      if (magic === 'kill' || magic === 'void') { breakCart(m, false); return null; }
      const blast = VF.explode.depth > 0;
      if (type === 'tnt_railcart' && (blast || magic === 'fire' || magic === 'lava')) { if (blast) prime(m, 1 + Math.floor(Math.random() * 10)); else boom(m, 4); return null; }
      if (magic && magic !== 'mob' && !blast) return null; // carts don't drown or burn
      const creative = VF.MobKit.isPlayer(attacker) && attacker.creative;
      m.wobble = 10; m.hurtDir = -(m.hurtDir || 1); m.cdmg = (m.cdmg || 0) + amount * 10;
      VF.sfxBlock('hit', S(B.iron_block), Math.floor(m.x), Math.floor(m.y), Math.floor(m.z));
      if (creative || m.cdmg > 40 || blast) {
        if (type === 'tnt_railcart' && !creative && (blast || m.vx * m.vx + m.vz * m.vz >= 0.01)) { if (!(m.tntFuse > 0)) prime(m, 1 + Math.floor(Math.random() * 20) + Math.floor(Math.random() * 20)); return null; }
        breakCart(m, !creative);
      }
      return null;
    },
    interact(m, P, hd) {
      if (P.sneaking) return false;
      if (type === 'railcart') { if (m.rider || m.passenger) return false; P.startRiding(m); return true; }
      if (SLOTS[type]) { P.events.push({ type: 'open', ui: 'chest', cart: m }); return true; }
      if (type === 'furnace_railcart' && hd && (hd.name === 'coal' || hd.name === 'charcoal')) {
        if (!P.creative) P.inv.consumeHeld();
        m.fuel = Math.min(32000, (m.fuel || 0) + 3600);
        m.pushX = m.x - P.x; m.pushZ = m.z - P.z;
        return true;
      }
      return false;
    },
  });
}
for (const k of ['cartItems', 'fuel', 'pushX', 'pushZ', 'tntFuse', 'hopperOff', 'cdmg']) if (VF.MOB_SAVE_KEYS && !VF.MOB_SAVE_KEYS.includes(k)) VF.MOB_SAVE_KEYS.push(k);

function cartTick(m, em) {
  const w = m.world;
  m.stepHeight = 0;
  if (m.wobble > 0) m.wobble--;
  if (m.cdmg > 0) m.cdmg--;
  if (m.pickCd > 0) m.pickCd--;
  m.vy -= 0.04;
  const i = Math.floor(m.x), k = Math.floor(m.z); let j = Math.floor(m.y);
  if (isRail(w.getBlock(i, j - 1, k))) j--;
  const s = w.getBlock(i, j, k);
  let pitch = 0;
  if (isRail(s)) {
    moveAlongTrack(m, w, [i, j, k], s);
    const kind = BL[id(s)].rail;
    if (kind === 'detector') detect(w, i, j, k);
    else if (kind === 'activator') activate(m, !!(meta(s) & 8));
    const up = UP[shapeOf(s)];
    if (up !== undefined) { const [dx, dz] = DIRS[up]; pitch = (-Math.sin(m.yaw) * dx - Math.cos(m.yaw) * dz) > 0 ? Math.PI / 4 : -Math.PI / 4; }
  } else offTrack(m);
  if (m.dead) return;
  // face along the way it goes (a cart has no front: turn at most a quarter)
  const ddx = m.x - m.px, ddz = m.z - m.pz;
  if (ddx * ddx + ddz * ddz > 1e-5) { let yaw = Math.atan2(-ddx, -ddz); if (Math.abs(angDiff(m.yaw, yaw)) > Math.PI / 2) yaw += Math.PI; m.yaw = m.yaw + angDiff(m.yaw, yaw); }
  m.headYaw = m.yaw;
  m.bodyPitch = (m.bodyPitch || 0) + (pitch - (m.bodyPitch || 0)) * 0.6;
  bump(m, em);
  if (m.passenger) { const p = m.passenger; if (p.dead || p.deathTime || p.cart !== m) m.passenger = null; else { p.px = m.px; p.py = m.py + 0.25; p.pz = m.pz; p.x = m.x; p.y = m.y + 0.25; p.z = m.z; } }
  // rolling sound
  const sp = Math.hypot(ddx, ddz);
  if (sp > 0.05 && m.age % 8 === 0) VF.sfx('railcart_roll', m.x, m.y, m.z, Math.min(0.8, sp * 1.6), 0.7 + sp);
  // kinds
  const t = m.def.cart;
  if (t === 'hopper_railcart' && !m.hopperOff && m.age % 4 === 0) hopperPull(m, w);
  if (t === 'furnace_railcart') {
    if (m.fuel > 0) { m.fuel--; if (m.age % 4 === 0) em.puff(m.x, m.y + 1.2, m.z, 1, [0.35, 0.35, 0.35], 0.2, 0.12); }
    else { m.fuel = 0; m.pushX = m.pushZ = 0; }
  }
  if (t === 'tnt_railcart' && m.tntFuse > 0) {
    if (m.age % 2 === 0) em.puff(m.x, m.y + 1.2, m.z, 1, [0.5, 0.5, 0.5], 0.1, 0.1);
    if (--m.tntFuse <= 0) boom(m, 4 + Math.random() * 1.5 * Math.min(5, Math.hypot(m.vx, m.vz)));
  }
}

// a cart item used on a rail
function placeCart(w, em, x, y, z, type, yaw) {
  const s = w.getBlock(x, y, z);
  if (!isRail(s) || !VF.MOBS[type]) return null;
  const sh = shapeOf(s), up = sh >= 2 && sh <= 5 ? 0.5 : 0;
  const c = em.spawnMob(type, x + 0.5, y + 0.0625 + up, z + 0.5, (CONN[sh][0] & 1) ? Math.PI / 2 : 0, {});
  if (c) { c.savePrev(); VF.sfx('click', x + 0.5, y + 0.5, z + 0.5, 0.5, 0.5); }
  return c;
}

// ------------------------------------------------------------------ textures and sounds (procedural, original)
if (VF.Textures) (function () {
  const T = VF.Textures, add = T.add, { vary, mul, OUT, planks, rect } = T.paint;
  const STEEL = [150, 150, 155], TIE = [110, 80, 45], TIED = [90, 65, 35];
  const ties = (p, a, b) => { for (const y of [1, 5, 9, 13]) for (let x = 2; x < 14; x++) { p.set(x, y, a); p.set(x, y + 1, b); } };
  const rails = (p, c) => { for (let y = 0; y < 16; y++) { p.set(3, y, c); p.set(12, y, c); p.set(2, y, mul(c, 0.7)); p.set(13, y, mul(c, 0.7)); } };
  const railTile = (rail, a, b, mid) => p => { p.clear(); ties(p, a, b); if (mid) mid(p); rails(p, rail); };
  add('rail_corner', p => {
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { // ties across the bend, rails as arcs round the south-east corner
      const d = Math.hypot(16 - x - 0.5, 16 - y - 0.5), a = Math.atan2(16 - y, 16 - x);
      if (d > 2 && d < 15 && (Math.floor(a / (Math.PI / 2) * 7) % 2 === 0) && Math.abs(((a / (Math.PI / 2) * 7) % 1) - 0.5) < 0.35) p.set(x, y, d < 8 ? TIED : TIE);
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(16 - x - 0.5, 16 - y - 0.5);
      if ((d > 3.4 && d < 4.6) || (d > 12.4 && d < 13.6)) p.set(x, y, STEEL);
    }
  });
  const GOLD = [235, 195, 60], RED = [220, 40, 30], REDD = [100, 20, 15];
  const stripe = c => p => { for (let y = 0; y < 16; y++) { p.set(7, y, c); p.set(8, y, mul(c, 0.8)); } };
  add('powered_rail', railTile(GOLD, TIE, TIED, stripe(REDD)));
  add('powered_rail_on', railTile(GOLD, TIE, TIED, stripe([255, 70, 40])));
  const plate = c => p => { rect(p, 5, 4, 10, 11, [120, 120, 125]); rect(p, 6, 5, 9, 10, [150, 150, 155]); p.set(7, 7, c); p.set(8, 7, c); p.set(7, 8, c); p.set(8, 8, c); };
  add('detector_rail', railTile(STEEL, TIE, TIED, plate(REDD)));
  add('detector_rail_on', railTile(STEEL, TIE, TIED, plate([255, 70, 40])));
  add('activator_rail', railTile(STEEL, [150, 45, 35], [110, 30, 25], stripe(REDD)));
  add('activator_rail_on', railTile(STEEL, [150, 45, 35], [110, 30, 25], stripe([255, 70, 40])));
  add('jukebox_side', p => { planks([125, 82, 52])(p); for (let i = 0; i < 16; i++) { p.set(i, 0, [70, 45, 28]); p.set(i, 15, [70, 45, 28]); p.set(0, i, [70, 45, 28]); p.set(15, i, [70, 45, 28]); } for (let i = 2; i < 14; i++) { p.set(i, 2, [95, 62, 38]); p.set(i, 13, [95, 62, 38]); } });
  add('jukebox_top', p => { planks([125, 82, 52])(p); for (let i = 0; i < 16; i++) { p.set(i, 0, [70, 45, 28]); p.set(i, 15, [70, 45, 28]); p.set(0, i, [70, 45, 28]); p.set(15, i, [70, 45, 28]); } rect(p, 3, 7, 12, 8, [25, 18, 12]); });
  // the cart body (mob model tiles)
  add('mob_cart_side', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x % 5 === 0 || y === 0 || y === 15 ? [95, 95, 100] : [130, 130, 136], p.r, 0.05)); for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13], [7, 7]]) p.set(x, y, [185, 185, 190]); });
  add('mob_cart_floor', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(y % 4 === 0 ? [80, 80, 84] : [105, 105, 110], p.r, 0.05)); });
  add('mob_cart_wheel', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(Math.hypot(x - 7.5, y - 7.5) < 3 ? [90, 90, 95] : [45, 45, 48], p.r, 0.05)); });
  // icons
  const icon = draw => p => { p.clear(); draw(p); p.outline(OUT); };
  const cart = (p, inner) => {
    for (let y = 8; y < 14; y++) for (let x = 1 + (y - 8) / 3; x < 15 - (y - 8) / 3; x++) p.set(Math.round(x), y, y === 8 ? [175, 175, 180] : y === 13 ? [90, 90, 95] : [135, 135, 140]);
    for (const x of [4, 11]) { p.set(x, 14, [40, 40, 44]); p.set(x + 1, 14, [40, 40, 44]); }
    if (inner) inner(p);
  };
  add('railcart', icon(p => cart(p)));
  add('chest_railcart', icon(p => cart(p, q => { rect(q, 4, 3, 11, 7, [150, 105, 45]); rect(q, 4, 5, 11, 5, [70, 45, 20]); q.set(7, 5, [210, 210, 210]); q.set(8, 5, [210, 210, 210]); })));
  add('hopper_railcart', icon(p => cart(p, q => { rect(q, 3, 4, 12, 5, [85, 85, 90]); rect(q, 5, 6, 10, 7, [70, 70, 75]); })));
  add('tnt_railcart', icon(p => cart(p, q => { rect(q, 4, 2, 11, 7, [210, 60, 40]); rect(q, 4, 4, 11, 5, [230, 230, 230]); })));
  add('furnace_railcart', icon(p => cart(p, q => { rect(q, 4, 2, 11, 7, [120, 120, 120]); rect(q, 6, 5, 9, 7, [30, 30, 30]); })));
  for (const it of VF.ITEM_LIST) if (it.disc) {
    const c = it.disc.col;
    add(it.name, icon(p => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d < 7.2) p.set(x, y, d < 1 ? [10, 10, 10] : d < 2.8 ? c : ((Math.floor(d * 2) % 2) ? [32, 32, 36] : [22, 22, 26]));
      }
      p.set(5, 4, [90, 90, 100]); p.set(4, 5, [90, 90, 100]); // shine
    }));
  }
})();
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { nz, osc } = VF.Sound.synth;
  VF.Sound.recipes.railcart_roll = (o, p) => { nz(o, { filt: 'lowpass', f: [260, 200], dur: 0.45, g: 0.35 }, p); nz(o, { filt: 'bandpass', f: 1800, q: 6, dur: 0.12, g: 0.06 }, p); osc(o, { at: 0.2, type: 'triangle', f: 70, dur: 0.1, g: 0.08 }, p); };
}

VF.Rails = { CONN, EXITS, isRail, shapeOf, placeShape, joinNeighbours, powerUpdate, railPowered, cartsAt, detect, detectorTick, getPos, placeCart, breakCart };
})(globalThis.VF = globalThis.VF || {});
