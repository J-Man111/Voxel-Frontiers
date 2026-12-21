// Voxel Frontier - structure placement & generation.
// Placement uses classic's "random spread" scheme: the world is split into regions of `spacing`
// chunks; each region gets one candidate start chunk at a seeded offset in [0, spacing-separation).
// A structure's full block layout is built deterministically from the seed (independent of chunk load
// order), grouped by chunk, and each chunk applies only its own slice when it is decorated.
(function (VF) {
'use strict';
const B = VF.B;
const st = (name, meta = 0) => { const id = B[name]; if (id === undefined) throw new Error('no block ' + name); return id | (meta << 10); };
const SEA = VF.SEA_LEVEL;
const FDX = VF.FACING_DX, FDZ = VF.FACING_DZ;

// ---------------------------------------------------------------- builder
const OP_SET = 0, OP_FILLDOWN = 1, OP_CLEARUP = 2, OP_IFAIR = 3, OP_IFSOLID = 4, OP_CHEST = 5, OP_WATERAIR = 6;
class Builder {
  constructor(gen) { this.gen = gen; this.ops = new Map(); this.pieces = []; this.tables = []; }
  _op(op, x, y, z, s) {
    if (y < -64 || y > 319) return;
    const k = VF.chunkKey(x >> 4, z >> 4);
    let a = this.ops.get(k);
    if (!a) this.ops.set(k, a = []);
    a.push(op, x, y, z, s);
  }
  set(x, y, z, s) { this._op(OP_SET, x, y, z, s); }
  fillDown(x, y, z, s) { this._op(OP_FILLDOWN, x, y, z, s); }
  clearUp(x, y, z, h) { this._op(OP_CLEARUP, x, y, z, h); }
  setIfAir(x, y, z, s) { this._op(OP_IFAIR, x, y, z, s); }
  setIfSolid(x, y, z, s) { this._op(OP_IFSOLID, x, y, z, s); }
  waterOrAir(x, y, z) { this._op(OP_WATERAIR, x, y, z, 0); }
  chest(x, y, z, facing, table) {
    let ti = this.tables.indexOf(table); if (ti < 0) { ti = this.tables.length; this.tables.push(table); }
    this._op(OP_CHEST, x, y, z, st('chest', facing) | (ti << 16));
  }
  piece(x0, z0, x1, z1) { this.pieces.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]); }
}

function rotState(s, rot) {
  if (!rot) return s;
  const id = s & 1023, meta = (s >>> 10) & 1023, d = VF.BLOCKS[id];
  if (d.axis) { const ax = meta & 3; return (rot & 1) && ax ? id | (((meta & ~3) | (ax === 1 ? 2 : 1)) << 10) : s; }
  if (d.facing || d.door) return id | (((meta & ~3) | (((meta & 3) + rot) & 3)) << 10);
  if (id === B.torch && meta > 0) return id | ((((meta - 1 + rot) & 3) + 1) << 10);
  return s;
}

// local -> world transform (rotation in 90deg clockwise steps; local north (-z) maps to facing `rot`)
class Tf {
  constructor(b, ox, oy, oz, rot = 0) { this.b = b; this.ox = ox; this.oy = oy; this.oz = oz; this.rot = rot & 3; }
  wx(lx, lz) { switch (this.rot) { case 0: return this.ox + lx; case 1: return this.ox - lz; case 2: return this.ox - lx; default: return this.ox + lz; } }
  wz(lx, lz) { switch (this.rot) { case 0: return this.oz + lz; case 1: return this.oz + lx; case 2: return this.oz - lz; default: return this.oz - lx; } }
  set(lx, ly, lz, s) { this.b.set(this.wx(lx, lz), this.oy + ly, this.wz(lx, lz), rotState(s, this.rot)); }
  setIfAir(lx, ly, lz, s) { this.b.setIfAir(this.wx(lx, lz), this.oy + ly, this.wz(lx, lz), rotState(s, this.rot)); }
  setIfSolid(lx, ly, lz, s) { this.b.setIfSolid(this.wx(lx, lz), this.oy + ly, this.wz(lx, lz), rotState(s, this.rot)); }
  fillDown(lx, ly, lz, s) { this.b.fillDown(this.wx(lx, lz), this.oy + ly, this.wz(lx, lz), s); }
  clearUp(lx, ly, lz, h) { this.b.clearUp(this.wx(lx, lz), this.oy + ly, this.wz(lx, lz), h); }
  waterOrAir(lx, ly, lz) { this.b.waterOrAir(this.wx(lx, lz), this.oy + ly, this.wz(lx, lz)); }
  chest(lx, ly, lz, facing, table) { this.b.chest(this.wx(lx, lz), this.oy + ly, this.wz(lx, lz), (facing + this.rot) & 3, table); }
  fill(x0, y0, z0, x1, y1, z1, s) { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, s); }
  walls(x0, y0, z0, x1, y1, z1, s) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++)
      if (x === x0 || x === x1 || z === z0 || z === z1) this.set(x, y, z, typeof s === 'function' ? s(x, y, z) : s);
  }
  door(lx, ly, lz, facing, name) { this.set(lx, ly, lz, st(name, facing & 3)); this.set(lx, ly + 1, lz, st(name, (facing & 3) | 8)); }
  wallTorch(lx, ly, lz, wallDir) { this.set(lx, ly, lz, st('torch', 1 + (wallDir & 3))); }
  piece(x0, z0, x1, z1) { this.b.piece(this.wx(x0, z0), this.wz(x0, z0), this.wx(x1, z1), this.wz(x1, z1)); }
}

// ---------------------------------------------------------------- shared house parts
function gableRoof(tf, s, x0, W, z0, D, y0) {
  for (let i = 0; ; i++) {
    const l = x0 - 1 + i, r = x0 + W - i, y = y0 + i;
    if (l > r) break;
    for (let z = z0 - 1; z <= z0 + D; z++) {
      if (l === r) tf.set(l, y, z, st(s.roofTop));
      else { tf.set(l, y, z, st(s.roof, 1)); tf.set(r, y, z, st(s.roof, 3)); }
      if ((z === z0 || z === z0 + D - 1) && r - l >= 2) for (let x = l + 1; x <= r - 1; x++) tf.set(x, y, z, st(s.planks));
    }
  }
}
function flatRoof(tf, s, W, D, y) {
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) tf.set(x, y, z, st(s.roofTop));
  for (let x = -1; x <= W; x++) { tf.set(x, y, -1, st(s.slab)); tf.set(x, y, D, st(s.slab)); }
  for (let z = 0; z < D; z++) { tf.set(-1, y, z, st(s.slab)); tf.set(W, y, z, st(s.slab)); }
}
// standard box house: floor at local y=0, walls 1..H, door at (doorX, 1, 0) facing in (+z / south)
function shell(tf, s, W, D, H, doorX, opts = {}) {
  const roofH = s.flat ? 2 : Math.ceil(W / 2) + 2;
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
    tf.fillDown(x, -1, z, st(s.found));
    tf.set(x, 0, z, st(opts.floor || s.floor));
    tf.clearUp(x, 1, z, H + roofH + 2);
  }
  for (let y = 1; y <= H; y++) for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
    if (!(x === 0 || x === W - 1 || z === 0 || z === D - 1)) { tf.set(x, y, z, 0); continue; }
    const corner = (x === 0 || x === W - 1) && (z === 0 || z === D - 1);
    tf.set(x, y, z, st(corner ? s.log : (y === 1 && s.base ? s.base : opts.wall || s.wall)));
  }
  // windows
  const wy = 2;
  if (D >= 5) { const wz = Math.floor(D / 2); tf.set(0, wy, wz, st('glass_pane')); tf.set(W - 1, wy, wz, st('glass_pane')); if (D >= 8) { tf.set(0, wy, 2, st('glass_pane')); tf.set(W - 1, wy, 2, st('glass_pane')); tf.set(0, wy, D - 3, st('glass_pane')); tf.set(W - 1, wy, D - 3, st('glass_pane')); } }
  if (W >= 5) { tf.set(Math.floor(W / 2), wy, D - 1, st('glass_pane')); }
  if (W >= 8) { tf.set(2, wy, 0, st('glass_pane')); tf.set(W - 3, wy, 0, st('glass_pane')); }
  tf.door(doorX, 1, 0, 2, s.door);
  if (s.flat) flatRoof(tf, s, W, D, H + 1); else gableRoof(tf, s, 0, W, 0, D, H + 1);
  tf.wallTorch(doorX, 3, 1, 0);
}

// ---------------------------------------------------------------- village
const VSTYLE = {
  plains: { log: 'oak_log', planks: 'oak_planks', wall: 'oak_planks', base: 'cobblestone', stairs: 'oak_stairs', slab: 'oak_slab', fence: 'oak_fence', door: 'oak_door', found: 'cobblestone', roof: 'oak_stairs', roofTop: 'oak_planks', path: 'dirt_path', floor: 'oak_planks', loot: 'village_house', bed: 'red_wool' },
  desert: { log: 'cut_sandstone', planks: 'sandstone', wall: 'sandstone', stairs: 'sandstone_stairs', slab: 'sandstone_slab', fence: 'oak_fence', door: 'oak_door', found: 'sandstone', roof: 'sandstone_stairs', roofTop: 'cut_sandstone', path: 'cut_sandstone', floor: 'cut_sandstone', flat: true, loot: 'village_desert_house', bed: 'blue_wool' },
  savanna: { log: 'acacia_log', planks: 'acacia_planks', wall: 'acacia_planks', base: 'orange_terracotta', stairs: 'acacia_stairs', slab: 'oak_slab', fence: 'acacia_fence', door: 'oak_door', found: 'cobblestone', roof: 'acacia_stairs', roofTop: 'acacia_planks', path: 'dirt_path', floor: 'acacia_planks', loot: 'village_house', bed: 'red_wool' },
  taiga: { log: 'spruce_log', planks: 'spruce_planks', wall: 'spruce_planks', base: 'cobblestone', stairs: 'spruce_stairs', slab: 'spruce_slab', fence: 'spruce_fence', door: 'spruce_door', found: 'cobblestone', roof: 'spruce_stairs', roofTop: 'spruce_planks', path: 'dirt_path', floor: 'spruce_planks', loot: 'village_house', bed: 'gray_wool' },
  snowy: { log: 'spruce_log', planks: 'spruce_planks', wall: 'white_terracotta', base: 'packed_ice', stairs: 'spruce_stairs', slab: 'spruce_slab', fence: 'spruce_fence', door: 'spruce_door', found: 'cobblestone', roof: 'spruce_stairs', roofTop: 'spruce_planks', path: 'dirt_path', floor: 'spruce_planks', loot: 'village_house', bed: 'blue_wool' },
};
function villageStyle(biomeName) {
  if (biomeName === 'desert') return VSTYLE.desert;
  if (biomeName === 'savanna') return VSTYLE.savanna;
  if (biomeName === 'taiga') return VSTYLE.taiga;
  if (biomeName === 'snowy_plains') return VSTYLE.snowy;
  return VSTYLE.plains;
}

