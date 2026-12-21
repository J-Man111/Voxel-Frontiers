// Voxel Frontier - procedural texture atlas (16x16 tiles, 64x64 grid) + UI item icons.
// Pixels whose alpha is 200 are "tint markers": the shader multiplies them by the biome tint colour.
(function (VF) {
'use strict';

// 64x64 tiles (1024 px, room for 4096). It was 32x32 (1024 tiles) until 2026-12-10, when the tiles passed 1024 and every one
// after that drew nothing (blank icons, flat squares in the hand).
const TILE = 16, GRID = 64, SIZE = TILE * GRID;
const TINT_A = 200;
const names = [];
const index = {};
function reg(name) {
  if (index[name] === undefined) {
    if (names.length === GRID * GRID) console.error('texture atlas full (' + GRID * GRID + ' tiles): raise GRID in textures.js; dropping', name);
    index[name] = names.length; names.push(name);
  }
  return index[name];
}

// ------------------------------------------------------------------ painter
class P {
  constructor(data, tileIdx, seedName) {
    this.d = data; this.ox = (tileIdx % GRID) * TILE; this.oy = Math.floor(tileIdx / GRID) * TILE;
    this.r = new VF.Random(VF.hashString(seedName));
  }
  set(x, y, c, a = 255) {
    if (x < 0 || y < 0 || x >= 16 || y >= 16) return;
    const i = ((this.oy + y) * SIZE + this.ox + x) * 4;
    this.d[i] = clamp8(c[0]); this.d[i + 1] = clamp8(c[1]); this.d[i + 2] = clamp8(c[2]); this.d[i + 3] = a;
  }
  get(x, y) { const i = ((this.oy + y) * SIZE + this.ox + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]]; }
  alpha(x, y) { if (x < 0 || y < 0 || x >= 16 || y >= 16) return 0; return this.d[((this.oy + y) * SIZE + this.ox + x) * 4 + 3]; }
  fill(c, varAmt = 0.08, a = 255) { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) this.set(x, y, vary(c, this.r, varAmt), a); }
  clear() { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) this.set(x, y, [0, 0, 0], 0); }
  // tileable value noise in [0,1]
  vnoise(cells = 4) {
    const g = []; for (let i = 0; i < cells * cells; i++) g.push(this.r.next());
    const out = new Float32Array(256);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const fx = x / 16 * cells, fy = y / 16 * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const a = g[(y0 % cells) * cells + x0 % cells], b = g[(y0 % cells) * cells + (x0 + 1) % cells];
      const c = g[((y0 + 1) % cells) * cells + x0 % cells], d = g[((y0 + 1) % cells) * cells + (x0 + 1) % cells];
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      out[y * 16 + x] = (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
    }
    return out;
  }
  outline(col) { // add outline around opaque pixels (for item icons)
    const add = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (this.alpha(x, y)) continue;
      if (this.alpha(x - 1, y) > 0 || this.alpha(x + 1, y) > 0 || this.alpha(x, y - 1) > 0 || this.alpha(x, y + 1) > 0) add.push([x, y]);
    }
    for (const [x, y] of add) this.set(x, y, col);
  }
}
const clamp8 = v => v < 0 ? 0 : v > 255 ? 255 : v | 0;
function vary(c, r, amt) { const f = 1 + (r.next() - 0.5) * 2 * amt; return [c[0] * f, c[1] * f, c[2] * f]; }
const mul = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ------------------------------------------------------------------ generators
const G = {};
// A recurve bow (item icons and the bow mobs hold). pull 0 = at rest, 1..3 = the draw stages (string pulled back to a point,
// an arrow nocked). held: tips at the left and right, string at the top (the flat part in a mob's hand: the tile's up is
// the arm's length, so with the arm raised the bow stands upright, string toward the archer); else along the anti-diagonal
// (the inventory icon: tips at bottom left and top right, the back of the bow toward the top left, the string bottom right).
function bowIcon(pull, held) {
  const vertical = held;
  return p => {
    p.clear();
    const r2 = Math.SQRT1_2, A = held ? [1, 0] : [r2, -r2], N = held ? [0, -1] : [r2, r2]; // along the bow / toward the string
    const L = vertical ? 7 : 8.2, BUL = vertical ? 3.6 : 3.3;   // half length, bulge of the back
    const px = (a, b) => [Math.round(7.5 + a * A[0] + b * N[0]), Math.round(7.5 + a * A[1] + b * N[1])];
    const put = (a, b, c) => { const [x, y] = px(a, b); if (x >= 0 && x < 16 && y >= 0 && y < 16) p.set(x, y, c); };
    const back = a => { const t = a / L; return -BUL * (1 - t * t) + (Math.abs(t) > 0.8 ? (Math.abs(t) - 0.8) * 5 : 0); }; // limb line, recurved tips
    const WOOD = [128, 86, 46], LIT = [176, 124, 70], DARK = [82, 54, 28], GRIP = [64, 42, 30], GRIP_L = [104, 72, 48];
    // arrow first (under the bow): from the nock to a head past the bow's back
    const nock = 1.1 + pull * (vertical ? 1.6 : 1.2);
    if (pull) {
      for (let b = nock; b >= -BUL - 3.2; b -= 0.25) put(0, b, b < -BUL - 1.6 ? [196, 200, 210] : [150, 112, 70]);
      put(-0.8, -BUL - 2.3, [150, 152, 160]); put(0.8, -BUL - 2.3, [150, 152, 160]);       // head barbs
      for (const s of [-0.9, 0.9]) for (let b = nock - 0.3; b > nock - 1.6; b -= 0.4) put(s, b, s < 0 ? [235, 235, 230] : [200, 70, 60]); // fletching
    }
    // limbs: 2 px thick in the middle, 1 px at the tips, lit along the back
    for (let a = -L; a <= L; a += 0.12) {
      const b = back(a), w = Math.abs(a) < 1.6 ? 1.6 : 1.1 - Math.abs(a) / L * 0.4;
      for (let o = 0; o <= w; o += 0.35) put(a, b + o, Math.abs(a) < 1.6 ? (o < 0.4 ? GRIP_L : GRIP) : o < 0.4 ? LIT : o > w - 0.4 ? DARK : WOOD);
    }
    p.outline(OUT);
    // the string on top, after the outline so it stays one pixel thin
    const tipB = back(L) + 0.6, S = [236, 232, 220];
    const line = ([x0, y0], [x1, y1]) => { // one-pixel line (Bresenham)
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
      for (;;) { if (x0 >= 0 && x0 < 16 && y0 >= 0 && y0 < 16) p.set(x0, y0, S); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
    };
    const t0 = px(-L + 0.6, tipB), t1 = px(L - 0.6, tipB);
    if (!pull) line(t0, t1);
    else { const n = px(0, nock); line(t0, n); line(n, t1); }
  };
}
// Art direction: light comes from the top left. Raised shapes (stones, bricks, clods, crystals) get a lit top-left rim
// and a shaded bottom-right rim; recesses (mortar, cracks, seams) are dark with a light lip below them.
function noisy(base, amt = 0.1, blot = 0.12, cells = 4) {
  return p => {
    const n = p.vnoise(cells), n2 = p.vnoise(Math.min(16, cells * 2)); // two octaves: broad blotches plus finer mottling
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const v = n[y * 16 + x] * 0.68 + n2[y * 16 + x] * 0.32;
      p.set(x, y, vary(mul(base, 1 + (v - 0.5) * blot * 2), p.r, amt));
    }
  };
}
function speckled(base, speck, density) {
  return p => {
    noisy(base, 0.05, 0.12)(p);
    for (let i = 0; i < 256 * density; i++) {
      const x = p.r.nextInt(16), y = p.r.nextInt(16), c = vary(speck, p.r, 0.1);
      p.set(x, y, c);
      if (p.r.chance(0.35)) p.set(x + 1, y, mix(c, p.get(x + 1, y), 0.5)); // some grains are two pixels, softened
    }
  };
}
// a thin crack: a dark random walk with a light lip under it
function crack(p, base, len, dark = 0.62) {
  let x = p.r.nextInt(16), y = p.r.nextInt(16);
  const dx = p.r.chance(0.5) ? 1 : -1;
  for (let i = 0; i < len; i++) {
    p.set(x, y, mul(base, dark));
    if (y < 15) p.set(x, y + 1, mul(base, 1.1));
    if (p.r.chance(0.6)) x = (x + dx + 16) % 16; else y = (y + 1) % 16;
  }
}
// cells: rounded stones with a lit top-left rim, a shaded bottom-right rim and dark joints between them
function cobble(base, dark = 0.55, moss = null, count = 11) {
  return p => {
    const pts = []; for (let i = 0; i < count; i++) pts.push([p.r.next() * 16, p.r.next() * 16, 0.78 + p.r.next() * 0.38]);
    const n = p.vnoise(8);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      let d1 = 1e9, d2 = 1e9, best = 0, bx = 0, by = 0;
      for (let k = 0; k < pts.length; k++) for (let oy = -16; oy <= 16; oy += 16) for (let ox = -16; ox <= 16; ox += 16) {
        const dx = x + 0.5 - pts[k][0] - ox, dy = y + 0.5 - pts[k][1] - oy, d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; best = k; bx = dx; by = dy; } else if (d < d2) d2 = d;
      }
      const e = Math.sqrt(d2) - Math.sqrt(d1);
      let c;
      if (e < 1.0) c = mul(base, dark);
      else {
        let f = pts[best][2] * (0.94 + n[y * 16 + x] * 0.12);
        if (e < 2.1) { const l = Math.hypot(bx, by) || 1, dir = (bx + by) / l; f *= dir < -0.3 ? 1.16 : dir > 0.3 ? 0.82 : 1; }
        c = mul(base, f);
        if (moss && p.r.chance(moss.p * (e < 2.1 ? 1.6 : 0.8))) c = vary(moss.c, p.r, 0.12);
      }
      p.set(x, y, vary(c, p.r, 0.05));
    }
  };
}
// ore: the host rock, then clusters of faceted crystals set into it (lit facet, body, dark facet, shadow on the rock)
function ore(baseGen, color, color2) {
  return p => {
    baseGen(p);
    const hi = mix(color, [255, 255, 255], 0.45), lo = mul(color, 0.62);
    const clusters = 3 + p.r.nextInt(2);
    for (let k = 0; k < clusters; k++) {
      const cx = 2 + p.r.nextInt(11), cy = 2 + p.r.nextInt(11), n = 2 + p.r.nextInt(3);
      for (let i = 0; i < n; i++) {
        const x = cx + p.r.range(-2, 2), y = cy + p.r.range(-2, 2), w = p.r.chance(0.5) ? 2 : 1;
        for (const [ox, oy] of [[w, 1], [0, 2], [w - 1, 2]]) { const sx = x + ox, sy = y + oy; if (sx >= 0 && sy >= 0 && sx < 16 && sy < 16) p.set(sx, sy, mul(p.get(sx, sy), 0.72)); } // shadow on the rock
        p.set(x, y, vary(hi, p.r, 0.05));
        if (w === 2) p.set(x + 1, y, vary(i % 2 && color2 ? color2 : color, p.r, 0.08));
        p.set(x, y + 1, vary(i % 2 && color2 ? color2 : color, p.r, 0.08));
        if (w === 2) p.set(x + 1, y + 1, vary(lo, p.r, 0.06));
      }
    }
  };
}
// planks: four boards, each with grain lines, a lit top edge, a dark gap below, an end joint with nail heads and the odd knot
function planks(base) {
  return p => {
    for (let b = 0; b < 4; b++) {
      const seam = 2 + p.r.nextInt(12), shade = 0.9 + p.r.next() * 0.16, ph = p.r.next() * 6, knot = p.r.chance(0.35) ? [p.r.nextInt(14) + 1, b * 4 + 1] : null;
      for (let y = b * 4; y < b * 4 + 4; y++) for (let x = 0; x < 16; x++) {
        const r = y - b * 4;
        let f = shade * (1 + Math.sin(x * 0.55 + ph + r * 1.7) * 0.035);
        if (r === 1 && Math.sin(x * 0.8 + ph * 2) > 0.45) f *= 0.86; // grain streaks
        if (r === 2 && Math.sin(x * 0.6 + ph * 3) > 0.6) f *= 0.88;
        if (r === 0) f *= 1.08;
        if (r === 3) f = 0.6;
        else if (x === seam) f = 0.68;
        else if (x === seam + 1) f *= 1.08;
        p.set(x, y, vary(mul(base, f), p.r, 0.04));
      }
      for (const yy of [b * 4, b * 4 + 2]) { p.set(seam - 1, yy, mul(base, 0.52)); } // nail heads beside the joint
      if (knot) { const [kx, ky] = knot; p.set(kx, ky, mul(base, 0.6)); p.set(kx + 1, ky, mul(base, 0.72)); p.set(kx, ky + 1, mul(base, 0.78)); }
    }
  };
}
// bark: vertical ridges (lit on the left), deep fissures between them, with birch drawn as pale peeling bark with dark lenticels
function logSide(base, stripes = 0.25, birch = false) {
  return p => {
    const n = p.vnoise(4), ridge = [], rid = []; let c0 = 0, k = 0;
    for (let x = 0; x < 16; x++) { if (x === c0) { c0 += 3 + p.r.nextInt(2); k++; } ridge.push(c0 - x); rid.push(k); }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      let f = 1 + (n[y * 16 + x] - 0.5) * stripes;
      if (!birch) {
        const wob = Math.round(Math.sin(y * 0.55 + rid[x] * 2.1) * 0.7), r = ridge[(x + wob + 16) % 16];
        if (r === 1) f *= 0.66; else if (r === 2 || r === 0) f *= 0.86; else f *= 1.06;
        if (ridge[(x + 15) % 16] === 1) f *= 1.1;
      }
      p.set(x, y, vary(mul(base, f), p.r, 0.05));
    }
    if (!birch) for (let i = 0; i < 3; i++) { // short breaks across the ridges
      const x = p.r.nextInt(15), y = p.r.nextInt(16); p.set(x, y, mul(base, 0.6)); p.set(x + 1, y, mul(base, 0.7));
    }
    if (birch) {
      for (let i = 0; i < 6; i++) {
        const x = p.r.nextInt(13), y = p.r.nextInt(16), w = 2 + p.r.nextInt(3);
        for (let k = 0; k < w; k++) { p.set(x + k, y, [42, 40, 36]); if (k > 0 && k < w - 1 && p.r.chance(0.5)) p.set(x + k, (y + 1) % 16, [90, 88, 82]); }
      }
      for (let i = 0; i < 4; i++) { const x = p.r.nextInt(16), y = p.r.nextInt(16); p.set(x, y, mul(base, 1.06)); p.set(x, (y + 1) % 16, mul(base, 0.84)); }
    }
  };
}
// log end: twisted growth rings round a dark pith, inside a one-pixel bark rim with a darker inner edge
function logTop(inner, bark) {
  return p => {
    const n = p.vnoise(4);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = x - 7.5, dy = y - 7.5, d = Math.max(Math.abs(dx), Math.abs(dy));
      let c;
      if (d > 6.6) c = mul(bark, (x + y) % 3 ? 1 : 0.8);
      else if (d > 5.6) c = mul(inner, 0.78);
      else {
        const r = Math.hypot(dx, dy) + (n[y * 16 + x] - 0.5) * 1.6;
        c = r < 1 ? mul(inner, 0.7) : mul(inner, Math.floor(r * 0.9) % 2 ? 0.86 : 1.02);
      }
      p.set(x, y, vary(c, p.r, 0.04));
    }
  };
}
// leaves: a dark, gappy under-layer with small lit leaves scattered over it (tint markers: the biome colours them)
function leaves(density = 0.78) {
  return p => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (p.r.next() > density) { p.set(x, y, [0, 0, 0], 0); continue; }
      const g = 120 + p.r.nextInt(45);
      p.set(x, y, [g, g, g], TINT_A);
    }
    for (let i = 0; i < 26; i++) {
      const x = p.r.nextInt(16), y = p.r.nextInt(16), hi = 215 + p.r.nextInt(40), md = 175 + p.r.nextInt(30), lo = 140;
      p.set(x, y, [hi, hi, hi], TINT_A);
      p.set((x + 1) % 16, y, [md, md, md], TINT_A);
      p.set(x, (y + 1) % 16, [md, md, md], TINT_A);
      if (p.r.chance(0.6)) p.set((x + 1) % 16, (y + 1) % 16, [lo, lo, lo], TINT_A);
    }
  };
}
function bricks(base, mortar, rowH = 4, brickW = 8, extra) {
  return p => {
    const n = p.vnoise(8);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const row = Math.floor(y / rowH), off = (row % 2) * (brickW / 2), bxp = (x + off) % brickW, byp = y % rowH;
      const isM = byp === rowH - 1 || bxp === brickW - 1;
      let c;
      if (isM) c = mortar;
      else {
        let f = 0.93 + ((Math.floor((x + off) / brickW) * 7 + row * 3) % 5) * 0.03 + (n[y * 16 + x] - 0.5) * 0.08;
        if (byp === 0 || bxp === 0) f *= 1.09; else if (byp === rowH - 2 || bxp === brickW - 2) f *= 0.88; // bevel
        c = mul(base, f);
      }
      if (extra) c = extra(p, x, y, c, isM) || c;
      p.set(x, y, vary(c, p.r, 0.04));
    }
  };
}
function bordered(base, border, inner) {
  return p => { const n = p.vnoise(4); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const e = x === 0 || y === 0 || x === 15 || y === 15;
    let c = e ? border : (inner ? inner(x, y) || base : base);
    if (!e) { if (x === 1 || y === 1) c = mul(c, 1.07); else if (x === 14 || y === 14) c = mul(c, 0.9); c = mul(c, 0.97 + n[y * 16 + x] * 0.06); } // raised panel
    p.set(x, y, vary(c, p.r, 0.03)); } };
}
function banded(base, bandsFn) {
  return p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(mul(base, bandsFn(y, x)), p.r, 0.04)); };
}
function crossPlant(draw) { return p => { p.clear(); draw(p); }; }
function flower(petal, center) {
  return crossPlant(p => {
    for (let y = 8; y < 16; y++) p.set(7 + (y % 3 === 0 ? 1 : 0), y, [60, 140, 40]);
    p.set(6, 11, [70, 150, 45]); p.set(9, 12, [70, 150, 45]);
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]]) p.set(7 + dx, 6 + dy, vary(petal, p.r, 0.08));
    p.set(7, 4, petal); p.set(5, 6, petal); p.set(9, 6, petal);
    p.set(7, 6, center || mul(petal, 0.7));
  });
}
function grassBlades(tall = 1, fern = false) {
  return crossPlant(p => {
    for (let b = 0; b < (fern ? 5 : 9); b++) {
      let x = 1 + p.r.nextInt(14); const h = 5 + p.r.nextInt(Math.floor(9 * tall));
      for (let y = 15; y > 15 - h; y--) {
        const g = 150 + p.r.nextInt(80); p.set(x, y, [g, g, g], TINT_A);
        if (fern && y % 2 === 0) { p.set(x - 1, y, [g, g, g], TINT_A); p.set(x + 1, y, [g, g, g], TINT_A); }
        if (p.r.chance(0.25)) x += p.r.chance(0.5) ? 1 : -1;
      }
    }
  });
}
function sapling(trunk, leaf) {
  return crossPlant(p => {
    for (let y = 9; y < 16; y++) p.set(7, y, trunk);
    for (let y = 2; y < 10; y++) for (let x = 3; x < 13; x++) {
      const d = (x - 7.5) ** 2 / 20 + (y - 6) ** 2 / 14; if (d < 1 && p.r.chance(0.8)) p.set(x, y, vary(leaf, p.r, 0.15));
    }
  });
}
function crop(color, stage, tip) {
  return crossPlant(p => {
    const h = 3 + stage * 3;
    for (let b = 0; b < 5; b++) {
      const x = 1 + b * 3 + p.r.nextInt(2);
      for (let y = 15; y > 15 - h; y--) p.set(x, y, vary(stage === 3 && tip ? mix([80, 150, 40], color, 0.3) : [70, 150 + stage * 10, 40], p.r, 0.1));
      if (stage >= 2 && tip) { p.set(x, 15 - h, tip); p.set(x, 16 - h, tip); if (stage === 3) p.set(x + 1, 16 - h, tip); }
    }
  });
}
function doorTex(base, top) {
  return p => {
    planks(base)(p);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (x === 0 || x === 15 || (top ? y === 0 : y === 15)) p.set(x, y, mul(base, 0.55));
      if (top && x >= 3 && x <= 12 && y >= 3 && y <= 11 && x !== 7 && x !== 8 && y !== 7) p.set(x, y, [0, 0, 0], 0);
    }
    if (!top) { p.set(12, 2, [60, 60, 60]); p.set(12, 3, [60, 60, 60]); }
  };
}

