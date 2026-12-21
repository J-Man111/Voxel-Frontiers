// Voxel Frontier - mob engine: the shared Mob class (classic stats on Normal difficulty, steering AI without full pathfinding),
// projectiles (arrows, thrown items, splash potions, spit, wind charges), conjurer fangs, explosions, sentinel building,
// monster spawner blocks and natural / structure spawning. The 8 core mobs are defined here; every other type is in mobtypes.js.
//
// Mob definition fields (all optional except hp/w/h/speed):
//   kind 'passive' | 'neutral' | 'hostile'     cat: spawn category (monster, creature, water_creature, water_ambient, ambient, underground_water, misc)
//   attack 'melee' | 'bow' | 'crossbow' | 'sizzler' | 'potion' | 'snowball' | 'spit' | 'wind' | 'none'; damage, chase, kb, onHit [[effect, ticks, amp]]
//   ranged {range, draw, interval, keep:[min,max], strafe}; targets: mob types ('@monster' = any hostile but sizzlers), huntsPlayer
//   avoid [[types, range, speed]]; tempt [items]; aquatic (fish: swims, suffocates on land); swimmer (amphibious); flies; noclip;
//   hop [vy, push, delay]; burns (sunlight); fireImmune; waterHurts; noFall; undead; poisonImmune; kbRes; armor; drops; despawns
(function (VF) {
'use strict';
const B = VF.B, BL = VF.BLOCKS;
const id = s => s & 1023;
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const DAY_DESPAWN = new Set(['sizzler', 'spider']); // fade away in daylight (house rule; Mob.tick)
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const yawTo = (dx, dz) => Math.atan2(-dx, -dz); // forward = (-sin yaw, -cos yaw)
const E = () => VF.Effects;
const isPlayer = e => e instanceof VF.Player;
const living = e => e && (isPlayer(e) ? e.alive : (e.isMob && !e.deathTime && !e.dead && !e.def.cart && !e.def.boat)); // (railcarts and boats are not alive)

// ------------------------------------------------------------------ definitions
// drops: [item, min, max, cookedItem, chance, playerKillOnly]
const MOBS = {};
const MODELS = {};   // type -> st => [parts]
const HOOKS = {};    // type -> { init, tick, ai, idle, combat, findTarget, canTarget, hurt, attacked, onHit, die, interact, renderExtra, save }
function defineMob(name, d, model, hooks) {
  d.name = name;
  d.display = d.display || name.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ');
  d.kind = d.kind || (d.passive ? 'passive' : 'hostile');
  d.passive = d.kind === 'passive'; d.hostile = d.kind === 'hostile'; d.neutral = d.kind === 'neutral';
  d.cat = d.cat || (d.hostile ? 'monster' : 'creature');
  if (d.despawns === undefined) d.despawns = d.hostile || ['water_creature', 'water_ambient', 'ambient', 'underground_water'].includes(d.cat);
  d.drops = d.drops || []; d.tempt = d.tempt || []; d.follow = d.follow || 16;
  if (!d.attack) d.attack = d.damage ? 'melee' : 'none';
  if (d.hostile && d.huntsPlayer === undefined) d.huntsPlayer = true;
  MOBS[name] = d;
  if (model) MODELS[name] = model;
  if (hooks) HOOKS[name] = hooks;
  return d;
}
const ZOMBIE_TARGETS = ['villager', 'wandering_trader', 'iron_sentinel'];
defineMob('pig', { hp: 10, w: 0.9, h: 0.9, speed: 0.25, passive: true, panic: 1.25, tempt: ['carrot', 'potato', 'carrot_on_a_stick'], temptSpeed: 1.2, steer: 'carrot_on_a_stick', riderY: 0.3,
  drops: [['porkchop', 1, 3, 'cooked_porkchop']] });
defineMob('cow', { hp: 10, w: 0.9, h: 1.4, speed: 0.2, passive: true, panic: 2.0, tempt: ['wheat'], temptSpeed: 1.25, milk: true,
  drops: [['beef', 1, 3, 'cooked_beef'], ['leather', 0, 2]] });
defineMob('sheep', { hp: 8, w: 0.9, h: 1.3, speed: 0.23, passive: true, panic: 1.25, tempt: ['wheat'], temptSpeed: 1.1,
  drops: [['mutton', 1, 2, 'cooked_mutton']] });
defineMob('chicken', { hp: 4, w: 0.4, h: 0.7, speed: 0.25, passive: true, panic: 1.4, tempt: ['wheat_seeds'], temptSpeed: 1.0, noFall: true,
  drops: [['chicken', 1, 1, 'cooked_chicken'], ['feather', 0, 2]] });
defineMob('zombie', { hp: 20, w: 0.6, h: 1.95, speed: 0.23, armor: 2, damage: 3, follow: 35, burns: true, undead: true, babyChance: 0.05, babySpeed: 1.5,
  targets: ZOMBIE_TARGETS, zombie: true, drops: [['rotten_flesh', 0, 2]], rare: ['iron_ingot', 'carrot', 'potato'] });
defineMob('skeleton', { hp: 20, w: 0.6, h: 1.99, speed: 0.25, follow: 16, burns: true, undead: true, attack: 'bow',
  ranged: { range: 15, draw: 20, interval: 30, keep: [6, 11], strafe: true }, targets: ['iron_sentinel'], avoid: [[['wolf'], 6, 1.2]],
  drops: [['bone', 0, 2], ['arrow', 0, 2]], dropsBow: true });
defineMob('sizzler', { hp: 20, w: 0.6, h: 1.7, speed: 0.25, follow: 16, attack: 'sizzler', avoid: [[['cat', 'ocelot'], 6, 1.2]],
  drops: [['gunpowder', 0, 2]] });
defineMob('spider', { hp: 16, w: 1.4, h: 0.9, speed: 0.3, damage: 2, follow: 16, climbs: true, poisonImmune: true, targets: ['iron_sentinel'], lightNeutral: true,
  drops: [['string', 0, 2], ['spider_eye', 0, 1, null, 1 / 3, true]] });
const SHEEP_COLORS = [['white_wool', [1, 1, 1], 0.85], ['gray_wool', [0.42, 0.42, 0.44], 0.15]];
VF.SHEEP_COLORS = SHEEP_COLORS;

let UID = 0;
// ------------------------------------------------------------------ mob
class Mob extends VF.Entity {
  constructor(world, type, x, y, z, yaw, opts = {}) {
    const d = MOBS[type];
    super(world, x, y, z, d.w, d.h);
    this.type = type; this.def = d; this.isMob = true; this.uid = UID++;
    this.baseHp = d.hp; this.maxHp = d.hp; this.hp = d.hp; this.yaw = this.pyaw = yaw || 0; this.headYaw = this.yaw; this.headPitch = 0;
    this.effects = new Map(); this.absorb = 0;
    this.invul = 0; this.lastHurt = 0; this.hurtTime = 0; this.deathTime = 0; this.fire = 0;
    this.stepHeight = d.step !== undefined ? d.step : 0.6; this.jumpCd = 0; this.hopCd = 0;
    this.fwd = 0; this.side = 0; this.mod = 1; this.wantJump = false; this.vert = 0;
    this.limb = 0; this.limbAmt = 0; this.scale = 1; this.air = d.landAir || 300; this.bodyPitch = 0; this.growTicks = 0;
    this.goal = null; this.goal3 = null; this.goalTicks = 0; this.panic = 0; this.lookTicks = 0;
    this.target = null; this.attackCd = 0; this.seeTime = 0; this.draw = 0; this.strafeDir = 1; this.provoked = false; this.swingT = 0; this.anger = 0;
    this.fuse = 0; this.pfuse = 0; this.idle = 0; this.fleeFrom = null;
    this.persistent = !!opts.persistent; this.owned = false; this.sitting = false;
    if (type === 'sheep') { const r = Math.random(); this.color = r < SHEEP_COLORS[0][2] ? 0 : 1; this.sheared = false; this.eatTicks = 0; }
    if (type === 'chicken') this.eggTime = rnd(6000, 12000);
    this.baby = opts.baby !== undefined ? !!opts.baby : !!(d.babyChance && Math.random() < d.babyChance);
    const H = HOOKS[type];
    if (H && H.init) H.init(this, opts);
    this.applySize();
  }
  // bounding box / model scale from slime size and baby state
  applySize() {
    const s = (this.size || 1) * (this.baby ? 0.5 : 1);
    this.scale = s; this.w = this.def.w * s; this.h = this.def.h * s;
  }
  get eyeY() { return this.y + this.h * 0.85; }
  get speedAttr() { return (this.moveSpeed || this.def.speed) * (this.baby && this.def.babySpeed ? this.def.babySpeed : 1); }
  heal(v) { if (!this.deathTime) this.hp = Math.min(this.maxHp, this.hp + v); }
  hurtMagic(v, src) { return this.hurt(v, false, 0, 0, 0, src || 'magic'); }
  knockback(s, dx, dz) {
    s *= 1 - (this.def.kbRes || 0);
    const l = Math.hypot(dx, dz); if (l < 1e-4 || s <= 0) return;
    this.vx = this.vx / 2 + dx / l * s; this.vz = this.vz / 2 + dz / l * s;
    if (this.onGround) this.vy = Math.min(0.4, this.vy / 2 + s);
  }
  // amount, crit, knockback direction + strength, magic (damage source that ignores armor, or null), attacker entity, projectile hit?
  hurt(amount, crit, kbx, kbz, kb, magic, attacker, proj) {
    if (this.dead || this.deathTime || amount <= 0) return null;
    const d = this.def, H = HOOKS[this.type];
    if (d.fireImmune && (magic === 'fire' || magic === 'lava')) return null;
    if (H && H.hurt) { amount = H.hurt(this, amount, magic, attacker, proj); if (amount === null || amount <= 0) return null; }
    let applied, knock = true;
    if (this.invul > 10) {
      if (amount <= this.lastHurt) return null;
      applied = amount - this.lastHurt; this.lastHurt = amount; knock = false;
    } else { applied = amount; this.lastHurt = amount; this.invul = 20; this.hurtTime = 10; }
    const armor = (d.armor || 0) + (this.harmor && VF.ITEMS[this.harmor.id] ? VF.ITEMS[this.harmor.id].horseArmor || 0 : 0); // (horse armor)
    if (!magic && armor) applied = VF.Physics.applyArmor(applied, armor *Math.max(0, 1 - 0.15 * ((attacker && attacker.breachLevel) || 0)), 0); // Breach
    const red = E().absorb(this, E().resist(this, applied));
    this.hp -= red;
    if (this.hp > 0 && knock) VF.sfxMob(this, 'hurt');
    if (attacker && attacker !== this) this.onAttacked(attacker);
    if (knock && kb > 0) this.knockback(kb, kbx, kbz);
    if (E().has(this, 'infested') && this.ents && Math.random() < 0.1) infest(this, this.ents);
    if (this.hp <= 0) this.die(attacker);
    return red;
  }
  // retaliation: passive mobs panic, others target the attacker (neutral mobs also alert their group)
  onAttacked(a) {
    const d = this.def, H = HOOKS[this.type];
    this.lastAttacker = a;
    if (isPlayer(a) && a.creative) { if (d.passive) { this.panic = 100; this.goal = null; } return; }
    if ((this.owned || this.playerMade) && isPlayer(a)) return;
    if (H && H.attacked && H.attacked(this, a) === false) return;
    if (d.attack === 'none' || (d.passive && !d.retaliates)) { this.panic = 100; this.goal = null; return; }
    if (a.isMob && a.type === this.type && d.hostile) return; // monsters ignore friendly fire from their own kind
    this.target = a; this.provoked = true; this.anger = rnd(400, 780);
    if (d.pack && this.ents) for (const o of this.ents.mobs) {
      if (o === this || !(d.pack === true ? o.type === this.type : d.pack.includes(o.type)) || o.target || o.owned !== this.owned) continue;
      if (this.dist(o) < 16) { o.target = a; o.provoked = true; o.anger = rnd(400, 780); }
    }
  }
  kill(attacker) { if (!this.deathTime) { this.invul = 0; this.hurt(1e9, false, 0, 0, 0, 'kill', attacker); } }
  die(attacker) {
    const H = HOOKS[this.type], ents = this.ents;
    this.hp = 0; this.deathTime = 1; this.fuse = 0;
    VF.sfxMob(this, 'death');
    if (ents) deathEffects(this, ents);
    E().clear(this);
    if (H && H.die && H.die(this, attacker, ents) === false) { this.dead = true; return; } // converted into another mob
    if (!ents) return;
    const byPlayer = isPlayer(attacker) || !!(attacker && attacker.owned);
    const drop = (name, n) => { if (n > 0 && VF.I[name] !== undefined) ents.spawnItem(this.x, this.y + this.h / 2, this.z, VF.makeStack(name, n)); };
    const plunder = isPlayer(attacker) ? VF.Ench.level(attacker.inv.held, 'plunder') : 0; // +0..level per drop, +1%/level rare drops
    if (byPlayer) ents.spawnXp(this.x, this.y + this.h / 2, this.z, mobXp(this));
    if (this.held) { ents.spawnItem(this.x, this.y + this.h / 2, this.z, this.held); this.held = null; }
    if (this.baby && this.def.passive) return; // baby animals drop nothing
    for (const [item, mn, mx, cooked, chance, playerOnly] of this.def.drops) {
      if (playerOnly && !byPlayer) continue;
      if (chance !== undefined && Math.random() > chance + 0.01 * plunder) continue;
      drop(cooked && this.fire > 0 ? cooked : item, rnd(mn, mx + (chance === undefined ? plunder : 0)));
    }
    if (this.type === 'sheep' && !this.sheared) drop(SHEEP_COLORS[this.color][0], 1);
    if (this.def.rare && byPlayer && Math.random() < 0.025 + 0.01 * plunder) drop(this.def.rare[rnd(0, this.def.rare.length - 1)], 1);
    if (this.def.dropsBow && byPlayer && Math.random() < 0.085 + 0.01 * plunder) {
      const st = VF.makeStack('bow'); st.damage = rnd(0, 300); ents.spawnItem(this.x, this.y + 1, this.z, st);
    }
    // a sizzler shot dead by a skeleton drops a music disc (the classic rules)
    if (this.type === 'sizzler' && attacker && attacker.isMob && ['skeleton', 'stray', 'bogbones'].includes(attacker.type)) {
      const discs = VF.ITEM_LIST.filter(d => d.disc); if (discs.length) drop(discs[rnd(0, discs.length - 1)].name, 1);
    }
  }

  // ---------------------------------------------------------------- per tick
  tick(em) {
    this.ents = em; // also set on spawn, so a mob killed before its first tick still drops loot
    this.savePrev(); this.pyaw = this.yaw; this.pheadYaw = this.headYaw; this.pfuse = this.fuse; this.pBodyPitch = this.bodyPitch; this.age++;
    if (this.deathTime) {
      if (!this.def.flies) this.vy -= 0.08;
      else this.vy -= 0.04;
      this.move(this.vx, this.vy, this.vz); this.vx *= 0.5; this.vz *= 0.5;
      if (++this.deathTime >= 20) { this.dead = true; em.puff(this.x, this.y + this.h / 2, this.z, 16, [0.9, 0.9, 0.9], this.w); }
      return;
    }
    if (this.invul > 0) this.invul--;
    if (this.hurtTime > 0) this.hurtTime--;
    if (this.attackCd > 0) this.attackCd--;
    if (this.jumpCd > 0) this.jumpCd--;
    if (this.hopCd > 0) this.hopCd--;
    if (this.swingT > 0) this.swingT--;
    if (this.anger > 0) this.anger--;
    E().tick(this, em);
    if (this.deathTime) return;
    const w = this.world, d = this.def, H = HOOKS[this.type];
    // classic ambient sound timer: chance grows each tick, then resets to -80
    if (Math.random() * 1000 < (this.ambT = (this.ambT || 0) + 1)) { this.ambT = -80; VF.sfxMob(this, 'amb'); }
    this.inWater = this.touches(s => id(s) === B.water);
    this.inLava = this.touches(s => id(s) === B.lava);
    // breathing: fish suffocate on land
    if (d.aquatic) {
      if (this.inWater) this.air = d.landAir || 300;
      else if (--this.air <= -20) { this.air = 0; this.hurt(2, false, 0, 0, 0, 'drown'); }
    }
    if (d.waterHurts && this.inWater) this.hurt(1, false, 0, 0, 0, 'drown');
    // fire, lava, sunlight
    const fireRes = d.fireImmune || E().has(this, 'fire_resistance');
    if (this.inLava) { if (!fireRes) this.hurt(4, false, 0, 0, 0, 'lava'); this.fire = 300; }
    else if (this.age % 10 === 0 && this.touches(s => id(s) === B.fire || id(s) === B.wraith_fire)) { if (!fireRes) this.hurt(this.touches(s => id(s) === B.wraith_fire) ? 2 : 1, false, 0, 0, 0, 'fire'); this.fire = Math.max(this.fire, 160); }
    if (this.onGround && !fireRes && this.age % 20 === 0 && id(w.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z))) === B.magma_block) this.hurt(1, false, 0, 0, 0, 'fire'); // magma block
    const wet = this.inWater || (this.fire > 0 || d.burns) && VF.Weather && VF.Weather.rainingAt(w, this.x, this.eyeY, this.z); // rain stops sunlight burning and puts fire out
    if (d.burns && VF.solarTime(w.time) < 12500 && !wet && (!w.weather || w.weather.rainLevel < 0.2) && Math.floor(this.eyeY) >= w.topY(Math.floor(this.x), Math.floor(this.z))) this.fire = Math.max(this.fire, 160);
    if (this.fire <= 0) this.burnCd = 0;
    if (this.fire > 0) {
      this.fire--;
      if (wet || d.fireImmune) this.fire = 0;
      else {
        // 1 damage a second while burning (a counter of its own: sunlight and fire blocks keep topping up this.fire, so
        // testing this.fire % 20 never came round and burning mobs took no damage)
        if ((this.burnCd = (this.burnCd || 0) - 1) <= 0) { this.burnCd = 20; if (!fireRes) this.hurt(1, false, 0, 0, 0, 'fire'); }
        if (this.age % 3 === 0) em.effectParticle(this.x + (Math.random() - 0.5) * this.w, this.y + Math.random() * this.h, this.z + (Math.random() - 0.5) * this.w, [1, 0.55 + Math.random() * 0.3, 0.1]);
      }
    }
    if (this.deathTime || this.dead) return;
    // babies grow up after 20 minutes (only animals; baby zombies stay small)
    if (this.baby && (d.passive || BREED[this.type]) && ++this.growTicks >= 24000) { this.baby = false; this.applySize(); }
    if (this.loveCd > 0) this.loveCd--;
    if (this.love > 0) { this.love--; if (this.age % 10 === 0) heart(em, this); if (!this.love) this.mate = null; }
    if (H && H.tick) H.tick(this, em);
    if (this.deathTime || this.dead) return;
    // AI decides fwd / side / vert / mod / wantJump / yaw
    this.fwd = 0; this.side = 0; this.mod = 1; this.wantJump = false; this.vert = 0;
    const R = this.rider;
    if (R && (R.vehicle !== this || !R.alive)) this.rider = null;
    if (this.cart) { // riding in a railcart (railcarts.js): it carries us
      const c = this.cart;
      if (c.dead || c.passenger !== this) this.cart = null;
      else {
        const o = c.def.seatOf ? c.def.seatOf(c) : [0, 0.25, 0]; // a boat seats its mob behind the player (boats.js)
        this.px = c.px + o[0]; this.py = c.py + o[1]; this.pz = c.pz + o[2]; this.x = c.x + o[0]; this.y = c.y + o[1]; this.z = c.z + o[2];
        this.vx = this.vy = this.vz = 0; this.fallDistance = 0; this.onGround = true;
        if (c.def.mount && d.kind === 'hostile') this.mountedAI(em, c); // a husk on a camel husk fights from the saddle
        return;
      }
    }
    this.ridden = false; // set by riddenTick while the rider steers (a pig without its carrot on a stick walks on its own)
    if (this.rider && !d.ownMove) this.riddenTick(em); else this.ai(em);
    if (this.deathTime || this.dead) return;
    if (this.hCol && this.onGround && this.fwd > 0 && !this.rider) this.wantJump = true;
    this.stepHeight = this.rider ? Math.max(1.0, d.step || 0) : (d.step !== undefined ? d.step : 0.6); // a ridden horse steps up full blocks
    this.travel();
    if (this.rider) this.positionRider();
    // limb animation
    const hs = Math.hypot(this.x - this.px, this.z - this.pz);
    this.limbAmt += (Math.min(1, hs * 4) - this.limbAmt) * 0.4; this.limb += hs * 4 * (d.limbRate || 1);
    if (d.hooves && this.onGround && hs > 0.02 && (this.clopD = (this.clopD || 0) + hs) > (hs > 0.35 ? 1.4 : 0.9)) {
      this.clopD = 0; VF.sfx('clop', this.x, this.y, this.z, hs > 0.35 ? 0.6 : 0.4, 0.9 + Math.random() * 0.2);
    }
    // head follows body unless looking at something
    if (this.lookTicks > 0) this.lookTicks--;
    else { this.headYaw += angDiff(this.headYaw, this.yaw) * 0.3; this.headPitch *= 0.8; }
    if (Math.abs(angDiff(this.yaw, this.headYaw)) > 1.2) this.yaw += angDiff(this.yaw, this.headYaw) - Math.sign(angDiff(this.yaw, this.headYaw)) * 1.2;
    // fall damage / void / despawn (water is re-checked after moving, like the player)
    if (this.fallDistance > 0 && this.touches(s => id(s) === B.water)) { this.fallDistance = 0; this.jumpY = undefined; }
    if (d.flies || d.noclip) this.fallDistance = 0;
    if (this.onGround) {
      const safe = 3 + E().level(this, 'jump_boost') + (d.safeFall || 0);
      if (this.jumpY !== undefined) { // landing from a horse jump: hurt only 3+ blocks below where it jumped
        const drop = this.jumpY - this.y - E().level(this, 'jump_boost'); this.jumpY = undefined;
        if (drop >= 3 && !d.noFall) this.hurt(Math.floor(drop - 2), false, 0, 0, 0, 'fall');
      } else if (this.fallDistance > safe && !d.noFall) this.hurt(Math.ceil(this.fallDistance - safe), false, 0, 0, 0, 'fall');
      this.fallDistance = 0;
    }
    if (this.inWater) this.fallDistance = 0;
    if (this.y < -128) this.hurt(4, false, 0, 0, 0, 'void');
    if (d.despawns && !this.persistent && !this.owned && !this.held && em.player) {
      const P = em.player, dd = Math.hypot(this.x - P.x, this.y - P.y, this.z - P.z);
      this.idle = dd < 32 ? 0 : this.idle + 1;
      if (dd > 128 || (this.idle > 600 && Math.random() < 1 / 800)) this.dead = true;
      // house rule: sizzlers and spiders standing in daylight (dimmed sky light reaching them above 7, the level that stops
      // monsters spawning) fade away in a puff, on average about 15 s after the sun reaches them. Not while a sizzler is
      // fusing, nor a spider carrying a rider (jockeys); spiders in caves and sizzlers in the shade stay.
      if (DAY_DESPAWN.has(this.type) && this.age % 20 === 0 && !this.dead && !this.fuse && !this.passenger && !this.rider && !this.cart && Math.random() < 1 / 15) {
        const w = this.world, x = Math.floor(this.x), y = Math.floor(this.y + 0.5), z = Math.floor(this.z), dark = spawnDarken(w);
        if (dark < 15 && skyLightAt(w, x, y, z, 7 + dark) - dark > 7) { this.dead = true; em.puff(this.x, this.y + this.h / 2, this.z, 16, [0.9, 0.9, 0.9], this.w); }
      }
    }
  }

  // physics like the classic rules; input is (fwd, side) scaled by speed = attribute x modifier
  travel() {
    const d = this.def, L = E().level.bind(null, this);
    if (d.ownMove) return; // railcarts move in their own tick hook (railcarts.js)
    if (d.selfMove) { this.x += this.vx; this.y += this.vy; this.z += this.vz; this.onGround = false; this.hCol = false; return; } // the AI sets the velocity (starreach.js)
    const fx = (1 + 0.2 * L('speed')) * Math.max(0, 1 - 0.15 * L('slowness'));
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    // 3D movers: flyers, phasing hexlings, swimmers in water. Velocity eases toward the wanted direction.
    const swim = this.inWater && (d.aquatic || d.swimmer);
    if (d.noclip || (d.flies && !this.perched) || swim) {
      const sp = (swim ? (d.swimSpeed || 0.1) : (d.flySpeed || 0.1)) * this.mod * fx;
      const tx = (-sn * this.fwd + cs * this.side) * sp, tz = (-cs * this.fwd - sn * this.side) * sp, ty = this.vert * sp;
      const k = swim ? 0.1 : (d.flyAccel || 0.15);
      this.vx += (tx - this.vx) * k; this.vz += (tz - this.vz) * k; this.vy += (ty - this.vy) * k;
      if (swim && !this.fwd && !this.vert) this.vy -= 0.004;
      if (d.noclip) { this.x += this.vx; this.y += this.vy; this.z += this.vz; this.onGround = false; this.hCol = false; }
      else { this.move(this.vx, this.vy, this.vz); if (swim && this.hCol && this.fwd > 0) this.vy = Math.max(this.vy, 0.06); }
      return;
    }
    const s = this.speedAttr * this.mod * fx;
    // the classic rules: an AI mob's input is its speed (so speed counts twice); a ridden mob's input is the rider's keys (0..1).
    // d.aiInput replaces the AI input for mobs that should move faster on their own (horses: faster than a walking player).
    const inS = this.ridden ? 1 : (d.aiInput || s), f = this.fwd * inS, st = this.side * inS;
    const moveRel = acc => { this.vx += (-sn * f + cs * st) * acc; this.vz += (-cs * f - sn * st) * acc; };
    if (this.inWater || this.inLava) {
      moveRel(0.02);
      const top = id(this.world.getBlock(Math.floor(this.x), Math.floor(this.y + this.h * 0.6), Math.floor(this.z)));
      if (VF.FLUID[top] && !d.sinks) this.vy += 0.04; // float (the classic rules)
      this.move(this.vx, this.vy, this.vz);
      const dmp = this.inLava ? 0.5 : 0.8;
      this.vx *= dmp; this.vy *= dmp; this.vz *= dmp; this.vy -= 0.02;
      if (this.hCol && this.fwd > 0) this.vy = Math.max(this.vy, 0.2);
      return;
    }
    const under = id(this.world.getBlock(Math.floor(this.x), Math.floor(this.y - 0.5), Math.floor(this.z)));
    const slip = this.onGround ? (BL[under].slippery || 0.6) : 1;
    if (d.hop) { // rabbits, slimes, frogs: move only by jumping
      if (this.onGround) {
        if (this.fwd !== 0 && this.hopCd <= 0) {
          const [hv, push, delay] = d.hop;
          this.vy = hv; this.vx += -sn * push * this.fwd * this.mod; this.vz += -cs * push * this.fwd * this.mod;
          this.hopCd = typeof delay === 'number' ? delay : rnd(delay[0], delay[1]);
          if (this.target) this.hopCd = Math.ceil(this.hopCd / 3);
        }
      } else moveRel(0.02);
    } else moveRel(this.onGround ? s * 0.21600002 / (slip * slip * slip) : 0.02);
    if (this.wantJump && this.onGround && this.jumpCd === 0 && !d.hop) { this.vy = (d.jump || 0.42) + 0.1 * L('jump_boost'); this.jumpCd = 10; }
    if (d.climbs && this.hCol && (this.fwd !== 0 || this.target)) { this.vy = 0.2; this.fallDistance = 0; }
    this.move(this.vx, this.vy, this.vz);
    const lev = L('levitation');
    if (lev) { this.vy += (0.05 * lev - this.vy) * 0.2; this.fallDistance = 0; }
    else this.vy = (this.vy - (this.vy < 0 && E().has(this, 'slow_falling') ? 0.01 : 0.08)) * 0.98;
    if (d.flutter && !this.onGround && this.vy < 0) this.vy *= 0.6; // chickens, parrots on foot
    const fr = this.onGround ? slip * 0.91 : 0.91;
    this.vx *= fr; this.vz *= fr;
  }

  // ---------------------------------------------------------------- riding (the classic rules)
  // An untamed horse runs about and, now and then, either accepts the rider (chance temper/100) or bucks them off
  // (temper +5). A tamed horse without a saddle stands still; with a saddle it follows the rider's look and keys.
  // Jump: hold jump to charge (bar on the HUD), release to leap with jumpStr x power.
  riddenTick(em) {
    const P = this.rider, inp = P.rideInput || {};
    this.ridden = true;
    if (this.def.steer) { // pigs and striders (the classic rules): go where the rider looks while they hold the item on a stick, else wander on their own
      const it = VF.I[this.def.steer], inv = P.inv;
      if (!this.saddled || !inv || !((inv.held && inv.held.id === it) || (inv.offhand && inv.offhand.id === it))) { this.ridden = false; this.ai(em); return; }
      let bf = 1; const b = this.boost; // boost: 1 + 1.15 sin(pi t / total) over 140-980 ticks
      if (b) { if (++b.t > b.total) this.boost = null; else bf = 1 + 1.15 * Math.sin(b.t / b.total * Math.PI); }
      this.yaw = P.yaw; this.headYaw = P.yaw; this.headPitch = 0;
      this.fwd = 1; this.side = 0; this.mod = (this.def.steerMod ? this.def.steerMod(this) : 0.225) * bf; // classic ridden speed: movement speed x 0.225 (pig) x boost
      if (this.inWater) this.vy = Math.max(this.vy, 0.04);
      return;
    }
    if (!this.tamed) {
      this.fwd = 1; this.mod = 1.2;
      if (Math.random() < 0.08) this.yaw += (Math.random() - 0.5) * 1.6;
      if (this.onGround && Math.random() < 0.03) this.vy = 0.3;
      if (Math.random() < 1 / 50) {
        if (Math.floor(Math.random() * 100) < (this.temper || 0)) this.tame(P);
        else {
          this.temper = Math.min(100, (this.temper || 0) + 5);
          VF.sfxMob(this, 'hurt'); em.puff(this.x, this.y + this.h, this.z, 8, [0.6, 0.6, 0.6], 0.8, 0.1);
          P.dismount(true);
        }
      }
      return;
    }
    if (this.def.llama) { this.ridden = false; this.ai(em); return; } // the classic rules: a llama can't be steered; it walks where it likes
    if (!this.saddled) return;
    const RH = HOOKS[this.type]; if (RH && RH.ride) { RH.ride(this, P, inp, em); return; } // camels (mobtypes.js): sprint and dash
    this.yaw = P.yaw; this.headYaw = P.yaw; this.headPitch = 0;
    let f = inp.fwd || 0; if (f < 0) f *= 0.25;
    this.fwd = f; this.side = (inp.strafe || 0) * 0.5; this.mod = 1;
    if (this.inWater) { if (inp.jump) this.vy = Math.max(this.vy, 0.1); this.jumpCharge = 0; return; }
    if (inp.jump && this.jumpStr) this.jumpCharge = Math.min(40, (this.jumpCharge || 0) + 1);
    else if (this.jumpCharge > 0) {
      if (this.onGround) {
        const t = this.jumpCharge, scale = t < 10 ? t * 0.1 : 0.8 + 2 / (t - 9) * 0.1;
        const pw = scale >= 0.9 ? 1 : 0.4 + 0.4 * scale / 0.9;
        this.vy = this.jumpStr * pw + 0.1 * E().level(this, 'jump_boost');
        this.jumpY = this.y; // fall damage from this jump only counts the drop below the take-off height
        if (f > 0) { this.vx += -Math.sin(this.yaw) * 0.4 * pw; this.vz += -Math.cos(this.yaw) * 0.4 * pw; }
        VF.sfx('swim', this.x, this.y, this.z, 0.3, 0.6);
      }
      this.jumpCharge = 0;
    }
  }
  positionRider() {
    const P = this.rider, o = this.def.riderAt ? this.def.riderAt(this) : null; // riderAt: a seat off the centre (camel)
    if (o) { P.x = this.x + o[0]; P.y = this.y + o[1]; P.z = this.z + o[2]; }
    else { P.x = this.x; P.y = this.y + (this.def.riderY !== undefined ? this.def.riderY : this.h * 0.95 - 0.6); P.z = this.z; }
    P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.onGround = false;
  }
  tame(P) {
    this.tamed = true; this.persistent = true; this.temper = 100;
    for (let i = 0; i < 7; i++) heart(this.ents, this);
    VF.sfxMob(this, 'amb');
    if (P && P.events) P.events.push({ type: 'msg', text: 'The ' + this.def.display.toLowerCase() + ' trusts you now' + (this.saddled || this.def.llama ? '' : '. Put a saddle on it to ride it') });
  }

  // ---------------------------------------------------------------- AI helpers
  is3D() { const d = this.def; return d.noclip || (d.flies && !this.perched) || (this.inWater && (d.aquatic || d.swimmer)); }
  turnTo(target, max = 0.5) { this.yaw += clamp(angDiff(this.yaw, target), -max, max); }
  steer(tx, tz, mod) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < 0.4) return d;
    this.turnTo(yawTo(dx, dz)); this.fwd = 1; this.mod = mod;
    return d;
  }
  // steer in 3D when swimming / flying, otherwise on the ground
  moveTo(tx, ty, tz, mod) {
    const d = this.steer(tx, tz, mod);
    if (this.is3D()) {
      this.vert = clamp((ty - (this.y + this.h * 0.3)) * 0.7, -1, 1); this.mod = mod;
      if (d < 0.4) this.fwd = 0;
    }
    return Math.hypot(d, ty - this.y);
  }
  // walk to a point along an A* path (flyers, swimmers, climbers and close targets steer straight)
  pathTo(tx, ty, tz, mod) {
    const d = this.def, dd = Math.hypot(tx - this.x, tz - this.z);
    if (this.is3D() || d.climbs || d.noclip || !VF.Path || (dd < 2 && Math.abs(ty - this.y) < 1.5)) { this.path = null; return this.moveTo(tx, ty, tz, mod); }
    const gx = Math.floor(tx), gy = Math.floor(ty), gz = Math.floor(tz);
    let p = this.path;
    const moved = this.lastPX === undefined ? 1 : Math.hypot(this.x - this.lastPX, this.z - this.lastPZ);
    this.lastPX = this.x; this.lastPZ = this.z;
    this.stuckT = moved < 0.01 ? (this.stuckT || 0) + 1 : 0;
    const stale = !p || p.i >= p.nodes.length || Math.hypot(p.g[0] - gx, p.g[2] - gz) > 1.5 || Math.abs(p.g[1] - gy) > 1.5 || this.stuckT > 40 || this.age - p.t > 200;
    if (stale && VF.Path.budget > 0 && this.age >= (this.nextPath || 0)) {
      VF.Path.budget--;
      const nodes = VF.Path.find(this.world, this, tx, ty, tz);
      p = this.path = nodes ? { nodes, i: 0, g: [gx, gy, gz], t: this.age } : null;
      this.stuckT = 0; this.nextPath = this.age + (nodes ? 5 : 20);
    }
    if (!p || p.i >= p.nodes.length) return this.moveTo(tx, ty, tz, mod);
    let n = p.nodes[p.i];
    while (n && Math.hypot(n[0] + 0.5 - this.x, n[2] + 0.5 - this.z) < Math.max(0.35, this.w / 2) && Math.abs(n[1] - this.y) < 1.1) n = p.nodes[++p.i];
    if (!n) return this.moveTo(tx, ty, tz, mod);
    this.steer(n[0] + 0.5, n[2] + 0.5, mod);
    if (n[1] > this.y + 0.5 && this.onGround) this.wantJump = true;
    return dd;
  }
  lookAt(e) {
    const dx = e.x - this.x, dz = e.z - this.z, dy = (e.eyeY !== undefined ? e.eyeY : e.y) - this.eyeY;
    this.headYaw += clamp(angDiff(this.headYaw, yawTo(dx, dz)), -0.4, 0.4);
    this.headPitch = Math.atan2(dy, Math.hypot(dx, dz)); this.lookTicks = 5;
  }
  canSee(e) {
    const ex = this.x, ey = this.eyeY, ez = this.z, tx = e.x - ex, ty = (e.eyeY !== undefined ? e.eyeY : e.y + 0.5) - ey, tz = e.z - ez;
    const d = Math.hypot(tx, ty, tz); if (d < 1e-3) return true;
    const h = this.world.raycast(ex, ey, ez, tx / d, ty / d, tz / d, d);
    return !h || h.t >= d - 0.1 || !VF.SOLID[id(h.state)];
  }
  dist(e) { return Math.hypot(e.x - this.x, e.y - this.y, e.z - this.z); }
  // a cliff (4+ block drop) or water just ahead?
  dangerAhead() {
    const w = this.world, ax = Math.floor(this.x - Math.sin(this.yaw) * (this.w / 2 + 0.6)), az = Math.floor(this.z - Math.cos(this.yaw) * (this.w / 2 + 0.6));
    const y = Math.floor(this.y), d = this.def;
    for (let dy = 0; dy <= 4; dy++) {
      const s = id(w.getBlock(ax, y - dy, az));
      if (VF.FLUID[s]) return s === B.lava || ((dy > 0 || d.passive) && !d.swimmer && !d.aquatic);
      if (VF.SOLID[s]) return dy === 0 && VF.SOLID[id(w.getBlock(ax, y + 1, az))] && VF.SOLID[id(w.getBlock(ax, y + 2, az))]; // wall too high
    }
    return !d.noFall;
  }
  pickWander(r) {
    const w = this.world, home = this.home;
    for (let k = 0; k < 6; k++) {
      const cx = home && Math.hypot(this.x - home[0], this.z - home[2]) > 20 ? home[0] : this.x, cz = home && cx === home[0] ? home[2] : this.z;
      const x = Math.floor(cx + (Math.random() * 2 - 1) * r), z = Math.floor(cz + (Math.random() * 2 - 1) * r);
      if (!w.isReady(x, z)) continue;
      const top = w.topY(x, z);
      if (Math.abs(top - this.y) > 4 && !this.def.hostile) continue;
      if (VF.FLUID[id(w.getBlock(x, top, z))] && !this.def.swimmer) continue;
      this.goal = [x + 0.5, z + 0.5, top + 1]; this.goalTicks = 0; this.path = null; return;
    }
  }
  wander(chance, r, mod = 1) {
    if (!this.goal && Math.random() < chance) this.pickWander(r);
    if (this.goal) {
      const d = this.goal[2] !== undefined ? this.pathTo(this.goal[0], this.goal[2], this.goal[1], mod) : this.steer(this.goal[0], this.goal[1], mod);
      if (d < 1 || ++this.goalTicks > 200 || (this.onGround && this.dangerAhead())) { this.goal = null; this.fwd = 0; }
    }
  }
  // random 3D goal in water (swimmers) or air (flyers)
  wander3D(r, ry, mod, inWater) {
    const w = this.world;
    if (!this.goal3 || ++this.goalTicks > 160 || Math.hypot(this.goal3[0] - this.x, this.goal3[1] - this.y, this.goal3[2] - this.z) < 1) {
      this.goal3 = null;
      if (Math.random() < (inWater ? 0.2 : 0.3)) for (let k = 0; k < 6; k++) {
        const x = Math.floor(this.x + (Math.random() * 2 - 1) * r), y = Math.floor(this.y + (Math.random() * 2 - 1) * ry), z = Math.floor(this.z + (Math.random() * 2 - 1) * r);
        if (!w.isReady(x, z) || y < -63 || y > 318) continue;
        const b = id(w.getBlock(x, y, z));
        if (inWater ? b !== B.water : (VF.SOLID[b] || VF.FLUID[b])) continue;
        if (!inWater && this.def.maxAir && y > w.topY(x, z) + this.def.maxAir) continue;
        this.goal3 = [x + 0.5, y + 0.5, z + 0.5]; this.goalTicks = 0; break;
      }
    }
    if (this.goal3) this.moveTo(this.goal3[0], this.goal3[1], this.goal3[2], mod);
  }
  wanderStep() {
    const d = this.def;
    if (d.aquatic) {
      if (this.inWater) return this.wander3D(8, 3, d.wanderSpeed || 1, true);
      if (this.onGround && Math.random() < 0.1) { this.vy = 0.4; this.vx += (Math.random() - 0.5) * 0.2; this.vz += (Math.random() - 0.5) * 0.2; this.yaw += (Math.random() - 0.5) * 2; } // flop
      return;
    }
    if (d.swimmer && this.inWater) return this.wander3D(8, 3, d.wanderSpeed || 1, true);
    if (d.flies || d.noclip) return this.wander3D(d.wanderRange || 8, 4, d.wanderSpeed || 1, false);
    this.wander(d.wanderChance || 1 / 120, d.wanderRange || 10, d.wanderSpeed || 1);
  }
  // nearby entity this mob is afraid of: [entity, speed]
  findAvoid(em) {
    const d = this.def, P = em.player;
    for (const [types, range, speed] of d.avoid) {
      for (const t of types) {
        if (t === 'player') {
          if (P && P.alive && !P.creative && this.dist(P) < range && !this.trusting && !this.owned && !this.isTemptedBy(P)) return [P, speed, range];
          continue;
        }
        for (const e of em.list) if (e.isMob && e.type === t && !e.deathTime && this.dist(e) < range && (!d.avoidWild || !e.owned)) return [e, speed, range];
      }
    }
    return null;
  }
  fleeStep(from, speed) {
    if (!this.goal || this.goalTicks++ > 40 || Math.random() < 0.05) {
      const a = yawTo(this.x - from.x, this.z - from.z) + (Math.random() - 0.5) * 1.2;
      this.goal = [this.x - Math.sin(a) * 7, this.z - Math.cos(a) * 7]; this.goalTicks = 0;
    }
    this.moveTo(this.goal[0], this.y + (this.def.flies ? 1 : 0), this.goal[1], speed);
    if (this.onGround && this.dangerAhead()) { this.goal = null; this.fwd = 0; }
  }
  // ---------------------------------------------------------------- breeding (classic Animal: love mode 600 ticks, 5 minute cooldown)
  breedStep(em) {
    let mate = this.mate;
    if (!mate || mate.dead || mate.deathTime || !(mate.love > 0) || this.dist(mate) > 8) {
      mate = null; let bd = 8;
      for (const o of em.list) {
        if (o === this || !o.isMob || o.deathTime || o.dead || !(o.love > 0) || o.baby || !canMate(this, o)) continue;
        const dd = this.dist(o); if (dd < bd) { bd = dd; mate = o; }
      }
      this.mate = mate; this.breedT = 0;
    }
    if (!mate) return false;
    this.lookAt(mate); this.goal = null;
    const dd = this.dist(mate);
    if (dd > 1.5 + this.w / 2) this.pathTo(mate.x, mate.y, mate.z, 1.0);
    if (dd < 3 && ++this.breedT >= 60) {
      const type = this.type !== mate.type ? 'mule' : this.type;
      const b = em.spawnMob(type, (this.x + mate.x) / 2, Math.max(this.y, mate.y), (this.z + mate.z) / 2, Math.random() * TAU, { baby: true, persistent: true });
      if (b) {
        for (const k of ['variant', 'color']) if (this[k] !== undefined && type === this.type) b[k] = Math.random() < 0.5 ? this[k] : mate[k];
        if (this.owned || mate.owned) { b.owned = true; b.sitting = false; }
        if (this.trusting || mate.trusting) b.trusting = true;
        b.growTicks = 0;
        if (HOOKS[type] && HOOKS[type].bred) HOOKS[type].bred(b, this, mate);
        for (let i = 0; i < 7; i++) heart(em, b);
      }
      for (const m of [this, mate]) { m.love = 0; m.loveCd = 6000; m.breedT = 0; m.mate = null; }
      em.spawnXp(this.x, this.y + 0.5, this.z, 1 + Math.floor(Math.random() * 7)); // the classic rules: breeding gives 1-7 XP
    }
    return true;
  }
  // babies stay near an adult of their kind
  followParent(em) {
    let p = this.parent;
    if (!p || p.dead || p.deathTime || p.baby || this.dist(p) > 16 || (this.age + this.uid) % 40 === 0) {
      p = null; let bd = 8;
      for (const o of em.list) {
        if (o === this || !o.isMob || o.type !== this.type || o.baby || o.deathTime || o.dead) continue;
        const dd = this.dist(o); if (dd < bd) { bd = dd; p = o; }
      }
      this.parent = p;
    }
    if (!p || this.dist(p) < 3) return false;
    this.pathTo(p.x, p.y, p.z, 1.1);
    return true;
  }
  isTemptedBy(P) {
    const held = P && P.alive && P.inv.held;
    return !!(held && this.def.tempt.length && this.def.tempt.includes(VF.ITEMS[held.id].name));
  }
  tempted(P) {
    if (!this.isTemptedBy(P)) return false;
    const dist = this.dist(P);
    if (dist >= 10) return false;
    this.lookAt(P); this.goal = null;
    if (dist > 2.5) this.pathTo(P.x, P.y, P.z, this.def.temptSpeed || 1);
    return true;
  }
  idleLook(P) {
    if (!P || !P.alive) return;
    const d = this.dist(P);
    if (d < 6 && Math.random() < 0.02) this.lookTicks = 40;
    if (this.lookTicks > 0 && d < 8) this.lookAt(P);
  }
  // tamed pets follow the player (teleporting when far behind)
  followOwner(P) {
    if (!P || !P.alive) return false;
    const dist = this.dist(P), fl = this.def.flies;
    if (dist > 12 && (P.onGround || fl)) {
      for (let k = 0; k < 10; k++) {
        const x = Math.floor(P.x) + rnd(-3, 3), z = Math.floor(P.z) + rnd(-3, 3), y = Math.floor(P.y);
        if (Math.abs(x - P.x) < 2 && Math.abs(z - P.z) < 2) continue;
        if (!VF.SOLID[id(this.world.getBlock(x, y - 1, z))] || !spaceFree(this.world, x, y, z, this)) continue;
        this.x = x + 0.5; this.y = y; this.z = z + 0.5; this.vx = this.vy = this.vz = 0; this.savePrev(); this.goal = null; return true;
      }
    }
    if (dist > (fl ? 6 : 10)) this.following = true;
    if (this.following) {
      if (fl) this.moveTo(P.x, P.y + 1.5, P.z, 1.0); else this.pathTo(P.x, P.y, P.z, 1.0);
      if (dist < 2.5) this.following = false;
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- targeting
  canTarget(e) {
    const H = HOOKS[this.type];
    if (!living(e) || e === this) return false;
    if (isPlayer(e) && e.creative) return false;
    if (H && H.canTarget && !H.canTarget(this, e)) return false;
    return true;
  }
  wants(e) { // natural (unprovoked) target?
    const d = this.def;
    if (isPlayer(e)) return !!d.huntsPlayer && !this.owned && !this.playerMade;
    const list = this.owned && d.tameTargets ? d.tameTargets : d.targets;
    if (!list) return false;
    if (list.includes('@monster') && e.def.hostile && e.type !== 'sizzler' && !(e.owned)) return true;
    return list.includes(e.type) && !(e.owned && d.avoidWild);
  }
  findTarget(em) {
    const d = this.def, H = HOOKS[this.type], P = em.player;
    if (H && H.findTarget) return H.findTarget(this, em);
    let best = null, bd = Infinity;
    if (P && this.wants(P) && this.canTarget(P)) {
      let range = d.follow;
      if (E().has(P, 'invisibility')) range *= Math.max(0.07, P.inv.armor.filter(Boolean).length / 4);
      const dd = this.dist(P);
      if (dd < range) { best = P; bd = dd; }
    }
    if (d.targets || d.tameTargets) for (const e of em.list) {
      if (!e.isMob || e.deathTime || e === this || !this.wants(e) || !this.canTarget(e)) continue;
      const dd = this.dist(e);
      if (dd < Math.min(bd, d.follow)) { best = e; bd = dd; }
    }
    return best && this.canSee(best) ? best : null;
  }
  updateTarget(em) {
    const d = this.def, P = em.player;
    let T = this.target;
    if (T) {
      const far = this.dist(T) > d.follow * (this.anger > 0 ? 2 : 1.3);
      const gone = !living(T) || (isPlayer(T) && T.creative) || far || !this.canTarget(T);
      if (gone || (this.anger === 0 && !this.wants(T))) { this.target = T = null; this.provoked = false; }
    }
    if (!T && (this.age + this.uid) % 10 === 0) this.target = this.findTarget(em);
    if (this.target && this.target === P && this.owned) this.target = null;
  }

  // ---------------------------------------------------------------- behaviour
  ai(em) {
    const d = this.def, H = HOOKS[this.type], P = em.player;
    if (H && H.ai && H.ai(this, em)) return;
    if (this.sitting) { this.goal = null; this.target = null; this.idleLook(P); return; }
    if (this.ignited) { // lit with flint and steel: the fuse runs out wherever it is
      if (this.fuse === 0) VF.sfx('fuse', this.x, this.y + 1, this.z, 1);
      this.goal = null; if (++this.fuse >= 30) this.explode(em); return;
    }
    this.updateTarget(em);
    if (d.avoid && (this.age + this.uid) % 5 === 0) {
      const f = this.findAvoid(em);
      this.fleeFrom = f;
    }
    if (this.fleeFrom) {
      const [from, speed, range] = this.fleeFrom;
      if (!living(from) || this.dist(from) > range * 1.5) this.fleeFrom = null;
      else { this.fleeStep(from, speed); return; }
    }
    if (this.panic > 0) {
      this.panic--;
      if (!this.goal || Math.random() < 0.05) {
        const la = this.lastAttacker;
        const a = la ? yawTo(this.x - la.x, this.z - la.z) + (Math.random() - 0.5) * 1.5 : Math.random() * TAU; // away from the attacker
        this.goal = [this.x - Math.sin(a) * 6, this.z - Math.cos(a) * 6]; this.goalTicks = 0;
      }
      this.moveTo(this.goal[0], this.y + (this.is3D() ? (Math.random() - 0.5) * 4 : 0), this.goal[1], d.panic || 1.25);
      if (this.onGround && this.dangerAhead()) { this.goal = null; this.fwd = 0; }
      return;
    }
    const T = this.target;
    if (T) { this.combat(T, em); return; }
    this.seeTime = 0; this.draw = 0;
    if (this.love > 0 && !this.sitting && this.breedStep(em)) return;
    if (this.baby && BREED[this.type] && !this.owned && this.followParent(em)) return;
    if (this.owned && this.followOwner(P)) return;
    if (this.tempted(P)) return;
    if (H && H.idle && H.idle(this, em)) return;
    this.idleLook(P);
    this.wanderStep();
  }
  combat(T, em) {
    const d = this.def, H = HOOKS[this.type];
    const dist = this.dist(T), sees = this.canSee(T);
    this.seeTime = sees ? this.seeTime + 1 : 0;
    this.lookAt(T);
    if (H && H.combat && H.combat(this, T, em, dist, sees)) return;
    if (d.attack === 'sizzler') {
      if ((dist < 3 && sees) || this.ignited) { if (this.fuse === 0) VF.sfx('fuse', this.x, this.y + 1, this.z, 1); this.fuse = Math.min(30, this.fuse + 1); this.goal = null; if (this.fuse >= 30) { this.explode(em); return; } }
      else { this.fuse = Math.max(0, this.fuse - 1); if (dist > 7) this.fuse = 0; }
      if (!(dist < 3 && sees)) this.pathTo(T.x, T.y, T.z, 1.0);
      return;
    }
    if (d.ranged) return this.rangedCombat(T, em, dist, sees);
    if (d.attack === 'none') { this.target = null; return; }
    this.meleeCombat(T, em, dist, sees);
  }
  meleeCombat(T, em, dist, sees) {
    const d = this.def;
    if (this.is3D()) this.moveTo(T.x, T.y + (T.h || 1.8) * 0.4, T.z, d.chase || 1.0);
    else this.pathTo(T.x, T.y, T.z, d.chase || 1.0);
    const reach = (this.w * 2) ** 2 + (T.w || 0.6);
    const d2 = (T.x - this.x) ** 2 + (T.y - this.y) ** 2 + (T.z - this.z) ** 2;
    if (d2 <= reach && this.attackCd <= 0 && sees) this.meleeHit(T, em, this.attackDamage());
  }
  // riding a mount (camel husk): pick targets and hit what the mount has brought within reach (the classic rules: the reach box is the mount's)
  mountedAI(em, c) {
    this.updateTarget(em);
    const T = this.target; if (!T) return;
    const sees = this.canSee(T);
    this.seeTime = sees ? this.seeTime + 1 : 0; this.lookAt(T);
    const hd = Math.max(0, Math.hypot(T.x - c.x, T.z - c.z) - c.w / 2), dy = T.y - c.y;
    if (hd <= 1.6 + (T.w || 0.6) / 2 && dy > -1 && dy < c.h + 0.5 && this.attackCd <= 0 && sees) this.meleeHit(T, em, this.attackDamage());
  }
  attackDamage() { const H = HOOKS[this.type]; return H && H.damage ? H.damage(this) : this.def.damage; }
  meleeHit(T, em, dmg) {
    const d = this.def, H = HOOKS[this.type];
    this.attackCd = d.attackInterval || 20; this.swingT = 6;
    let ok;
    const kb = d.kb !== undefined ? d.kb : 0.4;
    if (isPlayer(T)) {
      T.lastAttackerName = d.display; T.lastAttacker = this; ok = T.hurt(dmg, 'mob');
      if (ok) { if (kb) T.knockback(kb, T.x - this.x, T.z - this.z); petsDefend(em, this); }
    } else ok = T.hurt(dmg, false, T.x - this.x, T.z - this.z, kb, null, this) !== null;
    if (ok) {
      if (d.onHit) for (const [n, t, amp] of d.onHit) E().add(T, n, t, amp);
      if (H && H.onHit) H.onHit(this, T, em);
    }
    return ok;
  }
  rangedCombat(T, em, dist, sees) {
    const d = this.def, R = d.ranged;
    if (dist <= R.range && this.seeTime >= 5) {
      this.turnTo(yawTo(T.x - this.x, T.z - this.z));
      if (R.strafe) { if (Math.random() < 0.03) this.strafeDir = -this.strafeDir; this.side = 0.5 * this.strafeDir; }
      this.fwd = dist < R.keep[0] ? -0.5 : dist > R.keep[1] ? 0.5 : 0; this.mod = 1;
      if (this.is3D()) this.vert = clamp((T.y + 2 - this.y) * 0.3, -1, 1);
      else if (this.onGround && this.dangerAhead() && this.fwd >= 0) this.fwd = 0;
    } else this.pathTo(T.x, T.y, T.z, d.chase || 1.0);
    if (sees && dist <= R.range) {
      if (this.attackCd <= 0 && ++this.draw >= R.draw) { this.rangedAttack(T, em); this.draw = 0; this.attackCd = R.interval; } // rest, then draw: one shot per interval + draw ticks
    } else this.draw = Math.max(0, this.draw - 1);
  }
  rangedAttack(T, em) {
    const d = this.def, H = HOOKS[this.type];
    if (H && H.ranged) return H.ranged(this, T, em);
    if (d.attack === 'bow' || d.attack === 'crossbow') return this.shoot(em, T, d.attack === 'crossbow' ? 1.9 : 1.6, d.arrowEffect);
    if (d.attack === 'snowball') return this.throwAt(em, T, 'snowball', 1.6, 12);
    if (d.attack === 'spit') return this.throwAt(em, T, 'spit', 1.5, 10);
    if (d.attack === 'wind') return this.throwAt(em, T, 'wind_charge', 0.7, 2, true);
  }
  shoot(em, T, speed = 1.6, effect) {
    const ex = this.x, ey = this.eyeY - 0.1, ez = this.z;
    const dx = T.x - ex, dz = T.z - ez, dy = T.y + (T.h || 1.8) * 0.33 - ey, hd = Math.hypot(dx, dz);
    let vx = dx, vy = dy + hd * 0.2, vz = dz; const l = Math.hypot(vx, vy, vz) || 1;
    const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.0075 * 6;
    vx = (vx / l + g()) * speed; vy = (vy / l + g()) * speed; vz = (vz / l + g()) * speed;
    em.spawnArrow(ex, ey, ez, vx, vy, vz, this, 2.2, false, false, effect);
    this.swingT = 6;
  }
  // thrown projectile aimed at T (arc compensates for gravity unless straight)
  throwAt(em, T, kind, speed, inacc, straight, opts) {
    const ex = this.x, ey = this.eyeY - 0.1, ez = this.z;
    const dx = T.x - ex, dz = T.z - ez, dy = T.y + (T.h || 1.8) * 0.5 - ey, hd = Math.hypot(dx, dz);
    let vx = dx, vy = dy + (straight ? 0 : hd * 0.2), vz = dz; const l = Math.hypot(vx, vy, vz) || 1;
    const g = () => (Math.random() - 0.5) * 0.0075 * inacc;
    vx = (vx / l + g()) * speed; vy = (vy / l + g()) * speed; vz = (vz / l + g()) * speed;
    em.spawnThrown(kind, ex, ey, ez, vx, vy, vz, this, opts);
    this.swingT = 6;
  }
  explode(em) {
    this.dead = true;
    VF.explode(this.world, em, this.x, this.y + this.h / 2, this.z, 3, this.world.rules.mobGriefing, this);
  }

  // ---------------------------------------------------------------- player interaction (right click). Returns true when something happened.
  interact(P, hd) {
    const d = this.def, H = HOOKS[this.type], name = hd && hd.name;
    if (H && H.interact) { const r = H.interact(this, P, hd); if (r !== undefined) return r; }
    if (this.type === 'sheep' && name === 'shears' && !this.sheared) {
      this.sheared = true;
      for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++)
        this.ents.spawnItem(this.x, this.y + 1, this.z, VF.makeStack(this.color ? 'gray_wool' : 'white_wool'), [(Math.random() - 0.5) * 0.2, 0.25, (Math.random() - 0.5) * 0.2]);
      P.damageHeld(1); VF.sfx('shear', this.x, this.y + 1, this.z); return true;
    }
    if (d.milk && name === 'bucket' && !this.baby) { giveHeld(P, 'milk_bucket'); VF.sfx('milk', this.x, this.y + 1, this.z); return true; }
    // taming (wolves: bone, cats: raw fish, parrots: seeds)
    if (d.tame && !this.owned && hd && d.tame.items.includes(name) && !this.target) {
      if (!P.creative) P.inv.consumeHeld();
      if (Math.random() < d.tame.chance) {
        this.owned = true; this.sitting = true; this.persistent = true; this.target = null; this.panic = 0; this.hp = this.maxHp;
        if (d.tame.onTame) d.tame.onTame(this);
        this.ents.puff(this.x, this.y + this.h, this.z, 7, [0.9, 0.2, 0.3], 0.6, 0.12);
      } else this.ents.puff(this.x, this.y + this.h, this.z, 7, [0.5, 0.5, 0.5], 0.6, 0.12);
      return true;
    }
    // breeding food: babies grow 10% faster, adults fall in love
    const bl = BREED[this.type];
    if (bl && hd && bl.includes(name) && (!BREED_OWNED.has(this.type) || this.owned) && (this.type !== 'ocelot' || this.trusting)
      && !(this.owned && hd.food && this.hp < this.maxHp)) {
      if (this.baby) {
        this.growTicks += Math.floor((24000 - this.growTicks) * 0.1);
        if (!P.creative) P.inv.consumeHeld();
        em_puff(this, [0.4, 0.9, 0.3]); return true;
      }
      if (!(this.love > 0) && !(this.loveCd > 0)) {
        this.love = 600; this.mate = null; this.breedT = 0;
        if (!P.creative) P.inv.consumeHeld();
        VF.sfx('eat', this.x, this.y + this.h, this.z, 0.6);
        return true;
      }
    }
    if (this.owned) {
      const food = hd && d.healItems && d.healItems.includes(name) && hd.food;
      if (food && this.hp < this.maxHp) { this.heal(hd.food[0]); if (!P.creative) P.inv.consumeHeld(); return true; }
      this.sitting = !this.sitting; this.goal = null; this.target = null; return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- rendering
  render(R, a) {
    const [x, y, z] = this.lerp(a), H = HOOKS[this.type];
    if (E().has(this, 'glowing') && R.glow) { const r = this.w / 2; R.glow.push([x - r, y, z - r, x + r, y + this.h, z + r]); }
    if (E().has(this, 'invisibility')) return;
    let [sky, blk] = VF.lightAt(this.world, x, y + this.h * 0.6, z);
    if (this.bright) { sky = 15; blk = 15; }
    const yaw = this.pyaw + angDiff(this.pyaw, this.yaw) * a;
    const hyaw = (this.pheadYaw === undefined ? this.headYaw : this.pheadYaw + angDiff(this.pheadYaw, this.headYaw) * a);
    const st = { mob: this, a, headRel: angDiff(yaw, hyaw), pitch: this.headPitch, limb: this.limb + a * this.limbAmt, amt: this.limbAmt, age: this.age + a };
    let parts = MODELS[this.type](st);
    const sere = this.world.dim === 'sere' && VF.Sere; // in the Sere every mob wears its Sere skin (sere.js)
    if (sere) parts = VF.Sere.mobParts(this, parts);
    // body transforms: sizzler swelling, death roll, fish flopping on land, bats hanging, body pitch
    let sxz = 1, sy = 1;
    if (this.type === 'sizzler') {
      const f = clamp((this.pfuse + (this.fuse - this.pfuse) * a) / 30, 0, 1);
      sxz = 1 + f * 0.4 * (1 + Math.sin(f * 100) * 0.05); sy = 1 + f * 0.1;
      if (f > 0 && Math.floor(f * 10) % 2 === 0) { sky = 15; blk = 15; }
    }
    let roll = this.deathTime ? Math.min(1, Math.sqrt(Math.max(0, (this.deathTime + a - 1) / 20 * 1.6))) * Math.PI / 2 : 0;
    if (!roll && this.def.aquatic && !this.inWater) roll = Math.PI / 2;
    const bp = (this.pBodyPitch === undefined ? this.bodyPitch : this.pBodyPitch + (this.bodyPitch - this.pBodyPitch) * a);
    const cy = Math.cos(yaw), sy2 = Math.sin(yaw), cd = Math.cos(roll), sd = Math.sin(roll), cbp = Math.cos(bp), sbp = Math.sin(bp);
    const sc = this.scale * (this.def.modelScale || 1) / 16, ch = this.h / 2, flip = !!this.hanging, hh = this.h;
    const shade = this.hurtTime > 0 || this.deathTime ? -1 : 1;
    for (const p of parts) {
      const [x0, y0, z0, x1, y1, z1] = p.box, pv = p.pivot || [0, 0, 0], r = p.rot || [0, 0, 0];
      const crx = Math.cos(r[0]), srx = Math.sin(r[0]), cry = Math.cos(r[1]), sry = Math.sin(r[1]), crz = Math.cos(r[2]), srz = Math.sin(r[2]);
      const xf = (px, py, pz) => {
        let X = px - pv[0], Y = py - pv[1], Z = pz - pv[2], t;
        t = X * crz - Y * srz; Y = X * srz + Y * crz; X = t;              // roll (Z)
        t = Y * crx - Z * srx; Z = Y * srx + Z * crx; Y = t;              // pitch (X)
        t = X * cry + Z * sry; Z = -X * sry + Z * cry; X = t;             // yaw (Y)
        X = (X + pv[0]) * sxz * sc; Y = (Y + pv[1]) * sy * sc; Z = (Z + pv[2]) * sxz * sc;
        if (flip) { X = -X; Y = hh - Y; }
        if (bp) { const yy = Y - ch; t = yy * cbp - Z * sbp; Z = yy * sbp + Z * cbp; Y = t + ch; }
        t = X * cd - Y * sd; Y = X * sd + Y * cd; X = t;                  // death: fall onto the side
        return [x + X * cy + Z * sy2, y + Y, z - X * sy2 + Z * cy];
      };
      R.boxXf(x0, y0, z0, x1, y1, z1, faceUV(sere ? VF.Sere.mobTex(p.tex) : p.tex), p.tint || null, p.bright ? 15 : sky, p.bright ? 15 : blk, xf, shade);
    }
    if (H && H.renderExtra) H.renderExtra(this, R, a, x, y, z, yaw, sky, blk);
  }

  // ---------------------------------------------------------------- save
  serialize() {
    const o = { type: this.type, x: this.x, y: this.y, z: this.z, yaw: this.yaw, hp: this.hp, fire: this.fire, absorb: this.absorb, effects: E().serialize(this) };
    for (const k of SAVE_KEYS) if (this[k] !== undefined && this[k] !== null && this[k] !== false) o[k] = this[k];
    return o;
  }
  static restore(world, o) {
    if (!MOBS[o.type]) return null;
    const m = new Mob(world, o.type, o.x, o.y, o.z, o.yaw, { size: o.size, baby: !!o.baby, variant: o.variant, restoring: true });
    for (const k of SAVE_KEYS) m[k] = o[k] !== undefined ? o[k] : (typeof m[k] === 'boolean' ? false : m[k]);
    for (const k of ['fire', 'absorb']) if (o[k] !== undefined) m[k] = o[k];
    m.applySize();
    if (m.size) { m.baseHp = m.maxHp = m.size * m.size; }
    if (HOOKS[o.type] && HOOKS[o.type].restore) HOOKS[o.type].restore(m, o);
    E().restore(m, o.effects);
    if (o.hp !== undefined) m.hp = Math.min(o.hp, m.maxHp);
    m.headYaw = m.yaw; return m;
  }
}
// breeding foods (the classic rules); wolves and cats must be tamed, ocelots trusting
const MEAT = ['porkchop', 'cooked_porkchop', 'beef', 'cooked_beef', 'mutton', 'cooked_mutton', 'chicken', 'cooked_chicken', 'rabbit', 'cooked_rabbit', 'rotten_flesh'];
const BREED = {
  pig: ['carrot', 'potato', 'beetroot'], cow: ['wheat'], fungal_cow: ['wheat'], sheep: ['wheat'], goat: ['wheat'],
  chicken: ['wheat_seeds', 'melon_seeds', 'pumpkin_seeds', 'beetroot_seeds'], rabbit: ['carrot', 'dandelion', 'golden_carrot'],
  wolf: MEAT, cat: ['cod', 'salmon'], ocelot: ['cod', 'salmon'], horse: ['golden_apple', 'golden_carrot'], donkey: ['golden_apple', 'golden_carrot'],
  llama: ['hay_block'], trader_llama: ['hay_block'], camel: ['cactus'], armadillo: ['spider_eye'], frog: ['slime_ball'], axolotl: ['tropical_fish'],
  turtle: ['seagrass'], panda: ['bamboo'], fox: ['sweet_berries', 'glow_berries'], polar_bear: [], snuffler: ['torchflower_seeds'],
  tuskbeast: ['scarlet_fungus'], strider: ['gloam_fungus'],
  bee: ['dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower', 'lily_of_the_valley', 'sunflower'],
};
const BREED_OWNED = new Set(['wolf', 'cat']);
function canMate(a, b) {
  if (a.type === b.type) return true;
  return (a.type === 'horse' && b.type === 'donkey') || (a.type === 'donkey' && b.type === 'horse');
}
function heart(em, m) { em.effectParticle(m.x + (Math.random() - 0.5) * m.w, m.y + m.h + Math.random() * 0.4, m.z + (Math.random() - 0.5) * m.w, [1, 0.25, 0.35]); }
function em_puff(m, c) { if (m.ents) m.ents.puff(m.x, m.y + m.h, m.z, 6, c, 0.6, 0.1); }
// per-mob state that is saved when present
const SAVE_KEYS = ['love', 'loveCd', 'color', 'sheared', 'eggTime', 'variant', 'baby', 'growTicks', 'size', 'owned', 'sitting', 'persistent', 'playerMade',
  'held', 'carried', 'home', 'convert', 'life', 'profession', 'trusting', 'pumpkin', 'scuteTime', 'despawnIn', 'hasStung', 'bag',
  'tamed', 'saddled', 'temper', 'moveSpeed', 'jumpStr', 'hpMax', 'harmor', 'hchest', 'hitems', 'hcarpet', 'strength',
  'trades', 'vxp', 'vlevel', 'jobSite', 'repMajor', 'repMinor', 'repTrade', 'repNeg', 'restocks', 'restockDay', 'lastRestock']; // villagers.js

// face textures: string (all faces) or { all, front (-z), back (+z), side, east (+x), west (-x), top, bottom }; null for a face = not drawn
const UVC = new Map();
function faceUV(tex) {
  let fn = UVC.get(tex);
  if (fn) return fn;
  const uv = n => n === null ? null : VF.Textures.uv(n);
  if (typeof tex === 'string') { const u = uv(tex); fn = () => u; }
  else {
    const g = k => tex[k] !== undefined ? tex[k] : tex.all, gs = k => tex[k] !== undefined ? tex[k] : g('side');
    const F = [uv(gs('east')), uv(gs('west')), uv(g('top')), uv(g('bottom')), uv(g('back')), uv(g('front'))];
    fn = f => F[f];
  }
  UVC.set(tex, fn);
  return fn;
}

// ------------------------------------------------------------------ model helpers (units: 1/16 block, origin at the feet, -z = front)
const part = (box, tex, pivot, rot, tint, bright) => ({ box, tex, pivot, rot, tint, bright });
function legs4(hx, zf, zb, w, h, tex, st, extra, tint) {
  const s = Math.cos(st.limb * 0.6662) * 1.4 * st.amt, out = [];
  for (const [cx, cz, sg] of [[-hx, zf, 1], [hx, zf, -1], [-hx, zb, -1], [hx, zb, 1]]) {
    out.push(part([cx - w / 2, 0, cz - w / 2, cx + w / 2, h, cz + w / 2], tex, [cx, h, cz], [s * sg, 0, 0], tint));
    if (extra) out.push(part([cx - w / 2 - 0.5, h / 2, cz - w / 2 - 0.5, cx + w / 2 + 0.5, h, cz + w / 2 + 0.5], extra.tex, [cx, h, cz], [s * sg, 0, 0], extra.tint));
  }
  return out;
}
const headRot = st => [st.pitch, st.headRel, 0];
// biped: legs, body, arms, head. o: legs, body, arms, head (textures), limbW, legX, armsForward, aimYaw, bow, held (item icon), tints
function humanoid(st, o) {
  const s = Math.cos(st.limb * 0.6662) * 1.4 * st.amt, m = st.mob, lw = o.limbW, lx = o.legX;
  const sway = Math.sin(st.age * 0.067) * 0.05, swing = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) * 0.6 : 0;
  const armRx = o.armsUp ? Math.PI - 0.3 + sway : o.armsForward ? Math.PI / 2 - swing + sway : -s * 0.8 + swing * 1.5;
  const lArm = o.armsUp ? armRx : o.armsForward ? armRx : s * 0.8;
  const p = [
    part([-lx - lw / 2, 0, -lw / 2, -lx + lw / 2, 12, lw / 2], o.legs, [-lx, 12, 0], [s, 0, 0], o.legTint),
    part([lx - lw / 2, 0, -lw / 2, lx + lw / 2, 12, lw / 2], o.legs, [lx, 12, 0], [-s, 0, 0], o.legTint),
    part([-4, 12, -2, 4, 24, 2], o.body, null, null, o.bodyTint),
    part([-4 - lw, 12, -lw / 2, -4, 24, lw / 2], o.arms, [-4 - lw / 2, 22, 0], [lArm, o.aimYaw ? 0.1 : 0, 0], o.armTint),
    part([4, 12, -lw / 2, 4 + lw, 24, lw / 2], o.arms, [4 + lw / 2, 22, 0], [armRx, o.aimYaw ? -0.1 : 0, 0], o.armTint),
    part([-4, 24, -4, 4, 32, 4], o.head, [0, 24, 0], headRot(st), o.headTint),
  ];
  if (o.bow) p.push(part([4 + lw / 2 - 0.5, 4, -8, 4 + lw / 2 + 0.5, 20, 8], heldTex(bowTile(m)), [4 + lw / 2, 22, 0], [armRx, o.aimYaw ? -0.1 : 0, 0]));
  if (o.held) p.push(part([4 + lw / 2 - 0.5, 4, -10, 4 + lw / 2 + 0.5, 16, 2], heldTex(o.held), [4 + lw / 2, 22, 0], [armRx, o.aimYaw ? -0.1 : 0, 0]));
  return p;
}
// the bow in a mob's hand: a flat tile (textures.js bowIcon) whose string comes back as the mob draws (m.draw of def.ranged.draw)
function bowTile(m) {
  const R = m.def && m.def.ranged, f = R && m.draw > 0 ? m.draw / R.draw : 0;
  return f <= 0 ? 'bow_held' : 'bow_held_pulling_' + Math.min(2, Math.floor(f * 3));
}
const HELD_TEX = {};
// flat item: only the +x face shows the icon. Entities are drawn without face culling, so that one face is seen from both
// sides; drawing the -x face too showed a second, mirrored copy crossing it through the icon's see-through pixels
const heldTex = icon => HELD_TEX[icon] || (HELD_TEX[icon] = { all: null, side: null, east: icon });

// ------------------------------------------------------------------ the core models
const T = {
  pigHead: { all: 'mob_pig_skin', front: 'mob_pig_face' }, cowHead: { all: 'mob_cow_hide', front: 'mob_cow_face' },
  sheepHead: { all: 'mob_sheep_skin', front: 'mob_sheep_face' }, sheepHeadWool: { all: 'mob_sheep_wool', front: null, bottom: null },
  chickenHead: { all: 'mob_chicken_body', front: 'mob_chicken_face' },
  zombieHead: { all: 'mob_zombie_hair', front: 'mob_zombie_face', bottom: 'mob_zombie_skin' }, skelHead: { all: 'mob_skeleton_bone', front: 'mob_skeleton_face' },
  sizzlerHead: { all: 'mob_sizzler_skin', front: 'mob_sizzler_face' }, sizzlerBody: { all: 'mob_sizzler_skin', front: 'mob_sizzler_belly' }, spiderHead: { all: 'mob_spider_body', front: 'mob_spider_face' },
  spiderBody: { all: 'mob_spider_body', top: 'mob_spider_back' },
};
// idle motion shared by the animals: a slow tail swish and an occasional ear flick (age in ticks)
const ph = m => m.ph !== undefined ? m.ph : (m.ph = Math.floor(Math.random() * 1000)); // per-mob animation phase
const swish = (st, amp = 0.35, rate = 0.11) => Math.sin(st.age * rate + ph(st.mob)) * amp;
const flick = st => { const t = (st.age + ph(st.mob) * 37) % 90; return t < 6 ? Math.sin(t / 6 * Math.PI) * 0.35 : 0; };
Object.assign(MODELS, {
  pig: st => {
    const hr = headRot(st), hp = [0, 12, -6], f = flick(st);
    return [
      ...legs4(3, -5, 6, 4, 6, 'mob_pig_leg', st),
      part([-5, 6, -8, 5, 14, 8], 'mob_pig_skin'),
      part([-4, 8, -14, 4, 16, -6], T.pigHead, hp, hr),
      part([-2.5, 9, -15.2, 2.5, 12.5, -14], 'mob_pig_snout', hp, hr),
      part([-4.6, 14.2, -11.5, -2, 16.6, -10.6], 'mob_pig_ear', hp, [hr[0] + 0.15, hr[1], 0]),                 // ears flop forward
      part([2, 14.2 + f, -11.5, 4.6, 16.6 + f, -10.6], 'mob_pig_ear', hp, [hr[0] + 0.15, hr[1], 0]),
      part([-0.5, 11, 8, 0.5, 12.5, 9.2], 'mob_pig_skin', [0, 12, 8], [0, swish(st, 0.6, 0.3), 0]),           // curly tail
      part([-0.5, 12, 8.6, 1.4, 13, 9.6], 'mob_pig_skin', [0, 12, 8], [0, swish(st, 0.6, 0.3), 0]),
      ...(st.mob.saddled ? [part([-5.5, 13.5, -4, 5.5, 14.5, 4], 'mob_saddle'), part([-5.6, 8, -0.5, -5.1, 13.5, 0.5], 'mob_saddle'), part([5.1, 8, -0.5, 5.6, 13.5, 0.5], 'mob_saddle')] : []),
    ];
  },
  cow: st => {
    const hr = headRot(st), hp = [0, 19, -9], f = flick(st);
    return [
      ...legs4(4, -6, 7, 4, 12, 'mob_cow_leg', st),
      part([-6, 12, -9, 6, 22, 9], 'mob_cow_hide'),
      st.mob.baby ? null : part([-2.5, 10.5, 2, 2.5, 12, 6.5], 'mob_cow_udder'),
      part([-4, 15, -15, 4, 23, -9], T.cowHead, hp, hr),
      part([-3, 15, -16.5, 3, 19, -15], 'mob_cow_muzzle', hp, hr),
      part([-5.5, 21, -13, -4, 24.5, -12], 'mob_cow_horn', hp, hr),
      part([4, 21, -13, 5.5, 24.5, -12], 'mob_cow_horn', hp, hr),
      part([-6.5, 19.5 + f, -12.5, -4, 21, -11.5], 'mob_cow_hide', hp, hr),                                    // ears
      part([4, 19.5, -12.5, 6.5, 21, -11.5], 'mob_cow_hide', hp, hr),
      part([-0.5, 12.5, 9, 0.5, 21.5, 10], 'mob_cow_hide', [0, 21.5, 9.5], [0.12, 0, swish(st)]),              // tail and tuft
      part([-1, 11, 8.8, 1, 13.5, 10.2], 'mob_cow_tuft', [0, 21.5, 9.5], [0.12, 0, swish(st)]),
    ].filter(Boolean);
  },
  sheep: st => {
    const m = st.mob, col = SHEEP_COLORS[m.color || 0][1], wool = !m.sheared;
    const eat = m.eatTicks > 0 ? -Math.min(1, Math.min(m.eatTicks, 40 - m.eatTicks) / 4) * 0.9 : 0;
    const hr = [eat || st.pitch, st.headRel, 0], dy = eat ? -4 : 0, hp = [0, 18, -6];
    const p = [
      ...legs4(3, -5, 6, 4, 12, 'mob_sheep_leg', st, wool ? { tex: 'mob_sheep_wool', tint: col } : null),
      wool ? part([-5.5, 10.5, -9.5, 5.5, 20, 9.5], 'mob_sheep_wool', null, null, col) : part([-4, 12, -8, 4, 18, 8], 'mob_sheep_skin'),
      part([-3, 15 + dy, -14, 3, 21 + dy, -6], T.sheepHead, hp, hr),
      part([-4.8, 18 + dy, -10.5, -3, 19.2 + dy, -9], 'mob_sheep_skin', hp, hr),                                   // ears stick out sideways
      part([3, 18 + dy, -10.5, 4.8, 19.2 + dy, -9], 'mob_sheep_skin', hp, hr),
      wool ? part([-1.8, 15, 9, 1.8, 19, 11], 'mob_sheep_wool', [0, 19, 9.5], [0.3, swish(st, 0.15), 0], col)  // stubby tail
           : part([-1, 15.5, 8, 1, 18, 9.5], 'mob_sheep_skin', [0, 18, 8.5], [0.3, swish(st, 0.15), 0]),
    ];
    if (wool) p.push(part([-3.6, 16.5 + dy, -12.5, 3.6, 21.6 + dy, -5.4], T.sheepHeadWool, hp, hr, col));
    return p;
  },
  chicken: st => {
    const s = Math.cos(st.limb * 0.6662) * 1.4 * st.amt, m = st.mob, hr = headRot(st), hp = [0, 10, -4];
    const flap = m.onGround ? 0 : (Math.sin(st.age * 1.3) + 1) * 0.6, peck = (st.age + ph(m) * 13) % 140 < 8 && m.onGround && st.amt < 0.1 ? 0.5 : 0;
    const h2 = [hr[0] + peck, hr[1], 0];
    return [
      part([-2, 0, -0.5, -1, 5, 0.5], 'mob_chicken_leg', [-1.5, 5, 0], [s, 0, 0]),
      part([1, 0, -0.5, 2, 5, 0.5], 'mob_chicken_leg', [1.5, 5, 0], [-s, 0, 0]),
      part([-2.6, 0, -2, -0.4, 0.5, 0.5], 'mob_chicken_leg', [-1.5, 5, 0], [s, 0, 0]),                           // toes
      part([0.4, 0, -2, 2.6, 0.5, 0.5], 'mob_chicken_leg', [1.5, 5, 0], [-s, 0, 0]),
      part([-3, 4, -4, 3, 10, 4], 'mob_chicken_body'),
      part([-4, 5, -3, -3, 9, 3], 'mob_chicken_body', [-3, 9, 0], [0, 0, -flap]),
      part([3, 5, -3, 4, 9, 3], 'mob_chicken_body', [3, 9, 0], [0, 0, flap]),
      part([-2, 7, 3, 2, 12, 5], 'mob_chicken_tail', [0, 8, 4], [-0.45 + swish(st, 0.08, 0.2), 0, 0]),          // tail feathers
      part([-2, 8, -6, 2, 14, -3], T.chickenHead, hp, h2),
      part([-2, 10, -8, 2, 12, -6], 'mob_chicken_beak', hp, h2),
      part([-1, 8, -7, 1, 10, -6], 'mob_chicken_wattle', hp, h2),
      part([-0.5, 14, -5.6, 0.5, 15.6, -3.4], 'mob_chicken_wattle', hp, h2),                                      // comb
    ];
  },
  zombie: st => humanoid(st, { legs: 'mob_zombie_pants', body: 'mob_zombie_shirt', arms: 'mob_zombie_skin', head: T.zombieHead, limbW: 4, legX: 2, armsForward: true }),
  skeleton: st => {
    const aim = st.mob.target && st.mob.seeTime > 0;
    return humanoid(st, { legs: 'mob_skeleton_bone', body: 'mob_skeleton_ribs', arms: 'mob_skeleton_bone', head: T.skelHead, limbW: 2, legX: 2, armsForward: aim, aimYaw: aim, bow: true });
  },
  // the Sizzler (redesigned 2026-12-20): a squat barrel on two thick clawed legs, stubby arms, a low one-eyed head and a
  // fuse wick that sparks on top (it whips about while the fuse burns)
  sizzler: st => {
    const m = st.mob, hr = headRot(st), sway = Math.sin(st.age * 0.05 + ph(m)) * 0.03, s = Math.cos(st.limb * 0.6662) * 1.2 * st.amt;
    const wick = Math.sin(st.age * (m.fuse > 0 ? 0.9 : 0.12) + ph(m)) * (m.fuse > 0 ? 0.4 : 0.1), bp = [0, 7, 0], br = [0, 0, sway];
    const wr = [hr[0] * 0.5 + wick, hr[1], sway * 2 + wick * 0.6];
    return [
      part([-4.5, 1, -1.5, -1.5, 8, 1.5], 'mob_sizzler_leg', [-3, 8, 0], [s, 0, 0]),                      // legs
      part([1.5, 1, -1.5, 4.5, 8, 1.5], 'mob_sizzler_leg', [3, 8, 0], [-s, 0, 0]),
      part([-5, 0, -4, -1, 1, 2], 'mob_sizzler_leg', [-3, 8, 0], [s, 0, 0]),                             // clawed feet
      part([1, 0, -4, 5, 1, 2], 'mob_sizzler_leg', [3, 8, 0], [-s, 0, 0]),
      part([-4, 7, -3.5, 4, 9, 3.5], 'mob_sizzler_skin', bp, br),                                       // barrel body
      part([-5, 9, -4.5, 5, 17, 4.5], T.sizzlerBody, bp, br),
      part([-4, 17, -3.5, 4, 19, 3.5], 'mob_sizzler_skin', bp, br),
      part([-6.5, 11, -1.5, -5, 15.5, 1.5], 'mob_sizzler_leg', [-5.5, 15.5, 0], [-s * 0.6, 0, 0.18]),    // stubby arms
      part([5, 11, -1.5, 6.5, 15.5, 1.5], 'mob_sizzler_leg', [5.5, 15.5, 0], [s * 0.6, 0, -0.18]),
      part([-3.5, 19, -3.5, 3.5, 24, 3.5], T.sizzlerHead, [0, 19, 0], [hr[0] * 0.5, hr[1], sway * 2]),   // one-eyed head
      part([-0.5, 24, -0.5, 0.5, 27, 0.5], 'mob_sizzler_fuse', [0, 24, 0], wr),                          // fuse wick + spark
      part([-1, 27, -1, 1, 28.5, 1], 'mob_sizzler_spark', [0, 24, 0], wr),
    ];
  },
  spider: st => spiderModel(st, T.spiderHead, T.spiderBody, 'mob_spider_leg', 'mob_spider_fang'),
});
function spiderModel(st, head, body, leg, fang) {
  const hr = headRot(st), bob = Math.sin(st.age * 0.08) * 0.25, bt = typeof body === 'string' ? body : body.all;
  const p = [
    part([-4, 4, -11, 4, 12, -3], head, [0, 8, -3], hr),
    part([-3, 5, -3, 3, 11, 3], bt),
    part([-5, 4 + bob, 3, 5, 12 + bob, 15], body, [0, 8, 3], [-0.08, 0, 0]),                                          // abdomen, breathing
  ];
  if (fang) { const g = Math.sin(st.age * 0.3) * 0.12; p.push(part([-2.5, 3.5, -12, -1, 6.5, -10.5], fang, [0, 8, -3], [hr[0], hr[1] + g, 0]), part([1, 3.5, -12, 2.5, 6.5, -10.5], fang, [0, 8, -3], [hr[0], hr[1] - g, 0])); }
  const ZP = [-2, -0.7, 0.7, 2], SPREAD = [0.785, 0.39, -0.39, -0.785], TILT = [0.785, 0.58, 0.58, 0.785];
  for (let i = 0; i < 4; i++) {
    const ph = st.limb * 0.6662 * 2 + [0, Math.PI, Math.PI / 2, Math.PI * 1.5][i];
    const wy = Math.sin(ph) * 0.4 * st.amt, wz = Math.abs(Math.cos(ph)) * 0.4 * st.amt;
    p.push(part([3, 8, ZP[i] - 1, 16, 10, ZP[i] + 1], leg, [3, 9, ZP[i]], [0, SPREAD[i] + wy, -TILT[i] + wz]));
    p.push(part([-16, 8, ZP[i] - 1, -3, 10, ZP[i] + 1], leg, [-3, 9, ZP[i]], [0, -SPREAD[i] - wy, TILT[i] - wz]));
  }
  return p;
}
MOBS.spider.limbRate = 0.6;

// core per-type behaviour (sheep grazing, chicken eggs, spiders in daylight)
Object.assign(HOOKS, {
  sizzler: { tick(m) { if (!m.target) m.fuse = Math.max(0, m.fuse - 1); } },
  chicken: { tick(m, em) { if (--m.eggTime <= 0 && !m.baby) { em.spawnItem(m.x, m.y + 0.3, m.z, VF.makeStack('egg')); m.eggTime = rnd(6000, 12000); } } },
  sheep: {
    ai(m) {
      if (m.eatTicks <= 0 || m.panic > 0) return false;
      m.eatTicks--;
      if (m.eatTicks === 4) {
        const w = m.world, bx = Math.floor(m.x), by = Math.floor(m.y) - 1, bz = Math.floor(m.z);
        const gb = id(w.getBlock(bx, by, bz));
        if ((gb === B.grass_block || gb === B.dusk_grass) && w.rules.mobGriefing) { w.setBlock(bx, by, bz, VF.state(gb === B.dusk_grass ? B.sere_soil : B.dirt)); m.sheared = false; }
        else if ((id(w.getBlock(bx, by + 1, bz)) === B.short_grass || id(w.getBlock(bx, by + 1, bz)) === B.dusk_tuft) && w.rules.mobGriefing) { w.setBlock(bx, by + 1, bz, 0); m.sheared = false; }
      }
      return true;
    },
    idle(m) {
      if (m.onGround && Math.random() < (m.sheared ? 1 / 50 : 1 / 1000)) {
        const b = id(m.world.getBlock(Math.floor(m.x), Math.floor(m.y) - 1, Math.floor(m.z)));
        if (b === B.grass_block || b === B.dusk_grass) { m.eatTicks = 40; m.goal = null; return true; }
      }
      return false;
    },
  },
  spider: {
    canTarget(m, e) { return !(isPlayer(e) && !m.provoked && m.world.lightAt(Math.floor(m.x), Math.floor(m.y + 0.5), Math.floor(m.z)) >= 12); },
    combat(m, T) {
      if (m.onGround && m.dist(T) > 2 && m.dist(T) < 4 && Math.random() < 0.1) {
        const dx = T.x - m.x, dz = T.z - m.z, l = Math.hypot(dx, dz) || 1;
        m.vx += dx / l * 0.4 * 0.8 + m.vx * 0.2; m.vz += dz / l * 0.4 * 0.8 + m.vz * 0.2; m.vy = 0.4;
      }
      return false;
    },
  },
});
MOBS.chicken.flutter = true;

// give the player an item that replaces one of the held stack (bucket -> milk bucket, bowl -> stew)
function giveHeld(P, name) {
  const st = VF.makeStack(name);
  if (P.creative) { P.inv.add(st); return; }
  if (P.inv.held.count === 1) P.inv.held = st;
  else { P.inv.consumeHeld(); if (P.inv.add(st)) P.ents.spawnItem(P.x, P.eyeY, P.z, st); }
}
// tamed pets attack whatever hurt the player, and whatever the player attacks
function petsDefend(em, attacker) { petTarget(em, attacker); }
function petTarget(em, e) {
  if (!living(e) || e.owned) return;
  for (const m of em.mobs) if (m.owned && !m.sitting && m.def.attack !== 'none' && m !== e && (e.type !== 'sizzler') && m.dist(e) < 24) { m.target = e; m.anger = 600; }
}

// status effects that act when an entity is hurt or dies (player or mob)
function infest(e, em) { for (let i = rnd(1, 2); i > 0; i--) em.spawnMob('silverfish', e.x + (Math.random() - 0.5), e.y + 0.2, e.z + (Math.random() - 0.5)); }
function deathEffects(e, em) {
  const w = e.world || em.world, x = e.x, y = e.y, z = e.z;
  if (E().has(e, 'oozing')) for (let i = 0; i < 2; i++) em.spawnMob('slime', x + (Math.random() - 0.5), y + 0.2, z + (Math.random() - 0.5), Math.random() * TAU, { size: 2 });
  if (E().has(e, 'weaving') && (isPlayer(e) || w.rules.mobGriefing)) {
    for (let i = rnd(2, 3), k = 0; i > 0 && k < 30; k++) {
      const bx = Math.floor(x) + rnd(-1, 1), by = Math.floor(y) + rnd(0, 1), bz = Math.floor(z) + rnd(-1, 1);
      if (!id(w.getBlock(bx, by, bz))) { w.setBlock(bx, by, bz, VF.state(B.cobweb)); i--; }
    }
  }
  if (E().has(e, 'wind_charged')) windBurst(w, em, x, y + 0.5, z, 3, 1.0, null);
}

// ------------------------------------------------------------------ arrows
class Arrow extends VF.Entity {
  constructor(world, x, y, z, vx, vy, vz, shooter, base, pickup, crit, effect) {
    super(world, x, y, z, 0.5, 0.5);
    Object.assign(this, { vx, vy, vz, shooter, base, pickup, crit, effect, stuck: null, stuckTicks: 0 });
    this.aimYaw = Math.atan2(vx, vz); this.aimPitch = Math.atan2(vy, Math.hypot(vx, vz));
  }
  bb() { return [this.x - 0.25, this.y - 0.25, this.z - 0.25, this.x + 0.25, this.y + 0.25, this.z + 0.25]; }
  tick(em) {
    this.savePrev(); this.age++;
    const w = this.world, P = em.player;
    if (this.stuck) {
      if (++this.stuckTicks > 1200) { this.dead = true; return; }
      if (!VF.SOLID[id(w.getBlock(...this.stuck))]) { this.stuck = null; this.vx = this.vy = this.vz = 0; return; }
      if (this.pickup && P && P.alive && Math.abs(P.x - this.x) < 1.2 && this.y > P.y - 0.5 && this.y < P.y + 2.3 && Math.abs(P.z - this.z) < 1.2) {
        const pick = this.potion ? Object.assign(VF.makeStack('tipped_arrow'), { potion: this.potion }) : VF.makeStack('arrow');
        if (P.creative || P.inv.add(pick) === 0) this.dead = true;
      }
      return;
    }
    const sp = Math.hypot(this.vx, this.vy, this.vz);
    if (sp < 1e-4) { this.vy -= 0.05; this.y += this.vy; return; }
    const dx = this.vx / sp, dy = this.vy / sp, dz = this.vz / sp;
    const bh = w.raycast(this.x, this.y, this.z, dx, dy, dz, sp);
    const tMax = bh && VF.SOLID[id(bh.state)] ? bh.t : sp;
    const best = hitScan(em, this, dx, dy, dz, tMax, 0.3);
    if (best) {
      let dmg = Math.ceil(sp * this.base);
      if (this.crit) dmg += rnd(0, Math.floor(dmg / 2) + 1);
      const e = best.e, name = this.shooter && this.shooter.def ? this.shooter.def.display : 'Player';
      let ok;
      this.hitSet = this.hitSet || new Set();
      if (this.hitSet.has(e)) ok = false; // a piercing arrow already went through this one
      else if (e === P) { P.lastAttackerName = name; P.hurtFrom = [this.x - this.vx * 2, this.z - this.vz * 2]; ok = P.hurt(dmg, 'arrow'); if (ok) { P.knockback(0.4, this.vx, this.vz); if (this.shooter && this.shooter.isMob) petsDefend(em, this.shooter); } }
      else ok = e.hurt(dmg, this.crit, this.vx, this.vz, 0.4, null, this.shooter, true) !== null;
      if (ok) {
        VF.sfx('arrow_hit', this.x, this.y, this.z, 0.8);
        if (this.effect) E().add(e, this.effect[0], this.effect[1], this.effect[2]);
        if (this.potion && VF.Brewing) VF.Brewing.arrowHit(e, this.potion, this.shooter, P); // tipped arrow (1/8 of the potion's time)
        if (this.punch) { const hl = Math.hypot(this.vx, this.vz) || 1; e.knockback(0, 0, 0); e.vx += this.vx / hl * this.punch * 0.6; e.vz += this.vz / hl * this.punch * 0.6; e.vy += 0.1; }
        if (this.fire > 0 && !(e.def && e.def.fireImmune)) e.fire = Math.max(e.fire || 0, 100);
        if (this.pierce > 0 && e !== P) { this.pierce--; this.hitSet.add(e); this.x += this.vx; this.y += this.vy; this.z += this.vz; return; }
        this.dead = true; return;
      }
      if (this.hitSet.has(e)) { this.x += this.vx; this.y += this.vy; this.z += this.vz; this.vy -= 0.05; return; }
      this.vx *= -0.1; this.vy *= -0.1; this.vz *= -0.1;
    } else if (tMax < sp) {
      this.x += dx * (tMax - 0.05); this.y += dy * (tMax - 0.05); this.z += dz * (tMax - 0.05);
      this.stuck = [bh.x, bh.y, bh.z]; this.vx = this.vy = this.vz = 0;
      VF.sfx('arrow_hit', this.x, this.y, this.z, 0.6);
      if (VF.Spark) VF.Spark.projectileHit(this.world, bh, this); // target blocks
      if (id(bh.state) === B.tnt && this.fire > 0) this.world.primeTnt(bh.x, bh.y, bh.z, 80, this.shooter);
      return;
    } else { this.x += this.vx; this.y += this.vy; this.z += this.vz; }
    const water = VF.FLUID[id(w.getBlock(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)))] === 1;
    const drag = water ? 0.6 : 0.99;
    this.vx *= drag; this.vy *= drag; this.vz *= drag; this.vy -= 0.05;
    this.aimYaw = Math.atan2(this.vx, this.vz); this.aimPitch = Math.atan2(this.vy, Math.hypot(this.vx, this.vz));
    if (this.crit && this.age % 2 === 0) em.effectParticle(this.x, this.y, this.z, [0.9, 0.9, 1]);
    if (this.fire > 0 && this.age % 2 === 0) em.effectParticle(this.x, this.y, this.z, [1, 0.55, 0.15]);
    if (this.effect && this.age % 3 === 0) em.effectParticle(this.x, this.y, this.z, VF.EFFECTS[this.effect[0]].color);
    if (this.potion && VF.Brewing && this.age % 3 === 0 && !this.stuck) em.effectParticle(this.x, this.y, this.z, VF.Brewing.colorOf(this.potion));
    if (this.age > 1200 || this.y < -128) this.dead = true;
  }
  render(R, a) {
    const [x, y, z] = this.lerp(a), [sky, blk] = VF.lightAt(this.world, x, y, z);
    const cy = Math.cos(this.aimYaw), sy = Math.sin(this.aimYaw), cp = Math.cos(this.aimPitch), sp = Math.sin(this.aimPitch);
    // local: shaft along +z; pitch up, then yaw toward velocity
    const xf = (px, py, pz) => { const Y = py * cp + pz * sp, Z = -py * sp + pz * cp; return [x + px * cy + Z * sy, y + Y, z - px * sy + Z * cy]; };
    const uv = VF.Textures.uv('mob_arrow');
    R.boxXf(-0.03, -0.03, -0.25, 0.03, 0.03, 0.25, () => uv, null, sky, blk, xf);
  }
}
// first living entity (player or mob) hit by a projectile moving along (dx,dy,dz) up to tMax; the shooter is ignored at first
function hitScan(em, proj, dx, dy, dz, tMax, g) {
  const P = em.player;
  let best = null;
  for (const e of [P, ...em.list]) {
    if (!e || e === proj || (e === proj.shooter && (proj.age < 5 || proj.ownerSafe))) continue;
    if (e === P ? (!P.alive) : (!e.isMob || e.deathTime || e.hidden)) continue; // (hidden: a burrowed dunemaw, sere_mobs.js)
    for (const [part, b] of e.hitBoxes ? e.hitBoxes() : [[null, e.bb()]]) { // the star dragon has several parts
      const h = VF.rayBox(proj.x - b[0] + g, proj.y - b[1] + g, proj.z - b[2] + g, dx, dy, dz, [0, 0, 0, b[3] - b[0] + 2 * g, b[4] - b[1] + 2 * g, b[5] - b[2] + 2 * g]);
      if (h && h[0] <= tMax && (!best || h[0] < best.t)) best = { e, t: h[0], part };
    }
  }
  if (best) best.e.hitPart = best.part;
  return best;
}