// a real bed: foot at (x,y,z), head one step toward local facing f (0 = -z, 1 = +x); colour from the style's wool
function bed(tf, s, x, y, z, f) {
  const name = s.bed.replace('_wool', '_bed');
  tf.set(x, y, z, st(name, f));
  tf.set(x + (f === 1 ? 1 : 0), y, z + (f === 0 ? -1 : 0), st(name, f | 4));
}
// a random villager job site for a house (the smith, library, temple and farms get their own)
const JOBS = ['lectern', 'composter', 'barrel', 'smoker', 'blast_furnace', 'loom', 'stonecutter', 'cauldron', 'cartography_table', 'fletching_table', 'smithing_table', 'grindstone', 'brewing_stand'];
// picked from a hash of the house position (not the layout rng, so villages already partly generated keep their layout)
const jobRoll = (tf, k) => (VF.hash3(tf.ox * 31 + k, tf.oy, tf.oz) >>> 0) % 1000 / 1000;
const jobBlock = (tf, k = 0) => JOBS[Math.floor(jobRoll(tf, k + 7) * JOBS.length)];
// house types: [W, D, build(tf, s, rng)], door at local (doorX,1,0)
const HOUSES = {
  small: { W: 5, D: 5, doorX: 2, weight: 6, build(tf, s, rng) {
    shell(tf, s, 5, 5, 3, 2);
    tf.set(1, 1, 3, st(jobRoll(tf, 1) < 0.75 ? jobBlock(tf) : 'crafting_table', 0));
    const hasChest = rng.chance(0.6); // (kept so the layout rng stays the same)
    bed(tf, s, 3, 1, 3, 0); if (hasChest) tf.chest(1, 1, 1, 1, s.loot);
  } },
  medium: { W: 7, D: 6, doorX: 3, weight: 5, build(tf, s, rng) {
    shell(tf, s, 7, 6, 4, 3);
    tf.set(3, 1, 3, st(s.fence)); tf.set(3, 2, 3, st('white_carpet'));
    tf.set(2, 1, 3, st(s.stairs, 1)); tf.set(4, 1, 3, st(s.stairs, 3));
    tf.chest(1, 1, 4, 1, s.loot);
    tf.set(5, 1, 4, st('bookshelf')); tf.set(5, 2, 4, st('bookshelf'));
    tf.set(5, 1, 2, st(jobBlock(tf), 3));
    bed(tf, s, 1, 1, 2, 0);
  } },
  long: { W: 9, D: 5, doorX: 4, weight: 3, build(tf, s, rng) {
    shell(tf, s, 9, 5, 3, 4);
    tf.set(1, 1, 3, st('crafting_table')); tf.set(2, 1, 3, st(jobRoll(tf, 2) < 0.5 ? jobBlock(tf, 3) : 'furnace', 0));
    tf.chest(7, 1, 3, 0, s.loot);
    bed(tf, s, 6, 1, 1, 1);
  } },
  library: { W: 7, D: 9, doorX: 3, weight: 1, max: 1, build(tf, s, rng) {
    shell(tf, s, 7, 9, 5, 3);
    for (let z = 2; z <= 7; z++) for (let y = 1; y <= 3; y++) { tf.set(1, y, z, st('bookshelf')); tf.set(5, y, z, st('bookshelf')); }
    tf.set(3, 1, 7, st('lectern', 0)); tf.chest(2, 1, 7, 0, s.loot); bed(tf, s, 4, 1, 7, 0);
    tf.wallTorch(3, 4, 7, 2);
  } },
  smith: { W: 9, D: 7, doorX: 4, weight: 2, max: 1, build(tf, s, rng) {
    for (let x = 0; x < 9; x++) for (let z = 0; z < 7; z++) { tf.fillDown(x, -1, z, st('cobblestone')); tf.set(x, 0, z, st('cobblestone')); tf.clearUp(x, 1, z, 8); }
    for (let y = 1; y <= 4; y++) {
      for (let x = 0; x < 9; x++) tf.set(x, y, 6, st(x === 0 || x === 8 ? s.log : 'cobblestone'));
      for (let z = 0; z < 6; z++) { tf.set(0, y, z, st(z === 0 ? s.log : 'cobblestone')); tf.set(8, y, z, st(z === 0 ? s.log : (y <= 1 ? 'cobblestone' : s.planks))); }
      tf.set(4, y, 0, st(s.fence));
    }
    flatRoof(tf, { roofTop: s.planks, slab: s.slab }, 9, 7, 5);
    tf.set(2, 1, 5, st('blast_furnace', 0)); tf.set(3, 1, 5, st('smithing_table'));
    tf.chest(6, 1, 5, 0, 'village_weaponsmith'); bed(tf, s, 7, 1, 5, 0);
    // lava basin
    tf.set(1, 0, 1, st('lava')); tf.set(1, 0, 2, st('lava'));
    tf.set(2, 1, 1, st('cobblestone_slab')); tf.set(2, 1, 2, st('cobblestone_slab'));
    tf.set(6, 1, 2, st('grindstone', 1));
  } },
  temple: { W: 5, D: 9, doorX: 2, weight: 1, max: 1, build(tf, s, rng) {
    const c = { ...s, wall: 'cobblestone', log: 'cobblestone', base: null, floor: 'cobblestone' };
    shell(tf, c, 5, 9, 5, 2);
    // tower at back
    for (let y = 6; y <= 11; y++) for (let x = 0; x < 5; x++) for (let z = 5; z < 9; z++) {
      if (x === 0 || x === 4 || z === 5 || z === 8) tf.set(x, y, z, st(y === 9 && (x === 2 || z === 6) && (x === 0 || x === 4 || z === 8) ? 'glass_pane' : 'cobblestone'));
      else tf.set(x, y, z, 0);
    }
    for (let x = 0; x < 5; x++) for (let z = 5; z < 9; z++) tf.set(x, 12, z, st('cobblestone_slab'));
    tf.chest(2, 1, 7, 0, 'village_temple'); tf.set(1, 1, 7, st('brewing_stand')); bed(tf, s, 3, 1, 7, 0);
    tf.wallTorch(1, 3, 7, 3); tf.wallTorch(3, 3, 7, 1);
  } },
  farm: { W: 9, D: 7, doorX: 4, weight: 4, build(tf, s, rng) {
    const crop = rng.weighted([['wheat', 6], ['carrots', 2], ['potatoes', 2]])[0];
    for (let x = 0; x < 9; x++) for (let z = 0; z < 7; z++) {
      tf.fillDown(x, -1, z, st('dirt')); tf.clearUp(x, 1, z, 6);
      const edge = x === 0 || x === 8 || z === 0 || z === 6;
      if (edge) { tf.set(x, 0, z, st(s.log, 1 + ((z === 0 || z === 6) ? 0 : 1))); if (x === 0 && z === 3) tf.set(x, 1, z, st('composter')); continue; }
      if (x === 4) { tf.set(x, 0, z, st('water')); continue; }
      tf.set(x, 0, z, st('farmland'));
      tf.set(x, 1, z, st(crop, rng.range(2, 7)));
    }
  } },
  pen: { W: 7, D: 7, doorX: 3, weight: 1, build(tf, s, rng) {
    for (let x = 0; x < 7; x++) for (let z = 0; z < 7; z++) { tf.fillDown(x, -1, z, st('dirt')); tf.clearUp(x, 1, z, 4); }
    for (let x = 0; x < 7; x++) for (let z = 0; z < 7; z++) if ((x === 0 || x === 6 || z === 0 || z === 6) && !(z === 0 && x === 3)) tf.set(x, 1, z, st(s.fence));
    tf.set(5, 1, 5, st('hay_block')); tf.set(5, 1, 4, st('hay_block')); tf.set(4, 1, 5, st('hay_block')); tf.set(5, 2, 5, st('hay_block'));
  } },
};

