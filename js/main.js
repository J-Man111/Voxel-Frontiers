// Voxel Frontier - boot, 20 TPS fixed-tick game loop with interpolated rendering, input.
(function (VF) {
'use strict';
const $ = id => document.getElementById(id);

const DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sneak: 'ShiftLeft', sprint: 'ControlLeft',
  inventory: 'KeyE', drop: 'KeyQ', chat: 'KeyT', command: 'Slash', debug: 'F3', perspective: 'F5', swapHands: 'KeyF', phase: 'KeyR' };
// controller buttons (Gamepad API standard mapping index) per action; rebindable in Controls (settings.pad). The defaults
// follow Switch positions: A right = 1, B bottom = 0, X top = 3, Y left = 2.
const DEFAULT_PAD = { jump: 1, sneak: 0, sprint: 10, inventory: 3, inventory2: 2, attack: 7, use: 6, hotbarNext: 5, hotbarPrev: 4,
  pause: 9, perspective: 12, drop: 13, swapHands: 15, phase: 14 };
const game = { settings: { fov: 75, sens: 1, padSens: 1, rd: 6, fullscreen: true, keys: { ...DEFAULT_KEYS }, pad: { ...DEFAULT_PAD } }, DEFAULT_KEYS, DEFAULT_PAD };
const K = action => game.settings.keys[action];
const keys = new Set();
let mouseL = false, mouseR = false, pressL = false, pressR = false;
let lastSpace = -100, lastW = -100, flyToggle = false, sprintKey = false;
let running = false, lastSave = 0;

window.addEventListener('error', e => showError(e.message + (e.filename ? ' @ ' + e.filename.split('/').pop() + ':' + e.lineno : '')));
function showError(msg) { const el = $('error'); el.style.display = 'block'; el.textContent += msg + '\n'; }

// ------------------------------------------------------------ start screen
function boot() {
  try {
    const saved = JSON.parse(localStorage.getItem('vf_settings') || '{}');
    Object.assign(game.settings, saved, { keys: { ...DEFAULT_KEYS, ...(saved.keys || {}) }, pad: { ...DEFAULT_PAD, ...(saved.pad || {}) } });
  } catch (e) { /* ignore */ }
  VF.applyAddons({}); // add-ons are per world: applied when a world starts
  // key rebinding (title screen and pause menu) gets keys before anything else
  window.addEventListener('keydown', e => { if (VF.keyCapture) { VF.keyCapture(e); e.stopImmediatePropagation(); } }, true);
  showTitle();
  requestAnimationFrame(padLoop);
}
const saveSettings = () => { localStorage.setItem('vf_settings', JSON.stringify(game.settings)); return true; };
const H = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); if (text !== undefined) e.textContent = text; return e; };
const menuBody = () => { const b = $('menuBody'); b.innerHTML = ''; b.className = ''; return b; };

// ---- world metadata: localStorage 'vf_meta_<id>' = { name, seed, seedText, mode, cheats, created, lastPlayed }
function worldMeta(id) {
  let m = null;
  try { m = JSON.parse(localStorage.getItem('vf_meta_' + id)); } catch (e) { /* ignore */ }
  if (!m) { // worlds saved before world names existed
    const seed = id.startsWith('seed_') ? +id.slice(5) >>> 0 : 0;
    m = { name: 'World ' + seed, seed, seedText: String(seed), mode: 'survival', created: 0, lastPlayed: 0 };
  }
  // fill in settings added after the world was made (new cheat groups default on)
  m.cheats = Object.assign(VF.allCheats(m.cheats ? m.cheats.enabled : true), m.cheats || {});
  m.rules = Object.assign(VF.defaultRules(), m.rules || {});
  // add-ons switched on for this world (worlds from before per-world add-ons take the old global choice)
  if (!m.addons) m.addons = Object.assign({}, game.settings.addons || {});
  return m;
}
const setWorldMeta = (id, m) => localStorage.setItem('vf_meta_' + id, JSON.stringify(m));
function listWorlds() {
  const ids = new Set(VF.World.list());
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('vf_meta_')) ids.add(k.slice(8)); }
  return [...ids].map(id => ({ id, meta: worldMeta(id) })).sort((a, b) => (b.meta.lastPlayed || 0) - (a.meta.lastPlayed || 0));
}