// experience a mob drops when a player (or tamed pet) kills it (classic values)
const XP_NONE = new Set(['villager', 'wandering_trader', 'iron_sentinel', 'snow_sentinel', 'bat', 'fetchling', 'tadpole']);
const XP_SPECIAL = { flamewisp: 10, guardian: 10, elder_guardian: 10, siegebeast: 20, conjurer: 10, gustling: 10, warpmite: 3, hexling: 3, deepwatcher: 5, barkstalker: 0 };
function mobXp(m) {
  const d = m.def, t = m.type;
  if (XP_NONE.has(t)) return 0;
  if (t === 'slime' || t === 'lava_slime') return m.size || 1;
  let v;
  if (d.xp !== undefined) v = d.xp;
  else if (XP_SPECIAL[t] !== undefined) v = XP_SPECIAL[t];
  else if (d.hostile) v = 5 + (m.held ? rnd(1, 3) : 0);
  else { if (m.baby) return 0; v = rnd(1, 3); }
  if (m.baby && d.hostile) v = Math.floor(v * 2.5);
  return v;
}

// ------------------------------------------------------------------ thrown things: snowball, egg, warp pearl, splash potion, llama spit, wind charge
const THROWN = {
  snowball: { grav: 0.03, icon: 'snowball' }, egg: { grav: 0.03, icon: 'egg' }, warp_pearl: { grav: 0.03, icon: 'warp_pearl' },
  potion: { grav: 0.05, icon: 'splash_potion' }, experience_bottle: { grav: 0.07, icon: 'experience_bottle' }, spit: { grav: 0.06 }, wind_charge: { grav: 0 }, seeker_eye: { grav: 0, icon: 'seeker_eye' },
}; // other files add kinds with { grav, drag, life, tick(t, em), impact(t, em, e, bh, hitLiving), render(t, R, x, y, z, a, sky, blk) } (cinder.js: fireballs)
class Thrown extends VF.Entity {
  constructor(world, kind, x, y, z, vx, vy, vz, shooter, opts = {}) {
    super(world, x, y, z, 0.25, 0.25);
    Object.assign(this, { kind, vx, vy, vz, shooter, opts, ownerSafe: kind === 'wind_charge' });
  }
  bb() { return [this.x - 0.125, this.y - 0.125, this.z - 0.125, this.x + 0.125, this.y + 0.125, this.z + 0.125]; }
  tick(em) {
    this.savePrev(); this.age++;
    if (this.kind === 'seeker_eye') return this.eyeTick(em);
    const w = this.world, sp = Math.hypot(this.vx, this.vy, this.vz);
    if (sp > 1e-5) {
      const dx = this.vx / sp, dy = this.vy / sp, dz = this.vz / sp;
      const bh = w.raycast(this.x, this.y, this.z, dx, dy, dz, sp);
      const tMax = bh && (VF.SOLID[id(bh.state)] || w.shapes(bh.x, bh.y, bh.z, false).length) ? bh.t : sp; // doors, fences, trapdoors stop it too
      const best = hitScan(em, this, dx, dy, dz, tMax, 0.15);
      if (best) { this.x += dx * best.t; this.y += dy * best.t; this.z += dz * best.t; this.impact(em, best.e); return; }
      if (tMax < sp) { this.x += dx * (tMax - 0.05); this.y += dy * (tMax - 0.05); this.z += dz * (tMax - 0.05); if (VF.Spark) VF.Spark.projectileHit(w, bh, this); this.impact(em, null, bh); return; }
    }
    this.x += this.vx; this.y += this.vy; this.z += this.vz;
    const water = VF.FLUID[id(w.getBlock(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)))] === 1;
    const TK = THROWN[this.kind], drag = TK.drag !== undefined ? TK.drag : this.kind === 'wind_charge' ? 1 : water ? 0.8 : 0.99;
    this.vx *= drag; this.vy *= drag; this.vz *= drag; this.vy -= TK.grav;
    if (this.kind === 'wind_charge' && this.age % 2 === 0) em.effectParticle(this.x, this.y, this.z, [0.85, 0.9, 1]);
    if (TK.tick) TK.tick(this, em);
    if (this.age > (TK.life || (this.kind === 'wind_charge' ? 100 : 1200)) || this.y < -128) this.dead = true;
  }
  // the classic rules: drifts toward the stronghold (at most 12 blocks out, rising 8), then drops (80%) or shatters
  eyeTick(em) {
    const [tx, ty, tz] = this.opts.target, dx = tx - this.x, dz = tz - this.z, g = Math.hypot(dx, dz), h = Math.atan2(dz, dx);
    let hs = Math.hypot(this.vx, this.vz); hs += 0.0025 * (g - hs);
    let vy = this.vy;
    if (g < 1) { hs *= 0.8; vy *= 0.8; }
    const k = this.y < ty ? 1 : -1;
    this.vx = Math.cos(h) * hs; this.vy = vy + (k - vy) * 0.015; this.vz = Math.sin(h) * hs;
    this.x += this.vx; this.y += this.vy; this.z += this.vz;
    em.effectParticle(this.x - this.vx * 0.25, this.y - this.vy * 0.25 - 0.1, this.z - this.vz * 0.25, [0.6, 0.25, 0.8]);
    if (this.age > 80) {
      this.dead = true;
      if (this.opts.survive) em.spawnItem(this.x, this.y, this.z, VF.makeStack('seeker_eye'), [0, 0, 0]);
      else { em.puff(this.x, this.y, this.z, 12, [0.4, 0.75, 0.55], 0.5, 0.1); VF.sfx('glass_break', this.x, this.y, this.z, 0.8); }
    }
  }
  impact(em, e, bh) {
    this.dead = true;
    const P = em.player, s = this.shooter, k = this.kind;
    const hitLiving = (dmg, src) => {
      if (!e) return;
      if (e === P) { P.lastAttackerName = s && s.def ? s.def.display : 'Player'; P.hurtFrom = [this.x - this.vx * 2, this.z - this.vz * 2]; if (dmg > 0 && !P.hurt(dmg, src) && P.isBlocking()) return false; P.knockback(0.4, this.vx, this.vz); }
      else { if (dmg > 0) e.hurt(dmg, false, this.vx, this.vz, 0.4, null, s, true); else { e.knockback(0.4, this.vx, this.vz); e.hurtTime = 10; if (s) e.onAttacked(s); } }
    };
    if (k === 'snowball') { hitLiving(e && e.def && e.def.snowballHurts ? 3 : 0, 'mob'); em.puff(this.x, this.y, this.z, 6, [1, 1, 1], 0.3, 0.08); }
    else if (k === 'egg') {
      hitLiving(0); em.puff(this.x, this.y, this.z, 6, [0.95, 0.9, 0.75], 0.3, 0.08);
      if (Math.random() < 1 / 8) for (let i = Math.random() < 1 / 32 ? 4 : 1; i > 0; i--) em.spawnMob('chicken', this.x, this.y, this.z, Math.random() * TAU, { baby: true });
    } else if (k === 'warp_pearl') {
      hitLiving(0);
      if (s === P && P.alive) {
        let tx = this.x, ty = this.y, tz = this.z;
        if (bh && !e) { tx += bh.nx * 0.5; ty += bh.ny > 0 ? 0.01 : bh.ny < 0 ? -1.8 : 0; tz += bh.nz * 0.5; }
        if (P.sleeping) P.wakeUp();
        P.x = tx; P.y = ty; P.z = tz; P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.savePrev();
        P.lastAttackerName = 'Warp Pearl'; P.hurt(5, 'fall');
        if (Math.random() < 0.05) em.spawnMob('warpmite', tx, ty, tz, Math.random() * TAU);
      }
      em.puff(this.x, this.y, this.z, 16, [0.5, 0.2, 0.7], 0.8, 0.1);
    } else if (k === 'potion') splash(em, this.x, this.y, this.z, this.opts.effect, s);
    else if (k === 'spit') { hitLiving(1, 'mob'); em.puff(this.x, this.y, this.z, 5, [0.95, 0.95, 0.9], 0.3, 0.08); }
    else if (k === 'experience_bottle') { // the classic rules: 3-11 XP
      em.puff(this.x, this.y, this.z, 20, [0.4, 0.55, 1], 1.2, 0.1); VF.sfx('glass_break', this.x, this.y, this.z, 0.8);
      em.spawnXp(this.x, this.y + 0.1, this.z, 3 + Math.floor(Math.random() * 5) + Math.floor(Math.random() * 5));
    }
    else if (k === 'wind_charge') { // gustling charges, and the player's / a dispenser's (the classic rules: stronger push, flips doors and switches)
      hitLiving(1, 'mob');
      const own = !s || s === P;
      windBurst(this.world, em, this.x, this.y, this.z, 2.5, own ? 1.5 : 1.1, null, true);
      VF.sfx('wind_burst', this.x, this.y, this.z, 0.9);
    }
    else if (THROWN[k].impact) THROWN[k].impact(this, em, e, bh, hitLiving);
  }
  render(R, a) {
    const [x, y, z] = this.lerp(a), [sky, blk] = VF.lightAt(this.world, x, y, z), k = this.kind;
    if (THROWN[k].render) return THROWN[k].render(this, R, x, y, z, a, sky, blk);
    if (k === 'spit' || k === 'wind_charge') {
      const r = k === 'spit' ? 0.08 : 0.16, uv = VF.Textures.uv(k === 'spit' ? 'mob_spit' : 'mob_gustling_wind'), t = (this.age + a) * 0.4;
      const c = Math.cos(t), s = Math.sin(t);
      R.boxXf(-r, -r, -r, r, r, r, () => uv, null, 15, 15, (px, py, pz) => [x + px * c + pz * s, y + py, z - px * s + pz * c]);
      return;
    }
    const tint = k === 'potion' && this.opts.effect ? VF.EFFECTS[this.opts.effect[0]].color : [1, 1, 1];
    R.sprite3D(THROWN[k].icon, x, y - 0.12, z, 0.25, Math.atan2(R.cam.x - x, R.cam.z - z) + Math.PI / 2, tint, sky, blk);
  }
}
// splash potion: everything within 4 blocks gets the effect, weaker further away (instant effects scale their amount)
function splash(em, x, y, z, eff, source) {
  if (!eff) return;
  const [name, ticks, amp] = eff, def = VF.EFFECTS[name], P = em.player;
  em.puff(x, y, z, 30, def.color, 2.5, 0.12);
  for (const e of [P, ...em.list]) {
    if (!living(e)) continue;
    const d = Math.hypot(e.x - x, e.y + (e.h || 1.8) / 2 - y, e.z - z);
    if (d > 4) continue;
    const f = e === source && source && source.isMob ? 1 : 1 - d / 4;
    if (def.instant) {
      const undead = e.def && e.def.undead, p2 = 2 ** amp;
      const harm = (name === 'instant_damage') !== !!undead;
      if (harm) { if (e === P) { P.lastAttackerName = source && source.def ? source.def.display : 'Potion'; P.hurt(Math.floor(6 * p2 * f + 0.5), 'magic'); } else e.hurt(Math.floor(6 * p2 * f + 0.5), false, 0, 0, 0, 'magic', source); }
      else e.heal(Math.floor(4 * p2 * f + 0.5));
    } else {
      const t = Math.floor(ticks * f + 0.5);
      if (t > 20) E().add(e, name, t, amp);
    }
  }
}
// wind charge burst: pushes everything (and the player) away and up; no block damage
function windBurst(world, em, x, y, z, radius, power, source, blocks) {
  const P = em.player;
  if (blocks) windBlocks(world, em, x, y, z);
  em.puff(x, y, z, 24, [0.85, 0.9, 1], radius, 0.15);
  for (const e of [P, ...em.list]) {
    if (!e || e === source || (e === P && !P.alive) || (e !== P && !e.isMob && !(e instanceof VF.ItemEntity))) continue;
    const dx = e.x - x, dy = (e.y + (e.h || 0.5) / 2) - y, dz = e.z - z, d = Math.hypot(dx, dy, dz);
    if (d > radius) continue;
    const f = (1 - d / radius) * power, l = d || 1;
    e.vx += dx / l * f; e.vz += dz / l * f; e.vy += Math.max(0.3, dy / l) * f;
    if (e === P) P.fallDistance = 0;
  }
}

