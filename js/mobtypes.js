// Voxel Frontier - every Frontier mob beyond the core 8: stats (the classic rules, Normal difficulty), box models and behaviour hooks.
// The engine (AI kinds, projectiles, spawning) is in mobs.js; textures are in mobtex.js.
(function (VF) {
'use strict';
const { part, legs4, headRot, humanoid, spiderModel, rnd, clamp, angDiff, yawTo, TAU, id, isPlayer, living, giveHeld, splash, findFloor, spaceFree, swish, flick } = VF.MobKit;
const def = VF.defineMob, B = VF.B, E = () => VF.Effects, MOBS = VF.MOBS, HOOKS = VF.MOB_HOOKS;
const TX = (all, front, more) => Object.assign({ all, front }, more || {});
const swing = st => Math.cos(st.limb * 0.6662) * 1.4 * st.amt;
const COLD = new Set(['snowy_plains', 'snowy_taiga', 'snowy_slopes', 'snowy_beach', 'frozen_river', 'frozen_ocean', 'deep_frozen_ocean', 'grove', 'jagged_peaks', 'frozen_peaks', 'cold_ocean', 'deep_cold_ocean']);
const HOT = new Set(['desert', 'savanna', 'badlands']);
const WARM = new Set(['desert', 'savanna', 'badlands', 'jungle', 'sparse_jungle', 'warm_ocean', 'lukewarm_ocean', 'deep_lukewarm_ocean']);
const biomeName = (m, x = m.x, z = m.z) => { const b = VF.BIOMES[m.world.biomeAt(Math.floor(x), Math.floor(z))]; return b.parent || b.name; }; // variant biomes (wildgen.js) count as their parent
const pickOne = a => a[rnd(0, a.length - 1)];
const msg = (P, text) => P.events.push({ type: 'msg', text });
const ZOMBIES = ['zombie', 'husk', 'drowned', 'zombie_villager', 'zombie_horse'];
const ILLAGERS = ['marauder', 'hatchetman', 'conjurer', 'hexling', 'siegebeast'];
const RAIDER_TARGETS = ['villager', 'wandering_trader', 'iron_sentinel'];
const MEATS = ['porkchop', 'cooked_porkchop', 'beef', 'cooked_beef', 'mutton', 'cooked_mutton', 'chicken', 'cooked_chicken', 'rabbit', 'cooked_rabbit', 'rotten_flesh'];
const FISH = ['cod', 'salmon'];
const FLOWERS = ['dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'oxeye_daisy', 'cornflower'];
const nearest = (m, em, pred, r) => { let b = null, bd = r; for (const e of em.list) if (e !== m && pred(e)) { const d = m.dist(e); if (d < bd) { b = e; bd = d; } } return b; };
const lookingAt = (P, m, tol) => { // is the player looking at the point near m's head?
  const [dx, dy, dz] = P.lookDir(), vx = m.x - P.x, vy = m.eyeY - P.eyeY, vz = m.z - P.z, l = Math.hypot(vx, vy, vz) || 1;
  return (dx * vx + dy * vy + dz * vz) / l > 1 - tol / l;
};

// ================================================================== fish & water mobs
function fishModel(o) {
  return st => {
    const m = st.mob, t = Math.sin(st.age * (m.inWater ? 0.6 : 1.6)) * (m.inWater ? 0.35 : 0.6), L = o.len, h = o.h, w = o.w;
    const tint = o.tint ? o.tint(m) : null, tint2 = o.tint2 ? o.tint2(m) : tint;
    const body = o.body2 && m.variant & 4 ? o.body2 : o.body;
    return [
      part([-w / 2, 0, -L / 2, w / 2, h, L / 2], body, null, null, tint),
      part([-w / 2 + 0.2, 0.3, -L / 2 - o.head, w / 2 - 0.2, h - 0.3, -L / 2], o.headTex, null, null, tint),
      part([-0.25, -0.5, L / 2, 0.25, h + 0.5, L / 2 + o.tail], o.fin, [0, h / 2, L / 2], [0, t, 0], tint2),
      part([-0.25, h, -1, 0.25, h + o.top, 2], o.fin, null, null, tint2),
    ];
  };
}
const FISH_DROP = n => [[n, 1, 1, 'cooked_' + n]];
const fishDef = (extra) => Object.assign({ hp: 3, speed: 0.1, swimSpeed: 0.09, passive: true, aquatic: true, cat: 'water_ambient', panic: 1.8,
  avoid: [[['player'], 8, 1.6]], noFall: true }, extra);
def('cod', fishDef({ w: 0.5, h: 0.3, drops: FISH_DROP('cod') }),
  fishModel({ len: 7, h: 4, w: 2, head: 3, tail: 4, top: 2, body: 'mob_cod', headTex: TX('mob_cod', 'mob_cod', { side: 'mob_cod_eye' }), fin: 'mob_cod_fin' }));
def('salmon', fishDef({ w: 0.7, h: 0.4, drops: FISH_DROP('salmon') }),
  fishModel({ len: 10, h: 5, w: 3, head: 3, tail: 5, top: 2, body: 'mob_salmon', headTex: TX('mob_salmon', 'mob_salmon', { side: 'mob_salmon_eye' }), fin: 'mob_salmon_fin' }));
const TF_COLORS = [[1, 0.5, 0.1], [0.95, 0.95, 0.95], [0.95, 0.85, 0.2], [0.3, 0.55, 0.95], [0.9, 0.3, 0.6], [0.3, 0.8, 0.4], [0.6, 0.35, 0.85], [0.25, 0.25, 0.3], [0.95, 0.25, 0.2], [0.4, 0.85, 0.9]];
def('tropical_fish', fishDef({ w: 0.5, h: 0.4, drops: [['tropical_fish', 1, 1]] }),
  fishModel({ len: 6, h: 5, w: 2, head: 2, tail: 3, top: 3, body: 'mob_tfish', body2: 'mob_tfish_stripe', headTex: TX('mob_tfish', 'mob_tfish', { side: 'mob_tfish_eye' }), fin: 'mob_tfish',
    tint: m => TF_COLORS[(m.variant >> 3) % TF_COLORS.length], tint2: m => TF_COLORS[(m.variant >> 7) % TF_COLORS.length] }),
  { init(m, o) { m.variant = o.variant !== undefined ? o.variant : rnd(0, 4095); } });
def('pufferfish', fishDef({ w: 0.7, h: 0.7, drops: [['pufferfish', 1, 1]], avoid: null }),
  st => {
    const m = st.mob, s = [3, 5, 8][m.puff || 0];
    return [part([-s / 2, 0, -s / 2, s / 2, s, s / 2], TX('mob_puffer', 'mob_puffer_face')),
      part([-0.25, s / 2 - 1, s / 2, 0.25, s / 2 + 1, s / 2 + 2], 'mob_puffer', [0, s / 2, s / 2], [0, Math.sin(st.age * 0.8) * 0.4, 0])];
  },
  {
    init(m) { m.puff = 0; m.puffT = 0; },
    tick(m, em) {
      const P = em.player, near = e => living(e) && !(e.def && e.def.aquatic) && !(isPlayer(e) && e.creative) && Math.hypot(e.x - m.x, e.y - m.y, e.z - m.z) < 2.5;
      const threat = near(P) || em.list.some(e => e.isMob && near(e));
      if (threat) { m.puffT = 100; if (m.age % 10 === 0 && m.puff < 2) m.puff++; }
      else if (m.puffT > 0 && --m.puffT === 0) m.puff = 0;
      else if (!m.puffT && m.puff > 0 && m.age % 30 === 0) m.puff--;
      if (m.puff > 0 && m.age % 10 === 0) { // spines sting whatever touches it
        const b = m.bb(), touch = e => { const o = e.bb(); return o[0] < b[3] + 0.2 && o[3] > b[0] - 0.2 && o[1] < b[4] && o[4] > b[1] && o[2] < b[5] + 0.2 && o[5] > b[2] - 0.2; };
        for (const e of [P, ...em.list]) {
          if (!living(e) || e === m || (e.def && e.def.aquatic) || (isPlayer(e) && e.creative) || !touch(e)) continue;
          if (isPlayer(e)) { e.lastAttackerName = 'Pufferfish'; e.hurt(1 + m.puff, 'mob'); } else e.hurt(1 + m.puff, false, 0, 0, 0, null, m);
          E().add(e, 'poison', 60 * m.puff, 0);
        }
      }
    },
  });
function squidModel(body, eye, tent) {
  return st => {
    const m = st.mob, p = [part([-6, 8, -6, 6, 22, 6], TX(body, eye))];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU, x = Math.cos(a) * 4.5, z = Math.sin(a) * 4.5, wig = 0.3 + Math.sin(st.age * 0.25 + i) * 0.25;
      p.push(part([x - 1, 0, z - 1, x + 1, 9, z + 1], tent, [x, 9, z], [Math.sin(a) * wig, 0, -Math.cos(a) * wig]));
    }
    return p;
  };
}
const squidHooks = (ink) => ({
  attacked(m, a) { m.panic = 100; m.goal3 = null; if (m.ents) m.ents.puff(m.x, m.y + m.h / 2, m.z, 25, ink, 1.2, 0.18); return false; },
  tick(m) { if (m.darkT > 0) m.darkT--; m.bright = m.type === 'glow_squid' && !(m.darkT > 0); },
});
def('squid', { hp: 10, w: 0.8, h: 0.8, speed: 0.1, swimSpeed: 0.06, passive: true, aquatic: true, cat: 'water_creature', panic: 2, noFall: true,
  drops: [['ink_sac', 1, 3]] }, squidModel('mob_squid', 'mob_squid_eye', 'mob_squid_t'), squidHooks([0.05, 0.05, 0.08]));
def('glow_squid', { hp: 10, w: 0.8, h: 0.8, speed: 0.1, swimSpeed: 0.06, passive: true, aquatic: true, cat: 'underground_water', panic: 2, noFall: true,
  drops: [['glow_ink_sac', 1, 3]] }, squidModel('mob_gsquid', 'mob_gsquid_eye', 'mob_gsquid_t'),
  Object.assign(squidHooks([0.3, 0.9, 0.8]), { hurt(m, a) { m.darkT = 100; return a; } }));
def('dolphin', { hp: 10, w: 0.9, h: 0.6, speed: 1.2, swimSpeed: 0.24, kind: 'neutral', aquatic: true, landAir: 2400, cat: 'water_creature', damage: 3, pack: true, noFall: true,
  drops: [['cod', 0, 1, 'cooked_cod']] },
  st => {
    const m = st.mob, t = Math.sin(st.age * 0.4) * 0.3;
    return [
      part([-4, 1, -6, 4, 8, 7], TX('mob_dolphin', 'mob_dolphin')),
      part([-3.5, 1.5, -11, 3.5, 7.5, -6], TX('mob_dolphin', 'mob_dolphin_face'), [0, 4, -6], headRot(st)),
      part([-1, 2, -15, 1, 4, -11], 'mob_dolphin', [0, 4, -6], headRot(st)),
      part([-0.5, 8, -1, 0.5, 12, 3], 'mob_dolphin'),
      part([-2, 3, 7, 2, 6.5, 13], 'mob_dolphin', [0, 5, 7], [t, 0, 0]),
      part([-5, 4, 12, 5, 5, 16], 'mob_dolphin', [0, 5, 7], [t, 0, 0]),
      part([-8, 2, -3, -4, 3, 1], 'mob_dolphin', [-4, 3, 0], [0, 0, -0.4]), part([4, 2, -3, 8, 3, 1], 'mob_dolphin', [4, 3, 0], [0, 0, 0.4]),
    ];
  },
  {
    tick(m, em) {
      const P = em.player;
      if (P && P.alive && P.inWater && m.inWater && m.dist(P) < 6 && P.sprinting) E().add(P, 'swift_current', 100, 0);
      // leaps out of the water now and then
      if (m.inWater && !m.target && Math.random() < 0.005 && !VF.FLUID[id(m.world.getBlock(Math.floor(m.x), Math.floor(m.y + 1.2), Math.floor(m.z)))]) { m.vy = 0.6; m.vx *= 2; m.vz *= 2; }
      m.bodyPitch = clamp(m.vy * 2.5, -0.7, 0.7);
    },
  });
def('turtle', { hp: 30, w: 1.2, h: 0.4, speed: 0.25, wanderSpeed: 0.5, swimSpeed: 0.12, passive: true, swimmer: true, panic: 1.2, spawnOn: ['sand'], drops: [] },
  st => [
    ...legs4(6, -6, 7, 3, 2.5, 'mob_turtle_skin', st),
    part([-9.5, 2, -10, 9.5, 6.5, 10], TX('mob_turtle_shell', 'mob_turtle_shell')),
    part([-6, 1, -8, 6, 2.5, 8], 'mob_turtle_skin'),
    part([-3, 1.5, -15, 3, 6, -10], TX('mob_turtle_skin', 'mob_turtle_face'), [0, 4, -10], headRot(st)),
  ]);
const AXO = [[1, 0.72, 0.85], [0.55, 0.42, 0.32], [1, 0.82, 0.3], [0.75, 0.95, 1], [0.35, 0.45, 0.95]];
def('axolotl', { hp: 14, w: 0.75, h: 0.42, speed: 0.2, swimSpeed: 0.13, passive: true, swimmer: true, cat: 'underground_water', damage: 2,
  targets: ['cod', 'salmon', 'tropical_fish', 'pufferfish', 'squid', 'glow_squid', 'drowned', 'guardian', 'elder_guardian'], tempt: ['tropical_fish'], drops: [] },
  st => {
    const m = st.mob, c = AXO[m.variant || 0], t = Math.sin(st.age * 0.5) * 0.4, g = c.map(v => v * 0.85);
    return [
      ...legs4(3.5, -3, 3, 2, 2, 'mob_axo', st, null, c),
      part([-4, 1.5, -5, 4, 5.5, 5], 'mob_axo', null, null, c),
      part([-4, 1.5, -10, 4, 6.5, -5], TX('mob_axo', 'mob_axo_face'), [0, 4, -5], headRot(st), c),
      part([-4, 6.5, -8, 4, 9, -7], 'mob_axo', [0, 4, -5], headRot(st), g),
      part([-7, 2, -8, -4, 7, -7], 'mob_axo', [0, 4, -5], headRot(st), g), part([4, 2, -8, 7, 7, -7], 'mob_axo', [0, 4, -5], headRot(st), g),
      part([-0.5, 1.5, 5, 0.5, 6, 13], 'mob_axo', [0, 4, 5], [0, t, 0], c),
    ];
  },
  {
    init(m, o) { m.variant = o.variant !== undefined ? o.variant : (Math.random() < 1 / 1200 ? 4 : rnd(0, 3)); },
    canTarget(m, e) { return !isPlayer(e) && e.inWater && m.inWater; },
  });
const FROG = { temperate: [0.85, 0.55, 0.3], warm: [0.95, 0.9, 0.8], cold: [0.45, 0.68, 0.42] };
const frogVariant = (m, x, z) => { const b = biomeName(m, x, z); return COLD.has(b) ? 2 : WARM.has(b) ? 1 : 0; };
def('frog', { hp: 10, w: 0.5, h: 0.5, speed: 0.25, swimSpeed: 0.12, passive: true, swimmer: true, safeFall: 5, tempt: ['slime_ball'], targets: ['slime'], damage: 1,
  attack: 'melee', spawnOn: ['grass_block', 'mud', 'mangrove_roots', 'muddy_mangrove_roots'], drops: [] },
  st => {
    const m = st.mob, c = [FROG.temperate, FROG.warm, FROG.cold][m.variant || 0], s = swing(st), tongue = m.tongue > 0;
    const p = [
      part([-3.5, 1, -4.5, 3.5, 4, 4.5], TX('mob_frog', 'mob_frog_face', { bottom: 'mob_frog_belly' }), null, null, c),
      part([-3.5, 4, -4.5, 3.5, 6, 1], 'mob_frog', [0, 4, 0], headRot(st), c),
      part([-3.5, 5.5, -4, -1.5, 7.5, -2], TX('mob_frog', 'mob_frog_eye'), [0, 4, 0], headRot(st), c),
      part([1.5, 5.5, -4, 3.5, 7.5, -2], TX('mob_frog', 'mob_frog_eye'), [0, 4, 0], headRot(st), c),
      part([-4.5, 0, 1, -2.5, 2, 5], 'mob_frog', [-3.5, 2, 3], [s, 0, 0], c), part([2.5, 0, 1, 4.5, 2, 5], 'mob_frog', [3.5, 2, 3], [-s, 0, 0], c),
      part([-3.5, 0, -4, -2, 1.5, -2], 'mob_frog', null, null, c), part([2, 0, -4, 3.5, 1.5, -2], 'mob_frog', null, null, c),
    ];
    if (tongue) p.push(part([-0.5, 2.5, -4.5 - m.tongue * 3, 0.5, 3, -4.5], 'mob_pig_snout'));
    return p;
  },
  {
    init(m, o) { m.variant = o.variant !== undefined ? o.variant : frogVariant(m, m.x, m.z); m.tongue = 0; },
    canTarget(m, e) { return e.type === 'slime' && e.size === 1; },
    tick(m) { if (m.tongue > 0) m.tongue--; },
    combat(m, T, em, dist) { // the tongue grabs small slimes, which become slimeballs
      if (dist < 3 && m.canSee(T)) { m.tongue = 6; T.kill(m); em.spawnItem(m.x, m.y + 0.3, m.z, VF.makeStack('slime_ball')); m.target = null; return true; }
      m.moveTo(T.x, T.y, T.z, 1.2); return true;
    },
    idle(m) { if (m.onGround && Math.random() < 1 / 160) { m.vy = 0.55; m.vx -= Math.sin(m.yaw) * 0.35; m.vz -= Math.cos(m.yaw) * 0.35; } return false; },
  });
def('tadpole', { hp: 6, w: 0.4, h: 0.3, speed: 0.1, swimSpeed: 0.08, passive: true, aquatic: true, cat: 'misc', despawns: false, tempt: ['slime_ball'], drops: [] },
  st => [part([-1.5, 0, -2, 1.5, 3, 1], 'mob_tadpole'), part([-0.25, 0, 1, 0.25, 3, 6], 'mob_tadpole', [0, 1.5, 1], [0, Math.sin(st.age * 0.9) * 0.5, 0])],
  { tick(m, em) { if (++m.growTicks >= 24000 && m.inWater) { m.dead = true; em.spawnMob('frog', m.x, m.y, m.z, m.yaw, { variant: frogVariant(m, m.x, m.z), persistent: m.persistent }); } } });

// ================================================================== small land and flying animals
def('bat', { hp: 6, w: 0.5, h: 0.9, speed: 0.1, flySpeed: 0.12, passive: true, flies: true, cat: 'ambient', panic: 1.5, attack: 'none', drops: [] },
  st => {
    const m = st.mob, f = m.hanging ? 0 : Math.sin(st.age * 1.3) * 0.9;
    return [
      part([-3, 2, -1.5, 3, 8, 1.5], 'mob_bat'),
      part([-3, 8, -3, 3, 14, 3], TX('mob_bat', 'mob_bat_face'), [0, 8, 0], headRot(st)),
      part([-4, 14, -1, -2, 17, 0], 'mob_bat', [0, 8, 0], headRot(st)), part([2, 14, -1, 4, 17, 0], 'mob_bat', [0, 8, 0], headRot(st)),
      part([-12, 2, -0.2, -3, 8, 0.3], 'mob_bat_wing', [-3, 7, 0], m.hanging ? [0, 1.3, 0] : [0, f * 0.6, f * 0.3]),
      part([3, 2, -0.2, 12, 8, 0.3], 'mob_bat_wing', [3, 7, 0], m.hanging ? [0, -1.3, 0] : [0, -f * 0.6, -f * 0.3]),
    ];
  },
  {
    ai(m, em) { // erratic flight; hangs upside down from ceilings, waking when the player comes close
      const w = m.world, P = em.player;
      if (m.hanging) {
        m.vx = m.vy = m.vz = 0;
        if (!VF.SOLID[id(w.getBlock(Math.floor(m.x), Math.floor(m.y + m.h + 0.1), Math.floor(m.z)))] || (P && P.alive && !P.creative && m.dist(P) < 4) || Math.random() < 1 / 1000) m.hanging = false;
        return true;
      }
      if (!m.goal3 || Math.random() < 0.03 || Math.hypot(m.goal3[0] - m.x, m.goal3[1] - m.y, m.goal3[2] - m.z) < 2) {
        m.goal3 = [m.x + rnd(-7, 7), m.y + rnd(-2, 3), m.z + rnd(-7, 7)];
      }
      m.moveTo(m.goal3[0], m.goal3[1], m.goal3[2], 1);
      const cy = Math.floor(m.y + m.h + 0.3);
      if (Math.random() < 0.01 && VF.SOLID[id(w.getBlock(Math.floor(m.x), cy, Math.floor(m.z)))]) { m.hanging = true; m.y = cy - m.h; m.vx = m.vy = m.vz = 0; }
      return true;
    },
  });
const PARROT = [[0.85, 0.15, 0.1], [0.2, 0.35, 0.9], [0.35, 0.8, 0.2], [0.25, 0.75, 0.85], [0.65, 0.65, 0.65]];
def('parrot', { hp: 6, w: 0.5, h: 0.9, speed: 0.2, flySpeed: 0.12, passive: true, flies: true, flutter: true, noFall: true, attack: 'none',
  spawnOn: ['grass_block', 'jungle_log', 'oak_log'], tame: { items: ['wheat_seeds'], chance: 0.1 }, drops: [['feather', 1, 2]] },
  st => {
    const m = st.mob, c = PARROT[m.variant || 0], f = m.perched || m.onGround ? 0 : Math.sin(st.age * 1.4) * 0.8, s = swing(st);
    return [
      part([-1, 0, -0.5, 0, 3, 0.5], 'mob_parrot_beak', [-0.5, 3, 0], [s, 0, 0]), part([0, 0, -0.5, 1, 3, 0.5], 'mob_parrot_beak', [0.5, 3, 0], [-s, 0, 0]),
      part([-1.5, 3, -1.5, 1.5, 9, 1.5], 'mob_parrot', null, null, c),
      part([-1.5, 9, -2.5, 1.5, 12.5, 1], TX('mob_parrot', 'mob_parrot_face'), [0, 9, 0], headRot(st), c),
      part([-0.5, 9.5, -4, 0.5, 11.5, -2.5], 'mob_parrot_beak', [0, 9, 0], headRot(st)),
      part([-0.5, 12.5, -1, 0.5, 15, 1], 'mob_parrot', [0, 9, 0], headRot(st), c.map(v => v * 0.8)),
      part([-2.5, 4, -1.5, -1.5, 9, 1.5], 'mob_parrot', [-1.5, 9, 0], [0, 0, -f], c.map(v => v * 0.85)),
      part([1.5, 4, -1.5, 2.5, 9, 1.5], 'mob_parrot', [1.5, 9, 0], [0, 0, f], c.map(v => v * 0.85)),
      part([-1, 1, 1.5, 1, 4, 2.5], 'mob_parrot', null, null, c.map(v => v * 0.7)),
    ];
  },
  {
    init(m, o) { m.variant = o.variant !== undefined ? o.variant : rnd(0, 4); m.perched = true; },
    tick(m) {
      if (m.sitting) { m.perched = true; return; }
      if (m.perched && (Math.random() < 1 / 300 || m.inWater || (m.owned && m.ents && m.ents.player && m.dist(m.ents.player) > 6))) { m.perched = false; m.vy = 0.2; }
      else if (!m.perched && m.onGround && Math.random() < 1 / 60) m.perched = true;
    },
  });
def('bee', { hp: 10, w: 0.7, h: 0.6, speed: 0.3, flySpeed: 0.11, kind: 'neutral', flies: true, noFall: true, damage: 2, chase: 1.4, pack: true,
  onHit: [['poison', 200, 0]], tempt: FLOWERS, maxAir: 6, drops: [['honey_bottle', 0, 1]] }, // honey: there are no beehives (spark honey blocks)
  st => {
    const m = st.mob, f = Math.sin(st.age * 3) * 0.5, s = swing(st);
    return [
      part([-3.5, 2, -5, 3.5, 9, 5], TX('mob_bee', m.target ? 'mob_bee_angry' : 'mob_bee_face')),
      part([-0.5, 4.5, 5, 0.5, 5.5, 7], 'mob_bee_sting'),
      part([-6, 9, -1, -0.5, 9.3, 4], 'mob_bee_wing', [-0.5, 9, 0], [0, 0, -f]), part([0.5, 9, -1, 6, 9.3, 4], 'mob_bee_wing', [0.5, 9, 0], [0, 0, f]),
      part([-2, 7, -7, -1.4, 10, -5], 'mob_black'), part([1.4, 7, -7, 2, 10, -5], 'mob_black'),
      part([-2, 0, -2, 2, 2, -1.5], 'mob_black', [0, 2, -2], [s * 0.3, 0, 0]), part([-2, 0, 1, 2, 2, 1.5], 'mob_black', [0, 2, 1], [-s * 0.3, 0, 0]),
    ];
  },
  {
    onHit(m) { m.hasStung = true; m.target = null; m.anger = 0; m.provoked = false; m.dieIn = rnd(600, 1200); },
    canTarget(m) { return !m.hasStung; },
    tick(m) { if (m.hasStung && --m.dieIn <= 0) m.kill(); },
    idle(m) { // visit flowers
      const w = m.world;
      if (!m.goal3 && Math.random() < 0.02) {
        for (let k = 0; k < 8; k++) {
          const x = Math.floor(m.x) + rnd(-6, 6), z = Math.floor(m.z) + rnd(-6, 6), y = w.isReady(x, z) ? w.topY(x, z) : -999;
          if (FLOWERS.includes(VF.BLOCKS[id(w.getBlock(x, y, z))].name)) { m.goal3 = [x + 0.5, y + 0.7, z + 0.5]; m.goalTicks = 0; return false; }
        }
      }
      return false;
    },
  });
def('fetchling', { hp: 20, w: 0.35, h: 0.6, speed: 0.1, flySpeed: 0.13, passive: true, flies: true, noFall: true, attack: 'none', cat: 'misc', despawns: false, drops: [] },
  st => {
    const m = st.mob, f = Math.sin(st.age * 1.6) * 0.6, armsOut = m.held ? -1.2 : 0;
    return [
      part([-1.5, 1, -1, 1.5, 5, 1], 'mob_fetchling'),
      part([-2.5, 5, -2.5, 2.5, 10, 2.5], TX('mob_fetchling', 'mob_fetchling_face'), [0, 5, 0], headRot(st)),
      part([-2.5, 1.5, -0.5, -1.5, 5, 0.5], 'mob_fetchling', [-2, 5, 0], [armsOut, 0, 0]), part([1.5, 1.5, -0.5, 2.5, 5, 0.5], 'mob_fetchling', [2, 5, 0], [armsOut, 0, 0]),
      part([-6, 2, 1, -0.5, 6, 1.3], 'mob_fetchling_wing', [-0.5, 5, 1], [0, 0.4 + f * 0.5, 0]), part([0.5, 2, 1, 6, 6, 1.3], 'mob_fetchling_wing', [0.5, 5, 1], [0, -0.4 - f * 0.5, 0]),
    ];
  },
  {
    interact(m, P, hd) { // give it an item to collect, or take it back with an empty hand
      if (!hd && m.held) { P.inv.add(m.held); if (m.bag) P.inv.add(m.bag); m.held = null; m.bag = null; return true; }
      if (hd && !m.held) { m.held = VF.copyStack(P.inv.held, 1); m.liker = true; m.persistent = true; if (!P.creative) P.inv.consumeHeld(); return true; }
      return false;
    },
    ai(m, em) { // collects items matching the one it holds and brings them to the player
      const P = em.player;
      if (!m.held || !P || !P.alive) return false;
      const it = !m.bag || m.bag.count < 64 ? nearest(m, em, e => e instanceof VF.ItemEntity && !e.dead && e.stack.id === m.held.id && e.pickupDelay <= 0, 32) : null;
      if (it) {
        m.moveTo(it.x, it.y + 0.3, it.z, 1.2);
        if (m.dist(it) < 1.2) { m.bag = m.bag || { id: it.stack.id, count: 0, damage: it.stack.damage || 0 }; const n = Math.min(64 - m.bag.count, it.stack.count); m.bag.count += n; it.stack.count -= n; if (it.stack.count <= 0) it.dead = true; }
        return true;
      }
      if (m.bag) {
        if (m.dist(P) < 3) { const e = em.spawnItem(m.x, m.y + 0.2, m.z, m.bag, [(P.x - m.x) * 0.1, 0.2, (P.z - m.z) * 0.1]); m.bag = null; if (e) e.pickupDelay = 0; }
        else m.moveTo(P.x, P.y + 1.2, P.z, 1.2);
        return true;
      }
      if (m.dist(P) > 6) { m.moveTo(P.x, P.y + 1.5, P.z, 1.1); return true; }
      return false;
    },
    renderExtra(m, R, a, x, y, z, yaw, sky, blk) {
      if (m.held) R.itemModel(m.held.id, x - Math.sin(yaw) * 0.15, y + 0.05, z - Math.cos(yaw) * 0.15, 0.2, yaw + Math.PI / 2, sky, blk, 1);
    },
  });
const RABBIT = { brown: [0.62, 0.45, 0.32], white: [1, 1, 1], black: [0.22, 0.22, 0.24], gold: [0.95, 0.8, 0.5], salt: [0.6, 0.55, 0.5], splotch: [0.85, 0.82, 0.8] };
def('rabbit', { hp: 3, w: 0.4, h: 0.5, speed: 0.3, passive: true, panic: 2.2, hop: [0.42, 0.22, 6], tempt: ['carrot', 'dandelion'], temptSpeed: 1.0,
  avoid: [[['player'], 8, 2.2], [['wolf', 'fox'], 10, 2.2]], spawnOn: ['grass_block', 'snow_block', 'sand'],
  drops: [['rabbit', 0, 1, 'cooked_rabbit'], ['rabbit_hide', 0, 1], ['rabbit_foot', 1, 1, null, 0.1, true]] },
  st => {
    const m = st.mob, c = Object.values(RABBIT)[m.variant || 0], jump = m.onGround ? 0 : clamp(m.vy * 3, -0.8, 0.8);
    return [
      part([-2.5, 1.5, -3, 2.5, 6.5, 4], 'mob_rabbit', null, null, c),
      part([-2.5, 5, -7, 2.5, 9, -2.5], TX('mob_rabbit', 'mob_rabbit_face'), [0, 6, -3], headRot(st), c),
      part([-2, 9, -5, -0.5, 14, -4], TX('mob_rabbit', 'mob_rabbit_ear'), [0, 6, -3], headRot(st), c),
      part([0.5, 9 + flick(st) * 2, -5, 2, 14 + flick(st) * 2, -4], TX('mob_rabbit', 'mob_rabbit_ear'), [0, 6, -3], headRot(st), c), // the right ear twitches
      part([-1, 4, 4, 1, 6, 5], 'mob_white'),
      part([-3, 0, 1, -1.5, 2, 5], 'mob_rabbit', [-2, 2, 2], [jump, 0, 0], c), part([1.5, 0, 1, 3, 2, 5], 'mob_rabbit', [2, 2, 2], [jump, 0, 0], c),
      part([-2, 0, -3, -1, 3, -2], 'mob_rabbit', [-1.5, 3, -2.5], [-jump, 0, 0], c), part([1, 0, -3, 2, 3, -2], 'mob_rabbit', [1.5, 3, -2.5], [-jump, 0, 0], c),
    ];
  },
  {
    init(m, o) {
      if (o.variant !== undefined) { m.variant = o.variant; return; }
      const b = biomeName(m);
      m.variant = b === 'desert' ? 3 : COLD.has(b) ? (Math.random() < 0.8 ? 1 : 5) : pickOne([0, 0, 0, 2, 4, 5]);
    },
  });
def('fox', { hp: 10, w: 0.6, h: 0.7, speed: 0.3, passive: true, damage: 2, chase: 1.2, panic: 1.6,
  targets: ['chicken', 'rabbit', 'cod', 'salmon', 'tropical_fish'], avoid: [[['player'], 16, 1.5], [['wolf', 'polar_bear'], 8, 1.6]], avoidWild: false,
  spawnOn: ['grass_block', 'snow_block', 'podzol', 'coarse_dirt'], drops: [] },
  st => {
    const m = st.mob, snow = m.variant === 1, body = snow ? 'mob_fox_snow' : 'mob_fox', fc = snow ? 'mob_fox_snow_face' : 'mob_fox_face', tail = snow ? 'mob_fox_snow' : 'mob_fox_tail';
    const dy = m.sleeping ? -4 : 0, hr = m.sleeping ? [0.3, 0.6, 0] : headRot(st);
    const p = [
      part([-3, 5 + dy, -6, 3, 11 + dy, 5], body),
      part([-4, 6 + dy, -11, 4, 12 + dy, -5], TX(body, fc), [0, 9 + dy, -6], hr),
      part([-2, 6 + dy, -14, 2, 8.5 + dy, -11], TX(body, fc), [0, 9 + dy, -6], hr),
      part([-4, 12 + dy, -9, -2, 14 + dy, -8], 'mob_black', [0, 9 + dy, -6], hr), part([2, 12 + dy + flick(st) * 1.5, -9, 4, 14 + dy + flick(st) * 1.5, -8], 'mob_black', [0, 9 + dy, -6], hr),
      part([-2.6, 5 + dy, -6.4, 2.6, 9 + dy, -5], m.sleeping ? body : 'mob_fox_snow'),                                                     // pale chest ruff
      part([-2, 6 + dy, 5, 2, 10 + dy, 14], tail, [0, 10 + dy, 5], [m.sleeping ? 0 : -0.6, m.sleeping ? 1.2 : swish(st, 0.25, 0.09), 0]),
      part([-1.5, 6.5 + dy, 13.5, 1.5, 9.5 + dy, 15.5], m.sleeping ? tail : 'mob_fox_snow', [0, 10 + dy, 5], [m.sleeping ? 0 : -0.6, m.sleeping ? 1.2 : swish(st, 0.25, 0.09), 0]), // white tail tip
    ];
    if (!m.sleeping) p.push(...legs4(1.5, -4, 3.5, 2, 5, 'mob_black', st));
    return p;
  },
  {
    init(m, o) { m.variant = o.variant !== undefined ? o.variant : COLD.has(biomeName(m)) ? 1 : 0; },
    ai(m, em) { // sleeps through the day unless something is near
      const w = m.world, P = em.player, day = VF.solarTime(w.time) < 12000;
      if (m.sleeping) {
        if (!day || m.panic > 0 || m.target || (P && P.alive && !P.creative && !P.sneaking && m.dist(P) < 5)) m.sleeping = false;
        else return true;
      } else if (day && !m.target && !m.panic && m.onGround && Math.random() < 1 / 400) { m.sleeping = true; m.goal = null; return true; }
      return false;
    },
    idle(m, em) { // pick up items lying around, eat held food when hurt
      if (m.held) {
        const hd = VF.ITEMS[m.held.id];
        if (hd.food && (m.hp < m.maxHp || Math.random() < 1 / 1200)) { m.heal(hd.food[0]); m.held = null; }
        return false;
      }
      const it = nearest(m, em, e => e instanceof VF.ItemEntity && !e.dead && e.pickupDelay <= 0, 8);
      if (!it) return false;
      m.moveTo(it.x, it.y, it.z, 1.1);
      if (m.dist(it) < 1) { m.held = VF.copyStack(it.stack, 1); if (--it.stack.count <= 0) it.dead = true; }
      return true;
    },
    renderExtra(m, R, a, x, y, z, yaw, sky, blk) {
      if (m.held && !m.sleeping) R.itemModel(m.held.id, x - Math.sin(yaw) * 0.75, y + 0.32, z - Math.cos(yaw) * 0.75, 0.25, yaw + Math.PI / 2, sky, blk, 1);
    },
  });
const SKELETONS = ['skeleton', 'stray', 'bogbones'];
def('wolf', { hp: 8, w: 0.6, h: 0.85, speed: 0.3, kind: 'neutral', damage: 4, pack: true, chase: 1.0,
  targets: ['sheep', 'rabbit', 'fox', ...SKELETONS], tameTargets: SKELETONS, avoidWild: true,
  tame: { items: ['bone'], chance: 1 / 3, onTame(m) { m.baseHp = 40; m.maxHp = 40; m.hp = 40; } }, healItems: MEATS,
  spawnOn: ['grass_block', 'snow_block', 'podzol', 'coarse_dirt'], drops: [] },
  st => {
    const m = st.mob, angry = m.target && !m.owned, sit = m.sitting, dy = sit ? -2 : 0;
    const p = [
      part([-3, 6 + dy, -3, 3, 12 + dy, 6], 'mob_wolf', [0, 9 + dy, 0], [sit ? -0.6 : 0, 0, 0]),
      part([-4, 7 + dy, -6, 4, 14 + dy, -1], 'mob_wolf_mane'),
      part([-3, 10 + dy, -10, 3, 16 + dy, -6], TX('mob_wolf', angry ? 'mob_wolf_angry' : 'mob_wolf_face'), [0, 13 + dy, -6], headRot(st)),
      part([-1.5, 10 + dy, -13, 1.5, 13 + dy, -10], TX('mob_wolf', 'mob_wolf_snout'), [0, 13 + dy, -6], headRot(st)),
      part([-3, 16 + dy, -8, -1, 18 + dy, -7], 'mob_wolf', [0, 13 + dy, -6], headRot(st)), part([1, 16 + dy + flick(st), -8, 3, 18 + dy + flick(st), -7], 'mob_wolf', [0, 13 + dy, -6], headRot(st)),
      part([-1, 4 + dy, 6, 1, 12 + dy, 8], 'mob_wolf', [0, 12 + dy, 7], [m.owned ? 0.9 - (1 - m.hp / m.maxHp) * 0.8 : angry ? 1.2 : 0.6, m.owned && !angry ? swish(st, 0.45, 0.5) : 0, 0]), // a tame wolf wags
    ];
    if (m.owned) p.push(part([-4.2, 9 + dy, -6.2, 4.2, 11 + dy, -2], 'mob_white', null, null, [0.8, 0.15, 0.15]));
    if (sit) { p.push(...legs4(1.5, -4, 4, 2, 8, 'mob_wolf', { limb: 0, amt: 0 }).slice(0, 2)); p.push(part([-3, 0, 2, -1, 3, 7], 'mob_wolf'), part([1, 0, 2, 3, 3, 7], 'mob_wolf')); }
    else p.push(...legs4(1.5, -4, 4, 2, 8, 'mob_wolf', st));
    return p;
  },
  { restore(m) { if (m.owned) { m.baseHp = 40; m.maxHp = 40; } } });
const CAT = [[0.6, 0.48, 0.36], [0.16, 0.16, 0.18], [0.95, 0.6, 0.3], [0.9, 0.85, 0.75], [0.6, 0.6, 0.63], [0.85, 0.7, 0.55], [0.92, 0.88, 0.82], [1, 1, 1], [0.3, 0.28, 0.28], [0.75, 0.55, 0.4], [0.45, 0.42, 0.42]];
function catModel(st, tex, face, tint) {
  const m = st.mob, sit = m.sitting, dy = sit ? -1 : 0;
  const p = [
    part([-2, 5 + dy, -7, 2, 9 + dy, 7], tex, [0, 7 + dy, 0], [sit ? -0.7 : 0, 0, 0], tint),
    part([-2.5, 7 + dy, -12, 2.5, 11 + dy, -7], TX(tex, face), [0, 9 + dy, -7], headRot(st), tint),
    part([-2.5, 11 + dy, -10, -1, 12.5 + dy, -9], tex, [0, 9 + dy, -7], headRot(st), tint), part([1, 11 + dy + flick(st), -10, 2.5, 12.5 + dy + flick(st), -9], tex, [0, 9 + dy, -7], headRot(st), tint),
    part([-0.5, 7 + dy, 7, 0.5, 8 + dy, 15], tex, [0, 8 + dy, 7], [sit ? -1.2 : -0.6 + Math.sin(st.age * 0.1) * 0.1, 0, 0], tint),
  ];
  if (sit) p.push(part([-2, 0, -6, -0.5, 6, -4.5], tex, null, null, tint), part([0.5, 0, -6, 2, 6, -4.5], tex, null, null, tint), part([-2.5, 0, 1, 2.5, 3, 5], tex, null, null, tint));
  else p.push(...legs4(1.2, -5, 5, 2, 6, tex, st, null, tint));
  return p;
}
def('cat', { hp: 10, w: 0.6, h: 0.7, speed: 0.3, passive: true, damage: 3, targets: ['rabbit'], tameTargets: [], cat: 'misc', despawns: false,
  avoid: [[['player'], 16, 1.33]], tempt: FISH, tame: { items: FISH, chance: 1 / 3 }, healItems: FISH, drops: [['string', 0, 2]] },
  st => catModel(st, 'mob_cat', 'mob_cat_face', CAT[st.mob.variant || 0]),
  { init(m, o) { m.variant = o.variant !== undefined ? o.variant : rnd(0, CAT.length - 1); } });
def('ocelot', { hp: 10, w: 0.6, h: 0.7, speed: 0.3, passive: true, damage: 3, targets: ['chicken'], panic: 1.4,
  avoid: [[['player'], 16, 1.33]], tempt: FISH, spawnOn: ['grass_block'], drops: [] },
  st => catModel(st, 'mob_ocelot', 'mob_ocelot_face', null),
  {
    interact(m, P, hd) {
      if (!hd || !FISH.includes(hd.name) || m.trusting) return undefined;
      if (!P.creative) P.inv.consumeHeld();
      if (Math.random() < 1 / 3) { m.trusting = true; m.persistent = true; m.ents.puff(m.x, m.y + m.h, m.z, 7, [0.9, 0.2, 0.3], 0.6, 0.12); }
      else m.ents.puff(m.x, m.y + m.h, m.z, 7, [0.5, 0.5, 0.5], 0.6, 0.12);
      return true;
    },
  });

// ================================================================== big animals
def('panda', { hp: 20, w: 1.3, h: 1.25, speed: 0.15, kind: 'neutral', damage: 6, chase: 1.2, drops: [] },
  st => [
    ...legs4(4.5, -6.5, 6.5, 6, 9, 'mob_panda_b', st),
    part([-6.5, 9, -9.5, 6.5, 19, 9.5], TX('mob_panda_w', 'mob_panda_w'), null, null, st.mob.variant === 1 ? [0.75, 0.6, 0.45] : null),
    part([-6.6, 9, -3, 6.6, 15, 3], 'mob_panda_b'),
    part([-4.5, 10, -16, 4.5, 18, -9.5], TX('mob_panda_w', 'mob_panda_face'), [0, 14, -9.5], headRot(st)),
    part([-5.5, 17, -14, -3.5, 20, -12.5], 'mob_panda_b', [0, 14, -9.5], headRot(st)), part([3.5, 17, -14, 5.5, 20, -12.5], 'mob_panda_b', [0, 14, -9.5], headRot(st)),
  ],
  {
    init(m, o) { m.variant = o.variant !== undefined ? o.variant : (Math.random() < 0.05 ? 1 : Math.random() < 0.1 ? 2 : 0); }, // 1 brown, 2 worried
    attacked(m) { if (m.variant === 2) { m.panic = 100; m.goal = null; return false; } return true; },
  });
def('polar_bear', { hp: 30, w: 1.4, h: 1.4, speed: 0.25, kind: 'neutral', damage: 6, chase: 1.25, pack: true, targets: ['fox'], swimmer: true,
  spawnOn: ['grass_block', 'snow_block', 'ice', 'packed_ice'], drops: [['cod', 0, 2, 'cooked_cod', 0.75], ['salmon', 0, 2, 'cooked_salmon', 0.25]] },
  st => [
    ...legs4(4.5, -7, 7, 4, 10, 'mob_pbear', st),
    part([-7, 10, -12, 7, 22, 10], 'mob_pbear'),
    part([-3.5, 15, -18, 3.5, 22, -11], TX('mob_pbear', 'mob_pbear_face'), [0, 18, -11], headRot(st)),
    part([-2, 15, -20, 2, 18, -18], TX('mob_pbear', 'mob_pbear_snout'), [0, 18, -11], headRot(st)),
    part([-3.5, 22, -15, -1.5, 24, -14], 'mob_pbear', [0, 18, -11], headRot(st)), part([1.5, 22, -15, 3.5, 24, -14], 'mob_pbear', [0, 18, -11], headRot(st)),
    part([-1.5, 17, 10, 1.5, 20, 12], 'mob_pbear', [0, 20, 10], [0.3, swish(st, 0.2), 0]),                                                // stubby tail
  ],
  { tick(m) { m.bodyPitch = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) * 0.5 : 0; } });
def('goat', { hp: 10, w: 0.9, h: 1.3, speed: 0.2, passive: true, jump: 0.55, safeFall: 10, tempt: ['wheat'], milk: true,
  spawnOn: ['snow_block', 'stone', 'gravel', 'grass_block', 'packed_ice', 'calcite', 'dirt'], drops: [] },
  st => {
    const m = st.mob, hr = m.ram ? [0.6, st.headRel, 0] : headRot(st);
    return [
      ...legs4(2.5, -5, 5, 3, 10, 'mob_goat', st),
      part([-4.5, 10, -8, 4.5, 19, 8], 'mob_goat'),
      part([-2.5, 15, -14, 2.5, 22, -8], TX('mob_goat', 'mob_goat_face'), [0, 18, -8], hr),
      part([-2.5, 21, -11, -1, 26, -10], 'mob_goat_horn', [0, 18, -8], [hr[0] - 0.4, hr[1], 0]), part([1, 21, -11, 2.5, 26, -10], 'mob_goat_horn', [0, 18, -8], [hr[0] - 0.4, hr[1], 0]),
      part([-1, 12, -13, 1, 15, -12], 'mob_goat', [0, 18, -8], hr),
      part([-1, 9.5, -12.5, 1, 12.5, -11], 'mob_goat_horn', [0, 18, -8], hr),                                                            // beard
      part([-1, 15, 8, 1, 19, 9.5], 'mob_goat', [0, 19, 8.5], [0.4, swish(st, 0.3, 0.25), 0]),                                               // tail
    ];
  },
  {
    init(m) { m.ramCd = rnd(600, 6000); },
    ai(m, em) { // every 30-300 s: lower the head, then charge something nearby
      if (m.ram) {
        const T = m.ram.t;
        if (!living(T) || (isPlayer(T) && T.creative) || ++m.ram.n > 80) { m.ram = null; return true; }
        m.lookAt(T);
        if (m.ram.n < 20) { m.turnTo(yawTo(T.x - m.x, T.z - m.z)); return true; }
        m.moveTo(T.x, T.y, T.z, 2.5);
        if (m.dist(T) < m.w / 2 + (T.w || 0.6) / 2 + 0.5) {
          const dx = T.x - m.x, dz = T.z - m.z;
          if (isPlayer(T)) { T.lastAttackerName = 'Goat'; T.hurt(2, 'mob'); T.knockback(2.5 * 0.5, dx, dz); T.vy += 0.3; }
          else { T.hurt(2, false, dx, dz, 1.25, null, m); T.vy += 0.3; }
          m.ram = null; m.ramCd = rnd(600, 6000);
        }
        return true;
      }
      if (--m.ramCd <= 0 && !m.panic) {
        m.ramCd = rnd(600, 6000);
        const P = em.player;
        let T = P && P.alive && !P.creative && m.dist(P) > 3 && m.dist(P) < 15 && m.canSee(P) ? P : null;
        if (!T) T = nearest(m, em, e => e.isMob && !e.deathTime && e.type !== 'goat' && m.dist(e) > 3 && m.canSee(e), 15);
        if (T) { m.ram = { t: T, n: 0 }; return true; }
      }
      return false;
    },
  });
const LLAMA = [[0.93, 0.85, 0.7], [1, 1, 1], [0.55, 0.38, 0.25], [0.6, 0.6, 0.6]];
function llamaModel(st, decor) {
  const m = st.mob, c = LLAMA[m.variant || 0], hp = [0, 24, -8];
  const p = [
    ...legs4(3.5, -6, 6, 4, 14, 'mob_llama', st, null, c),
    part([-6, 14, -9, 6, 24, 9], 'mob_llama', null, null, c),
    part([-3, 20, -11, 3, 32, -6], 'mob_llama', hp, headRot(st), c),
    part([-3.5, 29, -16, 3.5, 35, -8], TX('mob_llama', 'mob_llama_face'), hp, headRot(st), c),
    part([-3, 35, -10, -1.5, 38, -9], 'mob_llama', hp, headRot(st), c), part([1.5, 35 + flick(st) * 1.5, -10, 3, 38 + flick(st) * 1.5, -9], 'mob_llama', hp, headRot(st), c),
    part([-1.5, 17, 9, 1.5, 23, 11], 'mob_llama', [0, 23, 10], [0.25, 0, swish(st, 0.2)], c),                                              // tail
  ];
  const cd = m.hcarpet && VF.ITEMS[m.hcarpet.id] ? CARPET[VF.ITEMS[m.hcarpet.id].name] : null; // a carpet replaces the trader's blanket
  if (cd || decor) {
    p.push(part([-6.5, 21, -9.5, 6.5, 24.5, 9.5], cd ? cd[0] : 'mob_white', null, null, cd ? null : decor));
    p.push(part([-6.6, 18, -6, 6.6, 21, 6], cd ? cd[0] : 'mob_white', null, null, cd ? [0.85, 0.85, 0.85] : decor.map(v => v * 0.85))); // the blanket hangs down the flanks
  }
  if (m.hchest) p.push(part([-9, 15, 2, -6, 21, 8], 'mob_hchest'), part([6, 15, 2, 9, 21, 8], 'mob_hchest'));
  return p;
}
const CARPET = { white_carpet: ['white_wool'], red_carpet: ['red_wool'], blue_carpet: ['blue_wool'], gray_carpet: ['gray_wool'] };
const llamaDef = extra => Object.assign({ hp: 22, w: 0.9, h: 1.87, speed: 0.175, kind: 'neutral', attack: 'spit', pack: true, targets: ['wolf'], avoidWild: true,
  ranged: { range: 20, draw: 1, interval: 40, keep: [4, 12] }, tempt: ['hay_block', 'wheat'], drops: [['leather', 0, 2]] }, extra);
// classic Llama: strength 1-3 (1-5 in 4% of llamas) sets the chest size (3 x strength); ridden until it accepts you like a
// horse, but even tamed it can't be steered. Wheat / hay heal, grow and add temper; a tamed llama fed hay breeds.
const llamaInit = (m, o) => {
  m.variant = o.variant !== undefined ? o.variant : rnd(0, 3); m.temper = 0;
  if (!o.restoring) { m.baseHp = m.maxHp = m.hp = rnd(15, 30); m.strength = 1 + Math.floor(Math.random() * (Math.random() < 0.04 ? 5 : 3)); }
};
const LLAMA_FOOD = { wheat: [2, 10, 3], hay_block: [10, 90, 6] };
const llamaRide = {
  interact(m, P, hd) {
    const name = hd && hd.name, take = () => { if (!P.creative) P.inv.consumeHeld(); };
    if (P.sneaking && m.tamed && !m.baby) { P.events.push({ type: 'open', ui: 'horse', mob: m }); return true; } // sneak + use: its inventory
    const food = LLAMA_FOOD[name];
    if (food) {
      if (name === 'hay_block' && m.tamed && !m.baby && !(m.love > 0) && !(m.loveCd > 0)) return undefined; // breeding (generic)
      let fed = false;
      if (m.hp < m.maxHp) { m.heal(food[0]); fed = true; }
      if (m.baby) { m.growTicks += food[1]; fed = true; }
      if (!m.tamed && (m.temper || 0) < 30) { m.temper = Math.min(30, (m.temper || 0) + food[2]); fed = true; } // the classic rules: a llama's temper tops out at 30
      if (fed) { take(); VF.sfx('eat', m.x, m.y + m.h, m.z, 0.6); m.ents.puff(m.x, m.y + m.h, m.z, 5, [0.8, 0.75, 0.3], 0.5, 0.08); return true; }
      return false;
    }
    if (m.baby) return false;
    if (hd && m.tamed && equipHorse(m, hd)) { take(); return true; } // carpet, chest
    if (m.rider) return false;
    P.startRiding(m); return true;
  },
  die(m, attacker, ents) {
    if (!ents) return;
    if (m.hcarpet) ents.spawnItem(m.x, m.y + 1, m.z, m.hcarpet);
    if (m.hchest) { ents.spawnItem(m.x, m.y + 1, m.z, VF.makeStack('chest')); for (const it of m.hitems || []) if (it) ents.spawnItem(m.x, m.y + 1, m.z, it); }
    m.hcarpet = null; m.hchest = false; m.hitems = null;
  },
};
const llamaRestore = (m, o) => { m.baseHp = m.maxHp = Math.max(15, o.hp || 22); if (!(m.strength >= 1)) m.strength = 1 + Math.floor(Math.random() * 3); };
def('llama', llamaDef({ llama: true }), st => llamaModel(st, null), Object.assign({ init: llamaInit, restore: llamaRestore }, llamaRide));
def('trader_llama', llamaDef({ cat: 'misc', despawns: false, llama: true }), st => llamaModel(st, [0.25, 0.35, 0.8]), {
  ...llamaRide, init: llamaInit, restore: llamaRestore,
  tick(m) { if (m.leader && (m.leader.dead || m.leader.deathTime)) { if (m.leader.despawned) m.dead = true; m.leader = null; } },
});
// Horse model: the neck leans forward about 30 degrees from its base on the chest and the head sits at its top,
// so the head points forward and down (all neck and head parts turn together about the neck base).
// Coats (horse variant 0-4): black & white, white, brown & white, black, brown (textures mob_horse_v<n>_*).
const NECK_TILT = -0.52;
function horseModel(o) {
  return st => {
    const m = st.mob, hr = headRot(st), ear = o.ear || 3, np = [0, 19, -9], nr = [hr[0] + NECK_TILT, hr[1], 0];
    let tex = o.tex, eye = o.tex + '_eye', nose = o.tex + '_nose', mane = o.mane || 'mob_horse_mane';
    if (o.coats) { const v = 'mob_horse_v' + ((m.variant || 0) % 5); tex = v; eye = v + '_eye'; nose = v + '_nose'; mane = v + '_mane'; }
    const ha = m.harmor && VF.ITEMS[m.harmor.id], at = ha && ha.horseTint, arm = at ? { tex: 'mob_harmor', tint: at } : null;
    return [
      ...legs4(3.5, -8, 8, 4, 11, tex, st, arm),
      part([-5, 11, -11, 5, 21, 11], tex),
      part([-2, 17, -12, 2, 33, -5], tex, np, nr),                                  // neck
      part([-1, 19, -5, 1, 35, -3], mane, np, nr),                                  // mane along the back of the neck
      part([-3, 28, -17, 3, 33, -10], TX(tex, tex, { side: eye }), np, nr),         // skull, eyes on the sides
      part([-2, 28, -22, 2, 32, -17], TX(tex, nose), np, nr),                       // muzzle
      part([-2.5, 33, -11, -1, 33 + ear, -10], tex, np, nr), part([1, 33 + flick(st), -11, 2.5, 33 + ear + flick(st), -10], tex, np, nr),
      part([-1.5, 12, 11, 1.5, 20, 13], mane, [0, 20, 11], [0.5 + Math.sin(st.age * 0.08) * 0.05, 0, swish(st, 0.3, 0.1)]),
      ...(m.saddled ? [part([-5.5, 20.5, -5, 5.5, 22, 4], 'mob_saddle'), part([-6, 14, -1, -5, 20.5, 0], 'mob_saddle'), part([5, 14, -1, 6, 20.5, 0], 'mob_saddle')] : []),
      ...(at ? [ // horse armor: a plated cover over the chest and flanks, the neck and the face
        part([-5.6, 13, -11.6, 5.6, 21.3, -2], 'mob_harmor', null, null, at),
        part([-5.6, 12, 4, 5.6, 21.3, 11.6], 'mob_harmor', null, null, at),
        part([-2.6, 16.5, -12.6, 2.6, 30, -4.6], 'mob_harmor', np, nr, at),
        part([-3.5, 28.6, -17.5, 3.5, 33.6, -11.5], 'mob_harmor', np, nr, at),
        part([-2.5, 29.5, -22.5, 2.5, 32.5, -17], 'mob_harmor', np, nr, at),
      ] : []),
      ...(m.hchest ? [part([-8, 13, 3, -5, 19, 9], 'mob_hchest'), part([5, 13, 3, 8, 19, 9], 'mob_hchest')] : []), // donkey / mule saddlebags
    ];
  };
}
// Horse stats (classic rolls, but health is 12-28 = 4 hearts under to 4 hearts over a player's 20):
// speed 0.17-0.3375 (the classic low end is 0.1125, raised so every horse beats a sprinting player, about 5.6 m/s; ridden,
// 0.17 is about 7.5 m/s and 0.3375 about 14.9 m/s), jump strength 0.4-1.0 (donkeys and mules: 0.175 / 0.5).
// Health and jump are base + 3 random rolls (middling values common); speed is skewed toward fast (fastRoll). Foals inherit (the classic rules): the parents' average, varied by up to
// half of (parent gap + 30% of the range), reflected back inside the range.
// Taming: ride it until it accepts you (temper); feeding raises temper. Sneak + use with an empty hand takes the saddle off.
const HORSE_FOOD = { sugar: [1, 30, 3], wheat: [2, 20, 3], hay_block: [20, 180, 0], apple: [3, 60, 3], golden_carrot: [4, 60, 5], golden_apple: [10, 240, 10] };
const HORSE_RANGE = { hpMax: [12, 28], moveSpeed: [0.17, 0.3375], jumpStr: [0.4, 1.0] };
const roll3 = (lo, hi) => lo + (hi - lo) * (Math.random() + Math.random() + Math.random()) / 3;
// square root of the 3-roll average: typical horses sit about 70% of the way up the range
const fastRoll = (lo, hi) => lo + (hi - lo) * Math.sqrt((Math.random() + Math.random() + Math.random()) / 3);
const setHorseHp = (m, v) => { m.hpMax = v; m.baseHp = m.maxHp = Math.round(v); m.hp = m.maxHp; };
const inherit = (a, b, lo, hi) => {
  const spread = Math.abs(a - b) + (hi - lo) * 0.3, off = (Math.random() + Math.random() + Math.random()) / 3 - 0.5;
  let v = (a + b) / 2 + spread * off;
  if (v > hi) v = hi - (v - hi); else if (v < lo) v = lo + (lo - v);
  return VF.clamp(v, lo, hi);
};
// Coat tendencies for spawned and summoned horses (not bred foals): white = fast with mid-high health, brown & white =
// high jump and high health, black & white and black = wildcards (anything from the bottom to the top of every range),
// brown = ordinary rolls. Each entry: [from, to] as fractions of the stat's range, null = the normal roll.
const COAT_STATS = {
  1: { moveSpeed: [0.6, 1], hpMax: [0.45, 0.9] },
  2: { jumpStr: [0.55, 1], hpMax: [0.55, 1] },
  0: 'wild', 3: 'wild',
};
function coatStats(m) {
  const c = COAT_STATS[m.variant]; if (!c) return;
  for (const k in HORSE_RANGE) {
    const [lo, hi] = HORSE_RANGE[k];
    let v;
    if (c === 'wild') v = lo + (hi - lo) * Math.random();                 // flat: extremes as likely as the middle
    else if (c[k]) v = lo + (hi - lo) * (c[k][0] + (c[k][1] - c[k][0]) * (Math.random() + Math.random() + Math.random()) / 3);
    else continue;
    if (k === 'hpMax') setHorseHp(m, v); else m[k] = v;
  }
}
const horseHp = {
  init(m, o) {
    if (!o.restoring) setHorseHp(m, roll3(12, 28));
    if (m.type === 'horse') { m.moveSpeed = fastRoll(0.17, 0.3375); m.jumpStr = roll3(0.4, 1.0); }
    else if (m.type === 'donkey' || m.type === 'mule') { m.moveSpeed = 0.175; m.jumpStr = 0.5; }
    m.temper = 0;
  },
  restore(m, o) {
    m.baseHp = m.maxHp = Math.round(m.hpMax || VF.clamp(o.hp || 20, 12, 28));
    if (m.type === 'horse' && !(m.moveSpeed >= 0.17)) m.moveSpeed = fastRoll(0.17, 0.3375); // horses saved with the old, slower range
  },
  // foal: health (and a horse foal's speed and jump) from both parents; donkeys and mules keep fixed speed and jump
  bred(b, p1, p2) {
    for (const k in HORSE_RANGE) {
      if (k !== 'hpMax' && b.type !== 'horse') continue;
      const [lo, hi] = HORSE_RANGE[k], a = p1[k] !== undefined ? p1[k] : roll3(lo, hi), c = p2[k] !== undefined ? p2[k] : roll3(lo, hi);
      const v = inherit(a, c, lo, hi);
      if (k === 'hpMax') setHorseHp(b, v); else b[k] = v;
    }
  },
  interact(m, P, hd) {
    if (m.def.undead && !m.tamed) return false;
    const name = hd && hd.name, take = () => { if (!P.creative) P.inv.consumeHeld(); };
    if (P.sneaking && m.tamed && !m.baby) { P.events.push({ type: 'open', ui: 'horse', mob: m }); return true; } // sneak + use: the horse's inventory
    const food = HORSE_FOOD[name];
    if (food) {
      const golden = name === 'golden_carrot' || name === 'golden_apple';
      if (golden && m.tamed && !m.baby && !(m.love > 0) && !(m.loveCd > 0) && m.type !== 'mule') return undefined; // breeding (generic)
      let fed = false;
      if (m.hp < m.maxHp && food[0]) { m.heal(food[0]); fed = true; }
      if (m.baby && food[1]) { m.growTicks += food[1]; fed = true; }
      if (!m.tamed && food[2] && (m.temper || 0) < 100) { m.temper = Math.min(100, (m.temper || 0) + food[2]); fed = true; }
      if (fed) { take(); VF.sfx('eat', m.x, m.y + m.h, m.z, 0.6); m.ents.puff(m.x, m.y + m.h, m.z, 5, [0.6, 0.8, 0.3], 0.5, 0.08); return true; }
      if (!m.tamed || m.baby) return false;
    }
    if (m.baby) return false;
    if (hd && m.tamed && equipHorse(m, hd)) { take(); return true; } // saddle, horse armor, chest (donkeys and mules)
    if (m.rider) return false;
    P.startRiding(m); return true;
  },
  die(m, attacker, ents) {
    if (!ents) return;
    if (m.saddled) ents.spawnItem(m.x, m.y + 1, m.z, VF.makeStack('saddle'));
    if (m.harmor) ents.spawnItem(m.x, m.y + 1, m.z, m.harmor);
    if (m.hchest) { ents.spawnItem(m.x, m.y + 1, m.z, VF.makeStack('chest')); for (const it of m.hitems || []) if (it) ents.spawnItem(m.x, m.y + 1, m.z, it); }
    m.saddled = false; m.harmor = null; m.hchest = false; m.hitems = null;
  },
};
// Pigs (classic Pig): a saddle on an adult; then use (not sneaking, not holding its food) to ride. Steering and boosting with a
// carrot on a stick: mobs.js riddenTick and player.js useMain. The saddle drops when it dies.
HOOKS.pig = Object.assign(HOOKS.pig || {}, {
  interact(m, P, hd) {
    const name = hd && hd.name;
    if (m.baby || (VF.BREED.pig || []).includes(name)) return undefined; // food: breeding and growing (generic)
    if (name === 'saddle' && !m.saddled) { m.saddled = true; m.persistent = true; if (!P.creative) P.inv.consumeHeld(); VF.sfx('saddle', m.x, m.y + 1, m.z, 0.8); return true; }
    if (m.saddled && !m.rider && !P.sneaking) { P.startRiding(m); return true; }
    return undefined;
  },
  die(m, attacker, ents) { if (m.saddled && ents) ents.spawnItem(m.x, m.y + 1, m.z, VF.makeStack('saddle')); m.saddled = false; },
});
// Horse gear (classic inventory): a saddle on any tamed adult, armor on horses only, a 15-slot chest on donkeys
// and mules. Returns true when the stack was taken (the caller removes it from the player or dispenser).
const canArmor = m => m.type === 'horse';
const canChest = m => m.type === 'donkey' || m.type === 'mule' || !!m.def.llama;
const chestSize = m => m.def.llama ? 3 * Math.max(1, Math.min(5, m.strength || 1)) : 15; // llamas: 3 x strength (the classic rules)
function equipHorse(m, st) {
  const d = VF.ITEMS[st.id]; if (!d || m.baby || !m.tamed || m.deathTime) return false;
  if (d.name === 'saddle' && !m.saddled && !m.def.llama) { m.saddled = true; VF.sfx('saddle', m.x, m.y + 1, m.z, 0.8); return true; }
  if (d.horseArmor && canArmor(m) && !m.harmor) { m.harmor = VF.copyStack(st, 1); VF.sfx('saddle', m.x, m.y + 1, m.z, 0.8, 0.7); return true; }
  if (d.name === 'chest' && canChest(m) && !m.hchest) { m.hchest = true; m.hitems = new Array(chestSize(m)).fill(null); VF.sfx('chest_open', m.x, m.y + 1, m.z, 0.6); return true; }
  if (d.name.endsWith('_carpet') && m.def.llama && !m.hcarpet) { m.hcarpet = VF.copyStack(st, 1); VF.sfx('saddle', m.x, m.y + 1, m.z, 0.6, 1.3); return true; }
  return false;
}
// a dispenser puts a saddle or horse armor on a tamed horse standing in the block in front
function dispenseHorse(em, fx, fy, fz, st) {
  for (const e of em.list) {
    if (!e.isMob || !HORSE_TYPES.includes(e.type) || e.deathTime || e.dead) continue;
    if (Math.abs(e.x - (fx + 0.5)) < 1 + e.w / 2 && Math.abs(e.z - (fz + 0.5)) < 1 + e.w / 2 && e.y < fy + 1 && e.y + e.h > fy && equipHorse(e, st)) return true;
  }
  return false;
}
const HORSE_TYPES = ['horse', 'donkey', 'mule', 'skeleton_horse', 'zombie_horse', 'llama', 'trader_llama', 'camel', 'camel_husk'];
VF.HorseGear = { equip: equipHorse, dispense: dispenseHorse, canArmor, canChest, TYPES: HORSE_TYPES,
  isHorse: m => !!m && m.isMob && HORSE_TYPES.includes(m.type) };
const horseDef = extra => Object.assign({ aiInput: 0.6, hooves: true, hp: 22, w: 1.4, h: 1.6, speed: 0.225, passive: true, panic: 1.2, wanderSpeed: 0.7, tempt: ['golden_apple', 'apple', 'hay_block'], drops: [['leather', 0, 2]] }, extra);
def('horse', horseDef({}), horseModel({ tex: 'mob_horse', coats: true }),
  Object.assign({}, horseHp, { init(m, o) {
    horseHp.init(m, o); m.variant = (o.variant !== undefined ? o.variant : rnd(0, 4)) % 5;
    if (!o.restoring) coatStats(m); // spawned or summoned; a bred foal's stats are then replaced by its parents' (bred)
  } }));
def('donkey', horseDef({ speed: 0.175, h: 1.5 }), horseModel({ tex: 'mob_donkey', face: 'mob_donkey_face', ear: 5, mane: 'mob_donkey' }), horseHp);
def('mule', horseDef({ speed: 0.175 }), horseModel({ tex: 'mob_mule', face: 'mob_mule_face', ear: 5, mane: 'mob_mule' }), horseHp);
def('skeleton_horse', horseDef({ hp: 15, speed: 0.2, undead: true, swimmer: true, cat: 'misc', tempt: [], drops: [['bone', 0, 2]] }),
  horseModel({ tex: 'mob_shorse', face: 'mob_shorse_face', mane: 'mob_shorse' }), horseHp);
def('zombie_horse', horseDef({ hp: 15, speed: 0.2, undead: true, cat: 'misc', tempt: [], drops: [['rotten_flesh', 0, 2]] }),
  horseModel({ tex: 'mob_zhorse', face: 'mob_zhorse_face', mane: 'mob_zhorse' }), horseHp);
// Camel (classic Camel): no taming; a saddle on an adult lets you ride it. Two seats: you sit in front, and a mob you hold on a
// lead can be put in the back seat (house rule; classic seats a second player). Sprint for +0.1 speed; hold jump to charge a
// dash (the classic rules: look direction x 22.2 x power x speed, up 1.43 x power x 0.42), then 55 ticks of cooldown.
const CAMEL_SEAT_Y = 1.67, CAMEL_FRONT = 0.45, CAMEL_BACK = 0.6, CAMEL_DASH_CD = 55;
const camelSit = m => m.sitting ? 14 / 16 : 0;
const camelSeat = (m, back) => { const s = Math.sin(m.yaw), c = Math.cos(m.yaw), k = back ? -CAMEL_BACK : CAMEL_FRONT; return [-s * k, CAMEL_SEAT_Y - camelSit(m), -c * k]; };
function camelUnload(m) { // the back-seat mob climbs down beside the camel
  const e = m.passenger; if (!e) return false;
  m.passenger = null; e.cart = null;
  const s = Math.sin(m.yaw), c = Math.cos(m.yaw), d = m.w / 2 + e.w / 2 + 0.3;
  for (const side of [1, -1]) {
    const x = m.x + c * d * side, z = m.z - s * d * side;
    if (VF.Physics.boxFree(m.world, [x - e.w / 2, m.y, z - e.w / 2, x + e.w / 2, m.y + e.h, z + e.w / 2])) { e.x = x; e.y = m.y; e.z = z; break; }
    if (side === -1) { e.x = m.x - s * (m.w / 2 + e.w); e.y = m.y; e.z = m.z - c * (m.w / 2 + e.w); }
  }
  e.vx = e.vy = e.vz = 0; e.fallDistance = 0; e.savePrev(); e.pickCd = 40;
  return true;
}
function camelDash(m, pw) {
  const k = 22.2222 * pw * m.speedAttr * CAMEL_DASH_K;
  m.vx += -Math.sin(m.yaw) * k; m.vz += -Math.cos(m.yaw) * k; m.vy = 1.4285 * pw * 0.42;
  m.dashCd = CAMEL_DASH_CD; m.dashing = true; m.jumpY = m.y;
  VF.sfx('camel_dash', m.x, m.y + 1, m.z, 0.8);
}
const camelHooks = {
  init(m) { m.tamed = true; m.jumpStr = 0.42; },
  restore(m) { m.tamed = true; m.jumpStr = 0.42; },
  ai(m) { // camels sometimes sit down for a while
    if (m.sitT > 0 && --m.sitT > 0 && !m.panic) { m.sitting = true; return true; }
    m.sitT = 0; m.sitting = false;
    if (Math.random() < 1 / 2000 && m.onGround) { m.sitT = rnd(400, 1200); m.sitting = true; return true; }
    return false;
  },
  tick(m) {
    if (m.dashCd > 0) m.dashCd--;
    if (m.dashing && m.onGround && m.dashCd < CAMEL_DASH_CD - 2) m.dashing = false;
    const e = m.passenger;
    if (e) {
      if (e.dead || e.deathTime || e.cart !== m) m.passenger = null;
      else { e.yaw = e.pyaw = m.yaw; e.headYaw = m.headYaw; }
    }
  },
  interact(m, P, hd) {
    const name = hd && hd.name;
    if (m.baby) return undefined;
    if (P.sneaking && !hd && m.passenger) { camelUnload(m); VF.sfx('saddle', m.x, m.y + 1, m.z, 0.5, 1.2); return true; }
    if (P.sneaking) { P.events.push({ type: 'open', ui: 'horse', mob: m }); return true; }
    if (name === 'saddle' && !m.saddled) { if (equipHorse(m, hd)) { if (!P.creative) P.inv.consumeHeld(); return true; } }
    if (hd && hd.food) return undefined; // cactus: breeding / healing (generic)
    // a mob on your lead gets into the back seat (the lead comes back to you)
    if (!m.passenger && P.ents) {
      let best = null, bd = 8;
      for (const e of P.ents.list) {
        if (!e.isMob || !e.leashP || e === m || e.dead || e.deathTime || e.cart || e.rider || e.w > 1.5 || e.def.flies || e.def.aquatic) continue;
        const d = Math.hypot(e.x - m.x, e.z - m.z); if (d < bd) { bd = d; best = e; }
      }
      if (best) {
        best.leashP = false; if (!P.creative && P.inv.add(VF.makeStack('lead'))) P.ents.spawnItem(P.x, P.eyeY, P.z, VF.makeStack('lead'));
        if (best.sitting !== undefined && !best.owned) best.sitting = false;
        m.passenger = best; best.cart = m; best.path = null;
        VF.sfx('saddle', m.x, m.y + 1, m.z, 0.5, 1.2); return true;
      }
    }
    if (!m.saddled) { if (P.events && !hd) P.events.push({ type: 'msg', text: 'Put a saddle on the camel to ride it' }); return hd ? undefined : true; }
    if (m.rider) return false;
    m.sitting = false; m.sitT = 0; P.startRiding(m); return true;
  },
  // ridden with a saddle (mobs.js riddenTick)
  ride(m, P, inp) {
    m.sitting = false; m.sitT = 0;
    m.yaw = P.yaw; m.headYaw = P.yaw; m.headPitch = 0;
    let f = inp.fwd || 0; if (f < 0) f *= 0.25;
    m.fwd = f; m.side = (inp.strafe || 0) * 0.5;
    m.mod = inp.sprint && f > 0 && !(m.dashCd > 0) ? (0.09 + 0.1) / 0.09 : 1; // the classic rules: sprinting adds 0.1 to the ridden speed
    if (m.inWater) { if (inp.jump) m.vy = Math.max(m.vy, 0.1); m.jumpCharge = 0; return; }
    if (inp.jump && !(m.dashCd > 0) && m.onGround) m.jumpCharge = Math.min(40, (m.jumpCharge || 0) + 1);
    else if (m.jumpCharge > 0) {
      if (m.onGround && !(m.dashCd > 0)) {
        const t = m.jumpCharge, sc = t < 10 ? t * 0.1 : 0.8 + 2 / (t - 9) * 0.1, pw = sc >= 0.9 ? 1 : 0.4 + 0.4 * sc / 0.9;
        camelDash(m, pw);
      }
      m.jumpCharge = 0;
    }
  },
  die(m, attacker, ents) {
    if (m.passenger) camelUnload(m);
    if (m.saddled && ents) ents.spawnItem(m.x, m.y + 1, m.z, VF.makeStack('saddle')); m.saddled = false;
  },
};
const CAMEL_DASH_K = 0.7; // the classic impulse scaled down for our movement code: a full dash covers about 9 blocks
def('camel', { hp: 32, w: 1.7, h: 2.375, speed: 0.09, wanderSpeed: 2, temptSpeed: 2.5, panic: 4, passive: true, step: 1.5, cat: 'misc', despawns: false, tempt: ['cactus'], drops: [],
    riderAt: m => camelSeat(m, false), seatOf: m => camelSeat(m, !!m.rider) }, // a lone mob passenger takes the front seat
  camelModel('mob_camel', 'mob_camel_face'), camelHooks);
function camelModel(tex, face) { return st => {
    const m = st.mob, sit = m.sitting ? -14 : 0, hp = [0, 30 + sit, -11];
    const p = [
      part([-7, 21 + sit, -11, 7, 33 + sit, 11], tex),
      part([-4.5, 33 + sit, -4.5, 4.5, 38 + sit, 4.5], tex),
      part([-2.5, 28 + sit, -16, 2.5, 41 + sit, -11], tex, hp, headRot(st)),
      part([-3.5, 38 + sit, -23, 3.5, 44 + sit, -13], TX(tex, face), hp, headRot(st)),
      part([-1, 22 + sit, 11, 1, 32 + sit, 12], tex, [0, 32 + sit, 11.5], [0.15, 0, swish(st, 0.15)]),
    ];
    if (!m.sitting) p.push(...legs4(4.5, -8, 8, 4, 21, tex, st));
    if (m.saddled) p.push( // a blanket over the back and hump, two seat pads and girth straps
      part([-7.3, 32.6, -10.5, 7.3, 33.6, 10.5].map((v, i) => i === 1 || i === 4 ? v + sit : v), 'mob_saddle'),
      part([-4.8, 33 + sit, -4.8, 4.8, 38.6 + sit, 4.8], 'mob_saddle'),
      part([-4, 33.6 + sit, -10, 4, 34.6 + sit, -5], 'mob_saddle'), part([-4, 33.6 + sit, 5, 4, 34.6 + sit, 10], 'mob_saddle'),
      part([-7.4, 23 + sit, -1, -7.1, 32.6 + sit, 1], 'mob_saddle'), part([7.1, 23 + sit, -1, 7.4, 32.6 + sit, 1], 'mob_saddle'));
    return p;
  }; }
// Camel husk (classic "Mounts of Mayhem" style): an undead camel that spawns at night in deserts with a husk in the saddle.
// The husk picks the target and strikes from the saddle (mobs.js mountedAI); the camel husk carries it there and dashes in
// from 5-11 blocks. Without its rider it behaves like a camel: saddle it and ride it (it never needs taming).
const CAMEL_HUSK_CHASE = 3.7; // AI speed modifier while carrying its husk to a target (about 5 blocks/s: a sprinting player gets away)
const hostileDriver = m => { const D = m.passenger; return D && !D.dead && !D.deathTime && D.def.kind === 'hostile' ? D : null; };
def('camel_husk', { hp: 32, w: 1.7, h: 2.375, speed: 0.09, wanderSpeed: 2, temptSpeed: 2.5, passive: true, undead: true, step: 1.5, cat: 'monster', despawns: true,
    tempt: ['rotten_flesh'], drops: [['rotten_flesh', 0, 2]], mount: true,
    riderAt: m => camelSeat(m, false), seatOf: m => camelSeat(m, !!m.rider) },
  camelModel('mob_camel_husk', 'mob_camel_husk_face'),
  Object.assign({}, camelHooks, {
    init(m, o) { camelHooks.init(m); if (!o.restoring) m.wantRider = true; },
    tick(m, em) {
      if (m.wantRider) { // the husk rider arrives with it (natural spawns, spawn eggs and /summon)
        m.wantRider = false;
        const h = em.spawnMob('husk', m.x, m.y + 1.7, m.z, m.yaw, { baby: false });
        if (h) { m.passenger = h; h.cart = m; }
      }
      camelHooks.tick(m, em);
    },
    ai(m, em) {
      const D = hostileDriver(m);
      if (!D || m.rider) return camelHooks.ai(m);
      m.sitting = false; m.sitT = 0;
      const T = D.target;
      if (!T || T.dead || T.alive === false) return false; // no target: wander like a camel
      const dx = T.x - m.x, dz = T.z - m.z, d = Math.hypot(dx, dz);
      if (d > 1.2 + m.w / 2) m.pathTo(T.x, T.y, T.z, CAMEL_HUSK_CHASE); else { m.fwd = 0; m.turnTo(yawTo(dx, dz)); }
      if (d > 5 && d < 11 && !(m.dashCd > 0) && m.onGround && D.canSee(T) && Math.random() < 0.05) {
        m.yaw = yawTo(dx, dz); camelDash(m, 0.8);
      }
      return true;
    },
    interact(m, P, hd) {
      if (hostileDriver(m)) return hd && hd.food ? undefined : false; // its husk won't let you on
      const r = camelHooks.interact(m, P, hd);
      if (m.saddled) m.persistent = true; // a saddled camel husk stays
      return r;
    },
  }));
def('snuffler', { hp: 14, w: 1.9, h: 1.75, speed: 0.1, wanderSpeed: 1.5, passive: true, cat: 'misc', despawns: false, drops: [] },
  st => {
    const m = st.mob, s = swing(st), dig = m.dig > 0 ? 0.7 + Math.sin(st.age * 0.8) * 0.15 : 0, hp = [0, 18, -18];
    const p = [
      part([-12.5, 8, -18, 12.5, 26, 18], TX('mob_snuffler', 'mob_snuffler', { top: 'mob_snuffler_moss' })),
      part([-6.5, 10, -28, 6.5, 22, -18], TX('mob_snuffler', 'mob_snuffler_face'), hp, [dig || st.pitch, st.headRel, 0]),
      part([-4, 8, -31, 4, 13, -28], TX('mob_snuffler', 'mob_snuffler_nose'), hp, [dig || st.pitch, st.headRel, 0]),
    ];
    for (const [z, sg] of [[-10, 1], [0, -1], [10, 1]]) for (const x of [-10, 10]) p.push(part([x - 2.5, 0, z - 2.5, x + 2.5, 8, z + 2.5], 'mob_snuffler', [x, 8, z], [s * sg * (x > 0 ? 1 : -1), 0, 0]));
    return p;
  },
  { idle(m, em) { // stops to sniff and dig in the soil
      if (m.dig > 0) {
        if (--m.dig % 10 === 0) em.puff(m.x - Math.sin(m.yaw) * 1.6, m.y + 0.1, m.z - Math.cos(m.yaw) * 1.6, 4, [0.45, 0.33, 0.22], 0.6, 0.1);
        return true;
      }
      if (m.onGround && Math.random() < 1 / 400) {
        const b = VF.BLOCKS[id(m.world.getBlock(Math.floor(m.x), Math.floor(m.y) - 1, Math.floor(m.z)))].name;
        if (['grass_block', 'dirt', 'podzol', 'coarse_dirt'].includes(b)) { m.dig = 120; m.goal = null; return true; }
      }
      return false;
    } });
def('armadillo', { hp: 12, w: 0.7, h: 0.65, speed: 0.14, wanderSpeed: 1.2, panic: 2, passive: true, tempt: ['spider_eye'],
  spawnOn: ['grass_block', 'red_sand', 'coarse_dirt', 'sand', 'terracotta', 'orange_terracotta', 'yellow_terracotta', 'brown_terracotta', 'red_terracotta', 'white_terracotta', 'light_gray_terracotta'], drops: [] },
  st => {
    const m = st.mob;
    if (m.rolled) return [part([-4, 0, -4, 4, 8, 4], 'mob_armadillo')];
    return [
      ...legs4(2.5, -3.5, 3.5, 2, 3, 'mob_arm_skin', st),
      part([-4, 3, -6, 4, 10, 5], 'mob_armadillo'),
      part([-1.5, 4, -9.5, 1.5, 8, -6], TX('mob_arm_skin', 'mob_arm_face'), [0, 6, -6], headRot(st)),
      part([-1.5, 8, -7.5, -0.5, 10.5, -7], 'mob_arm_skin', [0, 6, -6], headRot(st)), part([0.5, 8, -7.5, 1.5, 10.5, -7], 'mob_arm_skin', [0, 6, -6], headRot(st)),
      part([-0.5, 3, 5, 0.5, 4, 9], 'mob_armadillo', [0, 4, 5], [-0.3, 0, 0]),
    ];
  },
  {
    init(m) { m.scuteTime = rnd(6000, 12000); m.rollT = 0; },
    tick(m, em) {
      if (--m.scuteTime <= 0) { em.spawnItem(m.x, m.y + 0.3, m.z, VF.makeStack('armadillo_scute')); m.scuteTime = rnd(6000, 12000); }
      const P = em.player;
      const threat = m.hurtTime > 0 || (P && P.alive && !P.creative && m.dist(P) < 7 && (P.sprinting || Math.hypot(P.x - P.px, P.z - P.pz) > 0.15)) ||
        em.list.some(e => e.isMob && e.def.undead && !e.deathTime && m.dist(e) < 7);
      if (threat) m.rollT = 60; else if (m.rollT > 0) m.rollT--;
      m.rolled = m.rollT > 0;
    },
    ai(m) { if (m.rolled) { m.goal = null; return true; } return false; },
    hurt(m, a) { return m.rolled ? Math.max(0, (a - 1) / 2) : a; },
  });
def('fungal_cow', { hp: 10, w: 0.9, h: 1.4, speed: 0.2, passive: true, panic: 2, tempt: ['wheat'], temptSpeed: 1.25, milk: true, cat: 'creature', spawnOn: ['mycelium', 'grass_block'],
  drops: [['beef', 1, 3, 'cooked_beef'], ['leather', 0, 2]] },
  st => {
    const shroom = (x, y, z, hp, rot) => [part([x - 2, y, z - 0.2, x + 2, y + 4, z + 0.2], 'mob_mush', hp, rot), part([x - 0.2, y, z - 2, x + 0.2, y + 4, z + 2], 'mob_mush', hp, rot)];
    return [
      ...legs4(4, -6, 7, 4, 12, 'mob_moosh', st),
      part([-6, 12, -9, 6, 22, 9], 'mob_moosh'),
      ...(st.mob.baby ? [] : [part([-2.5, 10.5, 2, 2.5, 12, 6.5], 'mob_cow_udder')]),
      part([-6.5, 19.5 + flick(st), -12.5, -4, 21, -11.5], 'mob_moosh', [0, 19, -9], headRot(st)), part([4, 19.5, -12.5, 6.5, 21, -11.5], 'mob_moosh', [0, 19, -9], headRot(st)),
      part([-0.5, 12.5, 9, 0.5, 21.5, 10], 'mob_moosh', [0, 21.5, 9.5], [0.12, 0, swish(st)]), part([-1, 11, 8.8, 1, 13.5, 10.2], 'mob_cow_tuft', [0, 21.5, 9.5], [0.12, 0, swish(st)]),
      part([-4, 15, -15, 4, 23, -9], TX('mob_moosh', 'mob_moosh_face'), [0, 19, -9], headRot(st)),
      part([-2.5, 15, -16, 2.5, 18.5, -15], 'mob_cow_muzzle', [0, 19, -9], headRot(st)),
      part([-5.5, 21, -13, -4, 24, -12], 'mob_cow_horn', [0, 19, -9], headRot(st)), part([4, 21, -13, 5.5, 24, -12], 'mob_cow_horn', [0, 19, -9], headRot(st)),
      ...shroom(-2, 22, -3), ...shroom(2, 22, 4), ...shroom(0, 23, -12, [0, 19, -9], headRot(st)),
    ];
  },
  { interact(m, P, hd) {
      if (!hd) return undefined;
      if (hd.name === 'bowl') { giveHeld(P, 'mushroom_stew'); return true; }
      if (hd.name === 'shears') { // becomes a plain cow and drops its mushrooms
        m.dead = true; P.damageHeld(1);
        m.ents.spawnMob('cow', m.x, m.y, m.z, m.yaw, { persistent: true });
        m.ents.puff(m.x, m.y + 0.8, m.z, 12, [0.8, 0.2, 0.2], 1, 0.15);
        m.ents.spawnItem(m.x, m.y + 1.2, m.z, VF.makeStack('red_mushroom', 5));
        return true;
      }
      return undefined;
    } });

// ================================================================== villagers, sentinels
const ROBE = { plains: [0.55, 0.4, 0.3], desert: [0.85, 0.7, 0.45], savanna: [0.75, 0.45, 0.25], taiga: [0.4, 0.33, 0.28], snowy_plains: [0.85, 0.9, 0.95], swamp: [0.3, 0.45, 0.3], jungle: [0.4, 0.55, 0.3] };
const PROF = { none: null, armorer: [0.2, 0.2, 0.22], butcher: [0.95, 0.95, 0.95], cartographer: [0.85, 0.8, 0.6], cleric: [0.55, 0.2, 0.6], farmer: [0.85, 0.75, 0.45],
  fisherman: [0.3, 0.45, 0.25], fletcher: [0.7, 0.6, 0.4], leatherworker: [0.55, 0.35, 0.2], librarian: [0.9, 0.9, 0.85], mason: [0.3, 0.3, 0.32],
  shepherd: [0.8, 0.8, 0.8], toolsmith: [0.25, 0.25, 0.3], weaponsmith: [0.15, 0.15, 0.15], nitwit: [0.3, 0.55, 0.3] };
const PROF_NAMES = Object.keys(PROF);
VF.VILLAGER_PROFS = PROF_NAMES;
// villager-shaped body: robe, crossed arms, tall head with a big nose
function villagerModel(st, o) {
  const m = st.mob, s = swing(st), hr = m.shake > 0 ? [st.pitch, st.headRel + Math.sin(m.shake * 1.2) * 0.4, 0] : headRot(st), hp = [0, 24, 0];
  const p = [
    part([-4, 0, -2, 0, 12, 2], o.legs || o.robe, [-2, 12, 0], [s, 0, 0], o.robeTint), part([0, 0, -2, 4, 12, 2], o.legs || o.robe, [2, 12, 0], [-s, 0, 0], o.robeTint),
    part([-4, 12, -3, 4, 24, 3], o.robe, null, null, o.robeTint),
    part([-4.5, 6, -3.5, 4.5, 24.5, 3.5], { all: o.robe, top: null, bottom: null }, null, null, o.robeTint),
    part([-4, 24, -4, 4, 34, 4], TX(o.skin, o.face), hp, hr, o.skinTint),
    part([-1, 25, -6, 1, 29, -4], o.skin, hp, hr, o.skinTint),
  ];
  if (o.apron) p.push(part([-4.6, 7, -3.7, 4.6, 22, -3.5], 'mob_white', null, null, o.apron));
  if (o.armsUp) p.push(part([-8, 12, -2, -4, 24, 2], o.robe, [-6, 22, 0], [Math.PI - 0.4, 0, 0.3], o.robeTint), part([4, 12, -2, 8, 24, 2], o.robe, [6, 22, 0], [Math.PI - 0.4, 0, -0.3], o.robeTint));
  else if (o.held || o.armsFree) {
    const sw = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) * 1.4 : 0, ax = o.aim ? Math.PI / 2 : -s * 0.8 + sw;
    p.push(part([-8, 12, -2, -4, 24, 2], o.robe, [-6, 22, 0], [o.aim ? Math.PI / 2 : s * 0.8, 0, 0], o.robeTint), part([4, 12, -2, 8, 24, 2], o.robe, [6, 22, 0], [ax, 0, 0], o.robeTint));
    if (o.held === 'bow') p.push(part([5.5, 4, -8, 6.5, 20, 8], VF.MobKit.heldTex(VF.MobKit.bowTile(m)), [6, 22, 0], [ax, 0, 0]));
    else if (o.held) p.push(part([5.5, 4, -10, 6.5, 16, 2], VF.MobKit.heldTex(o.held), [6, 22, 0], [ax, 0, 0]));
  } else {
    p.push(part([-8, 16, -5, 8, 20, -1], o.robe, null, null, o.robeTint), part([-4, 16, -5.5, 4, 20, -1], o.skin, null, null, o.skinTint));
  }
  if (o.hat) p.push(...o.hat.map(b => part(b, o.hatTex, hp, hr)));
  if (o.wear) for (const w of o.wear) p.push(w.head ? part(w.b, w.t, hp, hr, w.c) : part(w.b, w.t, null, null, w.c));
  return p;
}
const shakeHead = (m, P) => { m.shake = 25; m.lookAt(P); return true; };
// work clothes per profession: {b: box, t: texture, c: tint, head: moves with the head}. Model units: head x/z ±4, y 24-34 (face at z -4); robe front at z -3.5.
const APRON = [-4.6, 7, -3.78, 4.6, 22, -3.56], VEST = [-4.75, 12.5, -3.75, 4.75, 24.7, 3.75], ROBE2 = [-4.7, 5.8, -3.7, 4.7, 24.65, 3.7];
const W_ = (b, t, c, head) => ({ b, t, c, head });
const OUTFIT = {
  armorer: [W_(APRON, 'mob_vp_leather', [0.45, 0.45, 0.5]), W_([-4.4, 25.5, -4.6, 4.4, 33, -4.05], { all: 'mob_vp_mask' }, null, true)],                         // welding mask
  butcher: [W_(APRON, 'mob_vp_bloody'), W_([-4.3, 30.5, -4.3, 4.3, 32, 4.3], 'mob_white', [0.75, 0.15, 0.15], true)],                                            // red headband
  cartographer: [W_(VEST, 'mob_vp_coat', [0.6, 0.45, 0.22]), W_([1, 30.6, -4.4, 3.2, 32.8, -4.12], 'mob_white', [1, 0.85, 0.3], true)],                         // vest, monocle
  cleric: [W_(ROBE2, 'mob_vp_cleric'), W_([-4.3, 33, -4.3, 4.3, 34.6, 4.3], 'mob_vp_cleric', null, true)],                                                        // purple robe, skullcap
  farmer: [W_(APRON, 'mob_vp_apron', [0.85, 0.72, 0.45]), W_([-7.5, 33, -7.5, 7.5, 33.8, 7.5], 'mob_vp_straw', null, true), W_([-4.3, 33.8, -4.3, 4.3, 37, 4.3], 'mob_vp_straw', null, true)], // straw hat
  fisherman: [W_(APRON, 'mob_vp_apron', [0.35, 0.5, 0.4]), W_([-6, 33, -6, 6, 33.6, 6], 'mob_white', [0.45, 0.5, 0.25], true), W_([-4.4, 33.6, -4.4, 4.4, 36, 4.4], 'mob_white', [0.45, 0.5, 0.25], true)], // bucket hat
  fletcher: [W_(APRON, 'mob_vp_apron', [0.7, 0.6, 0.4]), W_([-4.3, 33, -4.3, 4.3, 35, 4.3], 'mob_white', [0.25, 0.42, 0.2], true), W_([2.6, 34, -0.5, 3.4, 41, 2.5], 'mob_vp_feather', null, true)], // cap with a feather
  leatherworker: [W_([-4.6, 5.5, -3.78, 4.6, 23, -3.56], 'mob_vp_leather', [0.78, 0.5, 0.3]), W_(VEST, 'mob_vp_coat', [0.5, 0.33, 0.2])],                         // long leather apron
  librarian: [W_(APRON, 'mob_vp_apron', [0.92, 0.9, 0.85]), W_([-4.2, 34, -3, 4.2, 36.5, 3], 'mob_vp_book', null, true)],                                         // a book for a hat
  mason: [W_(APRON, 'mob_vp_apron', [0.5, 0.5, 0.53]), W_([-4.3, 32, -4.3, 4.3, 34.4, 4.3], 'mob_white', [0.55, 0.55, 0.58], true)],                              // stone apron, cap
  shepherd: [W_(VEST, 'mob_vp_wool'), W_([-4.3, 33, -4.3, 4.3, 34.6, 4.3], 'mob_vp_wool', null, true)],                                                            // fleece vest and cap
  toolsmith: [W_(APRON, 'mob_vp_leather', [0.35, 0.35, 0.38]), W_([-4.3, 31.5, -4.3, 4.3, 32.3, 4.3], 'mob_white', [0.2, 0.2, 0.22], true),
    W_([-3.6, 31, -4.65, -0.8, 33, -4.25], 'mob_white', [0.45, 0.75, 0.85], true), W_([0.8, 31, -4.65, 3.6, 33, -4.25], 'mob_white', [0.45, 0.75, 0.85], true)], // goggles
  weaponsmith: [W_(APRON, 'mob_vp_leather', [0.2, 0.2, 0.22]), W_([-4.25, 31.6, -4.25, 4.25, 32.1, 4.25], 'mob_white', [0.08, 0.08, 0.08], true),
    W_([-3.6, 30.4, -4.4, -0.6, 32.6, -4.1], 'mob_white', [0.08, 0.08, 0.08], true)],                                                                             // eye patch
  nitwit: [W_(ROBE2, 'mob_vp_coat', [0.3, 0.5, 0.28])],                                                                                                            // green coat
};
const BADGE = [null, [0.55, 0.55, 0.55], [0.85, 0.85, 0.9], [1, 0.82, 0.25], [0.2, 0.85, 0.4], [0.45, 0.9, 1]]; // stone, iron, gold, emerald, diamond
function outfit(m, dim) {
  const prof = PROF_NAMES[m.profession || 0], list = (OUTFIT[prof] || []).slice();
  if (m.vlevel && OUTFIT[prof] && prof !== 'nitwit') list.push(W_([-1, 13, -3.98, 1, 15, -3.76], 'mob_white', BADGE[Math.min(5, m.vlevel)])); // level badge on the belt
  return dim ? list.map(w => Object.assign({}, w, { c: (w.c || [1, 1, 1]).map(v => v * dim) })) : list;
}
const villagerHooks = {
  init(m, o) {
    m.profession = o.profession !== undefined ? o.profession : rnd(0, PROF_NAMES.length - 1);
    const b = o.biome || biomeName(m);
    m.variant = o.variant !== undefined ? o.variant : Math.max(0, Object.keys(ROBE).indexOf(ROBE[b] ? b : COLD.has(b) ? 'snowy_plains' : b === 'jungle' || b === 'sparse_jungle' ? 'jungle' : 'plains'));
  },
  tick(m) { if (m.shake > 0) m.shake--; },
  interact(m, P) { if (!m.msgd) { msg(P, 'Villager trading is not available yet'); m.msgd = true; } return shakeHead(m, P); },
  die(m, attacker, em) { // killed by a zombie: 50% chance to become a zombie villager (Normal)
    if (attacker && attacker.def && attacker.def.zombie && Math.random() < 0.5 && em) {
      const z = em.spawnMob('zombie_villager', m.x, m.y, m.z, m.yaw, { persistent: true, profession: m.profession, variant: m.variant });
      if (z) em.puff(m.x, m.y + 1, m.z, 10, [0.3, 0.5, 0.3], 0.8, 0.1);
      return false;
    }
  },
};
def('villager', { hp: 20, w: 0.6, h: 1.95, speed: 0.5, wanderSpeed: 0.5, panic: 0.7, passive: true, cat: 'misc', despawns: false,
  avoid: [[[...ZOMBIES, ...ILLAGERS], 8, 0.65]], wanderChance: 1 / 80, drops: [] },
  st => { const m = st.mob; return villagerModel(st, { robe: 'mob_robe', robeTint: Object.values(ROBE)[m.variant || 0], skin: 'mob_vskin', face: 'mob_vface', wear: m.baby ? [] : outfit(m) }); },
  villagerHooks);