function buildVillage(gen, b, start, rng) {
  const cx = start.x, cz = start.z;
  const biome = VF.BIOMES[gen.biomeAt(cx, cz)];
  const s = villageStyle(biome.parent || biome.name);
  const h0 = gen.height(cx, cz);
  if (h0 < SEA) return false;
  const occ = new Set();
  const K = (x, z) => x * 65536 + z;
  const free = (x, z) => !occ.has(K(x, z));
  const dist = (x, z) => Math.max(Math.abs(x - cx), Math.abs(z - cz));
  // meeting point: well
  {
    const tf = new Tf(b, cx - 2, h0, cz - 2, 0);
    for (let x = -1; x <= 4; x++) for (let z = -1; z <= 4; z++) occ.add(K(cx - 2 + x, cz - 2 + z));
    for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) {
      tf.fillDown(x, -1, z, st('cobblestone')); tf.clearUp(x, 1, z, 6);
      const inner = x >= 1 && x <= 2 && z >= 1 && z <= 2;
      tf.set(x, 0, z, st(inner ? 'water' : 'cobblestone')); if (inner) { tf.set(x, -1, z, st('water')); tf.set(x, -2, z, st('cobblestone')); }
      if (!inner) tf.set(x, 1, z, st('cobblestone_slab'));
      tf.set(x, 4, z, st('cobblestone_slab'));
    }
    for (const [x, z] of [[0, 0], [3, 0], [0, 3], [3, 3]]) { tf.set(x, 2, z, st(s.fence)); tf.set(x, 3, z, st(s.fence)); }
    b.piece(cx - 3, cz - 3, cx + 2, cz + 2);
  }
  const roads = [];
  const pathAt = (x, z) => {
    const y = gen.height(x, z);
    if (y < SEA - 1) { b.set(x, SEA - 1, z, st(s.planks)); b.clearUp(x, SEA, z, 3); }
    else { b.set(x, y, z, st(s.path)); b.clearUp(x, y + 1, z, 3); }
  };
  const addRoad = (x, z, dir, len, depth) => {
    const dx = FDX[dir], dz = FDZ[dir], px_ = FDX[(dir + 1) & 3], pz_ = FDZ[(dir + 1) & 3];
    const cells = [];
    let prev = gen.height(x, z);
    for (let i = 0; i < len; i++) {
      const xx = x + dx * i, zz = z + dz * i;
      const h = gen.height(xx, zz);
      if (Math.abs(h - prev) > 2 || dist(xx, zz) > 72 || h < SEA - 2) break;
      if (i > 0 && !free(xx + dx, zz + dz) && !free(xx + dx * 2, zz + dz * 2)) { cells.push([xx, zz]); break; }
      cells.push([xx, zz]); prev = h;
    }
    if (cells.length < 5) return;
    for (const [xx, zz] of cells) for (let o = -1; o <= 1; o++) {
      const rx = xx + px_ * o, rz = zz + pz_ * o;
      occ.add(K(rx, rz)); pathAt(rx, rz);
    }
    const f = cells[0], l = cells[cells.length - 1];
    b.piece(Math.min(f[0], l[0]) - 1, Math.min(f[1], l[1]) - 1, Math.max(f[0], l[0]) + 1, Math.max(f[1], l[1]) + 1);
    roads.push({ cells, dir });
    if (depth < 2) for (let i = 6; i < cells.length - 3; i += rng.range(9, 16)) {
      if (!rng.chance(0.65)) continue;
      const nd = (dir + (rng.chance(0.5) ? 1 : 3)) & 3;
      addRoad(cells[i][0] + FDX[nd] * 2, cells[i][1] + FDZ[nd] * 2, nd, rng.range(10, 26), depth + 1);
    }
  };
  for (let d = 0; d < 4; d++) addRoad(cx + FDX[d] * 3 + (d === 0 || d === 2 ? 0 : 0), cz + FDZ[d] * 3, d, rng.range(14, 34), 0);
  // houses along roads
  const counts = {};
  let total = 0;
  const types = Object.entries(HOUSES);
  for (const road of roads) {
    for (const side of [(road.dir + 1) & 3, (road.dir + 3) & 3]) {
      for (let i = 1; i < road.cells.length && total < 26;) {
        if (!rng.chance(0.75)) { i += 3; continue; }
        const avail = types.filter(([n, h]) => !h.max || (counts[n] || 0) < h.max).map(([n, h]) => [n, h.weight]);
        const name = rng.weighted(avail)[0], H = HOUSES[name];
        const rot = (side + 2) & 3; // local north -> towards road
        const [rx, rz] = road.cells[i];
        const fx = rx + FDX[side] * 2, fz = rz + FDZ[side] * 2;      // path cell in front of door
        const dxw = fx + FDX[side], dzw = fz + FDZ[side];           // door cell
        const tf0 = new Tf(null, 0, 0, 0, rot);
        const ox = dxw - tf0.wx(H.doorX, 0), oz = dzw - tf0.wz(H.doorX, 0);
        const tf = new Tf(b, ox, 0, oz, rot);
        // validate footprint
        let ok = true, hmin = 1e9, hmax = -1e9;
        for (let lx = -1; lx <= H.W && ok; lx++) for (let lz = 0; lz <= H.D && ok; lz++) {
          const wx = tf.wx(lx, lz), wz = tf.wz(lx, lz);
          if (!free(wx, wz) || dist(wx, wz) > 80) ok = false;
          if ((lx === 0 || lx === H.W - 1 || lx === (H.W >> 1)) && (lz === 0 || lz === H.D - 1 || lz === (H.D >> 1))) {
            const hh = gen.height(wx, wz); hmin = Math.min(hmin, hh); hmax = Math.max(hmax, hh);
          }
        }
        if (!ok || hmax - hmin > 4 || hmin < SEA - 1 || !free(fx, fz)) { i += 2; continue; }
        tf.oy = gen.height(dxw, dzw);
        if (tf.oy < SEA) tf.oy = SEA;
        H.build(tf, s, rng);
        for (let lx = -1; lx <= H.W; lx++) for (let lz = -1; lz <= H.D; lz++) occ.add(K(tf.wx(lx, lz), tf.wz(lx, lz)));
        tf.piece(-1, -1, H.W, H.D);
        if (name !== 'farm' && name !== 'pen') pathAt(fx, fz);
        counts[name] = (counts[name] || 0) + 1; total++;
        i += (rot & 1 ? H.D : H.W) + 1;
      }
    }
  }
  // lamp posts
  for (const road of roads) for (let i = 4; i < road.cells.length; i += 11) {
    const side = (road.dir + (rng.chance(0.5) ? 1 : 3)) & 3;
    const x = road.cells[i][0] + FDX[side] * 2, z = road.cells[i][1] + FDZ[side] * 2;
    if (!free(x, z)) continue;
    const y = gen.height(x, z); if (y < SEA) continue;
    occ.add(K(x, z));
    b.clearUp(x, y + 1, z, 4);
    b.set(x, y + 1, z, st(s.fence)); b.set(x, y + 2, z, st(s.fence)); b.set(x, y + 3, z, st(s.planks)); b.set(x, y + 4, z, st('torch'));
    b.piece(x, z, x, z);
  }
  return total > 0 || roads.length > 0;
}

