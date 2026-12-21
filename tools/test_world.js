// Runs the chunk pipeline around structures and exercises the block simulation.
const { load } = require('./load');
const VF = load();
const seed = +(process.argv[2] || 12345);
const w = new VF.World(seed, 'test');
w.renderDist = 3;
const id = s => s & 1023;

function loadAround(x, z) {
  const t = Date.now(); let n = 0;
  while (w.update(x, z, 1e9)) n++;
  return Date.now() - t;
}
function count(cx, cz, r) {
  const c = {};
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const ch = w.chunks.get(VF.chunkKey(cx + dx, cz + dz)); if (!ch) continue;
    for (let i = 0; i < ch.blocks.length; i++) { const b = ch.blocks[i] & 1023; if (b) c[b] = (c[b] || 0) + 1; }
  }
  return c;
}

const sp = w.findSpawn();
console.log('spawn', sp.map(v => v.toFixed(1)).join(' '));
console.log('load around spawn ms', loadAround(sp[0], sp[2]), 'chunks', w.chunks.size);

for (const type of ['village', 'manor', 'desert_pyramid', 'jungle_temple', 'swamp_hut', 'ocean_ruin', 'buried_treasure']) {
  let s;
  try { s = VF.Structures.mgr.locate(type, 0, 0); } catch (e) { console.log(type, 'locate ERROR', e.stack); continue; }
  if (!s) { console.log(type, 'not found'); continue; }
  let ms;
  try { ms = loadAround(s.x, s.z); } catch (e) { console.log(type, 'gen ERROR', e.stack); continue; }
  const c = count(Math.floor(s.x / 16), Math.floor(s.z / 16), 3);
  const B = VF.B;
  const pick = ['chest', 'cobblestone', 'oak_planks', 'dark_oak_planks', 'dark_oak_log', 'sandstone', 'mossy_cobblestone', 'rail', 'glass', 'red_carpet', 'torch', 'dirt_path', 'snow_block', 'oak_door'];
  let loot = 0; for (const ch of w.chunks.values()) loot += ch.loot.size;
  console.log(type.padEnd(10), 'at', s.x, s.z, 'gen ms', ms, 'loaded', w.chunks.size, 'lootChests', loot, pick.filter(n => c[B[n]]).map(n => n + ':' + c[B[n]]).join(' '));
}

// --- simulation tests near spawn
loadAround(sp[0], sp[2]);
const B = VF.B, S = VF.state;
const x = Math.floor(sp[0]), z = Math.floor(sp[2]);
const y = w.topY(x, z) + 6;
// gravity: sand dropped in air
w.setBlock(x, y + 5, z, S(B.sand));
for (let i = 0; i < 5; i++) w.tick();
console.log('sand fell to', w.topY(x, z) - 1, 'block there', VF.BLOCKS[id(w.getBlock(x, w.topY(x, z) - 1, z))].name);
// water spread on a platform
const py = y + 10;
for (let dx = -9; dx <= 9; dx++) for (let dz = -9; dz <= 9; dz++) w.setBlock(x + dx, py, z + dz, S(B.stone), { quiet: true });
w.setBlock(x, py + 1, z, S(B.water, 0));
for (let i = 0; i < 200; i++) w.tick();
let wet = 0; for (let dx = -9; dx <= 9; dx++) for (let dz = -9; dz <= 9; dz++) if (id(w.getBlock(x + dx, py + 1, z + dz)) === B.water) wet++;
console.log('water cells after spread', wet, '(expect 113 = diamond radius 7)');
w.setBlock(x, py + 1, z, 0);
for (let i = 0; i < 400; i++) w.tick();
wet = 0; for (let dx = -9; dx <= 9; dx++) for (let dz = -9; dz <= 9; dz++) if (id(w.getBlock(x + dx, py + 1, z + dz)) === B.water) wet++;
console.log('water cells after removing source', wet, '(expect 0)');
// lava + water -> obsidian
w.setBlock(x, py + 1, z, S(B.lava, 0)); w.setBlock(x + 1, py + 1, z, S(B.water, 0));
for (let i = 0; i < 40; i++) w.tick();
console.log('lava next to water became', VF.BLOCKS[id(w.getBlock(x, py + 1, z))].name);
// tree + leaf decay
const ty = py + 1;
for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (let yy = ty; yy < ty + 12; yy++) w.setBlock(x + dx, yy, z + dz, 0, { quiet: true });
w.setBlock(x, ty, z, S(B.dirt));
VF.Trees.TREES.oak(w.A, new VF.Random(1), x, ty + 1, z);
let leaves = () => { let n = 0; for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (let yy = ty; yy < ty + 12; yy++) if (VF.LEAVES[id(w.getBlock(x + dx, yy, z + dz))]) n++; return n; };
console.log('leaves before', leaves());
for (let yy = ty + 1; yy < ty + 10; yy++) if (VF.BLOCKS[id(w.getBlock(x, yy, z))].isLog) w.breakBlock(x, yy, z, null);
for (let i = 0; i < 400; i++) w.tick();
console.log('leaves after logs removed', leaves(), '(expect 0)');
// mining drops
const pick = VF.makeStack('iron_pickaxe');
console.log('diamond_ore w/ iron pick', JSON.stringify(w.getDrops(S(B.diamond_ore), pick)), 'by hand', JSON.stringify(w.getDrops(S(B.diamond_ore), null)));
// raycast down onto the platform
const hit = w.raycast(x + 3.5, py + 3, z + 0.5, 0, -1, 0, 5);
console.log('raycast', hit && VF.BLOCKS[id(hit.state)].name, hit && hit.y, 'face', hit && hit.face);
// random tick timing
let t = Date.now(); for (let i = 0; i < 200; i++) w.tick(); console.log('tick ms', ((Date.now() - t) / 200).toFixed(3));
// save round trip
const js = w.serialize({ p: 1 });
const w2 = VF.World.deserialize(js);
console.log('save bytes', js.length, 'edits chunks', w2.edits.size);