def('wandering_trader', { hp: 20, w: 0.6, h: 1.95, speed: 0.5, wanderSpeed: 0.5, panic: 0.7, passive: true, cat: 'misc', despawns: false,
  avoid: [[[...ZOMBIES, ...ILLAGERS], 8, 0.65]], drops: [] },
  st => villagerModel(st, { robe: 'mob_robe', robeTint: [0.2, 0.32, 0.7], skin: 'mob_vskin', face: 'mob_vface', apron: [0.85, 0.65, 0.2] }),
  {
    init(m, o) { if (!o.restoring && !o.persistent) m.despawnIn = 48000; },
    tick(m, em) {
      if (m.shake > 0) m.shake--;
      if (m.despawnIn !== undefined && --m.despawnIn <= 0) { m.despawned = true; m.dead = true; for (const l of em.list) if (l.leader === m) l.dead = true; return; }
      const night = VF.isNight(m.world.time);
      if (night && !E().has(m, 'invisibility') && Math.random() < 1 / 300) E().add(m, 'invisibility', 1200, 0, false); // drinks an invisibility potion at night
      if (!night && E().has(m, 'invisibility') && Math.random() < 1 / 100) E().remove(m, 'invisibility');
    },
    interact(m, P) { if (!m.msgd) { msg(P, 'Trading is not available yet'); m.msgd = true; } return shakeHead(m, P); },
  });