// a wind charge flips wooden doors, trapdoors, fence gates, levers and buttons within 1.5 blocks (the classic rules: what its blast rays touch)
function windBlocks(world, em, x, y, z) {
  const done = new Set(), P = em.player;
  for (let by = Math.floor(y - 1.5); by <= Math.floor(y + 1.5); by++) for (let bz = Math.floor(z - 1.5); bz <= Math.floor(z + 1.5); bz++) for (let bx = Math.floor(x - 1.5); bx <= Math.floor(x + 1.5); bx++) {
    if (Math.hypot(bx + 0.5 - x, by + 0.5 - y, bz + 0.5 - z) > 1.9) continue;
    const s = world.getBlock(bx, by, bz), d = BL[id(s)];
    if (!d || !id(s)) continue;
    if (d.door) {
      if (id(s) === B.iron_door) continue;
      const ly = ((s >>> 10) & 8) ? by - 1 : by, k = bx + ',' + ly + ',' + bz;
      if (done.has(k)) continue; done.add(k);
      const open = (world.getBlock(bx, ly, bz) >>> 10) & 4;
      if (world.toggleDoor(bx, ly, bz)) VF.sfx(open ? 'door_close' : 'door', bx + 0.5, ly + 1, bz + 0.5, 0.8);
    } else if (VF.Spark && (d.rs === 'trapdoor' || d.rs === 'gate' || d.rs === 'lever' || d.rs === 'button') && P) VF.Spark.use(world, bx, by, bz, P);
  }
}