function showTitle() {
  const b = menuBody(); b.className = 'col';
  H('button', '', b, 'Create / Load World').onclick = showWorlds;
  H('button', '', b, 'Add-ons').onclick = showAddons;
  H('button', '', b, 'Options...').onclick = showOptions;
}
// premade add-ons (addons.js) are switched on per world (world metadata `addons`); a checkbox per add-on writes into `on`
function addonChecks(parent, on, onChange) {
  const list = H('div', 'addonlist', parent);
  for (const ad of VF.ADDONS) {
    const row = H('label', 'addon', list), cb = H('input', '', row); cb.type = 'checkbox'; cb.checked = !!on[ad.key];
    const txt = H('div', '', row); H('div', 'aname', txt, ad.name); H('div', 'adesc', txt, ad.desc);
    cb.onchange = () => { on[ad.key] = cb.checked; if (onChange) onChange(); };
  }
  return list;
}
const addonNames = on => VF.ADDONS.filter(ad => on && on[ad.key]).map(ad => ad.name);
// title screen: the add-ons that new worlds start with (each world keeps its own choice)
function showAddons() {
  const b = menuBody(); b.className = 'col box';
  H('div', 'mtitle', b, 'Add-ons');
  H('div', 'help', b, 'Add-ons are chosen per world. The ones ticked here start ticked on the Create New World screen; ' +
    'to change an existing world, select it under Create / Load World and press Add-ons.');
  const on = game.settings.addons = game.settings.addons || {};
  addonChecks(b, on, saveSettings);
  H('button', '', b, 'Done').onclick = showTitle;
}
// one world's add-ons (from the world list)
function showWorldAddons(id) {
  const m = worldMeta(id), b = menuBody(); b.className = 'col box';
  H('div', 'mtitle', b, 'Add-ons: ' + (m.name || 'Unnamed world'));
  addonChecks(b, m.addons, () => setWorldMeta(id, m));
  H('div', 'help', b, 'Turning an add-on off hides its items and enchantments in this world; ones already in it keep working.');
  H('button', '', b, 'Done').onclick = showWorlds;
}
function showOptions() {
  const b = menuBody(); b.className = 'col box';
  H('div', 'mtitle', b, 'Options');
  VF.buildOptions(b, { settings: game.settings, save: saveSettings, onControls: showControlsTitle });
  const help = H('div', 'help', b);
  help.innerHTML = '<b>WASD</b> move &middot; <b>Space</b> jump (double-tap to fly in creative) &middot; <b>Shift</b> sneak &middot; <b>Ctrl</b> or double-tap <b>W</b> sprint<br>' +
    '<b>Left click</b> mine / attack &middot; <b>Right click</b> place / use / eat &middot; <b>Middle click</b> pick block (creative)<br>' +
    '<b>E</b> inventory &middot; <b>Q</b> drop (Ctrl+Q stack) &middot; <b>1-9 / wheel</b> hotbar &middot; <b>T</b> or <b>/</b> chat &middot; <b>F3</b> debug &middot; <b>Esc</b> menu<br>' +
    'Default keys shown; change them under Controls. Type <code>/help</code> in game for commands.';
  H('button', '', b, 'Done').onclick = () => { saveSettings(); showTitle(); };
}
function showControlsTitle() {
  const b = menuBody(); b.className = 'col box';
  VF.buildControls(b, { settings: game.settings, defaults: DEFAULT_KEYS, padDefaults: DEFAULT_PAD, save: saveSettings, onDone: showOptions });
}
function showWorlds() {
  const b = menuBody(); b.className = 'col box';
  H('div', 'mtitle', b, 'Select World');
  const list = H('div', 'worldlist', b);
  const worlds = listWorlds();
  let sel = null;
  const btnRow = H('div', 'row', b);
  const play = H('button', '', btnRow, 'Play Selected World'), adds = H('button', '', btnRow, 'Add-ons...'), del = H('button', '', btnRow, 'Delete');
  const refresh = () => { play.disabled = del.disabled = adds.disabled = !sel; for (const r of list.children) r.classList.toggle('sel', r.dataset.id === (sel && sel.id)); };
  if (!worlds.length) H('div', 'empty', list, 'No saved worlds yet. Press "Create New World" to make one.');
  for (const w of worlds) {
    const m = w.meta, row = H('div', 'world', list); row.dataset.id = w.id;
    H('div', 'wname', row, m.name || 'Unnamed world');
    const played = m.lastPlayed ? new Date(m.lastPlayed).toLocaleString() : 'never';
    const cheats = !m.cheats.enabled ? 'Cheats off' : !m.cheats.commands ? 'Cheats on, commands off' : VF.CHEATS.every(c => m.cheats[c.key]) ? 'Cheats on' : 'Some cheats on';
    const kept = m.rules.keepInventory ? ' · Keep inventory' : '', an = addonNames(m.addons), adText = an.length ? ' · Add-ons: ' + an.join(', ') : '';
    H('div', 'winfo', row, `${m.mode === 'creative' ? 'Creative' : 'Survival'} · ${cheats}${kept}${adText} · Seed ${m.seedText || m.seed} · Last played ${played}`);
    row.onclick = () => { sel = w; refresh(); };
    row.ondblclick = () => playWorld(w.id);
  }
  play.onclick = () => sel && playWorld(sel.id);
  adds.onclick = () => sel && showWorldAddons(sel.id);
  del.onclick = () => {
    if (!sel || !confirm(`Delete "${sel.meta.name}"? This can't be undone.`)) return;
    VF.World.remove(sel.id); localStorage.removeItem('vf_meta_' + sel.id); showWorlds();
  };
  refresh();
  const row2 = H('div', 'row', b);
  H('button', '', row2, 'Create New World').onclick = showCreate;
  H('button', '', row2, 'Back').onclick = showTitle;
}
function showCreate() {
  const b = menuBody(); b.className = 'col box';
  H('div', 'mtitle', b, 'Create New World');
  const field = (label, input) => { const r = H('label', 'field', b); H('span', '', r, label); r.appendChild(input); return input; };
  const name = field('World name', H('input')); name.type = 'text'; name.value = 'New World'; name.maxLength = 40;
  const seed = field('Seed', H('input')); seed.type = 'text'; seed.placeholder = 'Leave blank for a random seed';
  const mode = field('Game mode', H('select'));
  for (const [v, t] of [['survival', 'Survival'], ['creative', 'Creative']]) { const o = H('option', '', mode, t); o.value = v; }

  // ---- cheats: master switch, game rules, commands (+ each command group)
  const box = H('fieldset', 'cheats', b);
  H('legend', '', box, 'Cheats');
  const check = (parent, label, checked, note) => {
    const r = H('label', '', parent); const cb = H('input', '', r); cb.type = 'checkbox'; cb.checked = checked;
    H('span', '', r, label); if (note) H('span', 'cmds', r, note); return cb;
  };
  const master = check(H('div', 'master', box), 'Allow cheats', false);
  const cheats = VF.allCheats(false), rules = VF.defaultRules();
  let touched = false;
  const inner = H('div', 'cheatlist', box);
  H('div', 'subhead', inner, 'Game rules');
  const ruleBoxes = VF.GAMERULES.map(r => {
    const cb = check(inner, r.label, r.def, r.key + (r.mobs ? ' (no mobs yet)' : ''));
    cb.onchange = () => { rules[r.key] = cb.checked; };
    return cb;
  });
  H('div', 'subhead', inner, 'Commands');
  const cmdMaster = check(inner, 'Allow commands', true, 'turns every cheat command on or off');
  const cmdList = H('div', 'cheatlist', inner);
  const boxes = VF.CHEATS.map(c => { const cb = check(cmdList, c.label, true, c.cmds); cb.onchange = () => { cheats[c.key] = cb.checked; }; return cb; });
  const allRow = H('div', 'row', cmdList);
  const setAll = v => VF.CHEATS.forEach((c, i) => { boxes[i].checked = v; cheats[c.key] = v; });
  H('button', 'small', allRow, 'All commands on').onclick = () => setAll(true);
  H('button', 'small', allRow, 'All commands off').onclick = () => setAll(false);
  const sync = () => {
    cheats.enabled = master.checked; cheats.commands = cmdMaster.checked;
    inner.classList.toggle('off', !master.checked); cmdList.classList.toggle('off', master.checked && !cmdMaster.checked);
    for (const x of [...ruleBoxes, cmdMaster]) x.disabled = !master.checked;
    for (const x of [...boxes, ...allRow.children]) x.disabled = !master.checked || !cmdMaster.checked;
  };
  cmdMaster.onchange = sync;
  master.onchange = () => { touched = true; sync(); };
  mode.onchange = () => { if (!touched) { master.checked = mode.value === 'creative'; sync(); } }; // like the classic rules: creative worlds default to cheats on
  sync();

  // add-ons for this world (start from the title screen's defaults)
  const abox = H('fieldset', 'cheats', b);
  H('legend', '', abox, 'Add-ons');
  const addons = Object.assign({}, game.settings.addons || {});
  addonChecks(abox, addons);

  const row = H('div', 'row', b);
  H('button', '', row, 'Create World').onclick = () => {
    const txt = seed.value.trim();
    const s = !txt ? Math.floor(Math.random() * 4294967296) >>> 0 : /^-?\d+$/.test(txt) ? (+txt >>> 0) : VF.hashString(txt);
    const id = 'w' + Date.now().toString(36);
    // with cheats off the world keeps the default game rules
    setWorldMeta(id, { name: name.value.trim() || 'New World', seed: s, seedText: txt || String(s), mode: mode.value, cheats, addons,
      rules: cheats.enabled ? rules : VF.defaultRules(), created: Date.now(), lastPlayed: 0 });
    playWorld(id);
  };
  H('button', '', row, 'Cancel').onclick = showWorlds;
  name.focus(); name.select();
}
function playWorld(id) {
  const meta = worldMeta(id);
  meta.lastPlayed = Date.now(); setWorldMeta(id, meta);
  // an error while the world loads would otherwise show only as "Script error." (file:// pages hide messages from other files)
  try { start(id, meta); } catch (e) { reportError(e); showError('(the world could not be loaded: please report the message above)'); }
}

