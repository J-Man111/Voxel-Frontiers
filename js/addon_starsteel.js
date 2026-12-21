// Voxel Frontier - the Starsteel add-on (original). Switched on per world.
//  - Starsteel ore: starstone meta 1 (a block variant, VF.blockDef: the block table is full). Generated deep inside the outer
//    Starreach islands while the add-on is on (StarreachGen.decorate wrapper below). Needs a diamond pickaxe; drops 4-5 starsteel
//    nuggets (Bounty: classic ore bonus, world.js getDrops), 3-7 XP; Gentle Hand gives the ore item.
//  - 9 nuggets = 1 ingot; armor straight from ingots (recipes.js). Items in items.js.
//  - Phase Teleport (key `phase`, default R, main.js): with all four starsteel pieces on, teleport up to 20 blocks where you
//    look. Costs hunger and health that grow with the distance (like a warp pearl), 1.5 s cooldown.
//  - Starsteel tools: Warp Pocket (drops into the inventory) plus a sneak ability each (StarsteelTools below).
(function (VF) {
'use strict';
const id = s => s & 1023, B = VF.B;

// ------------------------------------------------------------------ tuning
const RANGE = 20;          // blocks
const COOLDOWN = 30;       // ticks
const HP_COST = d => Math.min(5, 1 + d * 0.2);  // 1 at point blank .. 5 at 20 blocks (a warp pearl does 5)
const FOOD_COST = d => 0.3 * d;                 // exhaustion: 6 at 20 blocks (1.5 hunger points)
const ORE_TRIES = 2, ORE_CHANCE = 0.35, ORE_DEPTH = 8; // per outer-island chunk; at least 8 blocks under the surface

// ------------------------------------------------------------------ the ore: starstone, meta 1
const ES = VF.BLOCKS[B.starstone];
ES.variants = ES.variants || {};
ES.variants[1] = Object.assign({}, ES, {
  name: 'starsteel_ore', display: 'Starsteel Ore', itemName: 'starsteel_ore', variants: undefined,
  tex: { all: 'starsteel_ore' }, hardness: 25, tool: 'pickaxe', tier: 3, requiresTool: true, drops: 'starsteel_nugget:4-5',
});
// house rule: dropped Starsteel items (ore, nuggets, ingots, tools, armor) survive explosions (VF.explode)
for (const it of VF.ITEMS) if (it && it.name.startsWith('starsteel_')) it.blastproof = true;

// ------------------------------------------------------------------ textures
if (VF.Textures) (function () {
  const T = VF.Textures, { vary, OUT } = T.paint, add = T.add;
  const STONE = [219, 222, 158], STONED = [190, 192, 128], GEM = [52, 170, 150], GEML = [140, 250, 220], GEMD = [18, 70, 66];
  add('starsteel_ore', p => { // starstone with dark teal crystals that glint
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary((x * 7 + y * 3) % 11 === 0 ? STONED : STONE, p.r, 0.05));
    for (const [cx, cy] of [[4, 4], [11, 6], [6, 11], [12, 12], [2, 9]]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 1 && p.r.next() < 0.6) continue;
      p.set(cx + dx, cy + dy, dx === -1 && dy === -1 ? GEML : dx + dy > 0 ? GEMD : GEM);
    }
  });
  add('starsteel_nugget', p => { p.clear();
    for (const [x, y, c] of [[6, 6, GEML], [7, 6, GEM], [8, 7, GEM], [6, 7, GEM], [7, 7, GEM], [7, 8, GEMD], [8, 8, GEMD], [9, 8, GEM], [6, 8, GEM], [8, 9, GEMD], [7, 9, GEMD]]) p.set(x, y, c);
    p.outline(OUT); });
  add('starsteel_ingot', p => { p.clear();
    for (let y = 5; y <= 10; y++) for (let x = 2; x <= 13; x++) {
      const sh = y - 5; if (x < 2 + (5 - sh) || x > 13 - sh) continue;
      p.set(x, y, vary(y === 5 ? GEML : y >= 9 ? GEMD : GEM, p.r, 0.06));
    }
    p.outline(OUT); });
})();