def('iron_sentinel', { hp: 100, w: 1.4, h: 2.7, speed: 0.25, wanderSpeed: 0.6, kind: 'neutral', damage: 15, kbRes: 1, noFall: true, kb: 0, targets: ['@monster'], follow: 16,
  cat: 'misc', despawns: false, attackInterval: 20, drops: [['iron_ingot', 3, 5], ['poppy', 0, 2]] },
  st => {
    const m = st.mob, s = swing(st), atk = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) * 2 : 0;
    return [
      part([-6, 0, -2.5, -1, 16, 2.5], 'mob_isentinel', [-3.5, 16, 0], [s * 0.6, 0, 0]), part([1, 0, -2.5, 6, 16, 2.5], 'mob_isentinel', [3.5, 16, 0], [-s * 0.6, 0, 0]),
      part([-4.5, 13, -3, 4.5, 19, 3], 'mob_isentinel'),
      part([-9, 19, -5.5, 9, 31, 5.5], 'mob_isentinel'),
      part([-4, 30, -7.5, 4, 40, 0.5], TX('mob_isentinel', 'mob_isentinel_face'), [0, 31, -2], headRot(st)),
      part([-1, 30, -9.5, 1, 34, -7.5], 'mob_isentinel_nose', [0, 31, -2], headRot(st)),
      part([-13, 2, -3, -9, 30, 3], 'mob_isentinel', [-11, 29, 0], [atk ? -atk : s * 0.6, 0, 0]), part([9, 2, -3, 13, 30, 3], 'mob_isentinel', [11, 29, 0], [atk ? -atk : -s * 0.6, 0, 0]),
    ];
  },
  {
    damage() { return 7.5 + Math.floor(Math.random() * 15); },
    onHit(m, T) { T.vy += 0.4; },
    interact(m, P, hd) { if (hd && hd.name === 'iron_ingot' && m.hp < m.maxHp) { m.heal(25); if (!P.creative) P.inv.consumeHeld(); return true; } return undefined; },
  });
