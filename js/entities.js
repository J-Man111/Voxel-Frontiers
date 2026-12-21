// Voxel Frontier - entities: shared AABB physics, dropped items, falling blocks, particles, entity manager (mobs live in mobs.js).
(function (VF) {
'use strict';
const B = VF.B;

// ------------------------------------------------------------------ physics
function gatherBoxes(world, x0, y0, z0, x1, y1, z1) {
  const out = [];
  for (let x = Math.floor(x0); x <= Math.floor(x1); x++) for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
    if (!world.isReady(x, z)) { out.push([x, -1000, z, x + 1, 1000, z + 1]); continue; }
    for (let y = Math.floor(y0) - 1; y <= Math.floor(y1); y++) {
      const s = world.getBlock(x, y, z);
      if (!s || !VF.SOLID[s & 1023]) continue;
      for (const b of VF.blockShapes(world, x, y, z, s, false)) out.push([x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]]);
    }
  }
  return out;
}
const EPS = 1e-7;
function clipAxis(boxes, bb, a, d) { // a: 0 x, 1 y, 2 z
  if (d === 0) return 0;
  const b1 = (a + 1) % 3, b2 = (a + 2) % 3;
  for (const c of boxes) {
    if (c[b1 + 3] <= bb[b1] + EPS || c[b1] >= bb[b1 + 3] - EPS || c[b2 + 3] <= bb[b2] + EPS || c[b2] >= bb[b2 + 3] - EPS) continue;
    if (d > 0 && bb[a + 3] <= c[a] + EPS) d = Math.min(d, c[a] - bb[a + 3]);
    else if (d < 0 && bb[a] >= c[a + 3] - EPS) d = Math.max(d, c[a + 3] - bb[a]);
  }
  return d;
}
function offset(bb, a, d) { bb[a] += d; bb[a + 3] += d; }
function collide(world, bb, dx, dy, dz) {
  const boxes = gatherBoxes(world, Math.min(bb[0], bb[0] + dx), Math.min(bb[1], bb[1] + dy), Math.min(bb[2], bb[2] + dz),
    Math.max(bb[3], bb[3] + dx), Math.max(bb[4], bb[4] + dy), Math.max(bb[5], bb[5] + dz));
  const b = bb.slice();
  dy = clipAxis(boxes, b, 1, dy); offset(b, 1, dy);
  if (Math.abs(dx) >= Math.abs(dz)) { dx = clipAxis(boxes, b, 0, dx); offset(b, 0, dx); dz = clipAxis(boxes, b, 2, dz); offset(b, 2, dz); }
  else { dz = clipAxis(boxes, b, 2, dz); offset(b, 2, dz); dx = clipAxis(boxes, b, 0, dx); offset(b, 0, dx); }
  return [dx, dy, dz, b];
}
function boxFree(world, bb) { return gatherBoxes(world, bb[0], bb[1], bb[2], bb[3], bb[4], bb[5]).every(c =>
  c[3] <= bb[0] + EPS || c[0] >= bb[3] - EPS || c[4] <= bb[1] + EPS || c[1] >= bb[4] - EPS || c[5] <= bb[2] + EPS || c[2] >= bb[5] - EPS); }