// stone: soft mottling, a faint diagonal grain, a few hairline cracks and pale flecks
function stoneTex(base) {
  return p => {
    noisy(base, 0.04, 0.16)(p);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x * 2 + y * 3 + Math.floor(p.r.next() * 2)) % 11 === 0) p.set(x, y, mul(p.get(x, y), 0.93));
    for (let i = 0; i < 3; i++) crack(p, base, 3 + p.r.nextInt(4), 0.7);
    for (let i = 0; i < 7; i++) { const x = p.r.nextInt(16), y = p.r.nextInt(16); p.set(x, y, mul(base, 1.18)); }
  };
}
// dirt: earthy mottling with small lit clods, dark pores and the odd pale pebble
function dirtTex(base) {
  return p => {
    noisy(base, 0.06, 0.16)(p);
    for (let i = 0; i < 9; i++) { const x = p.r.nextInt(15), y = p.r.nextInt(15); p.set(x, y, mul(base, 1.18)); p.set(x + 1, y, mul(base, 1.06)); p.set(x + 1, y + 1, mul(base, 0.74)); }
    for (let i = 0; i < 12; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), mul(base, 0.68));
    for (let i = 0; i < 3; i++) { const x = p.r.nextInt(16), y = p.r.nextInt(16); p.set(x, y, [150, 140, 125]); }
  };
}
// sand: fine grain with faint wind ripples (a light line over a shaded one)
function sandTex(base) {
  return p => {
    noisy(base, 0.045, 0.07, 8)(p);
    for (let r = 0; r < 3; r++) {
      const y0 = 2 + r * 5 + p.r.nextInt(2), ph = p.r.next() * 6;
      for (let x = 0; x < 16; x++) { const y = y0 + Math.round(Math.sin(x * 0.45 + ph)); if (p.r.chance(0.8)) { p.set(x, y, mul(base, 1.06)); p.set(x, (y + 1) % 16, mul(base, 0.93)); } }
    }
    for (let i = 0; i < 10; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), mul(base, p.r.chance(0.5) ? 1.12 : 0.85));
  };
}
const C = {
  stone: [125, 125, 125], dirt: [134, 96, 67], sand: [219, 207, 163], redsand: [190, 102, 33], deep: [80, 80, 86],
  oak: [162, 130, 78], spruce: [114, 84, 48], birch: [192, 175, 121], jungle: [160, 115, 80], acacia: [168, 90, 50], dark_oak: [66, 43, 20],
};

