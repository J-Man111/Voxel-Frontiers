// Voxel Frontier - thrown trident (Loyalty, Harpooning) and fishing hook (Angler's Luck, Lure), classic behaviour.
(function (VF) {
'use strict';
const id = s => s & 1023;
const AQUATIC = new Set(['cod', 'salmon', 'tropical_fish', 'pufferfish', 'squid', 'glow_squid', 'dolphin', 'turtle', 'axolotl', 'tadpole', 'guardian', 'elder_guardian']);

// a thin camera-facing quad from a to b (fishing line)
function line(R, a, b, w, color, sky, blk) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const cx = (a[0] + b[0]) / 2 - R.cam.x, cy = (a[1] + b[1]) / 2 - R.cam.y, cz = (a[2] + b[2]) / 2 - R.cam.z;
  let px = dy * cz - dz * cy, py = dz * cx - dx * cz, pz = dx * cy - dy * cx;
  const l = Math.hypot(px, py, pz) || 1; px = px / l * w; py = py / l * w; pz = pz / l * w;
  const uv = VF.Textures.uv('white_wool'), du = (uv[2] - uv[0]) / 4;
  const u = [uv[0] + du, uv[1] + du, uv[0] + 2 * du, uv[1] + 2 * du];
  R.quad([[a[0] - px, a[1] - py, a[2] - pz], [b[0] - px, b[1] - py, b[2] - pz], [b[0] + px, b[1] + py, b[2] + pz], [a[0] + px, a[1] + py, a[2] + pz]], u, color, 1, sky, blk);
}

// ------------------------------------------------------------------ thrown trident (the classic rules)
class ThrownTrident extends VF.Entity {
  constructor(world, owner, stack, x, y, z, vx, vy, vz, creativeOnly) {
    super(world, x, y, z, 0.5, 0.5);
    Object.assign(this, { owner, shooter: owner, stack, vx, vy, vz, creativeOnly, stuck: null, dealt: false, returning: false, stuckTicks: 0 });
    this.loyalty = VF.Ench.level(stack, 'loyalty');
    this.aimYaw = Math.atan2(vx, vz); this.aimPitch = Math.atan2(vy, Math.hypot(vx, vz));
  }
  bb() { return [this.x - 0.25, this.y - 0.25, this.z - 0.25, this.x + 0.25, this.y + 0.25, this.z + 0.25]; }
  tick(em) {
    this.savePrev(); this.age++;
    const w = this.world, P = this.owner;
    if (this.stuck && !VF.SOLID[id(w.getBlock(...this.stuck))]) { this.stuck = null; this.vx = this.vy = this.vz = 0; }
    // Loyalty: after hitting something (or falling into the void) it flies back to the thrower
    if (this.loyalty && P && P.alive && (this.dealt || this.stuck || this.y < -64) && !this.returning) { this.returning = true; VF.sfx('trident_return', this.x, this.y, this.z, 0.8); }
    if (this.returning) {
      this.stuck = null;
      const dx = P.x - this.x, dy = P.eyeY - this.y, dz = P.z - this.z, d = Math.hypot(dx, dy, dz) || 1;
      const k = 0.05 * this.loyalty;
      this.vx = this.vx * 0.95 + dx / d * k * 3; this.vy = this.vy * 0.95 + dy / d * k * 3; this.vz = this.vz * 0.95 + dz / d * k * 3;
      this.x += this.vx; this.y += this.vy; this.z += this.vz;
      this.aimYaw = Math.atan2(-this.vx, -this.vz); this.aimPitch = Math.atan2(-this.vy, Math.hypot(this.vx, this.vz));
      if (d < 1.5) this.pickup(P);
      if (!P.alive || this.age > 2400) this.dropHere(em);
      return;
    }
    if (this.stuck) {
      if (++this.stuckTicks > 1200 && !this.loyalty) { this.dead = true; return; }
      if (P && P.alive && this.age > 5) {
        const pb = P.bb();
        if (this.x > pb[0] - 1 && this.x < pb[3] + 1 && this.y > pb[1] - 0.5 && this.y < pb[4] + 0.5 && this.z > pb[2] - 1 && this.z < pb[5] + 1) this.pickup(P);
      }
      return;
    }
    const sp = Math.hypot(this.vx, this.vy, this.vz);
    if (sp > 1e-4) {
      const dx = this.vx / sp, dy = this.vy / sp, dz = this.vz / sp;
      const bh = w.raycast(this.x, this.y, this.z, dx, dy, dz, sp);
      const tMax = bh && VF.SOLID[id(bh.state)] ? bh.t : sp;
      const best = this.dealt ? null : VF.hitScan(em, this, dx, dy, dz, tMax, 0.3);
      if (best) {
        const e = best.e;
        let dmg = 8;
        const imp = VF.Ench.level(this.stack, 'harpooning');
        if (imp && e.def && (e.def.aquatic || AQUATIC.has(e.type))) dmg += 2.5 * imp;
        if (e === em.player) { e.lastAttackerName = 'a Trident'; e.hurt(dmg, 'trident'); }
        else { e.hurt(dmg, false, this.vx, this.vz, 0.4, null, this.owner, true); if (this.owner === em.player) em.ownerAttacked(e); }
        VF.sfx('trident_hit', this.x, this.y, this.z, 0.9);
        // Stormcall: during a thunderstorm a hit on a target under open sky calls down lightning
        const cw = this.world || em.world;
        if (VF.Ench.level(this.stack, 'stormcall') && VF.Weather && cw && cw.weather && cw.weather.thunder && cw.weather.rain && e !== em.player &&
          Math.floor(e.y) >= cw.topY(Math.floor(e.x), Math.floor(e.z))) VF.Weather.strike(cw, em, em.player, e.x, Math.floor(e.y), e.z);
        this.dealt = true;
        this.vx *= -0.01; this.vy *= -0.1; this.vz *= -0.01;
        return;
      }
      if (tMax < sp) {
        this.x += dx * (tMax - 0.05); this.y += dy * (tMax - 0.05); this.z += dz * (tMax - 0.05);
        this.stuck = [bh.x, bh.y, bh.z]; this.vx = this.vy = this.vz = 0;
        VF.sfx('trident_land', this.x, this.y, this.z, 0.7);
        return;
      }
    }
    this.x += this.vx; this.y += this.vy; this.z += this.vz;
    const water = VF.FLUID[id(w.getBlock(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)))] === 1;
    const drag = 0.99; // a trident keeps its speed in water
    this.vx *= drag; this.vy *= drag; this.vz *= drag; this.vy -= 0.05;
    if (water && this.age % 3 === 0) em.puff(this.x, this.y, this.z, 1, [0.7, 0.85, 1], 0.2, 0.06);
    if (sp > 1e-3) { this.aimYaw = Math.atan2(this.vx, this.vz); this.aimPitch = Math.atan2(this.vy, Math.hypot(this.vx, this.vz)); }
    if (this.y < -128 && !this.loyalty) this.dead = true;
  }
  pickup(P) {
    if (this.creativeOnly || P.inv.add(this.stack) === 0) { this.dead = true; VF.sfx('pop', this.x, this.y, this.z, 0.4, 1.6); }
  }
  dropHere(em) { this.dead = true; if (!this.creativeOnly) em.spawnItem(this.x, this.y, this.z, this.stack); }
  render(R, a) {
    const [x, y, z] = this.lerp(a), [sky, blk] = VF.lightAt(this.world, x, y, z);
    const cy = Math.cos(this.aimYaw), sy = Math.sin(this.aimYaw), cp = Math.cos(this.aimPitch), sp = Math.sin(this.aimPitch);
    const xf = (px, py, pz) => { const Y = py * cp + pz * sp, Z = -py * sp + pz * cp; return [x + px * cy + Z * sy, y + Y, z - px * sy + Z * cy]; };
    const shaft = VF.Textures.uv('tidestone'), prong = VF.Textures.uv('iron_block');
    R.boxXf(-0.03, -0.03, -0.9, 0.03, 0.03, 0.4, () => shaft, null, sky, blk, xf);
    R.boxXf(-0.12, -0.03, 0.4, 0.12, 0.03, 0.46, () => prong, null, sky, blk, xf);
    for (const px of [-0.12, 0, 0.12]) R.boxXf(px - 0.025, -0.025, 0.46, px + 0.025, 0.025, px ? 0.62 : 0.7, () => prong, null, sky, blk, xf);
  }
}