// ---------------------------------------------------------------- gloomwood manor
function buildManor(gen, b, start, rng) {
  const CELL = 8, FH = 7;
  const nx = rng.range(5, 7), nz = rng.range(4, 6);
  const x0 = start.x - Math.floor(nx * CELL / 2), z0 = start.z - Math.floor(nz * CELL / 2);
  // ground height: average over footprint samples
  let hs = 0, hn = 0;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { hs += gen.height(x0 + i * CELL, z0 + j * CELL); hn++; }
  const y0 = Math.max(SEA, Math.round(hs / hn));
  // floor plans
  const plan = [];
  const g0 = []; for (let i = 0; i < nx; i++) { g0.push([]); for (let j = 0; j < nz; j++) g0[i].push(true); }
  const entI = Math.floor(nx / 2);
  for (let k = 0; k < rng.range(1, 3); k++) { // notch corners
    const ci = rng.chance(0.5) ? 0 : nx - 1, cj = rng.chance(0.5) ? 0 : nz - 1;
    const w = rng.range(1, 2), d = rng.range(1, 2);
    for (let a = 0; a < w; a++) for (let c = 0; c < d; c++) {
      const i = ci === 0 ? a : nx - 1 - a, j = cj === 0 ? c : nz - 1 - c;
      if (!(i === entI && j === 0)) g0[i][j] = false;
    }
  }
  plan.push(g0);
  const g1 = g0.map((col, i) => col.map((v, j) => v && !((i === 0 || i === nx - 1 || j === nz - 1) && rng.chance(0.3))));
  plan.push(g1);
  const g2 = g1.map((col, i) => col.map((v, j) => v && i > 0 && i < nx - 1 && j > 0 && j < nz - 1 && rng.chance(0.75)));
  if (g2.some(c => c.some(v => v))) plan.push(g2);
  const F = plan.length;
  const has = (f, i, j) => f >= 0 && f < F && i >= 0 && j >= 0 && i < nx && j < nz && plan[f][i][j];
  const floorY = f => y0 + 1 + f * FH;
  // block-level footprint test (cells share wall lines)
  const inFoot = (f, x, z) => {
    const lx = x - x0, lz = z - z0;
    if (lx < 0 || lz < 0 || lx > nx * CELL || lz > nz * CELL) return false;
    const i1 = Math.floor(lx / CELL), j1 = Math.floor(lz / CELL);
    const is = lx % CELL === 0 ? [i1 - 1, i1] : [i1], js = lz % CELL === 0 ? [j1 - 1, j1] : [j1];
    for (const i of is) for (const j of js) if (has(f, i, j)) return true;
    return false;
  };
  const X1 = x0 + nx * CELL, Z1 = z0 + nz * CELL;
  b.piece(x0 - 2, z0 - 3, X1 + 2, Z1 + 2);
  // clear & foundation
  for (let x = x0 - 1; x <= X1 + 1; x++) for (let z = z0 - 2; z <= Z1 + 1; z++) {
    if (!inFoot(0, x, z)) continue;
    b.clearUp(x, y0 + 1, z, F * FH + 16);
    b.set(x, y0, z, st('cobblestone')); b.fillDown(x, y0 - 1, z, st('cobblestone'));
  }
  // rooms per floor
  const ROOMS = ['bedroom', 'library', 'storage', 'dining', 'hall', 'bedroom', 'library', 'storage'];
  let secretPlaced = false;
  const stairsTodo = [];
  for (let f = 0; f < F; f++) {
    const fy = floorY(f);
    const corrJ = Math.floor(nz / 2), corrI = entI;
    const room = []; for (let i = 0; i < nx; i++) room.push(new Array(nz).fill(-1));
    const roomType = [];
    let rid = 0;
    const isCorr = (i, j) => has(f, i, j) && (j === corrJ || (i === corrI && j <= corrJ));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (isCorr(i, j)) room[i][j] = 0;
    roomType[0] = 'corridor'; rid = 1;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (!has(f, i, j) || room[i][j] >= 0) continue;
      room[i][j] = rid;
      if (rng.chance(0.5) && has(f, i + 1, j) && room[i + 1][j] < 0 && !isCorr(i + 1, j)) room[i + 1][j] = rid;
      else if (rng.chance(0.4) && has(f, i, j + 1) && j + 1 < nz && room[i][j + 1] < 0 && !isCorr(i, j + 1)) room[i][j + 1] = rid;
      let t = rng.pick(ROOMS);
      if (!secretPlaced && f > 0 && rng.chance(0.25)) { t = 'secret'; secretPlaced = true; }
      roomType[rid] = t; rid++;
    }
    // floor slab
    for (let x = x0; x <= X1; x++) for (let z = z0; z <= Z1; z++) if (inFoot(f, x, z)) b.set(x, fy, z, st(f === 0 ? 'dark_oak_planks' : 'dark_oak_planks'));
    // walls along every cell edge where rooms differ / outside
    const doorways = new Set();
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (!has(f, i, j)) continue;
      const cx0 = x0 + i * CELL, cz0 = z0 + j * CELL;
      for (const [di, dj, side] of [[1, 0, 'E'], [-1, 0, 'W'], [0, 1, 'S'], [0, -1, 'N']]) {
        const ni = i + di, nj = j + dj;
        const exterior = !has(f, ni, nj);
        if (!exterior && room[ni][nj] === room[i][j]) continue;
        if (!exterior && (di < 0 || dj < 0)) continue; // shared interior wall drawn once
        // wall line coordinates
        const pts = [];
        for (let k = 0; k <= CELL; k++) {
          if (side === 'E') pts.push([cx0 + CELL, cz0 + k]); else if (side === 'W') pts.push([cx0, cz0 + k]);
          else if (side === 'S') pts.push([cx0 + k, cz0 + CELL]); else pts.push([cx0 + k, cz0]);
        }
        const openDoor = !exterior && (room[i][j] === 0 || room[ni][nj] === 0 || rng.chance(0.35));
        const isEntrance = exterior && f === 0 && side === 'N' && i === entI && j === 0;
        pts.forEach(([x, z], k) => {
          for (let y = 1; y < FH; y++) {
            let s;
            if (k === 0 || k === CELL) s = st('dark_oak_log');
            else if (exterior) {
              const win = (k === 2 || k === 3 || k === 5 || k === 6) && y >= 2 && y <= 4;
              s = win ? st('glass_pane') : (y === 1 && f === 0 ? st('cobblestone') : st('dark_oak_planks'));
              if (isEntrance && (k === 3 || k === 4 || k === 5) && y <= 3) s = 0;
            } else {
              s = st('birch_planks');
              if (openDoor && (k === 4) && y <= 2) { s = 0; doorways.add(x * 65536 + z); }
            }
            b.set(x, fy + y, z, s);
          }
          if (exterior) b.set(x, fy, z, st(f === 0 ? 'cobblestone' : 'birch_planks'));
        });
        if (isEntrance) {
          const ex = cx0 + 4, ez = cz0;
          b.set(ex - 1, fy + 1, ez, st('dark_oak_door', 2)); b.set(ex - 1, fy + 2, ez, st('dark_oak_door', 2 | 8));
          b.set(ex, fy + 1, ez, st('dark_oak_door', 2)); b.set(ex, fy + 2, ez, st('dark_oak_door', 2 | 8));
          b.set(ex + 1, fy + 1, ez, st('dark_oak_planks')); b.set(ex + 1, fy + 2, ez, st('dark_oak_planks')); b.set(ex + 1, fy + 3, ez, st('dark_oak_planks'));
          b.set(ex - 1, fy + 3, ez, st('dark_oak_planks')); b.set(ex, fy + 3, ez, st('dark_oak_planks'));
          for (let dx = -2; dx <= 2; dx++) { b.set(ex + dx, fy, ez - 1, st('cobblestone_stairs', 2)); b.fillDown(ex + dx, fy - 1, ez - 1, st('cobblestone')); b.clearUp(ex + dx, fy + 1, ez - 1, 4); }
          b.set(ex - 2, fy + 3, ez - 1, st('torch', 1 + 2)); b.set(ex + 2, fy + 3, ez - 1, st('torch', 1 + 2));
        }
      }
    }
    // furnish rooms (cell interiors are x0+i*8+1 .. +7)
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (!has(f, i, j)) continue;
      const t = roomType[room[i][j]];
      const ix0 = x0 + i * CELL + 1, iz0 = z0 + j * CELL + 1, ix1 = ix0 + CELL - 2, iz1 = iz0 + CELL - 2;
      const nearDoor = (x, z) => { for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (doorways.has((x + dx) * 65536 + z + dz)) return true; return false; };
      const edgeSpots = [];
      for (let x = ix0; x <= ix1; x++) for (let z = iz0; z <= iz1; z++) if ((x === ix0 || x === ix1 || z === iz0 || z === iz1) && !nearDoor(x, z)) edgeSpots.push([x, z]);
      const wallDir = (x, z) => x === ix0 ? 3 : x === ix1 ? 1 : z === iz0 ? 0 : 2;
      if (t === 'corridor') {
        for (let x = ix0; x <= ix1; x++) for (let z = iz0; z <= iz1; z++) b.set(x, fy + 1, z, st('red_carpet'));
        b.set(ix0 + 3, fy + 4, iz0, st('torch', 1 + 0));
        continue;
      }
      const carpet = rng.pick(['white_carpet', 'gray_carpet', 'blue_carpet', null]);
      if (carpet) for (let x = ix0; x <= ix1; x++) for (let z = iz0; z <= iz1; z++) b.set(x, fy + 1, z, st(carpet));
      const torchSpot = edgeSpots.length ? edgeSpots[rng.nextInt(edgeSpots.length)] : null;
      if (torchSpot) b.set(torchSpot[0], fy + 4, torchSpot[1], st('torch', 1 + wallDir(torchSpot[0], torchSpot[1])));
      if (t === 'library') {
        for (const [x, z] of edgeSpots) for (let y = 1; y <= 3; y++) b.set(x, fy + y, z, st('bookshelf'));
        b.set((ix0 + ix1) >> 1, fy + 1, (iz0 + iz1) >> 1, st('crafting_table'));
      } else if (t === 'bedroom') {
        const bx = ix0 + 1, bz = iz0;
        if (!nearDoor(bx, bz) && !nearDoor(bx, bz + 1)) { b.set(bx, fy + 1, bz, st('white_wool')); b.set(bx, fy + 1, bz + 1, st('red_wool')); b.set(bx + 1, fy + 1, bz, st('white_wool')); b.set(bx + 1, fy + 1, bz + 1, st('red_wool')); }
        const cs = edgeSpots[rng.nextInt(edgeSpots.length)];
        if (cs && rng.chance(0.6)) b.chest(cs[0], fy + 1, cs[1], (wallDir(cs[0], cs[1]) + 2) & 3, 'manor');
      } else if (t === 'storage') {
        const n = rng.range(1, 3);
        for (let k = 0; k < n && edgeSpots.length; k++) { const cs = edgeSpots.splice(rng.nextInt(edgeSpots.length), 1)[0]; b.chest(cs[0], fy + 1, cs[1], (wallDir(cs[0], cs[1]) + 2) & 3, 'manor'); }
        for (let k = 0; k < 3 && edgeSpots.length; k++) { const hs2 = edgeSpots.splice(rng.nextInt(edgeSpots.length), 1)[0]; b.set(hs2[0], fy + 1, hs2[1], st('hay_block')); }
      } else if (t === 'dining') {
        const zc = (iz0 + iz1) >> 1;
        for (let x = ix0 + 1; x <= ix1 - 1; x++) { b.set(x, fy + 1, zc, st('dark_oak_fence')); b.set(x, fy + 2, zc, st('white_carpet')); if ((x - ix0) % 2) { b.set(x, fy + 1, zc - 1, st('dark_oak_stairs', 2)); b.set(x, fy + 1, zc + 1, st('dark_oak_stairs', 0)); } }
      } else if (t === 'secret') {
        for (let x = ix0; x <= ix1; x++) for (let z = iz0; z <= iz1; z++) b.set(x, fy, z, st('obsidian'));
        for (let x = ix0; x <= ix1; x++) for (let z = iz0; z <= iz1; z++) b.set(x, fy + 1, z, 0);
        const mx = (ix0 + ix1) >> 1, mz = (iz0 + iz1) >> 1;
        b.set(mx, fy + 1, mz, st('diamond_block'));
        b.chest(mx - 1, fy + 1, mz, 1, 'manor'); b.chest(mx + 1, fy + 1, mz, 3, 'manor');
      } else { // hall
        for (const [x, z] of [[ix0, iz0], [ix1, iz0], [ix0, iz1], [ix1, iz1]]) if (!nearDoor(x, z)) b.set(x, fy + FH - 1, z, st('cobweb'));
        b.set((ix0 + ix1) >> 1, fy + 1, (iz0 + iz1) >> 1, st('dark_oak_log'));
      }
    }
    // staircase up from this floor (built after all floors so later floor slabs don't fill the hole)
    if (f + 1 < F) {
      let si = -1, sj = -1;
      for (let i = 0; i < nx && si < 0; i++) if (has(f, i, corrJ) && has(f + 1, i, corrJ) && i !== corrI) { si = i; sj = corrJ; }
      if (si < 0 && has(f + 1, corrI, corrJ)) { si = corrI; sj = corrJ; }
      if (si >= 0) stairsTodo.push([x0 + si * CELL + 1, fy, z0 + sj * CELL + 5]);
    }
  }
  for (const [sx, fy, sz] of stairsTodo) {
    for (let k = 0; k < FH; k++) for (const dz of [0, 1]) {
      for (let y = fy + 1; y < fy + 1 + k; y++) b.set(sx + k, y, sz + dz, st('dark_oak_planks'));
      b.set(sx + k, fy + 1 + k, sz + dz, st('dark_oak_stairs', 1));
      if (k < FH - 1) for (let y = fy + 2 + k; y <= fy + FH + 2; y++) b.set(sx + k, y, sz + dz, 0);
    }
  }
  // roofs
  for (let f = 0; f < F; f++) {
    const baseY = floorY(f) + FH;
    const minX = x0 - 1, minZ = z0 - 1, W = nx * CELL + 3, D = nz * CELL + 3;
    const inside = (x, z) => inFoot(f, x, z) || inFoot(f + 1, x, z);
    const dist = new Int16Array(W * D).fill(-1);
    const q = [];
    for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) if (!inside(minX + x, minZ + z)) { dist[z * W + x] = 0; q.push(x, z); }
    for (let qi = 0; qi < q.length; qi += 2) {
      const x = q[qi], z = q[qi + 1], d = dist[z * W + x];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx2 = x + dx, nz2 = z + dz;
        if (nx2 < 0 || nz2 < 0 || nx2 >= W || nz2 >= D || dist[nz2 * W + nx2] >= 0) continue;
        dist[nz2 * W + nx2] = d + 1; q.push(nx2, nz2);
      }
    }
    for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
      const wx = minX + x, wz = minZ + z;
      if (!inFoot(f, wx, wz) || inFoot(f + 1, wx, wz)) continue;
      const d = dist[z * W + x];
      b.set(wx, baseY, wz, st('dark_oak_planks'));
      const lvl = Math.min(d, 5);
      let face = -1;
      if (d <= 5) for (let k = 0; k < 4; k++) {
        const ax = x + FDX[k], az = z + FDZ[k];
        if (ax >= 0 && az >= 0 && ax < W && az < D && dist[az * W + ax] > d) { face = k; break; }
      }
      const y = baseY + lvl;
      if (face >= 0) b.set(wx, y, wz, st('dark_oak_stairs', face));
      else b.set(wx, y, wz, st(lvl >= 5 ? 'dark_oak_planks' : 'dark_oak_planks'));
      for (let yy = baseY + 1; yy < y; yy++) b.set(wx, yy, wz, st('dark_oak_planks'));
    }
  }
  return true;
}

