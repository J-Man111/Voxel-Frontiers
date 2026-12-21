// Builds dist/VoxelFrontier.html: the whole game (index.html + style.css + every script index.html loads) in one file
// that runs on any computer with a modern browser, offline, by double-clicking it. Run: node tools/bundle.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/^﻿/, '');

let html = read('index.html').replace(/<!--[\s\S]*?-->/g, ''); // commented-out scripts (e.g. SERE-OFF) stay out
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, f) => '<style>\n' + read(f) + '\n</style>');
let n = 0;
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, f) => {
  n++;
  const code = read(f).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--'); // can't end the tag early
  return '<script>\n// ---- ' + f + '\n' + code + '\n</script>';
});
const out = path.join(root, 'dist', 'VoxelFrontier.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('wrote ' + out + ': ' + n + ' scripts, ' + (fs.statSync(out).size / 1048576).toFixed(2) + ' MB');