function start(id, meta) {
  $('menu').style.display = 'none';
  $('hud').style.display = 'block';
  const mode = meta.mode;
  game.meta = meta; game.cheats = meta.cheats;
  VF.applyAddons(meta.addons); // this world's add-ons
  game.saveMeta = () => setWorldMeta(id, meta);
  const renderer = new VF.Renderer($('gl'));
  const hookUp = (world, ents) => {
    world.rules = meta.rules; // same object, so /gamerule changes are saved with the metadata
    world.renderDist = game.settings.rd || 6;
    world.hooks.onUnload = ch => renderer.freeChunk(ch);
    world.hooks.dropItem = (x, y, z, st) => ents.spawnItem(x, y, z, st);
    world.hooks.spawnFalling = (x, y, z, s) => ents.spawnFalling(x, y, z, s);
    world.hooks.primeTnt = (x, y, z, fuse, igniter) => ents.spawnTnt(x, y, z, fuse, igniter);
    world.hooks.dropXp = (x, y, z, v) => ents.spawnXp(x, y, z, v);
  };
  const world = VF.World.load(id) || new VF.World(meta.seed, id);
  const ents = new VF.Entities(world);
  hookUp(world, ents);
  const player = new VF.Player(world, ents);
  Object.assign(game, { world, renderer, ents, player, dim: 'frontier', dims: { frontier: { world, ents } }, pendingPortal: null });
  // ---- dimensions: the Cinderdeep, the Starreach and the Sere are their own Worlds saved as 'vf_world_<id>@cinder' / '@starreach' / '@sere'. Only the current one keeps chunks loaded.
  game.makeDim = dim => {
    const w = VF.World.load(id + '@' + dim) || new VF.World(meta.seed, id + '@' + dim, dim);
    const e = new VF.Entities(w);
    hookUp(w, e);
    if (w.extra && w.extra.ents) e.restore(w.extra.ents);
    return { world: w, ents: e };
  };
  game.switchDim = to => {
    if (to === game.dim) return;
    const old = game.dims[game.dim];
    for (const c of [...old.world.chunks.values()]) old.world.unloadChunk(c); // block entities move to savedBE, meshes are freed
    const d = game.dims[to] || (game.dims[to] = game.makeDim(to));
    d.world.renderDist = game.settings.rd || 6;
    game.dim = to; game.world = d.world; game.ents = d.ents;
    player.world = d.world; player.ents = d.ents;
    game.pendingPortal = null;
  };
  // through a Cinder portal: x/z divided (or multiplied) by 8; the destination portal is found or built once its chunks exist
  game.travel = () => {
    if (game.dim === 'starreach') return; // Cinder portals do nothing in the Starreach
    const P = player, to = game.dim === 'cinder' ? 'frontier' : 'cinder';
    if (P.vehicle) P.dismount();
    const s = game.world.getBlock(Math.floor(P.x), Math.floor(P.y + 0.5), Math.floor(P.z));
    const ax = (s & 1023) === VF.B.cinder_portal ? (s >>> 10) & 1 : 0;
    const f = to === 'cinder' ? 1 / 8 : 8, tx = P.x * f, tz = P.z * f;
    const ty = to === 'cinder' ? Math.max(33, Math.min(118, P.y)) : Math.max(-50, Math.min(300, P.y));
    game.switchDim(to);
    const portal = VF.CinderPortal.nearest(game.world, tx, tz, to === 'cinder' ? 16 : 128);
    const sp = portal ? VF.CinderPortal.standPos(portal) : [tx, ty, tz];
    game.pendingPortal = { x: sp[0], y: sp[1], z: sp[2], ax, portal };
    P.x = sp[0]; P.y = sp[1]; P.z = sp[2]; P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.savePrev();
    P.portalCd = 20; P.portalTime = 0;
    VF.sfx('portal_travel', P.x, P.y + 1, P.z, 0.8);
    game.ui.log(to === 'cinder' ? 'Entering the Cinderdeep' : 'Returning to the Frontier', '#c8f');
    game.save();
  };
  // through a Sere portal (sere.js): Frontier <-> the Sere at the same x/z; the linked portal is used, or one is built
  game.travelSere = () => {
    if (game.dim !== 'frontier' && game.dim !== 'sere') return;
    const P = player, to = game.dim === 'sere' ? 'frontier' : 'sere', SP = VF.SerePortal;
    if (P.vehicle) P.dismount();
    const s = game.world.getBlock(Math.floor(P.x), Math.floor(P.y + 0.5), Math.floor(P.z));
    const ax = (s & 1023) === VF.B.sere_portal ? (s >>> 10) & 1 : 0;
    const tx = P.x, tz = P.z, ty = Math.max(-50, Math.min(300, P.y));
    game.switchDim(to);
    const portal = SP.nearest(game.world, tx, tz, 128);
    const sp = portal ? SP.standPos(portal) : [tx, ty, tz];
    const pend = { x: sp[0], y: sp[1], z: sp[2], ax, portal };
    pend.arrive = w => SP.arrive(w, pend);
    game.pendingPortal = pend;
    P.x = sp[0]; P.y = sp[1]; P.z = sp[2]; P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.savePrev();
    P.portalCd = 20; P.portalTime = 0;
    VF.sfx('portal_travel', P.x, P.y + 1, P.z, 0.8, 1.4);
    game.ui.log(to === 'sere' ? 'Entering the Sere' : 'Returning to the Frontier', '#fc8');
    game.save();
  };
  // through an Star portal: from the Frontier (or the Cinderdeep) to the obsidian platform in the Starreach; from the exit portal in
  // the Starreach back to the player's spawn point (bed, else world spawn). pendingPortal.arrive runs once the chunks are ready.
  game.travelStarreach = () => {
    const P = player;
    if (P.vehicle) P.dismount();
    if (game.dim !== 'starreach') {
      game.switchDim('starreach');
      const sp = VF.Starreach.arrivePos();
      P.x = sp[0]; P.y = sp[1]; P.z = sp[2]; P.yaw = Math.PI / 2; P.pitch = 0; // facing west, toward the island
      game.pendingPortal = { arrive: w => { VF.Starreach.platform(w); return VF.Starreach.arrivePos(); } };
      game.ui.log('Entering the Starreach', '#c8f');
    } else {
      game.switchDim('frontier');
      const bed = P.bed, sp = P.spawn || game.world.findSpawn();
      if (bed) { P.x = bed[0] + 0.5; P.y = bed[1] + 1; P.z = bed[2] + 0.5; } else { P.x = sp[0]; P.y = sp[1] + 1; P.z = sp[2]; }
      game.pendingPortal = { arrive: w => {
        if (bed) {
          if (VF.BLOCKS[w.getBlock(bed[0], bed[1], bed[2]) & 1023].bed) { const p = P.bedStandPos(bed[0], bed[1], bed[2]); if (p) return p; }
          else { P.bed = null; game.ui.log('You have no home bed, or it was obstructed', '#fc6'); }
        }
        P.needsGround = true;
        return [sp[0], sp[1] + 1, sp[2]];
      } };
      game.ui.log('Returning to the Frontier', '#c8f');
    }
    P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.portalTime = 0; P.savePrev();
    VF.sfx('portal_travel', P.x, P.y + 1, P.z, 0.8);
    game.save();
  };
  // through an Star gateway (same world): to the outer islands, or from an exit gateway back to the main island
  game.gateway = ev => {
    const P = player, d = VF.Starreach && VF.Starreach.gatewayTravel(game.world, ev.x, ev.y, ev.z);
    if (!d) return;
    if (P.vehicle) P.dismount();
    P.gliding = false;
    P.x = d.pos[0]; P.y = d.pos[1]; P.z = d.pos[2]; P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.gateCd = 40; P.savePrev();
    game.pendingPortal = { arrive: d.arrive };
    VF.sfx('gateway', P.x, P.y + 1, P.z, 1);
  };
  // /dimension: Frontier <-> Cinder at the scaled x/z (x8), onto a safe floor; into the Starreach on the arrival platform;
  // out of the Starreach to the spawn point (same as the exit portal)
  game.goDim = to => {
    const P = player, from = game.dim;
    if (from === 'starreach' && to === 'frontier') { game.travelStarreach(); return; }
    if (P.vehicle) P.dismount();
    if (P.sleeping) P.wakeUp();
    if (to === 'starreach') { game.travelStarreach(); return; }
    const f = (from === 'frontier' || from === 'sere') && to === 'cinder' ? 1 / 8 : from === 'cinder' && (to === 'frontier' || to === 'sere') ? 8 : 1; // the Sere is 1:1 with the Frontier
    const tx = from === 'starreach' ? 0.5 : P.x * f, tz = from === 'starreach' ? 0.5 : P.z * f;
    game.switchDim(to);
    P.x = tx; P.y = to === 'cinder' ? 70 : 100; P.z = tz;
    game.pendingPortal = { arrive: w => safeSpot(w, tx, tz, to === 'cinder') };
    P.vx = P.vy = P.vz = 0; P.fallDistance = 0; P.portalTime = 0; P.portalCd = 20; P.savePrev();
    VF.sfx('portal_travel', P.x, P.y + 1, P.z, 0.8);
    game.ui.log(to === 'cinder' ? 'Entering the Cinderdeep' : to === 'sere' ? 'Entering the Sere' : 'Returning to the Frontier', '#c8f');
    game.save();
  };
  // a free 2-block-high spot on solid ground (not lava) near x/z; in the Cinderdeep, a 3x3 obsidian ledge if none is found
  const safeSpot = (w, x, z, cinder) => {
    const bx = Math.floor(x), bz = Math.floor(z), B = VF.B, id = s => s & 1023;
    const ok = (cx, y, cz) => { const b = id(w.getBlock(cx, y - 1, cz)); return VF.SOLID[b] && !VF.FLUID[b] && b !== B.magma_block && b !== B.bedrock && w.getBlock(cx, y, cz) === 0 && w.getBlock(cx, y + 1, cz) === 0; };
    for (let r = 0; r <= 12; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const cx = bx + dx, cz = bz + dz;
      if (!w.isReady(cx, cz)) continue;
      if (cinder) { for (let y = 118; y > 32; y--) if (ok(cx, y, cz)) return [cx + 0.5, y, cz + 0.5]; }
      else {
        const c = w.chunkAt(cx, cz), y = c.hmWater[((cz & 15) << 4) | (cx & 15)];
        if (ok(cx, y, cz)) return [cx + 0.5, y, cz + 0.5];
        if (VF.FLUID[id(w.getBlock(cx, y - 1, cz))] === 1 && r >= 12) return [cx + 0.5, y, cz + 0.5]; // all ocean: float on the water
      }
    }
    if (!cinder) { player.needsGround = true; return [x, 100, z]; }
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      w.setBlock(bx + dx, 63, bz + dz, VF.state(B.obsidian));
      for (let dy = 1; dy <= 3; dy++) w.setBlock(bx + dx, 63 + dy, bz + dz, 0);
    }
    return [bx + 0.5, 64, bz + 0.5];
  };
  VF.onRespawnDim = () => game.switchDim('frontier'); // dying in the Cinderdeep, the Starreach or the Sere: respawn in the Frontier
  game.icons = VF.Textures.buildIcons(renderer.atlasCanvas);
  game.ui = new VF.UI(game);
  if (VF.Sound) VF.Sound.setVolume(game.settings.volume === undefined ? 1 : game.settings.volume);
  game.view = 0;
  const ex = world.extra;
  if (ex && ex.player) {
    player.restore(ex.player); ents.restore(ex.ents);
    const alive = ex.player.alive !== false && !(ex.player.health <= 0);
    if ((ex.dim === 'cinder' || ex.dim === 'starreach' /* || ex.dim === 'sere' SERE-OFF */) && alive) game.switchDim(ex.dim); // saved while in the Cinderdeep, the Starreach or the Sere
    if (ex.dim === 'sere') player.needsGround = true; // SERE-OFF: saved in the Sere -> the same x/z in the Frontier, lifted out of any terrain
  }
  else {
    const sp = world.findSpawn();
    player.x = sp[0]; player.y = sp[1]; player.z = sp[2]; player.spawn = sp; player.savePrev();
    player.mode = mode;
    player.needsGround = true;
    if (mode === 'creative') player.flying = false;
  }
  game.save = () => {
    saveSettings();
    meta.mode = player.mode; meta.lastPlayed = Date.now(); setWorldMeta(id, meta);
    const ov = game.dims.frontier, ne = game.dims.cinder, en = game.dims.starreach, si = game.dims.sere;
    let ok = ov.world.save({ player: player.serialize(), ents: ov.ents.serialize(), dim: game.dim });
    if (ne) ok = ne.world.save({ ents: ne.ents.serialize() }) && ok;
    if (en) ok = en.world.save({ ents: en.ents.serialize() }) && ok;
    if (si) ok = si.world.save({ ents: si.ents.serialize() }) && ok;
    return ok;
  };
  // Fullscreen + Keyboard Lock is the only way a page can capture Ctrl+W / Ctrl+T etc. (Chromium browsers).
  game.lockPointer = () => {
    if (game.settings.fullscreen && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().then(() => { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(() => {}); }).catch(() => {});
    } else if (document.fullscreenElement && navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(() => {});
    const r = $('gl').requestPointerLock(); if (r && r.catch) r.catch(() => {});
  };
  game.debugLines = debugLines;
  setupInput();
  running = true; lastSave = performance.now();
  game.ui.log('Welcome to Voxel Frontier! Press E for inventory, T for chat, /help for commands.', '#ffd');
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------ input
function setupInput() {
  const cv = $('gl'), ui = game.ui, p = game.player;
  cv.addEventListener('mousedown', e => {
    if (VF.Sound) VF.Sound.init(); // browsers only allow audio after a user gesture
    if (ui.open) return;
    if (document.pointerLockElement !== cv) { game.lockPointer(); return; }
    if (e.button === 0) { mouseL = true; pressL = true; }
    if (e.button === 2) { mouseR = true; pressR = true; }
    if (e.button === 1 && p.creative && p.target) { // pick block
      const vd = VF.blockDef(p.target.state), b = vd.itemName ? VF.I[vd.itemName] : VF.blockItem(p.target.state & 1023); // (variant blocks pick their own item)
      if (VF.ITEMS[b]) { const i = p.inv.slots.findIndex(s => s && s.id === b); if (i >= 0 && i < 9) p.inv.sel = i; else p.inv.held = { id: b, count: 64, damage: 0 }; }
      e.preventDefault();
    }
  });
  window.addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === cv;
    $('hint').style.display = locked || ui.open ? 'none' : 'block';
    if (!locked) { mouseL = mouseR = false; keys.clear(); if (running && !ui.open && p.alive) ui.showPause(); }
  });
  document.addEventListener('mousemove', e => {
    if (document.pointerLockElement !== cv) return;
    const s = 0.0025 * game.settings.sens;
    p.yaw -= e.movementX * s;
    p.pitch = Math.max(-Math.PI / 2 + 0.001, Math.min(Math.PI / 2 - 0.001, p.pitch - e.movementY * s));
  });
  window.addEventListener('wheel', e => {
    if (ui.open) return;
    p.inv.sel = (p.inv.sel + (e.deltaY > 0 ? 1 : 8)) % 9;
  }, { passive: true });
  window.addEventListener('keydown', e => {
    if (ui.chatOpen) { ui.chatKey(e); return; }
    const locked = document.pointerLockElement === cv;
    // while the mouse is captured, swallow browser shortcuts (Ctrl+W/T/N need fullscreen keyboard lock, see lockPointer)
    if (locked && !['F11', 'F12'].includes(e.code)) e.preventDefault();
    if (e.code === K('debug')) { ui.debug = !ui.debug; e.preventDefault(); return; }
    if (e.code === K('perspective') && !ui.screen && locked) { game.view = (game.view + 1) % 3; if (VF.View) ui.log(VF.View.VIEW_NAMES[game.view], '#aaa'); e.preventDefault(); return; }
    if (ui.screen) {
      if (e.code === K('swapHands') && ui.swapHovered()) return; // F over an inventory slot: swap it with the off hand (the classic rules)
      if (e.code === 'Escape' || (e.code === K('inventory') && ui.screen.name !== 'pause' && ui.screen.name !== 'death' && ui.screen.name !== 'controls')) {
        if (ui.screen.name === 'controls') ui.showPause();
        else if (ui.screen.name !== 'death') ui.close();
      }
      return;
    }
    if (!locked) return; // no game shortcuts while the mouse cursor is visible
    if (e.repeat && (e.code === K('jump') || e.code === K('forward'))) { keys.add(e.code); return; }
    keys.add(e.code);
    const tnow = game.world.ticks;
    if (e.code === K('jump')) { if (tnow - lastSpace < 7 && p.creative) flyToggle = true; lastSpace = tnow; }
    if (e.code === K('forward')) { if (tnow - lastW < 7) sprintKey = true; lastW = tnow; }
    if (e.code.startsWith('Digit') && e.code !== 'Digit0' && !Object.values(game.settings.keys).includes(e.code)) p.inv.sel = +e.code.slice(5) - 1;
    if (e.code === K('inventory')) openInventory();
    else if (e.code === K('drop')) p.dropHeld(e.ctrlKey);
    else if (e.code === K('swapHands')) p.swapHands();
    else if (e.code === K('phase') && VF.Starsteel) VF.Starsteel.phase(p); // Starsteel add-on: full-set Phase Teleport
    else if (e.code === K('chat')) ui.openChat('');
    else if (e.code === K('command')) ui.openChat('/');
    else if (e.code === 'Escape') ui.showPause();
  });
  window.addEventListener('keyup', e => { keys.delete(e.code); if (e.code === K('forward')) sprintKey = false; });
  window.addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });
  // backup for browsers without Keyboard Lock: ask before the tab closes
  window.addEventListener('beforeunload', e => { if (!running) return; game.save(); if (!game.quitting) { e.preventDefault(); e.returnValue = ''; } });
}

