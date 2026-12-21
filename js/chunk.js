// Voxel Frontier - chunk storage (16 x 384 x 16). Block state = id | meta<<8 in a Uint16Array.
(function (VF) {
'use strict';
const SIZE = 16 * 16 * 384;
const chunkKey = (cx, cz) => cx + ',' + cz;
const idx = (x, y, z) => ((y + 64) << 8) | (z << 4) | x;

class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz; this.key = chunkKey(cx, cz);
    this.blocks = new Uint16Array(SIZE);
    this.biomes = new Uint8Array(256);
    this.surf = new Int16Array(256);     // worldgen surface (top solid) per column
    this.hmOpaque = new Int16Array(256); // y+1 of highest opaque block (sky light)
    this.hmWater = new Int16Array(256);  // y+1 of highest opaque-or-water block
    this.state = 0;                      // 0 terrain, 1 decorated, 2 finalized / playable
    this.meshes = new Array(24).fill(null);
    this.dirty = new Uint8Array(24);
    this.meshed = false;
    this.blockEntities = new Map();      // idx -> data (chests, furnaces)
    this.loot = new Map();               // idx -> loot table name (unopened structure chests)
    this.lights = new Map();             // idx -> emitted light level
    this.structBoxes = [];               // structure piece boxes overlapping this chunk (vegetation exclusion)
  }
  get(x, y, z) { if (y < -64 || y > 319) return 0; return this.blocks[idx(x, y, z)]; }
  set(x, y, z, s) { if (y < -64 || y > 319) return; this.blocks[idx(x, y, z)] = s; }

  computeHeightmaps() {
    const b = this.blocks, OP = VF.SKYBLOCK;
    for (let c = 0; c < 256; c++) {
      let y = 319, ho = -64, hw = -64;
      for (; y >= -64; y--) {
        const id = b[((y + 64) << 8) | c] & 1023;
        if (id === 0) continue;
        if (hw === -64 && (OP[id] || VF.FLUID[id] || VF.LEAVES[id])) hw = y + 1;
        if (OP[id]) { ho = y + 1; break; }
      }
      if (hw === -64) hw = ho;
      this.hmOpaque[c] = ho; this.hmWater[c] = hw;
    }
  }
  updateHeightmapColumn(x, z) {
    const b = this.blocks, OP = VF.SKYBLOCK, c = (z << 4) | x;
    let ho = -64, hw = -64;
    for (let y = 319; y >= -64; y--) {
      const id = b[((y + 64) << 8) | c] & 1023;
      if (id === 0) continue;
      if (hw === -64 && (OP[id] || VF.FLUID[id] || VF.LEAVES[id])) hw = y + 1;
      if (OP[id]) { ho = y + 1; break; }
    }
    if (hw === -64) hw = ho;
    this.hmOpaque[c] = ho; this.hmWater[c] = hw;
  }
  // neighbours inside this chunk (x/z edges count as open / not the same block)
  nbs(i) { const x = i & 15, z = (i >> 4) & 15, out = [i + 256, i - 256]; if (x > 0) out.push(i - 1); if (x < 15) out.push(i + 1); if (z > 0) out.push(i - 16); if (z < 15) out.push(i + 16); return out; }
  clustered(i, id) { for (const j of this.nbs(i)) if (j >= 0 && j < SIZE && (this.blocks[j] & 1023) === id) return true; return false; }
  exposed(i) { const x = i & 15, z = (i >> 4) & 15; if (x === 0 || x === 15 || z === 0 || z === 15) return true; for (const j of this.nbs(i)) if (j >= 0 && j < SIZE && !VF.OPAQUE[this.blocks[j] & 1023]) return true; return false; }
  scanLights() {
    this.lights.clear();
    const b = this.blocks, L = VF.LIGHT, lava = VF.B.lava, glow = VF.B.lightstone, shroom = VF.B.glowcap;
    for (let i = 0; i < SIZE; i++) {
      const id = b[i] & 1023;
      if (!id || !L[id] || id === lava) continue;
      // big natural lightstone / glowcap clusters: keep only every third exposed block as a light source
      // (each source costs mesher time); a lone placed block always counts
      if ((id === glow || id === shroom) && this.clustered(i, id) && (!this.exposed(i) || ((i * 2654435761) >>> 0) % 3)) continue;
      this.lights.set(i, L[id]);
    }
  }
}

VF.Chunk = Chunk; VF.chunkKey = chunkKey; VF.chunkIdx = idx; VF.CHUNK_SIZE = SIZE;
})(globalThis.VF = globalThis.VF || {});