class Entity {
  constructor(world, x, y, z, w, h) {
    this.world = world; this.x = x; this.y = y; this.z = z; this.px = x; this.py = y; this.pz = z;
    this.vx = 0; this.vy = 0; this.vz = 0; this.w = w; this.h = h;
    this.onGround = false; this.hCol = false; this.dead = false; this.age = 0; this.stepHeight = 0; this.fallDistance = 0;
    this.yaw = 0;
  }
  bb() { const r = this.w / 2; return [this.x - r, this.y, this.z - r, this.x + r, this.y + this.h, this.z + r]; }
  savePrev() { this.px = this.x; this.py = this.y; this.pz = this.z; }
  lerp(a) { return [this.px + (this.x - this.px) * a, this.py + (this.y - this.py) * a, this.pz + (this.z - this.pz) * a]; }
  move(dx, dy, dz) {
    const bb = this.bb();
    let [rx, ry, rz, nb] = collide(this.world, bb, dx, dy, dz);
    if (this.stepHeight > 0 && (this.onGround || (dy < 0 && ry !== dy)) && (rx !== dx || rz !== dz)) {
      // try stepping up
      const up = collide(this.world, bb, 0, this.stepHeight, 0);
      const [sx, , sz, b2] = collide(this.world, up[3], dx, 0, dz);
      const down = collide(this.world, b2, 0, -(up[1]) + (dy < 0 ? dy : 0), 0);
      if (sx * sx + sz * sz > rx * rx + rz * rz + 1e-9) { rx = sx; rz = sz; ry = up[1] + down[1]; nb = down[3]; }
    }
    this.x = (nb[0] + nb[3]) / 2; this.y = nb[1]; this.z = (nb[2] + nb[5]) / 2;
    this.hCol = rx !== dx || rz !== dz;
    this.onGround = dy < 0 && ry !== dy;
    if (rx !== dx) this.vx = 0;
    if (rz !== dz) this.vz = 0;
    if (ry !== dy) this.vy = 0;
    if (this.onGround || ry > 0) { /* landed */ } else if (ry < 0) this.fallDistance -= ry;
    return [rx, ry, rz];
  }
  inFluid(kind, yOff = 0) { // kind 1 water, 2 lava; checks the block at feet + yOff
    const s = this.world.getBlock(Math.floor(this.x), Math.floor(this.y + yOff), Math.floor(this.z));
    return VF.FLUID[s & 1023] === kind;
  }
  touches(fn) { // any block in the (slightly shrunk) bounding box satisfying fn(state)
    const b = this.bb();
    for (let x = Math.floor(b[0] + 0.001); x <= Math.floor(b[3] - 0.001); x++)
      for (let y = Math.floor(b[1] + 0.001); y <= Math.floor(b[4] - 0.001); y++)
        for (let z = Math.floor(b[2] + 0.001); z <= Math.floor(b[5] - 0.001); z++) if (fn(this.world.getBlock(x, y, z), x, y, z)) return true;
    return false;
  }
}

// approximate light for entity rendering: [sky, block]
function lightAt(world, x, y, z) {
  const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z), top = world.topY(bx, bz);
  const sky = by >= top ? 15 : Math.max(0, 15 - 3 * (top - by));
  let blk = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const c = world.chunks.get(VF.chunkKey((bx >> 4) + dx, (bz >> 4) + dz));
    if (!c) continue;
    for (const [i, L] of c.lights) {
      const v = L - Math.abs(c.cx * 16 + (i & 15) - bx) - Math.abs((i >> 8) - 64 - by) - Math.abs(c.cz * 16 + ((i >> 4) & 15) - bz);
      if (v > blk) blk = v;
    }
  }
  return [sky, blk];
}

// ------------------------------------------------------------------ dropped item
class ItemEntity extends Entity {
  constructor(world, x, y, z, stack) {
    super(world, x, y, z, 0.25, 0.25);
    this.stack = stack; this.pickupDelay = 10; this.spin = Math.random() * 6.28;
  }
  tick(em) {
    this.savePrev(); this.age++;
    if (this.pickupDelay > 0) this.pickupDelay--;
    const def = VF.ITEMS[this.stack.id];
    if (this.inFluid(1, 0.1)) { this.vx *= 0.99; this.vz *= 0.99; this.vy = Math.min(this.vy + 0.005, 0.06); }
    else if (this.inFluid(2, 0.1)) { if (!def.fireproof) { this.dead = true; return; } this.vx *= 0.95; this.vz *= 0.95; this.vy = Math.min(this.vy + 0.01, 0.08); } // fireproof items float on lava
    else this.vy -= 0.04;
    // voidproof (fireproof) items that fall out of the world come back to where they last lay (or to the player)
    if (def.fireproof && this.y < -72) {
      const P = em.player, back = this.safe || (P && P.world === this.world ? [P.x, P.y + 0.5, P.z] : null);
      if (back) { [this.x, this.y, this.z] = back; this.vx = this.vy = this.vz = 0; this.savePrev(); if (em.puff) em.puff(this.x, this.y + 0.2, this.z, 8, [0.6, 0.35, 0.85], 0.6, 0.08); }
    }
    this.move(this.vx, this.vy, this.vz);
    if (this.onGround && def.fireproof && !this.inFluid(2, 0.1)) this.safe = [this.x, this.y + 0.1, this.z];
    const f = this.onGround ? 0.6 * 0.98 : 0.98;
    this.vx *= f; this.vz *= f; this.vy *= 0.98;
    if (this.onGround) this.vy *= -0.5;
    if (this.age > 6000 || this.y < -128) this.dead = true;
    if (this.age % 20 === 0) { // merge with nearby equal stacks
      for (const o of em.items) {
        if (o === this || o.dead || !VF.sameItem(o.stack, this.stack)) continue;
        if (Math.abs(o.x - this.x) > 0.6 || Math.abs(o.y - this.y) > 0.6 || Math.abs(o.z - this.z) > 0.6) continue;
        const room = VF.maxStack(this.stack) - this.stack.count;
        if (room <= 0) break;
        const n = Math.min(room, o.stack.count);
        this.stack.count += n; o.stack.count -= n;
        if (o.stack.count <= 0) o.dead = true;
      }
    }
  }
  render(R, a) {
    const [x, y0, z] = this.lerp(a), t = (this.age + a) / 20;
    const y = y0 + 0.1 + Math.sin(t * 2 + this.spin) * 0.05, rot = t + this.spin;
    const [sky, blk] = lightAt(this.world, x, y + 0.2, z);
    R.itemModel(this.stack.id, x, y, z, 0.25, rot, sky, blk, Math.min(3, 1 + Math.floor(this.stack.count / 16)));
  }
}