// the inventory key (and a controller's X / Y): riding a tamed horse, donkey or mule opens its inventory (the classic rules)
function openInventory() {
  const p = game.player, v = p.vehicle;
  if (v && VF.HorseGear && VF.HorseGear.isHorse(v) && v.tamed && !v.baby) game.ui.openScreen('horse', { mob: v });
  else game.ui.openScreen('inventory');
}

function buildInput() {
  const ui = game.ui, idle = ui.open;
  const k = c => !idle && keys.has(c);
  const P = !idle && pad.on; // a game controller adds to the keyboard and mouse (gamepad section below)
  const cl = v => Math.max(-1, Math.min(1, v));
  const inp = {
    fwd: cl((k(K('forward')) ? 1 : 0) - (k(K('back')) ? 1 : 0) + (P ? pad.fwd : 0)),
    strafe: cl((k(K('right')) ? 1 : 0) - (k(K('left')) ? 1 : 0) + (P ? pad.strafe : 0)),
    jump: k(K('jump')) || (P && pad.jump), sneak: k(K('sneak')) || (P && pad.sneak),
    sprint: k(K('sprint')) || (sprintKey && k(K('forward'))) || (P && pad.sprint),
    attack: !idle && (mouseL || (P && pad.attack)), attackPressed: !idle && pressL,
    use: !idle && (mouseR || (P && pad.use)), usePressed: !idle && pressR,
    flyToggle,
  };
  pressL = pressR = false; flyToggle = false;
  return inp;
}