// ------------------------------------------------------------------ sounds
if (VF.Sound && VF.Sound.recipes && VF.Sound.synth) {
  const { osc, nz } = VF.Sound.synth;
  Object.assign(VF.Sound.recipes, {
    // leaving: a sucking reverse whoosh that rises into a ring
    phase_out: (o, p) => { nz(o, { filt: 'bandpass', f: [400, 3000], q: 3, dur: 0.22, a: 0.18, g: 0.3 }, p); osc(o, { f: [220, 880], dur: 0.25, a: 0.15, g: 0.12, vib: [40, 30] }, p); },
    // arriving: a soft thump and a falling shimmer
    phase_in: (o, p) => { nz(o, { filt: 'lowpass', f: [900, 150], dur: 0.2, g: 0.4 }, p); osc(o, { f: [1300, 500], dur: 0.45, g: 0.1, vib: [25, 40] }, p);
      osc(o, { at: 0.04, type: 'triangle', f: [1950, 760], dur: 0.35, g: 0.05 }, p); },
    // no room / cooling down: a dull fizz
    phase_fail: (o, p) => { nz(o, { filt: 'bandpass', f: [900, 400], q: 2, dur: 0.18, g: 0.2 }, p); osc(o, { type: 'square', f: [160, 110], dur: 0.12, g: 0.04, filt: ['lowpass', 600] }, p); },
  });
}

// ------------------------------------------------------------------ ore generation (outer islands only, while the add-on is on)
if (VF.StarreachGen) {
  const decorate = VF.StarreachGen.prototype.decorate;
  VF.StarreachGen.prototype.decorate = function (world, chunk, A) {
    decorate.call(this, world, chunk, A);
    if (!VF.addonOn('starsteel')) return;
    const x0 = chunk.cx * 16, z0 = chunk.cz * 16;
    if (Math.hypot(x0 + 8, z0 + 8) < 900) return; // the main island has none (outer islands start at 900 blocks)
    const rng = new VF.Random(VF.hash2(this.seed ^ 0xe7de71e, chunk.cx, chunk.cz)), ORE = B.starstone | (1 << 10);
    for (let k = 0; k < ORE_TRIES; k++) {
      const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16), roll = rng.next(), [lo, hi] = this.col(x, z);
      if (roll >= ORE_CHANCE || hi - lo < ORE_DEPTH + 3) continue;
      let y = lo + 1 + rng.nextInt(hi - ORE_DEPTH - lo - 1);
      // a small vein: 1-3 ores walking through the starstone
      for (let n = 1 + rng.nextInt(3), cx = x, cz = z; n > 0; n--) {
        if (A.get(cx, y, cz) === B.starstone) A.set(cx, y, cz, ORE);
        const d = rng.nextInt(6);
        if (d === 0) cx++; else if (d === 1) cx--; else if (d === 2) cz++; else if (d === 3) cz--; else if (d === 4) y++; else y--;
        if (cx >> 4 !== chunk.cx || cz >> 4 !== chunk.cz) break; // stay in this chunk
      }
    }
  };
}