// ---------------------------------------------------------------- desert pyramid
function buildPyramid(gen, b, start, rng) {
  const ox = start.x - 10, oz = start.z - 10, y0 = gen.height(start.x, start.z);
  if (y0 < SEA) return false;
  const tf = new Tf(b, ox, y0, oz, 0);
  const SS = st('sandstone'), CUT = st('cut_sandstone'), ORA = st('orange_terracotta'), CH = st('chiseled_sandstone');
  for (let x = 0; x < 21; x++) for (let z = 0; z < 21; z++) {
    tf.fillDown(x, -1, z, SS); tf.set(x, 0, z, SS); tf.clearUp(x, 1, z, 16);
  }
  for (let i = 1; i <= 10; i++) for (let x = i - 1; x <= 21 - i; x++) for (let z = i - 1; z <= 21 - i; z++)
    if (x === i - 1 || x === 21 - i || z === i - 1 || z === 21 - i) tf.set(x, i, z, i % 4 === 0 ? CUT : SS);
  tf.set(10, 11, 10, CH);
  // entrance
  for (let x = 9; x <= 11; x++) for (let y = 1; y <= 3; y++) for (let z = 0; z <= 3; z++) tf.set(x, y, z, 0);
  tf.set(10, 4, 0, CH);
  // front towers
  for (const tx of [0, 16]) {
    for (let y = 1; y <= 12; y++) for (let x = tx; x < tx + 5; x++) for (let z = 0; z < 5; z++) {
      const edge = x === tx || x === tx + 4 || z === 0 || z === 4;
      if (!edge) { tf.set(x, y, z, 0); continue; }
      tf.set(x, y, z, (y === 5 || y === 9) ? ORA : (y === 12 ? CUT : SS));
    }
    for (let x = tx; x < tx + 5; x++) for (let z = 0; z < 5; z++) tf.set(x, 13, z, st('sandstone_slab'));
    tf.set(tx + 2, 2, 4, 0); tf.set(tx + 2, 1, 4, 0); // doorway into pyramid
  }
  // decorative floor
  for (let x = 6; x <= 14; x++) for (let z = 6; z <= 14; z++) {
    const e = x === 6 || x === 14 || z === 6 || z === 14;
    tf.set(x, 0, z, e ? CUT : ((x === 10 || z === 10) ? ORA : SS));
  }
  tf.set(10, 0, 10, st('white_terracotta'));
  // hidden treasure chamber (the classic rules: 4 chests around a pressure-plate TNT trap)
  for (let y = -14; y <= -10; y++) for (let x = 7; x <= 13; x++) for (let z = 7; z <= 13; z++) {
    const shellB = x === 7 || x === 13 || z === 7 || z === 13 || y === -14 || y === -10;
    tf.set(x, y, z, shellB ? (y === -14 || y === -10 ? SS : CH) : 0);
  }
  for (let y = -10; y <= -1; y++) tf.set(10, y, 10, 0);
  tf.chest(10, -13, 8, 2, 'desert_pyramid'); tf.chest(10, -13, 12, 0, 'desert_pyramid');
  tf.chest(8, -13, 10, 1, 'desert_pyramid'); tf.chest(12, -13, 10, 3, 'desert_pyramid');
  tf.set(10, -13, 10, st('stone_pressure_plate'));
  for (let x = 9; x <= 11; x++) for (let z = 9; z <= 11; z++) tf.set(x, -16, z, st('tnt'));
  tf.piece(-1, -1, 21, 21);
  return true;
}

// ---------------------------------------------------------------- jungle temple
function buildJungleTemple(gen, b, start, rng) {
  const rot = rng.nextInt(4);
  const y0 = gen.height(start.x, start.z);
  if (y0 < SEA) return false;
  const tf0 = new Tf(null, 0, 0, 0, rot);
  const tf = new Tf(b, start.x - tf0.wx(6, 7), y0, start.z - tf0.wz(6, 7), rot);
  const cob = () => st(rng.chance(0.4) ? 'mossy_cobblestone' : 'cobblestone');
  for (let x = 0; x < 12; x++) for (let z = 0; z < 15; z++) { tf.fillDown(x, -1, z, cob()); tf.set(x, 0, z, cob()); tf.clearUp(x, 1, z, 14); }
  // tier 1
  for (let y = 1; y <= 4; y++) for (let x = 0; x < 12; x++) for (let z = 0; z < 15; z++) {
    if (x === 0 || x === 11 || z === 0 || z === 14) tf.set(x, y, z, cob()); else tf.set(x, y, z, 0);
  }
  for (let x = 0; x < 12; x++) for (let z = 0; z < 15; z++) tf.set(x, 5, z, cob());
  // tier 2
  for (let y = 6; y <= 8; y++) for (let x = 2; x <= 9; x++) for (let z = 2; z <= 12; z++) {
    if (x === 2 || x === 9 || z === 2 || z === 12) tf.set(x, y, z, (y === 7 && (z === 5 || z === 9) && (x === 2 || x === 9)) ? 0 : cob()); else tf.set(x, y, z, 0);
  }
  for (let x = 2; x <= 9; x++) for (let z = 2; z <= 12; z++) tf.set(x, 9, z, cob());
  // tier 3 shrine
  for (let y = 10; y <= 11; y++) for (let x = 4; x <= 7; x++) for (let z = 5; z <= 9; z++) {
    if (x === 4 || x === 7 || z === 5 || z === 9) tf.set(x, y, z, (y === 10 && z === 5 && (x === 5 || x === 6)) ? 0 : cob()); else tf.set(x, y, z, 0);
  }
  for (let x = 4; x <= 7; x++) for (let z = 5; z <= 9; z++) tf.set(x, 12, z, cob());
  for (let x = 3; x <= 8; x++) tf.set(x, 9, 4, st('cobblestone_stairs', 2));
  // entrance & front stairs
  for (let x = 5; x <= 6; x++) for (let y = 1; y <= 3; y++) tf.set(x, y, 0, 0);
  for (let x = 4; x <= 7; x++) { tf.set(x, 0, -1, st('cobblestone_stairs', 2)); tf.fillDown(x, -1, -1, cob()); tf.clearUp(x, 1, -1, 4); }
  // inner staircase to tier 2 along east wall
  for (let k = 0; k < 4; k++) { tf.set(9, 1 + k, 4 + k, st('cobblestone_stairs', 2)); tf.set(10, 1 + k, 4 + k, st('cobblestone_stairs', 2)); for (let y = 1; y < 1 + k; y++) { tf.set(9, y, 4 + k, cob()); tf.set(10, y, 4 + k, cob()); } }
  for (let z = 6; z <= 8; z++) { tf.set(9, 5, z, 0); tf.set(10, 5, z, 0); }
  tf.chest(2, 1, 12, 1, 'jungle_temple');
  tf.chest(5, 6, 11, 0, 'jungle_temple');
  // hidden basement
  for (let y = -4; y <= -1; y++) for (let x = 1; x <= 10; x++) for (let z = 8; z <= 13; z++) {
    const edge = x === 1 || x === 10 || z === 8 || z === 13 || y === -4;
    tf.set(x, y, z, edge ? cob() : 0);
  }
  tf.chest(8, -3, 12, 0, 'jungle_temple');
  for (let y = -3; y <= -1; y++) tf.set(2, y, 9, st('ladder', 0));
  tf.set(2, 0, 9, st('ladder', 0));
  // vines on outer walls
  for (let k = 0; k < 40; k++) {
    const side = rng.nextInt(4), y = rng.range(1, 8);
    if (side === 0) tf.setIfAir(rng.range(0, 11), y, -1, st('vine', 2));
    else if (side === 1) tf.setIfAir(12, y, rng.range(0, 14), st('vine', 3));
    else if (side === 2) tf.setIfAir(rng.range(0, 11), y, 15, st('vine', 0));
    else tf.setIfAir(-1, y, rng.range(0, 14), st('vine', 1));
  }
  tf.piece(-1, -2, 12, 15);
  return true;
}