Object.assign(G, {
  stone: stoneTex(C.stone),
  smooth_stone: bordered([160, 160, 160], [120, 120, 120]),
  smooth_stone_slab_side: p => { bordered([160, 160, 160], [120, 120, 120])(p); for (let x = 0; x < 16; x++) p.set(x, 7, [120, 120, 120]); p.set(0, 8, [120,120,120]); },
  cobblestone: cobble([128, 128, 128]),
  mossy_cobblestone: cobble([128, 128, 128], 0.55, { p: 0.3, c: [80, 120, 50] }),
  cobbled_darkslate: cobble([82, 82, 88], 0.5),
  darkslate: p => { // layered slate: short horizontal plates, each lit along its top and shaded along its bottom
    const n = p.vnoise(4);
    for (let y = 0; y < 16; y++) {
      const band = Math.floor(y / 3), off = (band * 5) % 16, r = y % 3;
      for (let x = 0; x < 16; x++) {
        const plate = Math.floor(((x + off) % 16) / (band % 2 ? 5 : 7));
        let f = 0.92 + ((plate * 13 + band * 7) % 5) * 0.035 + (n[y * 16 + x] - 0.5) * 0.1;
        if (r === 0) f *= 1.08; else if (r === 2) f *= 0.84;
        p.set(x, y, vary(mul(C.deep, f), p.r, 0.04));
      }
    }
  },
  darkslate_top: noisy(C.deep, 0.06, 0.15),
  granite: speckled([152, 106, 88], [190, 140, 120], 0.25),
  diorite: speckled([190, 190, 190], [120, 120, 120], 0.18),
  andesite: speckled([135, 135, 136], [160, 160, 160], 0.25),
  tuff: speckled([108, 109, 102], [140, 140, 125], 0.2),
  calcite: speckled([222, 224, 218], [200, 200, 205], 0.15),
  bedrock: speckled([85, 85, 85], [30, 30, 30], 0.45),
  dirt: dirtTex(C.dirt),
  coarse_dirt: p => { dirtTex(C.dirt)(p); for (let i = 0; i < 14; i++) { const x = p.r.nextInt(15), y = p.r.nextInt(15), g = vary([118, 112, 104], p.r, 0.1); p.set(x, y, mul(g, 1.15)); p.set(x + 1, y, g); p.set(x, y + 1, g); p.set(x + 1, y + 1, mul(g, 0.7)); } },
  podzol_top: speckled([92, 63, 28], [130, 90, 40], 0.3),
  podzol_side: p => { G.dirt(p); for (let x = 0; x < 16; x++) for (let y = 0; y < 3 + (x * 7 % 3); y++) p.set(x, y, vary([92, 63, 28], p.r, 0.1)); },
  grass_top: p => { // mottled turf with short lit and shaded blade strokes
    const n = p.vnoise(4), n2 = p.vnoise(8);
    for (let i = 0; i < 256; i++) { const g = 160 + n[i] * 36 + n2[i] * 20 + p.r.nextInt(18); p.set(i & 15, i >> 4, [g, g, g], TINT_A); }
    for (let k = 0; k < 22; k++) { const x = p.r.nextInt(16), y = p.r.nextInt(16), hi = p.r.chance(0.5), g = hi ? 236 + p.r.nextInt(19) : 135 + p.r.nextInt(20); p.set(x, y, [g, g, g], TINT_A); p.set(x, (y + 1) % 16, [g - 15, g - 15, g - 15], TINT_A); }
  },
  grass_side: p => { // dirt under a turf lip that hangs down in uneven fringes, darker at the tips
    G.dirt(p);
    for (let x = 0; x < 16; x++) {
      const h = 2 + p.r.nextInt(2) + (p.r.chance(0.3) ? 1 + p.r.nextInt(3) : 0);
      for (let y = 0; y < h; y++) { const g = (y === h - 1 ? 150 : y === 0 ? 225 : 180) + p.r.nextInt(25); p.set(x, y, [g, g, g], TINT_A); }
      if (h < 15) p.set(x, h, mul(p.get(x, h), 0.72)); // shadow under the lip
    }
  },
  dirt_path_top: noisy([148, 122, 65], 0.08, 0.15),
  dirt_path_side: p => { G.dirt(p); for (let x = 0; x < 16; x++) for (let y = 1; y < 3; y++) p.set(x, y, vary([148, 122, 65], p.r, 0.08)); for (let x = 0; x < 16; x++) p.set(x, 0, [0, 0, 0], 0); },
  farmland: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(y % 4 === 0 ? [70, 45, 25] : [100, 68, 42], p.r, 0.1)); },
  sand: sandTex(C.sand),
  red_sand: sandTex(C.redsand),
  gravel: p => { // small pebbles of mixed greys and browns
    cobble([130, 124, 122], 0.6, null, 22)(p);
    for (let i = 0; i < 6; i++) { const x = p.r.nextInt(15), y = p.r.nextInt(15), c = p.r.pick([[150, 130, 110], [95, 92, 92], [165, 160, 155]]); p.set(x, y, mul(c, 1.1)); p.set(x + 1, y, c); p.set(x, y + 1, mul(c, 0.8)); }
  },
  clay: noisy([160, 166, 179], 0.04, 0.1),
  sandstone: banded([216, 203, 155], y => y < 3 ? 1.06 : y > 12 ? 0.92 : 1 + ((y * 5) % 3 - 1) * 0.025),
  sandstone_top: noisy([222, 210, 162], 0.03, 0.06),
  sandstone_bottom: noisy([210, 196, 148], 0.05, 0.1),
  cut_sandstone: bordered([218, 205, 158], [190, 175, 125]),
  chiseled_sandstone: bordered([216, 203, 155], [180, 165, 115], (x, y) => ((x > 3 && x < 12 && (y === 4 || y === 11)) || (y > 3 && y < 12 && (x === 4 || x === 11))) ? [180, 165, 115] : null),
  red_sandstone: banded([181, 98, 31], y => y < 3 ? 1.06 : y > 12 ? 0.9 : 1),
  red_sandstone_top: noisy([186, 100, 32], 0.04, 0.06),
  snow: noisy([242, 252, 252], 0.02, 0.04),
  ice: p => { noisy([150, 186, 252], 0.04, 0.06)(p); for (let i = 0; i < 5; i++) { const x = p.r.nextInt(12), y = p.r.nextInt(16); for (let k = 0; k < 4; k++) p.set(x + k, y - k, [200, 225, 255]); } },
  packed_ice: p => { noisy([141, 180, 250], 0.03, 0.08)(p); for (let i = 0; i < 4; i++) { const y = p.r.nextInt(16); for (let x = 0; x < 16; x++) if (p.r.chance(0.7)) p.set(x, y, [170, 200, 255]); } },
  water: p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) { const g = 190 + n[i] * 50 + p.r.nextInt(12); p.set(i & 15, i >> 4, [g, g, g], TINT_A); } },
  lava: p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) { const t = n[i]; p.set(i & 15, i >> 4, mix([200, 70, 10], [255, 200, 50], t * t + p.r.next() * 0.1)); } },
  obsidian: speckled([22, 18, 32], [60, 40, 90], 0.15),
  // planks & logs
  oak_planks: planks(C.oak), spruce_planks: planks(C.spruce), birch_planks: planks(C.birch),
  jungle_planks: planks(C.jungle), acacia_planks: planks(C.acacia), dark_oak_planks: planks(C.dark_oak),
  oak_log: logSide([109, 85, 50]), oak_log_top: logTop(C.oak, [109, 85, 50]),
  spruce_log: logSide([58, 37, 16]), spruce_log_top: logTop([115, 89, 52], [58, 37, 16]),
  birch_log: logSide([216, 215, 210], 0.08, true), birch_log_top: logTop([193, 179, 135], [216, 215, 210]),
  jungle_log: logSide([87, 67, 26]), jungle_log_top: logTop([169, 125, 80], [87, 67, 26]),
  acacia_log: logSide([103, 96, 86]), acacia_log_top: logTop([169, 91, 51], [103, 96, 86]),
  dark_oak_log: logSide([60, 46, 26]), dark_oak_log_top: logTop([79, 50, 24], [60, 46, 26]),
  oak_leaves: leaves(), spruce_leaves: leaves(0.85), birch_leaves: leaves(0.8), jungle_leaves: leaves(0.82),
  acacia_leaves: leaves(0.75), dark_oak_leaves: leaves(0.85),
  // ores
  coal_ore: ore(G_stone(), [30, 30, 30], [60, 60, 60]),
  iron_ore: ore(G_stone(), [216, 175, 147], [180, 130, 100]),
  copper_ore: ore(G_stone(), [224, 128, 90], [100, 180, 150]),
  gold_ore: ore(G_stone(), [252, 238, 75], [200, 160, 20]),
  spark_ore: ore(G_stone(), [255, 10, 10], [150, 0, 0]),
  lapis_ore: ore(G_stone(), [30, 70, 190], [20, 40, 120]),
  diamond_ore: ore(G_stone(), [93, 236, 245], [40, 180, 190]),
  emerald_ore: ore(G_stone(), [23, 221, 98], [10, 140, 50]),
  darkslate_coal_ore: ore(G_deep(), [30, 30, 30], [60, 60, 60]),
  darkslate_iron_ore: ore(G_deep(), [216, 175, 147], [180, 130, 100]),
  darkslate_copper_ore: ore(G_deep(), [224, 128, 90], [100, 180, 150]),
  darkslate_gold_ore: ore(G_deep(), [252, 238, 75], [200, 160, 20]),
  darkslate_spark_ore: ore(G_deep(), [255, 10, 10], [150, 0, 0]),
  darkslate_lapis_ore: ore(G_deep(), [30, 70, 190], [20, 40, 120]),
  darkslate_diamond_ore: ore(G_deep(), [93, 236, 245], [40, 180, 190]),
  darkslate_emerald_ore: ore(G_deep(), [23, 221, 98], [10, 140, 50]),
  // plants
  short_grass: grassBlades(0.8), fern: grassBlades(0.9, true),
  dandelion: flower([250, 220, 30]), poppy: flower([220, 20, 20], [40, 30, 20]), blue_orchid: flower([40, 170, 240]),
  allium: flower([190, 110, 230]), azure_bluet: flower([235, 240, 240], [230, 220, 100]), oxeye_daisy: flower([245, 245, 245], [240, 200, 40]),
  cornflower: flower([70, 100, 230]),
  dead_bush: crossPlant(p => { for (let i = 0; i < 6; i++) { let x = 7, y = 15; const dx = p.r.chance(0.5) ? 1 : -1; for (let k = 0; k < 9; k++) { p.set(x, y, [120, 80, 35]); y--; if (p.r.chance(0.5)) x += dx; } } }),
  sugar_cane: crossPlant(p => { for (const x of [3, 8, 12]) for (let y = 0; y < 16; y++) { const g = y % 5 === 0 ? 150 : 200; p.set(x, y, [g, g, g], TINT_A); p.set(x + 1, y, [g - 30, g - 30, g - 30], TINT_A); } }),
  cactus_side: p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 1; x < 15; x++) p.set(x, y, vary(x === 1 || x === 14 ? [40, 100, 30] : [70, 140, 50], p.r, 0.08)); for (let i = 0; i < 8; i++) p.set(1 + p.r.nextInt(14), p.r.nextInt(16), [200, 200, 160]); },
  cactus_top: p => { p.clear(); for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) p.set(x, y, vary((x + y) % 4 ? [80, 150, 55] : [50, 110, 35], p.r, 0.06)); },
  cactus_bottom: p => { p.clear(); for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) p.set(x, y, vary([170, 190, 110], p.r, 0.06)); },
  brown_mushroom: crossPlant(p => { for (let y = 10; y < 16; y++) p.set(7, y, [220, 200, 170]); for (let x = 4; x < 12; x++) for (let y = 7; y < 10; y++) p.set(x, y, vary([150, 110, 80], p.r, 0.1)); }),
  red_mushroom: crossPlant(p => { for (let y = 10; y < 16; y++) p.set(7, y, [220, 200, 170]); for (let x = 4; x < 12; x++) for (let y = 5; y < 10; y++) if (!(y === 5 && (x === 4 || x === 11))) p.set(x, y, p.r.chance(0.2) ? [240, 240, 240] : vary([210, 30, 30], p.r, 0.08)); }),
  lily_pad: crossPlant(p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = (x - 7.5) ** 2 + (y - 7.5) ** 2; if (d < 52 && !(x > 7 && Math.abs(y - 7.5) < 1.2)) { const g = 160 + p.r.nextInt(60); p.set(x, y, [g, g, g], TINT_A); } } }),
  pumpkin_side: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(x % 4 === 0 ? [180, 95, 15] : [220, 125, 25], p.r, 0.05)); },
  pumpkin_top: p => { noisy([210, 120, 25], 0.05, 0.1)(p); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) p.set(x, y, [100, 80, 30]); },
  melon_side: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary((x + (y >> 2)) % 5 < 2 ? [150, 190, 40] : [100, 150, 30], p.r, 0.05)); },
  melon_top: p => { noisy([120, 160, 35], 0.05, 0.15)(p); },
  terracotta: noisy([152, 94, 67], 0.03, 0.06), orange_terracotta: noisy([161, 83, 37], 0.03, 0.06),
  yellow_terracotta: noisy([186, 133, 35], 0.03, 0.06), brown_terracotta: noisy([77, 51, 35], 0.03, 0.06),
  red_terracotta: noisy([143, 61, 46], 0.03, 0.06), white_terracotta: noisy([209, 178, 161], 0.03, 0.06),
  light_gray_terracotta: noisy([135, 106, 97], 0.03, 0.06),
  stone_bricks: bricks([122, 121, 122], [88, 88, 88], 8, 16),
  mossy_stone_bricks: bricks([122, 121, 122], [88, 88, 88], 8, 16, (p, x, y, c, m) => p.r.chance(0.3) ? [85, 120, 55] : null),
  cracked_stone_bricks: bricks([118, 117, 118], [88, 88, 88], 8, 16, (p, x, y) => (Math.abs(x - 6 - (y >> 1)) < 1 && y > 1 && y < 14) ? [60, 60, 60] : null),
  chiseled_stone_bricks: bordered([122, 121, 122], [80, 80, 80], (x, y) => ((x - 7.5) ** 2 + (y - 7.5) ** 2 < 16 && (x - 7.5) ** 2 + (y - 7.5) ** 2 > 6) ? [90, 90, 90] : null),
  glass: p => { // a thin pale frame, a lit top-left corner and two diagonal glints
    p.clear();
    for (let i = 0; i < 16; i++) { p.set(i, 0, [225, 242, 246]); p.set(0, i, [225, 242, 246]); p.set(i, 15, [175, 200, 210]); p.set(15, i, [175, 200, 210]); }
    p.set(1, 1, [250, 255, 255]); p.set(2, 1, [235, 248, 250]); p.set(1, 2, [235, 248, 250]);
    for (let i = 0; i < 4; i++) { p.set(3 + i, 7 - i, [235, 248, 252]); if (i < 3) p.set(4 + i, 7 - i, [205, 228, 236]); }
    for (let i = 0; i < 3; i++) p.set(10 + i, 13 - i, [235, 248, 252]);
  },
  crafting_table_top: p => { planks(C.oak)(p); for (let i = 0; i < 16; i++) { p.set(i, 0, [80, 60, 35]); p.set(i, 15, [80, 60, 35]); p.set(0, i, [80, 60, 35]); p.set(15, i, [80, 60, 35]); p.set(i, 5, [110, 85, 50]); p.set(i, 10, [110, 85, 50]); p.set(5, i, [110, 85, 50]); p.set(10, i, [110, 85, 50]); } },
  crafting_table_side: p => { planks(C.oak)(p); for (let x = 0; x < 16; x++) for (let y = 0; y < 3; y++) p.set(x, y, vary([110, 85, 50], p.r, 0.05)); for (let y = 5; y < 12; y++) p.set(4, y, [70, 70, 70]); for (let x = 3; x < 6; x++) p.set(x, 5, [150, 150, 150]); },
  smithing_table_top: p => { // dark iron plate in a frame
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const e = x === 0 || y === 0 || x === 15 || y === 15, f = x === 1 || y === 1 || x === 14 || y === 14; p.set(x, y, vary(e ? [30, 30, 36] : f ? [74, 76, 86] : [50, 52, 60], p.r, 0.05)); }
    for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) p.set(x, y, [110, 112, 122]);
  },
  smithing_table_bottom: p => planks(C.dark_oak)(p),
  smithing_table_side: p => { // dark planks under an iron band, with an iron lower rim
    planks(C.dark_oak)(p);
    for (let x = 0; x < 16; x++) { for (let y = 0; y < 4; y++) p.set(x, y, vary(y === 3 ? [30, 30, 36] : [58, 60, 68], p.r, 0.05)); p.set(x, 15, [40, 40, 46]); }
    for (let y = 4; y < 15; y++) { p.set(1, y, [70, 72, 80]); p.set(14, y, [70, 72, 80]); }
  },
  smithing_table_front: p => { G.smithing_table_side(p); for (let y = 7; y < 12; y++) for (let x = 5; x < 11; x++) p.set(x, y, vary(y === 7 ? [150, 150, 160] : [96, 98, 108], p.r, 0.05)); p.set(7, 6, [150, 150, 160]); p.set(8, 6, [150, 150, 160]); },
  crafting_table_front: p => { G.crafting_table_side(p); for (let y = 5; y < 13; y++) p.set(11, y, [90, 60, 30]); for (let x = 9; x < 14; x++) p.set(x, 5, [160, 160, 160]); },
  furnace_side: bordered([120, 120, 120], [90, 90, 90]),
  furnace_top: noisy([110, 110, 110], 0.05, 0.1),
  furnace_front: p => { bordered([120, 120, 120], [90, 90, 90])(p); for (let y = 8; y < 13; y++) for (let x = 4; x < 12; x++) p.set(x, y, [25, 25, 25]); for (let x = 3; x < 13; x++) p.set(x, 7, [80, 80, 80]); },
  furnace_front_on: p => { G.furnace_front(p); for (let y = 10; y < 13; y++) for (let x = 4; x < 12; x++) p.set(x, y, vary(y === 10 ? [255, 210, 60] : [240, 110, 20], p.r, 0.1)); },
  chest_side: p => { planks([150, 105, 45])(p); for (let i = 0; i < 16; i++) { p.set(i, 0, [70, 45, 20]); p.set(i, 15, [70, 45, 20]); p.set(0, i, [70, 45, 20]); p.set(15, i, [70, 45, 20]); p.set(i, 5, [70, 45, 20]); } },
  chest_top: p => { planks([150, 105, 45])(p); for (let i = 0; i < 16; i++) { p.set(i, 0, [70, 45, 20]); p.set(i, 15, [70, 45, 20]); p.set(0, i, [70, 45, 20]); p.set(15, i, [70, 45, 20]); } },
  chest_front: p => { G.chest_side(p); for (let y = 4; y < 8; y++) for (let x = 7; x < 9; x++) p.set(x, y, [200, 200, 200]); },
  bookshelf: p => {
    planks(C.oak)(p);
    const cols = [[150, 30, 30], [40, 60, 150], [40, 120, 50], [140, 110, 40], [100, 40, 120]];
    for (const r of [1, 9]) for (let x = 1; x < 15;) { const w = 1 + p.r.nextInt(2), c = p.r.pick(cols), h = 5 + p.r.nextInt(2); for (let k = 0; k < w && x < 15; k++, x++) for (let y = r + 6 - h; y < r + 6; y++) p.set(x, y, vary(c, p.r, 0.1)); }
  },
  torch: crossPlant(p => { for (let y = 6; y < 16; y++) { p.set(7, y, [120, 90, 50]); p.set(8, y, [100, 75, 40]); } p.set(7, 5, [255, 220, 90]); p.set(8, 5, [255, 240, 140]); p.set(7, 6, [255, 160, 40]); p.set(8, 6, [255, 190, 60]); }),
  oak_door_top: doorTex(C.oak, true), oak_door_bottom: doorTex(C.oak, false),
  spruce_door_top: doorTex(C.spruce, true), spruce_door_bottom: doorTex(C.spruce, false),
  dark_oak_door_top: doorTex(C.dark_oak, true), dark_oak_door_bottom: doorTex(C.dark_oak, false),
  wheat_0: crop([200, 180, 60], 0), wheat_1: crop([200, 180, 60], 1), wheat_2: crop([200, 180, 60], 2, [170, 160, 60]), wheat_3: crop([210, 180, 70], 3, [220, 190, 80]),
  carrots_0: crop([240, 140, 30], 0), carrots_1: crop([240, 140, 30], 1), carrots_2: crop([240, 140, 30], 2), carrots_3: crop([240, 140, 30], 3, [240, 140, 30]),
  potatoes_0: crop([200, 170, 90], 0), potatoes_1: crop([200, 170, 90], 1), potatoes_2: crop([200, 170, 90], 2), potatoes_3: crop([200, 170, 90], 3, [210, 180, 100]),
  hay_block_side: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary((y === 3 || y === 12) ? [120, 70, 20] : (x % 3 ? [200, 170, 40] : [170, 140, 30]), p.r, 0.06)); },
  hay_block_top: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(((x + y) % 3) ? [200, 170, 40] : [170, 140, 30], p.r, 0.08)); },
  white_wool: noisy([233, 236, 236], 0.04, 0.06), red_wool: noisy([160, 39, 34], 0.04, 0.06),
  blue_wool: noisy([53, 57, 157], 0.04, 0.06), gray_wool: noisy([62, 68, 71], 0.04, 0.06),
  iron_block: bordered([220, 220, 220], [180, 180, 180]), gold_block: bordered([246, 208, 61], [220, 170, 30]),
  diamond_block: bordered([98, 237, 228], [60, 200, 190]), emerald_block: bordered([42, 203, 87], [20, 150, 60]),
  coal_block: noisy([20, 20, 20], 0.15, 0.2), lapis_block: noisy([31, 67, 140], 0.08, 0.15),
  spark_block: bordered([175, 24, 5], [130, 15, 5]), copper_block: noisy([192, 107, 79], 0.06, 0.12),
  cobweb: crossPlant(p => { for (let i = 0; i < 16; i++) { p.set(i, i, [230, 230, 230]); p.set(15 - i, i, [230, 230, 230]); p.set(7, i, [220, 220, 220]); p.set(i, 8, [220, 220, 220]); } for (let a = 0; a < 6.28; a += 0.3) { p.set(Math.round(7.5 + Math.cos(a) * 5), Math.round(7.5 + Math.sin(a) * 5), [230, 230, 230]); } }),
  rail: crossPlant(p => { for (const y of [1, 5, 9, 13]) for (let x = 2; x < 14; x++) { p.set(x, y, [110, 80, 45]); p.set(x, y + 1, [90, 65, 35]); } for (let y = 0; y < 16; y++) { p.set(3, y, [150, 150, 150]); p.set(12, y, [150, 150, 150]); } }),
  tnt_side: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(y > 4 && y < 11 ? [230, 230, 230] : (x % 4 === 0 ? [170, 40, 30] : [210, 60, 40]), p.r, 0.05)); for (const x of [3, 4, 5, 7, 8, 9, 11, 12, 13]) p.set(x, 6, [30, 30, 30]); for (let y = 6; y < 10; y++) { p.set(4, y, [30, 30, 30]); p.set(12, y, [30, 30, 30]); p.set(7, y, [30, 30, 30]); p.set(9, y, [30, 30, 30]); } p.set(8, 7, [30, 30, 30]); },
  tnt_top: p => { noisy([210, 60, 40], 0.05, 0.1)(p); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) p.set(x, y, [60, 60, 60]); },
  tnt_bottom: noisy([200, 55, 35], 0.05, 0.1),
  vine: crossPlant(p => { for (let i = 0; i < 90; i++) { const g = 150 + p.r.nextInt(80); p.set(p.r.nextInt(16), p.r.nextInt(16), [g, g, g], TINT_A); } }),
  spawner: crossPlant(p => { for (let i = 0; i < 16; i++) for (const k of [0, 5, 10, 15]) { p.set(i, k, [40, 40, 50]); p.set(k, i, [40, 40, 50]); } }),
  ladder: crossPlant(p => { for (let y = 0; y < 16; y++) { p.set(2, y, [120, 90, 50]); p.set(3, y, [100, 75, 40]); p.set(12, y, [120, 90, 50]); p.set(13, y, [100, 75, 40]); } for (const y of [2, 6, 10, 14]) for (let x = 4; x < 12; x++) { p.set(x, y, [140, 105, 60]); p.set(x, y + 1, [100, 75, 40]); } }),
  oak_sapling: sapling([100, 75, 40], [60, 140, 40]), spruce_sapling: sapling([60, 40, 20], [40, 90, 50]),
  birch_sapling: sapling([220, 220, 210], [110, 160, 70]), jungle_sapling: sapling([90, 70, 30], [50, 150, 40]),
  acacia_sapling: sapling([110, 100, 90], [110, 150, 30]), dark_oak_sapling: sapling([60, 45, 25], [40, 100, 30]),
});
function G_stone() { return p => G.stone(p); }
function G_deep() { return p => G.darkslate(p); }