def('snow_sentinel', { hp: 4, w: 0.7, h: 1.9, speed: 0.2, passive: true, attack: 'snowball', ranged: { range: 10, draw: 1, interval: 20, keep: [0, 7] },
  targets: ['@monster'], huntsPlayer: false, waterHurts: true, cat: 'misc', despawns: false, drops: [['snowball', 0, 15]] },
  st => {
    const m = st.mob, hp = [0, 21, 0];
    const head = m.pumpkin === false ? TX('mob_snow', 'mob_snow_face') : TX('pumpkin_side', 'mob_pumpkin_face', { top: 'pumpkin_top', bottom: 'pumpkin_top' });
    return [
      part([-6, 0, -6, 6, 12, 6], 'mob_snow'),
      part([-5, 11, -5, 5, 21, 5], 'mob_snow'),
      part([-4, 21, -4, 4, 29, 4], head, hp, headRot(st)),
      part([-12, 17, -0.5, -5, 18, 0.5], 'mob_stick', [-5, 17.5, 0], [0, 0, 0.5]), part([5, 17, -0.5, 12, 18, 0.5], 'mob_stick', [5, 17.5, 0], [0, 0, -0.5]),
    ];
  },
  {
    attacked() { return false; },
    tick(m) {
      const w = m.world, b = biomeName(m);
      if (HOT.has(b) && m.age % 20 === 0) m.hurt(1, false, 0, 0, 0, 'fire');
      if (w.rules.mobGriefing && !HOT.has(b) && m.onGround) { // leaves a trail of snow
        const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
        if (!id(w.getBlock(x, y, z)) && VF.OPAQUE[id(w.getBlock(x, y - 1, z))]) w.setBlock(x, y, z, VF.state(B.snow));
      }
    },
    interact(m, P, hd) {
      if (hd && hd.name === 'shears' && m.pumpkin !== false) { m.pumpkin = false; P.damageHeld(1); m.ents.spawnItem(m.x, m.y + 1.7, m.z, VF.makeStack('carved_pumpkin')); return true; }
      return undefined;
    },
  });

