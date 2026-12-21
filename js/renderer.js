// Voxel Frontier - WebGL2 renderer: section meshes, frustum culling, translucent pass, day/night sky, fog, block outline.
(function (VF) {
'use strict';
const M = VF.mat4;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUV; layout(location=2) in vec3 aTint; layout(location=3) in vec3 aLight;
uniform mat4 uVP; uniform vec3 uOff;
out vec2 vUV; out vec3 vTint; out float vShade; out vec2 vLight; out float vDist; out vec3 vPos;
void main(){ vec3 p = aPos + uOff; gl_Position = uVP * vec4(p, 1.0); vUV = aUV; vTint = aTint; vShade = aLight.x; vLight = aLight.yz; vDist = length(p); vPos = p; }`;
const FS = `#version 300 es
precision highp float;
in vec2 vUV; in vec3 vTint; in float vShade; in vec2 vLight; in float vDist; in vec3 vPos;
uniform sampler2D uTex; uniform float uDay; uniform vec3 uFog; uniform vec2 uFogRange; uniform float uTrans; uniform float uNV;
uniform vec4 uHand; // a light carried by the player: camera-relative position, level (0 = none)
out vec4 o;
void main(){
  vec4 t = texture(uTex, vUV);
  if (t.a < 0.1) discard;
  vec3 c = t.rgb; float a = 1.0;
  if (abs(t.a - 0.7843) < 0.03) { c *= vTint; a = uTrans > 0.5 ? 0.72 : 1.0; }
  else if (t.a < 0.99) { if (uTrans < 0.5 && t.a < 0.5) discard; a = uTrans > 0.5 ? t.a : 1.0; }
  float hl = uHand.w > 0.0 ? max(0.0, uHand.w - length(vPos - uHand.xyz)) : 0.0; // held torch: level minus distance, like block light
  float sky = vLight.x / 15.0 * uDay, bl = max(vLight.y, hl) / 15.0;
  float ls = sky / (4.0 - 3.0 * sky), lb = bl / (4.0 - 3.0 * bl);
  vec3 light = max(vec3(ls), vec3(lb * 1.1, lb * 0.95, lb * 0.75));
  light = max(light, vec3(max(0.035, uNV))); // uNV: night vision
  float sh = vShade;
  if (sh < 0.0) { sh = -sh; c *= vec3(1.0, 0.45, 0.45); }
  c *= light * sh;
  float f = clamp((vDist - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
  o = vec4(mix(c, uFog, f), a);
}`;
const LVS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uVP; uniform vec3 uOff;
void main(){ gl_Position = uVP * vec4(aPos + uOff, 1.0); }`;
const LFS = `#version 300 es
precision mediump float; uniform vec4 uColor; out vec4 o; void main(){ o = uColor; }`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}

class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('WebGL2 is not supported by this browser');
    this.gl = gl; this.canvas = canvas;
    this.prog = compile(gl, VS, FS);
    this.line = compile(gl, LVS, LFS);
    this.atlasCanvas = VF.Textures.buildAtlas();
    this.atlasPix = this.atlasCanvas.getContext('2d').getImageData(0, 0, VF.Textures.SIZE, VF.Textures.SIZE).data; // alpha lookups for 3D item sprites
    this.spriteCache = new Map();
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const img = this.atlasCanvas.getContext('2d').getImageData(0, 0, this.atlasCanvas.width, this.atlasCanvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, img.width, img.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(img.data.buffer));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex = tex;
    // outline box (12 edges)
    const e = 0.002, L = [];
    const P = (x, y, z) => [x < 0.5 ? -e : 1 + e, y < 0.5 ? -e : 1 + e, z < 0.5 ? -e : 1 + e];
    for (const [a, b] of [[[0, 0, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 1]], [[0, 1, 0], [1, 1, 0]], [[0, 1, 1], [1, 1, 1]],
      [[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]], [[0, 0, 1], [0, 1, 1]], [[1, 0, 1], [1, 1, 1]],
      [[0, 0, 0], [0, 0, 1]], [[1, 0, 0], [1, 0, 1]], [[0, 1, 0], [0, 1, 1]], [[1, 1, 0], [1, 1, 1]]]) L.push(...P(...a), ...P(...b));
    this.lineVao = gl.createVertexArray(); gl.bindVertexArray(this.lineVao);
    this.lineBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    this.stats = { sections: 0, drawn: 0, meshMs: 0 };
  }

  // ---- GL buffers for one mesh layer
  upload(m) {
    if (!m) return null;
    const gl = this.gl, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
    const st = VF.MESH_FLOATS * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, st, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, st, 20);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, st, 32);
    gl.bindVertexArray(null);
    return { vao, vb, ib, count: m.i.length };
  }
  freeLayer(l) { if (!l) return; const gl = this.gl; gl.deleteVertexArray(l.vao); gl.deleteBuffer(l.vb); gl.deleteBuffer(l.ib); }
  freeSection(ch, sy) { const s = ch.meshes[sy]; if (s) { this.freeLayer(s.solid); this.freeLayer(s.trans); ch.meshes[sy] = null; } }
  freeChunk(ch) { for (let sy = 0; sy < 24; sy++) this.freeSection(ch, sy); }

  // remesh dirty sections, nearest first, within a time budget (ms)
  meshDirty(world, cam, budget) {
    const t0 = performance.now();
    const pcx = Math.floor(cam.x) >> 4, pcz = Math.floor(cam.z) >> 4, pcy = (Math.floor(cam.y) + 64) >> 4;
    const list = [];
    for (const ch of world.chunks.values()) {
      if (!ch.meshable) continue;
      for (let sy = 0; sy < 24; sy++) if (ch.dirty[sy]) {
        const dx = ch.cx - pcx, dz = ch.cz - pcz, dy = sy - pcy;
        list.push([dx * dx + dz * dz + dy * dy * 0.5, ch, sy]);
      }
    }
    list.sort((a, b) => a[0] - b[0]);
    let n = 0;
    for (const [, ch, sy] of list) {
      ch.dirty[sy] = 0;
      const m = VF.meshSection(world, ch, sy);
      this.freeSection(ch, sy);
      if (m && (m.solid || m.trans)) ch.meshes[sy] = { solid: this.upload(m.solid), trans: this.upload(m.trans) };
      n++;
      if (performance.now() - t0 > budget) break;
    }
    this.stats.meshMs = performance.now() - t0;
    return list.length - n;
  }

  skyColor(world, underwater) {
    const day = this.daylight(world.time);
    if (underwater) return [0.05 * day + 0.02, 0.15 * day + 0.03, 0.45 * day + 0.08];
    const t = VF.solarTime(world.time), W = world.weather, rain = W ? W.rainLevel : 0, thunder = W ? W.thunderLevel * W.rainLevel : 0;
    const dusk = Math.max(0, 1 - Math.min(Math.abs(t - 12500), Math.abs(t - 23500), Math.abs(t + 500)) / 1200) * 0.6 * (1 - rain);
    if (world.dim === 'sere') return [0.07 + 0.82 * day + dusk * 0.4, 0.04 + 0.66 * day + dusk * 0.05, 0.13 + 0.42 * day + dusk * 0.3]; // the Sere: apricot by day, rose at dusk, deep violet at night
    let c = [0.02 + 0.6 * day + dusk * 0.6, 0.03 + 0.73 * day + dusk * 0.2, 0.08 + 0.92 * day];
    // the classic rules: rain grays the sky toward 60% of its brightness, thunder darkens it further
    const gray = (k, lum) => { const g = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * lum; c = c.map(v => v * (1 - k) + g * k); };
    if (rain > 0) gray(rain * 0.75, 0.6);
    if (thunder > 0) gray(thunder * 0.75, 0.35);
    if (W && W.flash > 0) c = c.map(v => v * 0.4 + 0.6);
    return c;
  }
  // Cinder fog: the colour of the biome around the camera, eased so crossing a border fades
  cinderFog(world, cam) {
    const f = VF.BIOMES[world.biomeAt(Math.floor(cam.x), Math.floor(cam.z))].fog || 0x330808;
    const t = [(f >> 16 & 255) / 255, (f >> 8 & 255) / 255, (f & 255) / 255];
    if (!this.nf) this.nf = t.slice();
    for (let i = 0; i < 3; i++) this.nf[i] += (t[i] - this.nf[i]) * 0.04;
    return this.nf;
  }
  // sky light multiplier for the world: daylight dimmed by rain and thunder (the classic rules), lit up by lightning flashes
  dayOf(world) {
    if (world.dim === 'starreach') return 0.6; // the Starreach: no sun, a steady dim light
    const W = world.weather;
    if (!W) return this.daylight(world.time);
    if (W.flash > 0) return 1;
    const rain = W.rainLevel, thunder = W.thunderLevel * rain;
    return Math.max(0.12, this.daylight(world.time) * (1 - rain * 5 / 16) * (1 - thunder * 5 / 16));
  }
  daylight(time) {
    const s = Math.sin(VF.solarTime(time) / 24000 * Math.PI * 2); // (night falls at 11000: util.js solarTime)
    return Math.max(0.12, Math.min(1, 0.35 + s * 1.6));
  }

  // cam: {x,y,z,yaw,pitch,fov}; target: raycast hit or null
  render(world, cam, scene) {
    scene = scene || {}; const target = scene.target;
    this.world = world; this.cam = cam;
    const gl = this.gl, c = this.canvas;
    const w = c.clientWidth * (window.devicePixelRatio || 1) | 0, h = c.clientHeight * (window.devicePixelRatio || 1) | 0;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    gl.viewport(0, 0, w, h);
    const eye = world.getBlock(Math.floor(cam.x), Math.floor(cam.y), Math.floor(cam.z)) & 1023;
    const underwater = eye === VF.B.water;
    const fx = scene.fx || {};
    const cinder = world.dim === 'cinder', starreach = world.dim === 'starreach', noSky = cinder || starreach;
    const sky = fx.fog ? [0, 0, 0] : cinder ? this.cinderFog(world, cam) : starreach && !underwater ? [0.075, 0.055, 0.095] : this.skyColor(world, underwater);
    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);

    const R = world.renderDist * 16;
    const proj = M.perspective(cam.fov * Math.PI / 180, w / h, 0.05, Math.max(R + 64, 420));
    const view = M.multiply(M.rotX(-cam.pitch), M.rotY(-cam.yaw));
    const vp = M.multiply(proj, view);
    const planes = frustumPlanes(vp);

    const P = this.prog; gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.uVP, false, vp);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(P.u.uTex, 0);
    if (!underwater && !fx.fog && !noSky) this.drawSky(world, cam, scene.alpha || 0);
    if (!underwater && !fx.fog && starreach) this.drawStarreachSky(world);
    gl.uniform1f(P.u.uDay, this.dayOf(world));
    gl.uniform3fv(P.u.uFog, sky);
    this.fogRange = fx.fog ? [fx.fog * 0.25, fx.fog] : underwater ? [2, 24] : cinder ? [R * 0.15, R * 0.85] : starreach ? [R * 0.5, R * 0.98] : [R * 0.6, R * 0.95];
    gl.uniform2f(P.u.uFogRange, this.fogRange[0], this.fogRange[1]);
    gl.uniform1f(P.u.uNV, Math.max(fx.nv || 0, cinder ? 0.2 : starreach ? 0.3 : 0)); // the Cinderdeep and the Starreach have a dim ambient light everywhere
    const hlit = scene.handLight; // [x, y, z, level] in world space: a torch (or other light) in either hand
    if (P.u.uHand) gl.uniform4f(P.u.uHand, hlit ? hlit[0] - cam.x : 0, hlit ? hlit[1] - cam.y : 0, hlit ? hlit[2] - cam.z : 0, hlit ? hlit[3] : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(P.u.uTex, 0);

    const vis = [];
    let sections = 0;
    for (const ch of world.chunks.values()) {
      if (!ch.meshable) continue;
      const ox = ch.cx * 16 - cam.x, oz = ch.cz * 16 - cam.z;
      if (Math.abs(ox + 8) > R + 24 || Math.abs(oz + 8) > R + 24) continue;
      for (let sy = 0; sy < 24; sy++) {
        const s = ch.meshes[sy]; if (!s) continue;
        sections++;
        const oy = sy * 16 - 64 - cam.y;
        if (!boxVisible(planes, ox, oy, oz)) continue;
        vis.push([ox, oy, oz, s, (ox + 8) ** 2 + (oy + 8) ** 2 + (oz + 8) ** 2]);
      }
    }
    vis.sort((a, b) => a[4] - b[4]);
    // opaque + cutout
    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.uniform1f(P.u.uTrans, 0);
    for (const [ox, oy, oz, s] of vis) {
      if (!s.solid) continue;
      gl.uniform3f(P.u.uOff, ox, oy, oz);
      gl.bindVertexArray(s.solid.vao); gl.drawElements(gl.TRIANGLES, s.solid.count, gl.UNSIGNED_INT, 0);
    }
    // translucent, back to front
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.uniform1f(P.u.uTrans, 1);
    for (let i = vis.length - 1; i >= 0; i--) {
      const [ox, oy, oz, s] = vis[i];
      if (!s.trans) continue;
      gl.uniform3f(P.u.uOff, ox, oy, oz);
      gl.bindVertexArray(s.trans.vao); gl.drawElements(gl.TRIANGLES, s.trans.count, gl.UNSIGNED_INT, 0);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (!fx.fog && !noSky && cam.y < 400) this.drawClouds(world, cam, scene.alpha || 0, R);
    // entities + particles (camera-relative batch)
    this.origin = [cam.x, cam.y, cam.z];
    this.beginBatch(); this.glow = [];
    if (scene.entities) scene.entities.render(this, scene.alpha || 0);
    if (this.extraRender) this.extraRender(this);
    gl.useProgram(P.p); gl.uniform3f(P.u.uOff, 0, 0, 0); gl.uniform1f(P.u.uTrans, 0);
    this.flush();
    if (VF.Weather && !fx.fog && !noSky && world.dim !== 'sere') VF.Weather.render(this, world, cam, scene.alpha || 0); // (no weather in the Sere)
    // crack overlay
    if (target && scene.crack >= 0) {
      this.beginBatch();
      const uv = VF.Textures.uv('destroy_' + Math.min(9, scene.crack)), e = 0.003;
      for (const b of world.shapes(target.x, target.y, target.z, true))
        this.box(target.x + b[0] - e, target.y + b[1] - e, target.z + b[2] - e, target.x + b[3] + e, target.y + b[4] + e, target.z + b[5] + e, () => uv, null, 15, 15);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniform1f(P.u.uTrans, 1); gl.uniform1f(P.u.uDay, 1);
      this.flush();
      gl.uniform1f(P.u.uDay, this.dayOf(world));
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    this.lastVP = vp; this.lastW = w; this.lastH = h;
    // block outline
    if (target) {
      const boxes = world.shapes(target.x, target.y, target.z, true);
      const L = this.line; gl.useProgram(L.p);
      gl.uniformMatrix4fv(L.u.uVP, false, vp);
      gl.uniform4f(L.u.uColor, 0, 0, 0, 0.7);
      gl.bindVertexArray(this.lineVao);
      for (const b of boxes) {
        const sx = b[3] - b[0], sy2 = b[4] - b[1], sz = b[5] - b[2];
        const m = M.multiply(vp, M.multiply(M.translate(target.x - cam.x + b[0], target.y - cam.y + b[1], target.z - cam.z + b[2]), M.scale(sx, sy2, sz)));
        gl.uniformMatrix4fv(L.u.uVP, false, m); gl.uniform3f(L.u.uOff, 0, 0, 0);
        gl.drawArrays(gl.LINES, 0, 24);
      }
    }
    // glowing effect: white outlines visible through blocks
    if (this.glow.length) {
      const L = this.line; gl.useProgram(L.p); gl.disable(gl.DEPTH_TEST);
      gl.uniform4f(L.u.uColor, 1, 1, 1, 1); gl.bindVertexArray(this.lineVao);
      for (const b of this.glow) {
        const m = M.multiply(vp, M.multiply(M.translate(b[0] - cam.x, b[1] - cam.y, b[2] - cam.z), M.scale(b[3] - b[0], b[4] - b[1], b[5] - b[2])));
        gl.uniformMatrix4fv(L.u.uVP, false, m); gl.uniform3f(L.u.uOff, 0, 0, 0);
        gl.drawArrays(gl.LINES, 0, 24);
      }
      gl.enable(gl.DEPTH_TEST);
    }
    // held item (view space)
    if (scene.held) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, proj); gl.uniform3f(P.u.uOff, 0, 0, 0);
      gl.uniform2f(P.u.uFogRange, 1000, 2000); gl.uniform1f(P.u.uTrans, 0);
      if (P.u.uHand) gl.uniform4f(P.u.uHand, 0, 0, 0, 0);
      this.origin = [0, 0, 0]; this.beginBatch();
      const hd = scene.held, sw = Math.sin(hd.swing * Math.PI), sw2 = Math.sin(Math.sqrt(hd.swing) * Math.PI);
      // the off-hand item, mirrored on the left (a shield is raised across the view while blocking)
      if (hd.off >= 0) {
        if (VF.ITEMS[hd.off].shield) this.shieldModel(-1, hd.block === 'off' ? hd.blockT : 0, hd.sky, hd.blk);
        else this.itemModel(hd.off, -0.6, -0.5, -0.8, 0.42, -0.75 + Math.PI, hd.sky, hd.blk, 1, true);
      }
      const eat = hd.eat > 0 ? Math.abs(Math.sin(hd.eat * 0.6)) * 0.05 : 0;
      const x = 0.55 - sw2 * 0.25 - (hd.eat > 0 ? 0.3 : 0), y = -0.5 + sw * 0.15 - sw2 * 0.15 + eat + (hd.eat > 0 ? 0.15 : 0), z = -0.8 - sw * 0.15;
      if (hd.id >= 0 && VF.ITEMS[hd.id].shield) this.shieldModel(1, hd.block === 'main' ? hd.blockT : 0, hd.sky, hd.blk, sw2);
      else if (hd.id >= 0 && hd.spear !== undefined) this.spearPose(hd.id, hd.spear, hd.sky, hd.blk);
      else if (hd.id >= 0 && hd.draw > 0 && VF.ITEMS[hd.id].bow) this.bowPose(hd.draw, hd.sky, hd.blk);
      else if (hd.id >= 0) this.itemModel(hd.id, x, y, z, 0.42, 0.75 + sw2 * 0.6, hd.sky, hd.blk, 1, true);
      else this.box(x - 0.07, y - 0.35, z - 0.07, x + 0.07, y + 0.1, z + 0.35, () => VF.Textures.uv('sand'), null, hd.sky, hd.blk, { rotY: 0.3 + sw2 * 0.5, px: x, pz: z });
      this.flush();
    }
    gl.bindVertexArray(null);
    this.stats.sections = sections; this.stats.drawn = vis.length;
  }

  // ---------------------------------------------------------------- sky: sun, moon and stars (drawn first, no depth, additive)
  drawSky(world, cam, a) {
    const gl = this.gl, P = this.prog;
    const t = VF.solarTime(Math.min(23999.99, world.time + (world.rules && world.rules.doDaylightCycle === false ? 0 : a))) / 24000, ang = t * Math.PI * 2;
    const dx = Math.cos(ang), dy = Math.sin(ang); // sun direction: rises in the east (+x) at time 0, highest at 6000
    const clear = 1 - (world.weather ? world.weather.rainLevel : 0); // rain hides the sun, moon and stars
    const night = Math.max(0, Math.min(1, (0.3 - dy) / 0.5)) * clear;
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.uniform1f(P.u.uDay, 1); gl.uniform2f(P.u.uFogRange, 1e5, 2e5); gl.uniform1f(P.u.uTrans, 1); gl.uniform3f(P.u.uOff, 0, 0, 0);
    this.origin = [0, 0, 0]; this.beginBatch();
    // a square facing the camera along direction (ux,uy,0) at distance D, half size S; tangents (-uy,ux,0) and (0,0,1)
    const sq = (ux, uy, D, S, uv, shade) => {
      const cx = ux * D, cy = uy * D, tx = -uy * S, ty = ux * S;
      this.quad([[cx - tx, cy - ty, -S], [cx + tx, cy + ty, -S], [cx + tx, cy + ty, S], [cx - tx, cy - ty, S]], uv, null, shade, 15, 0);
    };
    if (night > 0.02) {
      if (!this.stars) { // fixed star field on the sky sphere, turning with the sun
        const r = new VF.Random(10842); this.stars = [];
        for (let i = 0; i < 900; i++) {
          let x = r.float(-1, 1), y = r.float(-1, 1), z = r.float(-1, 1); const l = Math.hypot(x, y, z);
          if (l > 1 || l < 0.01) continue;
          this.stars.push([x / l, y / l, z / l, 0.15 + r.next() * 0.25, 0.4 + r.next() * 0.6]);
        }
      }
      const uv = VF.Textures.uv('sky_star'), c = Math.cos(ang), sn = Math.sin(ang);
      for (const [x0, y0, z, s, b] of this.stars) {
        const x = x0 * c - y0 * sn, y = x0 * sn + y0 * c; // rotate about the z axis with the sky
        if (y < -0.1) continue;
        const D = 100, px = x * D, py = y * D, pz = z * D;
        // tangent basis perpendicular to the star direction
        let ax = -z, ay = 0, az = x; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
        const bx = y * az - z * ay, by = z * ax - x * az, bz = x * ay - y * ax;
        this.quad([[px - (ax + bx) * s, py - (ay + by) * s, pz - (az + bz) * s], [px + (ax - bx) * s, py + (ay - by) * s, pz + (az - bz) * s],
          [px + (ax + bx) * s, py + (ay + by) * s, pz + (az + bz) * s], [px - (ax - bx) * s, py - (ay - by) * s, pz - (az - bz) * s]], uv, null, night * b, 15, 0);
      }
    }
    if (world.dim === 'sere') { // the Sere: a ringed sun, and a teal crescent moon with a small pale companion
      sq(dx, dy, 100, 17, VF.Textures.uv('sky_sere_sun'), 1); sq(-dx, -dy, 100, 11, VF.Textures.uv('sky_sere_moon'), 0.95);
      sq(-dx * 0.94 + dy * 0.3, -dy * 0.94 - dx * 0.3, 100, 4, VF.Textures.uv('sky_sere_moon'), 0.6);
    } else if (clear > 0.02) { sq(dx, dy, 100, 15, VF.Textures.uv('sky_sun'), clear); sq(-dx, -dy, 100, 10, VF.Textures.uv('sky_moon'), 0.9 * clear); }
    this.flush();
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    // restore the world uniforms
    const R = world.renderDist * 16;
    gl.uniform1f(P.u.uDay, this.dayOf(world)); gl.uniform1f(P.u.uTrans, 0);
    gl.uniform2f(P.u.uFogRange, R * 0.6, R * 0.95);
  }
  // the Starreach sky: a still field of faint violet and teal stars in every direction (also below, over the void)
  drawStarreachSky(world) {
    const gl = this.gl, P = this.prog;
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.uniform1f(P.u.uDay, 1); gl.uniform2f(P.u.uFogRange, 1e5, 2e5); gl.uniform1f(P.u.uTrans, 1); gl.uniform3f(P.u.uOff, 0, 0, 0);
    this.origin = [0, 0, 0]; this.beginBatch();
    if (!this.starreachStars) {
      const r = new VF.Random(77013); this.starreachStars = [];
      for (let i = 0; i < 1400; i++) {
        let x = r.float(-1, 1), y = r.float(-1, 1), z = r.float(-1, 1); const l = Math.hypot(x, y, z);
        if (l > 1 || l < 0.01) continue;
        const c = r.next() < 0.5 ? [0.75, 0.55, 1] : r.next() < 0.5 ? [0.5, 0.9, 0.85] : [0.9, 0.9, 1];
        this.starreachStars.push([x / l, y / l, z / l, 0.12 + r.next() * 0.3, 0.2 + r.next() * 0.45, c]);
      }
    }
    const uv = VF.Textures.uv('sky_star');
    for (const [x, y, z, s, b, c] of this.starreachStars) {
      const D = 100, px = x * D, py = y * D, pz = z * D;
      let ax = -z, az = x; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
      const bx = y * az, by = z * ax - x * az, bz = -y * ax;
      this.quad([[px - (ax + bx) * s, py - by * s, pz - (az + bz) * s], [px + (ax - bx) * s, py - by * s, pz + (az - bz) * s],
        [px + (ax + bx) * s, py + by * s, pz + (az + bz) * s], [px - (ax - bx) * s, py + by * s, pz - (az - bz) * s]], uv, c, b, 15, 0);
    }
    this.flush();
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    const R = world.renderDist * 16;
    gl.uniform1f(P.u.uDay, this.dayOf(world)); gl.uniform1f(P.u.uTrans, 0);
    gl.uniform2f(P.u.uFogRange, R * 0.5, R * 0.98);
  }
  // flat clouds at y 192 in 12-block cells, drifting east (classic "fast" clouds)
  drawClouds(world, cam, a, R) {
    const gl = this.gl, P = this.prog, Y = 192.33, C = 12;
    const drift = ((world.ticks || 0) + a) * 0.03;
    const uv = VF.Textures.uv(world.dim === 'sere' ? 'sky_sere_cloud' : 'sky_cloud'), seed = (world.seed ^ (world.dim === 'sere' ? 0x51f7 : 0x51c1)) >>> 0; // the Sere: banded dust clouds
    const cloudy = (cx, cz) => { // value noise on a 3-cell grid, thresholded
      const gx = Math.floor(cx / 3), gz = Math.floor(cz / 3), fx = cx / 3 - gx, fz = cz / 3 - gz;
      const h = (x, z) => (VF.hash2(seed, x, z) & 1023) / 1023;
      const v = (h(gx, gz) * (1 - fx) + h(gx + 1, gz) * fx) * (1 - fz) + (h(gx, gz + 1) * (1 - fx) + h(gx + 1, gz + 1) * fx) * fz;
      return v + ((VF.hash2(seed + 7, cx, cz) & 255) / 255 - 0.5) * 0.25 > 0.55;
    };
    this.origin = [cam.x, cam.y, cam.z]; this.beginBatch();
    const n = Math.ceil(R / C) + 1, ccx = Math.floor((cam.x - drift) / C), ccz = Math.floor(cam.z / C);
    const W = world.weather, shade = Math.max(0.25, this.daylight(world.time)) * (W ? 1 - W.rainLevel * 0.45 - W.thunderLevel * W.rainLevel * 0.25 : 1); // storm clouds are darker
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const cx = ccx + i, cz = ccz + j;
      if (!cloudy(cx, cz)) continue;
      const x0 = cx * C + drift, z0 = cz * C;
      this.quad([[x0, Y, z0], [x0 + C, Y, z0], [x0 + C, Y, z0 + C], [x0, Y, z0 + C]], uv, null, shade, 15, 0);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.uniform1f(P.u.uTrans, 1); gl.uniform1f(P.u.uDay, 1); gl.uniform3f(P.u.uOff, 0, 0, 0);
    this.flush();
    gl.uniform1f(P.u.uDay, this.dayOf(world)); gl.uniform1f(P.u.uTrans, 0);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  // ---------------------------------------------------------------- dynamic batch (entities, particles, overlays)
  beginBatch() { this.bv = []; this.bq = 0; }
  flush() {
    if (!this.bq) return;
    const gl = this.gl;
    if (!this.dyn) {
      this.dyn = { vao: gl.createVertexArray(), vb: gl.createBuffer(), ib: gl.createBuffer() };
      gl.bindVertexArray(this.dyn.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.vb);
      const st = VF.MESH_FLOATS * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, st, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, st, 20);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, st, 32);
      const idx = new Uint32Array(6 * 65536);
      for (let q = 0; q < 65536; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.dyn.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(this.dyn.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.bv), gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, Math.min(this.bq, 65536) * 6, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    this.bq = 0; this.bv = [];
  }
  // 4 corners (absolute coords) BL,BR,TR,TL; uv rect [u0,v0,u1,v1]
  quad(c, uv, tint, shade, sky, blk) {
    const o = this.origin, t = tint || WHITE, U = [[uv[0], uv[3]], [uv[2], uv[3]], [uv[2], uv[1]], [uv[0], uv[1]]];
    for (let k = 0; k < 4; k++) this.bv.push(c[k][0] - o[0], c[k][1] - o[1], c[k][2] - o[2], U[k][0], U[k][1], t[0], t[1], t[2], shade, sky, blk);
    this.bq++;
  }
  // axis-aligned box (optionally rotated about Y around px,pz); uvFn(face) -> uv rect
  box(x0, y0, z0, x1, y1, z1, uvFn, tint, sky, blk, opt) {
    const rot = opt && opt.rotY, cs = rot ? Math.cos(rot) : 1, sn = rot ? Math.sin(rot) : 0;
    const px = opt && opt.px !== undefined ? opt.px : 0, pz = opt && opt.pz !== undefined ? opt.pz : 0;
    const P = (x, y, z) => rot ? [px + (x - px) * cs + (z - pz) * sn, y, pz - (x - px) * sn + (z - pz) * cs] : [x, y, z];
    for (let f = 0; f < 6; f++) {
      const F = BOXF[f];
      const c = F.c.map(k => P(k[0] ? x1 : x0, k[1] ? y1 : y0, k[2] ? z1 : z0));
      this.quad(c, uvFn(f), tint, F.s * (opt && opt.hurt ? -1 : 1), sky, blk);
    }
  }
  // box with an arbitrary point transform xf(x,y,z) -> [x,y,z] (mob model parts); uvFn(face) may return null to skip a face
  boxXf(x0, y0, z0, x1, y1, z1, uvFn, tint, sky, blk, xf, shadeMul = 1) {
    for (let f = 0; f < 6; f++) {
      const uv = uvFn(f); if (!uv) continue;
      const F = BOXF[f];
      this.quad(F.c.map(k => xf(k[0] ? x1 : x0, k[1] ? y1 : y0, k[2] ? z1 : z0)), uv, tint, F.s * shadeMul, sky, blk);
    }
  }
  billboard(x, y, z, s, uv, tint, sky, blk) {
    const cy = Math.cos(this.cam.yaw), sy = Math.sin(this.cam.yaw);
    const rx = cy * s, rz = -sy * s;
    this.quad([[x - rx, y - s, z - rz], [x + rx, y - s, z + rz], [x + rx, y + s, z + rz], [x - rx, y + s, z - rz]], uv, tint, 1, sky, blk);
  }
  tintFor(tintId, x, z) {
    if (!tintId) return WHITE;
    const bi = VF.BIOMES[this.world.biomeAt(Math.floor(x), Math.floor(z))];
    return tintId === 1 ? bi.grassTint : tintId === 2 ? bi.foliageTint : tintId === 3 ? bi.waterTint : tintId === 4 ? [0.5, 0.65, 0.33] : [0.38, 0.6, 0.38];
  }
  // dropped / held item model: small cube for full blocks, flat sprite otherwise
  itemModel(id, x, y, z, size, rot, sky, blk, copies, held) {
    const it = VF.ITEMS[id]; if (!it) return;
    const h = size / 2;
    if (it.isBlock) {
      const b = VF.BLOCKS[it.block];
      if (!b.icon && !['cross', 'torch', 'door', 'flat', 'vine', 'pane', 'fence', 'lantern', 'fire'].includes(b.model)) { // (b.icon: drawn flat, like levers and repeaters)
        const tint = this.world ? this.tintFor(b.tintId, x + (held ? this.cam.x : 0), z + (held ? this.cam.z : 0)) : WHITE;
        const im = b.iconMeta !== undefined ? b.iconMeta : b.facing ? 2 : 0;
        const hy = b.rs === 'plate' ? h / 8 : b.rs === 'daylight' ? size * 0.375 : b.model === 'slab' || b.model === 'sensor' ? h : b.model === 'frame' ? size * 0.8125 : b.model === 'bed' ? size * 0.5625 : b.model === 'carpet' ? h / 8 : size;
        for (let k = 0; k < (copies || 1); k++) {
          const o = k * 0.06;
          this.box(x - h + o, y + o, z - h + o, x + h + o, y + hy + o, z + h + o, f => VF.Textures.uv(VF.faceTexName(b, f, im)), tint, sky, blk, { rotY: rot, px: x + o, pz: z + o });
        }
        return;
      }
    }
    let tn = it.icon;
    if (it.isBlock) { const b = VF.BLOCKS[it.block]; if (b.icon) tn = b.icon; else if (b.crop) tn = b.crop.tex[7]; else tn = b.model === 'door' ? b.tex.top : VF.faceTexName(b, 4, 0); }
    const tint = it.isBlock ? this.tintFor(VF.BLOCKS[it.block].tintId, x + (held ? this.cam.x : 0), z + (held ? this.cam.z : 0)) : WHITE;
    if (held && it.tool && (it.tool.type === 'axe' || it.tool.type === 'hoe')) {
      // axes and hoes in the hand: the sprite turned half round its handle (the icon's bottom-left to top-right diagonal),
      // so the head stays at the top of the handle but its blade faces away from the player instead of back at them
      const rx = Math.cos(rot), rz = -Math.sin(rot), nx = Math.sin(rot), nz = Math.cos(rot);
      this.sprite3D(tn, 0, 0, 0, size, 0, tint, sky, blk, (u, v, d) => {
        const h = 1 - v; // height up the icon; reflecting across the handle swaps it with u
        return [x + rx * (h - 0.5) * size - nx * d, y + u * size, z + rz * (h - 0.5) * size - nz * d];
      });
      return;
    }
    for (let k = 0; k < (copies || 1); k++) this.sprite3D(tn, x + k * 0.05, y + k * 0.05, z - k * 0.03, size, rot, tint, sky, blk);
  }
  // first-person shield: a board held at the side (side 1 right, -1 left); while blocking (t 0..1) it comes up in front
  shieldModel(side, t, sky, blk, swing = 0) {
    const tex = { 0: 'shield_edge', 1: 'shield_edge', 2: 'shield_edge', 3: 'shield_edge', 4: 'shield_back', 5: 'shield_face' };
    const cx = side * (0.62 - 0.38 * t) - side * swing * 0.1, cy = -0.62 + 0.22 * t, cz = -0.85 + 0.05 * t;
    const W = 0.36, H = 0.6, D = 0.04, rot = side * (0.35 - 0.3 * t);
    // the camera looks down -z, so the back of the board (face 4, +z) is the side we see
    this.box(cx - W, cy - H / 2, cz - D, cx + W, cy + H / 2, cz + D, f => VF.Textures.uv(tex[f]), null, sky, blk, { rotY: rot, px: cx, pz: cz });
    // the handle bar on the back
    this.box(cx - 0.05, cy - 0.12, cz + D, cx + 0.05, cy + 0.12, cz + D + 0.05, () => VF.Textures.uv('shield_edge'), null, sky, blk, { rotY: rot, px: cx, pz: cz });
  }
  // first-person spear charge: held at the side pointing forward (the icon's diagonal, tip at its top right, lies
  // along the view), then the tip dips toward the ground as lift goes 0 -> 1
  // The spear turns about the hand (near its butt) from pointing forward to pointing down, while the hand rises a little
  // so the lowered spear stays in view.
  spearPose(id, lift, sky, blk) {
    const it = VF.ITEMS[id]; if (!it) return;
    const phi = 0.05 + lift * (SPEAR_DIP - 0.05), D = [0, -Math.sin(phi), -Math.cos(phi)], U = [0, Math.cos(phi), -Math.sin(phi)];
    const b = 0.7, W = [Math.sin(b), U[1] * Math.cos(b), U[2] * Math.cos(b)];     // in-plane side axis, turned toward the camera
    const N = [D[1] * W[2] - D[2] * W[1], D[2] * W[0] - D[0] * W[2], D[0] * W[1] - D[1] * W[0]];
    const size = 1.1, k = size / Math.SQRT2, grip = -0.55 * k;                   // grip: along the shaft, near the butt
    const C = [0.42, -0.42 + lift * 0.04, -0.7 - lift * 0.05];                   // the hand: steady, a touch higher as the tip dips
    this.sprite3D(it.icon, 0, 0, 0, size, 0, WHITE, sky, blk, (u, v, d) => {
      const a = u - 0.5, c = 0.5 - v, L = (a + c) * k - grip, Q = (c - a) * k;
      return [C[0] + L * D[0] + Q * W[0] + d * N[0], C[1] + L * D[1] + Q * W[1] + d * N[1], C[2] + L * D[2] + Q * W[2] + d * N[2]];
    });
  }
  // first-person bow draw: the bow comes up toward the middle of the view, upright with its top leaning left, the arrow
  // pointing ahead; the string comes back in three stages (the classic rules: 0, 65%, 90% of a full 20-tick draw) and at full draw the
  // bow trembles. The icon's up-left diagonal (the arrow) is laid along the view, its other diagonal (the bow) upright.
  bowPose(draw, sky, blk) {
    const f = Math.min(1, draw / 20), e = 1 - (1 - Math.min(1, draw / 5)) ** 2; // f: draw; e: raised (5 ticks, eased)
    const tn = f >= 0.9 ? 'bow_pulling_2' : f >= 0.65 ? 'bow_pulling_1' : 'bow_pulling_0';
    const shake = f >= 1 ? 0.006 : 0, jx = Math.sin(draw * 2.7) * shake, jy = Math.cos(draw * 3.3) * shake;
    const yaw = -0.75, pit = 0.1, roll = 0.3 - 0.1 * f;                          // the arrow points in across the view toward the crosshair
    const D = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];   // along the arrow
    let U = [0, 1, 0]; const dU = U[0] * D[0] + U[1] * D[1] + U[2] * D[2];
    U = [U[0] - D[0] * dU, U[1] - D[1] * dU, U[2] - D[2] * dU]; const ul = Math.hypot(...U); U = U.map(v => v / ul);
    const Sd = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]];  // to the side
    const Uw = [U[0] * Math.cos(roll) - Sd[0] * Math.sin(roll), U[1] * Math.cos(roll) - Sd[1] * Math.sin(roll), U[2] * Math.cos(roll) - Sd[2] * Math.sin(roll)];
    const N = [D[1] * Uw[2] - D[2] * Uw[1], D[2] * Uw[0] - D[0] * Uw[2], D[0] * Uw[1] - D[1] * Uw[0]];
    const size = 0.5, k = size / Math.SQRT2;
    // the hand: from the usual held spot to just right of centre, drawn back toward the eye as the string comes back
    const C = [0.5 - 0.26 * e + jx - D[0] * 0.07 * f, -0.55 + 0.3 * e + jy - D[1] * 0.07 * f, -0.8 + 0.06 * e - D[2] * 0.07 * f];
    this.sprite3D(tn, 0, 0, 0, size, 0, WHITE, sky, blk, (u, v, d) => {
      const a = u - 0.5, c = 0.5 - v, s = (c - a) * k, t = (a + c) * k;      // s: along the arrow (up-left), t: along the bow
      return [C[0] + s * D[0] + t * Uw[0] + d * N[0], C[1] + s * D[1] + t * Uw[1] + d * N[1], C[2] + s * D[2] + t * Uw[2] + d * N[2]];
    });
  }
  // classic-style extruded item: the sprite on front and back, plus 1-pixel side walls along every edge of its opaque pixels.
  // map(u, v, depth) optionally places the sprite's points (used for posed items such as a charging spear).
  sprite3D(tn, x, y, z, size, rot, tint, sky, blk, map) {
    const uv = VF.Textures.uv(tn), edges = this.spriteEdges(tn);
    const rx = Math.cos(rot), rz = -Math.sin(rot), nx = Math.sin(rot), nz = Math.cos(rot), t = size / 32; // half thickness = 1 pixel / 2
    // sprite coords: u 0..1 left->right, v 0..1 top->bottom, d depth (-1 back .. 1 front)
    const P = map ? (u, v, d) => map(u, v, d * t) : (u, v, d) => [x + rx * (u - 0.5) * size + nx * d * t, y + (1 - v) * size, z + rz * (u - 0.5) * size + nz * d * t];
    this.quad([P(0, 1, 1), P(1, 1, 1), P(1, 0, 1), P(0, 0, 1)], uv, tint, 1, sky, blk);
    this.quad([P(1, 1, -1), P(0, 1, -1), P(0, 0, -1), P(1, 0, -1)], [uv[2], uv[1], uv[0], uv[3]], tint, 0.85, sky, blk);
    const du = (uv[2] - uv[0]) / 16, dv = (uv[3] - uv[1]) / 16;
    for (const [px, py, dir] of edges) {
      const pu = [uv[0] + (px + 0.3) * du, uv[1] + (py + 0.3) * dv, uv[0] + (px + 0.7) * du, uv[1] + (py + 0.7) * dv];
      const u0 = px / 16, u1 = (px + 1) / 16, v0 = py / 16, v1 = (py + 1) / 16;
      if (dir === 0) this.quad([P(u0, v1, -1), P(u0, v1, 1), P(u0, v0, 1), P(u0, v0, -1)], pu, tint, 0.7, sky, blk);       // left
      else if (dir === 1) this.quad([P(u1, v1, 1), P(u1, v1, -1), P(u1, v0, -1), P(u1, v0, 1)], pu, tint, 0.7, sky, blk);  // right
      else if (dir === 2) this.quad([P(u0, v0, 1), P(u1, v0, 1), P(u1, v0, -1), P(u0, v0, -1)], pu, tint, 1.0, sky, blk);  // top
      else this.quad([P(u0, v1, -1), P(u1, v1, -1), P(u1, v1, 1), P(u0, v1, 1)], pu, tint, 0.5, sky, blk);                 // bottom
    }
  }
  // [px, py, side] for each opaque pixel side that borders a transparent pixel (0 left, 1 right, 2 top, 3 bottom)
  spriteEdges(tn) {
    let e = this.spriteCache.get(tn);
    if (e) return e;
    e = [];
    const T = VF.Textures, i = T.index[tn];
    if (i !== undefined) {
      const ox = (i % T.GRID) * 16, oy = Math.floor(i / T.GRID) * 16;
      const solid = (px, py) => px >= 0 && py >= 0 && px < 16 && py < 16 && this.atlasPix[((oy + py) * T.SIZE + ox + px) * 4 + 3] >= 128;
      for (let py = 0; py < 16; py++) for (let px = 0; px < 16; px++) {
        if (!solid(px, py)) continue;
        if (!solid(px - 1, py)) e.push([px, py, 0]);
        if (!solid(px + 1, py)) e.push([px, py, 1]);
        if (!solid(px, py - 1)) e.push([px, py, 2]);
        if (!solid(px, py + 1)) e.push([px, py, 3]);
      }
    }
    this.spriteCache.set(tn, e);
    return e;
  }
  // world point -> CSS pixel coords (or null if behind the camera)
  project(x, y, z) {
    const m = this.lastVP; if (!m) return null;
    const px = x - this.cam.x, py = y - this.cam.y, pz = z - this.cam.z;
    const cx = m[0] * px + m[4] * py + m[8] * pz + m[12], cy = m[1] * px + m[5] * py + m[9] * pz + m[13], cw = m[3] * px + m[7] * py + m[11] * pz + m[15];
    if (cw <= 0.05) return null;
    return [(cx / cw * 0.5 + 0.5) * this.canvas.clientWidth, (1 - (cy / cw * 0.5 + 0.5)) * this.canvas.clientHeight];
  }
}

const WHITE = [1, 1, 1];
const SPEAR_DIP = 0.25; // how far a spent spear charge dips its tip below level (radians; view.js matches it)
const BOXF = [
  { c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], s: 0.6 }, { c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], s: 0.6 },
  { c: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], s: 1.0 }, { c: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]], s: 0.5 },
  { c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], s: 0.8 }, { c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], s: 0.8 },
];
function frustumPlanes(m) {
  const p = [];
  const r = i => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = r(0), r1 = r(1), r2 = r(2), r3 = r(3);
  for (const [a, s] of [[r0, 1], [r0, -1], [r1, 1], [r1, -1], [r2, 1]]) p.push([r3[0] + s * a[0], r3[1] + s * a[1], r3[2] + s * a[2], r3[3] + s * a[3]]);
  return p;
}
function boxVisible(planes, x, y, z) {
  for (const p of planes) {
    const px = p[0] > 0 ? x + 16 : x, py = p[1] > 0 ? y + 16 : y, pz = p[2] > 0 ? z + 16 : z;
    if (p[0] * px + p[1] * py + p[2] * pz + p[3] < 0) return false;
  }
  return true;
}

VF.Renderer = Renderer;
})(globalThis.VF = globalThis.VF || {});
