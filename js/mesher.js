// Voxel Frontier - section mesher (16^3 sections, 18^3 padded copy), smooth light + ambient occlusion.
// Vertex: x,y,z (section-local), u,v, tint rgb, shade, sky light, block light  = 11 floats.
(function (VF) {
'use strict';
const P = new Uint16Array(18 * 18 * 18);     // padded block states
const SKY = new Uint8Array(18 * 18 * 18), BLK = new Uint8Array(18 * 18 * 18);
const HM = new Int16Array(22 * 22), HMAX = new Int16Array(18 * 18), HMIN = new Int16Array(18 * 18);
const pi = (x, y, z) => ((y + 1) * 18 + (z + 1)) * 18 + (x + 1); // local -1..16 -> padded index
const FLOATS = 11;

// face data: normal, corners (unit cube), order BL,BR,TR,TL seen from outside. 0 +x,1 -x,2 +y,3 -y,4 +z,5 -z
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.6 },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.6 },
  { n: [0, 1, 0], c: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], shade: 1.0 },
  { n: [0, -1, 0], c: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]], shade: 0.5 },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.8 },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.8 },
];
function faceUV(f, x, y, z) {
  switch (f) {
    case 0: return [1 - z, 1 - y]; case 1: return [z, 1 - y];
    case 2: return [x, z]; case 3: return [x, 1 - z];
    case 4: return [x, 1 - y]; default: return [1 - x, 1 - y];
  }
}
const AO = [0.5, 0.68, 0.84, 1.0];
const UVC = new Map();
function uvOf(name) { let u = UVC.get(name); if (!u) { u = VF.Textures.uv(name); UVC.set(name, u); } return u; }
const BIRCH = [0.5, 0.65, 0.33], SPRUCE = [0.38, 0.6, 0.38], WHITE = [1, 1, 1];

class Buf {
  constructor() { this.v = []; this.i = []; this.n = 0; }
  quad(verts) { // verts: 4 arrays of 11 floats
    for (const a of verts) for (let k = 0; k < FLOATS; k++) this.v.push(a[k]);
    const n = this.n; this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); this.n += 4;
  }
  out() { return this.n ? { v: new Float32Array(this.v), i: new Uint32Array(this.i) } : null; }
}