// crack overlays
for (let s = 0; s < 10; s++) {
  G['destroy_' + s] = p => {
    p.clear();
    const rr = new VF.Random(777);
    const n = 2 + s * 3;
    for (let k = 0; k < n; k++) {
      let x = 8 + rr.range(-2, 2), y = 8 + rr.range(-2, 2); const dx = rr.range(-1, 1) || 1, dy = rr.range(-1, 1);
      const len = 2 + Math.floor(s * 0.8) + rr.nextInt(3);
      for (let i = 0; i < len; i++) { p.set(x, y, [20, 20, 20], 190); x += dx; if (rr.chance(0.5)) y += dy || 1; }
    }
  };
}

// ------------------------------------------------------------------ item icons (flat)
const MAT_COL = {
  wood: [[150, 115, 65], [110, 80, 40], [190, 150, 95]],
  stone: [[135, 135, 135], [95, 95, 95], [170, 170, 170]],
  iron: [[215, 215, 215], [160, 160, 165], [245, 245, 245]],
  gold: [[250, 215, 60], [200, 150, 20], [255, 245, 150]],
  diamond: [[85, 225, 215], [40, 160, 160], [180, 255, 250]],
  blackforge: [[75, 65, 70], [45, 38, 42], [110, 100, 105]],
  chain: [[160, 160, 168], [100, 100, 108], [200, 200, 210]],
  dragon: [[78, 44, 120], [36, 20, 62], [186, 130, 240]], // Dragon Scale Gear add-on
  starsteel: [[38, 120, 108], [16, 58, 56], [120, 230, 200]], // Starsteel add-on
};
const HANDLE = [137, 103, 56], HANDLE_D = [96, 70, 36], OUT = [30, 28, 26];

function toolIcon(type, mat) {
  return p => {
    p.clear();
    const [m, M, L] = MAT_COL[mat];
    const H = (x, y) => p.set(x, y, HANDLE), HD = (x, y) => p.set(x, y, HANDLE_D);
    if (type === 'spear') { // long shaft with a leaf-shaped head at the top right
      for (let i = 0; i < 11; i++) { H(1 + i, 14 - i); if (i < 10) HD(2 + i, 14 - i); }
      for (const [x, y, c] of [[11, 4, M], [12, 3, m], [13, 2, L], [14, 1, L], [12, 4, M], [11, 3, m], [13, 3, M], [12, 2, L], [13, 1, L], [14, 2, m], [10, 3, M], [12, 5, M]]) p.set(x, y, c);
      p.outline(OUT); return;
    }
    if (type === 'sword') {
      for (let i = 0; i < 4; i++) { H(2 + i, 13 - i); HD(3 + i, 13 - i); }
      for (let i = 0; i < 9; i++) { p.set(6 + i, 9 - i, m); p.set(7 + i, 9 - i, L); p.set(6 + i, 10 - i, M); }
      for (const [x, y] of [[3, 8], [4, 9], [5, 10], [6, 11], [7, 12]]) p.set(x, y, M);
    } else {
      const handleLen = type === 'shovel' ? 8 : 10;
      for (let i = 0; i < handleLen; i++) { H(2 + i, 13 - i); if (i < handleLen - 1) HD(3 + i, 13 - i); }
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const s = x - y, q = x + y; // s along handle, q perpendicular (handle at q=15)
        if (type === 'pickaxe') {
          const dx = x - 2, dy = 13 - y, d = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx) * 180 / Math.PI;
          if (d > 11.3 && d < 13.6 && ang > 12 && ang < 78) p.set(x, y, d > 12.6 ? L : (ang < 22 || ang > 68 ? M : m));
        } else if (type === 'axe') {
          if (s >= 0 && s <= 8 && q >= 7 && q <= 14 && Math.abs(s - 4) <= 1 + (14 - q) * 0.6) p.set(x, y, q <= 8 ? L : (q >= 13 ? M : m));
        } else if (type === 'shovel') {
          if (Math.abs(q - 15) <= 2 && s >= 3 && s <= 10 && !(s === 10 && Math.abs(q - 15) === 2)) p.set(x, y, s >= 9 ? L : (Math.abs(q - 15) === 2 ? M : m));
        } else if (type === 'hoe') {
          if (s >= 5 && s <= 7 && q >= 9 && q <= 15) p.set(x, y, q <= 10 ? L : m);
          if (q >= 9 && q <= 10 && s >= 3 && s <= 5) p.set(x, y, M);
        }
      }
    }
    p.outline(OUT);
  };
}
function armorIcon(slot, mat) {
  return p => {
    p.clear();
    const [m, M, L] = MAT_COL[mat];
    const shapes = {
      helmet: (x, y) => y >= 3 && y <= 10 && x >= 3 && x <= 12 && !(y >= 7 && x >= 5 && x <= 10) && !(y === 3 && (x === 3 || x === 12)),
      chestplate: (x, y) => (y >= 2 && y <= 5 && x >= 2 && x <= 13 && !(y <= 3 && x >= 6 && x <= 9)) || (y > 5 && y <= 13 && x >= 4 && x <= 11),
      leggings: (x, y) => (y >= 2 && y <= 4 && x >= 3 && x <= 12) || (y > 4 && y <= 13 && ((x >= 3 && x <= 6) || (x >= 9 && x <= 12))),
      boots: (x, y) => (y >= 7 && y <= 12 && ((x >= 2 && x <= 5) || (x >= 10 && x <= 13))) || (y >= 11 && y <= 12 && ((x >= 0 && x <= 5) || (x >= 10 && x <= 15))),
    };
    const f = shapes[slot];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (f(x, y)) {
      let c = (x + y) % 5 === 0 ? L : m;
      if (!f(x, y + 1) || !f(x + 1, y)) c = M;
      if (mat === 'chain' && (x + y) % 2 === 0) c = M;
      p.set(x, y, c);
    }
    p.outline(OUT);
  };
}
function blob(col, r = 4.5, specks = null, cx = 7.5, cy = 8) {
  return p => {
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.1) + (p.r.next() - 0.5) * 1.2;
      if (d < r) p.set(x, y, specks && p.r.chance(0.25) ? specks : vary(mul(col, d < r - 2 ? 1.1 : 0.85), p.r, 0.08));
    }
    p.outline(OUT);
  };
}
function ingot(col) {
  return p => {
    p.clear();
    for (let y = 5; y <= 10; y++) for (let x = 2; x <= 13; x++) {
      const sh = y - 5; if (x < 2 + (5 - sh) || x > 13 - sh) continue;
      p.set(x, y, y === 5 ? mul(col, 1.25) : y >= 9 ? mul(col, 0.75) : col);
    }
    p.outline(OUT);
  };
}
function gem(col, tall = false) {
  return p => {
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.abs(x - 7.5) / (tall ? 4.5 : 6) + Math.abs(y - 7.5) / 6.5;
      if (d < 1) p.set(x, y, d < 0.4 ? mul(col, 1.3) : (x < 8 ? col : mul(col, 0.8)));
    }
    p.outline(OUT);
  };
}
Object.assign(G, {
  stick: p => { p.clear(); for (let i = 0; i < 10; i++) { p.set(3 + i, 12 - i, HANDLE); p.set(4 + i, 12 - i, HANDLE_D); } p.outline(OUT); },
  coal: blob([40, 40, 40], 4.5, [90, 90, 90]), charcoal: blob([60, 45, 35], 4.5, [100, 80, 60]),
  raw_iron: blob([200, 160, 130], 4.5, [230, 200, 180]), raw_copper: blob([200, 110, 70], 4.5, [120, 190, 150]), raw_gold: blob([240, 200, 50], 4.5, [255, 240, 150]),
  iron_ingot: ingot([215, 215, 215]), copper_ingot: ingot([210, 120, 80]), gold_ingot: ingot([250, 215, 60]), blackforge_ingot: ingot([75, 65, 70]),
  iron_nugget: blob([215, 215, 215], 2.5), gold_nugget: blob([250, 215, 60], 2.5),
  diamond: gem([85, 225, 215]), emerald: gem([30, 210, 90], true),
  lapis_lazuli: blob([35, 70, 190], 4, [90, 120, 230]),
  spark: p => { p.clear(); for (let i = 0; i < 30; i++) { const a = p.r.next() * 6.28, d = p.r.next() * 5; p.set(Math.round(7.5 + Math.cos(a) * d), Math.round(8 + Math.sin(a) * d), vary([200, 10, 10], p.r, 0.2)); } },
  flint: gem([60, 60, 65], true),
  string: p => { p.clear(); for (let x = 2; x < 14; x++) p.set(x, Math.round(8 + Math.sin(x * 0.9) * 3), [235, 235, 235]); },
  wheat: p => { p.clear(); for (let b = 0; b < 4; b++) for (let i = 0; i < 11; i++) p.set(3 + b * 2 + Math.floor(i / 4), 14 - i, i > 6 ? [220, 190, 80] : [190, 160, 60]); p.outline(OUT); },
  wheat_seeds: p => { p.clear(); for (const [x, y] of [[5, 6], [9, 5], [7, 9], [10, 10], [4, 11], [8, 12]]) { p.set(x, y, [80, 170, 60]); p.set(x + 1, y, [60, 130, 40]); } },
  apple: p => { blob([210, 30, 30], 5, null, 7.5, 9)(p); p.set(8, 2, HANDLE); p.set(8, 3, HANDLE); p.set(9, 2, [60, 150, 40]); p.set(10, 2, [60, 150, 40]); },
  golden_apple: p => { blob([250, 210, 50], 5, null, 7.5, 9)(p); p.set(8, 2, HANDLE); p.set(8, 3, HANDLE); p.set(9, 2, [60, 150, 40]); },
  bread: p => { p.clear(); for (let y = 6; y < 12; y++) for (let x = 1; x < 15; x++) if (((x - 7.5) / 7) ** 2 + ((y - 8.5) / 3.2) ** 2 < 1) p.set(x, y, y < 8 ? [200, 140, 60] : [160, 100, 40]); for (const x of [4, 7, 10]) p.set(x, 7, [230, 190, 120]); p.outline(OUT); },
  carrot: p => { p.clear(); for (let i = 0; i < 10; i++) for (let w = 0; w < Math.max(1, 3 - Math.floor(i / 4)); w++) p.set(4 + i + w, 13 - i + w, [240, 140, 30]); p.set(2, 13, [60, 160, 40]); p.set(3, 14, [60, 160, 40]); p.set(2, 15, [60, 160, 40]); p.outline(OUT); },
  potato: blob([200, 165, 90], 4.2, [170, 130, 70]), baked_potato: blob([215, 160, 60], 4.2, [180, 120, 40]),
  shears: p => { p.clear(); for (let i = 0; i < 7; i++) { p.set(8 + i, 7 - i, [210, 210, 210]); p.set(7 + i, 6 - i + 2, [180, 180, 180]); } for (const [x, y] of [[3, 10], [4, 11], [5, 12], [6, 11], [5, 9], [4, 9], [7, 9], [8, 10], [9, 11]]) p.set(x, y, [180, 40, 40]); p.outline(OUT); },
  training_dummy: p => { p.clear(); for (let y = 2; y < 15; y++) p.set(7, y, HANDLE); for (let x = 3; x < 13; x++) p.set(x, 5, HANDLE); for (let y = 4; y < 11; y++) for (let x = 5; x < 10; x++) p.set(x, y, vary([200, 170, 60], p.r, 0.08)); for (let y = 1; y < 4; y++) for (let x = 6; x < 9; x++) p.set(x, y, [220, 190, 80]); p.outline(OUT); },
});
for (const it of VF.ITEM_LIST) {
  if (it.iconTemplate && !G[it.name]) {
    G[it.name] = ['helmet', 'chestplate', 'leggings', 'boots'].includes(it.iconTemplate) ? armorIcon(it.iconTemplate, it.iconMaterial) : toolIcon(it.iconTemplate, it.iconMaterial);
  }
}

