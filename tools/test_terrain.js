// Samples the climate/biome functions over a large area and times terrain generation.
const { load } = require('./load');
const VF = load(['util', 'noise', 'blocks', 'items', 'textures', 'biomes', 'chunk', 'trees', 'worldgen']);
const seed = +(process.argv[2] || 12345);
const gen = new VF.WorldGen(seed);
const counts = {};
let hmin = 1e9, hmax = -1e9, land = 0, n = 0;
for (let x = -6000; x <= 6000; x += 40) for (let z = -6000; z <= 6000; z += 40) {
  const c = gen.column(x, z);
  const b = VF.BIOMES[c.biome].name;
  counts[b] = (counts[b] || 0) + 1; n++;
  if (c.h > 62) land++;
  hmin = Math.min(hmin, c.h); hmax = Math.max(hmax, c.h);
}
console.log('land fraction', (land / n).toFixed(3), 'h range', hmin.toFixed(1), hmax.toFixed(1));
Object.entries(counts).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(k.padEnd(22), (100 * v / n).toFixed(2) + '%'));

let t = Date.now(), air = 0, solid = 0;
const N = 40;
for (let i = 0; i < N; i++) {
  const ch = new VF.Chunk(i * 7 - 100, i * 3 - 40);
  gen.generateTerrain(ch);
  for (let y = -60; y < 40; y++) for (let k = 0; k < 256; k++) { const s = ch.blocks[((y + 64) << 8) | k]; if (s === 0) air++; else solid++; }
}
console.log('terrain ms/chunk', ((Date.now() - t) / N).toFixed(2), 'cave air fraction (y -60..40)', (air / (air + solid)).toFixed(3));