function meshSection(world, ch, sy) {
  const OP = VF.OPAQUE, BL = VF.BLOCKS, key = VF.chunkKey;
  const y0 = sy * 16 - 64, cx = ch.cx, cz = ch.cz, wx0 = cx * 16, wz0 = cz * 16;
  const nb = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) nb.push(world.chunks.get(key(cx + dx, cz + dz)));
  // ---- padded copy
  let any = false;
  for (let py = 0; py < 18; py++) {
    const y = y0 + py - 1;
    if (y < -64 || y > 319) { P.fill(0, py * 324, py * 324 + 324); continue; }
    const yb = (y + 64) << 8;
    for (let pz = 0; pz < 18; pz++) {
      const z = pz - 1, czi = z < 0 ? 0 : z > 15 ? 2 : 1, lz = (z + 16) & 15;
      for (let px = 0; px < 18; px++) {
        const x = px - 1, c = nb[czi * 3 + (x < 0 ? 0 : x > 15 ? 2 : 1)];
        const s = c ? c.blocks[yb | (lz << 4) | ((x + 16) & 15)] : 0;
        P[(py * 18 + pz) * 18 + px] = s;
        if (s && py && pz && px && py < 17 && pz < 17 && px < 17) any = true;
      }
    }
  }
  if (!any) return null;
  // ---- sky light (heightmap based: falloff below the surface, spreading 2 columns sideways)
  for (let hz = 0; hz < 22; hz++) for (let hx = 0; hx < 22; hx++) {
    const x = hx - 3, z = hz - 3, c = nb[(z < 0 ? 0 : z > 15 ? 2 : 1) * 3 + (x < 0 ? 0 : x > 15 ? 2 : 1)];
    HM[hz * 22 + hx] = c ? c.hmOpaque[(((z + 16) & 15) << 4) | ((x + 16) & 15)] : -64;
  }
  for (let pz = 0; pz < 18; pz++) for (let px = 0; px < 18; px++) {
    let mx = -64, mn = 400;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dz) > 2) continue;
      const h = HM[(pz + 2 + dz) * 22 + px + 2 + dx]; if (h > mx) mx = h; if (h < mn) mn = h;
    }
    HMAX[pz * 18 + px] = mx; HMIN[pz * 18 + px] = mn;
  }
  for (let py = 0; py < 18; py++) {
    const y = y0 + py - 1;
    for (let pz = 0; pz < 18; pz++) for (let px = 0; px < 18; px++) {
      const c2 = pz * 18 + px, i = (py * 18 + pz) * 18 + px;
      if (y >= HMAX[c2]) { SKY[i] = 15; continue; }
      if (y < HMIN[c2] - 5) { SKY[i] = 0; continue; }
      let best = 0;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const d = Math.abs(dx) + Math.abs(dz); if (d > 2) continue;
        const h = HM[(pz + 2 + dz) * 22 + px + 2 + dx];
        const v = 15 - 3 * d - (y < h ? 3 * (h - y) : 0);
        if (v > best) best = v;
      }
      SKY[i] = best;
    }
  }
  // ---- block light (distance falloff from light sources, no occlusion)
  BLK.fill(0);
  for (const c of nb) {
    if (!c || !c.lights.size) continue;
    for (const [li, L] of c.lights) {
      const lx = c.cx * 16 + (li & 15) - wx0, ly = (li >> 8) - 64 - y0, lz = c.cz * 16 + ((li >> 4) & 15) - wz0;
      const r = L - 1;
      if (lx < -1 - r || lx > 16 + r || lz < -1 - r || lz > 16 + r || ly < -1 - r || ly > 16 + r) continue;
      for (let y = Math.max(-1, ly - r); y <= Math.min(16, ly + r); y++) {
        const ry = r - Math.abs(y - ly);
        for (let z = Math.max(-1, lz - ry); z <= Math.min(16, lz + ry); z++) {
          const rz = ry - Math.abs(z - lz);
          for (let x = Math.max(-1, lx - rz); x <= Math.min(16, lx + rz); x++) {
            const v = L - Math.abs(x - lx) - Math.abs(y - ly) - Math.abs(z - lz), i = pi(x, y, z);
            if (v > BLK[i]) BLK[i] = v;
          }
        }
      }
    }
  }

  const solid = new Buf(), trans = new Buf();
  const vert = (x, y, z, u, v, t, shade, sky, blk) => [x, y, z, u, v, t[0], t[1], t[2], shade, sky, blk];

  // smooth light + AO for a cube-aligned face corner
  function cornerLight(bx, by, bz, f, c) {
    const F = FACES[f], n = F.n;
    const ox = bx + n[0], oy = by + n[1], oz = bz + n[2];
    // tangent directions for this corner
    const t = [];
    for (let a = 0; a < 3; a++) if (n[a] === 0) { const d = [0, 0, 0]; d[a] = c[a] ? 1 : -1; t.push(d); }
    const i0 = pi(ox, oy, oz), i1 = pi(ox + t[0][0], oy + t[0][1], oz + t[0][2]), i2 = pi(ox + t[1][0], oy + t[1][1], oz + t[1][2]);
    const i3 = pi(ox + t[0][0] + t[1][0], oy + t[0][1] + t[1][1], oz + t[0][2] + t[1][2]);
    const s1 = OP[P[i1] & 1023], s2 = OP[P[i2] & 1023], s3 = OP[P[i3] & 1023];
    const ao = (s1 && s2) ? 0 : 3 - s1 - s2 - s3;
    let sk = SKY[i0], bl = BLK[i0], cnt = 1;
    if (!s1) { sk += SKY[i1]; bl += BLK[i1]; cnt++; }
    if (!s2) { sk += SKY[i2]; bl += BLK[i2]; cnt++; }
    if (!s3 && !(s1 && s2)) { sk += SKY[i3]; bl += BLK[i3]; cnt++; }
    return [AO[ao], sk / cnt, bl / cnt];
  }

  for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const s = P[pi(x, y, z)], b = s & 1023;
    if (!b) continue;
    const def = BL[b], m = s >>> 10, model = def.model;
    if (model === 'none') continue;
    const biome = VF.BIOMES[ch.biomes[(z << 4) | x]];
    const tint = def.tintId === 1 ? biome.grassTint : def.tintId === 2 ? biome.foliageTint : def.tintId === 3 ? biome.waterTint :
      def.tintId === 4 ? BIRCH : def.tintId === 5 ? SPRUCE : WHITE;
    const buf = def.layerId === 2 ? trans : solid;
    const wy = y0 + y;

    if (model === 'cube') {
      for (let f = 0; f < 6; f++) {
        const n = FACES[f].n, ns = P[pi(x + n[0], y + n[1], z + n[2])], nbId = ns & 1023;
        if (OP[nbId] || (nbId === b && !def.opaque)) continue;
        const uv = uvOf(VF.faceTexName(def, f, m));
        const vs = FACES[f].c.map(c => {
          const [ao, sk, bl] = cornerLight(x, y, z, f, c);
          const [u, v] = faceUV(f, c[0], c[1], c[2]);
          return vert(x + c[0], y + c[1], z + c[2], uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, tint, FACES[f].shade * ao, sk, bl);
        });
        buf.quad(vs);
      }
    } else if (model === 'liquid') {
      const lvl = m & 7, fall = m & 8;
      const above = P[pi(x, y + 1, z)] & 1023;
      const h = above === b ? 1 : (lvl === 0 || fall) ? 0.875 : (8 - lvl) / 9;
      const uv = uvOf(def.tex.all);
      const lava = b === VF.B.lava;
      for (let f = 0; f < 6; f++) {
        const n = FACES[f].n, nbId = P[pi(x + n[0], y + n[1], z + n[2])] & 1023;
        if (nbId === b || (OP[nbId] && f !== 2)) continue;
        if (f === 2 && above === b) continue;
        const i0 = pi(x + n[0], y + n[1], z + n[2]);
        const sk = lava ? 15 : Math.max(SKY[i0], SKY[pi(x, y, z)]), bl = lava ? 15 : Math.max(BLK[i0], BLK[pi(x, y, z)]);
        const vs = FACES[f].c.map(c => {
          const cy = c[1] ? h : 0;
          const [u, v] = faceUV(f, c[0], cy, c[2]);
          return vert(x + c[0], y + cy, z + c[2], uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, tint, FACES[f].shade, sk, bl);
        });
        buf.quad(vs);
      }
    } else if (model === 'cross') {
      const tn = def.crop ? def.crop.tex[Math.min(7, m & 7)] : def.tex.all;
      const uv = uvOf(tn), sk = SKY[pi(x, y, z)], bl = BLK[pi(x, y, z)];
      const e = 0.146, H = 1;
      for (const [ax, az, bx, bz] of [[e, e, 1 - e, 1 - e], [e, 1 - e, 1 - e, e]]) {
        buf.quad([
          vert(x + ax, y, z + az, uv[0], uv[3], tint, 0.9, sk, bl),
          vert(x + bx, y, z + bz, uv[2], uv[3], tint, 0.9, sk, bl),
          vert(x + bx, y + H, z + bz, uv[2], uv[1], tint, 0.9, sk, bl),
          vert(x + ax, y + H, z + az, uv[0], uv[1], tint, 0.9, sk, bl),
        ]);
      }
    } else if (model === 'fire') {
      // two crossed planes plus four planes leaning in from the block edges (rendered full-bright)
      const uv = uvOf(def.tex.all), sk = 15, bl = 15, H = 1.4, e = 0.15, q = (ax, az, bx, bz, tx, tz, ux, uz) => buf.quad([
        vert(x + ax, y, z + az, uv[0], uv[3], tint, 1, sk, bl),
        vert(x + bx, y, z + bz, uv[2], uv[3], tint, 1, sk, bl),
        vert(x + ux, y + H, z + uz, uv[2], uv[1], tint, 1, sk, bl),
        vert(x + tx, y + H, z + tz, uv[0], uv[1], tint, 1, sk, bl)]);
      q(0, 0, 1, 1, 0, 0, 1, 1); q(0, 1, 1, 0, 0, 1, 1, 0);
      q(0, 0, 1, 0, 0, 0.5 - e, 1, 0.5 - e); q(0, 1, 1, 1, 0, 0.5 + e, 1, 0.5 + e);
      q(0, 0, 0, 1, 0.5 - e, 0, 0.5 - e, 1); q(1, 0, 1, 1, 0.5 + e, 0, 0.5 + e, 1);
    } else if (model === 'rail') {
      // one quad on the floor, turned to the rail's shape; ascending rails tilt up to the next block (classic shapes 0-9)
      const plain = def.rail === 'plain', sh = plain ? m & 15 : m & 7, on = !plain && (m & 8), curve = plain && sh >= 6;
      const uv = uvOf(curve ? def.tex.corner : on ? def.tex.on : def.tex.all), sk = SKY[pi(x, y, z)], bl = BLK[pi(x, y, z)], e = 1 / 16;
      const hgt = (cx, cz) => e + (sh === 2 ? cx : sh === 3 ? 1 - cx : sh === 4 ? 1 - cz : sh === 5 ? cz : 0);
      const tuv = (cx, cz) => sh === 1 || sh === 2 || sh === 3 ? [cz, cx] : sh === 7 ? [1 - cx, cz] : sh === 8 ? [1 - cx, 1 - cz] : sh === 9 ? [cx, 1 - cz] : [cx, cz];
      const vs = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([cx, cz]) => { const [u, v] = tuv(cx, cz);
        return vert(x + cx, y + hgt(cx, cz), z + cz, uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, tint, 1, sk, bl); });
      buf.quad(vs); buf.quad([vs[3], vs[2], vs[1], vs[0]]);
    } else {
      // generic box models (slabs, stairs, fences, panes, doors, torches, snow, carpets, chests, cactus, vines, ...)
      const wx = wx0 + x, wz = wz0 + z;
      const boxes = VF.blockShapes(world, wx, wy, wz, s, model !== 'cactus');
      const sk0 = SKY[pi(x, y, z)], bl0 = Math.max(BLK[pi(x, y, z)], def.light || 0);
      let texOverride = null;
      if (model === 'door') texOverride = (m & 8) ? def.tex.top : def.tex.bottom;
      for (const bx of boxes) {
        for (let f = 0; f < 6; f++) {
          const n = FACES[f].n, a = f >> 1, onEdge = (f & 1) ? bx[a] <= 0 : bx[a + 3] >= 1;
          let sk = sk0, bl = bl0;
          if (onEdge) {
            const nbId = P[pi(x + n[0], y + n[1], z + n[2])] & 1023;
            if (OP[nbId]) continue;
            if (def.cullSame && nbId === b) continue; // portal sheets: no faces between neighbours
            const i0 = pi(x + n[0], y + n[1], z + n[2]);
            sk = Math.max(sk, SKY[i0]); bl = Math.max(bl, BLK[i0]);
          }
          const uv = uvOf(bx[6] || texOverride || VF.faceTexName(def, f, m));
          const vs = FACES[f].c.map(c => {
            const px = c[0] ? bx[3] : bx[0], py = c[1] ? bx[4] : bx[1], pz = c[2] ? bx[5] : bx[2];
            const [u, v] = faceUV(f, px, py, pz);
            return vert(x + px, y + py, z + pz, uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, bx[7] || tint, FACES[f].shade, sk, bl); // [7]: a box's own tint (spark dust)
          });
          buf.quad(vs);
        }
      }
    }
  }
  return { solid: solid.out(), trans: trans.out() };
}

VF.meshSection = meshSection;
VF.MESH_FLOATS = FLOATS;
})(globalThis.VF = globalThis.VF || {});