// buckets
function bucketIcon(fill) {
  return p => {
    p.clear();
    for (let y = 4; y < 14; y++) { const w = 6 - Math.floor((y - 4) / 4); for (let x = 8 - w; x < 8 + w; x++) p.set(x, y, vary([170, 170, 175], p.r, 0.06)); }
    for (let x = 3; x < 13; x++) p.set(x, 4, [120, 120, 125]);
    if (fill) for (let x = 4; x < 12; x++) p.set(x, 5, vary(fill, p.r, 0.1));
    for (let x = 4; x < 12; x++) p.set(x, 2 + (x === 4 || x === 11 ? 1 : 0), [110, 110, 115]);
    p.outline(OUT);
  };
}
G.bucket = bucketIcon(null); G.water_bucket = bucketIcon([50, 90, 220]); G.lava_bucket = bucketIcon([240, 110, 20]);
G.milk_bucket = bucketIcon([245, 245, 240]);

// ---- mob drops and gear
function meat(raw, fat, bone) {
  return p => {
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = ((x - 7) / 5.5) ** 2 + ((y - 8) / 4.2) ** 2;
      if (d < 1) p.set(x, y, d > 0.65 && fat ? vary(fat, p.r, 0.05) : vary(raw, p.r, 0.1));
    }
    if (bone) for (let i = 0; i < 3; i++) { p.set(12 + i, 11 + i, bone); p.set(13 + i, 11 + i, bone); }
    p.outline(OUT);
  };
}
function drumstick(col) {
  return p => {
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (((x - 6) / 4.5) ** 2 + ((y - 6) / 4.5) ** 2 < 1) p.set(x, y, vary(col, p.r, 0.08));
    for (let i = 0; i < 5; i++) { p.set(9 + i, 9 + i, [235, 230, 215]); p.set(10 + i, 9 + i, [210, 205, 190]); }
    p.outline(OUT);
  };
}
function egg(base, spot) {
  return p => {
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = ((x - 7.5) / 4.6) ** 2 + ((y - 8.5) / (y < 8.5 ? 6.2 : 5.2)) ** 2;
      if (d < 1) p.set(x, y, spot && p.r.chance(0.22) ? vary(spot, p.r, 0.1) : vary(mul(base, x < 7 && y < 8 ? 1.12 : 1), p.r, 0.05));
    }
    p.outline(OUT);
  };
}
Object.assign(G, {
  porkchop: meat([235, 140, 140], [250, 215, 210]), cooked_porkchop: meat([190, 120, 80], [225, 190, 150]),
  beef: meat([200, 50, 50], [240, 210, 200]), cooked_beef: meat([120, 65, 40], [160, 110, 70]),
  mutton: meat([205, 75, 70], [235, 200, 190], [235, 230, 215]), cooked_mutton: meat([150, 85, 55], [190, 140, 100], [235, 230, 215]),
  chicken: drumstick([245, 205, 185]), cooked_chicken: drumstick([205, 140, 70]),
  rotten_flesh: blob([125, 135, 70], 5, [160, 90, 70]),
  spider_eye: p => { blob([150, 30, 45], 4.5)(p); p.set(7, 7, [30, 10, 10]); p.set(8, 7, [30, 10, 10]); p.set(7, 8, [30, 10, 10]); p.set(6, 6, [230, 120, 130]); },
  leather: p => { p.clear(); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (!((x === 3 || x === 12) && (y === 3 || y === 12)) && !(y === 7 && (x === 3 || x === 12))) p.set(x, y, vary([150, 90, 50], p.r, 0.1)); p.outline(OUT); },
  feather: p => { p.clear(); for (let i = 0; i < 11; i++) { const x = 3 + i, y = 13 - i; p.set(x, y, [200, 200, 200]); if (i > 2) { p.set(x - 1, y - 1, [245, 245, 245]); p.set(x + 1, y + 1, [235, 235, 235]); p.set(x - 2, y - 1, [250, 250, 250]); } } p.outline(OUT); },
  egg: egg([235, 220, 185]),
  bone: p => { p.clear(); for (let i = 0; i < 10; i++) { p.set(3 + i, 12 - i, [235, 230, 215]); p.set(4 + i, 12 - i, [210, 205, 190]); } for (const [x, y] of [[2, 12], [3, 13], [2, 13], [13, 2], [14, 3], [14, 2]]) p.set(x, y, [240, 235, 220]); p.outline(OUT); },
  gunpowder: p => { p.clear(); for (let i = 0; i < 60; i++) { const a = p.r.next() * 6.28, d = Math.sqrt(p.r.next()) * 5; p.set(Math.round(7.5 + Math.cos(a) * d), Math.round(9 + Math.sin(a) * d * 0.7), vary([90, 90, 90], p.r, 0.35)); } },
  arrow: p => { p.clear(); for (let i = 0; i < 10; i++) p.set(4 + i, 11 - i, HANDLE); for (const [x, y] of [[13, 2], [12, 2], [13, 3], [14, 1], [11, 3]]) p.set(x, y, [200, 200, 205]); for (const [x, y] of [[2, 12], [3, 13], [2, 13], [3, 11], [4, 13], [2, 11], [1, 13]]) p.set(x, y, [240, 240, 240]); p.outline(OUT); },
  bow: bowIcon(0, false), bow_pulling_0: bowIcon(1, false), bow_pulling_1: bowIcon(2, false), bow_pulling_2: bowIcon(3, false),
  bow_held: bowIcon(0, true), bow_held_pulling_0: bowIcon(1, true), bow_held_pulling_1: bowIcon(2, true), bow_held_pulling_2: bowIcon(3, true),
  pig_spawn_egg: egg([240, 165, 162], [219, 99, 95]), cow_spawn_egg: egg([68, 54, 38], [161, 161, 161]),
  sheep_spawn_egg: egg([231, 231, 231], [255, 181, 181]), chicken_spawn_egg: egg([161, 161, 161], [255, 0, 0]),
  zombie_spawn_egg: egg([0, 175, 175], [121, 156, 101]), skeleton_spawn_egg: egg([193, 193, 193], [73, 73, 73]),
  sizzler_spawn_egg: egg([60, 54, 52], [236, 126, 40]), spider_spawn_egg: egg([52, 45, 39], [168, 14, 14]),
});

// ---- beds: side (wool over a wooden frame), foot top, head top with the pillow at the head end (one per facing)
const BED_COLORS = { red: [160, 40, 40], blue: [50, 65, 165], gray: [70, 70, 76], white: [228, 228, 228] };
const BED_WOOD = [165, 125, 75];
for (const [c, col] of Object.entries(BED_COLORS)) {
  const wool = p => noisy(col, 0.05, 0.08)(p);
  G[c + '_bed_side'] = p => { wool(p); for (let y = 11; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(y === 11 ? mul(BED_WOOD, 0.75) : BED_WOOD, p.r, 0.06)); };
  G[c + '_bed_foot_top'] = p => { wool(p); for (let i = 0; i < 16; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) p.set(x, y, mul(col, 0.8)); };
  for (let f = 0; f < 4; f++) G[c + '_bed_head_top_' + f] = p => {
    G[c + '_bed_foot_top'](p);
    for (let a = 2; a <= 13; a++) for (let b = 1; b <= 5; b++) {
      const [x, y] = f === 0 ? [a, b] : f === 1 ? [15 - b, a] : f === 2 ? [a, 15 - b] : [b, a];
      p.set(x, y, vary(b === 5 || a === 2 || a === 13 ? [205, 205, 210] : [240, 240, 242], p.r, 0.03));
    }
  };
}