// ---------------------------------------------------------------- igloo
function buildIgloo(gen, b, start, rng) {
  const cx = start.x, cz = start.z, y0 = gen.height(cx, cz);
  if (y0 < SEA) return false;
  const SNOW = st('snow_block');
  for (let dx = -5; dx <= 5; dx++) for (let dz = -6; dz <= 5; dz++) b.clearUp(cx + dx, y0 + 1, cz + dz, 7);
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
    if (dx * dx + dz * dz > 18) continue;
    b.fillDown(cx + dx, y0 - 1, cz + dz, SNOW); b.set(cx + dx, y0, cz + dz, SNOW);
    for (let dy = 0; dy <= 4; dy++) {
      const r = Math.sqrt(dx * dx + dz * dz + (dy * 1.25) ** 2);
      if (r < 3.3) b.set(cx + dx, y0 + 1 + dy, cz + dz, 0);
      else if (r < 4.3) b.set(cx + dx, y0 + 1 + dy, cz + dz, SNOW);
    }
  }
  for (let dz = -5; dz <= -3; dz++) {
    b.set(cx, y0 + 1, cz + dz, 0); b.set(cx, y0 + 2, cz + dz, 0);
    b.set(cx - 1, y0 + 1, cz + dz, SNOW); b.set(cx + 1, y0 + 1, cz + dz, SNOW);
    b.set(cx - 1, y0 + 2, cz + dz, SNOW); b.set(cx + 1, y0 + 2, cz + dz, SNOW);
    b.set(cx, y0 + 3, cz + dz, SNOW); b.set(cx, y0, cz + dz, SNOW);
  }
  b.set(cx - 4, y0 + 2, cz, st('ice')); b.set(cx + 4, y0 + 2, cz, st('ice'));
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx * dx + dz * dz <= 5) b.set(cx + dx, y0 + 1, cz + dz, st('white_carpet'));
  b.set(cx + 2, y0 + 1, cz + 1, st('crafting_table'));
  b.set(cx - 2, y0 + 1, cz + 1, st('furnace', 1));
  b.set(cx + 1, y0 + 1, cz + 2, st('red_wool')); b.set(cx, y0 + 1, cz + 2, st('red_wool'));
  b.chest(cx - 2, y0 + 1, cz - 1, 1, 'igloo');
  b.set(cx, y0 + 4, cz, st('torch', 0));
  b.set(cx, y0 + 3, cz, SNOW);
  b.piece(cx - 5, cz - 6, cx + 5, cz + 5);
  return true;
}

// ---------------------------------------------------------------- swamp hut
function buildSwampHut(gen, b, start, rng) {
  const rot = rng.nextInt(4), yg = gen.height(start.x, start.z);
  const fy = Math.max(yg, SEA - 1) + 3;
  const tf0 = new Tf(null, 0, 0, 0, rot);
  const tf = new Tf(b, start.x - tf0.wx(3, 4), fy, start.z - tf0.wz(3, 4), rot);
  const s = { roof: 'spruce_stairs', roofTop: 'spruce_planks', planks: 'spruce_planks' };
  for (const [x, z] of [[1, 0], [5, 0], [1, 7], [5, 7]]) { tf.set(x, -1, z, st('oak_log')); tf.fillDown(x, -2, z, st('oak_log')); }
  for (let x = 1; x <= 5; x++) for (let z = 0; z <= 7; z++) { tf.set(x, 0, z, st('spruce_planks')); tf.clearUp(x, 1, z, 7); }
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 5; x++) for (let z = 2; z <= 7; z++) {
    const edge = x === 1 || x === 5 || z === 2 || z === 7;
    if (!edge) { tf.set(x, y, z, 0); continue; }
    const corner = (x === 1 || x === 5) && (z === 2 || z === 7);
    tf.set(x, y, z, st(corner ? 'oak_log' : 'spruce_planks'));
  }
  tf.set(3, 1, 2, 0); tf.set(3, 2, 2, 0);
  tf.set(1, 2, 4, st('oak_fence')); tf.set(5, 2, 4, st('oak_fence')); tf.set(3, 2, 7, st('oak_fence'));
  tf.set(1, 1, 0, st('oak_fence')); tf.set(5, 1, 0, st('oak_fence'));
  tf.set(4, 1, 6, st('crafting_table'));
  tf.set(2, 1, 6, st('brown_mushroom'));
  gableRoof(tf, s, 1, 5, 2, 6, 4);
  tf.piece(0, -1, 6, 8);
  return true;
}

// ---------------------------------------------------------------- watchtower outpost
function buildOutpost(gen, b, start, rng) {
  const ox = start.x - 4, oz = start.z - 4, y0 = gen.height(start.x, start.z);
  if (y0 < SEA) return false;
  const tf = new Tf(b, ox, y0, oz, 0);
  const LOG = st('dark_oak_log'), PL = st('dark_oak_planks'), BW = st('birch_planks');
  for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) { tf.fillDown(x, -1, z, st('cobblestone')); tf.set(x, 0, z, st('cobblestone')); tf.clearUp(x, 1, z, 26); }
  for (let y = 1; y <= 21; y++) for (const [x, z] of [[1, 1], [7, 1], [1, 7], [7, 7]]) tf.set(x, y, z, LOG);
  for (const fyy of [6, 12, 18]) for (let x = 1; x <= 7; x++) for (let z = 1; z <= 7; z++) tf.set(x, fyy, z, PL);
  for (let y = 1; y <= 17; y++) {
    if (y % 6 === 0) continue;
    for (let k = 2; k <= 6; k++) {
      const win = (y % 6 === 3 || y % 6 === 4) && (k === 4) && y > 5;
      const s = win ? st('dark_oak_fence') : BW;
      tf.set(k, y, 1, s); tf.set(k, y, 7, s); tf.set(1, y, k, s); tf.set(7, y, k, s);
    }
  }
  tf.set(4, 1, 1, 0); tf.set(4, 2, 1, 0);
  for (let y = 1; y <= 18; y++) tf.set(4, y, 6, st('ladder', 2));
  for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) if (x === 0 || x === 8 || z === 0 || z === 8) { tf.set(x, 18, z, PL); tf.set(x, 19, z, st('dark_oak_fence')); }
  tf.set(4, 19, 6, st('ladder', 2));
  for (let i = 0; i <= 4; i++) for (let x = i; x <= 8 - i; x++) for (let z = i; z <= 8 - i; z++) {
    if (!(x === i || x === 8 - i || z === i || z === 8 - i)) continue;
    let f = z === i ? 2 : z === 8 - i ? 0 : x === i ? 1 : 3;
    tf.set(x, 22 + i, z, i === 4 ? PL : st('dark_oak_stairs', f));
  }
  tf.chest(2, 19, 2, 2, 'outpost');
  tf.wallTorch(4, 3, 2, 0);
  tf.piece(-1, -1, 9, 9);
  return true;
}

// ---------------------------------------------------------------- shipwreck
function buildShipwreck(gen, b, start, rng) {
  const rot = rng.nextInt(4), y0 = gen.height(start.x, start.z);
  const L = rng.range(16, 22), zc = 3;
  const tf0 = new Tf(null, 0, 0, 0, rot);
  const tf = new Tf(b, start.x - tf0.wx(L >> 1, zc), y0, start.z - tf0.wz(L >> 1, zc), rot);
  const hull = rng.chance(0.5) ? 'spruce_planks' : 'oak_planks', wlog = hull === 'spruce_planks' ? 'spruce_log' : 'oak_log';
  for (let x = 0; x < L; x++) {
    const taper = x < 4 ? (x + 1) / 4 : x > L - 5 ? (L - x) / 4 : 1;
    for (let k = 0; k <= 4; k++) {
      const hw = Math.max(0, Math.round(Math.min(3, 1 + k) * (0.35 + 0.65 * taper)));
      for (let z = zc - 3; z <= zc + 3; z++) {
        const d = Math.abs(z - zc);
        if (d > hw) continue;
        if (d === hw || k === 0) tf.set(x, k, z, st(k === 4 ? wlog : hull, k === 4 ? 1 : 0));
        else if (k === 3 && x % 7 !== 5) tf.set(x, k, z, st(hull));
        else tf.waterOrAir(x, k, z);
      }
    }
  }
  const mx = L >> 1;
  for (let y = 1; y <= 10; y++) tf.set(mx, y, zc, st(wlog));
  for (let z = zc - 2; z <= zc + 2; z++) tf.set(mx, 8, z, st(hull === 'spruce_planks' ? 'spruce_fence' : 'oak_fence'));
  // broken sections
  for (let k = 0; k < rng.range(1, 3); k++) {
    const bx = rng.range(0, L - 1), by = rng.range(1, 5), r = rng.range(2, 3);
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++)
      if (dx * dx + dy * dy + dz * dz <= r * r && Math.abs(bx + dx - mx) > 0 && bx + dx >= 0 && bx + dx < L) tf.waterOrAir(bx + dx, by + dy, zc + dz);
  }
  tf.chest(2, 1, zc, 1, 'shipwreck_supply');
  tf.chest(L - 4, 1, zc, 3, 'shipwreck_treasure');
  tf.piece(-1, zc - 4, L, zc + 4);
  return true;
}