// ------------------------------------------------------------------ Phase Teleport
const fullSet = P => P.inv.armor.every(a => a && VF.ITEMS[a.id].starsteel);
const Starsteel = {
  RANGE, COOLDOWN,
  fullSet,
  ready(P) { return !(P.phaseAt !== undefined && P.age - P.phaseAt < COOLDOWN && P.age >= P.phaseAt); },
  phase(P) {
    if (!P || !P.alive || P.sleeping) return false;
    if (!fullSet(P)) {
      if (P.inv.armor.some(a => a && VF.ITEMS[a.id].starsteel)) P.events.push({ type: 'msg', text: 'Phase Teleport needs all four pieces of Starsteel armor.' });
      return false;
    }
    const fail = () => { VF.sfx('phase_fail', P.x, P.eyeY, P.z, 0.6); return false; };
    if (!this.ready(P)) return fail();
    const w = P.world, [dx, dy, dz] = P.lookDir(), ex = P.x, ey = P.eyeY, ez = P.z, eye = P.eyeY - P.y;
    const half = P.w / 2, h = P.h, fits = (x, y, z) => VF.Physics.boxFree(w, [x - half, y, z - half, x + half, y + h, z + half]);
    const bh = w.raycast(ex, ey, ez, dx, dy, dz, RANGE);
    let dest = null;
    if (bh && bh.ny > 0) { // looking at the top of a block: stand on it
      const x = ex + dx * bh.t, z = ez + dz * bh.t;
      if (fits(x, bh.y + 1, z)) dest = [x, bh.y + 1, z];
    }
    // otherwise as far along the line of sight as the body fits (eyes on the line; feet dropped onto a floor just below)
    for (let t = (bh ? bh.t : RANGE) - 0.35; !dest && t >= 1; t -= 0.25) {
      const x = ex + dx * t, y = ey + dy * t - eye, z = ez + dz * t;
      if (!fits(x, y, z)) continue;
      let fy = y; for (let k = 0; k < 4 && fits(x, fy - 0.25, z); k++) fy -= 0.25; // settle up to a block onto a floor
      dest = [x, fy, z];
    }
    if (!dest) return fail();
    const dist = Math.hypot(dest[0] - P.x, dest[1] - P.y, dest[2] - P.z);
    if (dist < 1) return fail();
    // like a warp pearl: hunger and a little health, more the further you go (none in creative)
    if (!P.creative) { P.exhaust(FOOD_COST(dist)); P.lastAttackerName = 'Phase Teleport'; P.hurt(HP_COST(dist), 'phase'); if (!P.alive) return true; }
    if (P.vehicle && P.dismount) P.dismount();
    const em = P.ents;
    if (em) for (let i = 0; i < 12; i++) em.effectParticle(P.x + (Math.random() - 0.5) * 0.8, P.y + Math.random() * 1.8, P.z + (Math.random() - 0.5) * 0.8, [0.25, 0.85, 0.75]);
    VF.sfx('phase_out', P.x, P.eyeY, P.z, 0.8);
    P.x = dest[0]; P.y = dest[1]; P.z = dest[2]; P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.savePrev();
    if (em) for (let i = 0; i < 16; i++) em.effectParticle(P.x + (Math.random() - 0.5) * 0.8, P.y + Math.random() * 1.8, P.z + (Math.random() - 0.5) * 0.8, [0.35, 1, 0.85]);
    VF.sfx('phase_in', P.x, P.eyeY, P.z, 0.9);
    P.phaseAt = P.age;
    return true;
  },
};
VF.Starsteel = Starsteel;

// ------------------------------------------------------------------ Starsteel tools (items.js `starsteelTool`)
// Passive, every tool - Warp Pocket: blocks it breaks drop straight into the inventory (what doesn't fit lands at your feet).
// Sneak abilities: sword Void Strike, pickaxe Vein Phase, axe Timber, shovel Excavate, hoe Reaping Ring.
const STRIKE_RANGE = 16, STRIKE_CD = 100, VEIN_MAX = 32, TREE_MAX = 160, REAP_R = 4;
const meta = s => s >>> 10, BL = VF.BLOCKS;
const isOre = d => /_ore$/.test(d.name) || d.name === 'relic_slag';
const oreKey = d => d.name.replace(/^darkslate_/, '');
const isLog = d => /_(log|stem)$/.test(d.name) && !d.name.startsWith('stripped_');
const foliage = s => { const d = BL[id(s)]; return d && ((d.isLeaves && (meta(s) & 1)) || /_wart_block$/.test(d.name) || d.name === 'glowcap'); };
const SEED = { wheat: 'wheat_seeds', carrots: 'carrot', potatoes: 'potato', cinder_wart: 'cinder_wart' };