// ---- mob skins (16x16 tiles used on model faces)
// Each tile is stretched over a whole box face, so skins carry a soft top-lit gradient and features stay chunky.
function skin(base, amt = 0.06, blot = 0.1) {
  return p => { noisy(base, amt, blot)(p); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, mul(p.get(x, y), 1.06 - y * 0.011)); };
}
// face: skin + features drawn by fn(p)
function face(base, fn) { return p => { noisy(base, 0.05, 0.08)(p); fn(p); }; }
const rect = (p, x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) p.set(x, y, c); };
// an eye: dark w x h with a one-pixel glint in its top-left (and an optional coloured iris row under the glint)
function eye(p, x, y, w = 2, h = 2, col = [22, 18, 16], iris = null) { rect(p, x, y, x + w - 1, y + h - 1, col); if (iris) rect(p, x, y + h - 1, x + w - 1, y + h - 1, iris); p.set(x, y, [245, 245, 240]); }
// a leg: the skin with a hoof (or foot) band at the bottom
const leg = (base, hoof, rows = 3, amt = 0.06) => p => { skin(base, amt)(p); for (let y = 16 - rows; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary(y === 16 - rows ? mul(hoof, 1.2) : hoof, p.r, 0.05)); };
// fluffy wool: lumpy curls, each lit on top (tint marker: the fleece colour is applied by the model)
function wool(p) {
  const n = p.vnoise(8);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, mul([255, 255, 255], 0.8 + n[y * 16 + x] * 0.14), TINT_A);
  for (let i = 0; i < 18; i++) { const x = p.r.nextInt(15), y = p.r.nextInt(15); p.set(x, y, [255, 255, 255], TINT_A); p.set(x + 1, y, [246, 246, 246], TINT_A); p.set(x, y + 1, [218, 218, 218], TINT_A); p.set(x + 1, y + 1, [196, 196, 196], TINT_A); }
}
const SIZZ = [64, 58, 56]; // the Sizzler's charcoal hide
// glowing cracks: short wandering lines, ember orange with a hot yellow core here and there
function emberVeins(p, n) { for (let i = 0; i < n; i++) { let x = p.r.nextInt(16), y = p.r.nextInt(4); const len = 8 + p.r.nextInt(8); for (let k = 0; k < len; k++) { p.set(x, y, p.r.next() < 0.25 ? [255, 190, 90] : [214, 100, 32]); y++; x += p.r.nextInt(3) - 1; if (y > 15) break; } } }
const PIG = [238, 164, 160], COW = [86, 62, 44], COWW = [232, 228, 218], SHEEPF = [196, 170, 140], ZSK = [104, 146, 92], BONE = [210, 206, 194], CREEP = [88, 156, 74], SPID = [56, 46, 40];
Object.assign(G, {
  // pig: pink with darker blush patches and faint bristles
  mob_pig_skin: p => { skin(PIG)(p); const n = p.vnoise(4); for (let i = 0; i < 256; i++) if (n[i] > 0.7) p.set(i & 15, i >> 4, mul(p.get(i & 15, i >> 4), 0.93)); for (let i = 0; i < 14; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), mul(PIG, 1.1)); },
  mob_pig_leg: leg(PIG, [120, 78, 74]),
  mob_pig_ear: skin(mul(PIG, 0.9)),
  mob_pig_face: face(PIG, p => { eye(p, 2, 5); eye(p, 12, 5); rect(p, 1, 10, 2, 10, mul(PIG, 1.1)); rect(p, 13, 10, 14, 10, mul(PIG, 1.1)); rect(p, 1, 9, 3, 9, [240, 140, 140]); rect(p, 12, 9, 14, 9, [240, 140, 140]); }),
  mob_pig_snout: face([248, 182, 176], p => { rect(p, 0, 0, 15, 0, [255, 205, 200]); rect(p, 3, 5, 5, 10, [140, 72, 72]); rect(p, 10, 5, 12, 10, [140, 72, 72]); rect(p, 3, 5, 5, 5, [110, 52, 52]); rect(p, 10, 5, 12, 5, [110, 52, 52]); rect(p, 0, 15, 15, 15, [210, 140, 136]); }),
  // cow: dark brown hide with cream patches, a cream flamewisp, pink muzzle, horns with dark tips, an udder and a tail tuft
  mob_cow_hide: p => { skin(COW, 0.06, 0.12)(p); const n = p.vnoise(4), q = [...n].sort((a, b) => a - b), t = q[178], t2 = q[188]; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = n[y * 16 + x]; if (v > t) p.set(x, y, vary(v > t2 ? COWW : mix(COW, COWW, 0.45), p.r, 0.03)); } }, // about 30% cream patches
  mob_cow_leg: leg(COW, [40, 32, 28]),
  mob_cow_face: face(COW, p => { rect(p, 6, 0, 9, 8, COWW); rect(p, 7, 9, 8, 10, COWW); eye(p, 2, 6); eye(p, 12, 6); rect(p, 2, 5, 3, 5, mul(COW, 0.7)); rect(p, 12, 5, 13, 5, mul(COW, 0.7)); }),
  mob_cow_muzzle: face([214, 170, 160], p => { rect(p, 0, 0, 15, 1, [236, 196, 186]); rect(p, 3, 5, 5, 9, [96, 62, 58]); rect(p, 10, 5, 12, 9, [96, 62, 58]); rect(p, 0, 14, 15, 15, [180, 136, 128]); }),
  mob_cow_horn: p => { skin([226, 218, 196])(p); for (let y = 0; y < 5; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([120, 110, 96], p.r, 0.05)); },
  mob_cow_udder: skin([236, 170, 168]),
  mob_cow_tuft: skin([40, 30, 24], 0.1),
  // sheep: lumpy fleece, a tan face with dark eyes and a soft nose, dark hooves
  mob_sheep_wool: wool,
  mob_sheep_skin: skin(SHEEPF),
  mob_sheep_leg: leg(SHEEPF, [72, 60, 52]),
  mob_sheep_face: face(SHEEPF, p => { eye(p, 2, 6, 2, 2, [26, 22, 18], [120, 90, 40]); eye(p, 12, 6, 2, 2, [26, 22, 18], [120, 90, 40]); rect(p, 5, 10, 10, 13, [226, 196, 180]); rect(p, 6, 11, 6, 11, [110, 80, 72]); rect(p, 9, 11, 9, 11, [110, 80, 72]); rect(p, 7, 13, 8, 13, [150, 110, 100]); }),
  // chicken: white feathers in scalloped rows, a red comb and wattle, an orange beak and scaly yellow feet
  mob_chicken_body: p => { skin([246, 246, 240], 0.03, 0.05)(p); for (let y = 2; y < 16; y += 4) for (let x = (y >> 2) % 2 * 2; x < 16; x += 4) { p.set(x, y, [214, 212, 204]); p.set(x + 1, y + 1, [214, 212, 204]); p.set(x + 2, y, [214, 212, 204]); } },
  mob_chicken_face: face([246, 246, 240], p => { eye(p, 2, 4, 2, 2, [20, 18, 14]); eye(p, 12, 4, 2, 2, [20, 18, 14]); }),
  mob_chicken_beak: p => { skin([246, 172, 36])(p); rect(p, 0, 8, 15, 8, [190, 120, 20]); },
  mob_chicken_wattle: skin([206, 36, 32]), mob_chicken_leg: p => { skin([232, 168, 44])(p); for (let y = 1; y < 16; y += 3) rect(p, 0, y, 15, y, [196, 130, 30]); },
  mob_chicken_tail: p => { skin([236, 236, 230], 0.03)(p); for (let x = 1; x < 16; x += 3) rect(p, x, 0, x, 15, [205, 203, 195]); },
  // zombie: mottled grey-green skin with darker bruises, a torn rust tunic, patched grey-brown trousers, sunken pale eyes
  mob_zombie_skin: p => { skin(ZSK, 0.07, 0.14)(p); for (let i = 0; i < 6; i++) { const x = p.r.nextInt(15), y = p.r.nextInt(15); rect(p, x, y, x + 1, y, mul(ZSK, 0.74)); } },
  mob_zombie_face: face(ZSK, p => {
    rect(p, 2, 5, 5, 8, mul(ZSK, 0.6)); rect(p, 10, 5, 13, 8, mul(ZSK, 0.6)); // sunken sockets
    rect(p, 3, 6, 4, 7, [210, 220, 170]); rect(p, 11, 6, 12, 7, [210, 220, 170]); p.set(4, 7, [40, 50, 30]); p.set(11, 7, [40, 50, 30]);
    rect(p, 7, 8, 8, 9, mul(ZSK, 0.78)); rect(p, 4, 11, 11, 13, [44, 30, 28]); rect(p, 5, 11, 5, 11, [200, 196, 170]); rect(p, 9, 11, 9, 11, [200, 196, 170]); rect(p, 4, 13, 11, 13, mul(ZSK, 0.7));
  }),
  mob_zombie_hair: face(ZSK, p => { for (let x = 0; x < 16; x++) { const h = 3 + (x * 7 % 3); for (let y = 0; y < h; y++) p.set(x, y, vary([52, 44, 34], p.r, 0.12)); } }),
  mob_zombie_shirt: p => { skin([150, 84, 52], 0.07, 0.12)(p); for (let x = 0; x < 16; x++) { if (x % 5 === 2) rect(p, x, 12, x, 15, ZSK); p.set(x, 15, mul(ZSK, 0.9)); } for (let y = 0; y < 16; y += 2) p.set(7, y, [110, 60, 36]); rect(p, 10, 4, 12, 6, mul(ZSK, 0.9)); },
  mob_zombie_pants: p => { skin([98, 90, 80], 0.07, 0.12)(p); rect(p, 9, 5, 13, 9, [120, 104, 70]); for (const y of [5, 9]) rect(p, 9, y, 13, y, [76, 66, 46]); for (let y = 0; y < 16; y += 3) p.set(8, y, [70, 62, 54]); rect(p, 0, 14, 15, 15, [60, 54, 48]); },
  // skeleton: weathered bone with hairline cracks; the skull has deep sockets, a nose cavity and a row of teeth
  mob_skeleton_bone: p => { skin(BONE, 0.05, 0.12)(p); crack(p, BONE, 4, 0.66); rect(p, 0, 0, 15, 0, mul(BONE, 1.08)); rect(p, 0, 15, 15, 15, mul(BONE, 0.85)); },
  mob_skeleton_face: face(BONE, p => {
    rect(p, 2, 4, 6, 8, [34, 30, 30]); rect(p, 9, 4, 13, 8, [34, 30, 30]); rect(p, 2, 4, 6, 4, mul(BONE, 0.7)); rect(p, 9, 4, 13, 4, mul(BONE, 0.7));
    p.set(4, 6, [180, 40, 30]); p.set(11, 6, [180, 40, 30]); // faint embers deep in the sockets
    rect(p, 7, 9, 8, 10, [54, 48, 46]); rect(p, 3, 12, 12, 13, [40, 36, 34]); for (let x = 3; x <= 12; x += 2) p.set(x, 12, BONE); rect(p, 3, 14, 12, 14, mul(BONE, 0.82));
  }),
  mob_skeleton_ribs: p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const spine = x === 7 || x === 8, rib = y % 3 === 1 && y < 11 && x > 0 && x < 15, pelvis = y >= 12 && y <= 14; if (spine || rib || pelvis) p.set(x, y, vary(rib && (x === 1 || x === 14) ? mul(BONE, 0.85) : y % 3 === 2 && !spine ? mul(BONE, 0.8) : BONE, p.r, 0.04)); } },
  // sizzler (the Sizzler, redesigned 2026-12-20 so it is the game's own): a squat charcoal walking powder keg, cracked with
  // glowing ember veins; a burning core shows through the belly plate, one slit-pupilled amber eye, a twisted fuse wick
  mob_sizzler_skin: p => { skin(SIZZ, 0.07, 0.14)(p); emberVeins(p, 3); for (let i = 0; i < 14; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [112, 104, 98]); },
  mob_sizzler_leg: p => { leg(mul(SIZZ, 0.85), [30, 26, 25], 2)(p); emberVeins(p, 1); },
  mob_sizzler_face: p => {
    skin(SIZZ, 0.06, 0.1)(p);
    for (let y = 3; y <= 11; y++) for (let x = 3; x <= 12; x++) {           // one big round eye in a dark socket
      const d = Math.hypot(x - 7.5, (y - 7) * 1.15);
      if (d < 4.8) p.set(x, y, d > 3.9 ? [26, 22, 21] : d > 2.6 ? [236, 156, 44] : [255, 214, 110]);
    }
    rect(p, 7, 4, 8, 10, [18, 12, 10]); p.set(6, 5, [255, 250, 230]);         // slit pupil and a glint
    for (let x = 4; x <= 11; x++) p.set(x, 13 + (x % 2), [214, 104, 34]);     // a zigzag ember seam for a mouth
  },
  mob_sizzler_belly: p => {
    G.mob_sizzler_skin(p);
    for (let y = 2; y <= 14; y++) for (let x = 2; x <= 13; x++) {             // the burning core behind a cracked plate
      const d = Math.hypot(x - 7.5, y - 8.5);
      if (d < 5.2) p.set(x, y, d > 4.3 ? [34, 29, 27] : d > 3.1 ? vary([222, 108, 32], p.r, 0.08) : d > 1.6 ? [255, 168, 64] : [255, 236, 168]);
    }
    rect(p, 2, 8, 13, 8, [34, 29, 27]); rect(p, 7, 3, 8, 14, [34, 29, 27]);    // the plate's cross bars
  },
  mob_sizzler_fuse: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary((x + y) % 4 < 2 ? [176, 146, 96] : [104, 80, 50], p.r, 0.05)); },
  mob_sizzler_spark: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); p.set(x, y, d < 3 ? [255, 252, 230] : d < 6 ? [255, 214, 96] : [246, 140, 40]); } },
  // spider: bristly dark brown with a pale chevron on the abdomen; eight eyes in two rows; banded legs; hooked fangs
  mob_spider_body: p => { noisy(SPID, 0.1, 0.16)(p); for (let i = 0; i < 40; i++) { const x = p.r.nextInt(16), y = p.r.nextInt(15); p.set(x, y, [34, 28, 24]); p.set(x, y + 1, [74, 64, 56]); } },
  mob_spider_back: p => { G.mob_spider_body(p); for (let i = 0; i < 3; i++) { const y = 2 + i * 4; for (let k = 0; k < 4; k++) { p.set(7 - k, y + k, [150, 120, 92]); p.set(8 + k, y + k, [150, 120, 92]); } } },
  mob_spider_face: p => {
    G.mob_spider_body(p); const R = [226, 30, 24], Rd = [140, 14, 12];
    for (const [x, y] of [[3, 4], [11, 4], [5, 5], [9, 5]]) { rect(p, x, y, x + 1, y + 1, Rd); p.set(x, y, R); p.set(x, y, [255, 140, 120]); }
    for (const [x, y] of [[2, 8], [12, 8], [5, 9], [9, 9]]) { rect(p, x, y, x + 1, y, Rd); p.set(x, y, R); }
  },
  mob_spider_leg: p => { skin([48, 40, 35], 0.1, 0.1)(p); for (let x = 3; x < 16; x += 5) rect(p, x, 0, x, 15, [86, 70, 56]); },
  mob_spider_fang: skin([30, 24, 20], 0.08),
  mob_arrow: p => { noisy([140, 105, 60], 0.06, 0.1)(p); rect(p, 0, 0, 2, 15, [220, 220, 220]); rect(p, 13, 0, 15, 15, [170, 170, 175]); },
  mob_bow: skin([120, 85, 45], 0.08, 0.1),
});