// ---------------------------------------------------------------- ocean ruin
function buildOceanRuin(gen, b, start, rng) {
  const y0 = gen.height(start.x, start.z);
  if (y0 > SEA - 4) return false;
  const big = rng.chance(0.3), W = big ? 9 : 6;
  const ox = start.x - (W >> 1), oz = start.z - (W >> 1);
  const brick = () => st(rng.weighted([['stone_bricks', 5], ['mossy_stone_bricks', 3], ['cracked_stone_bricks', 2]])[0]);
  for (let x = 0; x < W; x++) for (let z = 0; z < W; z++) {
    b.set(ox + x, y0, oz + z, brick());
    const edge = x === 0 || x === W - 1 || z === 0 || z === W - 1;
    const hgt = edge ? rng.range(0, 4) : 0;
    for (let y = 1; y <= 4; y++) {
      if (edge && y <= hgt) b.set(ox + x, y0 + y, oz + z, brick());
      else b.waterOrAir(ox + x, y0 + y, oz + z);
    }
  }
  b.chest(ox + 2, y0 + 1, oz + 2, 2, 'ocean_ruin');
  b.piece(ox, oz, ox + W, oz + W);
  return true;
}

// ---------------------------------------------------------------- buried treasure
function buildTreasure(gen, b, start, rng) {
  const y = gen.height(start.x, start.z) - 2;
  b.chest(start.x, y, start.z, 0, 'buried_treasure');
  return true;
}

// ---------------------------------------------------------------- mineshaft
function buildMineshaft(gen, b, start, rng) {
  const surf = gen.height(start.x, start.z);
  let y = Math.min(rng.range(-40, 40), surf - 18);
  if (y < -55) y = -55;
  const sx = start.x, sz = start.z;
  const PL = st('oak_planks'), FN = st('oak_fence');
  // central dirt room
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
    b.set(sx + dx, y - 1, sz + dz, st('dirt'));
    for (let dy = 0; dy <= 3; dy++) b.set(sx + dx, y + dy, sz + dz, 0);
  }
  let pieces = 0;
  const corridor = (x, yy, z, dir, depth) => {
    if (depth > 6 || pieces > 45) return;
    pieces++;
    const dx = FDX[dir], dz = FDZ[dir], px = FDX[(dir + 1) & 3], pz = FDZ[(dir + 1) & 3];
    const len = 5 * rng.range(2, 6);
    const rails = rng.chance(0.6);
    let ex = x, ez = z;
    for (let i = 0; i < len; i++) {
      const cx = x + dx * i, cz = z + dz * i;
      if (Math.abs(cx - sx) > 72 || Math.abs(cz - sz) > 72) return;
      for (let o = -1; o <= 1; o++) {
        const bx = cx + px * o, bz = cz + pz * o;
        b.setIfAir(bx, yy - 1, bz, PL);
        for (let h = 0; h <= 2; h++) b.set(bx, yy + h, bz, 0);
        if (o !== 0 && rng.chance(0.03)) b.set(bx, yy + 2, bz, st('cobweb'));
      }
      if (i % 5 === 2) {
        for (const o of [-1, 1]) { b.set(cx + px * o, yy, cz + pz * o, FN); b.set(cx + px * o, yy + 1, cz + pz * o, FN); }
        for (let o = -1; o <= 1; o++) b.set(cx + px * o, yy + 2, cz + pz * o, PL);
        if (rng.chance(0.15)) b.set(cx, yy + 1, cz, st('torch'));
      } else if (rails && rng.chance(0.85)) b.set(cx, yy, cz, st('rail', dx ? 1 : 0)); // along the corridor
      if (rng.chance(0.012)) { const o = rng.chance(0.5) ? 1 : -1; b.chest(cx + px * o, yy, cz + pz * o, (dir + (o > 0 ? 3 : 1)) & 3, 'mineshaft'); }
      // cave spider spawner in cobwebs (position hash, so the rng sequence and older layouts stay the same)
      if (i % 5 === 4 && (VF.hash3(gen.seed ^ 0x5bd1e995, cx, yy, cz) >>> 0) % 23 === 0) {
        b.set(cx, yy, cz, st('spawner', 4));
        for (let o = -1; o <= 1; o++) for (let h = 0; h <= 2; h++) if (o || h) b.set(cx + px * o + dx * ((o + h) % 2 ? 1 : -1), yy + h, cz + pz * o + dz * ((o + h) % 2 ? 1 : -1), st('cobweb'));
      }
      ex = cx; ez = cz;
    }
    const nx = ex + dx, nz = ez + dz;
    // crossing
    if (rng.chance(0.4)) {
      for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { b.setIfAir(nx + dx * 2 + a, yy - 1, nz + dz * 2 + c, PL); for (let h = 0; h <= 2; h++) b.set(nx + dx * 2 + a, yy + h, nz + dz * 2 + c, 0); }
      const cx = nx + dx * 2, cz = nz + dz * 2;
      for (const d2 of [dir, (dir + 1) & 3, (dir + 3) & 3]) if (rng.chance(0.75)) corridor(cx + FDX[d2] * 3, yy, cz + FDZ[d2] * 3, d2, depth + 1);
    } else {
      if (rng.chance(0.7)) corridor(nx, yy, nz, dir, depth + 1);
      if (rng.chance(0.35)) corridor(ex + px * 2, yy, ez + pz * 2, (dir + 1) & 3, depth + 1);
      if (rng.chance(0.35)) corridor(ex - px * 2, yy, ez - pz * 2, (dir + 3) & 3, depth + 1);
    }
  };
  for (let d = 0; d < 4; d++) if (rng.chance(0.8)) corridor(sx + FDX[d] * 6, y, sz + FDZ[d] * 6, d, 0);
  return true;
}

// ---------------------------------------------------------------- registry
const LAND_VILLAGE = ['plains', 'desert', 'savanna', 'taiga', 'snowy_plains', 'meadow'];
const OCEANS = ['ocean', 'deep_ocean', 'warm_ocean', 'lukewarm_ocean', 'deep_lukewarm_ocean', 'cold_ocean', 'deep_cold_ocean', 'frozen_ocean', 'deep_frozen_ocean'];
const TYPES = {
  village:        { spacing: 34, sep: 8,  salt: 10387312, radius: 6, biomes: LAND_VILLAGE, build: buildVillage, display: 'Village' },
  manor:        { spacing: 80, sep: 20, salt: 10387319, radius: 4, biomes: ['dark_forest'], build: buildManor, triangular: true, display: 'Gloomwood Manor' },
  desert_pyramid: { spacing: 32, sep: 8,  salt: 14357617, radius: 2, biomes: ['desert'], build: buildPyramid, display: 'Desert Pyramid' },
  jungle_temple:  { spacing: 32, sep: 8,  salt: 14357619, radius: 2, biomes: ['jungle', 'sparse_jungle'], build: buildJungleTemple, display: 'Jungle Temple' },
  igloo:          { spacing: 32, sep: 8,  salt: 14357618, radius: 1, biomes: ['snowy_plains', 'snowy_taiga', 'snowy_slopes', 'grove'], build: buildIgloo, display: 'Igloo' },
  swamp_hut:      { spacing: 32, sep: 8,  salt: 14357620, radius: 1, biomes: ['swamp'], build: buildSwampHut, display: 'Swamp Hut' },
  outpost:        { spacing: 32, sep: 8,  salt: 165745296, radius: 2, biomes: [...LAND_VILLAGE, 'grove', 'snowy_slopes'], build: buildOutpost, chance: 0.2, display: 'Marauder Outpost' },
  shipwreck:      { spacing: 24, sep: 4,  salt: 165745295, radius: 2, biomes: [...OCEANS, 'beach', 'snowy_beach'], build: buildShipwreck, display: 'Shipwreck' },
  ocean_ruin:     { spacing: 20, sep: 8,  salt: 14357621, radius: 1, biomes: OCEANS, build: buildOceanRuin, display: 'Ocean Ruins' },
  buried_treasure:{ perChunk: 0.01, salt: 10387320, radius: 0, biomes: ['beach', 'snowy_beach'], build: buildTreasure, underground: true, display: 'Buried Treasure' },
  mineshaft:      { perChunk: 0.004, salt: 10387321, radius: 5, biomes: null, build: buildMineshaft, underground: true, display: 'Mineshaft' },
};
for (const t of Object.values(TYPES)) if (t.biomes) t.biomeSet = new Set(t.biomes.map(n => VF.BI[n]));

