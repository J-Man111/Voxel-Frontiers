// Voxel Frontier - the live world: chunk pipeline, block updates, fluids, gravity blocks, leaf decay,
// random ticks, block entities (chests/furnaces), shapes + raycast, and localStorage saves.
(function (VF) {
'use strict';
const B = VF.B, S = VF.state, BL = VF.BLOCKS;
const id = s => s & 1023, meta = s => s >>> 10;
const key = VF.chunkKey;
const cidx = (x, y, z) => ((y + 64) << 8) | ((z & 15) << 4) | (x & 15);
const pk = (x, y, z) => x + ',' + y + ',' + z;
const DX = VF.FACING_DX, DZ = VF.FACING_DZ;
const H4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const SOIL = new Uint8Array(1024), SANDY = new Uint8Array(1024);
for (const n of ['grass_block', 'dirt', 'podzol', 'coarse_dirt', 'farmland', 'mycelium', 'moss_block', 'ghost_moss_block', 'rooted_dirt', 'mud', 'muddy_mangrove_roots']) SOIL[B[n]] = 1;
for (const n of ['sand', 'red_sand', 'grass_block', 'dirt', 'podzol', 'coarse_dirt', 'terracotta', 'orange_terracotta', 'yellow_terracotta',
  'brown_terracotta', 'red_terracotta', 'white_terracotta', 'light_gray_terracotta']) SANDY[B[n]] = 1;
for (const b of BL) if (b.sereOf) { const o = B[b.sereOf]; if (SOIL[o]) SOIL[b.id] = 1; if (SANDY[o]) SANDY[b.id] = 1; } // Sere twins grow the same plants
const isLog = b => !!BL[b].isLog;

// ------------------------------------------------------------------ shapes
// Boxes in block-local coords [x0,y0,z0,x1,y1,z1]. sel=true -> selection/outline shape, else collision.
const FULL = [0, 0, 0, 1, 1, 1];
const MN = VF.MODEL_IDS;
function sideBox(dir, t) { // thin panel hugging side `dir` (facing index)
  return [[0, 0, 0, 1, 1, t], [1 - t, 0, 0, 1, 1, 1], [0, 0, 1 - t, 1, 1, 1], [0, 0, 0, t, 1, 1]][dir];
}
// the other half of a bed: the head is one step toward `facing` from the foot
function bedOther(x, z, m) { const f = m & 3, sg = (m & 4) ? -1 : 1; return [x + DX[f] * sg, 0, z + DZ[f] * sg]; }
function doorPanelSide(m) { return (m & 4) ? ((m & 3) + 1) & 3 : ((m & 3) + 2) & 3; }
function connects(world, x, y, z, kind) {
  const b = id(world.getBlock(x, y, z));
  if (!b) return false;
  if (kind === 'fence') return !!BL[b].fence || VF.OPAQUE[b];
  return MN.pane === VF.MODEL[b] || VF.OPAQUE[b] || b === B.glass;
}
// what a furnace-type block can cook: furnace anything; smoker food; blast furnace ores, raw metal and metal gear
VF.cookable = (kind, itemId) => {
  if (!kind) return true;
  const it = VF.ITEMS[itemId], out = VF.Recipes && VF.Recipes.smelt(itemId);
  if (!out) return false;
  if (kind === 'food') return !!VF.ITEMS[out.id].food;
  const n = it.name;
  return n.endsWith('_ore') || n.startsWith('raw_') || n === 'relic_slag' || /^(iron|golden|chainmail)_/.test(n);
};
function shapes(world, x, y, z, s, sel) {
  const b = id(s), m = meta(s), def = BL[b];
  if (!sel && !def.solid) return [];
  switch (def.model) {
    case 'cube': return [FULL];
    case 'cactus': return [sel ? FULL : [0.0625, 0, 0.0625, 0.9375, 1, 0.9375]];
    case 'slab': return [m === 2 ? FULL : (m & 1) ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1]];
    case 'stairs': {
      const up = m & 4, f = m & 3;
      const half = up ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1];
      const y0 = up ? 0 : 0.5, y1 = up ? 0.5 : 1;
      const step = [[0, y0, 0, 1, y1, 0.5], [0.5, y0, 0, 1, y1, 1], [0, y0, 0.5, 1, y1, 1], [0, y0, 0, 0.5, y1, 1]][f];
      return [half, step];
    }
    case 'fence': case 'pane': {
      const isF = def.model === 'fence', h = (isF && !sel) ? 1.5 : 1, a = isF ? 0.375 : 0.4375, c = 1 - a;
      const out = [[a, 0, a, c, h, c]];
      if (connects(world, x + 1, y, z, def.model)) out.push([c, 0, a, 1, h, c]);
      if (connects(world, x - 1, y, z, def.model)) out.push([0, 0, a, a, h, c]);
      if (connects(world, x, y, z + 1, def.model)) out.push([a, 0, c, c, h, 1]);
      if (connects(world, x, y, z - 1, def.model)) out.push([a, 0, 0, c, h, a]);
      return out;
    }
    case 'door': return [sideBox(doorPanelSide(m), 0.1875)];
    case 'bed': {
      if (!sel) return [[0, 0, 0, 1, 0.5625, 1]];
      const d = (m & 4) ? (m & 3) : ((m & 3) + 2) & 3, L = 0.1875, H = 1 - L; // legs at this half's outer end
      const legs = d === 0 ? [[0, 0], [H, 0]] : d === 2 ? [[0, H], [H, H]] : d === 1 ? [[H, 0], [H, H]] : [[0, 0], [0, H]];
      return [[0, L, 0, 1, 0.5625, 1], ...legs.map(([lx, lz]) => [lx, 0, lz, lx + L, L, lz + L])];
    }
    case 'torch': {
      if (m === 0) return [[0.4, 0, 0.4, 0.6, 0.6, 0.6]];
      const d = (m - 1) & 3, cx = 0.5 + DX[d] * 0.35, cz = 0.5 + DZ[d] * 0.35;
      return [[cx - 0.1, 0.2, cz - 0.1, cx + 0.1, 0.8, cz + 0.1]];
    }
    case 'frame': return (m & 4) ? [[0, 0, 0, 1, 0.8125, 1], [0.25, 0.8125, 0.25, 0.75, 1, 0.75, 'seeker_eye_block']] : [[0, 0, 0, 1, 0.8125, 1]];
    case 'sensor': return [[0, 0, 0, 1, 0.5, 1]];
    case 'portal': return [(m & 1) ? [0.375, 0, 0, 0.625, 1, 1] : [0, 0, 0.375, 1, 1, 0.625]];
    case 'table': return [[0, 0, 0, 1, 0.75, 1]];
    case 'chime': { // chime flower (meta bit 0): a near-full block; plant: a stem joined to chime neighbours and the starstone below
      if (m & 1) return [[0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375, 'chime_flower']];
      const a = 0.25, c = 0.75, out = [[a, a, a, c, c, c]];
      const j = (dx, dy, dz) => { const n = id(world.getBlock(x + dx, y + dy, z + dz)); return n === b || (dy < 0 && n === B.starstone); };
      if (j(1, 0, 0)) out.push([c, a, a, 1, c, c]); if (j(-1, 0, 0)) out.push([0, a, a, a, c, c]);
      if (j(0, 0, 1)) out.push([a, a, c, c, c, 1]); if (j(0, 0, -1)) out.push([a, a, 0, c, c, a]);
      if (j(0, 1, 0)) out.push([a, c, a, c, 1, c]); if (j(0, -1, 0)) out.push([a, 0, a, c, a, c]);
      return out;
    }
    case 'rs': return VF.Spark ? VF.Spark.shape(world, x, y, z, s, sel) : [FULL]; // spark components (spark.js)
    case 'custom': { // boxes from def.shape; facing blocks turned east/west swap x and z
      const sw = def.facing && (m & 1);
      return def.shape.map(b => { const r = sw ? [b[2], b[1], b[0], b[5], b[4], b[3]] : b.slice(0, 6); if (b[6]) r.push(b[6]); return r; });
    }
    case 'anvil': case 'grindstone': {
      const ew = (m & 1) === 1; // facing east/west: swap x and z
      const R = bx => ew ? [bx[2], bx[1], bx[0], bx[5], bx[4], bx[3], bx[6]] : bx;
      const L = def.model === 'anvil'
        ? [[0.125, 0, 0.125, 0.875, 0.25, 0.875], [0.25, 0.25, 0.1875, 0.75, 0.3125, 0.8125], [0.3125, 0.3125, 0.25, 0.6875, 0.625, 0.75], [0, 0.625, 0.1875, 1, 1, 0.8125]]
        : [[0.25, 0.25, 0.125, 0.75, 1, 0.875], [0.125, 0, 0.375, 0.25, 0.8125, 0.625, 'dark_oak_planks'], [0.75, 0, 0.375, 0.875, 0.8125, 0.625, 'dark_oak_planks']];
      return L.map(R).map(b => b[6] ? b : b.slice(0, 6));
    }
    case 'lantern': { // a 7th element names the texture for that box (mesher)
      const y0 = (m & 1) ? 0.0625 : 0;
      const out = [[0.3125, y0, 0.3125, 0.6875, y0 + 0.4375, 0.6875], [0.375, y0 + 0.4375, 0.375, 0.625, y0 + 0.5625, 0.625]];
      if (m & 1) out.push([0.46875, y0 + 0.5625, 0.46875, 0.53125, 1, 0.53125, 'iron_bars']);
      return out;
    }
    case 'snow': return sel ? [[0, 0, 0, 1, 0.125 * ((m & 7) + 1), 1]] : (m & 7) ? [[0, 0, 0, 1, 0.125 * (m & 7), 1]] : [];
    case 'path': return [[0, 0, 0, 1, 0.9375, 1]];
    case 'carpet': return [[0, 0, 0, 1, 0.0625, 1]];
    case 'chest': return [[0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375]];
    case 'rail': { const sh = BL[b].rail === 'plain' ? m & 15 : m & 7; return [[0, 0, 0, 1, sh >= 2 && sh <= 5 ? 0.5 : 0.125, 1]]; }
    case 'flat': return [[0, 0, 0, 1, b === B.lily_pad ? 0.09375 : 0.125, 1]];
    case 'plate': return [[0.0625, 0, 0.0625, 0.9375, 0.0625, 0.9375]];
    case 'vine': return [sideBox(m & 3, b === B.ladder ? 0.1875 : 0.0625)];
    case 'cross': {
      if (def.crop) return [[0, 0, 0, 1, 0.125 + 0.125 * Math.min(7, m & 7) * 0.9, 1]];
      if (b === B.cobweb) return [FULL];
      return [[0.15, 0, 0.15, 0.85, b === B.sugar_cane ? 1 : 0.8, 0.85]];
    }
  }
  return [];
}