// ------------------------------------------------------------------ falling block
class FallingBlock extends Entity {
  constructor(world, x, y, z, state) { super(world, x + 0.5, y, z + 0.5, 0.98, 0.98); this.state = state; }
  tick(em) {
    this.savePrev(); this.age++; this.em = em;
    this.vy -= 0.04;
    this.move(this.vx, this.vy, this.vz);
    this.vy *= 0.98;
    const def = VF.BLOCKS[this.state & 1023];
    if (def.anvil !== undefined && this.fallDistance > 1 && this.em) { // a falling anvil hurts what it lands on (the classic rules: 2 per block, max 40)
      const n = Math.ceil(this.fallDistance - 1), dmg = Math.min(40, n * 2), P = this.em.player, b = this.bb();
      for (const e of [P, ...this.em.list]) {
        if (!e || e === this || (e === P ? !P.alive : !e.isMob || e.deathTime) || (e.hitByAnvil === this)) continue;
        const o = e.bb();
        if (o[0] < b[3] && o[3] > b[0] && o[1] < b[4] && o[4] > b[1] && o[2] < b[5] && o[5] > b[2]) {
          e.hitByAnvil = this;
          if (e === P) { P.lastAttackerName = 'a falling anvil'; P.hurt(dmg, 'anvil'); } else e.hurt(dmg, false, 0, 0, 0, null, null);
        }
      }
    }
    if (this.onGround || this.age > 600) {
      this.dead = true;
      const bx = Math.floor(this.x), by = Math.floor(this.y + 0.5), bz = Math.floor(this.z), w = this.world;
      if (def.anvil !== undefined && this.onGround) { // landing: chipped with chance 5% + 5% per block fallen
        VF.sfx('anvil_land', this.x, this.y, this.z, 0.8);
        if (Math.random() < 0.05 + Math.ceil(this.fallDistance - 1) * 0.05) {
          const next = ['chipped_anvil', 'damaged_anvil', null][def.anvil];
          if (!next) return;
          this.state = VF.B[next] | (this.state & 0xfc00);
        }
      }
      if (w.canFallInto(w.getBlock(bx, by, bz))) {
        const cur = w.getBlock(bx, by, bz);
        if (cur && !VF.FLUID[cur & 1023]) w.breakBlock(bx, by, bz, null);
        w.setBlock(bx, by, bz, this.state);
      } else if (w.hooks.dropItem) w.hooks.dropItem(this.x, this.y + 0.5, this.z, VF.makeStack(VF.blockItem(this.state & 1023)));
    }
  }
  render(R, a) {
    const [x, y, z] = this.lerp(a), [sky, blk] = lightAt(this.world, x, y + 0.5, z), def = VF.BLOCKS[this.state & 1023];
    R.box(x - 0.5, y, z - 0.5, x + 0.5, y + 1, z + 0.5, f => VF.Textures.uv(VF.faceTexName(def, f, 0)), null, sky, blk);
  }
}

