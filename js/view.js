// Voxel Frontier - camera perspectives (first person, third person back, third person front) and the player's body model.
// The body is only drawn in the third-person views. Its skin is procedural (an original look, registered before the atlas is built).
(function (VF) {
'use strict';
const T = VF.Textures, { noisy, rect, vary } = T.paint, K = VF.MobKit;

// ---------------------------------------------------------------- player skin tiles
const SKIN = [205, 150, 115], HAIR = [70, 45, 30], SHIRT = [45, 120, 115], PANTS = [50, 55, 90], SHOE = [70, 70, 75];
T.add('player_skin', p => noisy(SKIN, 0.04, 0.06)(p));
T.add('player_face', p => {
  noisy(SKIN, 0.04, 0.06)(p);
  rect(p, 0, 0, 15, 3, HAIR); rect(p, 0, 4, 1, 6, HAIR); rect(p, 14, 4, 15, 6, HAIR);   // fringe and sideburns
  rect(p, 3, 8, 5, 9, [245, 245, 245]); rect(p, 10, 8, 12, 9, [245, 245, 245]);         // eyes
  rect(p, 4, 8, 5, 9, [60, 90, 140]); rect(p, 10, 8, 11, 9, [60, 90, 140]);
  rect(p, 6, 11, 9, 11, [170, 110, 90]); rect(p, 6, 13, 9, 13, [150, 85, 75]);          // nose, mouth
});
T.add('player_hair', p => noisy(HAIR, 0.08, 0.12)(p));
T.add('player_head_side', p => { noisy(SKIN, 0.04, 0.06)(p); rect(p, 0, 0, 15, 5, HAIR); rect(p, 9, 6, 15, 8, HAIR); rect(p, 5, 7, 6, 9, [185, 130, 100]); });
T.add('player_head_back', p => { noisy(HAIR, 0.08, 0.12)(p); });
T.add('player_shirt', p => { noisy(SHIRT, 0.05, 0.08)(p); for (let x = 5; x < 11; x++) p.set(x, 0, vary(SKIN, p.r, 0.03)); });
T.add('player_arm', p => { noisy(SHIRT, 0.05, 0.08)(p); for (let y = 6; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(SKIN, p.r, 0.03)); });
T.add('player_leg', p => { noisy(PANTS, 0.05, 0.08)(p); for (let y = 13; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(SHOE, p.r, 0.05)); });

const TEX = {
  head: { all: 'player_head_side', front: 'player_face', back: 'player_head_back', top: 'player_hair', bottom: 'player_skin' },
  body: 'player_shirt', arm: { all: 'player_arm', top: 'player_shirt', bottom: 'player_skin' }, leg: { all: 'player_leg', top: 'player_leg', bottom: 'mob_black' },
};
const SHIELD_SIDE = { all: 'shield_edge', side: 'shield_face' }, SHIELD_FRONT = { all: 'shield_edge', front: 'shield_face', back: 'shield_back' };
const ARMOR_TINT = { gold: [0.98, 0.83, 0.3], chain: [0.55, 0.56, 0.6], iron: [0.86, 0.86, 0.86], diamond: [0.42, 0.9, 0.86], blackforge: [0.3, 0.27, 0.29], dragon: [0.4, 0.24, 0.58], starsteel: [0.2, 0.55, 0.5] };
const PUMPKIN_HEAD = { all: 'pumpkin_side', front: 'carved_pumpkin_face', top: 'pumpkin_top', bottom: 'pumpkin_top' };

const VIEW_NAMES = ['First person', 'Third person (back)', 'Third person (front)'];

// ---------------------------------------------------------------- camera
// mode 0: unchanged. 1: behind the player looking forward. 2: in front looking back at the player.
// The camera pulls in when a block is in the way (rays from the eye and four offsets, like the classic 8-ray check).
function camera(world, player, cam, mode) {
  if (!mode) return cam;
  const cp = Math.cos(cam.pitch);
  let dx = -Math.sin(cam.yaw) * cp, dy = Math.sin(cam.pitch), dz = -Math.cos(cam.yaw) * cp;
  if (mode === 1) { dx = -dx; dy = -dy; dz = -dz; }
  let dist = 4;
  for (const [ox, oy, oz] of [[0, 0, 0], [0.1, 0.1, 0.1], [-0.1, 0.1, -0.1], [0.1, -0.1, -0.1], [-0.1, -0.1, 0.1]]) {
    const h = world.raycast(cam.x + ox, cam.y + oy, cam.z + oz, dx, dy, dz, 4.2);
    if (h && VF.SOLID[h.state & 1023]) dist = Math.min(dist, Math.max(0.3, h.t - 0.2));
  }
  const out = Object.assign({}, cam, { x: cam.x + dx * dist, y: cam.y + dy * dist, z: cam.z + dz * dist });
  if (mode === 2) { out.yaw = cam.yaw + Math.PI; out.pitch = -cam.pitch; }
  return out;
}

// ---------------------------------------------------------------- body model
// per-player animation state kept between frames (body yaw lags the head; limbs swing with speed)
const anim = { bodyYaw: null, limb: 0, amt: 0, lastT: 0, lx: 0, lz: 0 };
const inflate = (p, d, tex, tint) => {
  const b = p.box;
  return K.part([b[0] - d, b[1] - d, b[2] - d, b[3] + d, b[4] + d, b[5] + d], tex, p.pivot, p.rot, tint);
};
const CUBE_TEX = {};
function heldTexFor(stack) {
  const it = stack && VF.ITEMS[stack.id];
  if (!it) return null;
  if (!it.isBlock) return { kind: 'flat', tex: K.heldTex(it.icon) };
  if (VF.BLOCKS[it.block].icon) return { kind: 'flat', tex: K.heldTex(VF.BLOCKS[it.block].icon) }; // levers, repeaters, ...
  const b = VF.BLOCKS[it.block], im = b.iconMeta !== undefined ? b.iconMeta : b.facing ? 2 : 0, f = n => VF.faceTexName(b, n, im);
  // cached per block: the model's UV cache keys on the texture object, so a new one every frame would pile up
  return CUBE_TEX[b.id] || (CUBE_TEX[b.id] = { kind: 'cube', tex: { top: f(2), bottom: f(3), side: f(4), front: f(5), back: f(4) } });
}

function render(R, player, a, now) {
  if (!player.alive) return;
  const [x, y, z] = player.lerp(a);
  // limb swing from the distance moved since the last frame
  const dtT = anim.lastT ? Math.min(5, (now - anim.lastT) / VF.TICK_MS) : 0;
  anim.lastT = now;
  const moved = Math.hypot(x - anim.lx, z - anim.lz); anim.lx = x; anim.lz = z;
  const spd = dtT > 0 && moved < 3 ? moved / dtT : 0;
  anim.amt += (Math.min(1, spd * 4) - anim.amt) * Math.min(1, 0.4 * dtT);
  anim.limb += spd * 4 * dtT;
  // body yaw follows movement, and never lets the head turn more than ~50 degrees
  const yaw = player.yaw;
  if (anim.bodyYaw === null) anim.bodyYaw = yaw;
  let diff = K.angDiff(anim.bodyYaw, yaw);
  if (spd > 0.01) anim.bodyYaw += diff * Math.min(1, 0.3 * dtT);
  diff = K.angDiff(anim.bodyYaw, yaw);
  if (Math.abs(diff) > 0.87) anim.bodyYaw = yaw - Math.sign(diff) * 0.87;
  if (player.vehicle) anim.bodyYaw = player.vehicle.yaw;
  const body = player.sleeping ? yaw : anim.bodyYaw;

  const swing = player.swingProgress(a);
  const mob = { swingT: swing > 0 ? swing * 6 : 0 };
  const st = { mob, a, headRel: player.sleeping ? 0 : K.angDiff(body, yaw), pitch: player.sleeping ? 0 : player.pitch, limb: anim.limb, amt: player.sleeping ? 0 : anim.amt, age: player.age + a };
  const isShield = st => st && VF.ITEMS[st.id].shield;
  const kOut = st => VF.Kunai && VF.Kunai.hides(player, st); // a kunai out on its lead isn't in the hand (Kunai add-on)
  const held = isShield(player.inv.held) || kOut(player.inv.held) ? null : heldTexFor(player.inv.held);
  const drawing = player.drawing > 0;
  const parts = K.humanoid(st, { legs: TEX.leg, body: TEX.body, arms: TEX.arm, head: TEX.head, limbW: 4, legX: 2,
    armsForward: drawing || player.eating > 0, held: null });
  // riding: legs forward and apart (classic riding pose)
  if (player.vehicle) { parts[0].rot = [1.4137, -0.314, 0]; parts[1].rot = [1.4137, 0.314, 0]; }
  // held item in the right hand (parts[4] is the right arm)
  if (held) {
    const arm = parts[4], hx = (arm.box[0] + arm.box[3]) / 2;
    const hdef = player.heldDef(), sp = player.spearCharge > 0 && hdef && hdef.spear;
    if (sp) { // spear charge: arm forward, the spear level along the view; as the charge is spent its tip dips toward the ground
      const lift = player.spearLift(sp, a), ar = 1.2 - lift * 0.08, pv = arm.pivot;
      arm.rot = [ar, 0, 0];
      const H = [hx, pv[1] - 10 * Math.cos(ar), pv[2] - 10 * Math.sin(ar)];
      parts.push(K.part([H[0] - 0.6, H[1] - 0.6, H[2] - 22, H[0] + 0.6, H[1] + 0.6, H[2] + 8], held.tex, H, [-0.05 - lift * (0.25 - 0.05), 0, 0]));
    } else if (drawing && hdef && hdef.bow) { // drawing a bow: held upright across the arm, string pulled back with the draw
      const f = Math.min(1, (player.drawing + a) / 20), tile = 'bow_held' + (f < 0.1 ? '' : '_pulling_' + (f < 0.65 ? 0 : f < 0.9 ? 1 : 2));
      parts.push(K.part([hx - 0.5, 4, -8, hx + 0.5, 20, 8], K.heldTex(tile), arm.pivot, arm.rot));
    } else if (held.kind === 'flat') parts.push(K.part([hx - 0.5, 4, -10, hx + 0.5, 16, 2], held.tex, arm.pivot, arm.rot));
    else parts.push(K.part([hx - 2.5, 7, -5, hx + 2.5, 12, 0], held.tex, arm.pivot, arm.rot));
  }
  // shields (lowered: along the outside of the arm; raised: across the front of the body) and the off-hand item (left hand)
  const blockSide = player.blocking > 0 ? (player.useHand === 'off' ? 'off' : 'main') : null;
  const shieldOn = (arm, sd, raised) => {
    if (raised) { arm.rot = [1.0, -sd * 0.35, 0]; parts.push(K.part([sd * 2 - 6, 8, -8, sd * 2 + 6, 22, -7], SHIELD_FRONT)); }
    else parts.push(K.part([sd > 0 ? 8 : -9, 3, -6, sd > 0 ? 9 : -8, 17, 6], SHIELD_SIDE, arm.pivot, arm.rot));
  };
  if (isShield(player.inv.held)) shieldOn(parts[4], 1, blockSide === 'main');
  const off = kOut(player.inv.offhand) ? null : player.inv.offhand;
  if (isShield(off)) shieldOn(parts[3], -1, blockSide === 'off');
  else if (off) {
    const oh = heldTexFor(off), arm = parts[3], hx = (arm.box[0] + arm.box[3]) / 2;
    if (oh.kind === 'flat') parts.push(K.part([hx - 0.5, 4, -10, hx + 0.5, 16, 2], oh.tex, arm.pivot, arm.rot));
    else parts.push(K.part([hx - 2.5, 7, -5, hx + 2.5, 12, 0], oh.tex, arm.pivot, arm.rot));
  }
  // armor: slightly larger boxes over the body parts, tinted by material
  const arm = player.inv.armor;
  const mat = s => { const it = s && VF.ITEMS[s.id]; return it && it.iconMaterial ? ARMOR_TINT[it.iconMaterial] : null; };
  if (arm[0]) {
    if (arm[0].id === VF.I.carved_pumpkin) parts.push(inflate(parts[5], 0.6, PUMPKIN_HEAD));
    else { const c = mat(arm[0]); if (c) parts.push(inflate(parts[5], 0.6, 'mob_white', c)); }
  }
  { const c = mat(arm[1]); if (c) for (const i of [2, 3, 4]) parts.push(inflate(parts[i], 0.55, 'mob_white', c)); }
  // glider: two wings on the back, folded down along the body, spread wide while gliding
  if (arm[1] && VF.ITEMS[arm[1].id].glider) {
    // Dragon Wings (add-on): larger, dark wings; tucked back in a dive, flared wide and forward when braking, beating on a flap
    const dw = VF.ITEMS[arm[1].id].dragonWings, ws = dw && VF.Wings ? VF.Wings.pose(player, a) : null;
    const sp = ws ? ws.spread : player.gliding ? 1 : 0, tilt = ws ? ws.tilt : 0, w = dw ? 13 : 11;
    for (const sd of [-1, 1]) {
      const px = sd * 1, box = sd < 0 ? [-w, 1, 2.2, 1, 24, 3.2] : [-1, 1, 2.2, w, 24, 3.2];
      parts.push({ box, tex: dw ? 'mob_dragon_wings' : 'mob_glider', pivot: [px, 24, 2.7], rot: [0.26 + sp * 0.3 + tilt, 0, 0], roll: sd * (0.26 + sp * 1.05) });
    }
  }
  { const c = mat(arm[2]); if (c) for (const i of [0, 1]) parts.push(inflate(parts[i], 0.45, 'mob_white', c)); }
  { const c = mat(arm[3]); if (c) for (const i of [0, 1]) { const p = parts[i], b = p.box; parts.push(K.part([b[0] - 0.6, b[1] - 0.6, b[2] - 0.6, b[3] + 0.6, b[1] + 4.5, b[5] + 0.6], 'mob_white', p.pivot, p.rot, c)); } }

  let [sky, blk] = VF.lightAt(player.world, x, y + 1.2, z);
  const shade = player.hurtTime > 0 ? -1 : 1;
  // poses: sneaking leans forward; sleeping lies flat with the head on the pillow
  const sneak = player.sneaking && !player.flying && !player.sleeping;
  const glide = !!player.gliding && !player.sleeping;
  const lean = glide ? Math.PI / 2 - player.pitch : sneak ? 0.5 : 0, lying = !!player.sleeping;
  const cy = Math.cos(body), sy = Math.sin(body), sc = 1 / 16, cl = Math.cos(lean), sl = Math.sin(lean);
  const by = glide ? 0.3 : sneak ? -0.2 : player.vehicle ? -0.35 : 0;
  for (const p of parts) {
    const [x0, y0, z0, x1, y1, z1] = p.box, pv = p.pivot || [0, 0, 0], r = p.rot || [0, 0, 0];
    const crx = Math.cos(r[0]), srx = Math.sin(r[0]), cry = Math.cos(r[1]), sry = Math.sin(r[1]);
    const crz = Math.cos(p.roll || 0), srz = Math.sin(p.roll || 0);
    const upper = lean && (glide || p.box[1] >= 3.5); // everything above the legs leans forward around the hips (gliding: the whole body)
    const xf = (px, py, pz) => {
      let X = px - pv[0], Y = py - pv[1], Z = pz - pv[2], t;
      if (p.roll) { t = X * crz - Y * srz; Y = X * srz + Y * crz; X = t; } // part roll (Z): glider wings
      t = Y * crx - Z * srx; Z = Y * srx + Z * crx; Y = t;   // part pitch (X)
      t = X * cry + Z * sry; Z = -X * sry + Z * cry; X = t;  // part yaw (Y)
      X += pv[0]; Y += pv[1]; Z += pv[2];
      if (upper) { const yy = Y - 12; t = yy * cl + Z * sl; Z = Z * cl - yy * sl; Y = t + 12; } // top tips toward the front (-z)
      X *= sc; Y *= sc; Z *= sc;
      if (lying) { t = Y; Y = 0.125 - Z; Z = t - 1.75; } // on the back, face up, head toward the bed's head
      return [x + X * cy + Z * sy, y + by + Y, z - X * sy + Z * cy];
    };
    R.boxXf(x0, y0, z0, x1, y1, z1, K.faceUV(p.tex), p.tint || null, sky, blk, xf, shade);
  }
}

VF.View = { camera, render, VIEW_NAMES, anim };
})(globalThis.VF = globalThis.VF || {});