// ================================================================== zombie and skeleton variants
const zombieLike = (legs, body, arms, head, extra) => st => humanoid(st, Object.assign({ legs, body, arms, head, limbW: 4, legX: 2, armsForward: true }, extra));
const zombieHooks = (into) => ({
  tick(m, em) { // zombies / husks that stay under water turn into the next form (the classic rules: 30 s + 15 s)
    if (!into) return;
    const eye = id(m.world.getBlock(Math.floor(m.x), Math.floor(m.eyeY), Math.floor(m.z)));
    m.convert = eye === B.water ? (m.convert || 0) + 1 : 0;
    if (m.convert > 900) { m.dead = true; const n = em.spawnMob(into, m.x, m.y, m.z, m.yaw, { baby: m.baby, persistent: m.persistent }); if (n) n.hp = Math.min(n.maxHp, m.hp); }
  },
});
def('husk', { hp: 20, w: 0.6, h: 1.95, speed: 0.23, armor: 2, damage: 3, follow: 35, undead: true, zombie: true, babyChance: 0.05, babySpeed: 1.5,
  targets: ZOMBIE_TARGETS(), onHit: [['hunger', 140, 0]], drops: [['rotten_flesh', 0, 2]], rare: ['iron_ingot', 'carrot', 'potato'] },
  zombieLike('mob_husk_pants', 'mob_husk_shirt', 'mob_husk', TX('mob_husk', 'mob_husk_face')), zombieHooks('zombie'));