// ------------------------------------------------------------------ world
// Game rules (classic names).
const GAMERULES = [
  { key: 'doDaylightCycle', label: 'Daylight cycle', def: true },
  { key: 'doMobSpawning', label: 'Mob spawning', def: true },
  { key: 'mobGriefing', label: 'Mob griefing', def: true }, // sizzlers break blocks, sheep eat grass
  { key: 'keepInventory', label: 'Keep inventory', def: false },
  { key: 'doFireTick', label: 'Fire spread', def: true }, // fire spreads and burns blocks; off: fire stays put
  { key: 'doWeatherCycle', label: 'Weather cycle', def: true }, // off: the weather stays as it is (/weather still works)
];

// ------------------------------------------------------------------ fire (classic values: [igniteOdds, burnOdds])
const IGNITE = new Uint8Array(1024), BURN = new Uint8Array(1024);
{
  const fl = (names, ig, bu) => { for (const n of names) if (B[n] !== undefined) { IGNITE[B[n]] = ig; BURN[B[n]] = bu; } };
  const W = VF.WOODS;
  fl(W.map(w => w + '_planks'), 5, 20); fl(W.map(w => w + '_log'), 5, 5); fl(W.map(w => w + '_leaves'), 30, 60);
  fl(BL.filter(b => b.tool === 'axe' && (b.model === 'stairs' || b.model === 'slab' || b.fence)).map(b => b.name), 5, 20);
  fl(['bookshelf'], 30, 20); fl(['tnt'], 15, 100); fl(['vine'], 15, 100); fl(['coal_block'], 5, 5); fl(['hay_block'], 60, 20);
  fl(['short_grass', 'fern', 'dead_bush', 'dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'oxeye_daisy', 'cornflower'], 60, 100);
  fl(BL.filter(b => b.name.endsWith('_wool')).map(b => b.name), 30, 60);
  fl(BL.filter(b => b.name.endsWith('_carpet')).map(b => b.name), 60, 20);
}
function defaultRules() { const r = {}; for (const g of GAMERULES) r[g.key] = g.def; return r; }

class World {
  // dim: 'frontier' (default), 'cinder' (cinder.js: VF.CinderGen) or 'starreach' (starreach.js: VF.StarreachGen), both with a fixed time and no
  // weather; or 'sere' (sere.js: VF.SereGen), which has its own day and night but no weather
  constructor(seed, name, dim) {
    this.seed = seed >>> 0; this.name = name || 'world'; this.dim = dim || 'frontier';
    if (this.dim === 'cinder') this.gen = new VF.CinderGen(this.seed);
    else if (this.dim === 'starreach') this.gen = new VF.StarreachGen(this.seed);
    else if (this.dim === 'sere') this.gen = new VF.SereGen(this.seed); // sere.js: its own structure manager (gen.structs)
    else { this.gen = new VF.WorldGen(this.seed); VF.Structures.mgr = new VF.StructureManager(this.gen); }
    this.portals = []; // [x, y, z, axis] of lit Cinder portals (portal search on arrival)
    this.chunks = new Map();
    this.edits = new Map();     // chunkKey -> Map(idx -> state)   (player/sim changes, persisted)
    this.savedBE = new Map();   // chunkKey -> Map(idx -> data)    (block entities of unloaded chunks)
    this.renderDist = 6;
    this.time = 1000;           // day time (0..23999), 0 = sunrise
    this.rules = defaultRules(); // game rules (/gamerule); the game sets this from the world's saved metadata
    this.ticks = 0;
    this.sched = new Map(); this.schedSet = new Set();
    this.furnaces = new Set();
    this.rng = new VF.Random(this.seed ^ 0x5eed1);
    this.center = [0, 0];
    this.order = null;
    // hooks set by the game: dropItem(x,y,z,stack), spawnFalling(x,y,z,state), onUnload(chunk), onBlockChange(x,y,z,old,new)
    this.hooks = {};
    const self = this;
    this.genA = { // decoration accessor: writes only into not-yet-finalized chunks
      get(x, y, z) { const c = self.chunks.get(key(x >> 4, z >> 4)); return c ? c.get(x & 15, y, z & 15) : 0; },
      set(x, y, z, s) { const c = self.chunks.get(key(x >> 4, z >> 4)); if (c && c.state < 2) c.set(x & 15, y, z & 15, s); },
      setLoot(x, y, z, table) {
        const c = self.chunks.get(key(x >> 4, z >> 4));
        if (c && c.state < 2) c.loot.set(cidx(x, y, z), { table, seed: VF.hash3(self.seed, x, y, z) });
      },
    };
    this.A = { get: (x, y, z) => this.getBlock(x, y, z), set: (x, y, z, s) => this.setBlock(x, y, z, s) };
  }

  // ---------------------------------------------------------------- access
  chunkAt(x, z) { return this.chunks.get(key(x >> 4, z >> 4)); }
  getBlock(x, y, z) {
    if (y < -64 || y > 319) return 0;
    const c = this.chunks.get(key(x >> 4, z >> 4));
    return c ? c.blocks[cidx(x, y, z)] : 0;
  }
  isReady(x, z) { const c = this.chunkAt(x, z); return !!c && c.state >= 2; }
  biomeAt(x, z) { const c = this.chunkAt(x, z); return c ? c.biomes[((z & 15) << 4) | (x & 15)] : this.gen.biomeAt(x, z); }
  topY(x, z) { const c = this.chunkAt(x, z); return c ? c.hmOpaque[((z & 15) << 4) | (x & 15)] : this.gen.height(x, z) + 1; }
  shapes(x, y, z, sel) { const s = this.getBlock(x, y, z); return s ? shapes(this, x, y, z, s, sel) : []; }

  setBlock(x, y, z, s, opts) {
    if (y < -64 || y > 319) return false;
    const c = this.chunks.get(key(x >> 4, z >> 4));
    if (!c || c.state < 2) return false;
    const i = cidx(x, y, z), old = c.blocks[i];
    if (old === s) return false;
    c.blocks[i] = s;
    let ed = this.edits.get(c.key); if (!ed) this.edits.set(c.key, ed = new Map());
    ed.set(i, s);
    const ob = id(old), nb = id(s);
    if (ob !== nb) { c.blockEntities.delete(i); c.loot.delete(i); if (BL[ob].interact === 'furnace') this.furnaces.delete(pk(x, y, z)); }
    // heightmap + lights
    const ci = ((z & 15) << 4) | (x & 15), h0 = c.hmOpaque[ci], w0 = c.hmWater[ci];
    c.updateHeightmapColumn(x & 15, z & 15);
    const h1 = c.hmOpaque[ci];
    const L = VF.LIGHT[nb], OL = VF.LIGHT[ob];
    if (L && nb !== B.lava) c.lights.set(i, L); else c.lights.delete(i);
    if (L !== OL) this.markDirtyBox(x - 15, y - 15, z - 15, x + 15, y + 15, z + 15);
    else if (h0 !== h1 || w0 !== c.hmWater[ci]) this.markDirtyBox(x - 2, Math.min(h0, h1, y) - 10, z - 2, x + 2, Math.max(h0, h1, y) + 1, z + 2);
    else this.markDirtyBox(x - 1, y - 1, z - 1, x + 1, y + 1, z + 1);
    if (!(opts && opts.quiet)) this.notifyAround(x, y, z);
    if (!(opts && opts.noLeafScan) && ob !== nb) {
      if (isLog(ob)) this.scanLeaves(x, y, z, 4);
      else if (VF.LEAVES[ob]) this.scanLeaves(x, y, z, 1);
    }
    if (this.hooks.onBlockChange) this.hooks.onBlockChange(x, y, z, old, s);
    return true;
  }

  markDirtyBox(x0, y0, z0, x1, y1, z1) {
    const s0 = Math.max(0, (Math.max(-64, y0) + 64) >> 4), s1 = Math.min(23, (Math.min(319, y1) + 64) >> 4);
    for (let cx = x0 >> 4; cx <= x1 >> 4; cx++) for (let cz = z0 >> 4; cz <= z1 >> 4; cz++) {
      const c = this.chunks.get(key(cx, cz));
      if (c && c.meshable) for (let sy = s0; sy <= s1; sy++) c.dirty[sy] = 1;
    }
  }

  // ---------------------------------------------------------------- chunk pipeline
  // Progressive: terrain <= R+3, decorate <= R+2, finalize <= R+1, meshable <= R. Returns true if work remains.
  update(px, pz, budgetMs = 8) {
    const R = this.renderDist, pcx = Math.floor(px) >> 4, pcz = Math.floor(pz) >> 4;
    this.center = [pcx, pcz];
    if (!this.order || this.order.R !== R) {
      const o = [];
      for (let dx = -R - 3; dx <= R + 3; dx++) for (let dz = -R - 3; dz <= R + 3; dz++) o.push([dx, dz, Math.max(Math.abs(dx), Math.abs(dz)), dx * dx + dz * dz]);
      o.sort((a, b) => a[3] - b[3]);
      this.order = o; o.R = R;
    }
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const t0 = now();
    let busy = false;
    for (const [dx, dz, d] of this.order) {
      const cx = pcx + dx, cz = pcz + dz, k = key(cx, cz);
      let c = this.chunks.get(k);
      if (!c) {
        c = new VF.Chunk(cx, cz); this.gen.generateTerrain(c); this.chunks.set(k, c); busy = true;
      }
      if (c.state === 0 && d <= R + 2 && this.neighbours(cx, cz, 0)) { this.gen.decorate(this, c, this.genA); c.state = 1; busy = true; }
      if (c.state === 1 && d <= R + 1 && this.neighbours(cx, cz, 1)) { this.finalizeChunk(c); busy = true; }
      if (c.state === 2 && !c.meshable && d <= R && this.neighbours(cx, cz, 2)) { c.meshable = true; c.dirty.fill(1); }
      if (busy && now() - t0 > budgetMs) return true;
    }
    // unload far chunks
    for (const [k, c] of this.chunks) {
      if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) > R + 5) this.unloadChunk(c);
    }
    return busy;
  }
  neighbours(cx, cz, minState) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const n = this.chunks.get(key(cx + dx, cz + dz));
      if (!n || n.state < minState) return false;
    }
    return true;
  }
  finalizeChunk(c) {
    this.gen.finalize(c);
    const ed = this.edits.get(c.key);
    if (ed) for (const [i, s] of ed) {
      c.blocks[i] = s;
      if (id(s) === B.fire) { const [fx, fy, fz] = this.posOf(c, i); this.schedule(fx, fy, fz, 20 + this.rng.nextInt(20)); }
    }
    const be = this.savedBE.get(c.key);
    if (be) { for (const [i, d] of be) c.blockEntities.set(i, d); this.savedBE.delete(c.key); }
    for (const i of [...c.loot.keys()]) if (id(c.blocks[i]) !== B.chest || c.blockEntities.has(i)) c.loot.delete(i);
    for (const [i, d] of c.blockEntities) if (d.type === 'furnace') this.furnaces.add(this.posOf(c, i).join(','));
    c.computeHeightmaps(); c.scanLights();
    c.state = 2;
  }
  posOf(c, i) { return [c.cx * 16 + (i & 15), (i >> 8) - 64, c.cz * 16 + ((i >> 4) & 15)]; }
  unloadChunk(c) {
    if (c.blockEntities.size) this.savedBE.set(c.key, c.blockEntities);
    for (const [i, d] of c.blockEntities) if (d.type === 'furnace') this.furnaces.delete(this.posOf(c, i).join(','));
    this.chunks.delete(c.key);
    if (this.hooks.onUnload) this.hooks.onUnload(c);
  }

  // spawn point: first land column on an outward spiral from (0,0)
  findSpawn() {
    if (this.gen.findSpawn) return this.gen.findSpawn();
    for (let r = 0; r < 4000; r += 16) for (let a = 0; a < 8; a++) {
      const x = Math.round(Math.cos(a * Math.PI / 4) * r), z = Math.round(Math.sin(a * Math.PI / 4) * r);
      const col = this.gen.column(x, z), bi = VF.BIOMES[col.biome];
      if (col.h > 64 && !bi.ocean && !bi.river) return [x + 0.5, this.gen.height(x, z) + 1, z + 0.5];
      if (r === 0) break;
    }
    return [0.5, 100, 0.5];
  }

  // ---------------------------------------------------------------- block updates
  notifyAround(x, y, z) {
    this.neighborChanged(x, y, z);
    for (const [dx, dy, dz] of N6) this.neighborChanged(x + dx, y + dy, z + dz);
  }
  neighborChanged(x, y, z) {
    const s = this.getBlock(x, y, z), b = id(s);
    if (!b) return;
    const def = BL[b];
    if (VF.FLUID[b]) this.schedule(x, y, z, b === B.water ? 5 : this.dim === 'cinder' ? 10 : 30);
    else if (def.gravity) this.schedule(x, y, z, 2);
    else if ((def.support || def.door) && !this.supported(x, y, z, s)) this.schedule(x, y, z, 1);
  }
  schedule(x, y, z, delay) {
    const k = pk(x, y, z);
    if (this.schedSet.has(k)) return;
    this.schedSet.add(k);
    const t = this.ticks + Math.max(1, delay);
    let a = this.sched.get(t); if (!a) this.sched.set(t, a = []);
    a.push(x, y, z);
  }
  supported(x, y, z, s) {
    const b = id(s), def = BL[b], m = meta(s);
    const below = id(this.getBlock(x, y - 1, z));
    if (def.door) {
      if (m & 8) return id(this.getBlock(x, y - 1, z)) === b;
      return VF.SOLID[below] && id(this.getBlock(x, y + 1, z)) === b;
    }
    switch (def.support) {
      case 'plant': return !!SOIL[below];
      case 'sand_plant': return !!SANDY[below];
      case 'farmland': return below === B.farmland;
      case 'cane': {
        if (below === B.sugar_cane) return true;
        if (!SANDY[below]) return false;
        for (const [dx, dz] of H4) { const n = id(this.getBlock(x + dx, y - 1, z + dz)); if (n === B.water || n === B.ice) return true; }
        return false;
      }
      case 'cactus':
        if (below !== B.cactus && below !== B.sand && below !== B.red_sand && below !== B.sere_sand && below !== B.rust_sand) return false;
        for (const [dx, dz] of H4) if (VF.SOLID[id(this.getBlock(x + dx, y, z + dz))]) return false;
        return true;
      case 'solid': return !!VF.SOLID[below];
      case 'chime': { // the classic rules, simplified: chime or starstone below, or a side branch off a supported stem
        if (below === b || below === B.starstone) return true;
        for (const [dx, dz] of H4) {
          const n = this.getBlock(x + dx, y, z + dz);
          if (id(n) !== b || (meta(n) & 1)) continue;
          const nb = id(this.getBlock(x + dx, y - 1, z + dz));
          if (nb === b || nb === B.starstone) return true;
        }
        return false;
      }
      case 'any': return below !== 0 && !VF.FLUID[below];
      case 'bed': { const [ox, , oz] = bedOther(x, z, m); return id(this.getBlock(ox, y, oz)) === b; }
      case 'water': return this.getBlock(x, y - 1, z) === B.water;
      case 'torch': {
        if (m === 0) return !!VF.SOLID[below];
        const d = (m - 1) & 3;
        return !!VF.SOLID[id(this.getBlock(x + DX[d], y, z + DZ[d]))];
      }
      case 'wall':
        for (const [dx, dz] of H4) if (VF.SOLID[id(this.getBlock(x + dx, y, z + dz))]) return true;
        return false;
      case 'fire': return this.fireCanSurvive(x, y, z);
      case 'wraith_fire': return below === B.wraith_sand || below === B.wraith_soil;
      case 'wraith_sand': return below === B.wraith_sand;
      case 'fungus': return !!(BL[below].sporeturf || below === B.wraith_soil || below === B.cinderstone || below === B.grass_block || below === B.dirt || below === B.podzol);
      case 'ceiling': { const a = id(this.getBlock(x, y + 1, z)); return a === b || !!VF.SOLID[a]; }
      case 'twisting': return below === b || !!VF.SOLID[below];
      case 'portal': { // every neighbour in the sheet's plane must be portal or obsidian frame
        const ax = m & 1, frame = b === B.sere_portal ? B.sieve_frame : B.obsidian, ok = n => n === b || n === frame; // Cinder: obsidian; the Sere: sieve frames
        if (!ok(id(this.getBlock(x, y + 1, z))) || !ok(below)) return false;
        return ax ? ok(id(this.getBlock(x, y, z + 1))) && ok(id(this.getBlock(x, y, z - 1))) : ok(id(this.getBlock(x + 1, y, z))) && ok(id(this.getBlock(x - 1, y, z)));
      }
      case 'lantern': { const up = id(this.getBlock(x, y + 1, z)); return (m & 1) ? !!VF.SOLID[up] || up === B.chain : !!VF.SOLID[below]; }
      // spark: wire, repeaters and comparators need a top to stand on; levers and buttons the block they hang on; hooks a wall
      case 'rs_floor': return this.sturdyTop(x, y - 1, z) || below === B.lightstone || below === B.hopper;
      case 'rs_attach': { const d = VF.Spark.D6[m & 7]; return !!VF.SOLID[id(this.getBlock(x + d[0], y + d[1], z + d[2]))]; }
      case 'rs_hook': { const d = VF.Spark.D6[VF.Spark.H4[((m & 3) + 2) & 3]]; return !!VF.OPAQUE[id(this.getBlock(x + d[0], y, z + d[2]))]; }
    }
    return true;
  }

  // ---------------------------------------------------------------- fire
  // full, solid top face (fire can sit on it)
  sturdyTop(x, y, z) {
    const s = this.getBlock(x, y, z), b = id(s), def = BL[b], m = meta(s);
    if (!VF.SOLID[b]) return false;
    return def.model === 'cube' || (def.model === 'slab' && m !== 0) || (def.model === 'stairs' && !!(m & 4));
  }
  flammableNear(x, y, z) {
    for (const [dx, dy, dz] of N6) if (IGNITE[id(this.getBlock(x + dx, y + dy, z + dz))]) return true;
    return false;
  }
  fireCanSurvive(x, y, z) { return this.sturdyTop(x, y - 1, z) || this.flammableNear(x, y, z); }
  // can fire be placed here (flint and steel, fire charge, spreading)?
  canPlaceFire(x, y, z) {
    const b = id(this.getBlock(x, y, z));
    return (b === 0 || (VF.REPLACEABLE[b] && !VF.FLUID[b] && b !== B.fire)) && this.fireCanSurvive(x, y, z);
  }
  setFire(x, y, z, age = 0) {
    if (VF.CinderPortal && VF.CinderPortal.tryLight(this, x, y, z)) return true; // fire inside an obsidian frame lights a portal
    const below = id(this.getBlock(x, y - 1, z));
    if (below === B.wraith_sand || below === B.wraith_soil) return this.setBlock(x, y, z, S(B.wraith_fire)); // blue fire on wraith blocks
    if (!this.setBlock(x, y, z, S(B.fire, age))) return false;
    this.schedule(x, y, z, 30 + this.rng.nextInt(10));
    return true;
  }
  // change only the meta of a block (no remesh: fire age does not show)
  setMetaSilent(x, y, z, s) {
    const c = this.chunkAt(x, z); if (!c || c.state < 2) return;
    const i = cidx(x, y, z); c.blocks[i] = s;
    let ed = this.edits.get(c.key); if (!ed) this.edits.set(c.key, ed = new Map());
    ed.set(i, s);
  }
  // TNT block -> primed TNT entity (the game spawns it through hooks.primeTnt)
  primeTnt(x, y, z, fuse = 80, igniter) {
    if (id(this.getBlock(x, y, z)) !== B.tnt) return false;
    this.setBlock(x, y, z, 0);
    if (this.hooks.primeTnt) this.hooks.primeTnt(x + 0.5, y, z + 0.5, fuse, igniter);
    return true;
  }
  // the classic rules: ages, burns its neighbours (they may catch fire or vanish) and spreads to air up to 4 blocks above
  fireTick(x, y, z, s) {
    const r = this.rng;
    this.schedule(x, y, z, 30 + r.nextInt(10));
    if (!this.rules.doFireTick) return;
    if (!this.fireCanSurvive(x, y, z)) { this.setBlock(x, y, z, 0); return; }
    // the classic rules: rain puts out fire that is next to open sky, unless it burns on an infinite-fire block (cinderstone)
    const W = VF.Weather, age0 = meta(s) & 15;
    if (W && this.weather && this.weather.rain && (W.rainingAt(this, x + 0.5, y, z + 0.5) || W.rainingAt(this, x - 0.5, y, z + 0.5) || W.rainingAt(this, x + 1.5, y, z + 0.5) ||
      W.rainingAt(this, x + 0.5, y, z - 0.5) || W.rainingAt(this, x + 0.5, y, z + 1.5)) && !BL[id(this.getBlock(x, y - 1, z))].infiniteFire && r.next() < 0.2 + age0 * 0.03) { this.setBlock(x, y, z, 0); return; }
    if (r.nextInt(12) === 0) VF.sfx('fire', x + 0.5, y + 0.5, z + 0.5, 0.6);
    const below = id(this.getBlock(x, y - 1, z)), infinite = !!BL[below].infiniteFire || (below === B.bedrock && this.dim === 'starreach'); // the classic rules: bedrock burns forever in the Starreach
    const age = meta(s) & 15, na = Math.min(15, age + (r.nextInt(3) >> 1));
    if (na !== age) this.setMetaSilent(x, y, z, S(B.fire, na));
    if (!infinite) {
      if (!this.flammableNear(x, y, z)) { if (!this.sturdyTop(x, y - 1, z) || age > 3) this.setBlock(x, y, z, 0); return; }
      if (age === 15 && r.nextInt(4) === 0 && !IGNITE[below]) { this.setBlock(x, y, z, 0); return; }
    }
    const bn = VF.BIOMES[this.biomeAt(x, z)].name, humid = /jungle|swamp|mushroom|bamboo/.test(bn), k = humid ? -50 : 0;
    for (const [dx, dy, dz] of N6) this.burnOut(x + dx, y + dy, z + dz, (dy ? 250 : 300) + k, age);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 4; dy++) {
      if (!dx && !dy && !dz) continue;
      const px = x + dx, py = y + dy, pz = z + dz;
      if (this.getBlock(px, py, pz) !== 0) continue;
      let odds = 0;
      for (const [ex, ey, ez] of N6) { const v = IGNITE[id(this.getBlock(px + ex, py + ey, pz + ez))]; if (v > odds) odds = v; }
      if (!odds) continue;
      let p = Math.floor((odds + 40 + 2 * 7) / (age + 30)); // Normal difficulty
      if (humid) p >>= 1;
      if (p > 0 && r.nextInt(dy > 1 ? 100 + (dy - 1) * 100 : 100) <= p) this.setFire(px, py, pz, Math.min(15, age + (r.nextInt(5) >> 2)));
    }
  }
  burnOut(x, y, z, chance, age) {
    const s = this.getBlock(x, y, z), b = id(s), r = this.rng;
    if (!BURN[b] || r.nextInt(chance) >= BURN[b]) return;
    if (b === B.tnt) { this.primeTnt(x, y, z, 80); return; }
    if (r.nextInt(age + 10) < 5) { this.setBlock(x, y, z, 0, { quiet: true }); this.setFire(x, y, z, Math.min(15, age + (r.nextInt(5) >> 2))); this.notifyAround(x, y, z); }
    else this.setBlock(x, y, z, 0);
  }
  // the classic rules: lava sets fire to flammable blocks near it
  lavaTick(x, y, z) {
    if (!this.rules.doFireTick) return;
    const r = this.rng, n = r.nextInt(3);
    if (n > 0) {
      let px = x, py = y, pz = z;
      for (let j = 0; j < n; j++) {
        px += r.nextInt(3) - 1; py++; pz += r.nextInt(3) - 1;
        if (!this.isReady(px, pz)) return;
        const b = id(this.getBlock(px, py, pz));
        if (b === 0) { if (this.flammableNear(px, py, pz)) { this.setFire(px, py, pz); return; } }
        else if (VF.SOLID[b]) return;
      }
    } else for (let j = 0; j < 3; j++) {
      const px = x + r.nextInt(3) - 1, pz = z + r.nextInt(3) - 1;
      if (!this.isReady(px, pz)) return;
      if (this.getBlock(px, y + 1, pz) === 0 && IGNITE[id(this.getBlock(px, y, pz))]) this.setFire(px, y + 1, pz);
    }
  }

  // ---------------------------------------------------------------- breaking / drops
  // Removes a block, returns the dropped stacks (also spawned through hooks.dropItem when drops !== false).
  breakBlock(x, y, z, tool, opts = {}) {
    const s = this.getBlock(x, y, z), b = id(s);
    if (!b) return [];
    const drops = opts.drops === false ? [] : this.getDrops(s, tool);
    const be = (BL[b].interact === 'chest' || BL[b].interact === 'furnace' || BL[b].interact === 'brewing' || BL[b].container) ? this.getBlockEntity(x, y, z) : null;
    if (be) for (const it of be.items) if (it) drops.push(it);
    if (be && be.xp && this.hooks.dropXp) { this.hooks.dropXp(x + 0.5, y + 0.5, z + 0.5, VF.Ench.rollXp(be.xp)); be.xp = 0; }
    if (BL[b].bed) { // the other half goes too (only this half drops the bed)
      const [ox, , oz] = bedOther(x, z, meta(s));
      if (id(this.getBlock(ox, y, oz)) === b) this.setBlock(ox, y, oz, 0, { quiet: true });
    }
    let repl = 0;
    if (b === B.ice && opts.drops !== false && id(this.getBlock(x, y - 1, z)) && !(VF.Ench && VF.Ench.level(tool, 'gentle_hand'))) repl = B.water;
    if (b === B.frosted_ice) repl = B.water;
    this.setBlock(x, y, z, repl, opts);
    if (this.hooks.dropItem) for (const st of drops) this.hooks.dropItem(x + 0.5, y + 0.4, z + 0.5, st);
    return drops;
  }
  getDrops(s, tool) {
    const b = id(s), m = meta(s), def = VF.blockDef(s), r = this.rng, I = VF.I; // (variant blocks drop as themselves)
    const mk = (n, c = 1) => { const st = VF.makeStack(typeof n === 'number' ? VF.blockItem(n) : n, c); return st && st.count > 0 ? [st] : []; }; // (a number is a block id)
    if (def.requiresTool && !VF.canHarvest(tool, def)) return [];
    const tt = tool && VF.ITEMS[tool.id].tool, shears = tt && tt.type === 'shears';
    if (shears && (def.isLeaves || b === B.short_grass || b === B.fern || b === B.vine || b === B.dead_bush || b === B.cobweb)) return mk(b);
    if (def.door && (m & 8)) return [];
    const d = def.drops, E = VF.Ench, fort = E ? E.level(tool, 'bounty') : 0;
    // Gentle Hand: blocks with special drops drop themselves (classic gentle_hand loot conditions, simplified)
    if (E && E.level(tool, 'gentle_hand') && d !== undefined && !def.door && !def.bed && !def.crop && !def.frosted && def.model !== 'cross'
      && b !== B.spawner && b !== B.fire && b !== B.star_portal_frame) {
      if (def.name.startsWith('infested_') && I[def.name.slice(9)] !== undefined) return mk(def.name.slice(9));
      if (def.item !== false) return mk(def.itemName || b);
    }
    if (d === undefined) {
      if (def.item === false) return [];
      return mk(b, def.model === 'slab' && m === 2 ? 2 : 1);
    }
    switch (d) {
      case 'none': return [];
      case 'gravel_special': return r.chance([0.1, 0.14285715, 0.25, 1][Math.min(3, fort)]) ? mk('flint') : mk(b);
      case 'seeds_special': return r.chance(0.125) ? mk('wheat_seeds') : [];
      case 'leaves_special': {
        const out = [], wood = def.name.replace('_leaves', ''), sap = def.sapDrop || wood + '_sapling';
        const f = Math.min(fort, 4);
        if (r.chance(wood === 'jungle' ? [0.025, 0.027777778, 0.03125, 0.041666668, 0.1][f] : [0.05, 0.0625, 0.083333336, 0.1][Math.min(3, f)])) out.push(...mk(sap));
        if (r.chance([0.02, 0.022222223, 0.025, 0.033333335, 0.1][f])) out.push(...mk('stick', r.range(1, 2)));
        if ((wood === 'oak' || wood === 'dark_oak') && r.chance([0.005, 0.0055555557, 0.00625, 0.008333334, 0.025][f])) out.push(...mk('apple'));
        return out;
      }
      case 'chime_special': return (m & 1) ? [] : r.chance(0.5) ? mk('chime_fruit') : [];
      case 'gilded_special': return r.chance([0.1, 0.14285715, 0.25, 1][Math.min(3, fort)]) ? mk('gold_nugget', r.range(2, 5)) : mk(b);
      case 'wart_special': return mk('cinder_wart', (m & 3) >= 3 ? r.range(2, 4) + r.range(0, fort) : 1);
      case 'crop_special': {
        const ripe = (m & 7) >= 7;
        if (b === B.wheat) return ripe ? [...mk('wheat'), ...mk('wheat_seeds', r.range(1, 4) + r.range(0, fort))] : mk('wheat_seeds');
        const item = b === B.carrots ? 'carrot' : 'potato';
        return mk(item, ripe ? r.range(2, 5) + r.range(0, fort) : 1);
      }
    }
    const mm = /^(\w+)(?::(\d+)-(\d+))?$/.exec(d);
    if (!mm || I[mm[1]] === undefined) return [];
    let n = mm[2] ? r.range(+mm[2], +mm[3]) : 1;
    if (fort && mm[1] !== def.name) { // Bounty (classic ore_drops formula; uniform bonus for spark and capped blocks)
      if (def.name.endsWith('_ore') && !def.name.includes('spark')) n *= Math.max(0, r.nextInt(fort + 2) - 1) + 1;
      else if (def.name.includes('spark_ore')) n += r.range(0, fort);
      else if (b === B.lightstone) n = Math.min(4, n + r.range(0, fort));
      else if (b === B.melon) n = Math.min(9, n + r.range(0, fort));
      else if (b === B.tide_lantern) n = Math.min(5, n + r.range(0, fort));
    }
    return mk(mm[1], n);
  }

  // places a block (handles doors' upper half and support); returns true on success
  placeBlock(x, y, z, s) {
    const cur = id(this.getBlock(x, y, z));
    if (!VF.REPLACEABLE[cur] || y < -64 || y > 319) return false;
    const def = BL[id(s)];
    if (def.door) {
      if (y >= 319 || !VF.REPLACEABLE[id(this.getBlock(x, y + 1, z))] || !VF.SOLID[id(this.getBlock(x, y - 1, z))]) return false;
      this.setBlock(x, y + 1, z, s | (8 << 10), { quiet: true });
      this.setBlock(x, y, z, s);
      this.notifyAround(x, y + 1, z);
      return true;
    }
    if (def.bed) {
      const [hx, , hz] = bedOther(x, z, meta(s) & 3);
      if (!VF.REPLACEABLE[id(this.getBlock(hx, y, hz))] || VF.FLUID[id(this.getBlock(hx, y, hz))]) return false;
      this.setBlock(hx, y, hz, s | (4 << 10), { quiet: true });
      this.setBlock(x, y, z, s);
      this.notifyAround(hx, y, hz);
      return true;
    }
    if ((def.support) && !this.supported(x, y, z, s)) return false;
    return this.setBlock(x, y, z, s);
  }
  toggleDoor(x, y, z) {
    let s = this.getBlock(x, y, z);
    if (!BL[id(s)].door) return false;
    if (meta(s) & 8) { y--; s = this.getBlock(x, y, z); }
    const up = this.getBlock(x, y + 1, z);
    this.setBlock(x, y, z, s ^ (4 << 10), { quiet: true });
    if (BL[id(up)].door) this.setBlock(x, y + 1, z, up ^ (4 << 10), { quiet: true });
    return true;
  }

  // ---------------------------------------------------------------- ticking (20 TPS)
  tick() {
    this.ticks++;
    if (this.dim === 'cinder') this.time = 18000; // no day or night in the Cinderdeep
    else if (this.dim === 'starreach') this.time = 6000; // nor in the Starreach
    else if (this.rules.doDaylightCycle) this.time = (this.time + 1) % 24000;
    // scheduled ticks
    const due = this.sched.get(this.ticks);
    if (due) {
      this.sched.delete(this.ticks);
      const max = Math.min(due.length, 3 * 2048);
      for (let i = 0; i < max; i += 3) {
        const x = due[i], y = due[i + 1], z = due[i + 2];
        this.schedSet.delete(pk(x, y, z));
        this.scheduledTick(x, y, z);
      }
      if (due.length > max) { // overflow -> next tick
        let a = this.sched.get(this.ticks + 1); if (!a) this.sched.set(this.ticks + 1, a = []);
        for (let i = max; i < due.length; i++) a.push(due[i]);
      }
    }
    this.randomTicks();
    for (const k of this.furnaces) { const [x, y, z] = k.split(',').map(Number); this.tickFurnace(x, y, z); }
  }
  scheduledTick(x, y, z) {
    const s = this.getBlock(x, y, z), b = id(s);
    if (!b || !this.isReady(x, z)) return;
    const def = BL[b];
    if (b === B.fire) return this.fireTick(x, y, z, s);
    if (VF.FLUID[b]) return this.fluidTick(x, y, z, s);
    if (def.gravity) return this.gravityTick(x, y, z, s);
    if (def.frosted) return this.frostTick(x, y, z, s);
    if (VF.LEAVES[b]) {
      if ((meta(s) & VF.Trees.NATURAL_LEAF) && !this.leafConnected(x, y, z)) this.breakBlock(x, y, z, null, { noLeafScan: false });
      return;
    }
    if ((def.support || def.door) && !this.supported(x, y, z, s)) this.breakBlock(x, y, z, null);
  }

  // --- frosted ice (Icestep): ages 0-3 every 20-40 ticks (faster with fewer frosted neighbours), then melts into water
  frostTick(x, y, z, s) {
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if ((dx || dz) && id(this.getBlock(x + dx, y, z + dz)) === B.frosted_ice) n++;
    if (this.rng.chance(1 / 3) || n < 4) {
      const age = meta(s) & 3;
      if (age >= 3) { this.setBlock(x, y, z, S(B.water)); return; }
      this.setBlock(x, y, z, S(B.frosted_ice, age + 1), { quiet: true });
    }
    this.schedule(x, y, z, 20 + this.rng.nextInt(21));
  }
  // places frosted ice on still water around (x, y, z) in radius r (only water sources with air above)
  frostWalk(x, y, z, r) {
    let made = false;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (dx * dx + dz * dz > r * r) continue;
      const bx = x + dx, bz = z + dz;
      if (!this.isReady(bx, bz)) continue;
      const st = this.getBlock(bx, y, bz);
      if (id(st) === B.frosted_ice && (meta(st) & 3)) { this.setBlock(bx, y, bz, S(B.frosted_ice), { quiet: true }); continue; }
      if (id(st) !== B.water || meta(st) !== 0 || id(this.getBlock(bx, y + 1, bz))) continue;
      this.setBlock(bx, y, bz, S(B.frosted_ice), { quiet: true });
      this.schedule(bx, y, bz, 20 + this.rng.nextInt(21));
      made = true;
    }
    return made;
  }
  // --- gravity blocks
  canFallInto(s) { const b = id(s); return b === 0 || VF.FLUID[b] || (VF.REPLACEABLE[b] && !VF.SOLID[b]); }
  gravityTick(x, y, z, s) {
    if (y <= -64 || !this.canFallInto(this.getBlock(x, y - 1, z))) return;
    this.setBlock(x, y, z, 0);
    if (this.hooks.spawnFalling) return this.hooks.spawnFalling(x, y, z, s);
    this.landFalling(x, y - 1, z, s);
  }
  landFalling(x, y, z, s) { // place a falling block at the first supported position at or below y
    while (y > -64 && this.canFallInto(this.getBlock(x, y - 1, z))) y--;
    const cur = this.getBlock(x, y, z);
    if (!this.canFallInto(cur)) { if (this.hooks.dropItem) this.hooks.dropItem(x + 0.5, y + 1, z + 0.5, VF.makeStack(VF.blockItem(id(s)))); return; }
    if (id(cur) && !VF.FLUID[id(cur)]) this.breakBlock(x, y, z, null);
    this.setBlock(x, y, z, s);
  }

  // --- fluids. meta: low 3 bits level (0 = source), bit 3 (8) = falling
  canFlowInto(s, fluid) {
    const b = id(s);
    if (b === 0) return true;
    if (b === fluid) return (meta(s) & 15) !== 0;
    if (VF.FLUID[b]) return false;
    const def = BL[b];
    return !def.solid && !def.door && b !== B.ladder && b !== B.lily_pad && b !== B.cobweb && b !== B.cinder_portal && b !== B.sere_portal && b !== B.star_portal && b !== B.star_gateway;
  }
  fluidTick(x, y, z, s) {
    const b = id(s), water = b === B.water, drop = water || this.dim === 'cinder' ? 1 : 2;
    let m = meta(s);
    if (!water) { // lava meets water
      for (const [dx, dy, dz] of N6) {
        if (dy < 0) continue;
        if (id(this.getBlock(x + dx, y + dy, z + dz)) === B.water) {
          this.setBlock(x, y, z, S((m & 15) === 0 ? B.obsidian : B.cobblestone)); return;
        }
      }
    }
    if ((m & 15) !== 0) { // non-source: recompute level from neighbours
      let nm;
      if (id(this.getBlock(x, y + 1, z)) === b) nm = 8;
      else {
        let best = 99, sources = 0;
        for (const [dx, dz] of H4) {
          const n = this.getBlock(x + dx, y, z + dz);
          if (id(n) !== b) continue;
          const nmm = meta(n) & 15;
          if (nmm === 0) sources++;
          best = Math.min(best, ((nmm & 8) ? 0 : nmm & 7) + drop);
        }
        const below = this.getBlock(x, y - 1, z);
        if (water && sources >= 2 && (VF.SOLID[id(below)] || below === B.water)) nm = 0;
        else nm = best > 7 ? -1 : best;
      }
      if (nm < 0) { this.setBlock(x, y, z, 0); return; }
      if (nm !== m) { this.setBlock(x, y, z, S(b, nm)); m = nm; }
    }
    const source = m === 0, falling = (m & 8) !== 0;
    // flow down
    if (y > -64) {
      const below = this.getBlock(x, y - 1, z), bb = id(below);
      if (!water && bb === B.water) { this.setBlock(x, y - 1, z, S(B.stone)); return; }
      if (this.canFlowInto(below, b)) {
        if (below !== S(b, 8)) this.replaceWithFluid(x, y - 1, z, below, S(b, 8));
        if (!source) return;
      }
    }
    // spread sideways
    const nl = falling ? drop : (m & 7) + drop;
    if (nl > 7) return;
    // the classic rules: only toward the nearest drop(s) within the slope distance
    const reach = water || this.dim === 'cinder' ? 4 : 2;
    const dist = [-1, -1, -1, -1]; // -1: can't flow that way
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const [dx, dz] = H4[i];
      if (!this.canFlowInto(this.getBlock(x + dx, y, z + dz), b)) continue;
      dist[i] = this.fluidHole(x + dx, y, z + dz, b) ? 0 : this.slopeDistance(x + dx, y, z + dz, 1, i, b, reach);
      if (dist[i] < best) best = dist[i];
    }
    for (let i = 0; i < 4; i++) {
      if (dist[i] < 0 || dist[i] !== best) continue;
      const [dx, dz] = H4[i];
      const n = this.getBlock(x + dx, y, z + dz);
      if (!this.canFlowInto(n, b)) continue;
      if (id(n) === b) { const om = meta(n); if (!(om & 8) && (om & 7) <= nl) continue; if (om & 8) continue; }
      this.replaceWithFluid(x + dx, y, z + dz, n, S(b, nl));
    }
  }
  fluidHole(x, y, z, b) { // can the fluid fall down from this cell?
    if (y <= -64) return false;
    const below = this.getBlock(x, y - 1, z);
    return id(below) === b || this.canFlowInto(below, b);
  }
  slopeDistance(x, y, z, depth, from, b, reach) { // the classic rules; `from` = direction index we came along
    let best = 1000;
    const back = from ^ 1; // H4 pairs: E/W, S/N
    for (let i = 0; i < 4; i++) {
      if (i === back) continue;
      const [dx, dz] = H4[i], nx = x + dx, nz = z + dz;
      if (!this.canFlowInto(this.getBlock(nx, y, nz), b)) continue;
      if (this.fluidHole(nx, y, nz, b)) return depth;
      if (depth < reach) {
        const d = this.slopeDistance(nx, y, nz, depth + 1, i, b, reach);
        if (d < best) best = d;
      }
    }
    return best;
  }
  replaceWithFluid(x, y, z, old, s) {
    const ob = id(old);
    if (ob && !VF.FLUID[ob]) {
      if (id(s) === B.water) this.breakBlock(x, y, z, null, { quiet: true });
      else this.setBlock(x, y, z, 0, { quiet: true });
    }
    this.setBlock(x, y, z, s);
  }

  // --- leaves
  scanLeaves(x, y, z, r) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
      const s = this.getBlock(x + dx, y + dy, z + dz);
      if (VF.LEAVES[id(s)] && (meta(s) & VF.Trees.NATURAL_LEAF)) this.schedule(x + dx, y + dy, z + dz, 10 + this.rng.nextInt(50));
    }
  }
  leafConnected(x, y, z) { // BFS through leaves (max distance 6) looking for a log
    const seen = new Set([0]), q = [[x, y, z, 0]];
    for (let h = 0; h < q.length; h++) {
      const [cx, cy, cz, d] = q[h];
      for (const [dx, dy, dz] of N6) {
        const nx = cx + dx, ny = cy + dy, nz = cz + dz;
        const k = ((nx - x + 8) | ((ny - y + 8) << 5) | ((nz - z + 8) << 10));
        if (seen.has(k)) continue;
        seen.add(k);
        const b = id(this.getBlock(nx, ny, nz));
        if (isLog(b)) return true;
        if (VF.LEAVES[b] && d + 1 < 6) q.push([nx, ny, nz, d + 1]);
      }
    }
    return false;
  }

  // --- random ticks (3 per 16^3 section per tick, like the classic default randomTickSpeed)
  randomTicks() {
    const [pcx, pcz] = this.center, R = Math.min(this.renderDist, 8), r = this.rng;
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
      const c = this.chunks.get(key(pcx + dx, pcz + dz));
      if (!c || c.state < 2) continue;
      let top = 0; // highest section with anything worth ticking
      for (let i = 0; i < 256; i++) if (c.hmWater[i] > top) top = c.hmWater[i];
      const smax = Math.min(23, (top + 64) >> 4);
      for (let sy = 0; sy <= smax; sy++) for (let k = 0; k < 3; k++) {
        const v = r.nextU32(), i = ((sy << 12) | (v & 4095));
        const s = c.blocks[i], b = s & 1023;
        if (!RT[b]) continue;
        this.randomTick(c.cx * 16 + (i & 15), (i >> 8) - 64, c.cz * 16 + ((i >> 4) & 15), s);
      }
    }
  }
  lightAt(x, y, z, noSky) { // approximate block light for growth checks: sky (daytime) or nearby light sources
    let l = (!noSky && y >= this.topY(x, z) && VF.isNight && !VF.isNight(this.time)) ? 15 : 0;
    if (l >= 15) return l;
    const c = this.chunkAt(x, z);
    if (c) for (const [i, L] of c.lights) {
      const [lx, ly, lz] = this.posOf(c, i);
      const v = L - Math.abs(lx - x) - Math.abs(ly - y) - Math.abs(lz - z);
      if (v > l) l = v;
    }
    return l;
  }
  randomTick(x, y, z, s) {
    const b = id(s), m = meta(s), r = this.rng, def = BL[b];
    const above = id(this.getBlock(x, y + 1, z));
    if (b === B.grass_block || b === B.dusk_grass) { // dusk grass (the Sere) spreads onto sere soil the same way
      const soil = b === B.grass_block ? B.dirt : B.sere_soil;
      if (VF.OPAQUE[above] || VF.FLUID[above]) { this.setBlock(x, y, z, S(soil)); return; }
      for (let k = 0; k < 4; k++) {
        const nx = x + r.range(-1, 1), ny = y + r.range(-3, 1), nz = z + r.range(-1, 1);
        if (this.getBlock(nx, ny, nz) !== soil) continue;
        const a = id(this.getBlock(nx, ny + 1, nz));
        if (!VF.OPAQUE[a] && !VF.FLUID[a] && this.lightAt(nx, ny + 1, nz) >= 9) this.setBlock(nx, ny, nz, S(b));
      }
    } else if (def.wart) { // the classic rules: 10% per random tick, no light needed
      if ((m & 3) < 3 && r.chance(0.1)) this.setBlock(x, y, z, S(b, (m & 3) + 1));
    } else if (def.fungus) { // house rule (no bone meal): a fungus on its own sporeturf slowly grows into a huge fungus
      const below = BL[id(this.getBlock(x, y - 1, z))];
      if (below.sporeturf === def.fungus && r.chance(1 / 30) && VF.CinderGen) VF.CinderGen.hugeFungus(this.A, r, x, y, z, def.fungus, true);
    } else if (def.crop) {
      if ((m & 7) < 7 && this.lightAt(x, y, z) >= 9) {
        const wet = meta(this.getBlock(x, y - 1, z)) > 0;
        if (r.chance(wet ? 1 / 3 : 1 / 6)) this.setBlock(x, y, z, S(b, (m & 7) + 1));
      }
    } else if (def.sapling) {
      if (this.lightAt(x, y + 1, z) >= 9 && r.chance(1 / 7)) {
        if (!(m & 8)) this.setBlock(x, y, z, S(b, 8), { quiet: true });
        else VF.Trees.growSapling(def.sereSapling && VF.Sere ? VF.Sere.access(this.A) : this.A, r, x, y, z, def.sapling); // a Sere sapling grows a Sere tree
      }
    } else if (b === B.sugar_cane || b === B.cactus) {
      if (above !== 0) return;
      let h = 1; while (h < 3 && id(this.getBlock(x, y - h, z)) === b) h++;
      if (h >= 3) return;
      if ((m & 15) >= 15) {
        this.setBlock(x, y, z, S(b, 0), { quiet: true });
        if (this.supported(x, y + 1, z, S(b))) this.setBlock(x, y + 1, z, S(b));
        else if (b === B.cactus) this.breakBlock(x, y, z, null);
      } else this.setBlock(x, y, z, S(b, m + 1), { quiet: true });
    } else if (b === B.farmland) {
      let wet = false;
      for (let dx = -4; dx <= 4 && !wet; dx++) for (let dz = -4; dz <= 4 && !wet; dz++) for (let dy = 0; dy <= 1; dy++)
        if (id(this.getBlock(x + dx, y + dy, z + dz)) === B.water) { wet = true; break; }
      if (wet) { if (m !== 7) this.setBlock(x, y, z, S(b, 7), { quiet: true }); }
      else if (m > 0) this.setBlock(x, y, z, S(b, m - 1), { quiet: true });
      else if (!BL[above].crop) this.setBlock(x, y, z, S(B.dirt));
    } else if (b === B.ice) {
      if (this.lightAt(x, y, z, true) > 11) this.setBlock(x, y, z, S(B.water));
    } else if (b === B.lava) this.lavaTick(x, y, z);
  }

  // ---------------------------------------------------------------- block entities
  getBlockEntity(x, y, z) {
    const c = this.chunkAt(x, z);
    if (!c || c.state < 2) return null;
    const i = cidx(x, y, z);
    let be = c.blockEntities.get(i);
    if (be) return be;
    const b = id(c.blocks[i]);
    if (BL[b].interact === 'chest') { // chests and barrels
      be = { type: 'chest', items: new Array(27).fill(null) };
      const L = c.loot.get(i);
      if (L) { be.items = VF.rollLoot(L.table, L.seed); c.loot.delete(i); }
    } else if (BL[b].interact === 'furnace') { // furnace, smoker, blast furnace
      be = { type: 'furnace', items: [null, null, null], burn: 0, burnMax: 0, cook: 0 };
      this.furnaces.add(pk(x, y, z));
    } else return null;
    c.blockEntities.set(i, be);
    let ed = this.edits.get(c.key); if (!ed) this.edits.set(c.key, ed = new Map());
    ed.set(i, c.blocks[i]); // make sure the chest itself is persisted with its contents
    return be;
  }
  tickFurnace(x, y, z) {
    const c = this.chunkAt(x, z);
    if (!c || c.state < 2) return;
    const be = c.blockEntities.get(cidx(x, y, z));
    if (!be) { this.furnaces.delete(pk(x, y, z)); return; }
    const it = be.items, inp = it[0], fuel = it[1], out = it[2];
    const kind = BL[id(this.getBlock(x, y, z))].cook, speed = kind ? 2 : 1;
    const res = inp && VF.Recipes && VF.Recipes.smelt && VF.cookable(kind, inp.id) ? VF.Recipes.smelt(inp.id) : null;
    const canSmelt = !!res && (!out || (out.id === res.id && out.count + res.count <= VF.maxStack(out)));
    const wasLit = be.burn > 0;
    if (be.burn > 0) be.burn = Math.max(0, be.burn - speed); // fuel burns twice as fast in a smoker / blast furnace
    if (be.burn === 0 && canSmelt && fuel) {
      const f = VF.ITEMS[fuel.id].fuel || 0;
      if (f > 0) { be.burn = be.burnMax = f; if (--fuel.count <= 0) it[1] = null; }
    }
    if (be.burn > 0 && canSmelt) {
      if ((be.cook += speed) >= 200) {
        be.cook = 0;
        if (--inp.count <= 0) it[0] = null;
        if (out) out.count += res.count; else it[2] = { id: res.id, count: res.count, damage: 0 };
        if (VF.Ench) be.xp = (be.xp || 0) + VF.Ench.smeltXp(res.id) * res.count; // released when the output is taken
      }
    } else if (be.cook > 0) be.cook = Math.max(0, be.cook - 2);
    const lit = be.burn > 0;
    if (lit !== wasLit) {
      const s = this.getBlock(x, y, z);
      this.setBlock(x, y, z, lit ? (s | (4 << 10)) : (s & ~(4 << 10)), { quiet: true });
    }
  }

  // ---------------------------------------------------------------- raycast (DDA + shape test)
  // returns {x,y,z,state,face,nx,ny,nz,t,px,py,pz} or null. face: 0 +x,1 -x,2 +y,3 -y,4 +z,5 -z
  raycast(ox, oy, oz, dx, dy, dz, maxD, hitFluids) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tdx = dx ? Math.abs(1 / dx) : Infinity, tdy = dy ? Math.abs(1 / dy) : Infinity, tdz = dz ? Math.abs(1 / dz) : Infinity;
    let tx = dx ? (sx > 0 ? x + 1 - ox : ox - x) * tdx : Infinity;
    let ty = dy ? (sy > 0 ? y + 1 - oy : oy - y) * tdy : Infinity;
    let tz = dz ? (sz > 0 ? z + 1 - oz : oz - z) * tdz : Infinity;
    for (let n = 0; n < 256; n++) {
      const s = this.getBlock(x, y, z), b = id(s);
      if (b && (VF.SELECTABLE[b] || (hitFluids && VF.FLUID[b] && (meta(s) & 15) === 0))) {
        const boxes = VF.FLUID[b] ? [FULL] : shapes(this, x, y, z, s, true);
        let best = null;
        for (const bx of boxes) {
          const h = rayBox(ox - x, oy - y, oz - z, dx, dy, dz, bx);
          if (h && h[0] <= maxD && (!best || h[0] < best[0])) best = h;
        }
        if (best) {
          const f = best[1], N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][f];
          return { x, y, z, state: s, face: f, nx: N[0], ny: N[1], nz: N[2], t: best[0], px: ox + dx * best[0], py: oy + dy * best[0], pz: oz + dz * best[0] };
        }
      }
      const tmin = Math.min(tx, ty, tz);
      if (tmin > maxD) return null;
      if (tx === tmin) { x += sx; tx += tdx; } else if (ty === tmin) { y += sy; ty += tdy; } else { z += sz; tz += tdz; }
    }
    return null;
  }

  // ---------------------------------------------------------------- saving
  serialize(extra) {
    const o = { v: 2, seed: this.seed, name: this.name, time: this.time, ticks: this.ticks, weather: this.weather || null, dim: this.dim, portals: this.portals, serePortals: this.serePortals || null, fight: this.fight || null, edits: {}, be: {}, extra: extra || null, genV: 2, cityV: 2 };
    if (this.legacyChunks) o.legacy = this.legacyChunks; // chunks generated before the 2026-12-10 terrain update (wildgen.js)
    if (this.deliveries && this.deliveries.length) o.deliveries = this.deliveries; // items/XP from the Starreach's exit portal (starreach.js, main.js)
    if (this.oldCityChunks) o.oldCities = this.oldCityChunks; // Starreach chunks generated before the 2026-12-10 star city change (starreach.js)
    for (const [k, m] of this.edits) { const a = []; for (const [i, s] of m) a.push(i, s); o.edits[k] = a; }
    const addBE = (k, m) => { if (!m.size) return; const a = []; for (const [i, d] of m) a.push([i, d]); o.be[k] = a; };
    for (const [k, m] of this.savedBE) addBE(k, m);
    for (const c of this.chunks.values()) if (c.state >= 2) addBE(c.key, c.blockEntities);
    return JSON.stringify(o);
  }
  static deserialize(json) {
    const o = typeof json === 'string' ? JSON.parse(json) : json;
    const w = new World(o.seed, o.name, o.dim);
    if (o.portals) w.portals = o.portals;
    if (o.serePortals) w.serePortals = o.serePortals; // lit Sere portals (sere.js)
    if (o.fight) w.fight = o.fight; // the Starreach: dragon fight state (starreach.js)
    w.time = o.time || 0; w.ticks = o.ticks || 0;
    if (o.weather) w.weather = Object.assign({}, o.weather, { flash: 0 });
    // v1 saves stored block states as id | meta << 8 (8-bit ids); v2 uses id | meta << 10
    const conv = (o.v || 1) < 2 ? st => (st & 255) | ((st >>> 8) << 10) : st => st;
    for (const k in o.edits) { const a = o.edits[k], m = new Map(); for (let i = 0; i < a.length; i += 2) m.set(a[i], conv(a[i + 1])); w.edits.set(k, m); }
    for (const k in o.be) w.savedBE.set(k, new Map(o.be[k]));
    w.extra = o.extra;
    // Worlds saved before the 2026-12-10 terrain update (genV < 2) keep the old generation in every chunk that had already
    // been generated: those with edits plus every chunk the mob spawner had seen (Entities.serialize animalChunks).
    if (o.legacy) w.legacyChunks = o.legacy;
    else if ((o.genV || 1) < 2) {
      const set = new Set(Object.keys(o.edits || {}));
      for (const k of (o.extra && o.extra.ents && o.extra.ents.animalChunks) || []) set.add(k);
      w.legacyChunks = [...set];
    }
    if (w.legacyChunks && w.gen) w.gen.legacy = new Set(w.legacyChunks);
    // Starreach saves from before the 2026-12-10 star city change (no cityV): cities touching chunks generated then keep the old
    // rules (starreach.js STARREACH_TYPES), so explored cities don't change shape when their chunks regenerate
    if (o.deliveries) w.deliveries = o.deliveries;
    if (o.oldCities) w.oldCityChunks = o.oldCities;
    else if (o.dim === 'starreach' && !o.cityV) {
      const set = new Set(Object.keys(o.edits || {}));
      for (const k of (o.extra && o.extra.ents && o.extra.ents.animalChunks) || []) set.add(k);
      w.oldCityChunks = [...set];
    }
    if (w.oldCityChunks && w.gen) w.gen.oldCities = new Set(w.oldCityChunks);
    return w;
  }
  save(extra) {
    if (typeof localStorage === 'undefined') return false;
    try { localStorage.setItem('vf_world_' + this.name, this.serialize(extra)); return true; } catch (e) { console.warn('save failed', e); return false; }
  }
  static load(name) {
    if (typeof localStorage === 'undefined') return null;
    const j = localStorage.getItem('vf_world_' + name);
    if (!j) return null;
    const w = World.deserialize(j);
    w.name = name; // the slot it was loaded from (a save converted by migrate.js keeps its old name inside)
    return w;
  }
  static list() {
    if (typeof localStorage === 'undefined') return [];
    const out = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('vf_world_') && !k.includes('@')) out.push(k.slice(9)); }
    return out;
  }
  static remove(name) { if (typeof localStorage !== 'undefined') { localStorage.removeItem('vf_world_' + name); localStorage.removeItem('vf_world_' + name + '@cinder'); localStorage.removeItem('vf_world_' + name + '@starreach'); localStorage.removeItem('vf_world_' + name + '@sere'); } }
}