// ------------------------------------------------------------------ conjurer fangs
class Fang extends VF.Entity {
  constructor(world, x, y, z, yaw, delay, owner) { super(world, x, y, z, 0.5, 0.8); this.yaw = yaw; this.warm = delay; this.owner = owner; this.bit = -1; }
  tick(em) {
    this.savePrev(); this.age++;
    if (this.warm-- > 0) return;
    if (this.bit < 0) {
      this.bit = 0;
      const P = em.player, b = [this.x - 0.4, this.y, this.z - 0.4, this.x + 0.4, this.y + 1.2, this.z + 0.4];
      for (const e of [P, ...em.list]) {
        if (!living(e) || e === this.owner || (e.def && e.def.illager)) continue;
        const o = e.bb();
        if (o[0] > b[3] || o[3] < b[0] || o[1] > b[4] || o[4] < b[1] || o[2] > b[5] || o[5] < b[2]) continue;
        if (e === P) { P.lastAttackerName = 'Conjurer'; P.hurt(6, 'magic'); } else e.hurt(6, false, 0, 0, 0, 'magic', this.owner);
      }
    }
    if (++this.bit > 22) this.dead = true;
  }
  render(R, a) {
    if (this.bit < 0) return;
    const [x, y, z] = this.lerp(a), [sky, blk] = VF.lightAt(this.world, x, y, z), t = (this.bit + a) / 22;
    const rise = Math.min(1, Math.sin(t * Math.PI) * 1.6), open = Math.max(0, 1 - Math.abs(t - 0.35) * 3) * 0.9;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), uv = VF.Textures.uv('mob_fang');
    for (const side of [-1, 1]) {
      const rot = side * open, cr = Math.cos(rot), sr = Math.sin(rot);
      R.boxXf(-0.25, 0, -0.06, 0.25, 0.75, 0.06, () => uv, null, sky, blk, (px, py, pz) => {
        // hinge at the bottom: each jaw tilts away from the middle as it opens
        const Y = py * cr - pz * sr, Z = py * sr + pz * cr + side * 0.12;
        return [x + px * c + Z * s, y - 0.8 + rise * 0.8 + Y, z - px * s + Z * c];
      });
    }
  }
}