HOOKS.zombie = Object.assign(HOOKS.zombie || {}, zombieHooks('drowned'));
def('drowned', { hp: 20, w: 0.6, h: 1.95, speed: 0.23, swimSpeed: 0.11, armor: 2, damage: 3, follow: 35, burns: true, undead: true, zombie: true, swimmer: true, sinks: true,
  babyChance: 0.05, babySpeed: 1.5, targets: [...ZOMBIE_TARGETS(), 'axolotl'], drops: [['rotten_flesh', 0, 2], ['copper_ingot', 1, 1, null, 0.11, true], ['trident', 1, 1, null, 0.01, true]] }, // trident: rare (classic drowned spawn with one ~6% of the time)
  zombieLike('mob_drowned_pants', 'mob_drowned_shirt', 'mob_drowned', TX('mob_drowned', 'mob_drowned_face')),
  { canTarget(m, e) { return !isPlayer(e) || e.inWater || VF.isNight(m.world.time) || Math.floor(e.y) < m.world.topY(Math.floor(e.x), Math.floor(e.z)); } });
def('zombie_villager', { hp: 20, w: 0.6, h: 1.95, speed: 0.23, armor: 2, damage: 3, follow: 35, burns: true, undead: true, zombie: true, babyChance: 0.05, babySpeed: 1.5,
  targets: ZOMBIE_TARGETS(), drops: [['rotten_flesh', 0, 2]], rare: ['iron_ingot', 'carrot', 'potato'] },
  st => {
    const m = st.mob, p = villagerModel(st, { robe: 'mob_robe', robeTint: Object.values(ROBE)[m.variant || 0].map(v => v * 0.8), skin: 'mob_zv_skin', face: 'mob_zv_face', wear: m.baby ? [] : outfit(m, 0.75), armsFree: true, aim: true });
    if (m.convert > 0) for (const q of p) q.rot = [(q.rot ? q.rot[0] : 0), (q.rot ? q.rot[1] : 0) + Math.sin(st.age * 2) * 0.05, 0];
    return p;
  },
  {
    init(m, o) { m.profession = o.profession !== undefined ? o.profession : rnd(0, PROF_NAMES.length - 1); m.variant = o.variant !== undefined ? o.variant : 0; },
    interact(m, P, hd) { // cure: weakness + a golden apple, then 3-5 minutes of shaking
      if (!hd || hd.name !== 'golden_apple' || !E().has(m, 'weakness') || m.convert > 0) return undefined;
      if (!P.creative) P.inv.consumeHeld();
      m.convert = rnd(3600, 6000); m.persistent = true; E().remove(m, 'weakness'); E().add(m, 'strength', m.convert, 0);
      return true;
    },
    tick(m, em) {
      if (!(m.convert > 0)) return;
      if (m.age % 20 === 0) em.puff(m.x, m.y + 1.5, m.z, 2, [0.9, 0.3, 0.3], 0.6, 0.08);
      if (--m.convert === 0) { m.dead = true; em.spawnMob('villager', m.x, m.y, m.z, m.yaw, { persistent: true, profession: m.profession, variant: m.variant }); }
    },
  });
function ZOMBIE_TARGETS() { return ['villager', 'wandering_trader', 'iron_sentinel']; }
const skeletonLike = (bone, ribs, head, extra) => st => {
  const aim = st.mob.target && st.mob.seeTime > 0;
  return humanoid(st, Object.assign({ legs: bone, body: ribs, arms: bone, head, limbW: 2, legX: 2, armsForward: aim, aimYaw: aim, bow: true }, extra));
};
const SKEL_STATS = { hp: 20, w: 0.6, h: 1.99, speed: 0.25, follow: 16, burns: true, undead: true, attack: 'bow', ranged: { range: 15, draw: 20, interval: 30, keep: [6, 11], strafe: true },
  targets: ['iron_sentinel'], avoid: [[['wolf'], 6, 1.2]], dropsBow: true };
def('stray', Object.assign({}, SKEL_STATS, { arrowEffect: ['slowness', 600, 0], drops: [['bone', 0, 2], ['arrow', 0, 2]] }),
  skeletonLike('mob_stray', 'mob_stray_cloth', TX('mob_stray', 'mob_stray_face')));
