// Voxel Frontier - player: inventory, classic-style movement physics, health/hunger/air, mining, combat, item use.
(function (VF) {
'use strict';
const B = VF.B, S = VF.state, BL = VF.BLOCKS;
const id = s => s & 1023, meta = s => s >>> 10;

// shield textures: the item icon, the board face (planks with an iron rim and boss), its back and its rim
if (VF.Textures) (function () {
  const T = VF.Textures, { vary, OUT } = T.paint, add = T.add;
  const WOOD = [150, 112, 66], WOODD = [112, 82, 46], IRON = [176, 178, 184], IROND = [112, 114, 122];
  const face = (x, y, r) => { // r: 16 = full tile
    const rim = x === 0 || y === 0 || x === 15 || y === 15, boss = Math.abs(x - 7.5) < 2 && Math.abs(y - 7.5) < 2;
    if (rim || boss) return (x + y) % 5 === 0 ? IROND : IRON;
    return x % 5 === 0 ? WOODD : WOOD;
  };
  add('shield_face', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(face(x, y), p.r, 0.05)); });
  add('shield_back', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x === 0 || y === 0 || x === 15 || y === 15 ? IROND : (x >= 6 && x <= 9 && y >= 3 && y <= 12) ? [70, 50, 30] : x % 5 === 0 ? WOODD : [128, 94, 54], p.r, 0.05)); });
  add('shield_edge', p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(IROND, p.r, 0.06)); });
  add('shield', p => { p.clear();
    for (let y = 1; y < 15; y++) for (let x = 3; x < 13; x++) {
      const w = y < 10 ? 5 : 5 - (y - 9) * 0.9; if (Math.abs(x - 7.5) > w) continue;
      const edge = Math.abs(x - 7.5) > w - 1 || y === 1, boss = Math.abs(x - 7.5) < 1.5 && Math.abs(y - 6.5) < 1.5;
      p.set(x, y, vary(edge || boss ? IRON : x % 3 === 0 ? WOODD : WOOD, p.r, 0.05));
    }
    p.outline(OUT); });
  // firework rocket icon: a red paper tube with a white band and a cone, on a stick, lying diagonally
  add('firework_rocket', p => { p.clear();
    for (let i = 0; i < 16; i++) { const x = 2 + i * 0.5 | 0, y = 13 - (i * 0.5 | 0); if (i < 7) p.set(x, y, vary([120, 86, 48], p.r, 0.05)); }
    for (let t = 0; t < 7; t++) for (let o = -1; o <= 1; o++) {
      const x = 5 + t + (o < 0 ? 0 : o), y = 10 - t + (o > 0 ? 0 : o);
      p.set(x, y, vary(t === 2 ? [235, 235, 235] : [196, 40, 36], p.r, 0.06));
    }
    for (const [x, y, c] of [[12, 3, [70, 70, 76]], [13, 2, [70, 70, 76]], [12, 2, [90, 90, 96]], [11, 3, [150, 30, 28]], [12, 4, [150, 30, 28]]]) p.set(x, y, c);
    p.outline(OUT); });
})();

// a launched rocket (decorative: it climbs, trails sparks and bursts into coloured stars; no damage)
const FW_COLORS = [[1, 0.25, 0.2], [1, 0.8, 0.2], [0.3, 0.6, 1], [0.4, 1, 0.4], [1, 0.4, 0.9], [1, 1, 1]];
function fireworkBurst(t, em) {
  t.dead = true;
  const c1 = FW_COLORS[Math.random() * 6 | 0], c2 = FW_COLORS[Math.random() * 6 | 0];
  em.puff(t.x, t.y, t.z, 40, c1, 3, 0.12); em.puff(t.x, t.y, t.z, 25, c2, 2.2, 0.1);
  VF.sfx('firework_blast', t.x, t.y, t.z, 1.2);
}
if (VF.THROWN) VF.THROWN.firework = {
  grav: 0, drag: 1, life: 1e9, icon: 'firework_rocket',
  tick(t, em) { // the classic rules: x/z x1.15, y +0.04 a tick
    t.vx *= 1.15; t.vz *= 1.15; t.vy += 0.04;
    if (t.age % 2 === 0) em.effectParticle(t.x, t.y - 0.3, t.z, [1, 0.85, 0.6]);
    if (t.age >= t.opts.life) fireworkBurst(t, em);
  },
  impact(t, em) { fireworkBurst(t, em); },
};

// ------------------------------------------------------------------ inventory
class Inventory {
  constructor() { this.slots = new Array(36).fill(null); this.armor = [null, null, null, null]; this.offhand = null; this.sel = 0; }
  get held() { return this.slots[this.sel]; }
  set held(v) { this.slots[this.sel] = v; }
  // adds a stack (not mutated); returns leftover count
  add(stack) {
    let n = stack.count;
    const max = VF.maxStack(stack);
    for (let i = 0; i < 36 && n > 0; i++) {
      const s = this.slots[i];
      if (s && VF.sameItem(s, stack) && s.count < max) { const k = Math.min(n, max - s.count); s.count += k; n -= k; }
    }
    for (let i = 0; i < 36 && n > 0; i++) {
      if (!this.slots[i]) { const k = Math.min(n, max); this.slots[i] = VF.copyStack(stack, k); n -= k; }
    }
    return n;
  }
  count(itemId) { return this.slots.reduce((t, s) => t + (s && s.id === itemId ? s.count : 0), 0); }
  consumeHeld(n = 1) { const h = this.held; if (!h) return; h.count -= n; if (h.count <= 0) this.held = null; }
}

// ------------------------------------------------------------------ player
const ARMOR_SOURCES = new Set(['attack', 'lava', 'cactus', 'fire_block', 'mob', 'arrow', 'explosion', 'trident', 'anvil']);
const MAGIC_SOURCES = new Set(['magic', 'blight', 'poison', 'dragon_breath']); // what dragon scale armor's magic resistance cuts
const SHIELD_SOURCES = new Set(['mob', 'arrow', 'explosion', 'trident']); // what a raised shield stops (from the front)
const CRAWLERS = new Set(['spider', 'cave_spider', 'silverfish', 'warpmite', 'bee']);
const AQUATIC = new Set(['cod', 'salmon', 'tropical_fish', 'pufferfish', 'squid', 'glow_squid', 'dolphin', 'turtle', 'axolotl', 'tadpole', 'guardian', 'elder_guardian']);
class Player extends VF.Entity {
  constructor(world, ents) {
    super(world, 0, 100, 0, 0.6, 1.8);
    this.ents = ents; this.inv = new Inventory();
    this.stepHeight = 0.6; this.pitch = 0;
    this.mode = 'survival'; this.flying = false;
    this.maxHp = 20; this.health = 20; this.food = 20; this.sat = 5; this.exh = 0; this.foodTimer = 0;
    this.air = 300; this.fire = 0; this.invul = 0; this.lastHurt = 0; this.hurtTime = 0; this.absorb = 0;
    this.effects = new Map(); // status effects (see effects.js)
    this.alive = true; this.sprinting = false; this.sneaking = false; this.jumpDelay = 0;
    this.attackTicker = 100; this.lastHeldKey = '';
    this.mining = null; this.progress = 0; this.breakDelay = 0; this.useDelay = 0; this.eating = 0;
    this.swingTime = -1; this.target = null; this.targetEntity = null;
    this.spawn = null; this.onLadder = false; this.inWater = false; this.eyeInWater = false;
    this.events = []; // messages for the UI: {type:'open', ui, pos} / {type:'msg', text}
    this.eyeH = 1.62;
    // experience (the classic rules): level, progress toward the next level (0..1), total points; enchanting-table seed
    this.xpLevel = 0; this.xpProgress = 0; this.xpTotal = 0; this.xpDelay = 0;
    this.enchSeed = (Math.random() * 4294967296) >>> 0;
    this.spearHits = new Map(); // spear charge: entity -> tick of the last hit
  }
  // ---------------------------------------------------------------- experience
  addXp(n) {
    n = Math.floor(n); if (n <= 0) return;
    const Ench = VF.Ench, before = this.xpLevel;
    this.xpTotal = Math.min(2147483647, this.xpTotal + n);
    this.xpProgress += n / Ench.xpToNext(this.xpLevel);
    while (this.xpProgress >= 1) {
      this.xpProgress = (this.xpProgress - 1) * Ench.xpToNext(this.xpLevel);
      this.xpLevel++;
      this.xpProgress /= Ench.xpToNext(this.xpLevel);
    }
    if (this.xpLevel > before && this.xpLevel % 5 === 0) VF.sfx('levelup', this.x, this.y + 1, this.z, 0.75);
  }
  // levels spent on enchanting / anvils (or given by /xp ... levels); the progress fraction is kept
  addLevels(n) {
    this.xpLevel = Math.max(0, this.xpLevel + n);
    if (this.xpLevel === 0 && n < 0) this.xpProgress = Math.max(0, this.xpProgress);
    this.xpTotal = Math.max(0, VF.Ench.xpForLevel(this.xpLevel) + Math.floor(this.xpProgress * VF.Ench.xpToNext(this.xpLevel)));
    if (n > 0 && this.xpLevel % 5 === 0) VF.sfx('levelup', this.x, this.y + 1, this.z, 0.75);
  }
  // the enchanting table: pay levels (and lapis in the UI); a new seed makes new offers
  onEnchanted(levels) { if (!this.creative) this.addLevels(-levels); this.enchSeed = (Math.random() * 4294967296) >>> 0; }
  armorLevel(name) { return VF.Ench.armorMax(this.inv.armor, name); }
  // ---------------------------------------------------------------- riding
  startRiding(m) {
    if (this.vehicle) this.dismount();
    this.vehicle = m; m.rider = this; this.rideInput = null; this.sneakHeld = true;
    this.mining = null; this.eating = 0; this.sprinting = false; this.flying = false;
    m.positionRider(); this.savePrev();
    VF.sfx(m.def.cart ? 'click' : 'saddle', m.x, m.y + 1, m.z, 0.4, m.def.cart ? 0.6 : 1);
  }
  // get off beside the mount (bucked: thrown off with a little hop)
  dismount(bucked, voluntary) { // voluntary: the rider sneaked (a strider on open lava then keeps them on)
    const m = this.vehicle; this.vehicle = null; this.rideInput = null;
    if (!m) return;
    if (m.rider === this) m.rider = null;
    const w = this.world, yaw = m.yaw;
    const lava = (x, y, z) => { for (const yy of [y, y + 1]) { const b = w.getBlock(Math.floor(x), Math.floor(yy), Math.floor(z)) & 1023; if (b === B.lava || b === B.fire || b === B.wraith_fire) return true; } return false; };
    const free = (x, y, z) => VF.Physics.boxFree(w, [x - 0.3, y, z - 0.3, x + 0.3, y + 1.8, z + 0.3]) && !lava(x, y, z);
    let spot = null;
    for (const [ox, oz] of [[Math.cos(yaw), -Math.sin(yaw)], [-Math.cos(yaw), Math.sin(yaw)], [Math.sin(yaw), Math.cos(yaw)], [-Math.sin(yaw), -Math.cos(yaw)]]) {
      const d = m.w / 2 + 0.5, x = m.x + ox * d, z = m.z + oz * d;
      for (const dy of [0, 1, -1]) if (free(x, m.y + dy, z) && !VF.Physics.boxFree(w, [x - 0.3, m.y + dy - 0.5, z - 0.3, x + 0.3, m.y + dy + 1.3, z + 0.3])) { spot = [x, m.y + dy, z]; break; } // room to stand, no lava, a floor
      if (spot) break;
    }
    if (!spot && voluntary && m.def.steer === 'gloam_fungus_on_a_stick' && !m.dead && !m.deathTime && this.alive) { // a strider out on the lava: stay on (house rule)
      this.vehicle = m; m.rider = this; m.positionRider();
      if (!(this.lavaWarnT > this.age)) { this.events.push({ type: 'msg', text: 'There is nowhere safe to get off here' }); this.lavaWarnT = this.age + 60; }
      return;
    }
    if (!spot) spot = [m.x, m.y + m.h, m.z];
    [this.x, this.y, this.z] = spot;
    this.vx = this.vz = 0; this.vy = bucked ? 0.3 : 0; this.fallDistance = 0; this.savePrev();
  }
  get creative() { return this.mode === 'creative'; }
  get eyeY() { return this.y + (this.sleeping ? 0.2 : this.sneaking ? 1.27 : 1.62); }
  lookDir() { const cp = Math.cos(this.pitch); return [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp]; }
  bb() { const r = 0.3, h = this.sneaking && !this.flying ? 1.5 : 1.8; return [this.x - r, this.y, this.z - r, this.x + r, this.y + h, this.z + r]; }
  heldDef() { const h = this.inv.held; return h ? VF.ITEMS[h.id] : null; }
  // ---------------------------------------------------------------- off hand and shields
  // F: swap the main-hand and off-hand items (the classic rules)
  swapHands() {
    if (!this.alive || this.sleeping) return;
    const inv = this.inv, m = inv.held; inv.held = inv.offhand; inv.offhand = m;
    this.useHand = null; this.blocking = 0; this.eating = 0; this.drawing = 0; this.loading = 0; this.tridentDraw = 0; this.spearCharge = 0; this.kunaiSpin = 0;
  }
  // runs fn with the off-hand item in the main-hand slot, so the item-use code works on it unchanged
  withOffhand(fn) {
    const inv = this.inv, m = inv.held;
    inv.held = inv.offhand; inv.offhand = m;
    try { fn(); } finally { const o = inv.held; inv.held = inv.offhand; inv.offhand = o; }
  }
  usingItem() { return this.eating > 0 || this.drawing > 0 || this.loading > 0 || this.tridentDraw > 0 || this.spearCharge > 0 || this.blocking > 0 || this.kunaiSpin > 0; }
  shieldStack() { const inv = this.inv, h = this.useHand === 'off' ? inv.offhand : inv.held; return h && VF.ITEMS[h.id].shield ? h : null; }
  // a shield is up 5 ticks after raising it (the classic rules)
  isBlocking() { return this.blocking >= 5 && !!this.shieldStack(); }
  // the classic rules: the source must be in front (the half the player faces)
  shieldBlock(amount, src, from) {
    const dx = this.x - from[0], dz = this.z - from[1], l = Math.hypot(dx, dz);
    if (l > 1e-3 && (dx / l) * -Math.sin(this.yaw) + (dz / l) * -Math.cos(this.yaw) >= 0) return false;
    const sh = this.shieldStack();
    if (amount >= 3 && sh && this.damageItem(sh, 1 + Math.floor(amount / 3))) { // house rule: wears 1 + a third of the damage it stopped (the classic rules: 1 + all of it)
      if (this.useHand === 'off') this.inv.offhand = null; else this.inv.held = null;
      this.blocking = 0; this.useHand = null;
      VF.sfx('break_item', this.x, this.y + 1, this.z, 0.8);
    }
    VF.sfx('shield_block', this.x, this.y + 1, this.z, 0.9);
    const att = this.lastAttacker;
    if (src === 'mob' && att && att.isMob && !att.deathTime) {
      att.knockback(0.5, att.x - this.x, att.z - this.z); // the classic rules: the attacker is pushed back
      const ad = att.held && VF.ITEMS[att.held.id];
      if (ad && ad.tool && ad.tool.type === 'axe') this.disableShield();
    }
    return true;
  }
  // an axe hit knocks the shield down for 5 s
  disableShield() { this.shieldCd = 100; this.blocking = 0; VF.sfx('shield_break', this.x, this.y + 1, this.z, 0.9); }
  swing() { if (this.swingTime < 0 || this.swingTime >= 3) this.swingTime = 0; }
  swingProgress(a) { return this.swingTime < 0 ? 0 : Math.min(1, (this.swingTime + a) / 6); }
  attackCharge(a = 0) {
    const d = this.heldDef(), E = VF.Effects;
    const spd = (d && d.attackSpeed ? d.attackSpeed : 4) * Math.max(0.05, 1 + 0.1 * E.level(this, 'haste') - 0.1 * E.level(this, 'mining_fatigue'));
    return Math.max(0, Math.min(1, (this.attackTicker + a + 0.5) / (20 / spd)));
  }
  exhaust(v) { if (!this.creative) this.exh = Math.min(40, this.exh + v); }