// ------------------------------------------------------------------ explosions (classic ray algorithm)
const RES = new Float32Array(1024);
for (const b of BL) {
  RES[b.id] = b.fluid ? 100 : b.hardness < 0 ? 3600000 : (b.name === 'obsidian' || b.name === 'tearstone') ? 1200
    : (b.tool === 'pickaxe' && b.hardness >= 1.5 && !b.name.endsWith('_ore')) ? Math.max(6, b.hardness) : b.hardness;
}
function explode(world, em, x, y, z, power, griefing, source) {
  const hit = new Map();
  if (griefing) {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) for (let k = 0; k < 16; k++) {
      if (i && i < 15 && j && j < 15 && k && k < 15) continue;
      let dx = i / 15 * 2 - 1, dy = j / 15 * 2 - 1, dz = k / 15 * 2 - 1; const l = Math.hypot(dx, dy, dz);
      dx = dx / l * 0.3; dy = dy / l * 0.3; dz = dz / l * 0.3;
      let f = power * (0.7 + Math.random() * 0.6), px = x, py = y, pz = z;
      while (f > 0) {
        const bx = Math.floor(px), by = Math.floor(py), bz = Math.floor(pz), s = world.getBlock(bx, by, bz), b = id(s);
        if (b) f -= (RES[b] + 0.3) * 0.3;
        if (f > 0 && b && !VF.FLUID[b]) hit.set(bx + ',' + by + ',' + bz, [bx, by, bz]);
        px += dx; py += dy; pz += dz; f -= 0.22500001;
      }
    }
  }
  // damage + knockback for the player and mobs (explode.depth > 0 while this runs: star crystals hit by it just shatter)
  const P = em.player;
  explode.depth++;
  try { for (const e of [P, ...em.list]) {
    if (!e || e === source || (e !== P && (!e.isMob || e.deathTime)) || (e === P && !P.alive)) continue;
    const d = Math.hypot(e.x - x, e.y - y, e.z - z) / (power * 2);
    if (d > 1) continue;
    const b = e.bb(); let seen = 0, n = 0;
    for (let ix = 0; ix <= 2; ix++) for (let iy = 0; iy <= 2; iy++) for (let iz = 0; iz <= 2; iz++) {
      const sx = b[0] + (b[3] - b[0]) * ix / 2, sy = b[1] + (b[4] - b[1]) * iy / 2, sz = b[2] + (b[5] - b[2]) * iz / 2;
      const rx = x - sx, ry = y - sy, rz = z - sz, rl = Math.hypot(rx, ry, rz); n++;
      if (rl < 1e-3) { seen++; continue; }
      const h = world.raycast(sx, sy, sz, rx / rl, ry / rl, rz / rl, rl);
      if (!h || !VF.SOLID[id(h.state)]) seen++;
    }
    const impact = (1 - d) * seen / n;
    const dmg = Math.floor((impact * impact + impact) / 2 * 7 * power * 2 + 1);
    const ex = e.x - x, ey = (e.eyeY !== undefined ? e.eyeY : e.y) - y, ez = e.z - z, el = Math.hypot(ex, ey, ez) || 1;
    if (e === P) { P.lastAttackerName = source && source.def ? source.def.display : 'TNT'; P.hurtFrom = [x, z]; P.hurt(dmg, 'explosion'); }
    else e.hurt(dmg, false, 0, 0, 0, null, living(source) ? source : source && living(source.igniter) ? source.igniter : null);
    const kr = e.def ? 1 - (e.def.kbRes || 0) : 1 - Math.min(1, 0.15 * VF.Ench.armorMax(P.inv.armor, 'blast_protection')); // Blast Protection
    e.vx += ex / el * impact * kr; e.vy += ey / el * impact * kr; e.vz += ez / el * impact * kr;
  } } finally { explode.depth--; }
  // dropped items are destroyed; other primed TNT is pushed
  for (const e of em.list) {
    if (e === source || e.dead) continue;
    const d = Math.hypot(e.x - x, e.y - y, e.z - z) / (power * 2);
    if (d > 1) continue;
    if (e instanceof VF.ItemEntity) { if (griefing && !VF.ITEMS[e.stack.id].blastproof) e.dead = true; } // blastproof items (Starsteel) survive
    else if (e instanceof VF.PrimedTnt) {
      const ex = e.x - x, ey = e.y - y, ez = e.z - z, el = Math.hypot(ex, ey, ez) || 1, im = 1 - d;
      e.vx += ex / el * im; e.vy += ey / el * im; e.vz += ez / el * im;
    }
  }
  // blocks: removed; each drops with chance 1/power (as if mined with a pickaxe)
  const pick = VF.makeStack('blackforge_pickaxe');
  for (const [bx, by, bz] of hit.values()) {
    const s = world.getBlock(bx, by, bz); if (!id(s)) continue;
    if (id(s) === B.tnt) { world.primeTnt(bx, by, bz, 10 + Math.floor(Math.random() * 20), source); continue; }
    if (Math.random() < 1 / power) for (const st of world.getDrops(s, pick)) em.spawnItem(bx + 0.5, by + 0.5, bz + 0.5, st);
    world.breakBlock(bx, by, bz, null, { drops: false });
  }
  VF.sfx('explode', x, y, z, 1.5);
  em.puff(x, y, z, 50, [0.85, 0.85, 0.85], power * 1.2, 0.25);
  em.puff(x, y, z, 20, [1, 0.7, 0.3], power * 0.6, 0.2);
}