// ------------------------------------------------------------------ primed TNT (the classic rules: fuse 80, power 4)
class PrimedTnt extends Entity {
  constructor(world, x, y, z, fuse, igniter) {
    super(world, x, y, z, 0.98, 0.98);
    const a = Math.random() * Math.PI * 2;
    this.vx = -Math.sin(a) * 0.02; this.vy = 0.2; this.vz = -Math.cos(a) * 0.02;
    this.fuse = fuse; this.igniter = igniter || null;
  }
  tick(em) {
    this.savePrev(); this.age++;
    this.vy -= 0.04;
    this.move(this.vx, this.vy, this.vz);
    this.vx *= 0.98; this.vy *= 0.98; this.vz *= 0.98;
    if (this.onGround) { this.vx *= 0.7; this.vz *= 0.7; this.vy *= -0.5; }
    if (this.y < -128) { this.dead = true; return; }
    if (--this.fuse <= 0) {
      this.dead = true;
      if (!this.inFluid(1, 0.1)) VF.explode(this.world, em, this.x, this.y + 0.0625 * 1, this.z, 4, true, this);
      else { VF.sfx('explode', this.x, this.y, this.z, 1); em.puff(this.x, this.y + 0.5, this.z, 30, [0.85, 0.85, 0.85], 3, 0.25); }
    } else if (this.age % 2 === 0) em.puff(this.x, this.y + 1.05, this.z, 1, [0.6, 0.6, 0.6], 0.1, 0.08);
  }
  render(R, a) {
    const [x, y, z] = this.lerp(a), [sky, blk] = lightAt(this.world, x, y + 0.5, z), def = VF.BLOCKS[VF.B.tnt];
    const f = this.fuse - a + 1, s = f < 10 ? 1 + (1 - Math.max(0, f) / 10) ** 4 * 0.3 : 1, r = 0.5 * s;
    const flash = Math.floor(f / 5) % 2 === 0;
    const white = VF.Textures.uv('white_wool');
    R.box(x - r, y + 0.5 - r, z - r, x + r, y + 0.5 + r, z + r, flash ? () => white : fc => VF.Textures.uv(VF.faceTexName(def, fc, 0)), null, flash ? 15 : sky, flash ? 15 : blk);
  }
}

// ------------------------------------------------------------------ experience orb (the classic rules)
// Flies toward the player within 8 blocks; on pickup, Renewal repairs equipment first (2 durability per point).
class XpOrb extends Entity {
  constructor(world, x, y, z, value) {
    super(world, x, y, z, 0.5, 0.5);
    this.value = value; this.pickupDelay = 10;
    this.vx = (Math.random() * 0.2 - 0.1) * 2; this.vy = Math.random() * 0.2 * 2; this.vz = (Math.random() * 0.2 - 0.1) * 2;
    this.spin = Math.random() * 100;
  }
  bb() { return [this.x - 0.25, this.y, this.z - 0.25, this.x + 0.25, this.y + 0.5, this.z + 0.25]; }
  tick(em) {
    this.savePrev(); this.age++;
    if (this.pickupDelay > 0) this.pickupDelay--;
    if (this.inFluid(1, 0.1)) { this.vy = Math.min(this.vy + 0.0005, 0.06); this.vx *= 0.99; this.vz *= 0.99; }
    else this.vy -= 0.03;
    if (this.inFluid(2, 0.1)) { this.vy = 0.2; this.vx = (Math.random() - 0.5) * 0.2; this.vz = (Math.random() - 0.5) * 0.2; }
    const P = em.player;
    if (P && P.alive && !P.spectator) {
      const dx = P.x - this.x, dy = P.y + P.eyeH / 2 - this.y, dz = P.z - this.z, d = Math.hypot(dx, dy, dz) / 8;
      if (d < 1) { const f = (1 - d) * (1 - d) * 0.1; this.vx += dx / (d * 8 || 1) * f; this.vy += dy / (d * 8 || 1) * f; this.vz += dz / (d * 8 || 1) * f; }
    }
    this.move(this.vx, this.vy, this.vz);
    const fr = this.onGround ? 0.6 * 0.98 : 0.98;
    this.vx *= fr; this.vz *= fr; this.vy *= 0.98;
    if (this.onGround) this.vy *= -0.9;
    if (this.age > 6000 || this.y < -128) { this.dead = true; return; }
    if (P && P.alive && this.pickupDelay <= 0 && (P.xpDelay || 0) <= 0) {
      const pb = P.bb();
      if (this.x > pb[0] - 0.5 && this.x < pb[3] + 0.5 && this.y > pb[1] - 0.5 && this.y < pb[4] + 0.25 && this.z > pb[2] - 0.5 && this.z < pb[5] + 0.5) {
        P.xpDelay = 2; this.dead = true;
        VF.sfx('orb', this.x, this.y, this.z, 0.25, 0.55 + Math.random() * 0.7);
        const left = mend(P, this.value);
        if (left > 0) P.addXp(left);
      }
    }
  }
  render(R, a) {
    const [x, y, z] = this.lerp(a), t = (this.age + a + this.spin) / 2;
    const g = (Math.sin(t) + 1) * 0.5, size = 0.12 + Math.min(0.2, Math.log2(this.value + 1) * 0.03);
    const uv = VF.Textures.uv('xp_orb');
    R.billboard(x, y + 0.25, z, size, uv, [0.5 + g * 0.5, 1, 0.2 + g * 0.3], 15, 15);
  }
}
// Renewal: a random damaged equipped item with Renewal (hand or armor) soaks up the XP; returns what is left
function mend(P, value) {
  const E = VF.Ench;
  const cands = [P.inv.held, P.inv.offhand, ...P.inv.armor].filter(s => s && E.level(s, 'renewal') && s.damage > 0);
  if (!cands.length) return value;
  const s = cands[Math.floor(Math.random() * cands.length)];
  const j = value * 2, k = Math.min(j, s.damage);
  s.damage -= k;
  const left = value - Math.floor(k * value / j);
  return left > 0 ? mend(P, left) : 0;
}