// ------------------------------------------------------------ game controller (Gamepad API, standard mapping)
// The face buttons are named by their Switch positions: A right, B bottom, X top, Y left (on an Xbox pad these are the
// buttons labelled B, A, Y, X). In play: left stick moves, right stick looks, A = jump (Space), B = sneak (Left Shift),
// left stick click = sprint (until you stop moving forward), X / Y = inventory, RT = attack, LT = use / interact,
// RB / LB = next / previous hotbar slot, Start = pause, D-pad up = camera view, down = drop item, right = swap hands.
// In menus and inventories a cursor appears: left stick moves it, right stick scrolls, A or RT = left click,
// LT = right click, hold LB or RB to shift-click, B = back / close, X / Y close the inventory, Start closes the pause menu.
// The bindings come from settings.pad (Controls screen); in menus the jump and attack buttons click, use right-clicks,
// sneak goes back, the hotbar buttons held make it a shift-click, the inventory buttons close inventories, pause closes pause.
const PB = new Proxy({}, { get: (_, a) => game.settings.pad[a] });
const pad = { on: false, prev: [], fwd: 0, strafe: 0, jump: false, sneak: false, sprint: false, attack: false, use: false,
  cx: 0, cy: 0, cur: null, hover: [], active: false };
let padT = 0;
function padLoop(now) {
  const dt = Math.min(0.1, (now - (padT || now)) / 1000); padT = now;
  try { pollPad(dt); } catch (e) { reportError(e); }
  requestAnimationFrame(padLoop);
}
function padRelease() { pad.fwd = pad.strafe = 0; pad.jump = pad.sneak = pad.sprint = pad.attack = pad.use = false; }
function pollPad(dt) {
  const gp = navigator.getGamepads ? Array.from(navigator.getGamepads()).find(g => g && g.connected) : null;
  if (!gp) { if (pad.on) { pad.on = false; padRelease(); padCursor(false); } return; }
  const now = gp.buttons.map(b => !!b && (b.pressed || b.value > 0.5)), was = pad.prev; pad.prev = now;
  const hit = i => now[i] && !was[i];
  if (VF.padCapture) { const i = now.findIndex((v, k) => v && !was[k]); if (i >= 0) VF.padCapture(i); return; } // Controls: binding a button
  const ax = i => { const v = gp.axes[i] || 0, a = Math.abs(v); return a < 0.18 ? 0 : Math.sign(v) * (a - 0.18) / 0.82; };
  const lx = ax(0), ly = ax(1), rx = ax(2), ry = ax(3);
  if (!pad.on) { // wake up on the first press or push
    if (!now.some(Boolean) && !lx && !ly && !rx && !ry) return;
    pad.on = true; pad.cx = innerWidth / 2; pad.cy = innerHeight / 2;
    if (VF.Sound) VF.Sound.init();
  }
  if (now.some(Boolean) || lx || ly || rx || ry) pad.active = true; // until the real mouse moves
  const ui = game.ui, p = game.player;
  if (ui && ui.chatOpen) { padRelease(); padCursor(false); return; } // typing: the keyboard has it
  const menu = !running || !ui || !!ui.screen || !p.alive;
  if (menu) {
    padRelease(); pad.mute = now.slice(); // buttons held when the menu closes don't act in the game until let go
    if (!pad.active) return;
    if (!pad.inMenu) { pad.inMenu = true; pad.cx = innerWidth / 2; pad.cy = innerHeight / 2; padMove(); } // a screen opened: start in the middle
    // left stick moves the cursor, right stick scrolls what is under it
    const CURSOR_SPEED = 550; // menu cursor, pixels per second at full tilt (was 1100)
    if (lx || ly) { pad.cx = Math.max(0, Math.min(innerWidth - 1, pad.cx + lx * Math.abs(lx) * CURSOR_SPEED * dt)); pad.cy = Math.max(0, Math.min(innerHeight - 1, pad.cy + ly * Math.abs(ly) * CURSOR_SPEED * dt)); }
    if (lx || ly || !pad.cur || pad.cur.style.display === 'none') padMove();
    if (ry) padScroll(ry * Math.abs(ry) * 1400 * dt);
    const shift = now[PB.hotbarPrev] || now[PB.hotbarNext];
    if (hit(PB.jump) || hit(PB.attack)) padClick(0, shift);
    if (hit(PB.use)) padClick(2, shift);
    if (ui && ui.screen) {
      const nm = ui.screen.name;
      if (hit(PB.sneak) && nm !== 'death') { if (nm === 'controls') ui.showPause(); else ui.close(); }
      else if ((hit(PB.inventory) || hit(PB.inventory2)) && nm !== 'pause' && nm !== 'death' && nm !== 'controls') ui.close();
      else if (hit(PB.pause) && nm === 'pause') ui.close();
    }
    return;
  }
  // playing
  pad.inMenu = false;
  padCursor(false);
  if (pad.active) $('hint').style.display = 'none';
  pad.fwd = -ly; pad.strafe = lx;
  const mute = pad.mute || []; for (let i = 0; i < mute.length; i++) if (!now[i]) mute[i] = false;
  const held = i => now[i] && !mute[i];
  pad.jump = held(PB.jump); pad.sneak = held(PB.sneak);
  if (hit(PB.sprint)) pad.sprint = true;
  if (pad.fwd < 0.3) pad.sprint = false;
  pad.attack = held(PB.attack); pad.use = held(PB.use);
  if (hit(PB.attack)) pressL = true;
  if (hit(PB.use)) pressR = true;
  const tnow = game.world.ticks;
  if (hit(PB.jump)) { if (tnow - lastSpace < 7 && p.creative) flyToggle = true; lastSpace = tnow; } // double-tap jump: fly (creative)
  if (hit(PB.hotbarNext)) p.inv.sel = (p.inv.sel + 1) % 9;
  if (hit(PB.hotbarPrev)) p.inv.sel = (p.inv.sel + 8) % 9;
  if (hit(PB.inventory) || hit(PB.inventory2)) { padRelease(); openInventory(); return; }
  if (hit(PB.pause)) { padRelease(); ui.showPause(); return; }
  if (hit(PB.perspective)) { game.view = (game.view + 1) % 3; if (VF.View) ui.log(VF.View.VIEW_NAMES[game.view], '#aaa'); }
  if (hit(PB.drop)) p.dropHeld(false);
  if (hit(PB.swapHands)) p.swapHands();
  if (hit(PB.phase) && VF.Starsteel) VF.Starsteel.phase(p); // Starsteel add-on: full-set Phase Teleport
  // right stick looks around (squared for fine aiming; its own speed option, separate from the mouse)
  if (rx || ry) {
    const s = 1.8 * (game.settings.padSens || 1) * dt; // look speed: 1.8 rad/s at full tilt × the 'Controller look speed' option
    p.yaw -= rx * Math.abs(rx) * s;
    p.pitch = Math.max(-Math.PI / 2 + 0.001, Math.min(Math.PI / 2 - 0.001, p.pitch - ry * Math.abs(ry) * s));
  }
}
// the menu cursor: a ring drawn over everything; clicks and hovers are sent to the element under it as mouse events
function padCursor(show) {
  if (!pad.cur) {
    if (!show) return;
    const c = pad.cur = document.createElement('div');
    c.style.cssText = 'position:fixed;left:0;top:0;width:14px;height:14px;margin:-7px 0 0 -7px;border:2px solid #fff;border-radius:50%;' +
      'box-shadow:0 0 0 2px #000a;pointer-events:none;z-index:100000;display:none';
    document.body.appendChild(c);
  }
  pad.cur.style.display = show ? 'block' : 'none';
  if (!show) padHover([]);
}
const padEl = () => document.elementFromPoint(pad.cx, pad.cy);
function mouseEv(type, el, button = 0, shift = false, bubbles = true) {
  el.dispatchEvent(new MouseEvent(type, { bubbles, cancelable: true, view: window, clientX: pad.cx, clientY: pad.cy, button, buttons: button === 2 ? 2 : 1, shiftKey: shift }));
}
function padHover(chain) { // mouseenter / mouseleave like a real pointer, so slot tooltips and hover work
  for (const e of pad.hover) if (!chain.includes(e)) mouseEv('mouseleave', e, 0, false, false);
  for (const e of chain) if (!pad.hover.includes(e)) mouseEv('mouseenter', e, 0, false, false);
  pad.hover = chain;
}
function padMove() {
  padCursor(true);
  pad.cur.style.left = pad.cx + 'px'; pad.cur.style.top = pad.cy + 'px';
  const el = padEl(), chain = [];
  for (let e = el; e && e !== document.documentElement; e = e.parentElement) chain.push(e);
  padHover(chain);
  if (el) mouseEv('mousemove', el); // the item carried on the cursor follows (ui.js tracks mousemove)
}
function padClick(button, shift) {
  const el = padEl(); if (!el) return;
  if (el.tagName === 'INPUT' && el.type === 'range') { // sliders: jump to the cursor's spot
    const r = el.getBoundingClientRect(), t = Math.max(0, Math.min(1, (pad.cx - r.left) / r.width)), mn = +el.min || 0, mx = el.max === '' ? 100 : +el.max;
    el.value = mn + t * (mx - mn); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return;
  }
  mouseEv('mousedown', el, button, shift); mouseEv('mouseup', el, button, shift);
  if (button === 0) { mouseEv('click', el, 0, shift); if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.focus(); }
  else mouseEv('contextmenu', el, 2, shift);
}
function padScroll(dy) {
  let e = padEl();
  while (e && e !== document.body) { const st = getComputedStyle(e); if (/(auto|scroll)/.test(st.overflowY) && e.scrollHeight > e.clientHeight + 1) break; e = e.parentElement; }
  (e && e !== document.body ? e : document.scrollingElement || document.body).scrollBy(0, dy);
}
window.addEventListener('mousemove', e => { if (e.isTrusted && (e.movementX || e.movementY)) { pad.active = false; if (pad.cur) padCursor(false); } }); // the real mouse takes over
window.addEventListener('gamepadconnected', () => { if (running && game.ui) game.ui.log('Controller connected', '#aaa'); });