  // ---------------------------------------------------------------- targeting
  pick() {
    const [dx, dy, dz] = this.lookDir(), ex = this.x, ey = this.eyeY, ez = this.z;
    const hd = this.heldDef(), spear = hd && hd.spear;
    const rb = this.creative ? 5 : 4.5, re = spear ? 4.5 : this.creative ? 5 : hd && hd.kunai ? 2.5 : 3; // the kunai slash is close range (add-on)
    const bh = this.world.raycast(ex, ey, ez, dx, dy, dz, rb);
    let eh = this.ents.raycast(ex, ey, ez, dx, dy, dz, re, this.vehicle);
    if (eh && spear && eh.t < 2 && !this.creative) eh = null; // spear jabs reach 2 to 4.5 blocks
    this.target = bh; this.targetEntity = null;
    if (eh && (!bh || eh.t < bh.t)) { this.targetEntity = eh.e; this.target = null; }
  }

  // ---------------------------------------------------------------- per tick
  // inp: {fwd, strafe, jump, sneak, sprint, attack, attackPressed, use, usePressed, flyToggle}
  tick(inp) {
    this.savePrev(); this.age++;
    if (this.swingTime >= 0 && ++this.swingTime > 6) this.swingTime = -1;
    if (!this.alive) return;
    const w = this.world, creative = this.creative;
    if (this.invul > 0) this.invul--;
    if (this.hurtTime > 0) this.hurtTime--;
    if (this.breakDelay > 0) this.breakDelay--;
    if (this.useDelay > 0) this.useDelay--;
    if (this.pearlCd > 0) this.pearlCd--;
    if (this.windCd > 0) this.windCd--;
    if (this.shieldCd > 0) this.shieldCd--;
    if (this.xpDelay > 0) this.xpDelay--;
    this.timeSinceRest = (this.timeSinceRest || 0) + 1; // phantoms come after 3 sleepless days
    this.attackTicker++;
    const E = VF.Effects;
    E.tick(this, this.ents);
    if (!this.alive) return;
    if (this.sleeping && this.sleepTick(inp)) return;
    const hk = this.inv.sel + ':' + (this.inv.held ? this.inv.held.id : -1);
    if (hk !== this.lastHeldKey) { // switching items restarts the attack cooldown, except that a spear is ready the moment it is in hand (house rule)
      const nd = this.inv.held && VF.ITEMS[this.inv.held.id];
      this.attackTicker = nd && nd.spear ? 100 : 0; this.lastHeldKey = hk; this.eating = 0; this.drawing = 0; this.loading = 0; this.tridentDraw = 0; this.spearCharge = 0; this.kunaiSpin = 0; }

    // environment
    this.inWater = this.touches(s => id(s) === B.water);
    const inLava = this.touches(s => id(s) === B.lava);
    this.eyeInWater = id(w.getBlock(Math.floor(this.x), Math.floor(this.eyeY), Math.floor(this.z))) === B.water;
    // turtle shell (the classic rules): 10 s of Water Breathing, renewed while the head is out of the water
    if (this.inv.armor[0] && this.inv.armor[0].id === VF.I.turtle_helmet && !this.eyeInWater && this.age % 10 === 0) VF.Effects.add(this, 'water_breathing', 200, 0, false);
    this.onLadder = !!BL[id(w.getBlock(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)))].climbable;
    const inWeb = this.touches(s => id(s) === B.cobweb);
    // riding: the mount moves (its tick runs after this one) and carries the player; sneak gets off
    if (this.vehicle) {
      const v = this.vehicle;
      if (v.dead || v.deathTime || v.rider !== this) this.dismount();
      else if (inp.sneak && !this.sneakHeld) { this.sneakHeld = true; this.dismount(false, true); }
      else {
        this.sneakHeld = !!inp.sneak;
        this.rideInput = { fwd: inp.fwd, strafe: inp.strafe, jump: inp.jump, sprint: inp.sprint };
        this.sneaking = false; this.sprinting = false; this.flying = false; this.fallDistance = 0;
        this.statusTick(inLava);
        if (!this.alive) return;
        this.pick(); this.handleAttack(inp); this.handleUse(inp);
        return;
      }
    }
    this.sneakHeld = !!inp.sneak;

    // input state
    if (!creative) this.flying = false; else if (inp.flyToggle) this.flying = !this.flying;
    this.sneaking = !!inp.sneak && !this.flying;
    const blind = E.has(this, 'blindness');
    if (inp.sprint && inp.fwd > 0 && !this.sneaking && (this.food > 6 || creative) && !this.eating && !blind) this.sprinting = true;
    if (inp.fwd <= 0 || this.hCol || this.sneaking || (this.food <= 6 && !creative) || blind) this.sprinting = false;
    let fwd = inp.fwd, str = inp.strafe;
    if (this.sneaking) { const k = Math.min(1, 0.3 + 0.15 * this.armorLevel('prowl')); fwd *= k; str *= k; }
    if (this.eating || this.drawing || this.loading || this.tridentDraw || this.blocking) { fwd *= 0.2; str *= 0.2; }
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    const moveRel = acc => {
      let l = fwd * fwd + str * str; if (l < 1e-4) return;
      l = Math.max(1, Math.sqrt(l));
      const f = fwd / l * acc, s = str / l * acc;
      this.vx += -sn * f + cs * s; this.vz += -cs * f - sn * s;
    };
    if (!inp.jump) this.jumpDelay = 0; else if (this.jumpDelay > 0) this.jumpDelay--;
    const x0 = this.x, z0 = this.z;
    // glider (classic fall flying): press jump in mid-air while wearing a working glider; landing, water, lava or flight ends it
    const ely = this.inv.armor[1], eDef = ely && VF.ITEMS[ely.id], elyOk = !!(eDef && eDef.glider && (ely.damage || 0) < eDef.durability - 1);
    if (inp.jump && !this.glideJump && !this.onGround && !this.flying && !this.gliding && elyOk && !this.inWater && !inLava && !this.onLadder && !E.has(this, 'levitation')) { this.gliding = true; this.glideT = 0; }
    const jumpEdge = !!inp.jump && !this.glideJump; // (Dragon Wings: a jump press mid-flight flaps)
    this.glideJump = !!inp.jump;
    if (this.boost > 0) this.boost--;
    if (this.gliding && (!elyOk || this.onGround || this.flying || this.inWater || inLava || this.onLadder)) this.gliding = false;