class StructureManager {
  constructor(gen, types) { this.gen = gen; this.types = types || TYPES; this.starts = new Map(); this.layouts = new Map(); } // types: the Cinderdeep passes its own table
  // classic concentric-ring placement (strongholds): ring k holds RING_COUNTS[k] starts around (4 + 6k) * 32 chunks
  ringStarts(type) {
    this.rings = this.rings || {};
    if (this.rings[type]) return this.rings[type];
    const T = this.types[type], r = new VF.Random(VF.hash2(this.gen.seed ^ T.salt, 7, 7)), out = [];
    const counts = T.ringCounts || [3, 6, 10, 15, 21, 28, 36, 9];
    let ang = r.next() * Math.PI * 2;
    counts.forEach((n, k) => {
      for (let i = 0; i < n; i++) {
        const d = (4 * 32 + k * 6 * 32) + (r.next() - 0.5) * 32 * 2.5; // chunks
        const cx = Math.round(Math.cos(ang) * d), cz = Math.round(Math.sin(ang) * d);
        out.push({ type, cx, cz, x: cx * 16 + 8, z: cz * 16 + 8, key: type + ':ring:' + k + ':' + i });
        ang += Math.PI * 2 / n;
      }
      ang += r.next() * Math.PI * 2 / n; // the next ring starts at another angle
    });
    return this.rings[type] = out;
  }
  start(type, rx, rz) {
    const k = type + ':' + rx + ':' + rz;
    if (this.starts.has(k)) return this.starts.get(k);
    const T = this.types[type], seed = this.gen.seed;
    const r = new VF.Random(VF.hash3(seed ^ T.salt, rx, 0, rz));
    let s = null, cx, cz;
    if (T.perChunk) {
      if (r.next() < T.perChunk) { cx = rx; cz = rz; }
    } else {
      const spread = T.spacing - T.sep;
      const ox = T.triangular ? (r.nextInt(spread) + r.nextInt(spread)) >> 1 : r.nextInt(spread);
      const oz = T.triangular ? (r.nextInt(spread) + r.nextInt(spread)) >> 1 : r.nextInt(spread);
      cx = rx * T.spacing + ox; cz = rz * T.spacing + oz;
      if (T.chance && r.next() >= T.chance) cx = undefined;
      if (cx !== undefined && T.select && !T.select(seed, rx, rz)) cx = undefined; // structure sets sharing one grid (Cinder fortress / bastion)
    }
    if (cx !== undefined) {
      const x = cx * 16 + (type === 'buried_treasure' ? 9 : 8), z = cz * 16 + (type === 'buried_treasure' ? 9 : 8);
      if (!T.biomeSet || T.biomeSet.has(this.gen.biomeAt(x, z))) s = { type, cx, cz, x, z, key: k };
      if (s && type === 'outpost' && this.nearVillage(cx, cz, 10)) s = null;
      if (s && T.valid && !T.valid(this.gen, x, z)) s = null; // extra start rule (star cities: far out, on high ground)
      // T.retries: when the first spot fails its rules, try more spots in the same cell (star cities). The first draw is
      // unchanged, so starts that were valid before stay put; T.retryOK may refuse a retried spot (starreach.js: explored chunks)
      const spread = T.spacing - T.sep;
      for (let i = 0; !s && i < (T.retries || 0); i++) {
        const ox = T.triangular ? (r.nextInt(spread) + r.nextInt(spread)) >> 1 : r.nextInt(spread);
        const oz = T.triangular ? (r.nextInt(spread) + r.nextInt(spread)) >> 1 : r.nextInt(spread);
        cx = rx * T.spacing + ox; cz = rz * T.spacing + oz;
        const x2 = cx * 16 + 8, z2 = cz * 16 + 8;
        if ((!T.biomeSet || T.biomeSet.has(this.gen.biomeAt(x2, z2))) && (!T.valid || T.valid(this.gen, x2, z2)) && (!T.retryOK || T.retryOK(this.gen, cx, cz)))
          s = { type, cx, cz, x: x2, z: z2, key: k, retried: true };
      }
    }
    this.starts.set(k, s);
    return s;
  }
  nearVillage(cx, cz, r) {
    const T = TYPES.village;
    for (let rx = Math.floor((cx - r) / T.spacing); rx <= Math.floor((cx + r) / T.spacing); rx++)
      for (let rz = Math.floor((cz - r) / T.spacing); rz <= Math.floor((cz + r) / T.spacing); rz++) {
        const s = this.start('village', rx, rz);
        if (s && Math.abs(s.cx - cx) <= r && Math.abs(s.cz - cz) <= r) return true;
      }
    return false;
  }
  layout(s) {
    let L = this.layouts.get(s.key);
    if (L) return L;
    const T = this.types[s.type];
    const b = new Builder(this.gen);
    const rng = new VF.Random(VF.hash3(this.gen.seed ^ T.salt, s.cx, 1, s.cz));
    let ok = false;
    try { ok = T.build(this.gen, b, s, rng); } catch (e) { console.error('structure build failed', s, e); }
    L = ok ? { ops: b.ops, pieces: b.pieces, tables: b.tables, underground: !!T.underground, tp: b.tp || null, mobs: b.mobs || null, variant: b.variant || null, ship: b.ship || null } : { ops: new Map(), pieces: [], tables: [], underground: true };
    if (this.layouts.size > 48) this.layouts.delete(this.layouts.keys().next().value);
    this.layouts.set(s.key, L);
    return L;
  }
  startsNear(cx, cz) {
    const out = [];
    for (const [type, T] of Object.entries(this.types)) {
      const r = T.radius;
      if (T.ring) {
        for (const s of this.ringStarts(type)) if (Math.abs(s.cx - cx) <= r && Math.abs(s.cz - cz) <= r) out.push(s);
        continue;
      }
      if (T.perChunk) {
        for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) { const s = this.start(type, x, z); if (s) out.push(s); }
      } else {
        for (let rx = Math.floor((cx - r) / T.spacing); rx <= Math.floor((cx + r) / T.spacing); rx++)
          for (let rz = Math.floor((cz - r) / T.spacing); rz <= Math.floor((cz + r) / T.spacing); rz++) {
            const s = this.start(type, rx, rz);
            if (s && Math.abs(s.cx - cx) <= r && Math.abs(s.cz - cz) <= r) out.push(s);
          }
      }
    }
    return out;
  }
  // apply all structure slices for `chunk` (called during decoration)
  generateInChunk(world, chunk) {
    const x0 = chunk.cx * 16, z0 = chunk.cz * 16;
    for (const s of this.startsNear(chunk.cx, chunk.cz)) {
      const L = this.layout(s);
      if (!L.underground) for (const p of L.pieces) {
        if (p[2] >= x0 - 6 && p[0] <= x0 + 21 && p[3] >= z0 - 6 && p[1] <= z0 + 21) chunk.structBoxes.push(p);
      }
      const ops = L.ops.get(chunk.key);
      if (ops) applyOps(chunk, ops, L, this.gen.seed);
    }
  }
  // pred(start): optional extra test (e.g. a star city that has a ship)
  locate(type, x, z, maxChunks = 400, pred = null) {
    const T = this.types[type]; if (!T) return null;
    const pcx = Math.floor(x / 16), pcz = Math.floor(z / 16);
    let best = null, bestD = Infinity;
    if (T.ring) {
      for (const s of this.ringStarts(type)) { const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bestD) { bestD = d; best = s; } }
      return best;
    }
    if (T.perChunk) {
      for (let r = 0; r < 64 && !best; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const s = this.start(type, pcx + dx, pcz + dz);
        if (s) { const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bestD) { bestD = d; best = s; } }
      }
      return best;
    }
    const rr = Math.ceil(maxChunks / T.spacing);
    const prx = Math.floor(pcx / T.spacing), prz = Math.floor(pcz / T.spacing);
    for (let r = 0; r <= rr; r++) {
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const s = this.start(type, prx + dx, prz + dz);
        if (s) { const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bestD && (!pred || pred(s))) { bestD = d; best = s; } }
      }
      if (best && r >= 1 && Math.sqrt(bestD) < (r - 0.5) * T.spacing * 16) break;
    }
    return best;
  }
}

function applyOps(chunk, ops, L, seed) {
  const x0 = chunk.cx * 16, z0 = chunk.cz * 16, bl = chunk.blocks;
  const WATER = B.water;
  for (let i = 0; i < ops.length; i += 5) {
    const op = ops[i], lx = ops[i + 1] - x0, y = ops[i + 2], lz = ops[i + 3] - z0, s = ops[i + 4];
    const ci = (lz << 4) | lx;
    const idx = ((y + 64) << 8) | ci;
    switch (op) {
      case OP_SET: bl[idx] = s; chunk.loot.delete(idx); break;
      case OP_FILLDOWN:
        for (let yy = y, n = 0; yy > -64 && n < 48; yy--, n++) {
          const j = ((yy + 64) << 8) | ci, c = bl[j] & 1023;
          if (c === 0 || VF.FLUID[c] || VF.REPLACEABLE[c] || VF.LEAVES[c] || VF.BLOCKS[c].isLog) bl[j] = s; else break;
        }
        break;
      case OP_CLEARUP:
        for (let yy = y; yy <= Math.min(319, y + s); yy++) { const j = ((yy + 64) << 8) | ci; if (bl[j]) bl[j] = 0; }
        break;
      case OP_IFAIR: { const c = bl[idx] & 1023; if (c === 0 || (VF.REPLACEABLE[c] && !VF.FLUID[c])) bl[idx] = s; break; }
      case OP_IFSOLID: { const c = bl[idx] & 1023; if (c !== 0 && VF.SOLID[c]) bl[idx] = s; break; }
      case OP_CHEST: bl[idx] = s & 0xffff; chunk.loot.set(idx, { table: L.tables[s >>> 16], seed: VF.hash3(seed, ops[i + 1], y, ops[i + 3]) }); break;
      case OP_WATERAIR: bl[idx] = y < SEA ? WATER : 0; break;
    }
  }
}

function blocksVegetation(chunk, x, z) {
  for (const p of chunk.structBoxes) if (x >= p[0] - 3 && x <= p[2] + 3 && z >= p[1] - 3 && z <= p[3] + 3) return true;
  return false;
}

VF.StructureManager = StructureManager;
// building blocks for structure types defined in other files (structures_extra.js)
VF.StructKit = { Builder, Tf, st, rotState, FDX, FDZ, SEA, OCEANS, LAND_VILLAGE };
VF.STRUCTURE_TYPES = TYPES;
VF.Structures = {
  // installed per world: VF.Structures.mgr
  mgr: null,
  generateInChunk(world, gen, chunk, A) { if (this.mgr) this.mgr.generateInChunk(world, chunk); },
  blocksVegetation,
};
})(globalThis.VF = globalThis.VF || {});