// ------------------------------------------------------------ loop
let last = performance.now(), acc = 0, fps = 0, fpsN = 0, fpsT = 0, fovCur = 75;
function tick() {
  const { world, player, ents, ui } = game;
  if (game.pendingPortal) { // frozen until the chunks around the destination are generated
    const bx = Math.floor(player.x), bz = Math.floor(player.z);
    if (![[0, 0], [-16, -16], [16, -16], [-16, 16], [16, 16]].every(([dx, dz]) => world.isReady(bx + dx, bz + dz))) { player.savePrev(); buildInput(); return; }
    const pp = game.pendingPortal, pos = pp.arrive ? pp.arrive(world) : VF.CinderPortal.arrive(world, pp);
    player.x = pos[0]; player.y = pos[1]; player.z = pos[2]; player.vx = player.vy = player.vz = 0; player.fallDistance = 0; player.savePrev();
    player.portalCd = 20; game.pendingPortal = null;
  }
  const ready = world.isReady(Math.floor(player.x), Math.floor(player.z));
  if (ready && player.needsGround) {
    // make sure we're not inside terrain after spawning/teleporting
    const bx = Math.floor(player.x), bz = Math.floor(player.z);
    let y = Math.floor(player.y);
    while (y < 318 && !VF.Physics.boxFree(world, [player.x - 0.3, y, player.z - 0.3, player.x + 0.3, y + 1.8, player.z + 0.3])) y++;
    if (y !== Math.floor(player.y)) player.y = y;
    void bx; void bz;
    player.needsGround = false; player.savePrev();
  }
  if (game.dim === 'frontier') { if (VF.Weather) VF.Weather.tick(world, ents, player); } // rain, thunder, lightning
  else { const ow = game.dims.frontier.world; if (ow.rules.doDaylightCycle) ow.time = (ow.time + 1) % 24000; } // the Frontier clock keeps running
  const inp = buildInput();
  if (ready) player.tick(inp); else player.savePrev();
  for (const ev of player.events) {
    if (ev.type === 'open') ui.openScreen(ev.ui, ev);
    else if (ev.type === 'msg') ui.log(ev.text, '#fc6');
    else if (ev.type === 'sound') VF.sfx(ev.name, player.x, player.y + 1, player.z);
    else if (ev.type === 'portal') { player.events.length = 0; game.travel(); return; }
    // SERE-OFF: else if (ev.type === 'sere_portal') { player.events.length = 0; game.travelSere(); return; }
    else if (ev.type === 'star_portal') { player.events.length = 0; game.travelStarreach(); return; }
    else if (ev.type === 'gateway') { player.events.length = 0; game.gateway(ev); return; }
  }
  player.events.length = 0;
  ents.tick(player);
  if (game.dim === 'starreach' && VF.Starreach) VF.Starreach.tick(world, ents, player); // the dragon fight
  if (game.dim === 'sere' && VF.Sere) VF.Sere.tick(world, ents, player); // sand motes
  world.tick();
  deliverFromStarreach();
}
// items and XP that fell into the Starreach's exit portal (starreach.js Starreach.outbox) are kept in the Frontier's saved `deliveries`
// and dropped at the player's spawn point (their bed if it still stands, else the world spawn) once they are back in the
// Frontier and that spot's chunk is ready
function deliverFromStarreach() {
  const ow = game.dims.frontier.world, out = VF.Starreach && VF.Starreach.outbox;
  if (out && out.length) { (ow.deliveries = ow.deliveries || []).push(...out); out.length = 0; }
  if (game.dim !== 'frontier' || !ow.deliveries || !ow.deliveries.length) return;
  const P = game.player, bed = P.bed;
  let pos = null;
  if (bed && ow.isReady(bed[0], bed[2]) && VF.BLOCKS[ow.getBlock(bed[0], bed[1], bed[2]) & 1023].bed) pos = P.bedStandPos(bed[0], bed[1], bed[2]);
  if (!pos) { const sp = P.spawn || ow.findSpawn(); pos = [sp[0], sp[1], sp[2]]; } // a standing spot (findSpawn: centred, feet height)
  if (!ow.isReady(Math.floor(pos[0]), Math.floor(pos[2]))) return; // wait for the chunk
  let xp = 0;
  for (const d of ow.deliveries) {
    if (d.xp) xp += d.xp;
    else if (d.stack) game.ents.spawnItem(pos[0], pos[1] + 0.3, pos[2], d.stack, [(Math.random() - 0.5) * 0.15, 0.15, (Math.random() - 0.5) * 0.15]);
  }
  if (xp) game.ents.spawnXp(pos[0], pos[1] + 0.3, pos[2], xp);
  ow.deliveries = [];
}
function frameBody(now) {
  const { world, ents, player, renderer, ui } = game;
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  fpsN++; if (now - fpsT > 1000) { fps = fpsN; fpsN = 0; fpsT = now; }
  acc += dt * 1000;
  let n = 0;
  while (acc >= VF.TICK_MS && n < 6) { tick(); acc -= VF.TICK_MS; n++; }
  if (n === 6) acc = 0;
  const a = acc / VF.TICK_MS;

  world.update(player.x, player.z, 6);
  renderer.meshDirty(world, { x: player.x, y: player.y, z: player.z }, 6);

  if (!player.alive) ui.showDeath();
  if (ui.screen && (ui.screen.name === 'furnace' || ui.screen.name === 'brewing') && (fpsN % 6 === 0)) ui.refresh();
  if (ui.screen && (ui.screen.name === 'inventory' || ui.screen.name === 'creative') && fpsN % 15 === 0) ui.refresh();
  if (ui.screen && ui.screen.name === 'horse' && fpsN % 10 === 0) { // the horse died, was taken away or is too far
    const m = ui.screen.opts.mob;
    if (!m || m.dead || m.deathTime || Math.hypot(m.x - player.x, m.y - player.y, m.z - player.z) > 8) ui.close(); else ui.refresh();
  }

  const pos = player.lerp(a);
  const eye = pos[1] + (player.alive ? (player.sleeping ? 0.2 : player.sneaking ? 1.27 : 1.62) : 0.3);
  const E = VF.Effects, nausea = player.effects.get('nausea');
  const fovT = game.settings.fov * (player.sprinting ? 1.1 : 1) * (player.flying && player.sprinting ? 1.05 : 1)
    * (1 + 0.1 * E.level(player, 'speed') * 0.5 - 0.075 * E.level(player, 'slowness') * 0.5);
  fovCur += (fovT - fovCur) * Math.min(1, dt * 10);
  let cam = { x: pos[0], y: eye, z: pos[2], yaw: player.yaw, pitch: player.pitch, fov: fovCur };
  const [sky, blk] = VF.lightAt(world, cam.x, cam.y, cam.z);
  const third = game.view && VF.View && player.alive && !player.sleeping;
  if (third) cam = VF.View.camera(world, player, cam, game.view);
  if (VF.Kunai) VF.Kunai.fp = !third;
  if (VF.Leash) VF.Leash.fp = !third;
  if (VF.Sound) VF.Sound.listener(cam);
  renderer.extraRender = third ? R => VF.View.render(R, player, a, now) : null;
  const kOut = st => VF.Kunai && VF.Kunai.hides(player, st); // a kunai out on its lead is drawn by its entity, not in the hand
  const held = kOut(player.inv.held) ? null : player.inv.held, off = kOut(player.inv.offhand) ? null : player.inv.offhand;
  // a light-giving block (torch, lantern, lightstone...) or a lava bucket in either hand lights the area around the player
  const lightOf = st => { if (!st) return 0; const it = VF.ITEMS[st.id]; return it.isBlock ? (VF.BLOCKS[it.block].light >= 7 ? VF.BLOCKS[it.block].light : 0) : it.name === 'lava_bucket' ? 15 : 0; };
  const handLv = player.alive ? Math.max(lightOf(held), lightOf(off)) : 0;
  const handLight = handLv ? [pos[0], pos[1] + 1.2, pos[2], handLv] : null;
  // status effect visuals
  const fx = {};
  const nv = player.effects.get('night_vision');
  if (nv) fx.nv = nv.ticks < 0 || nv.ticks > 200 ? 1 : 0.7 + 0.3 * Math.sin(nv.ticks * 0.2 * Math.PI);
  else if (player.eyeInWater && E.has(player, 'tidecall')) fx.nv = 1;
  const bl = player.effects.get('blindness');
  if (bl) fx.fog = bl.ticks < 0 || bl.ticks > 20 ? 5 : 5 + (20 - bl.ticks) * 8;
  else if (E.has(player, 'darkness')) fx.fog = 12 + 10 * Math.abs(Math.sin(now / 1200));
  if (nausea) cam.fov *= 1 + 0.12 * Math.sin(now / 400) * Math.min(1, (nausea.amp + 1) * 0.6);
  renderer.render(world, cam, {
    fx,
    target: player.alive ? player.target : null,
    entities: ents, alpha: a,
    crack: player.mining && player.progress > 0 ? Math.floor(player.progress * 10) : -1,
    handLight,
    held: player.alive && !third ? { id: held ? held.id : -1, off: off ? off.id : -1, swing: player.swingProgress(a), eat: player.eating, sky, blk: Math.max(blk, handLv),
      block: player.blocking > 0 ? (player.useHand === 'off' ? 'off' : 'main') : null, blockT: Math.min(1, (player.blocking || 0) / 4),
      draw: player.drawing > 0 ? player.drawing + a : 0, // bow draw ticks (renderer.bowPose)
      spear: player.spearCharge > 0 && player.heldDef() && player.heldDef().spear ? player.spearLift(player.heldDef().spear, a) : undefined } : null,
  });
  $('hurt').style.opacity = player.hurtTime > 0 ? (player.hurtTime / 10 * 0.35).toFixed(2) : 0;
  $('loading').style.display = world.isReady(Math.floor(player.x), Math.floor(player.z)) ? 'none' : 'block';
  ui.drawHUD(a);
  if (now - lastSave > 60000) { game.save(); lastSave = now; }
}
// Errors inside the game loop are caught here, in this file: opened from a file:// page the browser reports errors from the
// other script files only as "Script error." (no message or line). This shows the real message and where it happened, and
// keeps the loop going instead of freezing the game. Each distinct error is shown once.
const shownErrors = new Set();
function reportError(e) {
  const where = ((e && e.stack) || '').split('\n').slice(1, 4).map(l => l.trim().replace(/^at /, '').replace(/file:\/\/\/.*\/js\//, '')).join('  <  ');
  const msg = (e && e.message || String(e)) + (where ? '  at ' + where : '');
  if (shownErrors.has(msg)) return;
  shownErrors.add(msg); showError(msg); console.error(e);
}
function frame(now) {
  try { frameBody(now); } catch (e) { reportError(e); }
  requestAnimationFrame(frame);
}

function debugLines() {
  const { world, player: p, renderer } = game, st = renderer.stats;
  const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
  const t = p.target, [sky, blk] = VF.lightAt(world, p.x, p.y + 1, p.z);
  return [
    `Voxel Frontier  ${fps} fps`,
    `XYZ: ${p.x.toFixed(3)} / ${p.y.toFixed(3)} / ${p.z.toFixed(3)}`,
    `Block: ${bx} ${by} ${bz}  Chunk: ${bx >> 4} ${bz >> 4}`,
    `Facing: ${['north (-Z)', 'east (+X)', 'south (+Z)', 'west (-X)'][VF.yawToFacing(p.yaw)]}  pitch ${(p.pitch * 180 / Math.PI).toFixed(1)}`,
    `Dimension: ${game.dim}   Biome: ${VF.BIOMES[world.biomeAt(bx, bz)].name}${(() => { const cb = VF.caveBiomeAt ? VF.caveBiomeAt(world, bx, by, bz) : -1; return cb >= 0 ? ' / ' + VF.BIOMES[cb].name : ''; })()}   Light: sky ${sky} block ${blk}`,
    `Time: ${world.time}  Weather: ${VF.Weather ? VF.Weather.name(world) : '-'}  Seed: ${world.seed}  Mode: ${p.mode}${p.flying ? ' (flying)' : ''}`,
    `Chunks: ${world.chunks.size}  sections ${st.drawn}/${st.sections}  mesh ${st.meshMs.toFixed(1)}ms  entities ${game.ents.list.length}`,
    `Vel: ${p.vx.toFixed(3)} ${p.vy.toFixed(3)} ${p.vz.toFixed(3)}  ground ${p.onGround}  sprint ${p.sprinting}  fall ${p.fallDistance.toFixed(2)}`,
    `HP ${p.health.toFixed(1)}  food ${p.food}  sat ${p.sat.toFixed(1)}  exh ${p.exh.toFixed(2)}  air ${p.air}`,
    `Attack charge ${(p.attackCharge() * 100).toFixed(0)}%` + (p.lastHit ? `  last hit ${p.lastHit.dmg.toFixed(2)}${p.lastHit.crit ? ' CRIT' : ''}${p.lastHit.sweep ? ' SWEEP' : ''}${p.lastHit.sprintHit ? ' KNOCKBACK' : ''}` : ''),
    t ? `Target: ${VF.BLOCKS[t.state & 1023].name} meta ${t.state >>> 10} @ ${t.x} ${t.y} ${t.z}` + (p.mining ? `  mining ${(p.progress * 100).toFixed(0)}%` : '') : (p.targetEntity ? `Target: ${p.targetEntity.def.display} ${Math.ceil(p.targetEntity.hp)}/${p.targetEntity.maxHp} HP` : ''),
  ];
}

window.addEventListener('DOMContentLoaded', boot);
})(globalThis.VF = globalThis.VF || {});