def('bogbones', Object.assign({}, SKEL_STATS, { hp: 16, arrowEffect: ['poison', 80, 0], ranged: { range: 15, draw: 25, interval: 45, keep: [6, 11], strafe: true },
  drops: [['bone', 0, 2], ['arrow', 0, 2]] }),
  st => { const p = skeletonLike('mob_bogbones', 'mob_bogbones', TX('mob_bogbones', 'mob_bogbones_face'))(st); if (!st.mob.sheared) p.push(part([-1, 32, -1, 1, 35, 1], 'mob_mush', [0, 24, 0], headRot(st)), part([2, 32, 1, 3.5, 34, 2.5], 'mob_mush_brown', [0, 24, 0], headRot(st))); return p; },
  { interact(m, P, hd) {
      if (!hd || hd.name !== 'shears' || m.sheared) return undefined;
      m.sheared = true; P.damageHeld(1);
      m.ents.spawnItem(m.x, m.y + 2, m.z, VF.makeStack('red_mushroom')); m.ents.spawnItem(m.x, m.y + 2, m.z, VF.makeStack('brown_mushroom'));
      return true;
    } });

// ================================================================== other monsters
def('cave_spider', { hp: 12, w: 0.7, h: 0.5, speed: 0.3, damage: 2, follow: 16, climbs: true, poisonImmune: true, targets: ['iron_sentinel'], modelScale: 0.7, limbRate: 0.6,
  onHit: [['poison', 140, 0]], drops: [['string', 0, 2], ['spider_eye', 0, 1, null, 1 / 3, true]] },
  st => spiderModel(st, TX('mob_cspider', 'mob_cspider_face'), 'mob_cspider', 'mob_cspider_leg'), HOOKS.spider);
const bugModel = tex => st => {
  const t = Math.sin(st.age * 0.9) * 0.25, seg = [[-1.5, 2, -4, -2], [-2, 3, -2, 1], [-1.5, 2, 1, 3], [-1, 1.5, 3, 5], [-0.5, 1, 5, 6]];
  return seg.map(([x, h, z0, z1], i) => part([x, 0, z0, -x, h, z1], tex, [0, 0, 0], [0, t * (i - 1) * 0.3, 0]));
};
def('silverfish', { hp: 8, w: 0.4, h: 0.3, speed: 0.25, damage: 1, follow: 16, drops: [] }, bugModel('mob_silverfish'));
def('warpmite', { hp: 8, w: 0.4, h: 0.3, speed: 0.25, damage: 2, follow: 16, drops: [] }, bugModel('mob_warpmite'),
  { init(m, o) { if (!o.restoring) m.life = 2400; }, tick(m) { if (m.life !== undefined && --m.life <= 0 && !m.persistent) m.dead = true; } });
def('slime', { hp: 1, w: 0.52, h: 0.52, speed: 0.3, hop: [0.42, 0.22, [10, 30]], damage: 0, follow: 16, targets: ['iron_sentinel'], noFall: true, drops: [] },
  st => [part([-4, 0, -4, 4, 8, 4], TX('mob_slime', 'mob_slime_face')), part([-2, 2, -2, 2, 6, 2], 'mob_slime')],
  {
    init(m, o) { m.size = o.size || [1, 2, 4][rnd(0, 2)]; m.baseHp = m.maxHp = m.hp = m.size * m.size; },
    damage(m) { return m.size >= 4 ? 4 : m.size >= 2 ? 2 : 0; },
    die(m, attacker, em) {
      if (!em) return;
      if (m.size > 1) for (let i = rnd(2, 4); i > 0; i--) em.spawnMob('slime', m.x + (Math.random() - 0.5) * m.size / 2, m.y + 0.3, m.z + (Math.random() - 0.5) * m.size / 2, Math.random() * TAU, { size: m.size / 2, persistent: m.persistent });
      else { const n = rnd(0, 2); if (n) em.spawnItem(m.x, m.y + 0.3, m.z, VF.makeStack('slime_ball', n)); }
    },
  });
const FARWALKER_HOLD = new Set(['grass_block', 'dirt', 'sand', 'red_sand', 'gravel', 'clay', 'pumpkin', 'melon', 'poppy', 'dandelion', 'red_mushroom', 'brown_mushroom', 'cactus', 'tnt', 'podzol', 'coarse_dirt', 'carved_pumpkin'].map(n => B[n]).filter(v => v !== undefined));
function teleport(m, x0, y0, z0, r) {
  const w = m.world;
  for (let k = 0; k < 16; k++) {
    const x = Math.floor(x0 + (Math.random() - 0.5) * 2 * r), z = Math.floor(z0 + (Math.random() - 0.5) * 2 * r);
    if (!w.isReady(x, z)) continue;
    const y = findFloor(w, x, z, Math.floor(y0) - 8);
    if (y === null || Math.abs(y - y0) > 16 || VF.FLUID[id(w.getBlock(x, y, z))] || !spaceFree(w, x, y, z, m)) continue;
    if (m.ents) m.ents.puff(m.x, m.y + 1.4, m.z, 16, [0.6, 0.2, 0.8], 1, 0.1);
    m.x = x + 0.5; m.y = y; m.z = z + 0.5; m.vx = m.vy = m.vz = 0; m.savePrev(); m.goal = null;
    if (m.ents) m.ents.puff(m.x, m.y + 1.4, m.z, 16, [0.6, 0.2, 0.8], 1, 0.1);
    return true;
  }
  return false;
}
def('farwalker', { hp: 40, w: 0.6, h: 2.9, speed: 0.3, kind: 'neutral', damage: 7, chase: 1.0, follow: 64, waterHurts: true, targets: ['warpmite'], cat: 'monster', despawns: true,
  drops: [['warp_pearl', 0, 1]] },
  st => {
    const m = st.mob, s = swing(st), angry = !!m.target, carry = !!m.carried, hp = [0, 39, 0], hr = headRot(st);
    const arm = carry ? -0.5 : s * 0.5, sw = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) * 0.8 : 0;
    return [
      part([-3, 0, -1, -1, 27, 1], 'mob_farwalker', [-2, 27, 0], [s * 0.5, 0, 0]), part([1, 0, -1, 3, 27, 1], 'mob_farwalker', [2, 27, 0], [-s * 0.5, 0, 0]),
      part([-4, 27, -2, 4, 39, 2], 'mob_farwalker'),
      part([-6, 11, -1, -4, 39, 1], 'mob_farwalker', [-5, 38, 0], [carry ? -0.5 : -arm - sw, 0, 0]), part([4, 11, -1, 6, 39, 1], 'mob_farwalker', [5, 38, 0], [carry ? -0.5 : arm - sw, 0, 0]),
      part([-4, 39, -4, 4, 41, 4], 'mob_farwalker', hp, hr),
      part([-4, 41 + (angry ? 2 : 0), -4, 4, 47 + (angry ? 2 : 0), 4], TX('mob_farwalker', 'mob_farwalker_face'), hp, hr),
    ];
  },
  {
    hurt(m, a, magic, attacker, proj) {
      if (proj) { teleport(m, m.x, m.y, m.z, 16); return null; } // arrows never hit farwalkers
      if (magic === 'drown' || (!magic && Math.random() < 0.3)) teleport(m, m.x, m.y, m.z, 16);
      return a;
    },
    tick(m, em) {
      const P = em.player, w = m.world;
      // staring at its head (without a carved pumpkin on) makes it angry
      if (P && P.alive && !P.creative && m.age % 5 === 0 && !m.target && m.dist(P) < 64) {
        const pumpkin = P.inv.armor[0] && P.inv.armor[0].id === VF.I.carved_pumpkin;
        if (!pumpkin && lookingAt(P, m, 0.025) && m.canSee(P)) { m.target = P; m.anger = rnd(400, 780); m.provoked = true; }
      }
      if (m.target && m.dist(m.target) > 16 && Math.random() < 0.02) teleport(m, m.target.x, m.target.y, m.target.z, 8);
      if (!m.target && w.dim === 'frontier' && VF.solarTime(w.time) < 12000 && Math.floor(m.eyeY) >= w.topY(Math.floor(m.x), Math.floor(m.z)) && Math.random() < 1 / 600) teleport(m, m.x, m.y, m.z, 32); // daylight (the Starreach's fixed clock is not day)
      // picks up and puts down blocks
      if (!w.rules.mobGriefing) return;
      if (!m.carried && Math.random() < 1 / 400) {
        const x = Math.floor(m.x) + rnd(-2, 2), y = Math.floor(m.y) + rnd(0, 3), z = Math.floor(m.z) + rnd(-2, 2), s = w.getBlock(x, y, z);
        if (FARWALKER_HOLD.has(id(s)) && !VF.SOLID[id(w.getBlock(x, y + 1, z))]) { m.carried = id(s); w.setBlock(x, y, z, 0); }
      } else if (m.carried && Math.random() < 1 / 2000) {
        const x = Math.floor(m.x) + rnd(-1, 1), y = Math.floor(m.y) + rnd(0, 2), z = Math.floor(m.z) + rnd(-1, 1);
        if (!id(w.getBlock(x, y, z)) && VF.OPAQUE[id(w.getBlock(x, y - 1, z))]) { w.setBlock(x, y, z, VF.state(m.carried)); m.carried = null; }
      }
    },
    die(m, attacker, em) { if (m.carried && em) { em.spawnItem(m.x, m.y + 1.5, m.z, VF.makeStack(VF.blockItem(m.carried))); m.carried = null; } },
    renderExtra(m, R, a, x, y, z, yaw, sky, blk) {
      if (!m.carried) return;
      const b = VF.BLOCKS[m.carried], cx = x - Math.sin(yaw) * 0.55, cz = z - Math.cos(yaw) * 0.55, cy = y + 1.75, r = 0.25;
      R.box(cx - r, cy - r, cz - r, cx + r, cy + r, cz + r, f => VF.Textures.uv(VF.faceTexName(b, f, 0)), VF.TINT[m.carried] ? R.tintFor(VF.TINT[m.carried], cx, cz) : null, sky, blk);
    },
  });
const WITCH_DROPS = ['glass_bottle', 'lightstone_dust', 'gunpowder', 'spark', 'spider_eye', 'sugar', 'stick'];
def('witch', { hp: 26, w: 0.6, h: 1.95, speed: 0.25, attack: 'potion', ranged: { range: 10, draw: 1, interval: 60, keep: [3, 8] }, drops: [] },
  st => villagerModel(st, { robe: 'mob_witch_robe', skin: 'mob_vskin', face: 'mob_witch_face', armsFree: true, aim: st.mob.drinking > 0, held: st.mob.drinking > 0 ? 'glass_bottle' : null,
    hatTex: 'mob_witch_hat', hat: [[-5, 33, -5, 5, 35, 5], [-3.5, 35, -3.5, 3.5, 39, 3.5], [-2, 39, -1, 2, 42, 3], [-1, 42, 1, 1, 44, 4]] }),
  {
    hurt(m, a, magic) { return magic === 'magic' ? a * 0.15 : a; },
    ai(m) { if (m.drinking > 0) { if (--m.drinking === 0 && m.drink) { E().add(m, ...m.drink); m.drink = null; } m.lookTicks = 0; return true; } return false; },
    tick(m) {
      if (m.drinking > 0 || Math.random() > 0.05) return;
      let d = null;
      if (m.inWater && !E().has(m, 'water_breathing') && Math.random() < 0.15) d = ['water_breathing', 3600, 0];
      else if (m.fire > 0 && !E().has(m, 'fire_resistance') && Math.random() < 0.15) d = ['fire_resistance', 3600, 0];
      else if (m.hp < m.maxHp && Math.random() < 0.05) d = ['instant_health', 1, 0];
      else if (m.target && !E().has(m, 'speed') && m.dist(m.target) > 11 && Math.random() < 0.25) d = ['speed', 3600, 0];
      if (d) { m.drink = d; m.drinking = 32; }
    },
    ranged(m, T, em) {
      if (m.drinking > 0) return;
      const d = m.dist(T), hp = isPlayer(T) ? T.health : T.hp;
      let eff = ['instant_damage', 1, 0];
      if (d >= 8 && !E().has(T, 'slowness')) eff = ['slowness', 1800, 0];
      else if (hp >= 8 && !E().has(T, 'poison')) eff = ['poison', 900, 0];
      else if (d <= 3 && !E().has(T, 'weakness') && Math.random() < 0.25) eff = ['weakness', 1800, 0];
      m.throwAt(em, T, 'potion', 0.75, 8, false, { effect: eff });
    },
    die(m, attacker, em) {
      if (!em) return;
      for (let i = rnd(1, 3); i > 0; i--) { const n = rnd(0, 2); if (n) em.spawnItem(m.x, m.y + 1, m.z, VF.makeStack(pickOne(WITCH_DROPS), n)); }
    },
  });
def('phantom', { hp: 20, w: 0.9, h: 0.5, speed: 0.3, flySpeed: 0.28, flyAccel: 0.1, flies: true, noFall: true, burns: true, undead: true, damage: 6, follow: 64,
  avoid: [[['cat'], 16, 1.5]], drops: [['phantom_membrane', 0, 1, null, undefined, true]] },
  st => {
    const f = Math.sin(st.age * 0.45) * 0.5;
    return [
      part([-2.5, 1, -4.5, 2.5, 4, 4.5], 'mob_phantom'),
      part([-3.5, 0.5, -8, 3.5, 4.5, -4.5], TX('mob_phantom', 'mob_phantom_face')),
      part([-12, 3, -3.5, -2.5, 3.8, 4], 'mob_phantom_wing', [-2.5, 3.4, 0], [0, 0, f]), part([2.5, 3, -3.5, 12, 3.8, 4], 'mob_phantom_wing', [2.5, 3.4, 0], [0, 0, -f]),
      part([-20, 3, -2.5, -12, 3.6, 3], 'mob_phantom_wing', [-2.5, 3.4, 0], [0, 0, f * 1.8]), part([12, 3, -2.5, 20, 3.6, 3], 'mob_phantom_wing', [2.5, 3.4, 0], [0, 0, -f * 1.8]),
      part([-1.5, 2, 4.5, 1.5, 3.5, 10], 'mob_phantom'), part([-0.5, 2.5, 10, 0.5, 3, 15], 'mob_phantom'),
    ];
  },
  {
    ai(m, em) { // circles high above, then swoops down to bite
      m.updateTarget(em);
      const T = m.target, cat = em.list.some(e => e.type === 'cat' && !e.deathTime && m.dist(e) < 16);
      if (T && m.age % 40 === 0) m.anchor = [T.x, T.y + rnd(16, 24), T.z];
      if (!m.anchor) m.anchor = [m.x, m.y, m.z];
      if (m.swoop && T && !cat) {
        m.moveTo(T.x, T.y + (T.h || 1.8) * 0.5, T.z, 1.3);
        if (m.dist(T) < 1.6) { m.meleeHit(T, em, 6); m.swoop = false; m.attackCd = rnd(60, 140); }
        else if (m.hCol || m.y < T.y - 2) { m.swoop = false; m.attackCd = 40; }
      } else {
        m.swoop = false;
        m.circA = (m.circA || Math.random() * TAU) + 0.04 * (m.uid % 2 ? 1 : -1);
        m.moveTo(m.anchor[0] + Math.cos(m.circA) * 10, m.anchor[1] + Math.sin(m.circA * 2) * 2, m.anchor[2] + Math.sin(m.circA) * 10, 1);
        if (T && m.attackCd <= 0 && !cat && m.canSee(T)) m.swoop = true;
      }
      m.bodyPitch = clamp(m.vy * 3, -0.8, 0.8);
      return true;
    },
  });

// illagers: grey skin, big nose
const illager = (st, robe, extra) => villagerModel(st, Object.assign({ robe, skin: 'mob_ill_skin', face: 'mob_ill_face', armsFree: true }, extra));
const ILL = { follow: 32, illager: true, targets: RAIDER_TARGETS };
def('marauder', Object.assign({ hp: 24, w: 0.6, h: 1.95, speed: 0.35, attack: 'crossbow', ranged: { range: 8, draw: 25, interval: 20, keep: [5, 7], strafe: false },
  drops: [['arrow', 0, 2]] }, ILL), st => illager(st, 'mob_pill', { held: 'crossbow', aim: !!st.mob.target }));
def('hatchetman', Object.assign({ hp: 24, w: 0.6, h: 1.95, speed: 0.35, damage: 13, drops: [['emerald', 0, 1, null, undefined, true]] }, ILL),
  st => st.mob.target ? illager(st, 'mob_vind', { held: 'iron_axe', aim: false }) : villagerModel(st, { robe: 'mob_vind', skin: 'mob_ill_skin', face: 'mob_ill_face' }),
  { die(m, attacker) { if (isPlayer(attacker) && Math.random() < 0.085 && m.ents) { const st = VF.makeStack('iron_axe'); st.damage = rnd(0, 200); m.ents.spawnItem(m.x, m.y + 1, m.z, st); } } });
def('conjurer', Object.assign({ hp: 24, w: 0.6, h: 1.95, speed: 0.5, attack: 'melee', damage: 0, avoid: [[['player'], 8, 1.0]],
  drops: [['lifeward_totem', 1, 1], ['emerald', 0, 1, null, undefined, true]] }, ILL),
  st => illager(st, 'mob_conjurer', { armsUp: st.mob.casting > 0 }),
  {
    init(m) { m.fangCd = 20; m.hexlingCd = 100; m.casting = 0; },
    combat(m, T, em, dist, sees) { // casts instead of fighting: fang lines / rings, and summons hexlings
      if (m.casting > 0) { m.casting--; m.turnTo(yawTo(T.x - m.x, T.z - m.z)); return true; }
      if (--m.fangCd <= 0 && sees) {
        m.fangCd = 100; m.casting = 20;
        const by = Math.floor(Math.min(m.y, T.y)), a = Math.atan2(T.z - m.z, T.x - m.x);
        if (dist < 3) {
          for (let i = 0; i < 5; i++) { const t = a + i * TAU / 5; spawnFang(em, m, m.x + Math.cos(t) * 1.5, by, m.z + Math.sin(t) * 1.5, 0); }
          for (let i = 0; i < 8; i++) { const t = a + i * TAU / 8 + 1.2566; spawnFang(em, m, m.x + Math.cos(t) * 2.5, by, m.z + Math.sin(t) * 2.5, 3); }
        } else for (let i = 0; i < 16; i++) { const d = 1.25 * (i + 1); spawnFang(em, m, m.x + Math.cos(a) * d, by, m.z + Math.sin(a) * d, i); }
        return true;
      }
      if (--m.hexlingCd <= 0) {
        m.hexlingCd = 340;
        if (em.list.filter(e => e.type === 'hexling' && !e.deathTime && m.dist(e) < 16).length < 8) {
          m.casting = 20;
          for (let i = 0; i < 3; i++) { const v = em.spawnMob('hexling', m.x + rnd(-2, 2), m.y + 1, m.z + rnd(-2, 2), m.yaw); if (v) { v.owner = m; v.target = T; } }
        }
        return true;
      }
      if (dist > 10) m.moveTo(T.x, T.y, T.z, 0.6);
      return true;
    },
  });