    if (this.flying) {
      moveRel(this.sprinting ? 0.1 : 0.05);
      if (inp.jump) this.vy += 0.15;
      if (inp.sneak) this.vy -= 0.15;
      this.move(this.vx, this.vy, this.vz);
      this.vx *= 0.91; this.vz *= 0.91; this.vy *= 0.6;
      this.fallDistance = 0;
      if (this.onGround && inp.sneak) this.flying = false;
    } else if (this.gliding) {
      // the classic rules, fall-flying branch (our pitch is positive looking up; the classic is positive looking down)
      this.sprinting = false; this.sneaking = false;
      const [lx, ly, lz] = this.lookDir(), hl = Math.hypot(lx, lz), hv = Math.hypot(this.vx, this.vz), len = Math.hypot(lx, ly, lz);
      let f = Math.cos(this.pitch); f = f * f * Math.min(1, len / 0.4);
      const g = this.vy <= 0 && E.has(this, 'slow_falling') ? 0.01 : 0.08;
      this.vy += g * (-1 + f * 0.75);
      if (this.vy < 0 && hl > 0) { const k = this.vy * -0.1 * f; this.vx += lx * k / hl; this.vy += k; this.vz += lz * k / hl; }
      if (this.pitch > 0 && hl > 0) { const k = hv * Math.sin(this.pitch) * 0.04; this.vx -= lx * k / hl; this.vy += k * 3.2; this.vz -= lz * k / hl; }
      if (hl > 0) { this.vx += (lx / hl * hv - this.vx) * 0.1; this.vz += (lz / hl * hv - this.vz) * 0.1; }
      this.vx *= 0.99; this.vy *= 0.98; this.vz *= 0.99;
      if (this.boost > 0) { // firework rocket (classic while attached): pull toward 1.5 x look, plus 0.1 x look
        this.vx += lx * 0.1 + (lx * 1.5 - this.vx) * 0.5; this.vy += ly * 0.1 + (ly * 1.5 - this.vy) * 0.5; this.vz += lz * 0.1 + (lz * 1.5 - this.vz) * 0.5;
        if (this.ents) this.ents.effectParticle(this.x - this.vx, this.y + 0.2 - this.vy, this.z - this.vz, [1, 0.85, 0.6]);
      }
      if (eDef.dragonWings && VF.Wings) VF.Wings.glide(this, inp, jumpEdge); // Dragon Wings add-on: falcon dive, air-brake flare, wing flap
      const h0 = Math.hypot(this.vx, this.vz), vy0 = this.vy;
      this.move(this.vx, this.vy, this.vz);
      if (this.hCol) { // flying into a wall hurts (the classic rules: lost speed x 10 - 3)
        const dmg = (h0 - Math.hypot(this.x - x0, this.z - z0)) * 10 - 3;
        if (dmg > 0) { VF.sfx('hurt', this.x, this.y + 1, this.z, 0.9); this.hurt(dmg, 'fly_into_wall'); }
      }
      if (vy0 > -0.5) this.fallDistance = 1; // gliding gently never builds up fall damage (the speed before the move: landing zeroes vy)
      if (++this.glideT % 20 === 0 && ely) this.damageItem(ely, 1); // one point a second (never breaks: elyOk stops at 1 left)
      if (this.glideT % 30 === 1) VF.sfx('glider', this.x, this.y + 1, this.z, Math.min(1, 0.2 + hv));
    } else if (this.inWater || inLava) {
      // Tidewalker: water drag and acceleration move toward land values (the classic rules)
      let ds = inLava ? 0 : Math.min(3, this.armorLevel('tidewalker'));
      if (!this.onGround) ds *= 0.5;
      let wAcc = 0.02, wDrag = inLava ? 0.5 : 0.8;
      if (ds > 0) { wDrag += (0.54600006 - wDrag) * ds / 3; wAcc += (0.1 * (this.sprinting ? 1.3 : 1) - wAcc) * ds / 3; }
      moveRel(wAcc);
      if (inp.jump) this.vy += 0.04;
      this.move(this.vx, this.vy, this.vz);
      const d = inLava ? 0.5 : 0.8, dh = !inLava && E.has(this, 'swift_current') ? 0.96 : wDrag;
      this.vx *= dh; this.vy *= d; this.vz *= dh; this.vy -= 0.02;
      if (this.hCol) { const b = this.bb(); if (VF.Physics.boxFree(w, [b[0] + this.vx, b[1] + 0.6, b[2] + this.vz, b[3] + this.vx, b[4] + 0.6, b[5] + this.vz])) this.vy = 0.3; }
      this.fallDistance = inLava ? this.fallDistance * 0.5 : 0;
      if (!inLava) this.exhaust(0.01 * Math.hypot(this.x - x0, this.z - z0));
    } else {
      const under = id(w.getBlock(Math.floor(this.x), Math.floor(this.y - 0.5), Math.floor(this.z)));
      const slip = this.onGround ? (BL[under].slippery || 0.6) : 1;
      const wraith = BL[under].wraith && this.onGround ? this.armorLevel('wraith_stride') : 0;
      const speed = (0.1 + (wraith ? 0.0405 + 0.0105 * wraith : 0)) * (this.sprinting ? 1.3 : 1) * (1 + 0.2 * E.level(this, 'speed')) * Math.max(0, 1 - 0.15 * E.level(this, 'slowness'));
      if (wraith && Math.hypot(this.vx, this.vz) > 1e-3 && Math.random() < 0.04) { // Wraith Stride wears the boots
        const bt = this.inv.armor[3];
        if (bt && this.damageItem(bt, 1)) this.inv.armor[3] = null;
        if (this.age % 2 === 0) this.ents.effectParticle(this.x, this.y + 0.1, this.z, [0.35, 0.75, 0.85]);
      }
      const acc = this.onGround ? speed * (0.21600002 / (slip * slip * slip)) : (this.sprinting ? 0.026 : 0.02);
      if (inp.jump && this.onGround && this.jumpDelay === 0) {
        this.vy = 0.42 + 0.1 * E.level(this, 'jump_boost'); this.jumpDelay = 10;
        if (this.sprinting) { this.vx += -sn * 0.2; this.vz += -cs * 0.2; }
        this.exhaust(this.sprinting ? 0.2 : 0.05);
      }
      moveRel(acc);
      if (this.onLadder) {
        this.vx = Math.max(-0.15, Math.min(0.15, this.vx)); this.vz = Math.max(-0.15, Math.min(0.15, this.vz));
        this.vy = Math.max(this.vy, -0.15);
        if (this.sneaking && this.vy < 0) this.vy = 0;
        this.fallDistance = 0;
      }
      let dx = this.vx, dz = this.vz, dy = this.vy;
      if (inWeb) { dx *= 0.25; dy *= 0.05; dz *= 0.25; this.fallDistance = 0; }
      if (this.sneaking && this.onGround) [dx, dz] = this.edgeBackoff(dx, dz);
      this.move(dx, dy, dz);
      if (inWeb) { this.vx = this.vy = this.vz = 0; }
      // slime blocks bounce you back up and take the fall (not while sneaking)
      if (this.onGround && dy < -0.1 && !this.sneaking && BL[id(w.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z)))].bounce) {
        this.vy = -dy; this.fallDistance = 0; VF.sfx('slime_bounce', this.x, this.y, this.z, Math.min(1, -dy));
      }
      // wraith sand slows walking (block speed factor) unless Wraith Stride is worn
      const sf = this.onGround ? BL[id(w.getBlock(Math.floor(this.x), Math.floor(this.y - 0.5), Math.floor(this.z)))].speedFactor : undefined;
      if (sf !== undefined && !wraith) { this.vx *= sf; this.vz *= sf; }
      if (this.onLadder && this.hCol) this.vy = 0.2;
      const lev = E.level(this, 'levitation');
      if (lev) { this.vy += (0.05 * lev - this.vy) * 0.2; this.fallDistance = 0; }
      else this.vy = (this.vy - (this.vy < 0 && E.has(this, 'slow_falling') ? 0.01 : 0.08)) * 0.98;
      if (E.has(this, 'slow_falling')) this.fallDistance = 0;
      const f = this.onGround ? slip * 0.91 : 0.91;
      this.vx *= f; this.vz *= f;
      if (this.sprinting && this.onGround) this.exhaust(0.1 * Math.hypot(this.x - x0, this.z - z0));
    }
    // fall damage. Re-check water *after* moving: at high speed you can enter water and hit the floor in one tick
    // (water bucket clutch), and the inWater flag from the start of the tick would miss it.
    if (this.fallDistance > 0 && this.touches(s => id(s) === B.water)) { this.fallDistance = 0; this.inWater = true; }
    if (this.inWater && !this.wasInWater && this.vy < -0.15) VF.sfx('splash', this.x, this.y, this.z, Math.min(1, -this.vy * 1.5));
    this.wasInWater = this.inWater;
    if (this.onGround && !this.flying) {
      const under = w.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z));
      if (this.fallDistance > 3 && !this.inWater) VF.sfxBlock('fall', under, Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z));
      this.stepDist = (this.stepDist || 0) + Math.hypot(this.x - x0, this.z - z0) * (this.sneaking ? 0.5 : 1);
      if (this.stepDist > 1.7) { this.stepDist = 0; if (id(under)) VF.sfxBlock('step', under, Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z)); }
    } else if (this.inWater && Math.hypot(this.x - x0, this.z - z0) > 0.05 && this.age % 12 === 0) VF.sfx('swim', this.x, this.y, this.z, 0.4);
    if (this.onGround) {
      const safe = 3 + E.level(this, 'jump_boost');
      const honey = BL[id(w.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z)))].honey; // honey blocks: a fifth of the damage
      if (this.fallDistance > safe && !creative && !this.inWater) { const dmg = Math.ceil(this.fallDistance - safe) * (honey ? 0.2 : 1); if (dmg >= 1) this.hurt(Math.floor(dmg), 'fall'); }
      this.fallDistance = 0;
    }
    if (this.inWater) this.fallDistance = 0;
    // Icestep: water under the feet freezes into frosted ice (radius 2 + level)
    const fw = this.armorLevel('icestep');
    if (fw && this.onGround && !this.flying) w.frostWalk(Math.floor(this.x), Math.floor(this.y - 0.5), Math.floor(this.z), Math.min(16, 2 + fw));

    if (this.surge > 0) { // Surge spin attack: mobs touched take the trident's damage
      this.surge--; this.fallDistance = 0;
      const b = this.bb();
      for (const o of this.ents.inBox([b[0] - 0.5, b[1] - 0.5, b[2] - 0.5, b[3] + 0.5, b[4] + 0.5, b[5] + 0.5])) {
        if (!o.isMob || o.deathTime || o.owned) continue;
        o.hurt(8 + this.enchBonus(this.inv.held, o), false, o.x - this.x, o.z - this.z, 0.4, null, this); this.surge = 0; this.vx *= -0.2; this.vz *= -0.2; break;
      }
      if (this.age % 2 === 0) this.ents.puff(this.x, this.y + 1, this.z, 2, [0.6, 0.8, 1], 0.6, 0.1);
    }

    this.statusTick(inLava);
    if (!this.alive) return;
    this.portalTick();
    this.pick();
    this.handleAttack(inp);
    this.handleUse(inp);
  }
  edgeBackoff(dx, dz) {
    const w = this.world, bb = this.bb(), st = 0.05;
    const free = (ox, oz) => VF.Physics.boxFree(w, [bb[0] + ox, bb[1] - 0.6, bb[2] + oz, bb[3] + ox, bb[4] - 0.6, bb[5] + oz]);
    while (dx !== 0 && free(dx, 0)) dx = Math.abs(dx) < st ? 0 : dx - Math.sign(dx) * st;
    while (dz !== 0 && free(0, dz)) dz = Math.abs(dz) < st ? 0 : dz - Math.sign(dz) * st;
    while (dx !== 0 && dz !== 0 && free(dx, dz)) {
      dx = Math.abs(dx) < st ? 0 : dx - Math.sign(dx) * st;
      dz = Math.abs(dz) < st ? 0 : dz - Math.sign(dz) * st;
    }
    return [dx, dz];
  }

  // Cinder portal: stand inside for 4 s (creative: at once) to travel; after arriving, step out before it works again
  portalTick() {
    // Star portal: travel at once on touching it (main.js: to the Starreach, or from the Starreach back to the spawn point)
    if (this.starPortalCd > 0) this.starPortalCd--;
    else if (this.touches(s => id(s) === B.star_portal)) { this.starPortalCd = 40; this.events.push({ type: 'star_portal' }); return; }
    const sere = false /* SERE-OFF: this.touches(s => id(s) === B.sere_portal) */, inPortal = sere || this.touches(s => id(s) === B.cinder_portal); // Sere portals: sere.js
    if (!inPortal) { this.portalTime = Math.max(0, (this.portalTime || 0) - 4); if (this.portalCd > 0) this.portalCd--; return; }
    if (this.portalCd > 0) { this.portalCd = 20; this.portalTime = 0; return; }
    this.portalKind = sere ? 'sere' : 'cinder'; // (the HUD haze colour)
    if (!this.portalTime) VF.sfx('portal_hum', this.x, this.y + 1, this.z, 0.6, sere ? 1.5 : 1);
    this.portalTime = (this.portalTime || 0) + 1;
    if (this.portalTime >= (this.creative ? 1 : 80)) { this.portalTime = 0; this.portalCd = 20; this.events.push({ type: sere ? 'sere_portal' : 'portal' }); }
  }
  // ---------------------------------------------------------------- health, hunger, air, fire
  statusTick(inLava) {
    const creative = this.creative;
    if (this.y < -128) this.hurt(4, 'void');
    if (creative) { this.air = 300; this.fire = 0; return; }
    // hunger
    if (this.exh > 4) { this.exh -= 4; if (this.sat > 0) this.sat = Math.max(0, this.sat - 1); else this.food = Math.max(0, this.food - 1); }
    this.foodTimer++;
    if (this.food >= 20 && this.sat > 0 && this.health < this.maxHp) {
      if (this.foodTimer >= 10) { const h = Math.min(this.sat, 6); this.heal(h / 6); this.exh += h; this.foodTimer = 0; }
    } else if (this.food >= 18 && this.health < this.maxHp) {
      if (this.foodTimer >= 80) { this.heal(1); this.exh += 6; this.foodTimer = 0; }
    } else if (this.food <= 0) {
      if (this.foodTimer >= 80) { if (this.health > 1) this.hurt(1, 'starve'); this.foodTimer = 0; }
    } else this.foodTimer = 0;
    // air (water breathing / tidecall: no air loss)
    const E = VF.Effects, breathe = E.has(this, 'water_breathing') || E.has(this, 'tidecall');
    const resp = this.armorLevel('deep_breath');
    if (this.eyeInWater && !breathe) { if (!(resp > 0 && Math.random() >= 1 / (resp + 1)) && --this.air <= -20) { this.air = 0; this.hurt(2, 'drown'); } }
    else this.air = Math.min(300, this.air + 4);
    // lava / fire
    const fireRes = E.has(this, 'fire_resistance');
    const fp = this.inv.armor.reduce((m, a) => Math.max(m, VF.Ench.level(a, 'fire_protection')), 0), burn = t => Math.max(1, Math.floor(t * (1 - 0.15 * fp)));
    if (inLava) { if (!fireRes) this.hurt(4, 'lava'); this.fire = Math.max(this.fire, burn(300)); }
    else if (this.touches(s => id(s) === B.fire || id(s) === B.wraith_fire)) { if (!fireRes) this.hurt(this.touches(s => id(s) === B.wraith_fire) ? 2 : 1, 'fire_block'); this.fire = Math.max(this.fire, burn(160)); }
    // magma blocks burn feet unless sneaking (or Icestep / fire resistance)
    if (this.onGround && !this.sneaking && !fireRes && this.age % 20 === 0 && id(this.world.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z))) === B.magma_block
      && !this.inv.armor.some(a => a && VF.Ench.level(a, 'icestep') > 0)) this.hurt(1, 'fire_block');
    if (this.fire > 0) { this.fire--; if (this.inWater || VF.Weather && VF.Weather.rainingAt(this.world, this.x, this.y + 1.6, this.z)) this.fire = 0; else if (this.fire % 20 === 0 && !fireRes) this.hurt(1, 'fire'); }
    // cactus
    const b = this.bb(), e = 0.01;
    const save = [this.x, this.y, this.z];
    if (this.touchesBox([b[0] - e, b[1] - e, b[2] - e, b[3] + e, b[4], b[5] + e], s => id(s) === B.cactus)) this.hurt(1, 'cactus');
    [this.x, this.y, this.z] = save;
  }
  touchesBox(b, fn) {
    for (let x = Math.floor(b[0]); x <= Math.floor(b[3]); x++) for (let y = Math.floor(b[1]); y <= Math.floor(b[4]); y++)
      for (let z = Math.floor(b[2]); z <= Math.floor(b[5]); z++) if (fn(this.world.getBlock(x, y, z))) return true;
    return false;
  }
  heal(v) { if (this.alive) this.health = Math.min(this.maxHp, this.health + v); }
  knockback(s, dx, dz) { // the classic rules; armor knockback resistance (blackforge 0.1, dragon scale 0.15 a piece) cuts it
    const l = Math.hypot(dx, dz); if (l < 1e-4 || this.creative && this.flying) return;
    let kr = 0; for (const a of this.inv.armor) if (a) kr += VF.ITEMS[a.id].armor.kbRes || 0;
    s *= 1 - Math.min(1, kr); if (s <= 0) return;
    this.vx = this.vx / 2 + dx / l * s; this.vz = this.vz / 2 + dz / l * s;
    if (this.onGround) this.vy = Math.min(0.4, this.vy / 2 + s);
  }
  armorStats() {
    let pts = 0, tough = 0;
    for (const a of this.inv.armor) if (a) { const d = VF.ITEMS[a.id].armor; pts += d.points; tough += d.toughness; }
    return { pts, tough };
  }
  hurt(amount, src) {
    if (!this.alive || amount <= 0) return false;
    if (this.creative && src !== 'void' && src !== 'kill') return false;
    const from = this.hurtFrom || (this.lastAttacker && !this.lastAttacker.dead ? [this.lastAttacker.x, this.lastAttacker.z] : null);
    this.hurtFrom = null;
    if (this.isBlocking() && SHIELD_SOURCES.has(src) && from && this.shieldBlock(amount, src, from)) { this.lastAttacker = null; return false; }
    let applied;
    if (this.invul > 10 && src !== 'kill') {
      if (amount <= this.lastHurt) return false;
      applied = amount - this.lastHurt; this.lastHurt = amount;
    } else { applied = amount; this.lastHurt = amount; this.invul = 20; this.hurtTime = 10; }
    if (ARMOR_SOURCES.has(src)) {
      const a = this.armorStats();
      applied = VF.Physics.applyArmor(applied, a.pts, a.tough);
      const wear = Math.max(1, Math.floor(amount / 4));
      this.inv.armor.forEach((s, i) => { if (s && !VF.ITEMS[s.id].glider && this.damageItem(s, wear)) { this.inv.armor[i] = null; VF.sfx('break_item', this.x, this.y + 1, this.z, 0.8); } });
    }
    if (src !== 'void' && src !== 'kill') applied = VF.Effects.resist(this, applied);
    applied = VF.Ench.protect(this.inv.armor, applied, src);
    if (MAGIC_SOURCES.has(src)) { let mr = 0; for (const a of this.inv.armor) if (a) mr += VF.ITEMS[a.id].armor.magicRes || 0; applied *= 1 - Math.min(0.8, mr); } // dragon scale armor
    // Thorns: each piece with Thorns has a 15%/level chance to hurt a melee attacker for 1-4 and wears 2 more (the classic rules)
    const att = this.lastAttacker;
    if (src === 'mob' && att && att.isMob && !att.deathTime) {
      this.inv.armor.forEach((a, i) => {
        const t = VF.Ench.level(a, 'thorns');
        if (!t || Math.random() >= 0.15 * t) return;
        att.hurt(t > 10 ? t - 10 : 1 + Math.floor(Math.random() * 4), false, att.x - this.x, att.z - this.z, 0.4, 'thorns', this);
        if (this.damageItem(a, 2)) this.inv.armor[i] = null;
      });
    }
    this.lastAttacker = null;
    applied = VF.Effects.absorb(this, applied);
    if (applied <= 0) return true;
    this.health -= applied;
    VF.sfx('hurt', this.x, this.y + 1, this.z, 0.9);
    this.exhaust(0.1);
    this.lastDamageSrc = src;
    if (this.sleeping) this.wakeUp();
    if (VF.Effects.has(this, 'infested') && Math.random() < 0.1) VF.MobKit.infest(this, this.ents);
    if (this.health <= 0 && src !== 'void' && src !== 'kill' && this.useTotem()) return true;
    if (this.health <= 0) this.die();
    return true;
  }
  // lifeward totem held in the hand: cheat death (classic effects)
  useTotem() {
    const h = this.inv.held;
    if (!h || h.id !== VF.I.lifeward_totem) return false;
    this.inv.consumeHeld();
    this.health = 1; VF.Effects.clear(this);
    VF.Effects.add(this, 'regeneration', 900, 1); VF.Effects.add(this, 'absorption', 100, 1); VF.Effects.add(this, 'fire_resistance', 800, 0);
    this.ents.puff(this.x, this.y + 1, this.z, 40, [0.9, 0.85, 0.2], 1.5, 0.12);
    this.events.push({ type: 'msg', text: 'Lifeward Totem used' }); this.events.push({ type: 'sound', name: 'totem' });
    return true;
  }
  die() {
    VF.MobKit.deathEffects(this, this.ents);
    this.timeSinceRest = 0;
    if (this.vehicle) this.dismount();
    this.health = 0; this.alive = false; this.eating = 0;
    const drop = s => { if (s) this.ents.spawnItem(this.x, this.y + 1, this.z, s, [(Math.random() - 0.5) * 0.5, 0.2, (Math.random() - 0.5) * 0.5]); };
    VF.Effects.clear(this);
    if (!this.creative && !(this.world.rules && this.world.rules.keepInventory)) {
      const keep = s => s && !VF.Ench.level(s, 'fading_curse') ? s : null; // Curse of Fading: the item is destroyed
      this.inv.slots.forEach((s, i) => { drop(keep(s)); this.inv.slots[i] = null; });
      this.inv.armor.forEach((s, i) => { drop(keep(s)); this.inv.armor[i] = null; });
      drop(keep(this.inv.offhand)); this.inv.offhand = null;
      this.ents.spawnXp(this.x, this.y + 0.5, this.z, Math.min(this.xpLevel * 7, 100)); // the classic rules: 7 points per level, at most 100
      this.xpLevel = 0; this.xpProgress = 0; this.xpTotal = 0;
    }
    const msgs = { fall: 'hit the ground too hard', drown: 'drowned', lava: 'tried to swim in lava', fire: 'burned to death', starve: 'starved to death', void: 'fell out of the world', cactus: 'was pricked to death', fire_block: 'went up in flames', lightning: 'were struck by lightning', fly_into_wall: 'experienced kinetic energy', kill: 'died', anvil: 'were squashed by a falling anvil', trident: 'were impaled by a trident', magic: 'were killed by magic', blight: 'withered away', poison: 'died of poison', phase: 'phased into nothing',
      mob: 'were slain by ' + (this.lastAttackerName || 'a mob'), arrow: 'were shot by ' + (this.lastAttackerName || 'an arrow'), explosion: 'were blown up by ' + (this.lastAttackerName || 'an explosion') };
    this.deathMsg = 'You ' + (msgs[this.lastDamageSrc] || 'died');
  }
  // ---------------------------------------------------------------- beds (classic rules)
  useBed(x, y, z) {
    const w = this.world, m = meta(w.getBlock(x, y, z));
    let hx = x, hz = z;
    if (!(m & 4)) { hx += VF.FACING_DX[m & 3]; hz += VF.FACING_DZ[m & 3]; } // always use the head half
    const msg = text => this.events.push({ type: 'msg', text });
    if (w.dim !== 'frontier' && w.dim !== 'sere') { // beds explode in the Cinderdeep and the Starreach (the Sere has nights: you can sleep there)
      const o = VF.bedOther(x, z, m);
      w.setBlock(x, y, z, 0); w.setBlock(o[0], y, o[2], 0);
      VF.explode(w, this.ents, hx + 0.5, y + 0.5, hz + 0.5, 5, true, null);
      for (let i = 0; i < 12; i++) { const fx = hx + Math.floor(Math.random() * 7) - 3, fy = y + Math.floor(Math.random() * 3) - 1, fz = hz + Math.floor(Math.random() * 7) - 3; if (Math.random() < 0.33 && w.canPlaceFire(fx, fy, fz)) w.setFire(fx, fy, fz); }
      return;
    }
    if (w.dim === 'sere') { /* house rule: a bed in the Sere lets you sleep, but you always respawn in the Frontier */ }
    else if (!this.bed || this.bed[0] !== hx || this.bed[1] !== y || this.bed[2] !== hz) { this.bed = [hx, y, hz]; msg('Respawn point set'); }
    const storm = w.weather && w.weather.thunder && w.weather.rain;
    const sun = VF.solarTime(w.time);
    if (!(sun >= 12542 && sun <= 23459) && !storm) return msg('You can only sleep at night or during thunderstorms');
    if (VF.SOLID[id(w.getBlock(hx, y + 1, hz))]) return msg('This bed is obstructed');
    if (!this.creative && this.ents.mobs.some(e => e.def.hostile && Math.abs(e.x - hx - 0.5) <= 8 && Math.abs(e.y - y) <= 5 && Math.abs(e.z - hz - 0.5) <= 8))
      return msg('You may not rest now; there are monsters nearby');
    this.sleeping = { x: hx, y, z: hz, t: 0 }; this.timeSinceRest = 0;
    this.yaw = Math.atan2(VF.FACING_DX[m & 3], VF.FACING_DZ[m & 3]); this.pitch = 0; // head on the pillow, looking toward the foot
    this.mining = null; this.eating = 0; this.drawing = 0;
  }
  // returns true while still asleep (movement and actions are skipped)
  sleepTick(inp) {
    const sl = this.sleeping, w = this.world;
    if (!BL[id(w.getBlock(sl.x, sl.y, sl.z))].bed || inp.sneak) { this.wakeUp(); return false; }
    this.x = sl.x + 0.5; this.y = sl.y + 0.5625; this.z = sl.z + 0.5; this.vx = this.vy = this.vz = 0; this.fallDistance = 0;
    if (++sl.t >= 100) { // the classic rules: once asleep for 100 ticks the night is skipped (only with the daylight cycle on)
      if (w.rules.doDaylightCycle) w.time = 0;
      if (w.weather && w.rules.doWeatherCycle !== false && w.weather.rain) { // the classic rules: waking up resets the weather to clear
        Object.assign(w.weather, { rain: false, thunder: false, rainTime: 0, thunderTime: 0, rainLevel: 0, thunderLevel: 0 });
      }
      this.wakeUp(); return false;
    }
    return true;
  }
  wakeUp() {
    const sl = this.sleeping; if (!sl) return;
    this.sleeping = null;
    const p = this.bedStandPos(sl.x, sl.y, sl.z) || [sl.x + 0.5, sl.y + 0.5625, sl.z + 0.5];
    this.x = p[0]; this.y = p[1]; this.z = p[2]; this.savePrev();
  }
  // a free spot next to the bed to stand on (the classic rules, simplified)
  bedStandPos(x, y, z) {
    const w = this.world;
    for (let r = 1; r <= 2; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) for (const dy of [0, 1, -1]) {
      const bx = x + dx, by = y + dy, bz = z + dz;
      if (BL[id(w.getBlock(bx, by, bz))].bed) continue;
      const fx = bx + 0.5, fz = bz + 0.5;
      if (VF.SOLID[id(w.getBlock(bx, by - 1, bz))] && VF.Physics.boxFree(w, [fx - 0.3, by, fz - 0.3, fx + 0.3, by + 1.8, fz + 0.3])) return [fx, by, fz];
    }
    return null;
  }
  respawn() {
    if (this.world.dim !== 'frontier' && VF.onRespawnDim) VF.onRespawnDim(this); // back to the Frontier (main.js switches worlds)
    let sp = this.spawn || this.world.findSpawn();
    if (this.bed) {
      const [bx, by, bz] = this.bed, w = this.world;
      const p = w.isReady(bx, bz) && BL[id(w.getBlock(bx, by, bz))].bed ? (this.bedStandPos(bx, by, bz) || [bx + 0.5, by + 0.5625, bz + 0.5]) : null;
      if (p) sp = [p[0], p[1] - 1, p[2]];
      else if (w.isReady(bx, bz)) { this.bed = null; this.events.push({ type: 'msg', text: 'You have no home bed, or it was obstructed' }); }
    }
    this.x = sp[0]; this.y = sp[1] + 1; this.z = sp[2]; this.savePrev();
    this.vx = this.vy = this.vz = 0; this.fallDistance = 0;
    this.sleeping = null;
    this.health = 20; this.food = 20; this.sat = 5; this.exh = 0; this.air = 300; this.fire = 0; this.absorb = 0;
    VF.Effects.clear(this); this.maxHp = 20; this.health = 20;
    this.alive = true; this.needsGround = true;
  }
  // returns true if the item broke
  damageItem(stack, n) {
    const d = VF.ITEMS[stack.id];
    if (!d.durability || this.creative) return false;
    // Steadfast: tools skip a point with chance lvl/(lvl+1); armor only 60% of the time is affected (the classic rules)
    const ub = VF.Ench.level(stack, 'steadfast');
    if (ub) {
      let k = 0;
      for (let i = 0; i < n; i++) if (d.armor ? Math.random() < 0.6 + 0.4 / (ub + 1) : Math.random() < 1 / (ub + 1)) k++;
      n = k; if (!n) return false;
    }
    stack.damage = (stack.damage || 0) + n;
    return stack.damage >= d.durability;
  }
  damageHeld(n) { const h = this.inv.held; if (h && this.damageItem(h, n)) { this.inv.held = null; VF.sfx('break_item', this.x, this.y + 1, this.z, 0.8); this.events.push({ type: 'msg', text: 'Your ' + VF.ITEMS[h.id].display + ' broke!' }); } }

  // ---------------------------------------------------------------- mining & combat
  handleAttack(inp) {
    if (inp.attackPressed) {
      this.swing();
      if (this.targetEntity) { this.attack(this.targetEntity, inp); this.mining = null; return; }
      if (!this.target) {
        const hd = this.heldDef();
        if (hd && hd.spear && this.attackCharge() < 1) { this.mining = null; return; } // early spear click: keep the cooldown going
        if (hd && hd.spear) this.lunge(this.inv.held); // a jab into the air still lunges
        this.attackTicker = 0; this.mining = null; return;
      }
      const t = this.target, fx = t.x + t.nx, fy = t.y + t.ny, fz = t.z + t.nz;
      if (id(t.state) === B.dragon_egg && !this.creative && VF.Starreach) { VF.Starreach.eggTeleport(this.world, t.x, t.y, t.z, this.ents); this.mining = null; this.breakDelay = 5; return; }
      if (id(this.world.getBlock(fx, fy, fz)) === B.fire || id(this.world.getBlock(fx, fy, fz)) === B.wraith_fire) { // punching the side a fire sits on puts it out
        this.world.setBlock(fx, fy, fz, 0); VF.sfx('fizz', fx + 0.5, fy + 0.5, fz + 0.5, 0.5);
        this.mining = null; this.breakDelay = 5; return;
      }
    }
    if (!inp.attack || !this.target) { this.mining = null; this.progress = 0; return; }
    if (this.breakDelay > 0) return;
    const t = this.target, s = t.state, def = VF.blockDef(s); // (a variant block such as starsteel ore mines as itself)
    const hd = this.heldDef();
    if (this.creative) {
      if (hd && (hd.tool && hd.tool.type === 'sword' || hd.mace || hd.spear || hd.trident || hd.kunai)) return; // weapons don't break blocks in creative
      this.breakAt(t.x, t.y, t.z, s); this.breakDelay = 5;
      return;
    }
    if (def.hardness < 0) return;
    const key = t.x + ',' + t.y + ',' + t.z;
    if (this.mining !== key) { this.mining = key; this.progress = 0; }
    this.swing();
    let speed = VF.destroySpeed(this.inv.held, def);
    const E = VF.Effects, haste = Math.max(E.level(this, 'haste'), E.level(this, 'tidecall')), fat = E.level(this, 'mining_fatigue');
    if (haste) speed *= 1 + 0.2 * haste;
    if (fat) speed *= [0.3, 0.09, 0.0027, 0.00081][Math.min(fat, 4) - 1];
    if (this.eyeInWater && !this.armorLevel('deep_digger')) speed /= 5;
    if (!this.onGround && !this.flying) speed /= 5;
    const harvest = VF.canHarvest(this.inv.held, def);
    const dmg = def.hardness === 0 ? 1 : speed / def.hardness / (harvest ? 30 : 100);
    this.progress += dmg;
    if (this.age % 4 === 0 && dmg < 1) VF.sfxBlock('hit', s, t.x, t.y, t.z);
    if (this.progress >= 1) {
      const instant = dmg >= 1;
      this.breakAt(t.x, t.y, t.z, s);
      this.mining = null; this.progress = 0;
      if (!instant) this.breakDelay = 5;
    }
  }
  breakAt(x, y, z, s) {
    const def = VF.blockDef(s);
    this.ents.breakParticles(x, y, z, s);
    VF.sfxBlock('break', s, x, y, z);
    // doors: break the other half without drops (drops come from the lower half)
    if (def.door) {
      const oy = (meta(s) & 8) ? y - 1 : y + 1;
      if (id(this.world.getBlock(x, oy, z)) === id(s)) {
        if (meta(s) & 8) { this.world.setBlock(x, y, z, 0, { quiet: true }); y = oy; s = this.world.getBlock(x, y, z); }
        else this.world.setBlock(x, oy, z, 0, { quiet: true });
      }
    }
    const silk = VF.Ench.level(this.inv.held, 'gentle_hand');
    if (!this.creative && !silk && VF.canHarvest(this.inv.held, def)) this.ents.spawnXp(x + 0.5, y + 0.5, z + 0.5, VF.Ench.blockXp(id(s), meta(s)));
    this.world.breakBlock(x, y, z, this.inv.held, { drops: !this.creative });
    if (def.hardness > 0 && this.inv.held) {
      const hd = this.heldDef();
      if (hd.tool || hd.mace || hd.spear || hd.trident || hd.kunai) this.damageHeld(hd.tool && hd.tool.type !== 'sword' ? 1 : 2);
    }
    this.exhaust(0.005);
  }
  // enchantment damage bonus against a target (the classic rules: Sharpness 0.5*lvl+0.5; Smite, Bane, Harpooning 2.5*lvl vs their mob kinds)
  enchBonus(stack, e) {
    const L = n => VF.Ench.level(stack, n), d = e.def || {};
    let b = 0;
    if (L('sharpness')) b += 0.5 * L('sharpness') + 0.5;
    if (L('smite') && d.undead) b += 2.5 * L('smite');
    if (L('bane_of_crawlers') && CRAWLERS.has(e.type)) b += 2.5 * L('bane_of_crawlers');
    if (L('harpooning') && (d.aquatic || AQUATIC.has(e.type))) b += 2.5 * L('harpooning');
    return b;
  }
  attack(e, inp) {
    const hd = this.heldDef(), held = this.inv.held, Ench = VF.Ench, L = n => Ench.level(held, n);
    const p = this.attackCharge();
    if (hd && hd.spear && p < 1) return; // a spear jab needs a full cooldown (an early click is ignored, it does not restart it)
    const base = Math.max(0, (hd && hd.attackDamage ? hd.attackDamage : 1) + 3 * VF.Effects.level(this, 'strength') - 4 * VF.Effects.level(this, 'weakness'));
    let dmg = base * (0.2 + p * p * 0.8);
    const strong = p > 0.9, spear = !!(hd && hd.spear);
    const sprintHit = this.sprinting && strong && !spear;
    const crit = this.forceCrit || strong && !spear && this.fallDistance > 0 && !this.onGround && !this.onLadder && !this.inWater && !this.sprinting && !this.flying;
    if (crit) dmg *= 1.5;
    dmg += this.enchBonus(held, e) * p;
    // Mace smash attack: falling more than 1.5 blocks adds damage per block fallen (the classic rules), Density adds more
    let smash = false;
    if (hd && hd.mace && this.fallDistance > 1.5 && !this.onGround && !this.flying) {
      const f = this.fallDistance;
      dmg += 4 * Math.min(f, 3) + 2 * Math.max(0, Math.min(f, 8) - 3) + Math.max(0, f - 8);
      dmg += 0.5 * L('density') * f;
      smash = true;
    }
    const moved = Math.hypot(this.x - this.px, this.z - this.pz);
    const sweep = strong && !crit && !sprintHit && this.onGround && hd && hd.tool && hd.tool.type === 'sword' && moved < 0.13;
    const dx = e.x - this.x, dz = e.z - this.z;
    this.breachLevel = L('breach'); // Breach: the target's armor counts 15% less per level (read by Mob.hurt)
    const r = e.hurt(dmg, crit, dx, dz, 0.4, null, this);
    this.breachLevel = 0;
    if (e.isMob) this.ents.ownerAttacked(e);
    if (r !== null) {
      const kb = (sprintHit ? 1 : 0) + L('knockback');
      if (kb > 0) e.knockback(kb * 0.5, -Math.sin(this.yaw), -Math.cos(this.yaw));
      if (sprintHit) { this.vx *= 0.6; this.vz *= 0.6; this.sprinting = false; }
      if (L('searing') && !(e.def && e.def.fireImmune)) e.fire = Math.max(e.fire || 0, 80 * L('searing'));
      if (L('bane_of_crawlers') && CRAWLERS.has(e.type)) VF.Effects.add(e, 'slowness', 20 + Math.floor(Math.random() * 10 * L('bane_of_crawlers')), 3);
      if (smash) this.maceSmash(e, held);
    }
    if (sweep) {
      const b = e.bb(), se = L('wide_arc'), sdmg = 1 + base * se / (se + 1);
      for (const o of this.ents.inBox([b[0] - 1, b[1] - 0.25, b[2] - 1, b[3] + 1, b[4] + 0.25, b[5] + 1])) {
        if (o === e || !o.isMob || o.deathTime) continue;
        if ((o.x - this.x) ** 2 + (o.z - this.z) ** 2 > 9) continue;
        o.hurt(sdmg + this.enchBonus(held, o) * p, false, o.x - this.x, o.z - this.z, 0.4, null, this);
      }
      this.events.push({ type: 'sweep' });
    }
    if (spear) this.lunge(held);
    if (hd && (hd.tool || hd.mace || hd.spear || hd.trident || hd.kunai)) this.damageHeld(hd.tool && hd.tool.type !== 'sword' ? 2 : 1);
    this.exhaust(0.1);
    this.attackTicker = 0;
    this.lastHit = { crit, sweep, sprintHit, dmg, charge: p, smash };
    if (r !== null) VF.sfx(smash ? 'mace_smash' : crit ? 'crit' : sprintHit ? 'knockback' : sweep ? 'sweep' : strong ? 'hit' : 'weak', e.x, e.y + 1, e.z);
    if (r !== null && hd && hd.kunai) VF.sfx('kunai_slash', e.x, e.y + 1, e.z, 0.7, 0.9 + Math.random() * 0.2); // Kunai add-on
  }
  // after a smash: no fall damage, nearby mobs are knocked away, Wind Burst launches the player up again
  maceSmash(target, held) {
    const f = this.fallDistance;
    this.fallDistance = 0; this.vy = 0.01;
    for (const o of this.ents.mobs) {
      if (o === target || o.owned) continue;
      const dx = o.x - target.x, dz = o.z - target.z, d = Math.hypot(dx, o.y - target.y, dz);
      if (d > 3.5) continue;
      const k = (3.5 - d) * 0.7 * (f > 5 ? 2 : 1) * (1 - (o.def.kbRes || 0));
      const l = Math.hypot(dx, dz) || 1;
      o.vx += dx / l * k * 0.5; o.vz += dz / l * k * 0.5; o.vy += Math.min(0.5, k * 0.25);
    }
    this.ents.puff(target.x, target.y + 0.1, target.z, 30, [0.55, 0.5, 0.45], 2.5, 0.12);
    const wb = VF.Ench.level(held, 'wind_burst');
    if (wb) {
      this.vy = [0, 1.15, 1.55, 1.9][Math.min(3, wb)]; // launched back up (classic wind burst knockback)
      this.ents.puff(this.x, this.y, this.z, 20, [0.85, 0.9, 1], 2, 0.15);
      VF.sfx('wind_burst', this.x, this.y, this.z, 1);
    }
  }
  // Lunge (spear jab): a horizontal push forward; costs hunger and durability (not in water, needs food unless creative)
  lunge(held) {
    const l = VF.Ench.level(held, 'lunge');
    if (!l || this.inWater || this.flying || this.vehicle || (!this.creative && this.food < 7)) return;
    const f = 0.458 * l;
    this.vx += -Math.sin(this.yaw) * f; this.vz += -Math.cos(this.yaw) * f;
    this.exhaust(4 * l);
    this.damageHeld(1);
    VF.sfx('lunge', this.x, this.y + 1, this.z, 0.7);
  }

  // ---------------------------------------------------------------- using items / interacting
  // right click: the main hand first; when it does nothing (the classic rules: PASS), the off-hand item is used instead. An action
  // that lasts (eating, drawing a bow, raising a shield...) stays with the hand that started it.
  handleUse(inp) {
    if (this.useHand === 'off') {
      if (!this.inv.offhand) { this.useHand = null; this.blocking = 0; this.eating = 0; this.drawing = 0; return; }
      this.withOffhand(() => this.useMain(inp));
      if (!this.usingItem()) this.useHand = null;
      return;
    }
    const hd0 = this.heldDef();
    if (!(hd0 && hd0.shield)) this.blocking = 0;
    const before = { swing: this.swingTime, ev: this.events.length, held: this.inv.held, delay: this.useDelay, count: this.inv.held && this.inv.held.count };
    this.useMain(inp);
    const acted = this.usingItem() || this.swingTime !== before.swing || this.events.length !== before.ev || this.inv.held !== before.held || (this.inv.held && this.inv.held.count !== before.count);
    if (acted || !inp.use || !this.inv.offhand || this.sleeping) return;
    this.useDelay = before.delay;
    this.withOffhand(() => this.useMain(inp));
    if (this.usingItem()) this.useHand = 'off';
  }
  useMain(inp) {
    const hd = this.heldDef(), held = this.inv.held, Ench = VF.Ench;
    const tInteract = this.target && BL[id(this.target.state)].interact && !this.sneaking;
    // bow: hold to draw, release to shoot
    if (hd && hd.bow) {
      if (inp.use && this.hasArrows()) { this.drawing = (this.drawing || 0) + 1; return; }
      if (this.drawing > 0) { this.releaseBow(this.drawing); this.drawing = 0; }
      return;
    }
    this.drawing = 0;
    // brush: hold use on suspicious sand / gravel (provings.js)
    if (hd && hd.brush) { if (VF.Provings) VF.Provings.brush(this, inp); else this.brushT = 0; return; }
    this.brushT = 0;
    // carrot on a stick while riding a saddled pig: a speed boost (the classic rules: once at a time, 7 durability; a broken one leaves the fishing rod)
    if (hd && hd.steerMob && inp.usePressed && this.vehicle && this.vehicle.type === hd.steerMob && this.vehicle.saddled) {
      const v = this.vehicle;
      if (!v.boost) {
        v.boost = { t: 0, total: 140 + Math.floor(Math.random() * 841) };
        VF.sfxMob(v, 'amb'); this.swing();
        if (this.damageItem(held, hd.steerCost)) { this.inv.held = VF.makeStack(hd.steerBreak); VF.sfx('break_item', this.x, this.y + 1, this.z, 0.8); }
      }
      return;
    }
    // shield: hold use to raise it (it blocks after 5 ticks); an axe hit knocks it down for 5 s
    if (hd && hd.shield && !(tInteract && inp.usePressed && !this.blocking)) { // (a chest or door in front still opens)
      if (inp.use && !this.shieldCd) { if (!this.blocking) VF.sfx('shield_raise', this.x, this.eyeY, this.z, 0.4); this.blocking = (this.blocking || 0) + 1; return; }
      this.blocking = 0;
      if (!this.target || !inp.use) return;
    } else this.blocking = 0;
    // crossbow: hold to load (25 ticks, Quick Charge -5 each level), then use again to fire
    if (hd && hd.crossbow && !(tInteract && inp.usePressed && !this.loading)) {
      const need = Math.max(0, 25 - 5 * Ench.level(held, 'quick_charge'));
      if (held.charged) { if (inp.usePressed) this.fireCrossbow(held); this.loading = 0; return; }
      if (inp.use && this.hasArrows()) {
        this.loading = (this.loading || 0) + 1;
        if (this.loading === Math.floor(need * 0.2) + 1) VF.sfx('crossbow_load', this.x, this.eyeY, this.z, 0.6);
        if (this.loading === need) VF.sfx('crossbow_loaded', this.x, this.eyeY, this.z, 0.7);
        return;
      }
      if (this.loading >= need && this.loading > 0) {
        const fa = this.findArrow();
        if (!this.creative && fa) fa[1]();
        held.charged = fa && fa[0].potion ? fa[0].potion : true; // a tipped arrow keeps its potion (string)
      }
      this.loading = 0; return;
    }
    this.loading = 0;
    // kunai (add-on, addon_kunai.js): hold use to spin it on its lead, release to throw; it snaps back on the lead
    if (hd && hd.kunai && VF.Kunai && !(tInteract && inp.usePressed && !this.kunaiSpin)) { VF.Kunai.use(this, held, hd, inp); return; }
    this.kunaiSpin = 0;
    // trident: hold at least 10 ticks, release to throw (Surge: launch yourself, only in water)
    if (hd && hd.trident && !(tInteract && inp.usePressed && !this.tridentDraw)) {
      if (inp.use) { this.tridentDraw = (this.tridentDraw || 0) + 1; return; }
      if (this.tridentDraw >= 10) this.releaseTrident(held);
      this.tridentDraw = 0; return;
    }
    this.tridentDraw = 0;
    // spear: hold to charge forward (damage from closing speed)
    if (hd && hd.spear && (this.spearCharge || !tInteract)) {
      if (inp.use) { this.spearCharge = (this.spearCharge || 0) + 1; this.spearTick(hd, held); return; }
      this.spearCharge = 0;
    } else this.spearCharge = 0;
    // fishing rod: cast, use again to reel in
    if (hd && hd.fishingRod && inp.usePressed && !tInteract) {
      this.useDelay = 4; this.swing();
      if (this.bobber && !this.bobber.dead) { const dmg = this.bobber.retrieve(); if (dmg) this.damageHeld(dmg); this.bobber = null; }
      else { this.bobber = this.ents.add(new VF.FishingHook(this.world, this, held)); VF.sfx('throw', this.x, this.eyeY, this.z, 0.5, 0.6); }
      return;
    }
    // eating continues while the button is held
    if (this.eating > 0) {
      if (!inp.use || !hd || !hd.food) { this.eating = 0; return; }
      if (this.eating > 7 && this.eating % 4 === 0) VF.sfx(hd.drink || hd.emptiesTo ? 'drink' : 'eat', this.x, this.eyeY, this.z, 0.6);
      if (++this.eating >= 33) { this.finishEating(hd); this.eating = 0; this.useDelay = 4; if (!hd.drink && !hd.emptiesTo) VF.sfx('burp', this.x, this.eyeY, this.z, 0.5); }
      return;
    }
    if (!inp.use || this.useDelay > 0) return;
    if (!inp.usePressed && !this.target) return;
    this.useDelay = 4;
    const w = this.world, t = this.target, e = this.targetEntity;
    // mobs: shearing, milking, taming, feeding... (each mob type decides)
    if (e && e.isMob) {
      if (hd && hd.igniter && e.def.attack === 'sizzler' && !e.ignited) {
        e.ignited = true; this.useIgniter(hd, e.x, e.y + 1, e.z); this.swing(); return;
      }
      if (e.interact(this, hd)) { this.swing(); return; }
      if (!hd || !(hd.food || hd.throwable || hd.armor || hd.shield)) return; // else (the classic rules) the item's own use: eat, throw, wear...
    }
    // seeker eye into a star portal frame
    if (hd && hd.name === 'seeker_eye' && t && id(t.state) === B.star_portal_frame) {
      if (meta(t.state) & 4) return;
      w.setBlock(t.x, t.y, t.z, t.state | (4 << 10));
      VF.sfx('portal_eye', t.x + 0.5, t.y + 1, t.z + 0.5);
      if (!this.creative) this.inv.consumeHeld();
      this.swing(); this.checkPortal(t.x, t.y, t.z); return;
    }
    if (hd && hd.name === 'seeker_eye' && inp.usePressed) {
      const sh = this.world.dim === 'frontier' && VF.Structures && VF.Structures.mgr && VF.Structures.mgr.locate('stronghold', this.x, this.z, 2000);
      if (!sh) return;
      let tx = sh.x + 0.5, tz = sh.z + 0.5, ty = this.y;
      const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
      if (d > 12) { tx = this.x + dx / d * 12; tz = this.z + dz / d * 12; ty = this.y + 8; }
      this.ents.spawnThrown('seeker_eye', this.x, this.eyeY - 0.1, this.z, 0, 0, 0, this, { target: [tx, ty, tz], survive: Math.random() < 0.8 });
      VF.sfx('eye', this.x, this.eyeY, this.z);
      if (!this.creative) this.inv.consumeHeld();
      this.swing(); return;
    }
    // throwables: snowballs, eggs, warp pearls
    if (hd && hd.throwable && inp.usePressed) {
      if (hd.throwable === 'warp_pearl' && this.pearlCd > 0) return;
      if (hd.throwable === 'wind_charge' && this.windCd > 0) return;
      let [dx, dy, dz] = this.lookDir(), sp = 1.5, opts;
      if (hd.potionItem) { // splash / lingering potions (brewing.js): the classic version throws them slower and 20 degrees higher
        const pit = Math.min(Math.PI / 2, Math.asin(Math.max(-1, Math.min(1, dy))) + 0.349), h = Math.hypot(dx, dz) || 1, c = Math.cos(pit);
        dx = dx / h * c; dz = dz / h * c; dy = Math.sin(pit); sp = 0.5;
        opts = { potion: this.inv.held.potion || 'water', lingering: hd.potionItem === 'lingering' };
      }
      this.ents.spawnThrown(hd.throwable, this.x + dx * 0.3, this.eyeY - 0.1, this.z + dz * 0.3, dx * sp + this.vx, dy * sp + (this.onGround ? 0 : this.vy), dz * sp + this.vz, this, opts);
      if (hd.throwable === 'warp_pearl') this.pearlCd = 20;
      if (hd.throwable === 'wind_charge') this.windCd = 10; // the classic rules: half-second cooldown
      this.events.push({ type: 'sound', name: 'throw' });
      if (!this.creative) this.inv.consumeHeld();
      this.swing(); return;
    }
    // firework rocket: while gliding it boosts the flight (10 x (flight + 1) + 0-5 + 0-6 ticks, the classic rules); aimed at a block it is launched from there
    if (hd && hd.firework && inp.usePressed && !(tInteract && !this.gliding)) {
      const fl = Math.max(1, Math.min(3, held.flight || 1)), life = 10 * (fl + 1) + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 7);
      if (this.gliding) {
        this.boost = life;
        VF.sfx('firework_launch', this.x, this.y, this.z, 1);
      } else if (t && t.face !== undefined) {
        const nx = t.nx || 0, ny = t.ny || 0, nz = t.nz || 0;
        this.ents.spawnThrown('firework', t.x + 0.5 + nx * 0.6, t.y + 0.5 + ny * 0.6, t.z + 0.5 + nz * 0.6, (Math.random() - 0.5) * 0.002, 0.05, (Math.random() - 0.5) * 0.002, this, { life });
        VF.sfx('firework_launch', t.x + 0.5, t.y + 1, t.z + 0.5, 1);
      } else return;
      if (!this.creative) this.inv.consumeHeld();
      this.swing(); return;
    }
    // star crystal: set on obsidian or bedrock (starreach.js; four on the exit portal rim summon the dragon again)
    if (hd && hd.starCrystal && t && inp.usePressed && VF.Starreach) {
      if (VF.Starreach.placeCrystal(w, this.ents, t)) { if (!this.creative) this.inv.consumeHeld(); this.swing(); }
      return;
    }
    // the dragon egg hops away when touched
    if (t && id(t.state) === B.dragon_egg && VF.Starreach && inp.usePressed && !(this.sneaking && this.inv.held)) { VF.Starreach.eggTeleport(w, t.x, t.y, t.z, this.ents); this.swing(); return; }
    // block interaction
    if (t && !(this.sneaking && this.inv.held)) {
      const def = BL[id(t.state)];
      if (VF.BLOCK_USE && inp.usePressed) { const f = VF.BLOCK_USE[id(t.state)]; if (f && f(this, w, t, held, hd)) { this.swing(); return; } } // vaults, cave vine berries (provings.js)
      if (def.interact === 'crafting') { this.events.push({ type: 'open', ui: 'crafting' }); return; }
      if (def.interact === 'container') { this.events.push({ type: 'open', ui: 'chest', pos: [t.x, t.y, t.z] }); return; } // dispensers, droppers, hoppers, crafters
      if (def.interact === 'rs' && VF.Spark && VF.Spark.use(w, t.x, t.y, t.z, this)) { this.swing(); return; } // levers, buttons, repeaters, ...
      if (def.interact === 'chest' || def.interact === 'furnace' || def.interact === 'enchanting' || def.interact === 'anvil' || def.interact === 'grindstone' || def.interact === 'smithing' || def.interact === 'brewing') { this.events.push({ type: 'open', ui: def.interact, pos: [t.x, t.y, t.z] }); return; }
      if (def.model === 'fence' && VF.Leash && VF.Leash.fence(this, t.x, t.y, t.z)) { this.swing(); return; } // tie mobs on leads to the post (leash.js)
      if (def.interact === 'door') {
        w.toggleDoor(t.x, t.y, t.z);
        const ds = w.getBlock(t.x, t.y, t.z); VF.sfx((meta(ds) & 4) ? 'door' : 'door_close', t.x + 0.5, t.y + 0.5, t.z + 0.5);
        this.swing(); return;
      }
      if (def.bed) { this.useBed(t.x, t.y, t.z); return; }
    }
    if (!hd) return;
    if (hd.food) {
      const plant = hd.places && t && (id(t.state) === B.farmland && t.ny > 0 || hd.name === 'glow_berries' && t.ny < 0); // glow berries hang cave vines under a block
      if (!plant) { if (this.food < 20 || hd.alwaysEdible || this.creative) this.eating = 1; return; }
    }
    if (hd.armor && inp.usePressed && !(hd.isBlock && t)) { // a carved pumpkin is placed when aimed at a block
      const slot = hd.armor.slot, old = this.inv.armor[slot];
      if (old && !this.creative && VF.Ench.level(old, 'clinging_curse')) return; // Curse of Clinging: can't be taken off
      this.inv.armor[slot] = this.inv.held; this.inv.held = old; return;
    }
    if (hd.name === 'glass_bottle' && inp.usePressed && VF.Brewing && !(tInteract && this.target)) { if (VF.Brewing.fillBottle(this, w)) return; } // water / dragon's breath
    if (hd.boat && inp.usePressed && VF.Boats) { if (VF.Boats.place(this, w, hd)) return; } // boats (boats.js): on water or a block top
    if (hd.name === 'bucket') {
      const [dx, dy, dz] = this.lookDir();
      const h = w.raycast(this.x, this.eyeY, this.z, dx, dy, dz, 4.5, true);
      if (h && VF.FLUID[id(h.state)] && meta(h.state) === 0) {
        w.setBlock(h.x, h.y, h.z, 0);
        const full = VF.makeStack(id(h.state) === B.water ? 'water_bucket' : 'lava_bucket');
        VF.sfx(id(h.state) === B.water ? 'bucket_fill' : 'lava', h.x + 0.5, h.y + 0.5, h.z + 0.5);
        if (this.creative) { this.inv.add(full); }
        else if (this.inv.held.count === 1) this.inv.held = full;
        else { this.inv.consumeHeld(); if (this.inv.add(full)) this.ents.spawnItem(this.x, this.eyeY, this.z, full); }
        this.swing();
      }
      return;
    }
    if (!t) return;
    const s = t.state, b = id(s);
    // tools on blocks
    if (hd.starsteelTool === 'hoe' && this.sneaking && VF.StarsteelTools && VF.StarsteelTools.reap(this, t)) return; // Starsteel add-on
    if (hd.tool && hd.tool.type === 'hoe' && t.ny >= 0 && (b === B.grass_block || b === B.dirt || b === B.dirt_path || b === B.coarse_dirt || b === B.dusk_grass || b === B.sere_soil) && !id(w.getBlock(t.x, t.y + 1, t.z))) {
      w.setBlock(t.x, t.y, t.z, b === B.coarse_dirt ? S(B.dirt) : S(B.farmland)); this.damageHeld(1); this.swing(); return;
    }
    if (hd.tool && hd.tool.type === 'shovel' && t.ny >= 0 && (b === B.grass_block || b === B.dusk_grass) && !id(w.getBlock(t.x, t.y + 1, t.z))) {
      w.setBlock(t.x, t.y, t.z, S(B.dirt_path)); this.damageHeld(1); this.swing(); return;
    }
    // shears carve a pumpkin; the face looks at the clicked side
    if (hd.name === 'shears' && b === B.pumpkin) {
      const f = t.nx > 0 ? 1 : t.nx < 0 ? 3 : t.nz > 0 ? 2 : t.nz < 0 ? 0 : (VF.yawToFacing(this.yaw) + 2) & 3;
      w.setBlock(t.x, t.y, t.z, S(B.carved_pumpkin, f));
      this.damageHeld(1); this.swing(); return;
    }
    if (hd.hourglass) { // the Sere (sere.js): turned over inside an empty sieve frame, it fills the frame with a Sere portal
      const fx = t.x + t.nx, fy = t.y + t.ny, fz = t.z + t.nz;
      if (VF.SerePortal && VF.SerePortal.tryLight(w, fx, fy, fz)) { this.damageHeld(1); this.swing(); }
      else if (w.dim !== 'frontier' && w.dim !== 'sere') this.events.push({ type: 'msg', text: 'The sand will not fall here' });
      return;
    }
    if (hd.igniter) {
      if (b === B.tnt) { w.primeTnt(t.x, t.y, t.z, 80, this); this.useIgniter(hd, t.x + 0.5, t.y + 0.5, t.z + 0.5); this.swing(); return; }
      const fx = t.x + t.nx, fy = t.y + t.ny, fz = t.z + t.nz;
      if (w.canPlaceFire(fx, fy, fz)) { w.setFire(fx, fy, fz); this.useIgniter(hd, fx + 0.5, fy + 0.5, fz + 0.5); this.swing(); }
      return;
    }
    if (hd.cart) { // railcarts go on rails (railcarts.js)
      if (VF.Rails && VF.Rails.placeCart(w, this.ents, t.x, t.y, t.z, hd.cart, this.yaw)) { if (!this.creative) this.inv.consumeHeld(); this.swing(); }
      return;
    }
    if (hd.spawnEgg) {
      const ex = t.x + t.nx + 0.5, ey = t.y + (t.ny < 0 ? -VF.MOBS[hd.spawnEgg].h : t.ny), ez = t.z + t.nz + 0.5;
      this.ents.spawnMob(hd.spawnEgg, ex, ey, ez, this.yaw + Math.PI, { persistent: true });
      if (!this.creative) this.inv.consumeHeld();
      this.swing(); return;
    }
    // placing
    let place = hd.isBlock ? hd.block : hd.places ? B[hd.places] : undefined;
    if (place === undefined) return;
    let x = t.x + t.nx, y = t.y + t.ny, z = t.z + t.nz;
    if (VF.REPLACEABLE[b] && !VF.FLUID[b] && b !== place) { x = t.x; y = t.y; z = t.z; }
    const st = hd.placeMeta !== undefined ? S(place, hd.placeMeta) : this.placementState(place, t); // placeMeta: an item for a variant block
    if (st === null) return;
    // double slab
    const pdef = BL[place];
    if (pdef.model === 'slab' && b === place && meta(s) !== 2 && ((t.ny > 0 && meta(s) === 0) || (t.ny < 0 && meta(s) === 1))) {
      w.setBlock(t.x, t.y, t.z, S(place, 2)); if (!this.creative) this.inv.consumeHeld(); this.swing(); return;
    }
    if (pdef.solid && !pdef.fluid) {
      const pb = this.bb();
      if (pb[0] < x + 1 && pb[3] > x && pb[1] < y + 1 && pb[4] > y && pb[2] < z + 1 && pb[5] > z) return;
      if (this.ents.inBox([x, y, z, x + 1, y + 1, z + 1]).some(o => o.isMob && !o.deathTime)) return;
    }
    if (place === B.water && w.dim === 'cinder') { // water boils away in the Cinderdeep
      if (VF.REPLACEABLE[id(w.getBlock(x, y, z))] || !id(w.getBlock(x, y, z))) {
        VF.sfx('fizz', x + 0.5, y + 0.5, z + 0.5, 0.8); this.ents.puff(x + 0.5, y + 0.5, z + 0.5, 10, [0.85, 0.85, 0.85], 0.6, 0.1); this.swing();
        if (!this.creative && hd.emptiesTo) this.inv.held = VF.makeStack(hd.emptiesTo);
      }
      return;
    }
    if (!w.placeBlock(x, y, z, st)) return;
    this.swing();
    if (pdef.fluid) VF.sfx(place === B.lava ? 'lava' : 'bucket_empty', x + 0.5, y + 0.5, z + 0.5);
    else VF.sfxBlock('place', st, x, y, z);
    if (place === B.carved_pumpkin) VF.MobKit.tryBuildSentinel(w, this.ents, x, y, z);
    if (this.creative) return;
    if (hd.emptiesTo) this.inv.held = VF.makeStack(hd.emptiesTo);
    else this.inv.consumeHeld();
  }
  // flint and steel wears down; a fire charge is used up
  useIgniter(hd, x, y, z) {
    if (hd.igniter === 'flint') { VF.sfx('ignite', x, y, z); this.damageHeld(1); }
    else { VF.sfx('charge', x, y, z); if (!this.creative) this.inv.consumeHeld(); }
  }
  // all 12 frames around a 3x3 hole filled with eyes: the Star portal opens in the hole
  checkPortal(x, y, z) {
    const w = this.world;
    for (let cx = x - 4; cx <= x + 4; cx++) for (let cz = z - 4; cz <= z + 4; cz++) {
      let ok = true;
      for (let i = -1; i <= 1 && ok; i++) for (const [fx, fz] of [[cx + i, cz - 2], [cx + i, cz + 2], [cx - 2, cz + i], [cx + 2, cz + i]]) {
        const s = w.getBlock(fx, y, fz);
        if (id(s) !== B.star_portal_frame || !(meta(s) & 4)) { ok = false; break; }
      }
      if (ok) {
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) w.setBlock(cx + dx, y, cz + dz, VF.state(B.star_portal));
        VF.sfx('star_portal_open', cx + 0.5, y, cz + 0.5, 4);
        return true;
      }
    }
    return false;
  }
  placementState(blockId, t) {
    const def = BL[blockId];
    if (def.rs && VF.Spark) { const r = VF.Spark.placeState(this, blockId, t); if (r !== undefined) return r; } // facing of spark parts
    const look = VF.yawToFacing(this.yaw);
    const wallDir = t.nx > 0 ? 3 : t.nx < 0 ? 1 : t.nz > 0 ? 0 : t.nz < 0 ? 2 : -1;
    const upperHalf = t.ny < 0 || (t.ny === 0 && t.py - t.y > 0.5);
    let m = 0;
    if (def.axis) m = t.ny ? 0 : t.nx ? 1 : 2;
    else if (def.model === 'stairs') m = look | (upperHalf ? 4 : 0);
    else if (def.model === 'slab') m = upperHalf ? 1 : 0;
    else if (def.model === 'torch') { if (t.ny < 0) return null; m = t.ny > 0 ? 0 : wallDir + 1; }
    else if (def.model === 'vine') { if (wallDir < 0) return null; m = wallDir; }
    else if (def.model === 'lantern') m = t.ny < 0 ? 1 : 0;
    else if (def.door || def.bed) m = look; // beds: the head goes away from the player
    else if (def.facing) m = (look + 2) & 3;
    return S(blockId, m);
  }
  // arrows to shoot: the off hand first, then the inventory in order (plain or tipped); [stack, take one]
  findArrow() {
    const ok = q => q && (q.id === VF.I.arrow || q.id === VF.I.tipped_arrow), inv = this.inv;
    if (ok(inv.offhand)) return [inv.offhand, () => { if (--inv.offhand.count <= 0) inv.offhand = null; }];
    const i = inv.slots.findIndex(ok);
    return i < 0 ? null : [inv.slots[i], () => { if (--inv.slots[i].count <= 0) inv.slots[i] = null; }];
  }
  hasArrows() { return this.creative || !!this.findArrow(); }
  releaseBow(ticks) {
    const f = ticks / 20; let p = (f * f + f * 2) / 3;
    if (p < 0.1) return;
    p = Math.min(1, p);
    const [dx, dy, dz] = this.lookDir(), held = this.inv.held, L = n => VF.Ench.level(held, n);
    const inf = L('infinity') > 0;
    const fa = this.findArrow(), potion = fa && fa[0].potion; // tipped arrows (brewing.js); Infinity doesn't save them
    const pw = L('power'), a = this.ents.spawnArrow(this.x, this.eyeY - 0.1, this.z, dx * p * 3, dy * p * 3, dz * p * 3, this, 2 + (pw ? 0.5 * pw + 0.5 : 0), !this.creative && (!inf || !!potion), p >= 1);
    a.punch = L('punch'); if (L('flame')) a.fire = 100; if (potion) a.potion = potion;
    VF.sfx('bow', this.x, this.eyeY, this.z, 0.8, 1 / (1.2 + Math.random() * 0.4) + p * 0.5);
    if (!this.creative && inf && !potion) this.damageHeld(1);
    else if (!this.creative) { if (fa) fa[1](); this.damageHeld(1); }
  }
  // crossbow: 1 arrow, or 3 with Multishot (+-10 degrees); Piercing arrows pass through mobs
  fireCrossbow(st) {
    const L = n => VF.Ench.level(st, n), multi = L('multishot') > 0;
    const [dx, dy, dz] = this.lookDir();
    for (const ang of multi ? [0, -10, 10] : [0]) {
      const a = ang * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
      const vx = dx * c - dz * sn, vz = dx * sn + dz * c;
      const ar = this.ents.spawnArrow(this.x, this.eyeY - 0.1, this.z, vx * 3.15, dy * 3.15, vz * 3.15, this, 2, !this.creative && ang === 0, true);
      ar.pierce = L('piercing'); if (typeof st.charged === 'string') ar.potion = st.charged;
    }
    st.charged = false;
    VF.sfx('crossbow_shoot', this.x, this.eyeY, this.z, 0.9);
    this.damageHeld(multi ? 3 : 1);
  }
  releaseTrident(st) {
    const rip = VF.Ench.level(st, 'surge'), [dx, dy, dz] = this.lookDir();
    if (rip) { // Surge (the classic rules): only in water (there is no rain in this game)
      if (!this.inWater) return;
      const f = 3 * (1 + rip) / 4;
      this.vx += dx * f; this.vy += dy * f; this.vz += dz * f;
      if (this.onGround) this.y += 1.1999999;
      this.surge = 20; this.fallDistance = 0;
      VF.sfx('surge', this.x, this.y + 1, this.z, 1);
      this.damageHeld(1); this.swing(); return;
    }
    this.damageHeld(1);
    if (!this.inv.held) return; // broke
    const thrown = VF.copyStack(this.inv.held, 1);
    this.ents.add(new VF.ThrownTrident(this.world, this, thrown, this.x, this.eyeY - 0.1, this.z, dx * 2.5, dy * 2.5, dz * 2.5, this.creative));
    if (!this.creative) this.inv.held = null;
    VF.sfx('trident_throw', this.x, this.eyeY, this.z, 0.9);
    this.swing();
  }
  // spear charge (house rules on the classic rules): holding use lowers the spear to point forward at once (no wind-up, no
  // time limit). Mobs ahead within 4.5 blocks are hit for multiplier x closing speed (blocks/s) + chargeBonus while it is
  // level; the spear slowly rises to vertical over stages[2] ticks (spearLift 0..1), fading the damage to minDmg.
  // Works on horseback: the closing speed comes from the mount.
  spearLift(sp, a = 0) { return Math.min(1, Math.max(0, (this.spearCharge - 1 + a) / sp.stages[2])); }
  spearTick(hd, held) {
    const sp = hd.spear, lift = this.spearLift(sp);
    const mv = this.vehicle || this; // the mount moves after the player's tick, so its last move is in x - px
    const [dx, dy, dz] = this.lookDir(), pvx = mv.x - mv.px, pvy = mv.y - mv.py, pvz = mv.z - mv.pz;
    if (this.age % 20 === 0) for (const [e, at] of this.spearHits) if (this.age - at > 10 || e.dead) this.spearHits.delete(e);
    for (const e of this.ents.mobs) {
      if (e.owned || e === this.vehicle || e.deathTime) continue;
      const rx = e.x - this.x, ry = e.y + e.h / 2 - this.eyeY, rz = e.z - this.z;
      const along = rx * dx + ry * dy + rz * dz;
      if (along < 0.3 || along > 4.5) continue;
      const r = e.w / 2 + 0.5;
      if (rx * rx + ry * ry + rz * rz - along * along > r * r) continue;
      const last = this.spearHits.get(e);
      if (last !== undefined && this.age - last < 10) continue;
      const speed = ((pvx - (e.x - e.px)) * dx + (pvy - (e.y - e.py)) * dy + (pvz - (e.z - e.pz)) * dz) * 20;
      if (speed < 2) continue; // must be closing in (a walk is enough)
      const kb = lift < 0.5 && speed >= 5.1 ? 0.4 + 0.5 * VF.Ench.level(held, 'knockback') : 0;
      const full = sp.mult * speed + (sp.chargeBonus || 0), min = sp.minDmg || 0;
      const dmg = min + Math.max(0, full - min) * (1 - lift) + this.enchBonus(held, e);
      const res = e.hurt(dmg, false, dx, dz, kb, null, this);
      this.spearHits.set(e, this.age);
      if (res === null) continue;
      this.ents.ownerAttacked(e);
      const fa = VF.Ench.level(held, 'searing');
      if (fa && !e.def.fireImmune) e.fire = Math.max(e.fire || 0, 80 * fa);
      VF.sfx('spear_hit', e.x, e.y + 1, e.z, 0.9);
      this.damageHeld(1);
      if (!this.inv.held) return;
    }
  }
  finishEating(hd) {
    this.food = Math.min(20, this.food + hd.food[0]);
    this.sat = Math.min(this.food, this.sat + hd.food[1]);
    if (hd.effect === 'golden_apple') { VF.Effects.add(this, 'regeneration', 100, 1); VF.Effects.add(this, 'absorption', 2400, 0); }
    for (const [name, ticks, amp, chance] of hd.foodEffects || []) if (Math.random() < chance) VF.Effects.add(this, name, ticks, amp);
    if (hd.clearsEffects) VF.Effects.clear(this);
    if (hd.chimeTeleport && VF.Starreach) VF.Starreach.chimeTeleport(this); // the classic rules: up to 16 tries within 8 blocks
    if (hd.potionItem === 'drink' && VF.Brewing) VF.Brewing.drink(this, this.inv.held); // potions (brewing.js)
    if (this.creative) return;
    if (hd.emptiesTo && this.inv.held.count === 1) this.inv.held = VF.makeStack(hd.emptiesTo);
    else this.inv.consumeHeld();
  }
  dropHeld(all) {
    const h = this.inv.held; if (!h) return;
    const n = all ? h.count : 1;
    const st = VF.copyStack(h, n);
    h.count -= n; if (h.count <= 0) this.inv.held = null;
    this.throwStack(st);
  }
  throwStack(st) {
    const [dx, dy, dz] = this.lookDir();
    const e = this.ents.spawnItem(this.x, this.eyeY - 0.3, this.z, st, [dx * 0.3, dy * 0.3 + 0.1, dz * 0.3]);
    if (e) e.pickupDelay = 40;
  }

  // ---------------------------------------------------------------- save
  serialize() {
    return { x: this.x, y: this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, mode: this.mode, flying: this.flying,
      health: this.health, food: this.food, sat: this.sat, air: this.air, slots: this.inv.slots, armor: this.inv.armor, offhand: this.inv.offhand, sel: this.inv.sel,
      spawn: this.spawn, bed: this.bed || null, alive: this.alive, effects: VF.Effects.serialize(this), absorb: this.absorb, timeSinceRest: this.timeSinceRest || 0,
      xpLevel: this.xpLevel, xpProgress: this.xpProgress, xpTotal: this.xpTotal, enchSeed: this.enchSeed };
  }
  restore(o) {
    if (!o) return;
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'mode', 'flying', 'health', 'food', 'sat', 'air', 'spawn', 'bed', 'timeSinceRest', 'xpLevel', 'xpProgress', 'xpTotal', 'enchSeed']) if (o[k] !== undefined) this[k] = o[k];
    if (o.slots) this.inv.slots = o.slots.map(s => s && s.id === VF.I.training_dummy ? null : s); // the dummy item was removed
    if (o.armor) this.inv.armor = o.armor; if (o.sel !== undefined) this.inv.sel = o.sel;
    this.inv.offhand = o.offhand || null;
    VF.Effects.restore(this, o.effects); this.absorb = o.absorb || 0;
    if (o.health !== undefined) this.health = Math.min(o.health, this.maxHp);
    this.savePrev();
    if (o.alive === false || this.health <= 0) this.respawn();
  }
}

VF.Inventory = Inventory; VF.Player = Player;
})(globalThis.VF = globalThis.VF || {});