function give(P, stacks) {
  let got = false;
  for (const st of stacks) {
    if (!st || st.count <= 0) continue;
    const left = P.inv.add(st);
    if (left < st.count) got = true;
    if (left > 0) P.ents.spawnItem(P.x, P.y + 0.5, P.z, VF.copyStack(st, left));
  }
  if (got) VF.sfx('pop', P.x, P.y + 1, P.z, 0.4, 1.4 + Math.random() * 0.4);
}
// flood fill from (x, y, z) through the 26 neighbours that pass test; the start block is not included
function flood(w, x, y, z, test, max) {
  const seen = new Set([x + ',' + y + ',' + z]), q = [[x, y, z]], out = [];
  for (let i = 0; i < q.length && out.length < max; i++) {
    const [cx, cy, cz] = q[i];
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy, nz = cz + dz, k = nx + ',' + ny + ',' + nz;
      if (seen.has(k)) continue; seen.add(k);
      if (out.length >= max || !test(nx, ny, nz, w.getBlock(nx, ny, nz))) continue;
      out.push([nx, ny, nz]); q.push([nx, ny, nz]);
    }
  }
  return out;
}
const StarsteelTools = {
  STRIKE_RANGE, STRIKE_CD,
  // the extra blocks a sneaking break takes with it
  area(P, type, x, y, z, s) {
    const w = P.world, def = VF.blockDef(s);
    if (type === 'pickaxe' && isOre(def)) { // Vein Phase: the connected ores of the same kind (stone and darkslate count together)
      const key = oreKey(def);
      return flood(w, x, y, z, (a, b, c, t) => id(t) && isOre(VF.blockDef(t)) && oreKey(VF.blockDef(t)) === key && Math.abs(a - x) + Math.abs(b - y) + Math.abs(c - z) <= 12, VEIN_MAX - 1);
    }
    if (type === 'axe' && isLog(def)) { // Timber: the logs of one tree, from the cut up, only if natural leaves (or wart blocks) touch them
      const logs = flood(w, x, y, z, (a, b, c, t) => id(t) === id(s) && b >= y && Math.abs(a - x) <= 12 && Math.abs(c - z) <= 12, TREE_MAX - 1);
      const natural = [[x, y, z], ...logs].some(([a, b, c]) => foliage(w.getBlock(a + 1, b, c)) || foliage(w.getBlock(a - 1, b, c)) || foliage(w.getBlock(a, b + 1, c))
        || foliage(w.getBlock(a, b, c + 1)) || foliage(w.getBlock(a, b, c - 1)));
      return natural ? logs : [];
    }
    if (type === 'shovel' && def.tool === 'shovel') { // Excavate: a 3x3 square facing the dug side
      const t = P.target;
      let n = t && t.x === x && t.y === y && t.z === z ? [t.nx, t.ny, t.nz] : null;
      if (!n || !(n[0] || n[1] || n[2])) { const d = P.lookDir(), ax = [Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])], m = Math.max(...ax); n = ax.map(v => v === m ? 1 : 0); }
      const out = [];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const [bx, by, bz] = n[1] ? [x + a, y, z + b] : n[0] ? [x, y + a, z + b] : [x + a, y + b, z];
        const bs = w.getBlock(bx, by, bz), bd = VF.blockDef(bs);
        if (id(bs) && bd.tool === 'shovel' && bd.hardness >= 0) out.push([bx, by, bz]);
      }
      return out;
    }
    return [];
  },
  // Void Strike: blink behind the mob you are looking at (up to 16 blocks, in sight) and hit it with a critical hit
  voidStrike(P, inp) {
    const hd = P.heldDef();
    if (!hd || hd.starsteelTool !== 'sword' || P.vehicle || P.attackCharge() < 0.9) return false;
    if (P.strikeAt !== undefined && P.age >= P.strikeAt && P.age - P.strikeAt < STRIKE_CD) return false; // cooling down: a normal swing
    const w = P.world, [dx, dy, dz] = P.lookDir(), ex = P.x, ey = P.eyeY, ez = P.z;
    const hit = P.ents.raycast(ex, ey, ez, dx, dy, dz, STRIKE_RANGE);
    if (!hit) return false;
    const e = hit.e;
    if (e.hitBoxes || (e.def && e.def.selfMove) || e === P.vehicle) return false; // not the dragon, shellguards or your own mount
    const bh = w.raycast(ex, ey, ez, dx, dy, dz, hit.t);
    if (bh && bh.t < hit.t) return false; // a wall in the way
    let ux = e.x - P.x, uz = e.z - P.z; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
    const r = (e.w || 0.6) / 2 + 0.75, half = P.w / 2;
    const fits = (x, y, z) => VF.Physics.boxFree(w, [x - half, y, z - half, x + half, y + P.h, z + half]);
    let dest = null;
    for (const [ox, oz] of [[ux, uz], [-uz, ux], [uz, -ux], [-ux, -uz]]) { // behind, then the sides, then in front
      for (const oy of [0, 0.5, 1, -0.5]) { const x = e.x + ox * r, y = e.y + oy, z = e.z + oz * r; if (fits(x, y, z)) { dest = [x, y, z]; break; } }
      if (dest) break;
    }
    if (!dest) return false;
    const em = P.ents;
    for (let i = 0; i < 10; i++) em.effectParticle(P.x + (Math.random() - 0.5) * 0.8, P.y + Math.random() * 1.8, P.z + (Math.random() - 0.5) * 0.8, [0.25, 0.85, 0.75]);
    VF.sfx('phase_out', P.x, P.eyeY, P.z, 0.7, 1.2);
    if (P.dismount && P.vehicle) P.dismount();
    P.x = dest[0]; P.y = dest[1]; P.z = dest[2]; P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.savePrev();
    const b = e.bb(), tx = e.x - P.x, tz = e.z - P.z;
    P.yaw = Math.atan2(-tx, -tz); P.pitch = Math.atan2((b[1] + b[4]) / 2 - P.eyeY, Math.hypot(tx, tz) || 1);
    for (let i = 0; i < 14; i++) em.effectParticle(P.x + (Math.random() - 0.5) * 0.8, P.y + Math.random() * 1.8, P.z + (Math.random() - 0.5) * 0.8, [0.35, 1, 0.85]);
    VF.sfx('phase_in', P.x, P.eyeY, P.z, 0.8, 1.3);
    P.swing(); P.mining = null;
    P.forceCrit = true;
    try { P.attack(e, inp); } finally { P.forceCrit = false; }
    if (!e.deathTime && !e.dead && VF.Effects) VF.Effects.add(e, 'slowness', 40, 1); // dazed: Slowness II for 2 s
    P.strikeAt = P.age;
    return true;
  },
  // Reaping Ring: harvest the ripe crops within 4 blocks and replant them. Returns false if nothing was ripe (then the hoe tills).
  reap(P, t) {
    const w = P.world, held = P.inv.held, cd = BL[id(t.state)], cy = cd.crop ? t.y : t.y + 1, drops = [];
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dz = -REAP_R; dz <= REAP_R; dz++) for (let dx = -REAP_R; dx <= REAP_R; dx++) {
      const x = t.x + dx, y = cy + dy, z = t.z + dz, s = w.getBlock(x, y, z), d = BL[id(s)];
      if (!d.crop || !(d.wart ? (meta(s) & 3) >= 3 : meta(s) >= 7)) continue;
      if (!P.creative) {
        const got = w.getDrops(s, held), seed = VF.I[SEED[d.name]];
        const st = got.find(g => g.id === seed); if (st) st.count--; // one seed goes back into the ground
        drops.push(...got);
      }
      if (n < 20) P.ents.breakParticles(x, y, z, s);
      w.setBlock(x, y, z, id(s)); // replanted at age 0
      n++;
    }
    if (!n) return false;
    give(P, drops);
    VF.sfxBlock('break', t.state, t.x, t.y, t.z);
    VF.sfx('phase_in', P.x, P.eyeY, P.z, 0.4, 1.6);
    P.swing(); P.damageHeld(1 + Math.floor(n / 8)); P.exhaust(0.005 * n);
    return true;
  },
};
VF.StarsteelTools = StarsteelTools;