function applyArmor(dmg, armor, tough) {
  const f = Math.min(20, Math.max(armor / 5, armor - 4 * dmg / (tough + 8)));
  return dmg * (1 - f / 25);
}

// ------------------------------------------------------------------ particles
class Particle {
  constructor(world, x, y, z, vx, vy, vz, uv, tint, life, size, color, grav = 0.04) {
    Object.assign(this, { world, x, y, z, vx, vy, vz, uv, tint, life, size, color, grav, age: 0, px: x, py: y, pz: z });
  }
  tick() {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.age++;
    this.vy -= this.grav;
    const [dx, dy, dz, b] = collide(this.world, [this.x - 0.05, this.y, this.z - 0.05, this.x + 0.05, this.y + 0.1, this.z + 0.05], this.vx, this.vy, this.vz);
    this.x = (b[0] + b[3]) / 2; this.y = b[1]; this.z = (b[2] + b[5]) / 2;
    if (dy !== this.vy) { this.vy = 0; this.vx *= 0.7; this.vz *= 0.7; }
    this.vx *= 0.98; this.vy *= 0.98; this.vz *= 0.98;
  }
}

// ------------------------------------------------------------------ manager
class Entities {
  constructor(world) { this.world = world; this.list = []; this.particles = []; this.player = null; this.spawner = new VF.MobSpawner(); }
  get items() { return this.list.filter(e => e instanceof ItemEntity); }
  add(e) { this.list.push(e); return e; }
  spawnItem(x, y, z, stack, vel) {
    if (!stack || stack.count <= 0) return null;
    const e = new ItemEntity(this.world, x, y - 0.125, z, stack);
    if (vel) { e.vx = vel[0]; e.vy = vel[1]; e.vz = vel[2]; }
    else { e.vx = (Math.random() - 0.5) * 0.2; e.vy = 0.2; e.vz = (Math.random() - 0.5) * 0.2; }
    return this.add(e);
  }
  // experience: split into orbs like the classic rules (values 1, 3, 7, 17, ...)
  spawnXp(x, y, z, value) {
    value = Math.floor(value);
    if (value <= 0) return;
    for (const v of VF.Ench.splitXp(value)) this.add(new XpOrb(this.world, x, y, z, v));
  }
  spawnFalling(x, y, z, state) { return this.add(new FallingBlock(this.world, x, y, z, state)); }
  spawnTnt(x, y, z, fuse = 80, igniter) { VF.sfx('fuse', x, y, z, 1); return this.add(new PrimedTnt(this.world, x, y, z, fuse, igniter)); }
  spawnMob(type, x, y, z, yaw, opts) { if (!VF.MOBS[type]) return null; const m = new VF.Mob(this.world, type, x, y, z, yaw || 0, opts || {}); m.ents = this; return this.add(m); }
  spawnArrow(x, y, z, vx, vy, vz, shooter, base, pickup, crit, effect) { return this.add(new VF.Arrow(this.world, x, y, z, vx, vy, vz, shooter, base, pickup, crit, effect)); }
  spawnThrown(kind, x, y, z, vx, vy, vz, shooter, opts) { return this.add(new VF.Thrown(this.world, kind, x, y, z, vx, vy, vz, shooter, opts)); }
  // the player hit something: tamed pets join in
  ownerAttacked(e) { if (e && e !== this.player) VF.MobKit.petTarget(this, e); }
  get mobs() { return this.list.filter(e => e.isMob && !e.deathTime && !e.dead); }
  // smoke / poof: n specks spreading from a point
  puff(x, y, z, n, color, spread = 0.5, size = 0.12) {
    const uv = VF.Textures.uv('white_wool'), du = (uv[2] - uv[0]) / 4, dv = (uv[3] - uv[1]) / 4;
    for (let i = 0; i < n; i++) {
      const c = color.map(v => v * (0.75 + Math.random() * 0.25));
      this.particles.push(new Particle(this.world, x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, z + (Math.random() - 0.5) * spread,
        (Math.random() - 0.5) * 0.15 * spread, Math.random() * 0.1, (Math.random() - 0.5) * 0.15 * spread,
        [uv[0] + du, uv[1] + dv, uv[0] + 2 * du, uv[1] + 2 * dv], 0, 15 + Math.floor(Math.random() * 20), size * (0.6 + Math.random() * 0.8), c, -0.003));
    }
    if (this.particles.length > 800) this.particles.splice(0, this.particles.length - 800);
  }
  breakParticles(x, y, z, state) {
    const def = VF.BLOCKS[state & 1023];
    if (def.model === 'none' || def.fluid) return;
    const tn = def.crop ? def.crop.tex[Math.min(7, (state >>> 10) & 7)] : VF.faceTexName(def, 0, state >>> 10);
    const uv = VF.Textures.uv(tn), du = (uv[2] - uv[0]) / 4, dv = (uv[3] - uv[1]) / 4;
    for (let i = 0; i < 20; i++) {
      const u0 = uv[0] + Math.floor(Math.random() * 3) * du, v0 = uv[1] + Math.floor(Math.random() * 3) * dv;
      const px = x + Math.random(), py = y + Math.random(), pz = z + Math.random();
      this.particles.push(new Particle(this.world, px, py, pz, (px - x - 0.5) * 0.2, Math.random() * 0.2 + 0.05, (pz - z - 0.5) * 0.2,
        [u0, v0, u0 + du, v0 + dv], def.tintId, 15 + Math.floor(Math.random() * 15), 0.08 + Math.random() * 0.06));
    }
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }
  // potion swirl: a slowly rising coloured speck
  effectParticle(x, y, z, color) {
    const uv = VF.Textures.uv('white_wool'), du = (uv[2] - uv[0]) / 4, dv = (uv[3] - uv[1]) / 4;
    this.particles.push(new Particle(this.world, x, y, z, (Math.random() - 0.5) * 0.02, 0.02, (Math.random() - 0.5) * 0.02,
      [uv[0] + du, uv[1] + dv, uv[0] + 2 * du, uv[1] + 2 * dv], 0, 20 + Math.floor(Math.random() * 10), 0.05, color, -0.002));
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }
  tick(player) {
    this.player = player;
    if (VF.Path) VF.Path.budget = 6;
    this.spawner.tick(this, player);
    for (const e of this.list) {
      if (!(e.def && e.def.alwaysTick) && !this.world.isReady(Math.floor(e.x), Math.floor(e.z))) { e.savePrev(); continue; }
      e.tick(this);
      if (e instanceof ItemEntity && !e.dead && e.pickupDelay <= 0 && player && player.alive) {
        const pb = player.bb();
        if (e.x > pb[0] - 1 && e.x < pb[3] + 1 && e.y > pb[1] - 0.5 && e.y < pb[4] + 0.5 && e.z > pb[2] - 1 && e.z < pb[5] + 1) {
          const left = player.inv.add(e.stack);
          if (left !== e.stack.count) VF.sfx('pop', e.x, e.y, e.z, 0.4, 1.4 + Math.random() * 0.6);
          if (left === 0) e.dead = true; else e.stack.count = left;
        }
      }
    }
    this.list = this.list.filter(e => !e.dead);
    this.push(player);
    for (const p of this.particles) p.tick();
    this.particles = this.particles.filter(p => p.age < p.life);
  }
  render(R, a) {
    const cx = R.cam.x, cz = R.cam.z, max = (this.world.renderDist * 16) ** 2;
    for (const e of this.list) if ((e.x - cx) ** 2 + (e.z - cz) ** 2 < max || (e.def && e.def.farRender)) e.render(R, a);
    for (const p of this.particles) {
      const x = p.px + (p.x - p.px) * a, y = p.py + (p.y - p.py) * a, z = p.pz + (p.z - p.pz) * a;
      const [sky, blk] = [p.world.topY(Math.floor(x), Math.floor(z)) <= y ? 15 : 6, 0];
      R.billboard(x, y, z, p.size, p.uv, p.color || R.tintFor(p.tint, x, z), sky, blk);
    }
  }
  // living things push each other apart (the classic rules, simplified)
  push(player) {
    const L = this.mobs.filter(m => !m.rider && !m.cart && !m.def.noPush && !m.hidden); // seated passengers (boats, carts, camels) don't push
    if (player && player.alive && !player.flying && !player.vehicle) L.push(player);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (Math.abs(a.y - b.y) > Math.max(a.h || 1.8, b.h || 1.8)) continue;
      const dx = b.x - a.x, dz = b.z - a.z, r = ((a.w || 0.6) + (b.w || 0.6)) / 2, d = Math.max(Math.abs(dx), Math.abs(dz));
      if (d >= r || d < 1e-4) continue;
      const l = Math.hypot(dx, dz), f = 0.05 / Math.max(l, 0.1);
      a.vx -= dx * f; a.vz -= dz * f; b.vx += dx * f; b.vz += dz * f;
    }
  }
  // closest living mob hit by a ray (items and arrows are not targeted)
  raycast(ox, oy, oz, dx, dy, dz, maxD, ignore) {
    let best = null;
    for (const e of this.list) {
      if (!e.isMob || e.deathTime || e === ignore || e.hidden) continue;
      for (const [part, b] of e.hitBoxes ? e.hitBoxes() : [[null, e.bb()]]) { // multi-part mobs (star dragon): which part was hit
        const h = VF.rayBox(ox - b[0], oy - b[1], oz - b[2], dx, dy, dz, [0, 0, 0, b[3] - b[0], b[4] - b[1], b[5] - b[2]]);
        if (h && h[0] <= maxD && (!best || h[0] < best.t)) best = { e, t: h[0], part };
      }
    }
    if (best) best.e.hitPart = best.part;
    return best;
  }
  inBox(b) { return this.list.filter(e => { const o = e.bb(); return o[0] < b[3] && o[3] > b[0] && o[1] < b[4] && o[4] > b[1] && o[2] < b[5] && o[5] > b[2]; }); }
  serialize() {
    return { mobs: this.list.filter(e => e.isMob && !e.deathTime && !e.dead).map(m => m.serialize()), animalChunks: [...this.spawner.animalChunks], spawner: this.spawner.serialize() };
  }
  restore(o) {
    if (!o || Array.isArray(o)) return; // old saves stored training dummies (removed)
    for (const m of o.mobs || []) { const e = VF.Mob.restore(this.world, m); if (e) { e.ents = this; this.add(e); } }
    for (const k of o.animalChunks || []) this.spawner.animalChunks.add(k);
    this.spawner.restore(o.spawner);
  }
}

VF.Physics = { collide, gatherBoxes, boxFree, applyArmor };
VF.Entity = Entity; VF.ItemEntity = ItemEntity; VF.XpOrb = XpOrb; VF.PrimedTnt = PrimedTnt; VF.Entities = Entities; VF.lightAt = lightAt; VF.Particle = Particle;
})(globalThis.VF = globalThis.VF || {});
