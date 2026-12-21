// Voxel Frontier - Frontier generator.
// Pipeline per chunk (mirrors the classic generator in spirit):
//   1. terrain: climate noises (continentalness, erosion, weirdness/peaks-valleys, temperature, humidity)
//      -> height spline + 3D overhang noise in mountains -> stone/darkslate/bedrock/water
//   2. carvers: cheese caves, spaghetti tunnels, noodle caves, lava below y=-55
//   3. surface rules per biome (grass/dirt, sand/sandstone, terracotta bands, snow, stone cliffs...)
//   4. decoration (needs neighbours): ore blobs with 1.18 height distributions, stone blobs,
//      dungeons, structures, trees, plants
//   5. finalize: freeze water / snow layers
(function (VF) {
'use strict';
const B = VF.B, S = VF.state;
const { clamp, lerp, smoothstep } = VF;
const SEA = VF.SEA_LEVEL;

// continentalness -> height offset relative to sea level
const CONT = [[-1.2, -48], [-0.6, -36], [-0.42, -26], [-0.25, -15], [-0.16, -7], [-0.1, -2], [-0.05, 1.5], [0.05, 3], [0.2, 6], [0.45, 12], [1.2, 24]];
function spline(pts, v) {
  if (v <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (v < pts[i][0]) {
    const t = (v - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
    return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
  }
  return pts[pts.length - 1][1];
}

const STONEISH = new Uint8Array(1024);
for (const n of ['stone', 'darkslate', 'granite', 'diorite', 'andesite', 'tuff']) STONEISH[B[n]] = 1;

// Ore placement table (classic values: count per chunk, vein size, height distribution)
const ORES = [
  { ore: 'coal', size: 17, count: 30, dist: ['uni', 136, 320] },
  { ore: 'coal', size: 17, count: 20, dist: ['tri', 0, 192] },
  { ore: 'iron', size: 9, count: 90, dist: ['tri', 80, 384] },
  { ore: 'iron', size: 9, count: 10, dist: ['tri', -24, 56] },
  { ore: 'iron', size: 4, count: 10, dist: ['uni', -64, 72] },
  { ore: 'copper', size: 10, count: 16, dist: ['tri', -16, 112] },
  { ore: 'gold', size: 9, count: 4, dist: ['tri', -64, 32] },
  { ore: 'gold', size: 9, count: 50, dist: ['uni', 32, 256], biome: 'badlands' },
  { ore: 'spark', size: 8, count: 4, dist: ['uni', -64, 15] },
  { ore: 'spark', size: 8, count: 8, dist: ['tri', -96, -32] },
  { ore: 'diamond', size: 4, count: 7, dist: ['tri', -144, 16] },
  { ore: 'diamond', size: 12, count: 1, chance: 1 / 9, dist: ['tri', -144, 16] },
  { ore: 'lapis', size: 7, count: 2, dist: ['tri', -32, 32] },
  { ore: 'lapis', size: 7, count: 4, dist: ['uni', -64, 64] },
  { ore: 'emerald', size: 3, count: 100, dist: ['tri', -16, 480], mountainOnly: true },
];
const BLOBS = [
  { block: 'dirt', size: 33, count: 7, dist: ['uni', 0, 160] },
  { block: 'gravel', size: 33, count: 14, dist: ['uni', -64, 320] },
  { block: 'granite', size: 64, count: 2, dist: ['uni', 0, 60] },
  { block: 'diorite', size: 64, count: 2, dist: ['uni', 0, 60] },
  { block: 'andesite', size: 64, count: 2, dist: ['uni', 0, 60] },
  { block: 'granite', size: 64, count: 1, chance: 1 / 6, dist: ['uni', 64, 128] },
  { block: 'diorite', size: 64, count: 1, chance: 1 / 6, dist: ['uni', 64, 128] },
  { block: 'andesite', size: 64, count: 1, chance: 1 / 6, dist: ['uni', 64, 128] },
  { block: 'tuff', size: 64, count: 2, dist: ['uni', -64, 0] },
];

function fastHash(seed, x, y, z) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + seed | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 255;
}
function tri3(arr, base, fx, fy, fz) {
  const a = arr[base] + (arr[base + 1] - arr[base]) * fx, b = arr[base + 5] + (arr[base + 6] - arr[base + 5]) * fx;
  const c = arr[base + 25] + (arr[base + 26] - arr[base + 25]) * fx, d = arr[base + 30] + (arr[base + 31] - arr[base + 30]) * fx;
  const ab = a + (b - a) * fz, cd = c + (d - c) * fz;
  return ab + (cd - ab) * fy;
}

class WorldGen {
  constructor(seed) {
    this.seed = seed >>> 0;
    const N = s => new VF.Noise(VF.hash2(this.seed, s, 7777));
    this.nCont = N(1); this.nEros = N(2); this.nWeird = N(3); this.nTemp = N(4); this.nHum = N(5);
    this.nHill = N(6); this.nRiver = N(7); this.n3d = N(8); this.nWarp = N(9); this.nRidge = N(10);
    this.nCheese = N(11); this.nSpagA = N(12); this.nSpagB = N(13); this.nNoodA = N(14); this.nNoodB = N(15);
    this.nSurf = N(16); this.nBand = N(17); this.nPatch = N(18); this.nSwamp = N(19); this.nSnow = N(20); this.nWarp2 = N(21);
    this.nEnt = N(22); this.nEntMask = N(23); this.nRav = N(24); this.nRavMask = N(25); this.nRavDepth = N(26); // cave entrances and ravines
    // badlands terracotta band pattern
    const r = new VF.Random(this.seed ^ 0xbadba11d);
    const bandCols = ['terracotta', 'orange_terracotta', 'yellow_terracotta', 'brown_terracotta', 'red_terracotta', 'white_terracotta', 'light_gray_terracotta'];
    this.bands = [];
    for (let i = 0; i < 64; i++) this.bands.push(B[r.chance(0.45) ? 'terracotta' : r.pick(bandCols)]);
    this._col = {};
    this.colCache = new Map();
  }

  // ------------------------------------------------------------ climate / column
  // raw climate sample (expensive); terrain samples it on a 4x4 grid and interpolates, like the classic version
  columnRaw(x, z, o) {
    const wx = x + this.nWarp.fbm2(x / 350, z / 350, 2) * 55, wz = z + this.nWarp2.fbm2(x / 350, z / 350, 2) * 55;
    const c = clamp(this.nCont.fbm2(wx / 1500, wz / 1500, 6) * 2.1 + 0.1, -1.2, 1.2);
    const e = clamp(this.nEros.fbm2(wx / 1000, wz / 1000, 5) * 2.0, -1, 1);
    const w = clamp(this.nWeird.fbm2(wx / 600, wz / 600, 4) * 2.0, -1, 1);
    const t = clamp(this.nTemp.fbm2(x / 2600, z / 2600, 4) * 1.55, -1, 1);
    const hu = clamp(this.nHum.fbm2(x / 2200, z / 2200, 4) * 1.6, -1, 1);
    const pv = 1 - Math.abs(3 * Math.abs(w) - 2);
    const eN = (e + 1) / 2;
    const base = spline(CONT, c);
    const inland = smoothstep(-0.1, 0.25, c);
    const hillAmp = 4 + 22 * (1 - eN) * (1 - eN);
    const hills = inland * (this.nHill.fbm2(x / 160, z / 160, 4) + 0.25) * hillAmp;
    const mf = inland * smoothstep(0.5, 0.12, eN) * smoothstep(-0.3, 0.6, pv);
    let mount = 0;
    if (mf > 0) {
      const ridge = 1 - Math.abs(this.nRidge.fbm2(x / 220, z / 220, 4));
      mount = mf * (50 + 120 * smoothstep(0.3, 1, pv)) * (0.6 + 0.5 * ridge);
    }
    let h = SEA + base + hills + mount;
    let swampF = 0;
    if (eN > 0.6 && t > -0.2 && t < 0.55 && hu > 0.12 && c < 0.3 && mount < 2) {
      swampF = smoothstep(0.6, 0.7, eN) * smoothstep(0.12, 0.22, hu);
      h = lerp(h, 62.4 + this.nSwamp.noise2(x / 18, z / 18) * 1.6, swampF);
    }
    let river = 0;
    const rOK = smoothstep(-0.2, -0.08, c);
    if (rOK > 0) {
      const rv = Math.abs(this.nRiver.fbm2(wx / 800, wz / 800, 4));
      const valley = (1 - smoothstep(0, 0.14, rv)) * rOK;
      if (valley > 0) {
        h = lerp(h, Math.min(h, 66 + mount * 0.35), valley * valley);
        const ch = (1 - smoothstep(0.016, 0.038, rv)) * rOK;
        h = lerp(h, 56.5, ch);
        river = ch;
      }
    }
    o.h = h; o.c = c; o.eN = eN; o.w = w; o.t = t; o.hu = hu; o.pv = pv; o.mount = mount; o.river = river; o.swampF = swampF;
    return o;
  }
  grid(gx, gz) { // cached raw sample at grid point (gx,gz)*4
    const k = (gx + 0x100000) * 0x200000 + (gz + 0x100000);
    let o = this.colCache.get(k);
    if (!o) {
      if (this.colCache.size > 60000) this.colCache.clear();
      o = this.columnRaw(gx * 4, gz * 4, {});
      this.colCache.set(k, o);
    }
    return o;
  }
  // interpolated column info at block (x,z)
  column(x, z, o) {
    o = o || {};
    const gx = Math.floor(x / 4), gz = Math.floor(z / 4), fx = (x - gx * 4) / 4, fz = (z - gz * 4) / 4;
    const a = this.grid(gx, gz), b = this.grid(gx + 1, gz), c = this.grid(gx, gz + 1), d = this.grid(gx + 1, gz + 1);
    const w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz;
    const L = k => a[k] * w00 + b[k] * w10 + c[k] * w01 + d[k] * w11;
    o.h = L('h'); o.c = L('c'); o.eN = L('eN'); o.w = L('w'); o.t = L('t'); o.hu = L('hu'); o.pv = L('pv');
    o.mount = L('mount'); o.river = L('river');
    o.swamp = L('swampF') > 0.5;
    o.amp3 = o.mount > 6 ? Math.min(28, o.mount * 0.2) : 0;
    o.biome = VF.pickBiome(o.c, o.eN, o.w, o.t, o.hu, o.h, o.river, o.mount, o.pv, o.swamp);
    return o;
  }
  biomeAt(x, z) { return this.column(x, z, this._col).biome; }
  // estimated top solid block y (exact where there is no 3D overhang noise, i.e. outside mountains)
  height(x, z) { return Math.ceil(this.column(x, z, this._col).h) - 1; }

  // ------------------------------------------------------------ terrain
  generateTerrain(chunk) {
    const x0 = chunk.cx * 16, z0 = chunk.cz * 16;
    const blocks = chunk.blocks;
    // padded 18x18 columns for slope detection
    const cols = new Array(324);
    let maxTop = SEA, any3d = false;
    for (let pz = 0; pz < 18; pz++) for (let px = 0; px < 18; px++) {
      const c = this.column(x0 + px - 1, z0 + pz - 1);
      cols[pz * 18 + px] = c;
      if (px > 0 && px < 17 && pz > 0 && pz < 17) {
        const top = Math.ceil(c.h + c.amp3) + 1;
        if (top > maxTop) maxTop = top;
        if (c.amp3 > 0) any3d = true;
      }
    }
    maxTop = Math.min(maxTop, VF.WORLD_MAX_Y);
    // coarse noise grids (4x4x4 cells), trilinearly interpolated
    const ny = ((maxTop + 64) >> 2) + 2;
    const G = 25 * ny;
    const gCheese = new Float32Array(G), gSA = new Float32Array(G), gSB = new Float32Array(G), gNA = new Float32Array(G), gNB = new Float32Array(G), gEnt = new Float32Array(G);
    const g3d = any3d ? new Float32Array(G) : null;
    for (let gy = 0; gy < ny; gy++) {
      const y = -64 + gy * 4;
      for (let gz = 0; gz < 5; gz++) for (let gx = 0; gx < 5; gx++) {
        const wx = x0 + gx * 4, wz = z0 + gz * 4, i = (gy * 5 + gz) * 5 + gx;
        gCheese[i] = this.nCheese.fbm3(wx / 80, y / 55, wz / 80, 2);
        gSA[i] = this.nSpagA.noise3(wx / 70, y / 42, wz / 70);
        gSB[i] = this.nSpagB.noise3(wx / 70, y / 42, wz / 70);
        gNA[i] = this.nNoodA.noise3(wx / 30, y / 26, wz / 30);
        gNB[i] = this.nNoodB.noise3(wx / 30, y / 26, wz / 30);
        gEnt[i] = this.nEnt.noise3(wx / 48, y / 30, wz / 48);
        if (g3d) g3d[i] = this.n3d.fbm3(wx / 50, y / 36, wz / 50, 2);
      }
    }
    const AIR = 0, STONE = B.stone, DEEP = B.darkslate, BED = B.bedrock, WATER = B.water, LAVA = B.lava;
    const seed = this.seed;
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const col = cols[(lz + 1) * 18 + lx + 1];
      const h = col.h, amp3 = col.amp3;
      const top = Math.min(VF.WORLD_MAX_Y, Math.ceil(h + amp3) + 1);
      const gx = lx >> 2, fx = (lx & 3) / 4, gz = lz >> 2, fz = (lz & 3) / 4;
      const wet = h < SEA + 1;
      chunk.biomes[lz * 16 + lx] = col.biome;
      // cave entrances: winding 3D tubes that break through the surface where the mask is high
      const wxc = x0 + lx, wzc = z0 + lz;
      const entMask = wet ? 0 : this.nEntMask.noise2(wxc / 160, wzc / 160);
      // ravines: narrow, deep cracks along the zero line of a 2D noise, open at the surface
      let ravW = 0, ravMid = 0, ravHalf = 1;
      if (!wet && this.nRavMask.noise2(wxc / 300, wzc / 300) > 0.15) {
        const rv = Math.abs(this.nRav.fbm2(wxc / 220, wzc / 220, 2));
        if (rv < 0.035) {
          const depth = 28 + (this.nRavDepth.noise2(wxc / 90, wzc / 90) + 1) * 14; // 28..56 blocks
          ravW = 0.035 - rv; ravMid = Math.floor(h) - depth * 0.4; ravHalf = depth * 0.6;
        }
      }
      const colIdx = (lz << 4) | lx;
      for (let y = -64; y <= Math.max(top, SEA - 1); y++) {
        const gy = (y + 64) >> 2, fy = ((y + 64) & 3) / 4;
        const base = (gy * 5 + gz) * 5 + gx;
        let solid;
        if (amp3 === 0) solid = y < h;
        else {
          const d = h - y;
          if (d > amp3) solid = true; else if (d < -amp3) solid = false;
          else solid = d + amp3 * tri3(g3d, base, fx, fy, fz) > 0;
        }
        let id;
        if (solid) {
          if (y === -64 || (y < -59 && fastHash(seed, x0 + lx, y, z0 + lz) < ((-59 - y) / 5) * 256)) id = BED;
          else {
            let carve = false;
            if (y > -60 && y < h - (wet ? 6 : 0)) {
              const ch = tri3(gCheese, base, fx, fy, fz);
              const thr = 0.46 + (y > 30 ? (y - 30) * 0.006 : 0);
              const below = h - y; // depth under the surface
              // big caverns: allowed up to 10 blocks under the surface, or right up to it where an entrance is
              if (ch > thr && (below > 10 || entMask > 0.15 && ch > thr + 0.05)) carve = true;
              else if (entMask > 0.05 && below < 40 && y > 0) {
                const e = tri3(gEnt, base, fx, fy, fz), r = 0.075 * Math.min(1, (entMask - 0.05) * 4);
                if (e * e < r * r) carve = true;
              }
              if (!carve && ravW > 0 && y > -50) {
                const t = (y - ravMid) / ravHalf;
                if (t * t < 1 && ravW > 0.035 * (1 - Math.sqrt(1 - t * t)) + 0.004) carve = true;
              }
              if (!carve) {
                const a = tri3(gSA, base, fx, fy, fz), b = tri3(gSB, base, fx, fy, fz);
                const rad = 0.0055 + (y < 0 ? 0.002 : 0);
                if (a * a + b * b < rad) carve = true;
                else if (y < h - 6 && y < 130) {
                  const na = tri3(gNA, base, fx, fy, fz), nb = tri3(gNB, base, fx, fy, fz);
                  if (na * na + nb * nb < 0.0014) carve = true;
                }
              }
            }
            if (carve) id = y <= -55 ? LAVA : AIR;
            else if (y < 0) id = DEEP;
            else if (y < 8 && fastHash(seed ^ 0x5eed, x0 + lx, y, z0 + lz) < ((8 - y) / 8) * 256) id = DEEP;
            else id = STONE;
          }
        } else id = y < SEA ? WATER : AIR;
        if (id) blocks[((y + 64) << 8) | colIdx] = id;
      }
    }
    this.surface(chunk, cols);
  }

  bandAt(x, y, z) {
    const off = Math.floor(this.nBand.noise2(x / 70, z / 70) * 3);
    return this.bands[((y + off) % 64 + 64) % 64];
  }

  surface(chunk, cols) {
    const x0 = chunk.cx * 16, z0 = chunk.cz * 16, blocks = chunk.blocks;
    const STONE = B.stone, WATER = B.water;
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const col = cols[(lz + 1) * 18 + lx + 1];
      const biome = VF.BIOMES[col.biome];
      const x = x0 + lx, z = z0 + lz;
      const ci = (lz << 4) | lx;
      // slope from neighbours
      const hN = cols[lz * 18 + lx + 1].h, hS = cols[(lz + 2) * 18 + lx + 1].h, hW = cols[(lz + 1) * 18 + lx].h, hE = cols[(lz + 1) * 18 + lx + 2].h;
      const slope = Math.max(Math.abs(hN - hS), Math.abs(hE - hW));
      const depthBase = 3 + Math.floor((this.nSurf.noise2(x / 9, z / 9) + 1) * 1.6);
      const patch = this.nPatch.noise2(x / 12, z / 12);
      const top = Math.min(VF.WORLD_MAX_Y, Math.ceil(col.h + col.amp3) + 1);
      const minY = Math.floor(col.h - col.amp3) - 12;
      let depth = -1, aboveWater = false, surfY = -64;
      for (let y = top; y >= minY && y > -64; y--) {
        const i = ((y + 64) << 8) | ci;
        const id = blocks[i];
        if (id === 0 || id === WATER || id === B.lava) { depth = -1; aboveWater = id === WATER; continue; }
        if (surfY === -64) surfY = y;
        depth++;
        if (id !== STONE) continue;
        let nb = 0;
        const underwater = aboveWater || y < SEA - 1;
        if (biome.badlands) {
          if (depth === 0 && y < 84 && !underwater) nb = B.red_sand;
          else if (depth < 12) nb = this.bandAt(x, y, z);
        } else if (underwater && depth < depthBase) {
          if (biome.ocean) nb = biome.floor === 'gravel' ? B.gravel : (depth === 0 && patch > 0.55 && y > 40 ? B.clay : B.sand);
          else if (biome.river) nb = patch > 0.2 ? B.gravel : B.sand;
          else if (biome.dry || biome.top === 'sand') nb = B.sand;
          else nb = depth === 0 ? (patch > 0.4 ? B.sand : patch < -0.5 ? B.gravel : B.dirt) : B.dirt;
        } else if (depth === 0) {
          const steep = slope > 4.5 && (biome.mountain || col.h > 95);
          if (steep) nb = 0;
          else if (biome.podzol) nb = patch > 0.25 ? B.podzol : patch < -0.45 ? B.coarse_dirt : B.grass_block;
          else if (biome.gravelPatches && patch > 0.45) nb = patch > 0.7 ? 0 : B.gravel;
          else if (biome.calcite && patch > 0.5) nb = B.calcite;
          else if (biome.name === 'frozen_peaks' && patch > 0.3) nb = B.packed_ice;
          else nb = B[biome.top] || 0;
          if (nb === B.grass_block && y > 180 + patch * 8) nb = 0; // bare rock high up
        } else if (depth < depthBase) {
          const steep = slope > 4.5 && (biome.mountain || col.h > 95);
          if (!steep) {
            if (biome.top === 'snow_block') nb = biome.name === 'frozen_peaks' && patch > 0.3 ? B.packed_ice : (depth < 2 ? B.snow_block : 0);
            else if (biome.filler === 'stone') nb = 0;
            else nb = B[biome.filler] || B.dirt;
          }
        } else if (depth < depthBase + 4 && biome.under) nb = B[biome.under];
        if (nb) blocks[i] = nb;
      }
      chunk.surf[ci] = surfY;
    }
  }

  // ------------------------------------------------------------ decoration
  // A = accessor that writes into this chunk and (not-yet-finalized) neighbours
  decorate(world, chunk, A) {
    const cx = chunk.cx, cz = chunk.cz, x0 = cx * 16, z0 = cz * 16;
    const rng = new VF.Random(VF.hash2(this.seed ^ 0xdec0, cx, cz));
    let maxSurf = -64;
    for (let i = 0; i < 256; i++) if (chunk.surf[i] > maxSurf) maxSurf = chunk.surf[i];
    const centerBiome = VF.BIOMES[chunk.biomes[8 * 16 + 8]];

    // --- stone blobs then ores
    for (const bl of BLOBS) {
      for (let k = 0; k < bl.count; k++) {
        if (bl.chance && !rng.chance(bl.chance)) { rng.next(); continue; }
        const y = this.sampleDist(rng, bl.dist);
        const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16);
        if (y > maxSurf) continue;
        const st = S(B[bl.block]);
        this.oreBlob(A, rng, x, y, z, bl.size, (s) => STONEISH[s & 1023] ? st : 0);
      }
    }
    for (const o of ORES) {
      if (o.biome && centerBiome.name !== o.biome) continue;
      if (o.mountainOnly && !centerBiome.mountain) continue;
      const normal = S(B[o.ore + '_ore']), deep = S(B['darkslate_' + o.ore + '_ore']);
      for (let k = 0; k < o.count; k++) {
        if (o.chance && !rng.chance(o.chance)) continue;
        const y = this.sampleDist(rng, o.dist);
        const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16);
        if (y > maxSurf || y < -64) continue;
        this.oreBlob(A, rng, x, y, z, o.size, (s) => {
          const id = s & 1023;
          if (id === B.darkslate || id === B.tuff) return deep;
          return STONEISH[id] ? normal : 0;
        });
      }
    }
    // --- dungeons
    for (let k = 0; k < 8; k++) {
      const x = x0 + 2 + rng.nextInt(12), z = z0 + 2 + rng.nextInt(12), y = rng.range(-58, Math.min(100, maxSurf - 10));
      this.tryDungeon(A, rng, x, y, z);
    }
    // --- structures
    if (VF.Structures) VF.Structures.generateInChunk(world, this, chunk, A);
    const blocked = (x, z) => VF.Structures ? VF.Structures.blocksVegetation(chunk, x, z) : false;

    // --- trees and plants
    const topAt = (x, z) => { // highest non-air block y at column (gen-time accurate)
      const lx = x - x0, lz = z - z0;
      let y = (lx >= 0 && lx < 16 && lz >= 0 && lz < 16) ? chunk.surf[(lz << 4) | lx] + 1 : this.height(x, z) + 2;
      y = Math.min(y + 2, VF.WORLD_MAX_Y);
      while (y > -64 && (A.get(x, y, z) & 1023) === 0) y--;
      return y;
    };
    const biomeOf = (lx, lz) => VF.BIOMES[chunk.biomes[(lz << 4) | lx]];
    const isSoil = id => id === B.grass_block || id === B.dirt || id === B.podzol || id === B.coarse_dirt || id === B.mycelium || id === B.mud || id === B.moss_block || id === B.ghost_moss_block; // (the last four only occur in wildgen.js biomes)

    // trees: attempts based on the biome at the chunk centre, individual biome check per position
    const tc = centerBiome.treeCount;
    const tries = Math.floor(tc) + (rng.next() < tc - Math.floor(tc) ? 1 : 0);
    for (let k = 0; k < tries; k++) {
      const lx = rng.nextInt(16), lz = rng.nextInt(16), x = x0 + lx, z = z0 + lz;
      const b = biomeOf(lx, lz);
      if (!b.trees.length) continue;
      if (blocked(x, z)) continue;
      const y = topAt(x, z);
      const g = A.get(x, y, z) & 1023;
      if (!isSoil(g) || (A.get(x, y + 1, z) & 1023) !== 0 && !VF.REPLACEABLE[A.get(x, y + 1, z) & 1023]) continue;
      if (y < SEA - 1) continue;
      const type = rng.weighted(b.trees)[0];
      VF.Trees.TREES[type](A, rng, x, y + 1, z);
    }

    const place = (x, y, z, st) => { if ((A.get(x, y, z) & 1023) === 0) A.set(x, y, z, st); };
    // grass / ferns
    for (let k = 0; k < centerBiome.grassCount; k++) {
      const lx = rng.nextInt(16), lz = rng.nextInt(16), x = x0 + lx, z = z0 + lz;
      if (blocked(x, z)) continue;
      const y = topAt(x, z);
      if ((A.get(x, y, z) & 1023) !== B.grass_block && (A.get(x, y, z) & 1023) !== B.podzol) continue;
      const b = biomeOf(lx, lz);
      place(x, y + 1, z, S(b.ferns && rng.chance(0.4) ? B.fern : B.short_grass));
    }
    // flowers (patches)
    if (centerBiome.flowers.length) {
      const fc = centerBiome.flowerCount;
      for (let k = 0; k < fc; k++) {
        const fl = S(B[rng.pick(centerBiome.flowers)]);
        const px = x0 + rng.nextInt(16), pz = z0 + rng.nextInt(16);
        for (let j = 0; j < 8; j++) {
          const x = px + rng.range(-3, 3), z = pz + rng.range(-3, 3);
          if (x < x0 || x >= x0 + 16 || z < z0 || z >= z0 + 16 || blocked(x, z)) continue;
          const y = topAt(x, z);
          if ((A.get(x, y, z) & 1023) === B.grass_block) place(x, y + 1, z, fl);
        }
      }
    }
    // sugar cane next to water
    for (let k = 0; k < (centerBiome.canes || 0) * 3; k++) {
      const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16);
      if (blocked(x, z)) continue;
      const y = topAt(x, z);
      const g = A.get(x, y, z) & 1023;
      if (g !== B.grass_block && g !== B.sand && g !== B.dirt) continue;
      let water = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if ((A.get(x + dx, y, z + dz) & 1023) === B.water) water = true;
      if (!water) continue;
      const hgt = rng.range(1, 3);
      for (let i = 1; i <= hgt; i++) place(x, y + i, z, S(B.sugar_cane));
    }
    // cactus & dead bushes
    for (let k = 0; k < Math.ceil((centerBiome.cactus || 0) * 2); k++) {
      if (rng.next() > (centerBiome.cactus || 0) / 2 + 0.1) continue;
      const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16);
      if (blocked(x, z)) continue;
      const y = topAt(x, z);
      if ((A.get(x, y, z) & 1023) !== B.sand && (A.get(x, y, z) & 1023) !== B.red_sand) continue;
      const hgt = rng.range(1, 3);
      for (let i = 1; i <= hgt; i++) {
        let free = true;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if ((A.get(x + dx, y + i, z + dz) & 1023) !== 0) free = false;
        if (!free || (A.get(x, y + i, z) & 1023) !== 0) break;
        A.set(x, y + i, z, S(B.cactus));
      }
    }
    for (let k = 0; k < (centerBiome.deadBush || 0); k++) {
      const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16);
      if (blocked(x, z)) continue;
      const y = topAt(x, z), g = A.get(x, y, z) & 1023;
      if (g === B.sand || g === B.red_sand || (g >= B.terracotta && g <= B.light_gray_terracotta)) place(x, y + 1, z, S(B.dead_bush));
    }
    // mushrooms
    for (let k = 0; k < (centerBiome.mushrooms || 0); k++) {
      if (!rng.chance(0.5)) continue;
      const m = S(rng.chance(0.5) ? B.brown_mushroom : B.red_mushroom);
      const px = x0 + rng.nextInt(16), pz = z0 + rng.nextInt(16);
      for (let j = 0; j < 5; j++) {
        const x = px + rng.range(-2, 2), z = pz + rng.range(-2, 2);
        if (x < x0 || x >= x0 + 16 || z < z0 || z >= z0 + 16 || blocked(x, z)) continue;
        const y = topAt(x, z); if (isSoil(A.get(x, y, z) & 1023)) place(x, y + 1, z, m);
      }
    }
    // pumpkins / melons
    if ((centerBiome.pumpkins && rng.chance(1 / 32)) || (centerBiome.melons && rng.chance(1 / 6))) {
      const st = S(centerBiome.melons ? B.melon : B.pumpkin);
      const px = x0 + rng.nextInt(16), pz = z0 + rng.nextInt(16);
      for (let j = 0; j < 8; j++) {
        const x = px + rng.range(-3, 3), z = pz + rng.range(-3, 3);
        if (x < x0 || x >= x0 + 16 || z < z0 || z >= z0 + 16 || blocked(x, z)) continue;
        const y = topAt(x, z); if ((A.get(x, y, z) & 1023) === B.grass_block) place(x, y + 1, z, st);
      }
    }
    // lily pads
    if (centerBiome.lilies) for (let k = 0; k < 4; k++) {
      const x = x0 + rng.nextInt(16), z = z0 + rng.nextInt(16);
      if ((A.get(x, SEA - 1, z) & 1023) === B.water && (A.get(x, SEA, z) & 1023) === 0) A.set(x, SEA, z, S(B.lily_pad));
    }
  }

  sampleDist(rng, d) {
    const [kind, a, b] = d;
    return kind === 'tri' ? rng.triangle(a, b) : rng.range(a, b - 1);
  }

  // classic-style ore vein: spheres along a short random line segment
  oreBlob(A, rng, x, y, z, size, replace) {
    const ang = rng.next() * Math.PI, f = size / 8;
    const x1 = x + 0.5 + Math.sin(ang) * f, x2 = x + 0.5 - Math.sin(ang) * f;
    const z1 = z + 0.5 + Math.cos(ang) * f, z2 = z + 0.5 - Math.cos(ang) * f;
    const y1 = y + rng.range(0, 2) - 2 + 0.5, y2 = y + rng.range(0, 2) - 2 + 0.5;
    for (let i = 0; i < size; i++) {
      const t = i / size;
      const cx = x1 + (x2 - x1) * t, cy = y1 + (y2 - y1) * t, cz = z1 + (z2 - z1) * t;
      const r = ((Math.sin(Math.PI * t) + 1) * rng.next() * size / 16 + 1) / 2;
      const ax = Math.floor(cx - r), bx = Math.floor(cx + r), ay = Math.floor(cy - r), by = Math.floor(cy + r), az = Math.floor(cz - r), bz = Math.floor(cz + r);
      for (let bxx = ax; bxx <= bx; bxx++) {
        const dx = (bxx + 0.5 - cx) / r; if (dx * dx >= 1) continue;
        for (let byy = ay; byy <= by; byy++) {
          if (byy < -64 || byy > VF.WORLD_MAX_Y) continue;
          const dy = (byy + 0.5 - cy) / r; if (dx * dx + dy * dy >= 1) continue;
          for (let bzz = az; bzz <= bz; bzz++) {
            const dz = (bzz + 0.5 - cz) / r; if (dx * dx + dy * dy + dz * dz >= 1) continue;
            const cur = A.get(bxx, byy, bzz);
            const n = replace(cur);
            if (n) A.set(bxx, byy, bzz, n);
          }
        }
      }
    }
  }

  tryDungeon(A, rng, x, y, z) {
    const rx = rng.range(2, 3), rz = rng.range(2, 3), H = 3;
    let holes = 0;
    for (let dx = -rx - 1; dx <= rx + 1; dx++) for (let dz = -rz - 1; dz <= rz + 1; dz++) for (let dy = -1; dy <= H + 1; dy++) {
      const s = A.get(x + dx, y + dy, z + dz) & 1023;
      const solid = VF.SOLID[s] && s !== B.water;
      if ((dy === -1 || dy === H + 1) && !solid) return false;
      if (s === B.water || s === B.lava) return false;
      if ((Math.abs(dx) === rx + 1 || Math.abs(dz) === rz + 1) && dy === 0 && s === 0 && (A.get(x + dx, y + 1, z + dz) & 1023) === 0) holes++;
    }
    if (holes < 1 || holes > 5) return false;
    for (let dx = -rx - 1; dx <= rx + 1; dx++) for (let dz = -rz - 1; dz <= rz + 1; dz++) for (let dy = H + 1; dy >= -1; dy--) {
      const wall = Math.abs(dx) === rx + 1 || Math.abs(dz) === rz + 1 || dy === -1 || dy === H + 1;
      const px = x + dx, py = y + dy, pz = z + dz;
      if (!wall) { A.set(px, py, pz, 0); continue; }
      const cur = A.get(px, py, pz) & 1023;
      if (dy === -1) A.set(px, py, pz, S(rng.chance(0.75) ? B.mossy_cobblestone : B.cobblestone));
      else if (cur !== 0 && VF.SOLID[cur]) A.set(px, py, pz, S(B.cobblestone));
    }
    A.set(x, y, z, S(B.spawner));
    let chests = 0;
    for (let t = 0; t < 6 && chests < 2; t++) {
      const cx = x + rng.range(-rx, rx), cz = z + rng.range(-rz, rz);
      if (cx === x && cz === z) continue;
      let walls = 0, facing = 0;
      for (const [dx, dz, f] of [[0, -1, 2], [1, 0, 3], [0, 1, 0], [-1, 0, 1]]) if (VF.SOLID[A.get(cx + dx, y, cz + dz) & 1023]) { walls++; facing = f; }
      if (walls !== 1 || (A.get(cx, y, cz) & 1023) !== 0) continue;
      A.set(cx, y, cz, S(B.chest, facing));
      if (A.setLoot) A.setLoot(cx, y, cz, 'dungeon');
      chests++;
    }
    return true;
  }

  // ------------------------------------------------------------ finalize (snow & ice)
  finalize(chunk) {
    const x0 = chunk.cx * 16, z0 = chunk.cz * 16;
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const ci = (lz << 4) | lx;
      const biome = VF.BIOMES[chunk.biomes[ci]];
      let y = Math.min(VF.WORLD_MAX_Y - 1, chunk.surf[ci] + 40);
      while (y > -64 && chunk.blocks[((y + 64) << 8) | ci] === 0) y--;
      const top = chunk.blocks[((y + 64) << 8) | ci];
      const id = top & 1023;
      const snowLine = 172 + this.nSnow.noise2((x0 + lx) / 40, (z0 + lz) / 40) * 8;
      const cold = biome.snow || (y > snowLine && biome.name !== 'stony_peaks' && !biome.dry);
      if (!cold) continue;
      if (id === B.water) {
        if (y === SEA - 1 && (biome.snow || biome.freezeWater)) chunk.blocks[((y + 64) << 8) | ci] = B.ice;
        continue;
      }
      if (y >= VF.WORLD_MAX_Y) continue;
      if ((VF.OPAQUE[id] || VF.LEAVES[id]) && id !== B.ice && id !== B.packed_ice) chunk.blocks[((y + 65) << 8) | ci] = B.snow;
      else if (VF.BLOCKS[id].model === 'cross' && VF.REPLACEABLE[id]) chunk.blocks[((y + 64) << 8) | ci] = B.snow;
    }
  }
}

VF.WorldGen = WorldGen;
})(globalThis.VF = globalThis.VF || {});
