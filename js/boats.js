// Voxel Frontier - boats (classic Boat physics): one boat and one chest boat per wood type, as mob types with their own
// movement (`ownMove`). Floats on water (buoyancy to the surface), slides on ice, crawls on land; A/D turn it,
// W/S row; paddles animate; holds the player plus one mob (a chest boat: the player or one mob, plus 27 slots);
// breaks into its item after enough hits (creative: at once); a fall of more than 3 blocks onto land breaks it
// into planks and sticks. Loaded after railcarts.js, before player.js.
(function (VF) {
'use strict';
const B = VF.B, BL = VF.BLOCKS;
const id = s => s & 1023, meta = s => s >>> 10;
const DEG = Math.PI / 180;
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const H = 0.5625, HALF = 0.6875; // classic boat: 1.375 wide, 0.5625 tall

// ------------------------------------------------------------------ water around the boat
// the top of the water in a cell (sources and falling water are full-ish; flowing water lower; water above = full)
function waterTop(w, x, y, z) {
  const s = w.getBlock(x, y, z);
  if (id(s) !== B.water) return null;
  if (id(w.getBlock(x, y + 1, z)) === B.water) return y + 1;
  const m = meta(s) & 15;
  return y + (m === 0 || (m & 8) ? 8 / 9 : (8 - (m & 7)) / 9);
}
// the classic rules: under water / in water (with the water level) / on land (with friction) / in the air
function status(m) {
  const w = m.world, x0 = Math.floor(m.x - HALF), x1 = Math.floor(m.x + HALF - 1e-4), z0 = Math.floor(m.z - HALF), z1 = Math.floor(m.z + HALF - 1e-4);
  // under water: water above the top of the boat
  const ty = Math.floor(m.y + H + 0.001);
  let under = false, flowing = false;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const t = waterTop(w, x, ty, z);
    if (t !== null && t > m.y + H + 0.001) { under = true; if (meta(w.getBlock(x, ty, z)) & 15) flowing = true; }
  }
  if (under) return { st: flowing ? 'flowing' : 'under' };
  // in water: the bottom of the boat is below a water surface
  let level = -Infinity;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = Math.floor(m.y); y <= Math.floor(m.y + H); y++) {
    const t = waterTop(w, x, y, z);
    if (t !== null && t > level) level = t;
  }
  if (level > m.y) return { st: 'water', level };
  // on land: the classic version averages the slipperiness of the blocks under the boat (0.6 for most, 0.98 ice, 0.989 blue ice)
  if (m.onGround) {
    let sum = 0, n = 0;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const b = id(w.getBlock(x, Math.floor(m.y - 0.001), z));
      if (!b || !VF.SOLID[b]) continue;
      sum += BL[b].slippery || 0.6; n++;
    }
    if (n) return { st: 'land', fric: sum / n };
  }
  return { st: 'air' };
}

