// Node test harness: evaluates the game's non-DOM scripts in the real global scope (like browser <script> tags).
const fs = require('fs');
const path = require('path');
const FILES = ['util', 'noise', 'blocks', 'items', 'enchant', 'textures', 'mobtex', 'biomes', 'chunk', 'trees', 'loot', 'structures', 'structures_extra', 'worldgen', 'recipes', 'world', 'wildgen', 'structures_new', 'mesher', 'pathfind', 'weather', 'cinder', 'starreach', /* SERE-OFF: 'sere', */ 'villagers'];
function load(only) {
  for (const f of only || FILES) {
    const p = path.join(__dirname, '..', 'js', f + '.js');
    if (!fs.existsSync(p)) continue;
    (0, eval)(fs.readFileSync(p, 'utf8') + '\n//# sourceURL=' + p);
  }
  return globalThis.VF;
}
module.exports = { load };