// ---- fire, stronghold / hushed city / tide temple / ruined portal blocks, sky
const DSB = [70, 70, 76], DSM = [40, 40, 46];
Object.assign(G, {
  fire: p => { // flames rise from the bottom: taller tongues in the middle, white-yellow core fading to red tips
    p.clear();
    const h = []; for (let x = 0; x < 16; x++) h.push(6 + Math.round(8 * Math.abs(Math.sin(x * 0.85 + 1.3)) * (0.6 + p.r.next() * 0.4)));
    for (let x = 0; x < 16; x++) for (let y = 15; y > 15 - h[x]; y--) {
      const t = (15 - y) / h[x];
      if (t > 0.85 && p.r.chance(0.5)) continue;
      p.set(x, y, vary(t < 0.3 ? [255, 235, 140] : t < 0.6 ? [250, 170, 40] : [220, 80, 20], p.r, 0.08));
    }
  },
  cinderstone: p => { noisy([110, 45, 45], 0.1, 0.2)(p); for (let i = 0; i < 40; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), vary([80, 30, 30], p.r, 0.1)); },
  tearstone: p => { G.obsidian(p); for (let i = 0; i < 18; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), vary([140, 40, 230], p.r, 0.2)); },
  starstone: speckled([220, 222, 160], [195, 195, 135], 0.25),
  star_portal_frame_top: p => { G.starstone(p); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) p.set(x, y, vary((x + y) % 5 === 0 ? [40, 90, 80] : [55, 110, 95], p.r, 0.08)); },
  star_portal_frame_side: p => { G.starstone(p); for (let x = 0; x < 16; x++) for (let y = 0; y < 3; y++) p.set(x, y, vary([55, 110, 95], p.r, 0.08)); },
  seeker_eye_block: p => { noisy([40, 120, 100], 0.08, 0.15)(p); for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) p.set(x, y, (x - 7.5) ** 2 + (y - 7.5) ** 2 < 5 ? [20, 30, 25] : [120, 200, 150]); },
  iron_bars: p => { p.clear(); for (const x of [0, 5, 10, 15]) for (let y = 0; y < 16; y++) { p.set(x, y, vary([170, 170, 172], p.r, 0.05)); if (x < 15) p.set(x + 1, y, [110, 110, 112]); } for (const y of [0, 15]) for (let x = 0; x < 16; x++) p.set(x, y, [150, 150, 152]); },
  tidestone: p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(mix([90, 160, 140], [120, 110, 160], n[i]), p.r, 0.06)); },
  tidestone_bricks: bricks([100, 170, 155], [60, 115, 105], 4, 8),
  dark_tidestone: bricks([50, 90, 75], [35, 60, 50], 8, 8),
  tide_lantern: p => { noisy([215, 230, 225], 0.04, 0.08)(p); for (let i = 0; i < 16; i++) { p.set(i, i, [170, 205, 200]); p.set(15 - i, i, [170, 205, 200]); } for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) p.set(x, y, vary([250, 255, 250], p.r, 0.02)); },
  sponge: p => { noisy([200, 190, 70], 0.06, 0.1)(p); for (let i = 0; i < 26; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [150, 140, 40]); },
  wet_sponge: p => { noisy([170, 165, 60], 0.06, 0.1)(p); for (let i = 0; i < 30; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [110, 120, 40]); },
  polished_darkslate: bordered([75, 75, 80], [55, 55, 60]),
  darkslate_bricks: bricks(DSB, DSM, 4, 8),
  cracked_darkslate_bricks: bricks(DSB, DSM, 4, 8, (p, x, y) => (Math.abs(x - 4 - (y >> 1)) < 1 && y > 1 && y < 14) ? [25, 25, 30] : null),
  darkslate_tiles: bricks([60, 60, 66], [30, 30, 34], 4, 4),
  chiseled_darkslate: bordered([65, 65, 70], [45, 45, 50], (x, y) => (x === 4 || x === 11 || y === 4 || y === 11) && x > 3 && x < 12 && y > 3 && y < 12 ? [40, 40, 45] : null),
  hush: p => { const n = p.vnoise(4); for (let i = 0; i < 256; i++) p.set(i & 15, i >> 4, vary(n[i] > 0.72 ? [30, 140, 150] : n[i] > 0.6 ? [15, 60, 75] : [8, 30, 40], p.r, 0.12)); },
  hush_sensor_side: p => { G.hush(p); for (let y = 0; y < 3; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([20, 80, 90], p.r, 0.1)); },
  hush_sensor_top: p => { G.hush(p); for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11]]) for (let k = 0; k < 2; k++) { p.set(x + k, y, [60, 230, 230]); p.set(x, y + k, [60, 230, 230]); } },
  hush_shrieker_side: p => { G.hush(p); for (let y = 0; y < 6; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([215, 210, 190], p.r, 0.05)); },
  hush_shrieker_top: p => { G.hush(p); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); if (d > 5.5) p.set(x, y, vary([215, 210, 190], p.r, 0.05)); else if (d < 3) p.set(x, y, vary([40, 200, 190], p.r, 0.1)); } },
  wraith_lantern: p => { p.clear(); for (let y = 2; y < 15; y++) for (let x = 3; x < 13; x++) { const e = x === 3 || x === 12 || y === 2 || y === 14; p.set(x, y, e ? vary([60, 62, 70], p.r, 0.05) : vary([90, 220, 230], p.r, 0.1)); } for (let x = 5; x < 11; x++) p.set(x, 0, [60, 62, 70]); p.set(5, 1, [60, 62, 70]); p.set(10, 1, [60, 62, 70]); },
  sky_sun: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); p.set(x, y, d < 4 ? [255, 255, 235] : d < 6 ? [255, 240, 160] : [255, 210, 90], d < 6 ? 255 : 150); } },
  sky_moon: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); if (d < 5) p.set(x, y, vary(p.r.chance(0.15) ? [175, 180, 195] : [225, 228, 240], p.r, 0.03)); else p.set(x, y, [200, 210, 240], 110); } },
  sky_cloud: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, [255, 255, 255], 215); },
  sky_star: p => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) p.set(x, y, [255, 255, 255]); },
  // items
  flint_and_steel: p => {
    p.clear();
    for (let y = 2; y < 9; y++) for (let x = 2; x < 9; x++) if ((x - 5) ** 2 + (y - 5) ** 2 < 10 && !((x - 5) ** 2 + (y - 5) ** 2 < 3)) p.set(x, y, vary([190, 190, 195], p.r, 0.06));
    for (let i = 0; i < 4; i++) { p.set(7 + i, 7 + i, [150, 150, 155]); p.set(8 + i, 7 + i, [120, 120, 125]); }
    for (let y = 8; y < 14; y++) for (let x = 9; x < 14; x++) if (x + y > 18 && x + y < 26) p.set(x, y, vary([65, 65, 72], p.r, 0.1));
    p.outline(OUT);
  },
  fire_charge: p => { blob([70, 40, 25], 5)(p); for (let i = 0; i < 22; i++) { const a = p.r.next() * 6.28, d = p.r.next() * 4; p.set(Math.round(7.5 + Math.cos(a) * d), Math.round(8 + Math.sin(a) * d), vary(p.r.chance(0.5) ? [250, 150, 30] : [200, 60, 20], p.r, 0.1)); } },
  flamewisp_powder: p => { p.clear(); for (let i = 0; i < 55; i++) { const a = p.r.next() * 6.28, d = Math.sqrt(p.r.next()) * 5; p.set(Math.round(7.5 + Math.cos(a) * d), Math.round(9 + Math.sin(a) * d * 0.7), vary(p.r.chance(0.4) ? [255, 220, 60] : [240, 150, 20], p.r, 0.15)); } },
  // enchanting & co. (blocks)
  enchanting_table_top: p => {
    speckled([22, 18, 32], [60, 40, 90], 0.12)(p);
    for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) p.set(x, y, vary([150, 30, 40], p.r, 0.08));
    for (let y = 5; y < 11; y++) for (let x = 4; x < 12; x++) p.set(x, y, x === 7 || x === 8 ? [120, 70, 30] : vary([230, 225, 205], p.r, 0.04));
    for (const [x, y] of [[0, 0], [15, 0], [0, 15], [15, 15]]) p.set(x, y, [90, 220, 210]);
  },
  enchanting_table_side: p => {
    speckled([22, 18, 32], [60, 40, 90], 0.15)(p);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) p.set(x, y, vary([150, 30, 40], p.r, 0.08));
    for (let x = 0; x < 16; x += 3) p.set(x, 4, [200, 170, 60]);
  },
  enchanting_table_bottom: speckled([22, 18, 32], [60, 40, 90], 0.15),
  anvil: p => { noisy([68, 68, 72], 0.05, 0.1)(p); for (let i = 0; i < 16; i++) { p.set(i, 0, [90, 90, 95]); p.set(i, 15, [45, 45, 50]); } },
  anvil_top: p => { noisy([88, 88, 92], 0.04, 0.08)(p); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (x < 2 || x > 13) p.set(x, y, [60, 60, 64]); },
  chipped_anvil_top: p => { G.anvil_top(p); for (const [x, y] of [[5, 4], [6, 5], [6, 6], [10, 10], [11, 11], [9, 11]]) p.set(x, y, [35, 35, 38]); },
  damaged_anvil_top: p => { G.anvil_top(p); let x = 4, y = 2; for (let i = 0; i < 12; i++) { p.set(x, y, [30, 30, 33]); y++; x += p.r.chance(0.5) ? 1 : 0; } x = 11; y = 8; for (let i = 0; i < 7; i++) { p.set(x, y, [30, 30, 33]); y++; x -= p.r.chance(0.5) ? 1 : 0; } },
  grindstone_side: p => { noisy([150, 148, 145], 0.04, 0.08)(p); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (Math.abs(d - 5) < 0.6 || Math.abs(d - 2.5) < 0.5) p.set(x, y, [120, 118, 115]); } },
  frosted_ice: p => { noisy([165, 200, 252], 0.05, 0.08)(p); for (let i = 0; i < 40; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [225, 240, 255]); },
  wraith_sand: p => { noisy([82, 62, 50], 0.07, 0.12)(p); for (let k = 0; k < 3; k++) { const x = 1 + p.r.nextInt(11), y = 1 + p.r.nextInt(11); for (const [dx, dy] of [[0, 0], [3, 0], [1, 2], [2, 2]]) p.set(x + dx, y + dy, [45, 32, 26]); } },
  wraith_soil: p => { noisy([75, 57, 44], 0.07, 0.15)(p); for (let i = 0; i < 20; i++) p.set(p.r.nextInt(16), p.r.nextInt(16), [55, 40, 30]); },
  xp_orb: p => { p.clear(); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < 6.5) p.set(x, y, d < 3 ? [255, 255, 230] : d < 5 ? [220, 255, 120] : [120, 200, 40]); } },
  // enchanting & co. (items)
  paper: p => { p.clear(); for (let y = 2; y < 14; y++) for (let x = 3; x < 13; x++) p.set(x + (y > 8 ? 0 : 0), y, vary([235, 235, 225], p.r, 0.03)); for (let x = 5; x < 11; x++) { p.set(x, 5, [190, 190, 180]); p.set(x, 8, [190, 190, 180]); p.set(x, 11, [190, 190, 180]); } p.outline(OUT); },
  book: p => { p.clear(); for (let y = 2; y < 14; y++) for (let x = 3; x < 13; x++) p.set(x, y, x > 10 ? [235, 230, 215] : vary([120, 70, 35], p.r, 0.06)); for (let y = 2; y < 14; y++) p.set(3, y, [80, 45, 20]); p.outline(OUT); },
  enchanted_book: p => { p.clear(); for (let y = 2; y < 14; y++) for (let x = 3; x < 13; x++) p.set(x, y, x > 10 ? [235, 230, 215] : vary([130, 40, 110], p.r, 0.06)); for (let y = 2; y < 14; y++) p.set(3, y, [90, 25, 80]); for (const [x, y] of [[6, 5], [7, 6], [8, 7], [7, 8], [6, 9], [5, 7]]) p.set(x, y, [240, 200, 60]); p.outline(OUT); },
  experience_bottle: p => { p.clear(); for (let y = 6; y < 15; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 7.5, (y - 10.5) * 1.1) < 4.6) p.set(x, y, y > 7 ? vary([170, 240, 70], p.r, 0.1) : [200, 230, 240]); for (let y = 2; y < 6; y++) for (let x = 6; x < 10; x++) p.set(x, y, y === 2 ? [140, 100, 60] : [200, 230, 240]); p.set(6, 9, [255, 255, 210]); p.set(6, 10, [255, 255, 210]); p.outline(OUT); },
  mace: p => {
    p.clear();
    for (let i = 0; i < 9; i++) { p.set(2 + i, 13 - i, [90, 90, 95]); p.set(3 + i, 13 - i, [60, 60, 65]); }
    for (let y = 1; y < 7; y++) for (let x = 9; x < 15; x++) p.set(x, y, vary(x + y < 13 ? [125, 125, 130] : [80, 80, 86], p.r, 0.06));
    for (const [x, y] of [[8, 1], [15, 3], [11, 0], [12, 7], [8, 5]]) p.set(x, y, [150, 150, 155]);
    for (const [x, y] of [[2, 13], [3, 13], [2, 12]]) p.set(x, y, [200, 160, 60]);
    p.outline(OUT);
  },
  saddle: p => {
    p.clear();
    for (let y = 4; y < 11; y++) for (let x = 2; x < 14; x++) if (!(y < 6 && x > 4 && x < 11) && !(y > 8 && (x < 4 || x > 11))) p.set(x, y, vary(y < 6 ? [150, 85, 40] : [120, 65, 30], p.r, 0.06));
    for (let y = 10; y < 14; y++) { p.set(3, y, [90, 90, 95]); p.set(12, y, [90, 90, 95]); }
    p.set(2, 13, [160, 160, 165]); p.set(4, 13, [160, 160, 165]); p.set(11, 13, [160, 160, 165]); p.set(13, 13, [160, 160, 165]);
    p.outline(OUT);
  },
  ...(() => { // horse armor: a side view of a barded horse's head and chest plate
    const o = {};
    for (const [n, c] of [['leather', [140, 90, 50]], ['iron', [205, 205, 212]], ['golden', [240, 200, 70]], ['diamond', [95, 220, 210]]]) o[n + '_horse_armor'] = p => {
      p.clear();
      const d = c.map(v => Math.round(v * 0.68));
      for (let y = 7; y < 14; y++) for (let x = 2; x < 12; x++) if (!(y > 11 && x > 4 && x < 9)) p.set(x, y, vary(y < 9 ? c : (x + y) % 4 ? c : d, p.r, 0.05)); // body plate
      for (let y = 2; y < 9; y++) for (let x = 9; x < 14; x++) if (x - 9 < y - 1) p.set(x, y, vary(c, p.r, 0.05)); // neck
      for (let y = 2; y < 6; y++) for (let x = 11; x < 16; x++) p.set(x, y, vary(x > 13 ? d : c, p.r, 0.05)); // face plate
      p.set(12, 3, [30, 30, 30]); p.set(11, 1, d); p.set(12, 1, d);
      for (let x = 2; x < 12; x++) p.set(x, 9, d); // strap line
      p.outline(OUT);
    };
    return o;
  })(),
  blackforge_upgrade_smithing_template: p => { // a dark slab with a blackforge-coloured mark
    p.clear();
    for (let y = 2; y < 14; y++) for (let x = 3; x < 13; x++) if (!((x === 3 || x === 12) && (y === 2 || y === 13))) p.set(x, y, vary(x + y < 12 ? [92, 84, 82] : [64, 58, 58], p.r, 0.06));
    for (let y = 5; y < 11; y++) for (let x = 6; x < 10; x++) if (Math.abs(x - 7.5) + Math.abs(y - 7.5) < 3.2) p.set(x, y, vary(y < 8 ? [120, 96, 92] : [74, 54, 50], p.r, 0.05));
    p.set(7, 4, [160, 120, 60]); p.set(8, 11, [160, 120, 60]);
    p.outline([20, 16, 16]);
  },
  ballast_core: p => { p.clear(); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) p.set(x, y, vary(y < 6 ? [110, 110, 118] : x > 9 ? [55, 55, 62] : [80, 80, 88], p.r, 0.06)); for (const [x, y] of [[7, 8], [8, 8], [7, 9], [8, 9]]) p.set(x, y, [40, 40, 46]); p.outline(OUT); },
  crossbow: p => { // stock along the diagonal, limbs across it near the front, string behind
    p.clear();
    for (let i = 0; i < 11; i++) { p.set(2 + i, 13 - i, HANDLE); p.set(3 + i, 13 - i, HANDLE_D); }
    for (let i = -4; i <= 4; i++) p.set(11 + i, 4 + i - (Math.abs(i) > 2 ? Math.sign(i) * 0 : 0) + (Math.abs(i) >= 3 ? 1 : 0), [105, 105, 112]);
    for (let i = -3; i <= 3; i++) p.set(9 + i, 6 + i, [220, 220, 220]);
    p.outline(OUT);
  },
  trident: p => {
    p.clear();
    for (let i = 0; i < 10; i++) { p.set(2 + i, 13 - i, [70, 150, 140]); p.set(3 + i, 13 - i, [45, 110, 100]); }
    for (const [x, y] of [[11, 2], [12, 1], [13, 0], [12, 4], [13, 4], [14, 4], [15, 4], [11, 3], [10, 2], [9, 1], [13, 2], [14, 1]]) p.set(x, y, [120, 220, 210]);
    p.outline(OUT);
  },
  fishing_rod: p => {
    p.clear();
    for (let i = 0; i < 12; i++) { p.set(2 + i, 14 - i, HANDLE); if (i < 4) p.set(3 + i, 14 - i, HANDLE_D); }
    for (let y = 3; y < 13; y++) p.set(13, y, [200, 200, 200]);
    p.set(13, 13, [160, 160, 165]); p.set(12, 13, [160, 160, 165]);
    p.outline(OUT);
  },
  carrot_on_a_stick: p => { // the rod with a carrot dangling from the line
    p.clear();
    for (let i = 0; i < 12; i++) { p.set(2 + i, 14 - i, HANDLE); if (i < 4) p.set(3 + i, 14 - i, HANDLE_D); }
    for (let y = 3; y < 8; y++) p.set(13, y, [200, 200, 200]);
    for (let y = 8; y < 15; y++) for (let x = 12; x < 15; x++) if (Math.abs(x - 13) <= (y < 12 ? 1 : 0)) p.set(x, y, vary([235, 130, 30], p.r, 0.08));
    p.set(12, 7, [70, 150, 40]); p.set(14, 7, [70, 150, 40]); p.set(13, 7, [90, 170, 50]);
    p.outline(OUT);
  },
  gloam_fungus_on_a_stick: p => { // the rod with a teal fungus cap dangling from the line
    p.clear();
    for (let i = 0; i < 12; i++) { p.set(2 + i, 14 - i, HANDLE); if (i < 4) p.set(3 + i, 14 - i, HANDLE_D); }
    for (let y = 3; y < 9; y++) p.set(13, y, [200, 200, 200]);
    for (let x = 11; x < 16; x++) p.set(x, 9, vary([40, 150, 140], p.r, 0.08));
    for (let x = 12; x < 15; x++) p.set(x, 10, vary([26, 110, 104], p.r, 0.08));
    p.set(12, 9, [90, 210, 190]); p.set(13, 11, [200, 120, 70]); p.set(13, 12, [200, 120, 70]);
    p.outline(OUT);
  },
  seeker_eye: p => { blob([40, 120, 100], 5)(p); for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) if ((x - 7.5) ** 2 + (y - 8) ** 2 < 6) p.set(x, y, [150, 220, 160]); for (let y = 6; y < 10; y++) p.set(7, y, [15, 25, 20]); p.set(8, 7, [15, 25, 20]); p.set(8, 8, [15, 25, 20]); },
});