explode.depth = 0;

// ------------------------------------------------------------------ sentinels built by the player (carved pumpkin on top)
function tryBuildSentinel(world, em, x, y, z) {
  const at = (dx, dy, dz) => id(world.getBlock(x + dx, y + dy, z + dz));
  const clear = list => { for (const [dx, dy, dz] of list) { const s = world.getBlock(x + dx, y + dy, z + dz); world.setBlock(x + dx, y + dy, z + dz, 0); em.breakParticles(x + dx, y + dy, z + dz, s); } };
  if (at(0, -1, 0) === B.snow_block && at(0, -2, 0) === B.snow_block) {
    clear([[0, 0, 0], [0, -1, 0], [0, -2, 0]]);
    const m = em.spawnMob('snow_sentinel', x + 0.5, y - 2, z + 0.5, 0, { persistent: true }); if (m) m.playerMade = true;
    return true;
  }
  if (at(0, -1, 0) === B.iron_block && at(0, -2, 0) === B.iron_block) {
    for (const [ax, az] of [[1, 0], [0, 1]]) {
      if (at(ax, -1, az) !== B.iron_block || at(-ax, -1, -az) !== B.iron_block) continue;
      if (VF.SOLID[at(ax, -2, az)] || VF.SOLID[at(-ax, -2, -az)]) continue;
      clear([[0, 0, 0], [0, -1, 0], [0, -2, 0], [ax, -1, az], [-ax, -1, -az]]);
      const m = em.spawnMob('iron_sentinel', x + 0.5, y - 2, z + 0.5, 0, { persistent: true }); if (m) m.playerMade = true;
      return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ natural spawning (classic biome spawn lists, simplified)
// entries: [type, weight, minGroup, maxGroup]
const FARM = [['sheep', 12, 4, 4], ['pig', 10, 4, 4], ['chicken', 10, 4, 4], ['cow', 8, 4, 4]];
const TAIGA = [['wolf', 8, 4, 4], ['rabbit', 4, 2, 3], ['fox', 8, 2, 4]];
const CREATURE = {
  plains: [...FARM, ['horse', 20, 2, 6], ['donkey', 4, 1, 3]], // horses: more common than the classic rules (weight 5)
  meadow: [['donkey', 2, 1, 2], ['horse', 3, 2, 4], ['rabbit', 2, 2, 6], ['sheep', 2, 2, 4], ['bee', 2, 2, 3]],
  forest: [...FARM, ['wolf', 5, 4, 4]], flower_forest: [...FARM, ['rabbit', 4, 2, 3], ['bee', 3, 2, 3]], birch_forest: FARM, dark_forest: FARM,
  taiga: [...FARM, ...TAIGA], old_growth_taiga: [...FARM, ...TAIGA], snowy_taiga: TAIGA, grove: TAIGA,
  snowy_plains: [['rabbit', 10, 2, 3], ['polar_bear', 1, 1, 2]], desert: [['rabbit', 4, 2, 3]],
  savanna: [...FARM, ['horse', 10, 2, 6], ['donkey', 3, 1, 2], ['armadillo', 10, 2, 3], ['llama', 3, 4, 4]],
  jungle: [...FARM, ['parrot', 40, 1, 2], ['panda', 1, 1, 2], ['ocelot', 2, 1, 3]], sparse_jungle: [...FARM, ['parrot', 10, 1, 2], ['ocelot', 2, 1, 3]],
  swamp: [...FARM, ['frog', 10, 2, 5]], badlands: [['armadillo', 6, 1, 2]], highwind_hills: [...FARM, ['llama', 5, 4, 6]],
  snowy_slopes: [['rabbit', 4, 2, 3], ['goat', 5, 1, 3]], jagged_peaks: [['goat', 5, 1, 3]], frozen_peaks: [['goat', 5, 1, 3]],
  beach: [['turtle', 5, 2, 5]], frozen_ocean: [['polar_bear', 1, 1, 2]], deep_frozen_ocean: [['polar_bear', 1, 1, 2]],
};
const MON = [['spider', 100, 4, 4], ['zombie', 95, 4, 4], ['zombie_villager', 5, 1, 1], ['skeleton', 100, 4, 4], ['sizzler', 100, 4, 4],
  ['slime', 100, 4, 4], ['farwalker', 2, 1, 2], ['witch', 5, 1, 1]]; // farwalkers: rarer than the classic rules (weight 10, groups up to 4), night only
const swap = (list, from, to) => list.flatMap(e => e[0] === from ? to : [e]);
const OCEAN_MON = [...MON, ['drowned', 5, 1, 1]];
const MONSTER = {
  desert: [...swap(swap(MON, 'zombie', [['zombie', 19, 4, 4], ['husk', 80, 4, 4]]), 'zombie_villager', [['zombie_villager', 1, 1, 1]]), ['camel_husk', 8, 1, 1]], // camel husks come with a husk rider
  snowy_plains: swap(MON, 'skeleton', [['skeleton', 20, 4, 4], ['stray', 80, 4, 4]]),
  swamp: [...MON, ['bogbones', 50, 4, 4]],
  river: [...MON, ['drowned', 100, 1, 1]], frozen_river: [...MON, ['drowned', 100, 1, 1]],
};
for (const o of ['ocean', 'deep_ocean', 'warm_ocean', 'lukewarm_ocean', 'deep_lukewarm_ocean', 'cold_ocean', 'deep_cold_ocean', 'frozen_ocean', 'deep_frozen_ocean']) MONSTER[o] = OCEAN_MON;
const WATER = {
  ocean: [['squid', 1, 1, 4], ['dolphin', 1, 1, 2]], deep_ocean: [['squid', 1, 1, 4], ['dolphin', 1, 1, 2]],
  lukewarm_ocean: [['squid', 10, 1, 2], ['dolphin', 2, 1, 2]], deep_lukewarm_ocean: [['squid', 10, 1, 2], ['dolphin', 2, 1, 2]],
  warm_ocean: [['squid', 10, 1, 4], ['dolphin', 2, 1, 2]], cold_ocean: [['squid', 3, 1, 4]], deep_cold_ocean: [['squid', 3, 1, 4]],
  frozen_ocean: [['squid', 1, 1, 4]], deep_frozen_ocean: [['squid', 1, 1, 4]], river: [['squid', 2, 1, 4]],
};
const WATER_AMBIENT = {
  ocean: [['cod', 10, 3, 6]], deep_ocean: [['cod', 10, 3, 6]],
  cold_ocean: [['cod', 15, 3, 6], ['salmon', 15, 1, 5]], deep_cold_ocean: [['cod', 15, 3, 6], ['salmon', 15, 1, 5]],
  frozen_ocean: [['salmon', 15, 1, 5]], deep_frozen_ocean: [['salmon', 15, 1, 5]],
  lukewarm_ocean: [['cod', 15, 3, 6], ['pufferfish', 5, 1, 3], ['tropical_fish', 25, 8, 8]], deep_lukewarm_ocean: [['cod', 8, 3, 6], ['pufferfish', 5, 1, 3], ['tropical_fish', 25, 8, 8]],
  warm_ocean: [['pufferfish', 15, 1, 3], ['tropical_fish', 25, 8, 8]], river: [['salmon', 5, 1, 5]], frozen_river: [['salmon', 5, 1, 5]],
};
// the 2026-12-10 biomes (wildgen.js): classic lists where they differ, otherwise the parent biome's
Object.assign(CREATURE, {
  mushroom_fields: [['fungal_cow', 8, 4, 8]], cherry_grove: [['pig', 1, 1, 2], ['rabbit', 2, 2, 6], ['sheep', 2, 2, 4], ['bee', 2, 2, 3]],
  bamboo_jungle: [...FARM, ['parrot', 40, 1, 2], ['panda', 80, 1, 2], ['ocelot', 2, 1, 3]], mangrove_swamp: [['frog', 10, 2, 5]], ghostwood_garden: null,
});
Object.assign(MONSTER, { mushroom_fields: [], ghostwood_garden: [...MON.filter(e => e[0] !== 'zombie_villager')] });
for (const b of VF.BIOMES) if (b.parent) for (const T of [CREATURE, MONSTER, WATER, WATER_AMBIENT]) { const src = b.sereOf || b.parent; if (!(b.name in T) && T[src]) T[b.name] = T[src]; } // Sere biomes: their Frontier biome's lists
const pick = list => { let t = list.reduce((s, e) => s + e[1], 0) * Math.random(); for (const e of list) if ((t -= e[1]) < 0) return e; return list[0]; };
const biomeName = (w, x, z) => VF.BIOMES[w.biomeAt(x, z)].name;
function spaceFree(world, x, y, z, def, water) {
  const r = Math.ceil(def.w / 2 - 0.5), hh = Math.max(1, Math.ceil(def.h));
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) for (let dy = 0; dy < hh; dy++) {
    const b = id(world.getBlock(x + dx, y + dy, z + dz));
    if (water ? b !== B.water : (VF.SOLID[b] || VF.FLUID[b])) return false;
  }
  return true;
}
const SPAWN_ON = {};
const spawnOnSet = def => SPAWN_ON[def.name] || (SPAWN_ON[def.name] = new Set((def.spawnOn || ['grass_block']).map(n => B[n]).filter(v => v !== undefined).flatMap(b => VF.SERE_OF[b] >= 0 ? [b, VF.SERE_OF[b]] : [b]))); // and their Sere twins
function canSpawnAt(world, x, y, z, def) {
  if (!world.isReady(x, z)) return false;
  const below = id(world.getBlock(x, y - 1, z));
  if (!VF.OPAQUE[below] || below === B.bedrock) return false;
  if (!spaceFree(world, x, y, z, def)) return false;
  if (def.hostile) return darkEnough(world, x, y, z);
  return spawnOnSet(def).has(below);
}
// ---- dark enough for a monster (the classic rules): no block light, and the sky light reaching the spot,
// dimmed by the time of day and the weather, at most a random 0-7. Sky light is 15 where the sky is open (at or above the
// heightmap) and spreads through anything that doesn't stop it (air, leaves, glass, water), one level less per block, so
// cave mouths, ravines, overhangs and the shade of cliffs stay too bright by day.
// skyDarken: the classic rules: 0 by day, 11 at midnight; rain and thunder darken the day (thunder lets
// monsters spawn on the surface in a storm, as in the classic rules)
function skyDarken(w) {
  if (w.dim && w.dim !== 'frontier' && w.dim !== 'sere') return 15; // no sky: the Cinderdeep and the Starreach count as dark (the Sere has days and nights)
  const d = ((VF.solarTime(w.time) / 24000 - 0.25) % 1 + 1) % 1, a = (d * 2 + 0.5 - Math.cos(d * Math.PI) / 2) / 3; // classic celestial angle
  let br = 1 - clamp(1 - (Math.cos(a * TAU) * 2 + 0.5), 0, 1);
  const wt = w.weather;
  if (wt) br *= (1 - (wt.rainLevel || 0) * 5 / 16) * (1 - (wt.thunderLevel || 0) * 5 / 16);
  return Math.floor((1 - br) * 11);
}
// the darkening monsters go by: the sky's, or 10 during a thunderstorm (the classic rules: getMaxLocalRawBrightness(pos, 10))
function spawnDarken(w) {
  const wt = w.weather, storm = wt && (wt.thunderLevel || 0) > 0.9 && (wt.rainLevel || 0) > 0.2;
  return Math.max(skyDarken(w), storm ? 10 : 0);
}
const SKY_STEPS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// sky light (0..15) at a spot, found by a breadth-first search toward open sky; only levels above `floor` matter, so the
// search stops after 15 - floor steps (and after 1500 cells, which counts as dark)
function skyLightAt(w, x, y, z, floor) {
  const maxD = 15 - floor - 1;
  if (maxD < 0) return 0;
  if (y >= w.topY(x, z)) return 15;
  const seen = new Set([x + ',' + y + ',' + z]);
  let q = [x, y, z], cells = 0;
  for (let d = 1; d <= maxD; d++) {
    const nq = [];
    for (let i = 0; i < q.length; i += 3) for (const s of SKY_STEPS) {
      const a = q[i] + s[0], b = q[i + 1] + s[1], c = q[i + 2] + s[2];
      if (b < -64 || b > 319) continue;
      const k = a + ',' + b + ',' + c;
      if (seen.has(k)) continue;
      seen.add(k);
      if (VF.SKYBLOCK[id(w.getBlock(a, b, c))]) continue;
      if (b >= w.topY(a, c)) return 15 - d;
      if (++cells > 1500) return 0;
      nq.push(a, b, c);
    }
    if (!nq.length) return 0;
    q = nq;
  }
  return 0;
}
function darkEnough(w, x, y, z) {
  if (w.lightAt(x, y, z, true) > 0) return false; // block light (torches, lava, ...)
  const dark = spawnDarken(w), limit = rnd(0, 7);   // classic monster_spawn_light_level: uniform 0..7
  if (dark >= 15) return true;
  return skyLightAt(w, x, y, z, limit + dark) - dark <= limit;
}
// lowest standing spot (solid floor + 2 free blocks) at or above y
function findFloor(w, x, z, y) {
  for (let yy = y; yy < y + 24; yy++) {
    if (VF.SOLID[id(w.getBlock(x, yy - 1, z))] && !VF.SOLID[id(w.getBlock(x, yy, z))] && !VF.SOLID[id(w.getBlock(x, yy + 1, z))] && !VF.FLUID[id(w.getBlock(x, yy, z))]) return yy;
  }
  return null;
}
const slimeChunk = (seed, cx, cz) => ((VF.hash3(seed ^ 987234911, cx, 7, cz) >>> 0) % 10) === 0;
const SPAWNER_MOBS = [null, 'zombie', 'skeleton', 'spider', 'cave_spider', 'silverfish', 'flamewisp', 'lava_slime'];

class Spawner {
  constructor() {
    this.animalChunks = new Set();
    this.trader = { delay: 24000, chance: 25 }; this.phantomT = 1200;
    this.spawnerList = []; this.spawnerTimers = new Map();
  }
  serialize() { return { trader: this.trader, warn: this.warn || 0 }; }
  restore(o) { if (o && o.trader) this.trader = o.trader; if (o && o.warn) this.warn = o.warn; }
  // hushed cities: moving near a hush sensor or shrieker (not sneaking) sets off a shriek; the 4th shriek
  // (warning level 4, 10 s apart, one level fades every 10 minutes) summons a deepwatcher nearby
  hush(em, P) {
    const w = em.world;
    if (this.shriekCd > 0) this.shriekCd -= 10;
    if (this.warn > 0 && w.ticks % 12000 < 10) this.warn--;
    if (!P.alive || P.creative || P.sneaking || P.y > 0) return;
    const RS = VF.Spark;
    if (RS && P.onGround && RS.muffled(w, P.x, P.y, P.z)) { this.lastPX = P.x; this.lastPY = P.y; this.lastPZ = P.z; return; } // walking on wool or carpet is silent
    const moved = Math.hypot(P.x - (this.lastPX === undefined ? P.x : this.lastPX), P.y - this.lastPY, P.z - this.lastPZ);
    this.lastPX = P.x; this.lastPY = P.y; this.lastPZ = P.z;
    if (moved < 0.3) return;
    const mgr = w.dim === 'sere' ? w.gen.structs : VF.Structures && VF.Structures.mgr, pcx = Math.floor(P.x) >> 4, pcz = Math.floor(P.z) >> 4;
    if (!mgr || !mgr.startsNear(pcx, pcz).some(s => s.type === 'hushed_city')) return;
    const bx = Math.floor(P.x), by = Math.floor(P.y), bz = Math.floor(P.z);
    let sensor = null, shrieker = null, sd = 1e9, hd = 1e9;
    const heard = (x, y, z) => !RS || !RS.occluded(w, P.x, P.y + 0.1, P.z, x + 0.5, y + 0.5, z + 0.5); // wool in between blocks the sound
    for (let dx = -8; dx <= 8; dx++) for (let dy = -4; dy <= 4; dy++) for (let dz = -8; dz <= 8; dz++) {
      const s = w.getBlock(bx + dx, by + dy, bz + dz), b = id(s), d = dx * dx + dy * dy + dz * dz;
      if (b === B.hush_sensor && d < sd && heard(bx + dx, by + dy, bz + dz)) { sensor = [bx + dx, by + dy, bz + dz]; sd = d; }
      else if (b === B.hush_shrieker && (s >>> 10) & 1 && d < hd && heard(bx + dx, by + dy, bz + dz)) { shrieker = [bx + dx, by + dy, bz + dz]; hd = d; }
    }
    if (sensor && Math.random() < 0.5) VF.sfx('hush', sensor[0] + 0.5, sensor[1] + 0.5, sensor[2] + 0.5, 0.7);
    if (!shrieker || this.shriekCd > 0) return;
    this.shriekCd = 200;
    this.warn = Math.min(4, (this.warn || 0) + 1);
    VF.sfx('shriek', shrieker[0] + 0.5, shrieker[1] + 1, shrieker[2] + 0.5, 1.5);
    E().add(P, 'darkness', 260, 0);
    em.puff(shrieker[0] + 0.5, shrieker[1] + 1, shrieker[2] + 0.5, 12, [0.1, 0.4, 0.45], 0.6, 0.12);
    if (this.warn < 4) return;
    if (em.list.some(e => e.type === 'deepwatcher' && !e.deathTime && e.dist(P) < 48)) return;
    for (let k = 0; k < 20; k++) {
      const x = shrieker[0] + rnd(-5, 5), z = shrieker[2] + rnd(-5, 5), y = findFloor(w, x, z, shrieker[1] - 3);
      if (y === null || !spaceFree(w, x, y, z, MOBS.deepwatcher)) continue;
      const m = em.spawnMob('deepwatcher', x + 0.5, y, z + 0.5, Math.random() * TAU, { persistent: true });
      if (m) { m.target = P; this.warn = 0; em.puff(x + 0.5, y, z + 0.5, 20, [0.05, 0.25, 0.3], 1.5, 0.2); }
      break;
    }
  }
  count(em, P, pred, r = 128) { let n = 0; for (const e of em.list) if (e.isMob && !e.deathTime && pred(e) && Math.hypot(e.x - P.x, e.z - P.z) < r) n++; return n; }
  tick(em, P) {
    const w = em.world, t = w.ticks;
    if (!P) return;
    if (t % 20 === 0) this.blockSpawners(em, P); // spawner blocks ignore doMobSpawning, as in classic
    if (t % 10 === 0 && MOBS.deepwatcher) this.hush(em, P);
    if (!w.rules.doMobSpawning) return;
    if (w.dim === 'cinder') { if (t % 20 === 0 && VF.CinderSpawn) { this.newChunks(em, P, true); VF.CinderSpawn.tick(this, em, P); } return; }
    if (w.dim === 'starreach') { if (t % 20 === 0 && VF.Starreach) { this.newChunks(em, P, 'starreach'); VF.Starreach.spawnTick(this, em, P); } return; } // farwalkers and star city shellguards (starreach.js)
    if (t % 20 === 0) { this.newChunks(em, P); this.monsters(em, P); this.waterMobs(em, P); this.caveMobs(em, P); }
    if (t % 400 === 0) this.animals(em, P);
    if (t % 1200 === 0) this.wanderingTrader(em, P);
    this.phantoms(em, P);
  }
  capScale(w) { return (2 * w.renderDist + 1) ** 2 / 289; }
  // ring position 24+ blocks from the player
  ringPos(w, P, maxD) {
    const ang = Math.random() * TAU, dist = 24 + Math.random() * Math.max(8, maxD - 24);
    const x = Math.floor(P.x + Math.cos(ang) * dist), z = Math.floor(P.z + Math.sin(ang) * dist);
    return w.isReady(x, z) ? [x, z] : null;
  }
  spawnGroup(em, w, type, n, x0, y0, z0, test, opts) {
    let k = 0;
    for (let i = 0; i < n * 3 && k < n; i++) {
      const x = x0 + rnd(-3, 3), z = z0 + rnd(-3, 3);
      for (let y = y0 + 1; y >= y0 - 1; y--) if (test(x, y, z)) { em.spawnMob(type, x + 0.5, y, z + 0.5, Math.random() * TAU, opts); k++; break; }
    }
    return k;
  }
  // animals in 10% of newly generated chunks, plus the mobs that come with structures
  newChunks(em, P, cinder) {
    const w = em.world;
    for (const c of w.chunks.values()) {
      if (c.state < 2 || this.animalChunks.has(c.key)) continue;
      this.animalChunks.add(c.key);
      if (cinder) { const SM = cinder === 'starreach' ? VF.Starreach : VF.CinderSpawn; if (SM) SM.structureMobs(em, c); continue; }
      this.structureMobs(em, c);
      if (Math.random() > 0.1) continue;
      const bx = c.cx * 16 + rnd(2, 13), bz = c.cz * 16 + rnd(2, 13), list = CREATURE[biomeName(w, bx, bz)];
      if (!list) continue;
      const [type, , mn, mx] = pick(list), def = MOBS[type];
      if (!def) continue;
      for (let i = rnd(mn, mx), k = 0; i > 0 && k < 12; k++) {
        const x = bx + rnd(-2, 2), z = bz + rnd(-2, 2), y = w.topY(x, z);
        if (Math.floor(x / 16) === c.cx && Math.floor(z / 16) === c.cz && canSpawnAt(w, x, y, z, def)) { em.spawnMob(type, x + 0.5, y, z + 0.5, Math.random() * TAU); i--; }
      }
    }
  }
  structureMobs(em, c) {
    const w = em.world, mgr = w.dim === 'sere' ? w.gen.structs : VF.Structures && VF.Structures.mgr; // the Sere has its own structures
    if (!mgr || w.dim === 'cinder') return;
    const put = (type, x, z, n, opts) => {
      for (let i = 0; i < n; i++) for (let t = 0; t < 12; t++) { // a few tries each: the spot needs a floor and room for the mob (village wells, houses...)
        const r = 3 + t, px = x + rnd(-r, r), pz = z + rnd(-r, r), y = findFloor(w, px, pz, w.gen.height(px, pz) + 4);
        if (y === null || !w.isReady(px, pz) || !spaceFree(w, px, y, pz, MOBS[type])) continue;
        const m = em.spawnMob(type, px + 0.5, y, pz + 0.5, Math.random() * TAU, Object.assign({ persistent: true }, opts)); if (m) m.home = [px + 0.5, y, pz + 0.5];
        break;
      }
    };
    let village = null;
    for (const s of mgr.startsNear(c.cx, c.cz)) {
      if (s.type === 'village') village = s;
      if (s.cx !== c.cx || s.cz !== c.cz) continue;
      if (s.type === 'village') {
        put('iron_sentinel', s.x, s.z, 1); put('cat', s.x, s.z, rnd(1, 2));
        if (biomeName(w, s.x, s.z) === 'desert') put('camel', s.x, s.z, 1);
      } else if (s.type === 'swamp_hut') { put('witch', s.x, s.z, 1); put('cat', s.x, s.z, 1, { variant: 1 }); }
      else if (s.type === 'outpost') put('marauder', s.x, s.z, rnd(2, 4));
      else if (s.type === 'manor') { put('hatchetman', s.x, s.z, rnd(2, 3)); put('conjurer', s.x, s.z, rnd(1, 2)); }
      else if (s.type === 'tide_temple' && VF.StructExtra) for (const [type, x, y, z] of VF.StructExtra.tide_templeMobs(s)) {
        if (id(w.getBlock(Math.floor(x), y, Math.floor(z))) === B.water) em.spawnMob(type, x, y, z, Math.random() * TAU, { persistent: true });
      }
    }
    // a villager for every village bed in this chunk
    if (village && c.structBoxes && c.structBoxes.length) {
      const bl = c.blocks;
      for (let i = 0; i < bl.length; i++) {
        const s = bl[i];
        if (!s || !BL[s & 1023].bed || !((s >>> 10) & 4)) continue;
        const x = c.cx * 16 + (i & 15), z = c.cz * 16 + ((i >> 4) & 15), y = (i >> 8) - 64;
        const fy = findFloor(w, x, z, y) || y + 1;
        const m = em.spawnMob('villager', x + 0.5, fy, z + 0.5, Math.random() * TAU, { persistent: true, biome: biomeName(w, village.x, village.z) });
        if (m) m.home = [x + 0.5, fy, z + 0.5];
      }
    }
  }
  monsters(em, P) {
    const w = em.world, R = w.renderDist, cap = Math.max(10, Math.round(70 * this.capScale(w)));
    let near = this.count(em, P, e => e.def.cat === 'monster');
    for (let pack = 0; pack < 3 && near < cap; pack++) {
      const pos = this.ringPos(w, P, R * 16 - 8); if (!pos) continue;
      const [cx, cz] = pos, top = w.topY(cx, cz), bn = biomeName(w, cx, cz);
      const cy = Math.random() < 0.5 ? top : rnd(Math.max(-60, Math.floor(P.y) - 40), top);
      const mlist = MONSTER[bn] || MON; if (!mlist.length) continue; // mushroom fields: no monsters
      const [type, , , mx] = pick(mlist), def = MOBS[type];
      if (!def) continue;
      const test = (x, y, z) => Math.hypot(x - P.x, y - P.y, z - P.z) >= 24 && this.monsterOK(w, x, y, z, def, bn);
      near += this.spawnGroup(em, w, type, rnd(1, mx), cx, type === 'drowned' ? rnd(Math.max(-60, top), 61) : cy, cz, test);
    }
  }
  monsterOK(w, x, y, z, def, bn) {
    if (!w.isReady(x, z)) return false;
    if (VF.caveBiomeAt && y < 0 && VF.caveBiomeAt(w, x, y, z) === VF.BI.hushed_depths) return false; // the hushed depths: nothing spawns
    if (def.spawnTest) return def.spawnTest(w, x, y, z, bn); // own spawn rule (sere_mobs.js)
    if (def.name === 'farwalker' && !VF.isNight(w.time)) return false; // farwalkers only spawn at night
    if (def.name === 'drowned') return y < 58 && spaceFree(w, x, y, z, def, true) && darkEnough(w, x, y, z) && (bn.includes('river') || Math.random() < 1 / 15);
    if (def.name === 'slime') {
      const below = id(w.getBlock(x, y - 1, z));
      if (!VF.OPAQUE[below] || below === B.bedrock || !spaceFree(w, x, y, z, def)) return false;
      return (slimeChunk(w.seed, x >> 4, z >> 4) && y < 40) || (bn === 'swamp' && y > 50 && y < 70 && darkEnough(w, x, y, z));
    }
    if (def.mount) { // camel husks: a passive-kind mob that spawns like a monster (dark, on any solid floor, surface only)
      const below = id(w.getBlock(x, y - 1, z));
      return VF.OPAQUE[below] && below !== B.bedrock && y >= w.topY(x, z) && spaceFree(w, x, y, z, def) && darkEnough(w, x, y, z);
    }
    return canSpawnAt(w, x, y, z, def);
  }
  waterMobs(em, P) {
    const w = em.world, f = this.capScale(w), R = w.renderDist;
    const nWC = this.count(em, P, e => e.def.cat === 'water_creature'), nWA = this.count(em, P, e => e.def.cat === 'water_ambient');
    const capWC = Math.max(2, Math.round(5 * f)), capWA = Math.max(6, Math.round(20 * f));
    for (let k = 0; k < 2; k++) {
      const creature = Math.random() < 0.4;
      if (creature ? nWC >= capWC : nWA >= capWA) continue;
      const pos = this.ringPos(w, P, Math.min(R * 16 - 8, 64)); if (!pos) continue;
      const [x, z] = pos, list = (creature ? WATER : WATER_AMBIENT)[biomeName(w, x, z)];
      if (!list) continue;
      const floor = w.topY(x, z);
      if (floor >= 62 || id(w.getBlock(x, 61, z)) !== B.water) continue;
      const [type, , mn, mx] = pick(list), def = MOBS[type];
      if (!def) continue;
      this.spawnGroup(em, w, type, rnd(mn, mx), x, rnd(floor + 1, 60), z, (xx, yy, zz) => w.isReady(xx, zz) && spaceFree(w, xx, yy, zz, def, true));
    }
  }
  // bats in dark caves; glow squid and axolotls in dark underground water
  caveMobs(em, P) {
    const w = em.world;
    if (this.count(em, P, e => e.def.cat === 'ambient') < 15 * Math.max(0.5, this.capScale(w)) && Math.random() < 0.3) {
      const pos = this.ringPos(w, P, 48);
      if (pos) {
        const [x, z] = pos, top = w.topY(x, z), y = rnd(-58, Math.min(62, top - 4));
        const ok = (xx, yy, zz) => yy < 63 && w.isReady(xx, zz) && VF.SOLID[id(w.getBlock(xx, yy - 1, zz))] && spaceFree(w, xx, yy, zz, MOBS.bat) && w.lightAt(xx, yy, zz) <= rnd(0, 3) && yy < w.topY(xx, zz) - 2;
        this.spawnGroup(em, w, 'bat', rnd(2, 8), x, y, z, ok);
      }
    }
    if (this.count(em, P, e => e.def.cat === 'underground_water') < 5 && Math.random() < 0.3) {
      const pos = this.ringPos(w, P, 40);
      if (pos) {
        const [x, z] = pos, y = rnd(-58, 30);
        const type = Math.random() < 0.2 ? 'axolotl' : 'glow_squid', def = MOBS[type];
        const ok = (xx, yy, zz) => yy < w.topY(xx, zz) - 4 && w.isReady(xx, zz) && spaceFree(w, xx, yy, zz, def, true) && w.lightAt(xx, yy, zz) <= 0;
        this.spawnGroup(em, w, type, type === 'axolotl' ? rnd(1, 3) : rnd(2, 4), x, y, z, ok);
      }
    }
  }
  // animals slowly come back to lit areas with the right ground
  animals(em, P) {
    const w = em.world;
    if (this.count(em, P, e => e.def.cat === 'creature' && !e.owned) >= 10) return;
    const pos = this.ringPos(w, P, 64); if (!pos) return;
    const [x, z] = pos, list = CREATURE[biomeName(w, x, z)];
    if (!list) return;
    const [type, , mn, mx] = pick(list), def = MOBS[type];
    if (!def) return;
    const y = w.topY(x, z);
    if (!canSpawnAt(w, x, y, z, def) || w.lightAt(x, y, z) < 9) return;
    this.spawnGroup(em, w, type, rnd(mn, mx), x, y, z, (xx, yy, zz) => canSpawnAt(w, xx, w.topY(xx, zz), zz, def) && yy === w.topY(xx, zz));
  }
  // the classic rules: every 20 minutes a 25/50/75% chance, then a 1 in 10 roll
  wanderingTrader(em, P) {
    const w = em.world, T = this.trader;
    if ((T.delay -= 1200) > 0) return;
    T.delay = 24000;
    const ch = T.chance; T.chance = Math.min(75, T.chance + 25);
    if (Math.random() * 100 > ch || Math.random() >= 0.1) return;
    if (em.list.some(e => e.type === 'wandering_trader' && !e.dead)) return;
    for (let k = 0; k < 10; k++) {
      const x = Math.floor(P.x) + rnd(-48, 48), z = Math.floor(P.z) + rnd(-48, 48);
      if (!w.isReady(x, z)) continue;
      const y = w.topY(x, z);
      if (!VF.SOLID[id(w.getBlock(x, y - 1, z))] || !spaceFree(w, x, y, z, MOBS.wandering_trader)) continue;
      const tr = em.spawnMob('wandering_trader', x + 0.5, y, z + 0.5, Math.random() * TAU);
      for (let i = 0; i < 2; i++) { const l = em.spawnMob('trader_llama', x + 0.5 + rnd(-2, 2), y + 0.5, z + 0.5 + rnd(-2, 2), Math.random() * TAU); if (l && tr) l.leader = tr; }
      T.chance = 25;
      return;
    }
  }
  // the classic rules: at night, players who have not slept for 3+ days get phantoms
  phantoms(em, P) {
    if (--this.phantomT > 0) return;
    this.phantomT = rnd(1200, 2400);
    const w = em.world;
    if (!VF.isNight(w.time) || !P.alive || P.creative || P.y < 63) return;
    if (Math.floor(P.y + 1) < w.topY(Math.floor(P.x), Math.floor(P.z))) return;
    const tsr = P.timeSinceRest || 0;
    if (tsr < 72000 || Math.random() * tsr < 72000) return;
    for (let i = rnd(1, 3); i > 0; i--) em.spawnMob('phantom', P.x + rnd(-10, 10), P.y + rnd(20, 34), P.z + rnd(-10, 10), Math.random() * TAU);
  }
  // monster spawner blocks near the player: meta 1 zombie, 2 skeleton, 3 spider, 4 cave spider (0 = chosen by position)
  blockSpawners(em, P) {
    const w = em.world;
    if (w.ticks % 100 === 0) {
      const list = [], pcx = Math.floor(P.x) >> 4, pcz = Math.floor(P.z) >> 4;
      for (let cx = pcx - 1; cx <= pcx + 1; cx++) for (let cz = pcz - 1; cz <= pcz + 1; cz++) {
        const c = w.chunks.get(VF.chunkKey(cx, cz));
        if (!c || c.state < 2) continue;
        for (let m = 0; m < SPAWNER_MOBS.length; m++) {
          const st = B.spawner | (m << 10);
          for (let i = c.blocks.indexOf(st); i >= 0; i = c.blocks.indexOf(st, i + 1)) list.push([cx * 16 + (i & 15), (i >> 8) - 64, cz * 16 + ((i >> 4) & 15), m]);
        }
      }
      this.spawnerList = list;
    }
    for (const [x, y, z, m] of this.spawnerList) {
      if (Math.hypot(x + 0.5 - P.x, y + 0.5 - P.y, z + 0.5 - P.z) > 16 || !P.alive) continue;
      if (id(w.getBlock(x, y, z)) !== B.spawner) continue;
      const key = x + ',' + y + ',' + z;
      em.effectParticle(x + Math.random(), y + Math.random(), z + Math.random(), [1, 0.45 + Math.random() * 0.3, 0.1]);
      let t = this.spawnerTimers.has(key) ? this.spawnerTimers.get(key) : 20;
      t -= 20;
      if (t > 0) { this.spawnerTimers.set(key, t); continue; }
      this.spawnerTimers.set(key, rnd(200, 800));
      const type = SPAWNER_MOBS[m] || ['zombie', 'zombie', 'skeleton', 'spider'][(VF.hash3(0x5ba7, x, y, z) >>> 0) % 4], def = MOBS[type];
      if (!def) continue;
      const nearby = em.list.filter(e => e.type === type && !e.deathTime && Math.abs(e.x - x) < 5 && Math.abs(e.y - y) < 5 && Math.abs(e.z - z) < 5).length;
      if (nearby >= 6) continue;
      for (let i = 0; i < 4; i++) {
        const sx = x + Math.floor((Math.random() - Math.random()) * 4), sy = y + rnd(-1, 1), sz = z + Math.floor((Math.random() - Math.random()) * 4);
        if (!VF.SOLID[id(w.getBlock(sx, sy - 1, sz))] || !spaceFree(w, sx, sy, sz, def) || w.lightAt(sx, sy, sz, true) > 11) continue;
        em.spawnMob(type, sx + 0.5, sy, sz + 0.5, Math.random() * TAU);
        em.puff(sx + 0.5, sy + 0.5, sz + 0.5, 8, [0.7, 0.7, 0.7], 0.6, 0.1);
      }
    }
  }
}

VF.MOBS = MOBS; VF.MOB_MODELS = MODELS; VF.MOB_HOOKS = HOOKS; VF.defineMob = defineMob;
VF.hitScan = hitScan; VF.mobXp = mobXp; VF.SPAWN_LISTS = { CREATURE, MONSTER, WATER, WATER_AMBIENT, MON };
VF.MOB_SAVE_KEYS = SAVE_KEYS; VF.Mob = Mob; VF.Arrow = Arrow; VF.Thrown = Thrown; VF.THROWN = THROWN; VF.BREED = BREED; VF.Fang = Fang; VF.explode = explode; VF.MobSpawner = Spawner;
VF.MobKit = { part, legs4, headRot, humanoid, spiderModel, heldTex, bowTile, rnd, clamp, angDiff, yawTo, TAU, id, isPlayer, living, giveHeld,
  splash, windBurst, spaceFree, findFloor, canSpawnAt, darkEnough, infest, deathEffects, petTarget, tryBuildSentinel, faceUV, ph, swish, flick };
})(globalThis.VF = globalThis.VF || {});