if (VF.Player) {
  const PP = VF.Player.prototype, breakAt = PP.breakAt, handleAttack = PP.handleAttack;
  PP.handleAttack = function (inp) {
    if (inp.attackPressed && this.sneaking && StarsteelTools.voidStrike(this, inp)) return;
    return handleAttack.call(this, inp);
  };
  PP.breakAt = function (x, y, z, s) {
    const hd = this.heldDef(), type = hd && hd.starsteelTool;
    if (!type || this.starsteelBreaking) return breakAt.call(this, x, y, z, s);
    const w = this.world, extra = this.sneaking ? StarsteelTools.area(this, type, x, y, z, s) : [];
    const hook = w.hooks.dropItem, got = [];
    if (!this.creative) w.hooks.dropItem = (px, py, pz, st) => got.push(st); // Warp Pocket
    this.starsteelBreaking = true;
    try {
      breakAt.call(this, x, y, z, s);
      const held = this.inv.held, silk = VF.Ench.level(held, 'gentle_hand');
      let xp = 0, n = 0;
      for (const [bx, by, bz] of extra) {
        if (!held || this.inv.held !== held) break; // the tool broke
        const bs = w.getBlock(bx, by, bz), bd = VF.blockDef(bs);
        if (!id(bs)) continue;
        if (n < 12) this.ents.breakParticles(bx, by, bz, bs);
        if (!this.creative && !silk && VF.canHarvest(held, bd)) xp += VF.Ench.blockXp(id(bs), meta(bs));
        w.breakBlock(bx, by, bz, held, { drops: !this.creative });
        this.damageHeld(1); this.exhaust(0.005);
        n++;
      }
      if (xp) this.ents.spawnXp(this.x, this.y + 0.5, this.z, xp);
      if (n) VF.sfx('phase_in', x + 0.5, y + 0.5, z + 0.5, 0.5, 1.5);
    } finally { w.hooks.dropItem = hook; this.starsteelBreaking = false; }
    give(this, got);
  };
}
})(globalThis.VF = globalThis.VF || {});