// ------------------------------------------------------------------ fishing hook (the classic rules)
// Cast with use; it bobs on water. After 5-30 s (Lure: -5 s per level) a fish approaches, then bites for 1-2 s:
// reel in during the bite to catch something. Hooked mobs are pulled toward the player.
const FISH = [['cod', 60], ['salmon', 25], ['tropical_fish', 2], ['pufferfish', 13]];
const JUNK = [['lily_pad', 17], ['leather', 10], ['bone', 10], ['glass_bottle', 10], ['string', 5], ['fishing_rod', 2], ['bowl', 10], ['stick', 5], ['ink_sac', 1], ['rotten_flesh', 10], ['tripwire_hook', 10]];
const TREASURE = [['bow', 1], ['enchanted_book', 1], ['fishing_rod', 1], ['name_tag', 1], ['nautilus_shell', 1], ['saddle', 1]];
function fishLoot(luck, open) {
  const rng = new VF.Random((Math.random() * 4294967296) >>> 0);
  const groups = [[FISH, 85 - luck], [JUNK, 10 - 2 * luck]];
  if (open) groups.push([TREASURE, 5 + 2 * luck]); // treasure only in open water (the classic rules)
  const g = rng.weighted(groups.filter(x => x[1] > 0), 1)[0];
  const [name] = rng.weighted(g.filter(([n]) => VF.I[n] !== undefined), 1);
  const st = VF.makeStack(name, name === 'ink_sac' ? 10 : 1);
  const def = VF.ITEMS[st.id];
  if (g === JUNK && def.durability) st.damage = Math.floor(def.durability * (0.1 + Math.random() * 0.8));
  if (g === TREASURE) {
    if (def.durability) st.damage = Math.floor(def.durability * Math.random() * 0.25);
    if (name === 'enchanted_book') { st.id = VF.I.book; VF.Ench.enchantWithLevels(st, 30, true, rng); }
    else if (def.durability) VF.Ench.enchantWithLevels(st, 30, true, rng);
  }
  return st;
}
class FishingHook extends VF.Entity {
  constructor(world, owner, rod) {
    const [dx, dy, dz] = owner.lookDir();
    super(world, owner.x + dx * 0.3, owner.eyeY - 0.1, owner.z + dz * 0.3, 0.25, 0.25);
    this.owner = owner; this.shooter = owner; this.rod = rod;
    const g = () => (Math.random() - 0.5) * 0.02;
    this.vx = (dx + g()) * 0.95; this.vy = (dy + g()) * 0.95 + 0.12; this.vz = (dz + g()) * 0.95;
    this.state = 'fly'; this.hooked = null; this.timer = 0; this.approach = 0; this.nibble = 0; this.onGroundHook = false;
    this.luck = VF.Ench.level(rod, 'anglers_luck') + VF.Effects.level(owner, 'luck');
    this.lure = VF.Ench.level(rod, 'lure');
  }
  bb() { return [this.x - 0.125, this.y, this.z - 0.125, this.x + 0.125, this.y + 0.25, this.z + 0.125]; }
  tick(em) {
    this.savePrev(); this.age++;
    const P = this.owner, w = this.world;
    const holding = P && P.alive && P.inv.held && VF.ITEMS[P.inv.held.id].fishingRod;
    if (!holding || Math.hypot(P.x - this.x, P.y - this.y, P.z - this.z) > 32) { this.dead = true; if (P && P.bobber === this) P.bobber = null; return; }
    const inWater = VF.FLUID[id(w.getBlock(Math.floor(this.x), Math.floor(this.y + 0.1), Math.floor(this.z)))] === 1;
    if (this.state === 'hooked') {
      const e = this.hooked;
      if (!e || e.dead || e.deathTime) { this.hooked = null; this.state = 'fly'; return; }
      this.x = e.x; this.y = e.y + e.h * 0.8; this.z = e.z;
      return;
    }
    if (this.state === 'fly') {
      const sp = Math.hypot(this.vx, this.vy, this.vz);
      if (sp > 1e-4) {
        const dx = this.vx / sp, dy = this.vy / sp, dz = this.vz / sp;
        const bh = w.raycast(this.x, this.y, this.z, dx, dy, dz, sp);
        const tMax = bh && VF.SOLID[id(bh.state)] ? bh.t : sp;
        const best = VF.hitScan(em, this, dx, dy, dz, tMax, 0.1);
        if (best && best.e !== P) { this.hooked = best.e; this.state = 'hooked'; return; }
      }
      if (inWater) { this.state = 'bob'; this.vx *= 0.3; this.vz *= 0.3; this.vy *= 0.2; }
    }
    this.vy -= 0.03;
    if (this.state === 'bob') {
      if (inWater) { // float at the surface
        const surf = Math.floor(this.y + 0.1) + 0.88;
        this.vy += (surf - this.y) * 0.1 - 0.0;
        this.vy *= 0.9;
      } else this.state = 'fly';
      this.fishTick(em);
    }
    this.move(this.vx, this.vy, this.vz);
    const f = this.onGround ? 0.5 : 0.92;
    this.vx *= f; this.vz *= f; if (this.state !== 'bob') this.vy *= 0.92;
    this.onGroundHook = this.onGround && !inWater;
    if (this.age > 1200 * 5) this.dead = true;
  }
  fishTick(em) {
    const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    if (this.nibble > 0) { // a fish is biting
      if (--this.nibble <= 0) { this.timer = 0; this.approach = 0; }
      return;
    }
    if (this.approach > 0) { // a fish swims toward the bobber
      this.approach--;
      if (Math.random() < 0.3) em.puff(this.x + (Math.random() - 0.5) * this.approach * 0.05, this.y + 0.1, this.z + (Math.random() - 0.5) * this.approach * 0.05, 1, [0.8, 0.9, 1], 0.2, 0.05);
      if (this.approach <= 0) {
        this.vy -= 0.2; this.nibble = rnd(20, 40);
        VF.sfx('splash', this.x, this.y, this.z, 0.5);
        em.puff(this.x, this.y + 0.2, this.z, 10, [0.85, 0.92, 1], 0.6, 0.08);
      }
      return;
    }
    if (this.timer > 0) { if (--this.timer <= 0) this.approach = rnd(20, 80); return; }
    this.timer = Math.max(1, rnd(100, 600) - this.lure * 100);
  }
  // open water: the 5x5 area around the hook (from one block below) holds only water, with air above
  openWater() {
    const w = this.world, x0 = Math.floor(this.x), y0 = Math.floor(this.y), z0 = Math.floor(this.z);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      if (id(w.getBlock(x0 + dx, y0, z0 + dz)) !== VF.B.water || id(w.getBlock(x0 + dx, y0 - 1, z0 + dz)) !== VF.B.water) return false;
      const up = id(w.getBlock(x0 + dx, y0 + 1, z0 + dz)); if (up && up !== VF.B.lily_pad) return false;
    }
    return true;
  }
  // reel in: returns the rod's durability cost (the classic rules: 5 for a hooked mob, 1 for a catch, 2 when stuck on the ground)
  retrieve() {
    const P = this.owner, em = P.ents;
    this.dead = true;
    if (this.hooked) {
      const e = this.hooked, dx = P.x - e.x, dy = P.y - e.y, dz = P.z - e.z;
      e.vx += dx * 0.1; e.vy += dy * 0.1 + Math.sqrt(Math.hypot(dx, dy, dz)) * 0.08; e.vz += dz * 0.1;
      return 5;
    }
    if (this.nibble > 0) {
      const st = fishLoot(this.luck, this.openWater());
      const dx = P.x - this.x, dy = P.y - this.y, dz = P.z - this.z;
      em.spawnItem(this.x, this.y + 0.3, this.z, st, [dx * 0.1, dy * 0.1 + Math.sqrt(Math.hypot(dx, dy, dz)) * 0.08, dz * 0.1]);
      em.spawnXp(P.x, P.y + 0.5, P.z + 0.5, 1 + Math.floor(Math.random() * 6));
      VF.sfx('splash', this.x, this.y, this.z, 0.4);
      return 1;
    }
    return this.onGroundHook ? 2 : 0;
  }
  render(R, a) {
    const [x, y, z] = this.lerp(a), [sky, blk] = VF.lightAt(this.world, x, y, z);
    const red = VF.Textures.uv('red_wool'), white = VF.Textures.uv('white_wool');
    R.box(x - 0.07, y + 0.07, z - 0.07, x + 0.07, y + 0.2, z + 0.07, () => red, null, sky, blk);
    R.box(x - 0.07, y, z - 0.07, x + 0.07, y + 0.07, z + 0.07, () => white, null, sky, blk);
    const P = this.owner; if (!P) return;
    const [px, py, pz] = P.lerp(a), yaw = P.yaw;
    const hx = px - Math.sin(yaw) * 0.5 + Math.cos(yaw) * 0.35, hz = pz - Math.cos(yaw) * 0.5 - Math.sin(yaw) * 0.35, hy = py + (P.sneaking ? 1.3 : 1.55);
    // a sagging line in a few segments
    let prev = [hx, hy, hz];
    for (let i = 1; i <= 8; i++) {
      const t = i / 8, sag = Math.sin(t * Math.PI) * 0.4 * Math.min(1, Math.hypot(x - hx, z - hz) / 8);
      const p = [hx + (x - hx) * t, hy + (y + 0.2 - hy) * t - sag, hz + (z - hz) * t];
      line(R, prev, p, 0.012, [0.1, 0.1, 0.1], sky, blk); prev = p;
    }
  }
}

VF.ThrownTrident = ThrownTrident; VF.FishingHook = FishingHook; VF.fishLoot = fishLoot;
})(globalThis.VF = globalThis.VF || {});