// ------------------------------------------------------------------ the tick (the classic rules: floatBoat, controlBoat, move)
function boatTick(m, em) {
  const w = m.world;
  m.stepHeight = 0;
  if (m.wobble > 0) m.wobble--;
  if (m.cdmg > 0) m.cdmg--;
  if (m.pickCd > 0) m.pickCd--;
  const s = status(m), last = m.bstat || 'air';
  // floatBoat
  let grav = -0.04, buoy = 0, mom = 0.05;
  if (last === 'air' && s.st !== 'air' && s.st !== 'land') { // splashing down: settle on the surface at once
    if (s.st === 'water') { m.y = s.level - H + 0.101; m.vy = 0; }
  }
  if (s.st === 'water') { buoy = (s.level - m.y) / H; mom = 0.9; }
  else if (s.st === 'flowing') { grav = -7e-4; mom = 0.9; }
  else if (s.st === 'under') { buoy = 0.01; mom = 0.45; }
  else if (s.st === 'air') mom = 0.9;
  else if (s.st === 'land') { mom = s.fric; if (m.rider) mom /= 2; }
  m.bstat = s.st;
  m.vx *= mom; m.vz *= mom; m.drot = (m.drot || 0) * mom;
  m.vy += grav;
  if (buoy > 0) m.vy = (m.vy + buoy * 0.06153846) * 0.75;
  // controlBoat (rider input: strafe +1 = right, fwd +1 = forward)
  const P = m.rider, inp = P && P.rideInput;
  let left = false, right = false, up = false, down = false;
  if (inp) {
    left = inp.strafe < 0; right = inp.strafe > 0; up = inp.fwd > 0; down = inp.fwd < 0;
    let f = 0;
    if (left) m.drot -= 1; if (right) m.drot += 1;
    if (right !== left && !up && !down) f += 0.005;
    if (up) f += 0.04; if (down) f -= 0.005;
    // classic yaw grows turning right; ours grows turning left
    m.yaw -= m.drot * DEG;
    P.yaw -= m.drot * DEG;
    m.vx += -Math.sin(m.yaw) * f; m.vz += -Math.cos(m.yaw) * f;
    // the rider's view stays within 105 degrees of the bow (the classic rules)
    const d = angDiff(m.yaw, P.yaw), lim = 105 * DEG;
    if (Math.abs(d) > lim) P.yaw = m.yaw + Math.sign(d) * lim;
  } else m.yaw -= m.drot * DEG;
  m.headYaw = m.yaw;
  // paddles: left oar while turning right or rowing, right oar while turning left or rowing (the classic rules)
  const padL = (right && !left) || up, padR = (left && !right) || up;
  for (const [k, on] of [['padL', padL], ['padR', padR]]) {
    m['p' + k] = m[k] || 0;
    if (on) {
      const before = m[k] || 0; m[k] = before + Math.PI / 8;
      if (s.st === 'water' && Math.floor(before / (2 * Math.PI)) !== Math.floor(m[k] / (2 * Math.PI))) VF.sfx('boat_paddle', m.x, m.y, m.z, 0.5, 0.8 + Math.random() * 0.4);
    } else if (m[k]) { // let the oar come to rest
      const r = ((m[k] % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if (r > 0.2) m[k] += Math.min(Math.PI / 8, 2 * Math.PI - r); else m[k] -= r;
    }
  }
  // move
  const fall = m.fallDistance;
  m.move(m.vx, m.vy, m.vz);
  if (m.dead) return;
  if (s.st === 'water' || s.st === 'under' || s.st === 'flowing') m.fallDistance = 0;
  if (m.onGround) {
    if (fall > 3 && s.st !== 'water' && status(m).st === 'land') { // the classic rules: a hard landing smashes it into planks and sticks
      if (m.rider) { const R = m.rider; R.dismount(); R.fallDistance = fall; }
      wreck(m, em); return;
    }
    m.fallDistance = 0;
  }
  bump(m, em);
  // the mob passenger sits behind a rider (handled in mobs.js through def.seatOf)
  if (m.passenger) { const p = m.passenger; if (p.dead || p.deathTime || p.cart !== m) m.passenger = null; }
}
// smashed by a fall: 3 planks + 2 sticks (the classic rules); the chest boat also spills its chest and drops a chest
function wreck(m, em) {
  if (m.dead) return;
  if (m.passenger) { m.passenger.cart = null; m.passenger = null; }
  m.dead = true;
  const wood = m.def.boat;
  for (let i = 0; i < 3; i++) em.spawnItem(m.x, m.y + 0.3, m.z, VF.makeStack(wood + '_planks'));
  for (let i = 0; i < 2; i++) em.spawnItem(m.x, m.y + 0.3, m.z, VF.makeStack('stick'));
  if (m.def.chestBoat) em.spawnItem(m.x, m.y + 0.3, m.z, VF.makeStack('chest'));
  for (const it of m.cartItems || []) if (it) em.spawnItem(m.x, m.y + 0.4, m.z, it);
  VF.sfxBlock('break', VF.state(B[wood + '_planks'] || B.oak_planks), Math.floor(m.x), Math.floor(m.y), Math.floor(m.z));
}
function breakBoat(m, drops) {
  if (m.dead) return;
  if (m.rider) m.rider.dismount();
  if (m.passenger) { m.passenger.cart = null; m.passenger = null; }
  m.dead = true;
  const em = m.ents; if (!em) return;
  if (drops) em.spawnItem(m.x, m.y + 0.4, m.z, VF.makeStack(m.type));
  for (const it of m.cartItems || []) if (it) em.spawnItem(m.x, m.y + 0.4, m.z, it);
  VF.sfxBlock('break', VF.state(B[m.def.boat + '_planks'] || B.oak_planks), Math.floor(m.x), Math.floor(m.y), Math.floor(m.z));
}
// things bumping into the boat; a mob touching a boat with room climbs in (the classic rules: not players, water animals or big mobs)
const SEATS = m => m.def.chestBoat ? 1 : 2;
const RIDES = e => e.isMob && !e.def.cart && !e.def.boat && !e.def.selfMove && !e.def.aquatic && !e.def.flies && e.w < 1.375 && !e.rider && !e.cart && !(e.pickCd > 0)
  && e.type !== 'iron_sentinel' && e.type !== 'deepwatcher' && e.type !== 'star_dragon';
function bump(m, em) {
  const b = m.bb(), P = em.player;
  const used = (m.rider ? 1 : 0) + (m.passenger ? 1 : 0);
  for (const e of P ? [P, ...em.list] : em.list) {
    if (e === m || e.dead || e.deathTime || e === m.passenger || e.cart || e.isCloud) continue;
    if (e === P ? (!P.alive || P.vehicle === m || P.flying) : !e.isMob) continue;
    const eb = e.bb();
    if (eb[0] >= b[3] || eb[3] <= b[0] || eb[2] >= b[5] || eb[5] <= b[2] || eb[1] >= b[4] + 0.1 || eb[4] <= b[1]) continue;
    if (e !== P && used < SEATS(m) && RIDES(e) && !(m.rider && SEATS(m) < 2)) { m.passenger = e; e.cart = m; e.pickCd = 0; return; }
    let dx = e.x - m.x, dz = e.z - m.z, d = Math.hypot(dx, dz);
    if (d < 1e-3) continue;
    dx /= d; dz /= d; const k = 0.05 * Math.min(1, 1 / d);
    if (e.def && (e.def.boat || e.def.cart)) { m.vx -= dx * k; m.vz -= dz * k; e.vx += dx * k; e.vz += dz * k; continue; }
    m.vx -= dx * k * 0.5; m.vz -= dz * k * 0.5; e.vx += dx * k; e.vz += dz * k;
  }
}

// ------------------------------------------------------------------ model
const { part } = VF.MobKit;
function boatModel(wood, chest) {
  const T = wood + '_planks';
  return st => {
    const m = st.mob, a = st.a;
    const wob = m.wobble ? Math.sin((m.wobble - a) * 1.2) * (m.wobble / 10) * 0.2 * (m.hurtDir || 1) : 0, r = [0, 0, wob], pv = [0, 4, 0];
    // floor up to 6 px hides the water surface inside the hull (the boat floats 5.9 px deep)
    const P = [part([-10, 0, -14, 10, 6.2, 14], T, pv, r),
      part([-11, 3, -15, -10, 11, 15], T, pv, r), part([10, 3, -15, 11, 11, 15], T, pv, r),
      part([-10, 3, -16, 10, 10, -14], T, pv, r), part([-10, 3, 14, 10, 10, 16], T, pv, r),
      part([-10, 6.2, -2, 10, 7.2, 2], T, pv, r)]; // the bench
    if (chest) P.push(part([-6, 6.2, 3, 6, 18, 15], { all: 'chest_side', top: 'chest_top', bottom: 'chest_top', back: 'chest_front' }, pv, r));
    // oars: they swing fore and aft with the stroke and dip into the water
    const ang = k => { const v = (m['p' + k] || 0) + ((m[k] || 0) - (m['p' + k] || 0)) * a; return v; };
    for (const [side, k] of [[1, 'padL'], [-1, 'padR']]) {
      // padL is the port (left, -x) oar; padR starboard (+x)
      const sx = side === 1 ? -1 : 1, ph = ang(k);
      const swing = -Math.sin(ph) * 0.7, dip = 0.35 + Math.max(0, Math.cos(ph)) * 0.25;
      const piv = [sx * 10.5, 9, -1], rot = [0, sx * swing, -sx * dip];
      const x0 = sx > 0 ? 10.5 : -26.5, x1 = sx > 0 ? 26.5 : -10.5;
      P.push(part([x0, 8.5, -1.5, x1, 9.5, -0.5], T, piv, rot));
      const bx0 = sx > 0 ? 20 : -26.5, bx1 = sx > 0 ? 26.5 : -20;
      P.push(part([bx0, 7.5, -2.5, bx1, 10.5, 0.5], T, piv, rot));
    }
    return P;
  };
}

// ------------------------------------------------------------------ the mob types
const SAVE = ['cartItems', 'cdmg'];
for (const k of SAVE) if (VF.MOB_SAVE_KEYS && !VF.MOB_SAVE_KEYS.includes(k)) VF.MOB_SAVE_KEYS.push(k);
for (const wood of VF.WOODS) for (const chest of [false, true]) {
  const type = wood + (chest ? '_chest_boat' : '_boat'), item = VF.ITEMS[VF.I[type]];
  VF.defineMob(type, { hp: 1, w: 1.375, h: H, speed: 0, kind: 'passive', cat: 'misc', despawns: false, attack: 'none', ownMove: true, noPush: true, noFall: true,
    fireImmune: true, kbRes: 1, display: item ? item.display : type, drops: [], boat: wood, chestBoat: chest, riderY: -0.05, step: 0,
    // the mob passenger: behind a riding player (the classic rules: rider 0.2 forward, passenger 0.6 back), else in the middle
    seatOf: b => { const back = b.rider ? -0.6 : 0, s = Math.sin(b.yaw), c = Math.cos(b.yaw); return [-s * back, 0.05, -c * back]; } },
  boatModel(wood, chest),
  {
    init(m) { m.persistent = true; if (chest) m.cartItems = new Array(27).fill(null); },
    restore(m) { if (chest && !Array.isArray(m.cartItems)) m.cartItems = new Array(27).fill(null); },
    ai() { return true; },
    tick: boatTick,
    hurt(m, amount, magic, attacker) {
      if (m.dead) return null;
      if (magic === 'kill' || magic === 'void') { breakBoat(m, false); return null; }
      const blast = VF.explode.depth > 0;
      if (magic && magic !== 'mob' && !blast) return null; // boats don't drown or burn
      const creative = VF.MobKit.isPlayer(attacker) && attacker.creative;
      m.wobble = 10; m.hurtDir = -(m.hurtDir || 1); m.cdmg = (m.cdmg || 0) + amount * 10;
      VF.sfxBlock('hit', VF.state(B[wood + '_planks'] || B.oak_planks), Math.floor(m.x), Math.floor(m.y), Math.floor(m.z));
      if (creative || m.cdmg > 40 || blast) breakBoat(m, !creative);
      return null;
    },
    interact(m, P, hd) {
      if (chest && P.sneaking) { P.events.push({ type: 'open', ui: 'chest', cart: m }); return true; } // sneak + use: the chest
      if (P.sneaking) return false;
      if (m.rider) return false;
      if (m.passenger && SEATS(m) < 2) return false; // a chest boat's one seat is taken
      P.startRiding(m); return true;
    },
  });
}

// ------------------------------------------------------------------ placing a boat (player and dispensers)
function place(P, w, hd) {
  const [dx, dy, dz] = P.lookDir();
  const h = w.raycast(P.x, P.eyeY, P.z, dx, dy, dz, 5, true);
  if (!h) return false;
  const fl = VF.FLUID[id(h.state)];
  let x, y, z;
  if (fl && id(h.state) === B.water) { x = P.x + dx * h.t; z = P.z + dz * h.t; y = (waterTop(w, h.x, h.y, h.z) || h.y + 0.9) - 0.4; }
  else if (h.ny > 0 && !fl) { x = P.x + dx * h.t; z = P.z + dz * h.t; y = h.y + 1; }
  else return false;
  const box = [x - HALF, y, z - HALF, x + HALF, y + H, z + HALF];
  if (!VF.Physics.boxFree(w, box)) return false;
  const m = P.ents.spawnMob(hd.name, x, y, z, P.yaw, { persistent: true });
  if (!m) return false;
  m.savePrev();
  VF.sfxBlock('place', VF.state(B[hd.boat + '_planks'] || B.oak_planks), Math.floor(x), Math.floor(y), Math.floor(z));
  if (!P.creative) P.inv.consumeHeld();
  P.swing();
  return true;
}
// a dispenser facing water (or a block with air above) puts the boat out in front
function dispense(w, em, fx, fy, fz, name) {
  let y = null;
  if (id(w.getBlock(fx, fy, fz)) === B.water) y = (waterTop(w, fx, fy, fz) || fy + 0.9) - 0.4;
  else if (!VF.SOLID[id(w.getBlock(fx, fy, fz))] && id(w.getBlock(fx, fy - 1, fz)) === B.water) y = (waterTop(w, fx, fy - 1, fz) || fy) - 0.4;
  else if (!VF.SOLID[id(w.getBlock(fx, fy, fz))] && VF.SOLID[id(w.getBlock(fx, fy - 1, fz))]) y = fy;
  if (y === null) return false;
  const m = em.spawnMob(name, fx + 0.5, y, fz + 0.5, 0, { persistent: true });
  if (m) m.savePrev();
  return !!m;
}

// ------------------------------------------------------------------ icons and sounds (procedural, original)
if (VF.Textures) (function () {
  const T = VF.Textures, add = T.add, { vary, mul, OUT, rect } = T.paint;
  const WOODC = { oak: [162, 130, 78], spruce: [115, 85, 50], birch: [196, 179, 123], jungle: [160, 115, 80], acacia: [168, 90, 50], dark_oak: [66, 43, 20] };
  for (const wood of VF.WOODS) {
    const c = WOODC[wood] || [150, 115, 65], d = mul(c, 0.7);
    const hull = p => {
      for (let y = 8; y < 13; y++) { const ins = y - 8; for (let x = 1 + Math.floor(ins / 2); x < 15 - Math.floor(ins / 2); x++) p.set(x, y, vary(y === 8 ? mul(c, 1.15) : (x + y) % 5 === 0 ? d : c, p.r, 0.05)); }
      rect(p, 3, 7, 12, 7, d); // inside rim
    };
    add(wood + '_boat', p => { p.clear(); hull(p); for (let i = 0; i < 9; i++) p.set(4 + i, 3 + Math.floor(i / 2.2), [120, 90, 55]); p.outline(OUT); });
    add(wood + '_chest_boat', p => { p.clear(); hull(p); rect(p, 5, 3, 10, 7, [160, 115, 50]); rect(p, 5, 5, 10, 5, [80, 55, 25]); p.set(7, 5, [210, 210, 210]); p.set(8, 5, [210, 210, 210]); p.outline(OUT); });
  }
})();
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { nz, osc } = VF.Sound.synth;
  VF.Sound.recipes.boat_paddle = (o, p) => { nz(o, { filt: 'lowpass', f: [900, 300], dur: 0.35, g: 0.25 }, p); nz(o, { at: 0.05, filt: 'bandpass', f: 2200, q: 3, dur: 0.15, g: 0.05 }, p); };
}

VF.Boats = { status, waterTop, place, dispense, breakBoat };
})(globalThis.VF = globalThis.VF || {});