// register every generator name -> tile index (works without a DOM)
Object.keys(G).forEach(reg);

function uv(name) {
  const i = index[name];
  if (i === undefined) { console.warn('missing texture', name); return uv('stone'); }
  const e = 0.0004;
  const u0 = (i % GRID) / GRID, v0 = Math.floor(i / GRID) / GRID;
  return [u0 + e, v0 + e, u0 + 1 / GRID - e, v0 + 1 / GRID - e];
}

// Build atlas canvas (browser only)
function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  for (const name of names) G[name](new P(img.data, index[name], name));
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---- UI icons: isometric cubes for blocks, flat sprites for items ----------------
const DEFAULT_TINT = { 1: [0.57, 0.74, 0.35], 2: [0.47, 0.67, 0.19], 3: [0.25, 0.46, 0.89], 4: [0.5, 0.65, 0.33], 5: [0.38, 0.6, 0.38] };
function tileCanvas(atlas, name, tintId) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const x = c.getContext('2d');
  const i = index[name];
  x.drawImage(atlas, (i % GRID) * 16, Math.floor(i / GRID) * 16, 16, 16, 0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16);
  const tint = DEFAULT_TINT[tintId];
  for (let k = 0; k < d.data.length; k += 4) {
    if (d.data[k + 3] === TINT_A || (d.data[k + 3] > 150 && d.data[k + 3] < 230)) {
      const t = tint || [1, 1, 1];
      d.data[k] *= t[0]; d.data[k + 1] *= t[1]; d.data[k + 2] *= t[2]; d.data[k + 3] = 255;
    }
  }
  x.putImageData(d, 0, 0);
  return c;
}
const ICON = 32;
function buildIcons(atlas) {
  const ids = VF.ITEM_LIST.map(it => it.id), extra = VF.EXTRA_ICONS || [];
  const cols = 32, rows = Math.ceil((ids.length + extra.length) / cols);
  const canvas = document.createElement('canvas'); canvas.width = cols * ICON; canvas.height = rows * ICON;
  const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
  const pos = {};
  VF.ITEM_LIST.forEach((it, n) => {
    const ox = (n % cols) * ICON, oy = Math.floor(n / cols) * ICON;
    pos[it.id] = [ox, oy];
    if (it.isBlock) {
      const b = VF.BLOCKS[it.block];
      if (b.icon) { ctx.drawImage(tileCanvas(atlas, b.icon, 0), ox, oy, ICON, ICON); return; } // (spark parts with their own icon)
      const flatModels = ['cross', 'torch', 'door', 'flat', 'vine', 'pane', 'fence', 'lantern'];
      if (flatModels.includes(b.model)) {
        let tn = b.model === 'door' ? b.tex.top : b.model === 'fence' ? null : VF.faceTexName(b, 4, 0);
        if (b.crop) tn = b.crop.tex[7];
        if (tn) { ctx.drawImage(tileCanvas(atlas, tn, b.tintId), ox, oy, ICON, ICON); return; }
      }
      // isometric cube
      const im = b.iconMeta !== undefined ? b.iconMeta : b.facing ? 2 : 0;
      const hFrac = b.rs === 'plate' ? 0.12 : b.rs === 'daylight' ? 0.375 : b.model === 'bed' ? 0.5625 : b.model === 'slab' || b.model === 'sensor' ? 0.5 : b.model === 'frame' ? 0.8125 : (b.model === 'carpet' || b.model === 'plate') ? 0.12 : b.model === 'snow' ? 0.2 : b.model === 'fence' ? 1 : 1;
      const top = tileCanvas(atlas, VF.faceTexName(b, 2, b.facing6 ? im : 0), b.tintId);
      const left = tileCanvas(atlas, VF.faceTexName(b, 4, im), b.name === 'grass_block' ? 0 : b.tintId);
      const right = tileCanvas(atlas, VF.faceTexName(b, 0, im), b.name === 'grass_block' ? 0 : b.tintId);
      const s = ICON / 2 - 1, cx = ox + ICON / 2, cy = oy + 2 + (1 - hFrac) * s * 0.9;
      const hh = s * hFrac * 1.15;
      ctx.save();
      // top face
      ctx.setTransform(s / 16, s / 32, -s / 16, s / 32, cx, cy); ctx.drawImage(top, 0, 0);
      // left face
      ctx.setTransform(s / 16, s / 32, 0, hh / 16, cx - s, cy + s / 2); ctx.drawImage(left, 0, 0, 16, 16);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, 16, 16);
      // right face
      ctx.setTransform(s / 16, -s / 32, 0, hh / 16, cx, cy + s); ctx.drawImage(right, 0, 0, 16, 16);
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, 16, 16);
      ctx.restore();
    } else {
      ctx.drawImage(tileCanvas(atlas, it.icon, 0), ox, oy, ICON, ICON);
    }
  });
  // extra icons keyed by string (VF.iconKey(stack)): potions tinted by their effect (brewing.js)
  extra.forEach((ex, k) => {
    const n = VF.ITEM_LIST.length + k, ox = (n % cols) * ICON, oy = Math.floor(n / cols) * ICON;
    pos[ex.key] = [ox, oy];
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d'), d = x.createImageData(16, 16);
    ex.draw((px, py, rgb, a) => { if (px < 0 || py < 0 || px > 15 || py > 15) return; const i = (py * 16 + px) * 4; d.data[i] = rgb[0]; d.data[i + 1] = rgb[1]; d.data[i + 2] = rgb[2]; d.data[i + 3] = a === undefined ? 255 : a; });
    x.putImageData(d, 0, 0);
    ctx.drawImage(c, ox, oy, ICON, ICON);
  });
  // The sheet goes to CSS as a short blob: URL. A data: URL is megabytes of text, and every inventory slot that set it
  // as its background made the browser parse all of it again (opening the creative inventory took seconds).
  const data = canvas.toDataURL();
  let url = data;
  try {
    const bin = atob(data.slice(data.indexOf(',') + 1)), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  } catch (e) { /* fall back to the data URL */ }
  return { canvas, pos, url, dataUrl: data };
}

// later scripts (mobtex.js) register more tiles before the atlas is built
// Mob tiles from later scripts get the same soft top-lit shading as the core mob skins (art direction: light from the
// top left). Cut-out pixels, tint markers and bright (glowing) pixels are left alone.
function litMob(fn) {
  return p => {
    fn(p);
    for (let y = 0; y < 16; y++) {
      const f = 1.05 - y * 0.009;
      for (let x = 0; x < 16; x++) { const c = p.get(x, y); if (c[3] === 255 && c[0] + c[1] + c[2] < 690) p.set(x, y, [c[0] * f, c[1] * f, c[2] * f]); }
    }
  };
}
function add(name, fn) { G[name] = name.startsWith('mob_') && !name.startsWith('mob_vp_') ? litMob(fn) : fn; return reg(name); }
VF.Textures = { names, index, uv, buildAtlas, buildIcons, TILE, GRID, SIZE, ICON, tileIndex: n => index[n], add, G, // G: every tile's painter (sere.js derives its tiles from them)
  paint: { noisy, vary, mul, mix, rect, skin, face, egg, blob, meat, drumstick, OUT, HANDLE, HANDLE_D, TINT_A, bricks, bordered, planks, logSide, logTop, cobble, ore, speckled,
  leaves, stoneTex, dirtTex, sandTex, crack, grassBlades, flower, sapling, crossPlant, G_stone, G_deep } };
})(globalThis.VF = globalThis.VF || {});