function spawnFang(em, owner, x, y, z, delay) {
  const w = owner.world, bx = Math.floor(x), bz = Math.floor(z);
  for (let yy = y + 2; yy >= y - 3; yy--) if (VF.SOLID[id(w.getBlock(bx, yy - 1, bz))] && !VF.SOLID[id(w.getBlock(bx, yy, bz))]) { em.add(new VF.Fang(w, x, yy, z, owner.yaw, delay, owner)); return; }
}
def('hexling', { hp: 14, w: 0.4, h: 0.8, speed: 0.3, flySpeed: 0.3, flies: true, noclip: true, noFall: true, damage: 9, follow: 32, illager: true, cat: 'misc', drops: [] },
  st => {
    const m = st.mob, f = Math.sin(st.age * 1.5) * 0.4, atk = m.target ? -1.5 : 0;
    return [
      part([-1.5, 3, -1, 1.5, 8, 1], 'mob_hexling'),
      part([-1, 0, -1, 1, 3, 1], 'mob_hexling', [0, 3, 0], [0.4, 0, 0]),
      part([-2.5, 8, -2.5, 2.5, 13, 2.5], TX('mob_hexling', 'mob_hexling_face'), [0, 8, 0], headRot(st)),
      part([-2.5, 3.5, -0.5, -1.5, 8, 0.5], 'mob_hexling', [-2, 8, 0], [0, 0, 0.2]), part([1.5, 3.5, -0.5, 2.5, 8, 0.5], 'mob_hexling', [2, 8, 0], [atk, 0, 0]),
      part([1.7, 0, -5, 2.3, 4, 1], VF.MobKit.heldTex('iron_sword'), [2, 8, 0], [atk, 0, 0]),
      part([-6, 4, 1, -0.5, 9, 1.3], 'mob_hexling_wing', [-0.5, 7, 1], [0, 0.4 + f, 0]), part([0.5, 4, 1, 6, 9, 1.3], 'mob_hexling_wing', [0.5, 7, 1], [0, -0.4 - f, 0]),
    ];
  },
  {
    init(m, o) { if (!o.restoring) m.life = rnd(600, 2380); },
    tick(m) {
      if (m.life !== undefined && --m.life <= 0 && m.age % 20 === 0) m.hurt(1, false, 0, 0, 0, 'magic');
      if (m.owner && living(m.owner) && m.owner.target && !m.target) m.target = m.owner.target;
    },
  });
def('siegebeast', Object.assign({ hp: 100, w: 1.95, h: 2.2, speed: 0.3, damage: 12, kbRes: 0.75, kb: 1.2, cat: 'misc', drops: [] }, ILL),
  st => {
    const hp = [0, 28, -14], jaw = st.mob.swingT > 0 ? 0.5 : 0;
    return [
      ...legs4(6, -9, 9, 8, 16, 'mob_siegebeast', st),
      part([-7, 16, -12, 7, 32, 14], 'mob_siegebeast'),
      part([-5, 22, -18, 5, 32, -12], 'mob_siegebeast', hp, headRot(st)),
      part([-8, 24, -30, 8, 36, -18], TX('mob_siegebeast', 'mob_siegebeast_face'), hp, headRot(st)),
      part([-8, 19, -30, 8, 24, -18], 'mob_siegebeast', [0, 24, -18], [st.pitch + jaw, st.headRel, 0]),
      part([-12, 30, -24, -8, 38, -22], 'mob_siegebeast_horn', hp, headRot(st)), part([8, 30, -24, 12, 38, -22], 'mob_siegebeast_horn', hp, headRot(st)),
    ];
  },
  { tick(m) { // tramples through leaves
      const w = m.world; if (!m.hCol || !w.rules.mobGriefing) return;
      const b = m.bb();
      for (let x = Math.floor(b[0] - 0.3); x <= Math.floor(b[3] + 0.3); x++) for (let y = Math.floor(b[1]); y <= Math.floor(b[4]); y++) for (let z = Math.floor(b[2] - 0.3); z <= Math.floor(b[5] + 0.3); z++)
        if (VF.LEAVES[id(w.getBlock(x, y, z))]) w.breakBlock(x, y, z, null);
    } });

// ================================================================== guardians, deepwatcher, gustling, barkstalker
function guardianModel(tex, eye, spike) {
  return st => {
    const m = st.mob, out = m.spikes ? 1 : 0.3, t = Math.sin(st.age * 0.3) * 0.4;
    const p = [part([-6, 1, -8, 6, 13, 8], TX(tex, eye))];
    for (const [x, y, z] of [[-6, 1, -8], [6, 1, -8], [-6, 13, -8], [6, 13, -8], [-6, 1, 8], [6, 1, 8], [-6, 13, 8], [6, 13, 8], [0, 13, 0], [0, 1, 0], [-6, 7, 0], [6, 7, 0]]) {
      const l = Math.hypot(x, y - 7, z) || 1, dx = x / l * 3 * out, dy = (y - 7) / l * 3 * out, dz = z / l * 3 * out;
      p.push(part([x + dx - 0.5, y + dy - 0.5, z + dz - 0.5, x + dx + 0.5, y + dy + 0.5, z + dz + 0.5], spike));
    }
    p.push(part([-2, 4.5, 8, 2, 8.5, 15], tex, [0, 6.5, 8], [0, t, 0]), part([-1.5, 5, 15, 1.5, 8, 21], tex, [0, 6.5, 8], [0, t * 1.6, 0]),
      part([-1, 5.5, 21, 1, 7.5, 27], spike, [0, 6.5, 8], [0, t * 2.2, 0]));
    return p;
  };
}
const guardianHooks = (chargeT, dmg) => ({
  tick(m) { m.spikes = Math.hypot(m.vx, m.vz) < 0.03; },
  hurt(m, a, magic, attacker, proj) { // thorns from the extended spikes
    if (!proj && !magic && m.spikes && attacker && !(attacker.def && attacker.def.name && attacker.def.name.includes('guardian'))) {
      if (isPlayer(attacker)) { attacker.lastAttackerName = m.def.display; attacker.hurt(2, 'magic'); } else attacker.hurt(2, false, 0, 0, 0, 'magic', m);
    }
    return a;
  },
  combat(m, T, em, dist, sees) {
    if (!sees || dist > 15) { m.beam = 0; m.moveTo(T.x, T.y, T.z, 1); return true; }
    m.beam = (m.beam || 0) + 1; m.beamTarget = T;
    m.turnTo(yawTo(T.x - m.x, T.z - m.z));
    if (m.beam >= chargeT) {
      if (isPlayer(T)) { T.lastAttackerName = m.def.display; T.hurt(1, 'magic'); T.invul = 0; T.hurt(dmg, 'mob'); }
      else { T.hurt(1, false, 0, 0, 0, 'magic', m); T.invul = 0; T.hurt(dmg, false, 0, 0, 0, null, m); }
      m.beam = 0;
    }
    return true;
  },
  renderExtra(m, R, a, x, y, z) {
    const T = m.beamTarget;
    if (!m.beam || !T || !m.target) return;
    const [tx, ty, tz] = T.lerp ? T.lerp(a) : [T.x, T.y, T.z];
    const sx = x, sy = y + m.h / 2, sz = z, ex = tx, ey = ty + (T.h || 1.8) * 0.5, ez = tz;
    const dx = ex - sx, dy = ey - sy, dz = ez - sz, L = Math.hypot(dx, dy, dz);
    if (L < 0.1) return;
    const uz = [dx / L, dy / L, dz / L], up = Math.abs(uz[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const ux = [up[1] * uz[2] - up[2] * uz[1], up[2] * uz[0] - up[0] * uz[2], up[0] * uz[1] - up[1] * uz[0]], lx = Math.hypot(...ux);
    ux[0] /= lx; ux[1] /= lx; ux[2] /= lx;
    const uy = [uz[1] * ux[2] - uz[2] * ux[1], uz[2] * ux[0] - uz[0] * ux[2], uz[0] * ux[1] - uz[1] * ux[0]];
    const uv = VF.Textures.uv(m.type === 'elder_guardian' ? 'mob_elder_spike' : 'mob_guardian_spike'), r = 0.04 + 0.04 * m.beam / chargeT;
    R.boxXf(-r, -r, 0, r, r, L, () => uv, null, 15, 15, (px, py, pz) => [sx + ux[0] * px + uy[0] * py + uz[0] * pz, sy + ux[1] * px + uy[1] * py + uz[1] * pz, sz + ux[2] * px + uy[2] * py + uz[2] * pz]);
  },
});
def('guardian', { hp: 30, w: 0.85, h: 0.85, speed: 0.5, swimSpeed: 0.12, aquatic: true, noFall: true, follow: 16, targets: ['squid', 'glow_squid', 'axolotl'], cat: 'misc', despawns: true,
  drops: [['tidestone_shard', 0, 2], ['cod', 0, 1, 'cooked_cod', 0.4], ['tidestone_crystals', 0, 1, null, 0.4]] },
  guardianModel('mob_guardian', 'mob_guardian_eye', 'mob_guardian_spike'), guardianHooks(80, 6));
def('elder_guardian', { hp: 80, w: 2, h: 2, speed: 0.3, swimSpeed: 0.08, aquatic: true, noFall: true, follow: 16, targets: ['squid', 'glow_squid', 'axolotl'], cat: 'misc', despawns: false,
  modelScale: 2.35, kbRes: 1, drops: [['tidestone_shard', 0, 2], ['cod', 0, 1, 'cooked_cod', 0.5], ['tidestone_crystals', 0, 1, null, 0.33]] },
  guardianModel('mob_elder', 'mob_elder_eye', 'mob_elder_spike'),
  Object.assign(guardianHooks(60, 8), { tick(m, em) {
    m.spikes = Math.hypot(m.vx, m.vz) < 0.03;
    const P = em.player;
    if (m.age % 1200 === 0 && P && P.alive && !P.creative && m.dist(P) < 50) { E().add(P, 'mining_fatigue', 6000, 2); em.puff(P.x, P.eyeY, P.z, 10, [0.5, 0.6, 0.6], 1, 0.1); }
  } }));
def('deepwatcher', { hp: 500, w: 0.9, h: 2.9, speed: 0.3, damage: 30, kbRes: 1, attackInterval: 18, huntsPlayer: false, follow: 32, cat: 'misc', despawns: false, drops: [] },
  st => {
    const m = st.mob, s = swing(st), hp = [0, 34, 0], hr = headRot(st), sw = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) * 1.2 : 0, boom = m.boom > 0 ? 1.2 : 0;
    return [
      part([-6.5, 0, -3, -0.5, 13, 3], 'mob_deepwatcher', [-3.5, 13, 0], [s * 0.5, 0, 0]), part([0.5, 0, -3, 6.5, 13, 3], 'mob_deepwatcher', [3.5, 13, 0], [-s * 0.5, 0, 0]),
      part([-9, 13, -5.5, 9, 34, 5.5], TX('mob_deepwatcher', 'mob_deepwatcher_chest'), [0, 13, 0], [boom * 0.2, 0, 0]),
      part([-8, 34, -5, 8, 50, 5], TX('mob_deepwatcher', 'mob_deepwatcher_face'), hp, hr),
      part([-14, 42, -1, -8, 50, 1], 'mob_deepwatcher_horn', hp, hr, null, true), part([8, 42, -1, 14, 50, 1], 'mob_deepwatcher_horn', hp, hr, null, true),
      part([-13, 8, -4, -9, 34, 4], 'mob_deepwatcher', [-11, 32, 0], [-s * 0.5 - sw - boom, 0, 0]), part([9, 8, -4, 13, 34, 4], 'mob_deepwatcher', [11, 32, 0], [s * 0.5 - sw - boom, 0, 0]),
    ];
  },
  {
    tick(m, em) {
      const P = em.player;
      if (m.boom > 0) m.boom--;
      if (!P || !P.alive || P.creative) return;
      const d = m.dist(P);
      if (m.age % 120 === 0 && d < 20) E().add(P, 'darkness', 260, 0, false);
      // blind: hears movement (not sneaking) within 16 blocks, smells within 4
      const moving = Math.hypot(P.x - P.px, P.y - P.py, P.z - P.pz) > 0.02 && !P.sneaking;
      if ((d < 16 && moving) || d < 4) { m.heard = (m.heard || 0) + (d < 4 ? 3 : 2); m.lastHeard = [P.x, P.y, P.z]; }
      if (m.heard >= 80 && !m.target) { m.target = P; m.anger = 1200; m.provoked = true; }
      if (m.heard > 0 && m.age % 20 === 0) m.heard--;
    },
    idle(m) { if (m.lastHeard && (m.heard || 0) > 10) { if (m.moveTo(m.lastHeard[0], m.lastHeard[1], m.lastHeard[2], 0.7) < 1.5) m.lastHeard = null; return true; } return false; },
    combat(m, T, em, dist, sees) { // sonic boom at range, crushing melee up close
      m.boomCd = (m.boomCd || 0) - 1;
      if (dist > 3 && dist < 15 && sees && m.boomCd <= 0) {
        m.boom = 34; m.boomCd = 74;
        em.puff((m.x + T.x) / 2, m.eyeY - 0.5, (m.z + T.z) / 2, 20, [0.4, 0.9, 0.95], dist / 2, 0.15);
        if (isPlayer(T)) { T.lastAttackerName = 'Deepwatcher'; T.hurt(10, 'magic'); T.knockback(2.5 * 0.5, T.x - m.x, T.z - m.z); T.vy += 0.5; }
        else T.hurt(10, false, T.x - m.x, T.z - m.z, 1.25, 'magic', m);
        return true;
      }
      if (m.boom > 0) return true;
      return false;
    },
  });
def('gustling', { hp: 30, w: 0.6, h: 1.77, speed: 0.6, attack: 'wind', ranged: { range: 16, draw: 1, interval: 40, keep: [4, 10], strafe: true }, noFall: true, cat: 'misc', despawns: false,
  drops: [['gust_rod', 1, 2]] },
  st => {
    const t = st.age * 0.15, wind = { all: 'mob_gustling_wind' };
    const p = [
      part([-4, 20, -4, 4, 28, 4], TX('mob_gustling', 'mob_gustling_face'), [0, 20, 0], headRot(st)),
      part([-3.5, 0, -3.5, 3.5, 8, 3.5], wind, [0, 0, 0], [0, t * 3, 0]),
      part([-2.5, 8, -2.5, 2.5, 17, 2.5], wind, [0, 0, 0], [0, -t * 2, 0]),
    ];
    for (let i = 0; i < 3; i++) { const a = t + i * TAU / 3, x = Math.cos(a) * 5, z = Math.sin(a) * 5; p.push(part([x - 1, 10 + i * 2, z - 1, x + 1, 20 + i * 2, z + 1], 'mob_gust_rod')); }
    return p;
  },
  {
    hurt(m, a, magic, attacker, proj) { return proj ? null : a; }, // deflects projectiles
    tick(m) { if (m.target && m.onGround && Math.random() < 0.02) { const a = Math.random() * TAU; m.vy = 0.8; m.vx += Math.cos(a) * 0.5; m.vz += Math.sin(a) * 0.5; } },
  });
def('barkstalker', { hp: 1, w: 0.9, h: 2.7, speed: 0.4, damage: 3, follow: 32, cat: 'misc', despawns: false, drops: [] },
  st => {
    const m = st.mob, s = m.frozen ? 0 : swing(st), hp = [0, 34, 0], sw = m.swingT > 0 ? Math.sin(m.swingT / 6 * Math.PI) : 0;
    return [
      part([-3, 0, -1.5, -1, 16, 1.5], 'mob_barkstalker', [-2, 16, 0], [s * 0.6, 0, 0]), part([1, 0, -1.5, 3, 16, 1.5], 'mob_barkstalker', [2, 16, 0], [-s * 0.6, 0, 0]),
      part([-4, 16, -2.5, 4, 34, 2.5], 'mob_barkstalker'),
      part([-4, 34, -4, 4, 43, 4], TX('mob_barkstalker', 'mob_barkstalker_face'), hp, m.frozen ? [0, 0, 0] : headRot(st)),
      part([-6, 12, -1, -4, 34, 1], 'mob_barkstalker', [-5, 33, 0], [-s * 0.6, 0, 0]), part([4, 12, -1, 6, 34, 1], 'mob_barkstalker', [5, 33, 0], [s * 0.6 - sw * 1.5, 0, 0]),
    ];
  },
  { ai(m, em) { // can only move while no player is looking at it
      const P = em.player;
      m.frozen = !!(P && P.alive && !P.creative && m.dist(P) < 48 && lookingAt(P, m, 0.6 * m.dist(P)) && m.canSee(P));
      if (m.frozen) { m.vx *= 0.3; m.vz *= 0.3; return true; }
      return false;
    } });

// zombies, husks and drowned also hunt baby turtles in the classic rules; skeletons flee wolves (core). Undead set: used by effects (instant health/damage swap)
for (const n of ['zombie', 'skeleton', 'husk', 'drowned', 'zombie_villager', 'stray', 'bogbones', 'phantom', 'skeleton_horse', 'zombie_horse']) MOBS[n].undead = true;
// mobs that can be summoned but do not spawn naturally anywhere yet
VF.SUMMON_ONLY = ['tadpole', 'fetchling', 'fungal_cow', 'skeleton_horse', 'zombie_horse', 'snuffler', 'silverfish', 'warpmite', 'hexling', 'siegebeast', 'guardian', 'elder_guardian', 'deepwatcher', 'gustling', 'barkstalker'];
})(globalThis.VF = globalThis.VF || {});