// blocks that react to random ticks
const RT = new Uint8Array(1024);
for (const b of BL) if (b.crop || b.sapling || b.fungus) RT[b.id] = 1;
for (const n of ['grass_block', 'dusk_grass', 'sugar_cane', 'cactus', 'farmland', 'ice', 'lava']) RT[B[n]] = 1;

// slab-method ray/box intersection in local coords -> [t, face] (only entering hits)
function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let tmin = -Infinity, tmax = Infinity, face = -1;
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let a = 0; a < 3; a++) {
    const lo = b[a], hi = b[a + 3];
    if (Math.abs(d[a]) < 1e-12) { if (o[a] < lo || o[a] > hi) return null; continue; }
    let t1 = (lo - o[a]) / d[a], t2 = (hi - o[a]) / d[a], f = a * 2 + 1; // entering through low side -> -axis face
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; f = a * 2; }
    if (t1 > tmin) { tmin = t1; face = f; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return [Math.max(0, tmin), face < 0 ? 2 : face];
}

VF.World = World; VF.GAMERULES = GAMERULES; VF.defaultRules = defaultRules;
VF.blockShapes = shapes;
VF.doorPanelSide = doorPanelSide; VF.bedOther = bedOther;
VF.rayBox = rayBox;
VF.IGNITE = IGNITE; VF.BURN = BURN;
})(globalThis.VF = globalThis.VF || {});
