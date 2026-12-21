// Voxel Frontier - UI: HUD (canvas), inventory / crafting / furnace / chest / creative screens (DOM), pause, death, chat + commands.
(function (VF) {
'use strict';
const $ = id => document.getElementById(id);
const el = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); if (text !== undefined) e.textContent = text; return e; };

// 9x8 pixel sprites
const SPR = {
  heart: ['..XX.XX..', '.XXXXXXX.', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'],
  food: ['......XX.', '.....XXXX', '....XXXX.', '..XXXXX..', '.XXXXXX..', 'XXXXXX...', 'XXXXX....', '.XXX.....'],
  armor: ['XX.....XX', 'XXX...XXX', 'XXXXXXXXX', '.XXXXXXX.', '.XXXXXXX.', '.XXXXXXX.', '.XXXXXXX.', '..XXXXX..'],
};
function sprite(ctx, name, x, y, s, color, half) {
  const rows = SPR[name];
  ctx.fillStyle = '#000';
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < 9; c++) if (rows[r][c] === 'X') ctx.fillRect(x + (c - 0.5) * s, y + (r - 0.5) * s, s * 2, s * 2);
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < 9; c++) if (rows[r][c] === 'X') {
    const filled = color && (half === undefined || (half === 'L' ? c < 5 : c >= 4));
    ctx.fillStyle = filled ? color : '#3a2a2a';
    ctx.fillRect(x + c * s, y + r * s, s, s);
  }
}

// enchanting table power: bookshelves 2 blocks away (same level or one up) with air/replaceable blocks in between (the classic rules)
function countShelves(w, pos) {
  if (!pos) return 0;
  const [x, y, z] = pos, B = VF.B;
  let n = 0;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    if (Math.abs(dx) < 2 && Math.abs(dz) < 2) continue;
    for (let dy = 0; dy <= 1; dy++) {
      if ((w.getBlock(x + dx, y + dy, z + dz) & 1023) !== B.bookshelf) continue;
      const mid = w.getBlock(x + Math.trunc(dx / 2), y + dy, z + Math.trunc(dz / 2)) & 1023;
      if (mid === 0 || VF.REPLACEABLE[mid]) n++;
    }
  }
  return Math.min(15, n);
}

class UI {
  constructor(game) {
    this.g = game;
    this.hud = $('hudc'); this.ctx = this.hud.getContext('2d');
    this.screen = null; this.cursor = null; this.craft = []; this.chatOpen = false; this.messages = [];
    this.debug = false; this.nameTimer = 0; this.lastSel = -1;
    this.cursorEl = $('cursor');
    VF.tradeOpen = m => !!(this.screen && this.screen.name === 'trade' && this.screen.opts.mob === m); // villagers.js: is this mob's trade screen open?
    document.addEventListener('mousemove', e => { this.mx = e.clientX; this.my = e.clientY; if (this.screen) this.placeCursor(); });
    $('screen').addEventListener('mousedown', e => { if (e.target === $('screen') && this.cursor) { this.g.player.throwStack(this.cursor); this.cursor = null; this.refresh(); } });
    $('screen').addEventListener('contextmenu', e => e.preventDefault());
    if (game.icons) document.documentElement.style.setProperty('--iu', `url(${game.icons.url})`); // enchantment glint mask
  }
  get open() { return !!this.screen || this.chatOpen; }

  // ---------------------------------------------------------------- HUD
  drawHUD(a) {
    const c = this.hud, ctx = this.ctx, dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (c.width !== W * dpr || c.height !== H * dpr) { c.width = W * dpr; c.height = H * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    const p = this.g.player, s = H > 900 ? 3 : 2, inv = p.inv;
    ctx.textAlign = 'left';
    if (!p.alive) return;
    if (p.portalTime > 0) { // purple haze while standing in a Cinder portal
      ctx.fillStyle = `rgba(${p.portalKind === 'sere' ? '235,165,70' : '110,30,190'},${Math.min(0.75, p.portalTime / 80 * 0.75).toFixed(3)})`; ctx.fillRect(0, 0, W, H); // amber in a Sere portal
    }
    const boss = VF.Starreach && VF.Starreach.bossBar(this.g); // star dragon health bar at the top of the screen
    if (boss) {
      const bw = 182 * s, bx = (W - bw) / 2, by = 10 + 9 * s;
      ctx.font = `${7 * s}px monospace`; ctx.textAlign = 'center'; ctx.fillStyle = '#000a'; ctx.fillText(boss.name, W / 2 + 1, by - 3 * s + 1);
      ctx.fillStyle = '#fff'; ctx.fillText(boss.name, W / 2, by - 3 * s); ctx.textAlign = 'left';
      ctx.fillStyle = '#000'; ctx.fillRect(bx, by, bw, 5 * s);
      ctx.fillStyle = '#4a1050'; ctx.fillRect(bx + s, by + s, bw - 2 * s, 3 * s);
      ctx.fillStyle = '#e050f0'; ctx.fillRect(bx + s, by + s, (bw - 2 * s) * boss.frac, 3 * s);
    }
    // crosshair + attack indicator
    const cx = W / 2, cy = H / 2;
    ctx.fillStyle = '#fffc'; ctx.fillRect(cx - 9, cy - 1, 18, 2); ctx.fillRect(cx - 1, cy - 9, 2, 18);
    const ch = p.attackCharge(a);
    if (ch < 1 && !p.creative) {
      ctx.fillStyle = '#0008'; ctx.fillRect(cx - 16, cy + 14, 32, 4);
      ctx.fillStyle = '#ddd'; ctx.fillRect(cx - 16, cy + 14, 32 * ch, 4);
    } else if (p.targetEntity && !p.creative) { ctx.fillStyle = '#fff'; ctx.fillRect(cx - 8, cy + 13, 16, 6); }
    // hotbar
    const hbW = 182 * s, hx = (W - hbW) / 2, hy = H - 22 * s - 4;
    ctx.fillStyle = '#000a'; ctx.fillRect(hx, hy, hbW, 22 * s);
    for (let i = 0; i < 9; i++) {
      const x = hx + (1 + i * 20) * s, y = hy + s;
      ctx.strokeStyle = i === inv.sel ? '#fff' : '#666'; ctx.lineWidth = i === inv.sel ? s : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, 20 * s - 1, 20 * s - 1);
      this.drawStack(ctx, inv.slots[i], x + 2 * s, y + 2 * s, 16 * s);
    }
    if (inv.offhand) { // off-hand slot, left of the hotbar (the classic rules)
      const x = hx - 29 * s, y = hy + s;
      ctx.fillStyle = '#000a'; ctx.fillRect(x - s, hy, 22 * s, 22 * s);
      ctx.strokeStyle = '#666'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, 20 * s - 1, 20 * s - 1);
      this.drawStack(ctx, inv.offhand, x + 2 * s, y + 2 * s, 16 * s);
    }
    // experience bar + level (survival)
    const mount = p.vehicle, jumpBar = mount && mount.tamed && mount.saddled && mount.jumpStr;
    if (jumpBar) { // horse jump charge replaces the XP bar while riding (the classic rules)
      const xy = hy - 7 * s, t = mount.jumpCharge || 0, sc = t < 10 ? t * 0.1 : 0.8 + 2 / (t - 9) * 0.1;
      ctx.fillStyle = '#000'; ctx.fillRect(hx, xy, hbW, 5 * s);
      ctx.fillStyle = '#2a2a3a'; ctx.fillRect(hx + s, xy + s, hbW - 2 * s, 3 * s);
      if (mount.dashCd > 0) { ctx.fillStyle = '#707080'; ctx.fillRect(hx + s, xy + s, (hbW - 2 * s) * (1 - mount.dashCd / 55), 3 * s); } // a camel's dash recharging
      else { ctx.fillStyle = sc >= 0.9 ? '#ffe040' : '#80c0ff'; ctx.fillRect(hx + s, xy + s, (hbW - 2 * s) * Math.min(1, sc), 3 * s); }
    } else if (!p.creative) {
      const xy = hy - 7 * s;
      ctx.fillStyle = '#000'; ctx.fillRect(hx, xy, hbW, 5 * s);
      ctx.fillStyle = '#2a3a12'; ctx.fillRect(hx + s, xy + s, hbW - 2 * s, 3 * s);
      ctx.fillStyle = '#80ff20'; ctx.fillRect(hx + s, xy + s, (hbW - 2 * s) * Math.max(0, Math.min(1, p.xpProgress)), 3 * s);
      if (p.xpLevel > 0) {
        ctx.font = `bold ${8 * s}px monospace`; ctx.textAlign = 'center';
        const t = String(p.xpLevel), ly = xy + 2 * s;
        ctx.fillStyle = '#000'; for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillText(t, W / 2 + ox * s, ly + oy * s);
        ctx.fillStyle = '#80ff20'; ctx.fillText(t, W / 2, ly);
        ctx.textAlign = 'left';
      }
    }
    // status bars (survival)
    if (!p.creative) {
      const by = hy - 17 * s;
      const E = VF.Effects, hc = E.has(p, 'blight') ? '#3a2a22' : E.has(p, 'poison') ? '#8a9a1c' : '#e01b24';
      const nHearts = Math.ceil(p.maxHp / 2), rows = Math.min(4, Math.ceil(nHearts / 10)), rowH = rows > 1 ? 6 * s : 10 * s;
      for (let i = 0; i < Math.min(nHearts, 40); i++) {
        const hp = p.health - i * 2, x = hx + (i % 10) * 8 * s, y = by - Math.floor(i / 10) * rowH;
        sprite(ctx, 'heart', x, y, s, hp >= 2 ? (p.hurtTime > 0 ? '#ff8080' : hc) : hp >= 1 ? hc : null, hp >= 2 ? undefined : hp >= 1 ? 'L' : undefined);
      }
      if (mount) { // the mount's health replaces the food bar (the classic rules)
        const n = Math.ceil(mount.maxHp / 2);
        for (let i = 0; i < n; i++) {
          const hp = mount.hp - i * 2, x = hx + hbW - (i % 10 + 1) * 8 * s - s, y = by - Math.floor(i / 10) * 9 * s;
          sprite(ctx, 'heart', x, y, s, hp >= 1 ? '#e0a040' : null, hp >= 2 ? undefined : hp >= 1 ? 'L' : undefined);
        }
      } else for (let i = 0; i < 10; i++) {
        const fl = p.food - i * 2, fc = E.has(p, 'hunger') ? '#6a7a3a' : '#b5651d';
        sprite(ctx, 'food', hx + hbW - (i + 1) * 8 * s - s, by, s, fl >= 1 ? fc : null, fl >= 2 ? undefined : fl >= 1 ? 'R' : undefined);
      }
      let top = by - (rows - 1) * rowH - 10 * s;
      if (nHearts > 40) { ctx.font = `${6 * s}px monospace`; ctx.fillStyle = '#fff'; ctx.fillText(`${Math.ceil(p.health)} / ${p.maxHp} HP`, hx + 82 * s, by + 7 * s); }
      if (p.absorb > 0) {
        const n = Math.ceil(p.absorb / 2);
        for (let i = 0; i < Math.min(n, 10); i++) sprite(ctx, 'heart', hx + i * 8 * s, top, s, '#f5c211');
        if (n > 10) { ctx.font = `${6 * s}px monospace`; ctx.fillStyle = '#f5c211'; ctx.fillText('+' + Math.ceil(p.absorb), hx + 82 * s, top + 7 * s); }
        top -= 10 * s;
      }
      const ap = p.armorStats().pts;
      if (ap > 0) for (let i = 0; i < 10; i++) sprite(ctx, 'armor', hx + i * 8 * s, top, s, ap - i * 2 >= 1 ? '#ccd' : null, ap - i * 2 >= 2 ? undefined : ap - i * 2 >= 1 ? 'L' : undefined);
      if (p.eyeInWater || p.air < 300) {
        const n = Math.ceil(Math.max(0, p.air) / 30);
        for (let i = 0; i < 10; i++) {
          if (i >= n) continue;
          const x = hx + hbW - (i + 1) * 8 * s + 3 * s, y = by - 10 * s + 4 * s;
          ctx.beginPath(); ctx.arc(x, y, 3.5 * s, 0, 7); ctx.fillStyle = '#5af'; ctx.fill(); ctx.strokeStyle = '#024'; ctx.lineWidth = s * 0.7; ctx.stroke();
        }
      }
    }
    // sleeping: the screen fades to black
    if (p.sleeping) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.92, (p.sleeping.t + a) / 100 * 0.92)})`; ctx.fillRect(0, 0, W, H);
      ctx.font = '16px monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#ccc';
      ctx.fillText('Sleeping...  press ' + keyName(this.g.settings.keys.sneak) + ' to leave the bed', W / 2, H - 22 * s - 70);
      ctx.textAlign = 'left';
    }
    // active status effects (top right)
    if (p.effects.size) {
      ctx.font = '13px monospace'; ctx.textAlign = 'right';
      let y = 18;
      for (const [name, f] of p.effects) {
        const d = VF.EFFECTS[name], txt = `${d.display} ${VF.Effects.levelName(f.amp)}  ${VF.Effects.formatTime(f.ticks)}`;
        const wdt = ctx.measureText(txt).width;
        const blink = f.ticks >= 0 && f.ticks < 200 && Math.floor(f.ticks / 5) % 2 === 0;
        ctx.fillStyle = '#0009'; ctx.fillRect(W - wdt - 30, y - 13, wdt + 26, 18);
        ctx.fillStyle = d.css; ctx.fillRect(W - wdt - 26, y - 9, 10, 10);
        ctx.fillStyle = blink ? '#aaa' : d.kind === 'bad' ? '#f99' : '#fff'; ctx.fillText(txt, W - 8, y);
        y += 20;
      }
      ctx.textAlign = 'left';
    }
    // selected item name
    if (inv.sel !== this.lastSel || (inv.held ? inv.held.id : -1) !== this.lastHeldId) { this.nameTimer = 120; this.lastSel = inv.sel; this.lastHeldId = inv.held ? inv.held.id : -1; }
    if (this.nameTimer > 0 && inv.held) {
      this.nameTimer--;
      ctx.globalAlpha = Math.min(1, this.nameTimer / 20);
      ctx.font = `${7 * s}px monospace`; ctx.textAlign = 'center';
      const ny = hy - (p.creative ? 10 : 41) * s, nm = VF.Ench.display(inv.held);
      ctx.fillStyle = '#000'; ctx.fillText(nm, W / 2 + 2, ny + 2);
      ctx.fillStyle = inv.held.name ? '#ffd' : VF.Ench.glint(inv.held) ? '#5ff' : '#fff'; ctx.fillText(nm, W / 2, ny);
      ctx.globalAlpha = 1; ctx.textAlign = 'left';
    }
    // eating progress
    if (p.eating > 0) { ctx.fillStyle = '#0008'; ctx.fillRect(cx - 30, cy + 26, 60, 5); ctx.fillStyle = '#8c4'; ctx.fillRect(cx - 30, cy + 26, 60 * p.eating / 32, 5); }
    const bar = (f, col) => { ctx.fillStyle = '#0008'; ctx.fillRect(cx - 30, cy + 26, 60, 5); ctx.fillStyle = col; ctx.fillRect(cx - 30, cy + 26, 60 * Math.min(1, f), 5); };
    const hdd = p.heldDef();
    if (p.loading > 0 && hdd && hdd.crossbow) { const need = Math.max(1, 25 - 5 * VF.Ench.level(inv.held, 'quick_charge')); bar(p.loading / need, p.loading >= need ? '#fd4' : '#ddd'); }
    if (p.tridentDraw > 0) bar(p.tridentDraw / 10, p.tridentDraw >= 10 ? '#fd4' : '#ddd');
    if (p.spearCharge > 0 && hdd && hdd.spear) { const f = 1 - p.spearLift(hdd.spear); bar(f, f > 0.66 ? '#f84' : f > 0.33 ? '#fd4' : '#8cf'); } // charge strength left
    if (inv.held && inv.held.charged) { ctx.fillStyle = '#fd4'; ctx.fillRect(cx - 3, cy + 26, 6, 5); }
    if (p.drawing > 0) { const f = p.drawing / 20, pw = Math.min(1, (f * f + 2 * f) / 3); ctx.fillStyle = '#0008'; ctx.fillRect(cx - 30, cy + 26, 60, 5); ctx.fillStyle = pw >= 1 ? '#fd4' : '#ddd'; ctx.fillRect(cx - 30, cy + 26, 60 * pw, 5); }
    // chat messages
    const now = performance.now();
    this.messages = this.messages.filter(m => this.chatOpen || now - m.t < 10000).slice(-10);
    ctx.font = '14px monospace';
    this.messages.forEach((m, i) => {
      const y = H - 22 * s - 60 - (this.messages.length - 1 - i) * 18;
      const wdt = ctx.measureText(m.text).width;
      ctx.fillStyle = '#0007'; ctx.fillRect(4, y - 13, wdt + 8, 17);
      ctx.fillStyle = m.color || '#fff'; ctx.fillText(m.text, 8, y);
    });
    // debug
    if (this.debug) {
      const lines = this.g.debugLines();
      ctx.font = '13px monospace';
      lines.forEach((l, i) => { const wdt = ctx.measureText(l).width; ctx.fillStyle = '#0008'; ctx.fillRect(4, 4 + i * 16, wdt + 6, 16); ctx.fillStyle = '#fff'; ctx.fillText(l, 7, 16 + i * 16); });
    }
  }
  drawStack(ctx, st, x, y, size) {
    if (!st) return;
    const p = this.g.icons.pos[VF.iconKey ? VF.iconKey(st) : st.id] || this.g.icons.pos[st.id];
    if (p) ctx.drawImage(this.g.icons.canvas, p[0], p[1], 32, 32, x, y, size, size);
    if (p && VF.Ench.glint(st)) this.glintOverlay(ctx, p, x, y, size);
    const d = VF.ITEMS[st.id];
    if (d.durability && st.damage > 0) {
      const f = 1 - st.damage / d.durability;
      ctx.fillStyle = '#000'; ctx.fillRect(x + size * 0.1, y + size * 0.86, size * 0.8, size * 0.12);
      ctx.fillStyle = `hsl(${f * 120},90%,50%)`; ctx.fillRect(x + size * 0.1, y + size * 0.86, size * 0.8 * f, size * 0.07);
    }
    if (st.count > 1) {
      ctx.font = `bold ${Math.round(size * 0.45)}px monospace`; ctx.textAlign = 'right';
      ctx.fillStyle = '#000'; ctx.fillText(st.count, x + size + 2, y + size + 2);
      ctx.fillStyle = '#fff'; ctx.fillText(st.count, x + size, y + size);
      ctx.textAlign = 'left';
    }
  }
  // enchantment glint on the HUD: a moving purple sheen in the shape of the icon, added on top
  glintOverlay(ctx, pos, x, y, size) {
    let c = this.glintCanvas;
    if (!c) { c = this.glintCanvas = document.createElement('canvas'); c.width = c.height = 32; }
    const g = c.getContext('2d');
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, 32, 32);
    g.drawImage(this.g.icons.canvas, pos[0], pos[1], 32, 32, 0, 0, 32, 32);
    g.globalCompositeOperation = 'source-in';
    const t = (performance.now() / 3000) % 1, off = -48 + t * 112;
    const grad = g.createLinearGradient(off, 0, off + 32, 32);
    grad.addColorStop(0, 'rgba(120,50,230,0.3)'); grad.addColorStop(0.5, 'rgba(200,140,255,0.85)'); grad.addColorStop(1, 'rgba(120,50,230,0.3)');
    g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(c, 0, 0, 32, 32, x, y, size, size); ctx.restore();
  }
  log(text, color) { this.messages.push({ text: VF.rename ? VF.rename(text) : text, color, t: performance.now() }); }

  // ---------------------------------------------------------------- screens
  openScreen(name, opts = {}) {
    const p = this.g.player, w = this.g.world;
    if (name === 'inventory' && p.creative) name = 'creative';
    this.close(true);
    this.screen = { name, opts, slots: [] };
    this.statsEl = null;
    this.craft = new Array(name === 'crafting' ? 9 : 4).fill(null);
    if (name === 'chest' && opts.cart) { // a chest or hopper railcart
      if (opts.cart.dead || !opts.cart.cartItems) { this.screen = null; return; }
      this.be = { type: 'cart', items: opts.cart.cartItems };
    } else if (name === 'chest' || name === 'furnace' || name === 'brewing') {
      this.be = w.getBlockEntity(opts.pos[0], opts.pos[1], opts.pos[2]);
      if (!this.be) { this.screen = null; return; }
    }
    if (name === 'horse' && (!opts.mob || opts.mob.dead || opts.mob.deathTime || !opts.mob.tamed || opts.mob.baby)) { this.screen = null; return; }
    if (name === 'enchanting') this.shelves = countShelves(w, opts.pos);
    if (name === 'trade') { if (!opts.mob || opts.mob.dead || !VF.Villagers) { this.screen = null; return; } opts.mob.tradingWith = p; VF.Villagers.ensureTrades(opts.mob); this.tradeSel = -1; }
    document.exitPointerLock();
    const root = $('screen'); root.innerHTML = ''; this.hover = null; $('tooltip').style.display = 'none'; root.style.display = 'flex';
    const panel = el('div', 'panel', root);
    this.enchKey = null; this.anvilLeft = null; this.anvilName = null;
    this.build(panel, name);
    this.book = null;
    if (name === 'crafting' || name === 'inventory') this.buildBook(root, panel, name === 'crafting' ? 3 : 2);
    if (name === 'chest' && opts.pos) VF.sfx('chest_open', opts.pos[0] + 0.5, opts.pos[1] + 0.5, opts.pos[2] + 0.5);
    if (name === 'chest' && opts.cart) VF.sfx('chest_open', opts.cart.x, opts.cart.y + 0.5, opts.cart.z);
    if (name === 'chest' && opts.pos && VF.Spark) VF.Spark.viewer(w, opts.pos, 1); // a trapped chest gives power while open
    this.refresh();
  }

  // ---------------------------------------------------------------- recipe book (crafting table + inventory)
  // Lists every recipe that fits the grid; craftable ones are bright. Click fills the grid from the inventory (Shift: as many as possible).
  buildBook(root, panel, n) {
    const R = VF.Recipes, byOut = new Map();
    for (const r of R.SHAPED) if (r.w <= n && r.h <= n) { if (!byOut.has(r.out)) byOut.set(r.out, []); byOut.get(r.out).push(r); }
    for (const r of R.SHAPELESS) if (r.ings.length <= n * n) { if (!byOut.has(r.out)) byOut.set(r.out, []); byOut.get(r.out).push(r); }
    const book = el('div', 'panel rbook');
    root.insertBefore(book, panel);
    const head = el('div', 'title', book, 'Recipe Book');
    const hide = el('button', 'small rbhide', head, this.bookHidden ? 'Show' : 'Hide');
    const body = el('div', 'rbbody', book);
    const search = el('input', 'search', body); search.placeholder = 'Search recipes...';
    search.addEventListener('keydown', e => e.stopPropagation());
    const onlyRow = el('label', 'rbonly', body); const only = el('input', '', onlyRow); only.type = 'checkbox'; only.checked = !!this.bookCraftable;
    el('span', '', onlyRow, ' Craftable only');
    const grid = el('div', 'rbgrid', body);
    const icons = this.g.icons;
    const entries = [];
    for (const [out, list] of byOut) {
      const it = VF.ITEMS[out]; if (!it || it.hidden) continue;
      const d = el('div', 'islot rb', grid);
      const p = icons.pos[out];
      if (p) { d.style.backgroundImage = `url(${icons.url})`; d.style.backgroundPosition = `-${p[0]}px -${p[1]}px`; }
      if (list[0].count > 1) el('span', 'cnt', d, list[0].count);
      d.title = it.display + '\n' + list.map(r => this.recipeText(r)).join('\n');
      d.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); this.useRecipe(list, n, e.shiftKey); });
      entries.push({ d, out, list, name: (it.display + ' ' + it.name).toLowerCase() });
    }
    const apply = () => {
      const q = search.value.trim().toLowerCase(), counts = this.availCounts();
      for (const e of entries) {
        e.ok = e.list.some(r => this.canCraft(r, counts));
        e.d.classList.toggle('no', !e.ok);
        e.d.style.display = (q && !e.name.includes(q)) || (only.checked && !e.ok) ? 'none' : '';
      }
      // craftable first
      for (const e of entries) if (e.ok) grid.appendChild(e.d);
      for (const e of entries) if (!e.ok) grid.appendChild(e.d);
    };
    search.addEventListener('input', apply);
    only.onchange = () => { this.bookCraftable = only.checked; apply(); };
    hide.onclick = () => { this.bookHidden = !this.bookHidden; hide.textContent = this.bookHidden ? 'Show' : 'Hide'; body.style.display = this.bookHidden ? 'none' : ''; };
    if (this.bookHidden) body.style.display = 'none';
    this.book = { apply, sig: '' };
  }
  recipeText(r) {
    const nm = ing => ing[0] === '#' ? 'any ' + ing.slice(1).replace('_', ' ') : (VF.ITEMS[VF.I[ing]] || { display: ing }).display;
    const ings = r.rows ? r.rows.flat().filter(Boolean) : r.ings, c = new Map();
    for (const g of ings) c.set(g, (c.get(g) || 0) + 1);
    return [...c].map(([g, k]) => k + ' × ' + nm(g)).join(', ');
  }
  // item id -> count in the inventory plus the crafting grid
  availCounts() {
    const c = new Map(), add = s => { if (s) c.set(s.id, (c.get(s.id) || 0) + s.count); };
    this.g.player.inv.slots.forEach(add); this.craft.forEach(add);
    return c;
  }
  canCraft(r, counts) {
    const c = new Map(counts), ings = r.rows ? r.rows.flat().filter(Boolean) : r.ings;
    for (const g of ings) {
      const cands = g[0] === '#' ? [...VF.Recipes.TAG_IDS[g]] : [VF.I[g]];
      const id = cands.find(k => (c.get(k) || 0) > 0);
      if (id === undefined) return false;
      c.set(id, c.get(id) - 1);
    }
    return true;
  }
  useRecipe(list, n, all) {
    const p = this.g.player, inv = p.inv;
    // everything in the grid goes back to the inventory first
    for (let i = 0; i < this.craft.length; i++) if (this.craft[i]) { const s = this.craft[i], left = inv.add(s); if (left) p.throwStack({ ...s, count: left }); this.craft[i] = null; }
    const r = list.find(x => this.canCraft(x, this.availCounts()));
    if (!r) { this.log('Missing ingredients: ' + this.recipeText(list[0]), '#f88'); this.refresh(); return; }
    const cells = [];
    if (r.rows) { for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (r.rows[y][x]) cells.push([y * n + x, r.rows[y][x]]); }
    else r.ings.forEach((g, k) => cells.push([k, g]));
    const take = (g, prefer) => {
      let best = -1;
      for (let i = 0; i < 36; i++) {
        const s = inv.slots[i]; if (!s || !VF.Recipes.matches(g, s.id)) continue;
        if (prefer !== undefined && s.id !== prefer) continue;
        best = i; break;
      }
      if (best < 0) return null;
      const s = inv.slots[best], id = s.id;
      if (--s.count <= 0) inv.slots[best] = null;
      return id;
    };
    const times = all ? 64 : 1;
    for (let t = 0; t < times; t++) {
      if (t > 0 && !this.canCraft(r, this.invCounts())) break; // later rounds use only what is left in the inventory
      if (cells.some(([i]) => this.craft[i] && this.craft[i].count >= VF.maxStack(this.craft[i]))) break;
      let ok = true;
      for (const [i, g] of cells) {
        const cur = this.craft[i], id = take(g, cur ? cur.id : undefined);
        if (id === null) { ok = false; break; }
        if (cur) cur.count++; else this.craft[i] = { id, count: 1, damage: 0 };
      }
      if (!ok) break;
    }
    this.refresh();
  }
  invCounts() { const c = new Map(); for (const s of this.g.player.inv.slots) if (s) c.set(s.id, (c.get(s.id) || 0) + s.count); return c; }
  close(silent) {
    if (!this.screen) return;
    const p = this.g.player;
    if (this.screen.name === 'chest' && this.screen.opts.cart) { const c = this.screen.opts.cart; VF.sfx('chest_close', c.x, c.y + 0.5, c.z); }
    if (this.screen.name === 'chest' && this.screen.opts.pos) { const q = this.screen.opts.pos; VF.sfx('chest_close', q[0] + 0.5, q[1] + 0.5, q[2] + 0.5); if (VF.Spark) { VF.Spark.viewer(this.g.world, q, -1); VF.Spark.containerChanged(this.g.world, q[0], q[1], q[2]); } }
    this.book = null;
    for (const s of this.craft) if (s) { const left = p.inv.add(s); if (left) p.throwStack({ ...s, count: left }); }
    this.craft = [];
    if (this.cursor) { const left = p.inv.add(this.cursor); if (left) p.throwStack({ ...this.cursor, count: left }); this.cursor = null; }
    this.screen = null; this.be = null;
    $('screen').style.display = 'none'; $('screen').innerHTML = ''; this.cursorEl.style.display = 'none';
    this.hover = null; $('tooltip').style.display = 'none'; // the slots are gone without a mouseleave
    if (!silent) this.g.lockPointer();
  }
  // slot spec: {get, set, accept?(stack), output?, infinite?}
  slot(parent, spec, cls) {
    const d = el('div', 'islot' + (cls ? ' ' + cls : ''), parent);
    spec.el = d;
    this.screen.slots.push(spec);
    d.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); this.click(spec, e.button, e.shiftKey); });
    d.addEventListener('mouseenter', () => { this.hover = spec; this.showTip(); });
    d.addEventListener('mouseleave', () => { if (this.hover === spec) this.hover = null; this.showTip(); });
    return d;
  }
  invSlots(parent) {
    const p = this.g.player;
    const main = el('div', 'grid9', parent);
    for (let i = 9; i < 36; i++) this.slot(main, { get: () => p.inv.slots[i], set: v => p.inv.slots[i] = v, inv: i });
    el('div', 'gap', parent);
    const hb = el('div', 'grid9', parent);
    for (let i = 0; i < 9; i++) this.slot(hb, { get: () => p.inv.slots[i], set: v => p.inv.slots[i] = v, inv: i });
  }
  craftGrid(parent, n) {
    const row = el('div', 'craftrow', parent);
    const g = el('div', 'grid' + n, row);
    for (let i = 0; i < n * n; i++) this.slot(g, { get: () => this.craft[i], set: v => this.craft[i] = v, craft: true });
    el('div', 'arrow', row, '➜');
    this.slot(row, { get: () => this.craftResult(), set: () => {}, output: 'craft' }, 'big');
  }
  craftResult() {
    const n = this.craft.length === 9 ? 3 : 2;
    const r = VF.Recipes.match(this.craft, n);
    if (!r) return null;
    const out = Object.assign({ id: r.id, count: r.count, damage: 0 }, r.data || null);
    if (r.keep !== undefined) { // an upgrade recipe: the kept ingredient's enchantments, name and prior work carry over
      const src = this.craft.find(s => s && s.id === r.keep);
      if (src) { if (src.ench) out.ench = Object.assign({}, src.ench); if (src.name) out.name = src.name; if (src.repairCost) out.repairCost = src.repairCost; if (src.potion) out.potion = src.potion; }
    }
    return out;
  }
  build(panel, name) {
    const p = this.g.player;
    const titles = { inventory: 'Inventory', crafting: 'Crafting Table', furnace: 'Furnace', chest: 'Chest', creative: 'Creative Inventory',
      enchanting: 'Enchant', anvil: 'Repair & Name', grindstone: 'Repair & Disenchant', smithing: 'Upgrade Gear', trade: 'Trade', brewing: 'Brewing Stand' };
    const opos = this.screen.opts && this.screen.opts.pos, oblock = opos ? this.g.world.getBlock(opos[0], opos[1], opos[2]) & 1023 : 0;
    const cart = this.screen.opts && this.screen.opts.cart;
    const hmob = name === 'horse' && this.screen.opts.mob;
    el('div', 'title', panel, hmob ? hmob.def.display : cart ? cart.def.display : (name === 'chest' || name === 'furnace') && oblock ? VF.BLOCKS[oblock].display : titles[name]); // barrel, smoker, blast furnace, dispenser, hopper, ...
    if (name === 'inventory') {
      const top = el('div', 'invtop', panel);
      const arm = el('div', 'armorcol', top);
      for (let k = 0; k < 4; k++) this.slot(arm, { get: () => p.inv.armor[k], set: v => p.inv.armor[k] = v, accept: s => { const d = VF.ITEMS[s.id]; return d.armor && d.armor.slot === k; }, armor: k }, 'armor' + k);
      this.slot(arm, { get: () => p.inv.offhand, set: v => p.inv.offhand = v, offhand: true }, 'offhand');
      const stats = el('div', 'stats', top); this.statsEl = stats;
      const cr = el('div', '', top); el('div', 'sub', cr, 'Crafting'); this.craftGrid(cr, 2);
    } else if (name === 'crafting') {
      this.craftGrid(panel, 3);
    } else if (name === 'furnace') {
      const be = this.be, row = el('div', 'furnace', panel);
      const col = el('div', 'fcol', row);
      const kind = VF.BLOCKS[oblock] && VF.BLOCKS[oblock].cook;
      this.slot(col, { get: () => be.items[0], set: v => be.items[0] = v, accept: s => !!VF.Recipes.smelt(s.id) && VF.cookable(kind, s.id), fin: 0 });
      this.flame = el('div', 'flame', col);
      this.slot(col, { get: () => be.items[1], set: v => be.items[1] = v, accept: s => VF.ITEMS[s.id].fuel > 0, fin: 1 });
      this.progEl = el('div', 'prog', row);
      this.slot(row, { get: () => be.items[2], set: v => be.items[2] = v, output: 'furnace' }, 'big');
    } else if (name === 'brewing') { // brewing.js: flamewisp powder left, ingredient on top, three bottles below
      const be = this.be, B2 = VF.Brewing, row = el('div', 'furnace', panel);
      const c1 = el('div', 'fcol', row);
      this.slot(c1, { get: () => be.items[4], set: v => be.items[4] = v, accept: s => s.id === VF.I.flamewisp_powder, brew: 4 });
      const fb = el('div', '', c1); fb.style.cssText = 'width:36px;height:6px;background:#333;margin-top:4px;border:1px solid #111';
      this.brewFuel = el('div', '', fb); this.brewFuel.style.cssText = 'height:100%;background:#e8a23a;width:0';
      const c2 = el('div', 'fcol', row);
      this.slot(c2, { get: () => be.items[3], set: v => be.items[3] = v, accept: s => B2.isIngredient(s), brew: 3 });
      const pb = el('div', '', c2); pb.style.cssText = 'width:8px;height:28px;background:#333;margin:4px auto;border:1px solid #111;display:flex;align-items:flex-end';
      this.brewProg = el('div', '', pb); this.brewProg.style.cssText = 'width:100%;background:#e8e8e8;height:0';
      const bots = el('div', '', c2); bots.style.cssText = 'display:flex;gap:6px';
      for (const k of [0, 1, 2]) this.slot(bots, { get: () => be.items[k], set: v => be.items[k] = v, accept: s => B2.isBottle(s), max: 1, brew: k });
    } else if (name === 'enchanting') {
      const row = el('div', 'enchrow', panel), col = el('div', 'fcol', row);
      this.slot(col, { get: () => this.craft[0], set: v => this.craft[0] = v, max: 1, work: 0, accept: s => VF.Ench.isBook(VF.ITEMS[s.id]) || VF.Ench.enchantability(VF.ITEMS[s.id]) > 0 });
      this.slot(col, { get: () => this.craft[1], set: v => this.craft[1] = v, accept: s => s.id === VF.I.lapis_lazuli, work: 1 }, 'lapis');
      const opts = el('div', 'enchopts', row);
      this.enchBtns = [0, 1, 2].map(i => {
        const b = el('div', 'enchopt', opts);
        b.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); this.doEnchant(i); });
        return b;
      });
      el('div', 'hint', panel, `Bookshelves: ${this.shelves} / 15 (2 blocks away, nothing in between)`);
    } else if (name === 'anvil') {
      const nameIn = this.anvilName = el('input', 'search anvilname', panel); nameIn.placeholder = 'Item name'; nameIn.maxLength = 50;
      nameIn.addEventListener('keydown', e => e.stopPropagation());
      nameIn.addEventListener('input', () => this.refresh());
      const row = el('div', 'craftrow', panel);
      this.slot(row, { get: () => this.craft[0], set: v => this.craft[0] = v, work: 0 });
      el('div', 'arrow', row, '+');
      this.slot(row, { get: () => this.craft[1], set: v => this.craft[1] = v, work: 1 });
      el('div', 'arrow', row, '➜');
      this.slot(row, { get: () => { const r = this.anvilResult(); return r && r.out; }, set: () => {}, output: 'anvil' }, 'big');
      this.costEl = el('div', 'anvilcost', panel);
    } else if (name === 'grindstone') {
      const row = el('div', 'craftrow', panel), col = el('div', 'fcol', row);
      const acc = s => !!VF.ITEMS[s.id].durability || VF.Ench.has(s) || !!VF.ITEMS[s.id].hone; // (hone: the Kunai add-on's dragon scale)
      this.slot(col, { get: () => this.craft[0], set: v => this.craft[0] = v, accept: acc, max: 1, work: 0 });
      this.slot(col, { get: () => this.craft[1], set: v => this.craft[1] = v, accept: acc, max: 1, work: 1 });
      el('div', 'arrow', row, '➜');
      this.slot(row, { get: () => { const r = VF.Ench.grind(this.craft[0], this.craft[1]); return r && r.out; }, set: () => {}, output: 'grind' }, 'big');
      el('div', 'hint', panel, 'Removes enchantments (not curses) and gives back some experience; two of the same item are combined');
    } else if (name === 'trade') {
      const m = this.screen.opts.mob, V = VF.Villagers;
      this.tradeHead = el('div', 'tradehead', panel);
      this.tradeBar = el('div', 'xpbar', panel); el('div', '', this.tradeBar);
      const wrap = el('div', 'tradewrap', panel), list = el('div', 'tradelist', wrap);
      this.tradeRows = V.ensureTrades(m).map((o, i) => {
        const row = el('div', 'trow', list), pick = () => this.pickTrade(i);
        const show = get => this.slot(row, { get, set: () => {}, display: true, onClick: pick });
        show(() => ({ id: o.buy.id, count: V.price(m, o, p), damage: 0 }));
        show(() => o.buy2 || null);
        const ar = el('div', 'tarrow', row, '➜');
        show(() => o.sell);
        row.addEventListener('mousedown', e => { e.preventDefault(); pick(); });
        return { row, o, ar };
      });
      if (!this.tradeRows.length) el('div', 'hint', list, 'Nothing to trade yet');
      const side = el('div', 'tradeside', wrap), cr = el('div', 'craftrow', side);
      this.slot(cr, { get: () => this.craft[0], set: v => this.craft[0] = v, work: 0 });
      this.slot(cr, { get: () => this.craft[1], set: v => this.craft[1] = v, work: 1 });
      el('div', 'arrow', cr, '➜');
      this.slot(cr, { get: () => { const r = this.tradeMatch(); return r ? VF.copyStack(r.o.sell, r.o.sell.count) : null; }, set: () => {}, output: 'trade' }, 'big');
      el('div', 'hint', side, 'Pick a trade on the left to fill the cost from your inventory. Shift-click the result to trade as many times as you can pay for.');
    } else if (name === 'smithing') {
      const row = el('div', 'craftrow', panel), R = VF.Recipes;
      this.slot(row, { get: () => this.craft[0], set: v => this.craft[0] = v, accept: s => !!VF.ITEMS[s.id].template, work: 0 });
      this.slot(row, { get: () => this.craft[1], set: v => this.craft[1] = v, accept: s => R.smithBase(s), max: 1, work: 1 });
      this.slot(row, { get: () => this.craft[2], set: v => this.craft[2] = v, accept: s => R.smithAddition(s), work: 2 });
      el('div', 'arrow', row, '➜');
      this.slot(row, { get: () => R.smith(this.craft[0], this.craft[1], this.craft[2]), set: () => {}, output: 'smith' }, 'big');
      el('div', 'hint', panel, VF.rename('Blackforge Upgrade template + diamond tool, weapon or armor + blackforge ingot' + (VF.ITEMS[VF.I.dragon_armor_upgrade_smithing_template].hidden ? '' : '; Dragon Armor Upgrade template + blackforge armor + dragon scale') + '. Enchantments and wear are kept.'));
    } else if (name === 'horse') { // saddle and armor slots, the horse's stats, a donkey's or mule's chest (mobtypes.js VF.HorseGear)
      const m = hmob, HG = VF.HorseGear, row = el('div', 'craftrow', panel), col = el('div', 'fcol', row);
      if (m.def.llama) this.slot(col, { get: () => m.hcarpet || null, set: v => { m.hcarpet = v || null; }, accept: s => VF.ITEMS[s.id].name.endsWith('_carpet'), max: 1, horse: 'carpet' }).title = 'Carpet';
      else this.slot(col, { get: () => m.saddled ? (m._saddleSt || (m._saddleSt = VF.makeStack('saddle'))) : null, set: v => { m.saddled = !!v; m._saddleSt = v || null; },
        accept: s => s.id === VF.I.saddle, max: 1, horse: 'saddle' }).title = 'Saddle';
      if (HG.canArmor(m)) this.slot(col, { get: () => m.harmor || null, set: v => { m.harmor = v || null; }, accept: s => !!VF.ITEMS[s.id].horseArmor, max: 1, horse: 'armor' }).title = 'Horse Armor';
      const info = el('div', 'hint', row); info.style.cssText = 'text-align:left;margin:0 10px;min-width:150px;line-height:1.6';
      const j = m.jumpStr || 0, jumpH = Math.max(0, -0.1817584952 * j * j * j + 3.689713992 * j * j + 2.128599134 * j - 0.343930367); // classic jump strength -> blocks
      info.innerHTML = m.type === 'camel' ? `Health: ${Math.ceil(m.hp)} / ${m.maxHp}<br>Speed: ${(m.def.speed * 43.17).toFixed(1)} blocks/s (sprint ${((m.def.speed + 0.1) * 43.17).toFixed(1)})<br>Dash: hold Jump` + (m.passenger ? `<br>Back seat: ${m.passenger.def.display}<br><span style="opacity:.7">Sneak + use with an empty hand to let it down</span>` : '') : m.def.llama ? `Health: ${Math.ceil(m.hp)} / ${m.maxHp}<br>Strength: ${m.strength || 1} (${3 * (m.strength || 1)} chest slots)` :
        `Health: ${Math.ceil(m.hp)} / ${m.maxHp}<br>Speed: ${((m.moveSpeed || m.def.speed) * 43.17).toFixed(1)} blocks/s<br>Jump: ${jumpH.toFixed(1)} blocks` +
        (m.harmor ? `<br>Armor: ${VF.ITEMS[m.harmor.id].horseArmor}` : '');
      if (m.hchest && m.hitems) {
        const n = m.hitems.length, g = el('div', 'grid9', row); g.style.gridTemplateColumns = `repeat(${m.def.llama ? n / 3 : 5}, 36px)`; // llamas: strength columns x 3 rows
        for (let i = 0; i < n; i++) this.slot(g, { get: () => m.hitems[i], set: v => m.hitems[i] = v, horse: i });
      } else if (HG.canChest(m)) el('div', 'hint', row, 'Use a chest on it to give it saddlebags');
    } else if (name === 'chest') {
      const be = this.be, n = be.items.length, g = el('div', n === 9 ? 'grid3' : 'grid9', panel); // 27 (chests), 9 (dispensers, droppers, crafters), 5 (hoppers)
      if (n !== 27) g.style.margin = '0 auto 6px';
      for (let i = 0; i < n; i++) this.slot(g, { get: () => be.items[i], set: v => be.items[i] = v, cont: i });
      if (VF.BLOCKS[oblock].rs === 'crafter') el('div', 'hint', panel, VF.rename('A spark pulse crafts the recipe in the grid once and puts the result out of the front.'));
    } else if (name === 'creative') {
      const search = el('input', 'search', panel); search.placeholder = 'Search items or enchantments...';
      const pal = el('div', 'palette', panel);
      // every enchantment at every level as a book, alphabetical (the enchanted book icon opens and closes the list)
      const E = VF.Ench, EB = VF.I.enchanted_book;
      const books = E.NAMES.slice().sort((a, b) => E.DEFS[a].display.localeCompare(E.DEFS[b].display))
        .flatMap(n => Array.from({ length: E.DEFS[n].max }, (_, i) => [n, i + 1]));
      const bookSlot = (parent, n, l) => this.slot(parent, { get: () => ({ id: EB, count: 1, damage: 0, ench: { [n]: l } }), set: () => {}, infinite: true });
      const fill = () => {
        pal.innerHTML = ''; if (this.hover && (this.hover.infinite || this.hover.toggle)) { this.hover = null; this.showTip(); } this.screen.slots = this.screen.slots.filter(s => !s.infinite && !s.toggle);
        const q = search.value.toLowerCase().trim();
        for (const it of VF.ITEM_LIST) {
          if (it.hidden) continue;
          if (it.id === EB) {
            if (q) continue; // when searching, matching books are listed directly below
            const t = this.slot(pal, { get: () => ({ id: EB, count: 1, damage: 0 }), set: () => {}, toggle: () => { this.booksOpen = !this.booksOpen; fill(); } },
              'bookgroup' + (this.booksOpen ? ' open' : ''));
            t.title = this.booksOpen ? 'Hide enchanted books' : 'Show all enchanted books';
            if (this.booksOpen) { const drop = el('div', 'bookdrop', pal); for (const [n, l] of books) bookSlot(drop, n, l); }
            continue;
          }
          if ((it.potionItem || it.tipped) && VF.Brewing) { // every potion type (brewing.js)
            for (const key of VF.Brewing.KEYS) {
              const mk = () => ({ id: it.id, count: 1, damage: 0, potion: key });
              if (q && !VF.stackName(mk()).toLowerCase().includes(q) && !it.name.includes(q)) continue;
              this.slot(pal, { get: mk, set: () => {}, infinite: true });
            }
            continue;
          }
          if (q && !it.display.toLowerCase().includes(q) && !it.name.includes(q)) continue;
          this.slot(pal, { get: () => ({ id: it.id, count: 1, damage: 0 }), set: () => {}, infinite: true });
        }
        if (q) for (const [n, l] of books) if (E.label(n, l).toLowerCase().includes(q) || n.includes(q.replace(/ /g, '_')) || 'enchanted book'.includes(q)) bookSlot(pal, n, l);
        this.refresh();
      };
      search.addEventListener('input', fill);
      search.addEventListener('keydown', e => e.stopPropagation());
      fill();
      // the player's whole inventory: armor, the 27 main slots and the hotbar, plus a delete slot
      const bottom = el('div', 'creabottom', panel);
      const arm = el('div', 'armorcol', bottom);
      for (let k = 0; k < 4; k++) this.slot(arm, { get: () => p.inv.armor[k], set: v => p.inv.armor[k] = v, accept: s => { const d = VF.ITEMS[s.id]; return d.armor && d.armor.slot === k; }, armor: k }, 'armor' + k);
      this.slot(arm, { get: () => p.inv.offhand, set: v => p.inv.offhand = v, offhand: true }, 'offhand');
      this.invSlots(el('div', '', bottom));
      this.slot(bottom, { get: () => null, set: () => {}, trash: true }, 'trash');
      el('div', 'hint', panel, 'Click: take one · Shift: straight into your inventory · Enchanted book icon: show every book · Drop items on the palette or ✕ to delete');
      return;
    }
    el('div', 'sub', panel, 'Inventory');
    this.invSlots(panel);
  }
  refresh() {
    if (!this.screen) return;
    const icons = this.g.icons;
    if (this.book) { // recheck craftable recipes when the inventory or grid changed
      const sig = this.g.player.inv.slots.concat(this.craft).map(s => s ? s.id + ':' + s.count : '').join(',');
      if (sig !== this.book.sig) { this.book.sig = sig; this.book.apply(); }
    }
    for (const s of this.screen.slots) {
      const st = s.get(), d = s.el;
      if (!d) continue;
      const gl = st && VF.Ench.glint(st);
      const k = st ? st.id + ':' + st.count + ':' + (st.damage || 0) + (gl ? ':g' + JSON.stringify(st.ench || {}) : '') + (st.name ? ':n' : '') + (st.potion ? ':p' + st.potion : '') : '';
      if (d.dataset.k === k) continue;
      d.dataset.k = k; d.innerHTML = '';
      d.classList.toggle('glint', !!gl);
      if (!st) { d.style.backgroundImage = ''; continue; }
      const p = icons.pos[VF.iconKey ? VF.iconKey(st) : st.id] || icons.pos[st.id];
      if (p) { d.style.backgroundImage = `url(${icons.url})`; d.style.backgroundPosition = `-${p[0]}px -${p[1]}px`; d.style.setProperty('--ip', `-${p[0]}px -${p[1]}px`); }
      const def = VF.ITEMS[st.id];
      if (st.count > 1) el('span', 'cnt', d, st.count);
      if (def.durability && st.damage > 0) {
        const f = 1 - st.damage / def.durability, bar = el('div', 'dur', d);
        bar.style.width = (f * 28) + 'px'; bar.style.background = `hsl(${f * 120},90%,50%)`;
      }
    }
    if (this.screen.name === 'furnace' && this.be) {
      const be = this.be;
      this.flame.style.opacity = be.burn > 0 ? 1 : 0.15;
      this.flame.style.height = (be.burnMax ? 14 * be.burn / be.burnMax : 0) + 2 + 'px';
      this.progEl.style.setProperty('--p', (be.cook / 200 * 100).toFixed(0) + '%');
    }
    if (this.screen.name === 'brewing' && this.be && this.brewFuel) {
      const be = this.be;
      this.brewFuel.style.width = (be.fuel / 20 * 100).toFixed(0) + '%';
      this.brewProg.style.height = (be.time > 0 ? (1 - be.time / VF.Brewing.BREW_TIME) * 100 : 0).toFixed(0) + '%';
    }
    if (this.screen.name === 'enchanting') this.refreshEnchant();
    if (this.screen.name === 'trade') {
      const m = this.screen.opts.mob, V = VF.Villagers, lv = m.vlevel || 1;
      if (m.type === 'villager') {
        const prof = V.PROFS[m.profession] || 'villager';
        this.tradeHead.textContent = prof[0].toUpperCase() + prof.slice(1) + ' — ' + V.LEVEL_NAMES[lv - 1];
        const lo = V.LEVEL_XP[lv - 1], hi = V.LEVEL_XP[Math.min(4, lv)];
        this.tradeBar.firstChild.style.width = (lv >= 5 ? 100 : Math.min(100, ((m.vxp || 0) - lo) / (hi - lo) * 100)) + '%';
      } else { this.tradeHead.textContent = 'Wandering Trader'; this.tradeBar.style.display = 'none'; }
      for (const [i, t] of this.tradeRows.entries()) {
        const off = t.o.uses >= t.o.maxUses;
        t.row.classList.toggle('off', off); t.row.classList.toggle('sel', i === this.tradeSel);
        t.ar.textContent = off ? '✕' : '➜';
        t.row.title = off ? 'Out of stock — the villager restocks at its job site' : t.o.maxUses - t.o.uses + ' left';
      }
    }
    if (this.screen.name === 'anvil') {
      const left = this.craft[0], lk = left ? left.id + ':' + (left.name || '') : '';
      if (lk !== this.anvilLeft) { this.anvilLeft = lk; this.anvilName.value = left ? VF.Ench.display(left) : ''; this.anvilName.disabled = !left; }
      const r = this.anvilResult(), p = this.g.player;
      this.costEl.textContent = !r ? '' : r.tooExpensive ? 'Too Expensive!' : 'Enchantment Cost: ' + r.cost;
      this.costEl.style.color = !r ? '' : r.tooExpensive || (!p.creative && p.xpLevel < r.cost) ? '#f55' : '#5f5';
      const os = this.screen.slots.find(q => q.output === 'anvil');
      if (os) os.el.classList.toggle('blocked', !!(r && r.out && !p.creative && p.xpLevel < r.cost));
    }
    if (this.statsEl) {
      const p = this.g.player, a = p.armorStats(), hd = p.heldDef();
      this.statsEl.innerHTML = `Armor: ${a.pts}<br>Toughness: ${a.tough}<br>Attack: ${hd && hd.attackDamage ? hd.attackDamage : 1}<br>Speed: ${hd && hd.attackSpeed ? hd.attackSpeed : 4}`;
    }
    // cursor stack
    const c = this.cursor;
    if (c) {
      const p = icons.pos[VF.iconKey ? VF.iconKey(c) : c.id] || icons.pos[c.id];
      this.cursorEl.style.display = 'block';
      this.cursorEl.style.backgroundImage = `url(${icons.url})`; this.cursorEl.style.backgroundPosition = `-${p[0]}px -${p[1]}px`;
      this.cursorEl.textContent = c.count > 1 ? c.count : '';
      this.cursorEl.classList.toggle('glint', VF.Ench.glint(c)); this.cursorEl.style.setProperty('--ip', `-${p[0]}px -${p[1]}px`);
      this.placeCursor();
    } else this.cursorEl.style.display = 'none';
  }
  placeCursor() { this.cursorEl.style.left = (this.mx - 16) + 'px'; this.cursorEl.style.top = (this.my - 16) + 'px'; }
  // F while hovering a slot of your own inventory: swap that slot with the off hand
  swapHovered() {
    const h = this.hover, p = this.g.player;
    if (!h || (h.inv === undefined && h.armor === undefined) || h.infinite) return false;
    const a = h.get(), o = p.inv.offhand;
    if (h.armor !== undefined && ((o && !(VF.ITEMS[o.id].armor && VF.ITEMS[o.id].armor.slot === h.armor)) || (a && !p.creative && VF.Ench.level(a, 'clinging_curse')))) return true;
    h.set(o || null); p.inv.offhand = a || null;
    this.refresh(); this.showTip();
    return true;
  }
  showTip() {
    const tip = $('tooltip'), s = this.hover, st = s && s.get();
    if (!st) { tip.style.display = 'none'; return; }
    const d = VF.ITEMS[st.id], esc = t => String(t).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
    let html = st.name ? `<b><i>${esc(st.name)}</i></b>` : `<b${VF.Ench.glint(st) ? ' class="t5"' : ''}>${esc(VF.stackName ? VF.stackName(st) : d.display)}</b>`;
    if (VF.stackLore) for (const l of VF.stackLore(st)) html += `<br><span class="${l.bad ? 't4' : 't3'}">${esc(l.text)}</span>`;
    for (const l of VF.Ench.lines(st)) html += `<br><span class="${l.curse ? 't4' : 't3'}">${l.text}</span>`;
    if (d.firework) html += `<br><span class="t3">Flight Duration: ${st.flight || 1}</span>`;
    if (st.charged) html += `<br><span class="t3">Charged: Arrow${d.crossbow && VF.Ench.level(st, 'multishot') ? ' ×3' : ''}</span>`;
    if (d.attackDamage) html += `<br><span class="t2">${d.attackDamage} Attack Damage<br>${d.attackSpeed} Attack Speed</span>`;
    if (d.spear) html += `<br><span class="t3">Use (hold): charge · ×${d.spear.mult} damage per block/s, at least ${d.spear.minDmg}</span>`;
    if (d.mace) html += `<br><span class="t3">Smash attack when falling</span>`;
    if (d.ability) html += `<br><span class="t3">${d.ability}</span>`;
    if (d.tool && d.tool.type !== 'sword') html += `<br><span class="t2">Mining speed ${d.tool.speed}</span>`;
    if (d.armor) html += `<br><span class="t2">+${d.armor.points} Armor` + (d.armor.toughness ? `<br>+${d.armor.toughness} Armor Toughness` : '') + '</span>';
    if (d.food) html += `<br><span class="t2">Restores ${d.food[0] / 2} hunger</span>`;
    if (d.durability) html += `<br><span class="t3">Durability: ${d.durability - (st.damage || 0)} / ${d.durability}</span>`;
    tip.innerHTML = html; tip.style.display = 'block';
    const r = s.el.getBoundingClientRect(); tip.style.left = (r.right + 8) + 'px'; tip.style.top = r.top + 'px';
  }

  // ---------------------------------------------------------------- slot clicks (classic semantics)
  click(s, button, shift) {
    const p = this.g.player;
    if (s.trash) { this.cursor = null; this.refresh(); return; }
    if (s.display) { if (s.onClick) s.onClick(); return; } // trade offer icons
    if (s.toggle) { if (this.cursor) { this.cursor = null; this.refresh(); } else s.toggle(); return; }
    if (s.infinite) {
      if (this.cursor) this.cursor = null;
      else { const st = s.get(); st.count = shift ? VF.ITEMS[st.id].maxStack : (button === 2 ? VF.ITEMS[st.id].maxStack : 1); if (shift) p.inv.add(st); else this.cursor = st; }
      this.refresh(); return;
    }
    if (s.output) { this.takeOutput(s, shift); this.refresh(); return; }
    if (shift) { this.quickMove(s); this.refresh(); return; }
    const cur = s.get(), c = this.cursor;
    if (s.armor !== undefined && cur && !p.creative && VF.Ench.level(cur, 'clinging_curse')) return; // Curse of Clinging
    if (s.max && c) { // single-item slots (enchanting table, grindstone)
      if (s.accept && !s.accept(c)) return;
      if (cur && (VF.sameItem(cur, c) || c.count > s.max)) return;
      if (!cur && c.count > s.max) { s.set(VF.copyStack(c, s.max)); c.count -= s.max; this.refresh(); return; }
    }
    if (button === 0) {
      if (!c) { this.cursor = cur; s.set(null); }
      else if (s.accept && !s.accept(c)) return;
      else if (!cur) { s.set(c); this.cursor = null; }
      else if (VF.sameItem(cur, c)) { const k = Math.min(c.count, VF.maxStack(cur) - cur.count); cur.count += k; c.count -= k; if (c.count <= 0) this.cursor = null; }
      else { s.set(c); this.cursor = cur; }
    } else if (button === 2) {
      if (!c) { if (cur) { const h = Math.ceil(cur.count / 2); this.cursor = { ...cur, count: h }; cur.count -= h; if (cur.count <= 0) s.set(null); } }
      else if (s.accept && !s.accept(c)) return;
      else if (!cur) { s.set({ ...c, count: 1 }); if (--c.count <= 0) this.cursor = null; }
      else if (VF.sameItem(cur, c) && cur.count < VF.maxStack(cur)) { cur.count++; if (--c.count <= 0) this.cursor = null; }
      else { s.set(c); this.cursor = cur; }
    }
    this.refresh();
  }
  takeOutput(s, shift) {
    const p = this.g.player;
    if (s.output === 'trade' && shift) { let n = 0; while (n++ < 64 && this.takeWork(s, true)); return; }
    if (s.output === 'anvil' || s.output === 'grind' || s.output === 'smith' || s.output === 'trade') return this.takeWork(s, shift);
    if (s.output === 'furnace' && this.be && this.be.xp && s.get()) { // stored smelting experience comes out with the items
      this.g.ents.spawnXp(p.x, p.y + 0.5, p.z, VF.Ench.rollXp(this.be.xp)); this.be.xp = 0;
    }
    const once = () => {
      const r = s.get(); if (!r) return false;
      if (shift) { if (p.inv.add(r) > 0) return false; }
      else {
        if (this.cursor && (!VF.sameItem(this.cursor, r) || this.cursor.count + r.count > VF.maxStack(r))) return false;
        if (this.cursor) this.cursor.count += r.count; else this.cursor = r;
      }
      if (s.output === 'craft') for (let i = 0; i < this.craft.length; i++) { const c = this.craft[i]; if (c && --c.count <= 0) this.craft[i] = null; }
      else s.set(null);
      return true;
    };
    if (shift && s.output === 'craft') { let n = 0; while (n++ < 64 && once()); } else once();
  }
  // anvil / grindstone output: pay levels (anvil), use up the inputs, damage the anvil, drop grindstone experience
  takeWork(s, shift) {
    const p = this.g.player, w = this.g.world, pos = this.screen.opts.pos, E = VF.Ench;
    let r;
    if (s.output === 'anvil') {
      r = this.anvilResult();
      if (!r || !r.out || (!p.creative && p.xpLevel < r.cost)) return;
    } else if (s.output === 'smith') {
      const out = VF.Recipes.smith(this.craft[0], this.craft[1], this.craft[2]); if (!out) return;
      r = { out };
    } else if (s.output === 'trade') {
      const mt = this.tradeMatch(); if (!mt) return;
      r = { out: VF.copyStack(mt.o.sell, mt.o.sell.count), mt };
      if (shift) { // only if it all fits
        let room = 0; const mx = VF.maxStack(r.out);
        for (const q of p.inv.slots) room += !q ? mx : VF.sameItem(q, r.out) ? mx - q.count : 0;
        if (room < r.out.count) return;
      }
    } else { r = E.grind(this.craft[0], this.craft[1]); if (!r) return; }
    const out = r.out;
    if (shift) { if (p.inv.add(out) > 0) return; }
    else { if (this.cursor) return; this.cursor = out; }
    if (s.output === 'anvil') {
      if (!p.creative) p.addLevels(-r.cost);
      this.craft[0] = null;
      const R = this.craft[1];
      if (R) { if (r.use) { R.count -= r.use; if (R.count <= 0) this.craft[1] = null; } else this.craft[1] = null; }
      const bs = w.getBlock(pos[0], pos[1], pos[2]), def = VF.BLOCKS[bs & 1023];
      if (!p.creative && def.anvil !== undefined && Math.random() < 0.12) { // anvils wear out: anvil -> chipped -> damaged -> gone
        const next = ['chipped_anvil', 'damaged_anvil', null][def.anvil];
        if (!next) { w.setBlock(pos[0], pos[1], pos[2], 0); VF.sfx('anvil_break', pos[0] + 0.5, pos[1] + 0.5, pos[2] + 0.5); this.anvilLeft = null; this.refresh(); this.close(); return; }
        w.setBlock(pos[0], pos[1], pos[2], VF.B[next] | (bs & 0xfc00));
      }
      VF.sfx('anvil_use', pos[0] + 0.5, pos[1] + 0.5, pos[2] + 0.5, 0.7);
      this.anvilLeft = null;
    } else if (s.output === 'trade') { // pay, then the villager counts the trade
      const { o, p: cost } = r.mt;
      if ((this.craft[0].count -= cost) <= 0) this.craft[0] = null;
      if (o.buy2 && (this.craft[1].count -= o.buy2.count) <= 0) this.craft[1] = null;
      VF.Villagers.traded(this.screen.opts.mob, o, this.g.ents);
    } else if (s.output === 'smith') { // one template, the base item and one ingot are used up
      for (const k of [0, 2]) if (--this.craft[k].count <= 0) this.craft[k] = null;
      this.craft[1] = null;
      VF.sfx('anvil_use', pos[0] + 0.5, pos[1] + 0.5, pos[2] + 0.5, 0.5, 1.3);
    } else {
      this.craft[0] = null; this.craft[1] = null;
      if (r.xp) this.g.ents.spawnXp(pos[0] + 0.5, pos[1] + 1, pos[2] + 0.5, r.xp);
      VF.sfx('grindstone', pos[0] + 0.5, pos[1] + 0.5, pos[2] + 0.5, 0.7);
    }
    return true;
  }
  // trading: which offer the payment slots satisfy (the picked one first)
  tradeMatch() { const m = this.screen && this.screen.opts.mob; return m ? VF.Villagers.match(m, this.craft[0], this.craft[1], this.tradeSel, this.g.player) : null; }
  // picking an offer puts the payment back and fills the slots from the inventory (as much of each cost item as fits)
  pickTrade(i) {
    const p = this.g.player, m = this.screen.opts.mob, o = m.trades && m.trades[i]; if (!o) return;
    this.tradeSel = i;
    for (const k of [0, 1]) { const c = this.craft[k]; if (c) { const left = p.inv.add(c); this.craft[k] = left ? VF.copyStack(c, left) : null; } }
    const pull = (want, k) => {
      if (!want || this.craft[k]) return;
      const mx = VF.maxStack(want); let got = null;
      for (let j = 0; j < 36 && (!got || got.count < mx); j++) {
        const q = p.inv.slots[j];
        if (!q || q.id !== want.id || q.ench || q.name) continue;
        const n = Math.min(q.count, mx - (got ? got.count : 0));
        if (got) got.count += n; else got = VF.copyStack(q, n);
        if ((q.count -= n) <= 0) p.inv.slots[j] = null;
      }
      this.craft[k] = got;
    };
    pull(o.buy, 0); pull(o.buy2, 1);
    this.refresh();
  }
  anvilResult() {
    const left = this.craft[0]; if (!left) return null;
    const v = this.anvilName ? this.anvilName.value : undefined;
    const nameArg = v === undefined || v === VF.Ench.display(left) ? undefined : v;
    return VF.Ench.anvil(left, this.craft[1], nameArg, this.g.player.creative);
  }
  // enchanting table offers (recomputed when the item, shelves or the player's seed change)
  refreshEnchant() {
    const p = this.g.player, st = this.craft[0], lap = this.craft[1];
    const key = st ? st.id + ':' + JSON.stringify(st.ench || {}) + ':' + p.enchSeed + ':' + this.shelves : '';
    if (key !== this.enchKey) { this.enchKey = key; this.offers = st ? VF.Ench.tableOptions(st, this.shelves, p.enchSeed) : [null, null, null]; }
    this.enchBtns.forEach((b, i) => {
      const o = this.offers[i];
      const ok = o && (p.creative || (p.xpLevel >= o.cost && lap && lap.count >= i + 1));
      b.className = 'enchopt' + (o ? ok ? '' : ' off' : ' empty');
      b.innerHTML = o ? `<span class="elv">${o.cost}</span><span class="eclue">${VF.Ench.label(o.clue[0], o.clue[1])} . . . ?</span><span class="elap">${'◆'.repeat(i + 1)} ${i + 1} lapis · ${i + 1} level${i ? 's' : ''}</span>` : '';
      b.title = o ? (p.xpLevel < o.cost && !p.creative ? `Level requirement: ${o.cost}` : '') : '';
    });
  }
  doEnchant(i) {
    const p = this.g.player, o = this.offers && this.offers[i], st = this.craft[0], lap = this.craft[1];
    if (!o || !st) return;
    if (!p.creative && (p.xpLevel < o.cost || !lap || lap.count < i + 1)) return;
    if (VF.ITEMS[st.id].name === 'book') st.id = VF.I.enchanted_book;
    for (const [n, l] of o.ench) VF.Ench.setEnch(st, n, l);
    if (!p.creative) { lap.count -= i + 1; if (lap.count <= 0) this.craft[1] = null; }
    p.onEnchanted(i + 1);
    const q = this.screen.opts.pos; VF.sfx('enchant', q[0] + 0.5, q[1] + 0.5, q[2] + 0.5, 0.8);
    this.refresh();
  }
  quickMove(s) {
    const p = this.g.player, st = s.get(); if (!st) return;
    const name = this.screen.name;
    if (s.armor !== undefined && !p.creative && VF.Ench.level(st, 'clinging_curse')) return;
    const moveInto = targets => { // targets: slot specs; merge then fill empties
      for (const t of targets) { const c = t.get(); if (c && VF.sameItem(c, st) && c.count < VF.maxStack(c)) { const k = Math.min(st.count, VF.maxStack(c) - c.count); c.count += k; st.count -= k; } if (!st.count) break; }
      for (const t of targets) {
        if (!st.count) break;
        if (!t.get() && (!t.accept || t.accept(st))) { const k = t.max ? Math.min(t.max, st.count) : st.count; t.set(VF.copyStack(st, k)); st.count -= k; }
      }
    };
    if (s.inv === undefined) { // container / armor / craft grid -> player inventory
      const left = p.inv.add(st); if (left) st.count = left; else s.set(null);
      return;
    }
    const slots = this.screen.slots;
    let targets;
    if (name === 'chest') targets = slots.filter(t => t.cont !== undefined);
    else if (name === 'furnace') targets = slots.filter(t => t.fin !== undefined && (!t.accept || t.accept(st)));
    else if (name === 'horse') targets = slots.filter(t => t.horse !== undefined && (!t.accept || t.accept(st)) && (typeof t.horse === 'number' || !t.get()));
    else if (name === 'brewing') targets = slots.filter(t => t.brew !== undefined && (!t.accept || t.accept(st)));
    else if (name === 'enchanting' || name === 'anvil' || name === 'grindstone' || name === 'smithing' || name === 'trade') targets = slots.filter(t => t.work !== undefined && (!t.accept || t.accept(st)));
    else if (name === 'inventory' && VF.ITEMS[st.id].armor) targets = slots.filter(t => t.armor === VF.ITEMS[st.id].armor.slot);
    else if (name === 'inventory' && VF.ITEMS[st.id].shield) targets = slots.filter(t => t.offhand && !t.get()); // the classic rules: a shield goes to the off hand
    if (!targets || !targets.length) targets = slots.filter(t => t.inv !== undefined && (s.inv < 9 ? t.inv >= 9 : t.inv < 9));
    moveInto(targets);
    if (st.count <= 0) s.set(null);
  }

  // ---------------------------------------------------------------- pause / death
  showPause() {
    this.close(true);
    this.screen = { name: 'pause', slots: [] };
    document.exitPointerLock();
    const root = $('screen'); root.innerHTML = ''; this.hover = null; $('tooltip').style.display = 'none'; root.style.display = 'flex';
    const panel = el('div', 'panel menu', root);
    el('div', 'title', panel, 'Game Menu');
    el('button', '', panel, 'Back to Game').onclick = () => this.close();
    buildOptions(panel, { settings: this.g.settings, save: () => this.g.save(), world: this.g.world, onControls: () => this.showControls() });
    el('button', '', panel, 'Save and Quit to Title').onclick = () => { this.g.save(); this.g.quitting = true; location.reload(); };
  }
  showControls() {
    this.screen = { name: 'controls', slots: [] };
    const root = $('screen'); root.innerHTML = ''; this.hover = null; $('tooltip').style.display = 'none'; root.style.display = 'flex';
    const panel = el('div', 'panel menu controls', root);
    buildControls(panel, { settings: this.g.settings, defaults: this.g.DEFAULT_KEYS, padDefaults: this.g.DEFAULT_PAD, save: () => this.g.save(), onDone: () => this.showPause() });
  }  showDeath() {
    if (this.screen && this.screen.name === 'death') return;
    this.close(true);
    this.screen = { name: 'death', slots: [] };
    document.exitPointerLock();
    const root = $('screen'); root.innerHTML = ''; this.hover = null; $('tooltip').style.display = 'none'; root.style.display = 'flex'; root.classList.add('dead');
    const panel = el('div', 'panel menu deathp', root);
    el('div', 'title big', panel, 'You Died!');
    el('div', 'sub', panel, VF.rename(this.g.player.deathMsg || ''));
    el('button', '', panel, 'Respawn').onclick = () => { this.g.player.respawn(); root.classList.remove('dead'); this.close(); };
    el('button', '', panel, 'Title Screen').onclick = () => { this.g.player.respawn(); this.g.save(); this.g.quitting = true; location.reload(); };
  }

  // ---------------------------------------------------------------- chat & commands
  openChat(prefix) {
    this.chatOpen = true; document.exitPointerLock();
    const c = $('chat'); c.style.display = 'block'; c.value = prefix; setTimeout(() => c.focus(), 0);
  }
  closeChat() { this.chatOpen = false; const c = $('chat'); c.style.display = 'none'; c.blur(); this.g.lockPointer(); }
  chatKey(e) {
    if (e.key === 'Enter') { const v = $('chat').value; this.closeChat(); this.command(v); }
    else if (e.key === 'Escape') this.closeChat();
  }
  // Target selectors: @s @p @a (you), @e (you + every mob), @e[type=..,limit=..,sort=..,distance=..], mob (nearest), mobs (all), or a mob name (nearest of that kind).
  selectTargets(sel) {
    const g = this.g, p = g.player, mobs = g.ents.mobs;
    const dist = e => Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z);
    const near = arr => arr.sort((x, y) => dist(x) - dist(y));
    if (!sel) return [p];
    const s = sel.toLowerCase();
    if (s === '@s' || s === '@p' || s === '@a' || s === 'player' || s === 'me') return [p];
    if (s === 'mob') return near(mobs).slice(0, 1);
    if (s === 'mobs') return mobs;
    if (VF.Names.mob(s)) return near(mobs.filter(e => e.type === VF.Names.mob(s))).slice(0, 1);
    const m = /^@e(?:\[(.*)\])?$/.exec(s);
    if (!m) return null;
    let list = [p, ...mobs], limit = Infinity, sort = 'arbitrary';
    for (const part of (m[1] || '').split(',').map(t => t.trim()).filter(Boolean)) {
      const [k, v0] = part.split('=').map(t => t.trim()); if (v0 === undefined) return null;
      const neg = v0.startsWith('!'), v = neg ? v0.slice(1) : v0;
      if (k === 'type') {
        const t0 = v.replace(/^[a-z_]+:/, ''), t = VF.Names.mob(t0) || t0;
        const is = e => t === 'player' ? e === p : t === 'mob' ? e !== p : e.type === t;
        list = list.filter(e => is(e) !== neg);
      } else if (k === 'limit') limit = Math.max(1, +v || 1);
      else if (k === 'sort') sort = v;
      else if (k === 'distance') {
        const [lo, hi] = v.includes('..') ? v.split('..').map(x => x === '' ? undefined : +x) : [+v, +v];
        list = list.filter(e => { const d = dist(e); return (lo === undefined || d >= lo) && (hi === undefined || d <= hi); });
      } else return null;
    }
    if (sort === 'nearest' || (limit < Infinity && sort === 'arbitrary')) near(list);
    else if (sort === 'furthest') near(list).reverse();
    else if (sort === 'random') list.sort(() => Math.random() - 0.5);
    return list.slice(0, limit);
  }
  effectCommand(a) {
    const err = m => this.log(m, '#f66'), E = VF.Effects;
    const who = list => list.length === 1 ? (list[0] === this.g.player ? 'Player' : list[0].def.display) : list.length + ' targets';
    const effName = s => s && VF.Names.effect(s.toLowerCase().replace(/^[a-z_]+:/, ''));
    if (a[0] === 'list') { this.log('Effects: ' + Object.keys(VF.EFFECTS).map(VF.Names.effectName).join(', ')); return; }
    if (a[0] === 'clear') {
      const t = this.selectTargets(a[1]);
      if (!t) return err('Invalid target: ' + a[1]); if (!t.length) return err('No mob or player matched ' + a[1]);
      const name = effName(a[2]);
      if (name && !VF.EFFECTS[name]) return err('Unknown effect: ' + a[2] + '  (see /effect list)');
      let n = 0; for (const e of t) n += name ? (E.remove(e, name) ? 1 : 0) : E.clear(e);
      if (!n) return err('No effects to remove');
      this.log(name ? `Removed ${VF.EFFECTS[name].display} from ${who(t)}` : `Removed every effect from ${who(t)}`); return;
    }
    if (a[0] === 'give') a = a.slice(1);
    const usage = 'Usage: /effect <target> <effect> [seconds 1-1000000|infinite] [level 1-255] [particles true|false]';
    if (a.length < 2) return err(usage);
    const t = this.selectTargets(a[0]);
    if (!t) return err('Invalid target: ' + a[0] + '  (use @s, @p, @a, @e, @e[type=zombie], mob, mobs, or a mob name)');
    if (!t.length) return err('No mob or player matched ' + a[0]);
    const name = effName(a[1]), d = VF.EFFECTS[name];
    if (!d) return err('Unknown effect: ' + a[1] + '  (see /effect list)');
    let secs = 30;
    if (a[2] !== undefined) {
      if (/^(infinite|inf)$/i.test(a[2])) secs = -1;
      else { secs = +a[2]; if (!Number.isInteger(secs) || secs < 1 || secs > 1000000) return err('Time must be 1-1000000 seconds or "infinite"'); }
    }
    let lvl = 1;
    if (a[3] !== undefined) { lvl = +a[3]; if (!Number.isInteger(lvl) || lvl < 1 || lvl > 255) return err('Level (amplifier) must be 1-255'); }
    let particles = true;
    if (a[4] !== undefined) { const v = a[4].toLowerCase(); if (v !== 'true' && v !== 'false') return err('Particles must be true or false'); particles = v === 'true'; }
    for (const e of t) E.add(e, name, secs < 0 ? -1 : secs * 20, lvl - 1, particles);
    const lv = E.levelName(lvl - 1);
    this.log(d.instant ? `Applied ${d.display} ${lv} to ${who(t)}`
      : `Applied ${d.display} ${lv} to ${who(t)} for ${secs < 0 ? 'infinite time' : secs + ' s'}${particles ? '' : ' (no particles)'}` + (d.note ? `  — note: ${d.note}` : ''));
  }
  command(line) {
    line = line.trim(); if (!line) return;
    if (!line.startsWith('/')) { this.log('<Player> ' + line); return; }
    const g = this.g, p = g.player, w = g.world;
    const [cmd, ...a] = line.slice(1).split(/\s+/);
    const num = (s, cur) => s === undefined ? cur : s.startsWith('~') ? cur + (+s.slice(1) || 0) : +s;
    const err = m => this.log(m, '#f66');
    // cheat permissions for this world
    const cheats = g.cheats || allCheats(true);
    const need = {
      gamemode: ['gamemode'], gm: ['gamemode'], give: ['give'], kit: ['give'], clear: ['give'], enchant: ['give'], xp: ['give'], experience: ['give'], tp: ['teleport'], spawnpoint: ['teleport'], dimension: a[0] === undefined ? [] : ['teleport'], dim: a[0] === undefined ? [] : ['teleport'],
      locate: a[1] === 'tp' ? ['locate', 'teleport'] : ['locate'], time: a[0] === undefined ? [] : ['time'],
      heal: ['health'], kill: ['health'], summon: ['summon'], effect: ['effect'], gamerule: ['gamerule'], weather: a[0] === undefined ? [] : ['weather'],
    }[cmd] || [];
    if (need.length && !cheats.enabled) return err('Cheats are turned off in this world');
    if (need.length && !cheats.commands) return err('Commands are turned off in this world');
    const off = need.find(k => !cheats[k]);
    if (off) return err(`The "${CHEATS.find(c => c.key === off).label}" cheat is turned off in this world`);
    switch (cmd) {
      case 'gamemode': case 'gm': {
        const m = { s: 'survival', survival: 's', 0: 'survival', c: 'creative', creative: 'c', 1: 'creative' }[a[0]];
        const mode = m === 's' ? 'survival' : m === 'c' ? 'creative' : m;
        if (mode !== 'survival' && mode !== 'creative') return err('Usage: /gamemode survival|creative');
        p.mode = mode; if (mode === 'survival') p.flying = false;
        this.log('Game mode set to ' + mode); break;
      }
      case 'give': {
        // /give <item>[enchantments={sharpness:5,steadfast:3}] [count] [sharpness=5,steadfast=3]
        const m = /^(?:[a-z_]+:)?([a-z0-9_]+)(?:\[(.*)\])?$/.exec((a[0] || '').toLowerCase());
        const iid = m ? VF.I[VF.Names.item(m[1])] : undefined;
        if (iid === undefined) return err('Unknown item: ' + (a[0] || '') + '  (usage: /give <item>[enchantments={name:level,...}] [count])');
        if (VF.ITEMS[iid].addon && VF.ITEMS[iid].hidden) return err(VF.ITEMS[iid].display + ' needs an add-on that is off in this world: ' + [].concat(VF.ITEMS[iid].addon).map(k => (VF.ADDONS.find(a => a.key === k) || { name: k }).name).join(' or ') + ' (world list > Add-ons...)');
        if (VF.ITEMS[iid].sereOff) return err(VF.ITEMS[iid].display + ' belongs to the Sere, which is switched off'); // SERE-OFF
        const ench = {};
        const encText = [(m[2] || '').replace(/^.*?enchantments\s*=\s*\{?|\}.*$/g, ''), a.slice(2).join(',')].join(',');
        for (const part of encText.split(',').map(t => t.trim()).filter(Boolean)) {
          const [en0, lv] = part.replace(/^[a-z_]+:/, '').split(/[:=]/), en = VF.Names.ench(en0);
          if (!VF.Ench.DEFS[en] || VF.Ench.DEFS[en].off) return err('Unknown enchantment: ' + en);
          ench[en] = Math.max(1, Math.min(255, +lv || 1));
        }
        let n = Math.max(1, +a[1] || 1);
        const max = VF.ITEMS[iid].maxStack, hasE = Object.keys(ench).length;
        while (n > 0) {
          const k = hasE ? 1 : Math.min(n, max), st = { id: iid, count: k, damage: 0 };
          if (hasE) { st.ench = Object.assign({}, ench); if (VF.ITEMS[iid].name === 'book') st.id = VF.I.enchanted_book; }
          const left = p.inv.add(st); if (left) p.throwStack(VF.copyStack(st, left)); n -= k;
        }
        this.log(`Gave ${a[1] || 1} ${VF.ITEMS[iid].display}` + (hasE ? ' (' + Object.entries(ench).map(([e, l]) => VF.Ench.label(e, l)).join(', ') + ')' : '')); break;
      }
      case 'enchant': { // /enchant [target] <enchantment> [level] - the held item, classic rules (must fit, no conflicts, level <= max)
        let args = a.slice();
        if (args[0] && (args[0].startsWith('@') || args[0] === 'player' || args[0] === 'me')) args = args.slice(1);
        const en = VF.Names.ench((args[0] || '').replace(/^[a-z_]+:/, '')), d = VF.Ench.DEFS[en];
        if (!d || d.off) return err('Usage: /enchant [@s] <enchantment> [level]. Enchantments: ' + VF.Ench.NAMES.map(VF.Names.enchName).join(', '));
        const lv = args[1] === undefined ? 1 : +args[1];
        const st = p.inv.held;
        if (!st) return err('You are not holding an item');
        const def = VF.ITEMS[st.id];
        if (!(lv >= 1) || lv > d.max) return err(`${lv} is higher than the maximum level of ${d.max} supported by that enchantment`);
        if (!VF.Ench.canApply(en, def, false)) return err(`${def.display} cannot support that enchantment`);
        const clash = Object.keys(st.ench || {}).find(o => o !== en && !VF.Ench.compatible(en, o));
        if (clash) return err(`${VF.Ench.label(clash, st.ench[clash])} conflicts with ${d.display}`);
        if (def.name === 'book') st.id = VF.I.enchanted_book;
        VF.Ench.setEnch(st, en, lv);
        this.log(`Applied enchantment ${VF.Ench.label(en, lv)} to ${def.display}`); break;
      }
      case 'xp': case 'experience': { // /xp add|set|query [@s] <amount> [points|levels]; /xp <n>[L]
        let args = a.filter(t => !t.startsWith('@'));
        let op = 'add';
        if (['add', 'set', 'query', 'get'].includes(args[0])) op = args.shift();
        if (op === 'query' || op === 'get') { this.log(`Level ${p.xpLevel}, ${Math.floor(p.xpProgress * VF.Ench.xpToNext(p.xpLevel))} / ${VF.Ench.xpToNext(p.xpLevel)} points to the next level (${p.xpTotal} total)`); break; }
        let v = args[0] || '', levels = /l$/i.test(v) || /^level/.test(args[1] || '');
        v = parseInt(v, 10);
        if (!Number.isFinite(v)) return err('Usage: /xp add|set <amount> [points|levels]  (or /xp 30L)');
        if (op === 'set') { if (levels) { p.xpLevel = Math.max(0, v); } else { p.xpLevel = 0; p.xpProgress = 0; p.xpTotal = 0; p.addXp(Math.max(0, v)); } }
        else if (levels) p.addLevels(v);
        else if (v >= 0) p.addXp(v);
        else { const tot = Math.max(0, VF.Ench.xpForLevel(p.xpLevel) + Math.floor(p.xpProgress * VF.Ench.xpToNext(p.xpLevel)) + v); p.xpLevel = 0; p.xpProgress = 0; p.xpTotal = 0; p.addXp(tot); }
        this.log(`${op === 'set' ? 'Set' : 'Gave'} ${v} experience ${levels ? 'levels' : 'points'} — now level ${p.xpLevel}`); break;
      }
      case 'tp': p.x = num(a[0], p.x); p.y = num(a[1], p.y); p.z = num(a[2], p.z); p.vx = p.vy = p.vz = 0; p.fallDistance = 0; p.savePrev(); this.log(`Teleported to ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`); break;
      case 'dimension': case 'dim': { // /dimension frontier|cinderdeep|starreach|sere: go there (Frontier <-> Cinder keep the x8 scale; the Sere is 1:1)
        const names = { frontier: 'frontier', the_frontier: 'frontier', f: 'frontier', cinder: 'cinder', cinderdeep: 'cinder', the_cinderdeep: 'cinder', c: 'cinder', starreach: 'starreach', the_starreach: 'starreach', sr: 'starreach' /* SERE-OFF: , sere: 'sere', the_sere: 'sere', s: 'sere' */ };
        const label = { frontier: 'the Frontier', cinder: 'the Cinderdeep', starreach: 'the Starreach', sere: 'the Sere' };
        if (a[0] === undefined) { this.log('You are in ' + label[g.dim] + '. Usage: /dimension frontier|cinderdeep|starreach'); break; } // SERE-OFF: was frontier|cinderdeep|starreach|sere
        const to = names[a[0].toLowerCase().replace(/^[a-z_]+:/, '')];
        if (!to) return err('Unknown dimension "' + a[0] + '": frontier, cinderdeep or starreach'); // SERE-OFF: was "frontier, cinderdeep, starreach or sere"
        if (to === g.dim) return err('You are already in ' + label[to]);
        g.goDim(to);
        break;
      }
      case 'locate': {
        const cinder = w.dim !== 'frontier', mgr = cinder ? w.gen.structs : VF.Structures.mgr, types = cinder ? mgr.types : VF.STRUCTURE_TYPES;
        const S = VF.Names.structure, want = a[0] && Object.keys(types).concat('star_ship').find(k => k === a[0] || S(k) === a[0]); // new names (star_city) or ids (star_city)
        const ship = want === 'star_ship' && w.dim === 'starreach' && types.star_city, type = ship ? 'star_city' : want || a[0]; // a star city that has a ship
        if (!types[type]) return err((cinder ? 'In the ' + (w.dim === 'starreach' ? 'Starreach' : w.dim === 'sere' ? 'Sere' : 'Cinder') + ': ' : 'Types: ') + Object.keys(types).map(S).join(', ') + (w.dim === 'starreach' ? ', ' + S('star_ship') : '') + (cinder ? '' : '  (Cinder: fortress, bastion; Starreach: ' + S('star_city') + ', ' + S('star_ship') + ')'));
        const s = mgr.locate(type, p.x, p.z, 400, ship ? st => !!mgr.layout(st).ship : null);
        if (!s && ship) return err('No star ship found nearby');
        if (!s) return err('No ' + S(type) + ' found nearby');
        const at = ship ? mgr.layout(s).ship : [s.x, 0, s.z];
        this.log(`Nearest ${ship ? 'star ship' : S(type)} at ${Math.floor(at[0])} ~ ${Math.floor(at[2])} (${Math.hypot(at[0] - p.x, at[2] - p.z) | 0} blocks)` + (a[1] === 'tp' ? '' : '  — add "tp" to go there'));
        if (a[1] === 'tp') {
          p.x = s.x + 0.5; p.z = s.z + 0.5;
          if (ship) { const L = mgr.layout(s); [p.x, p.y, p.z] = L.ship; this.log("Standing on the star ship's deck"); }
          else if (cinder) { const L = mgr.layout(s); if (L.tp) { [p.x, p.y, p.z] = L.tp; if (L.variant) this.log('Bastion type: ' + L.variant.replace('stables', 'tuskbeast stables').replace('housing', 'housing units') + (L.variant === 'treasure' ? ' room' : '')); } else p.y = 70; } // onto the fortress deck / bastion walkway
          else p.y = Math.max(w.gen.height(s.x, s.z) + 3, 64);
          p.vx = p.vy = p.vz = 0; p.fallDistance = 0; p.savePrev(); p.needsGround = true;
        }
        break;
      }
      case 'time': {
        const v = a[0] === 'set' ? a[1] : a[0];
        const T = { day: 1000, noon: 6000, sunset: 10300, night: 11000, midnight: 18000, sunrise: 23000 };
        const tw = this.g.dims && w.dim !== 'sere' ? this.g.dims.frontier.world : w; // the Cinderdeep has no clock: /time is the Frontier's (the Sere has its own)
        if (v === undefined) { this.log('Time: ' + tw.time); break; }
        tw.time = (T[v] !== undefined ? T[v] : +v || 0) % 24000; this.log('Time set to ' + tw.time); break;
      }
      case 'weather': {
        // /weather clear|rain|thunder [duration]: duration in ticks, or with a unit: 30s, 5m, 1d (an in-game day = 24000 ticks)
        const ow = this.g.dims ? this.g.dims.frontier.world : w, W = VF.Weather; // weather belongs to the Frontier
        if (!W) return err('Weather is not available');
        const NAMES = { clear: 'clear', sun: 'clear', rain: 'rain', thunder: 'thunder', thunderstorm: 'thunder', storm: 'thunder' };
        if (a[0] === undefined || a[0] === 'query') {
          const st = W.state(ow), left = st.clearTime || st.rainTime;
          this.log(`Weather: ${W.name(ow)}${left ? ` (changes in about ${Math.round(left / 20)} s)` : ''}`); break;
        }
        const kind = NAMES[a[0].toLowerCase()];
        if (!kind) return err('Usage: /weather clear|rain|thunder [duration, e.g. 6000, 300s, 10m, 1d]');
        let dur = 0;
        if (a[1] !== undefined) {
          const m = /^(\d+(?:\.\d+)?)(t|s|m|d)?$/i.exec(a[1]);
          if (!m) return err('Duration must be a number of ticks, or end in s, m or d (e.g. 300s)');
          dur = Math.round(+m[1] * { t: 1, s: 20, m: 1200, d: 24000 }[(m[2] || 't').toLowerCase()]);
          if (dur < 1 || dur > 1000000 * 20) return err('Duration out of range');
        }
        W.set(ow, kind, dur);
        this.log(kind === 'clear' ? 'Set the weather to clear' : kind === 'rain' ? 'Set the weather to rain' : 'Set the weather to rain & thunder');
        break;
      }
      case 'seed': this.log('Seed: ' + w.seed); break;
      case 'effect': return this.effectCommand(a);
      case 'gamerule': {
        const rules = w.rules;
        if (!a[0]) { this.log('Game rules: ' + VF.GAMERULES.map(r => r.key + '=' + rules[r.key]).join(', ')); break; }
        const r = VF.GAMERULES.find(r => r.key.toLowerCase() === a[0].toLowerCase());
        if (!r) return err('Unknown game rule: ' + a[0] + '. Rules: ' + VF.GAMERULES.map(r => r.key).join(', '));
        if (a[1] === undefined) { this.log(`Gamerule ${r.key} is currently set to: ${rules[r.key]}`); break; }
        const v = { true: true, on: true, '1': true, false: false, off: false, '0': false }[a[1].toLowerCase()];
        if (v === undefined) return err('Usage: /gamerule <rule> <true|false>');
        rules[r.key] = v; if (g.saveMeta) g.saveMeta();
        this.log(`Gamerule ${r.key} is now set to: ${v}` + (r.mobs ? ' (takes effect once mobs exist)' : '')); break;
      }
      case 'summon': {
        const type = VF.Names.mob((a[0] || '').toLowerCase().replace(/^[a-z_]+:/, ''));
        if (!VF.MOBS[type]) return err('Usage: /summon <mob> [x y z]. Mobs: ' + Object.keys(VF.MOBS).map(VF.Names.mobName).join(', '));
        let x, y, z;
        if (a.length >= 4) { x = num(a[1], p.x); y = num(a[2], p.y); z = num(a[3], p.z); }
        else {
          const [dx, , dz] = p.lookDir(), l = Math.hypot(dx, dz) || 1;
          x = p.x + dx / l * 3; z = p.z + dz / l * 3;
          y = Math.floor(p.y) + 3; while (y > p.y - 10 && !VF.SOLID[w.getBlock(Math.floor(x), y - 1, Math.floor(z)) & 1023]) y--;
        }
        g.ents.spawnMob(type, x, y, z, p.yaw + Math.PI, { persistent: true }); this.log('Summoned new ' + VF.MOBS[type].display); break;
      }
      case 'kill': {
        if (!a[0]) { p.hurt(1e9, 'kill'); break; }
        const t = this.selectTargets(a[0]);
        if (!t) return err('Invalid target: ' + a[0]); if (!t.length) return err('No mob or player matched ' + a[0]);
        for (const e of t) { if (e === p) p.hurt(1e9, 'kill'); else e.kill(p); }
        this.log(t.length === 1 ? 'Killed ' + (t[0] === p ? 'Player' : t[0].def.display) : `Killed ${t.length} entities`); break;
      }
      case 'heal': p.health = p.maxHp; p.food = 20; p.sat = 5; p.air = 300; p.fire = 0; this.log('Healed'); break;
      case 'clear': p.inv.slots.fill(null); p.inv.armor.fill(null); p.inv.offhand = null; this.log('Inventory cleared'); break;
      case 'spawnpoint': p.spawn = [p.x, p.y, p.z]; p.bed = null; this.log('Spawn point set'); break;
      case 'rd': w.renderDist = g.settings.rd = Math.max(2, Math.min(16, +a[0] || 6)); w.order = null; this.log('Render distance ' + w.renderDist); break;
      case 'biome': {
        const bx = Math.floor(p.x), bz = Math.floor(p.z), cb = VF.caveBiomeAt ? VF.caveBiomeAt(w, bx, Math.floor(p.y), bz) : -1;
        this.log('Biome: ' + VF.BIOMES[w.biomeAt(bx, bz)].name + (cb >= 0 ? ' (cave: ' + VF.BIOMES[cb].name + ')' : '')); break;
      }
      case 'save': this.log(g.save() ? 'World saved' : 'Save failed (storage full?)'); break;
      case 'kit': {
        for (const n of ['diamond_sword', 'diamond_pickaxe', 'diamond_axe', 'iron_sword', 'bow', 'arrow', 'bread', 'torch', 'shears', 'bucket']) p.inv.add(VF.makeStack(n, n === 'bread' || n === 'torch' ? 32 : n === 'arrow' ? 64 : 1));
        this.log('Combat test kit given'); break;
      }
      default:
      {
        const ok = k => cheats.enabled && cheats.commands && cheats[k];
        const list = [['/gamemode s|c', 'gamemode'], ['/give <item>[enchantments={name:lvl}] [n]', 'give'], ['/enchant <enchantment> [level]', 'give'], ['/xp add|set|query <n> [points|levels]', 'give'], ['/tp x y z', 'teleport'], ['/dimension frontier|cinderdeep|starreach', 'teleport'], ['/locate <type> [tp]', 'locate'],
          ['/time set day|night|<n>', 'time'], ['/weather clear|rain|thunder [duration]', 'weather'], ['/effect <target> <effect> [seconds|infinite] [level 1-255] [particles true|false]', 'effect'],
          ['/effect clear [target] [effect]', 'effect'], ['/effect list', 'effect'], ['/gamerule <rule> [true|false]', 'gamerule'], ['/summon <mob> [x y z]', 'summon'], ['/kit', 'give'], ['/kill [target]', 'health'], ['/heal', 'health'], ['/clear', 'give'],
          ['/spawnpoint', 'teleport'], ['/seed'], ['/biome'], ['/rd <n>'], ['/save']].filter(([, k]) => !k || ok(k)).map(([c]) => c);
        this.log('Commands: ' + list.join(', ') + (!cheats.enabled ? '  (cheats are off in this world)' : !cheats.commands ? '  (commands are off in this world)' : ''));
      }
    }
  }
}

// ---------------------------------------------------------------- shared settings panels (pause menu + title screen)
// ctx: { settings, save(), world (optional, in game), onControls() }
function buildOptions(panel, ctx) {
  const s = ctx.settings;
  const slider = (label, min, max, step, val, fmt, set) => {
    const row = el('label', '', panel, label + ' ');
    const r = el('input', '', row); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = val;
    const v = el('span', '', row, ' ' + fmt(+val));
    r.oninput = () => { v.textContent = ' ' + fmt(+r.value); set(+r.value); };
    r.onchange = () => ctx.save();
  };
  slider('Render distance', 2, 16, 1, ctx.world ? ctx.world.renderDist : s.rd, v => v, v => {
    s.rd = v; if (ctx.world) { ctx.world.renderDist = v; ctx.world.order = null; }
  });
  slider('FOV', 50, 110, 1, s.fov, v => v, v => { s.fov = v; });
  slider('Mouse sensitivity', 0.3, 3, 0.1, s.sens, v => v.toFixed(1), v => { s.sens = v; });
  slider('Controller look speed (right stick)', 0.2, 3, 0.1, s.padSens || 1, v => v.toFixed(1), v => { s.padSens = v; });
  slider('Sound volume', 0, 100, 5, Math.round((s.volume === undefined ? 1 : s.volume) * 100), v => v ? v + '%' : 'Off', v => { s.volume = v / 100; if (VF.Sound) VF.Sound.setVolume(s.volume); });
  const fsRow = el('label', '', panel);
  const fs = el('input', '', fsRow); fs.type = 'checkbox'; fs.checked = s.fullscreen;
  el('span', '', fsRow, 'Fullscreen while playing (blocks Ctrl+W and other browser shortcuts)');
  fs.onchange = () => { s.fullscreen = fs.checked; if (!fs.checked && document.fullscreenElement) document.exitFullscreen(); ctx.save(); };
  el('button', '', panel, 'Controls...').onclick = ctx.onControls;
}
// ctx: { settings, defaults, save(), onDone() }. While waiting for a key, VF.keyCapture receives the keydown.
// controller button names (standard mapping), by Switch positions: the bottom face button is B, the right one A
const PAD_NAMES = ['B', 'A', 'Y', 'X', 'LB', 'RB', 'LT', 'RT', 'Back / View', 'Start / Menu', 'Left stick click', 'Right stick click',
  'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home / Guide'];
const padName = i => i === undefined || i === null ? '(none)' : PAD_NAMES[i] || 'Button ' + i;
function buildControls(panel, ctx) {
  el('div', 'title', panel, 'Controls');
  const LABELS = { forward: 'Walk forward', back: 'Walk backward', left: 'Strafe left', right: 'Strafe right', jump: 'Jump / fly up', sneak: 'Sneak / fly down',
    sprint: 'Sprint', inventory: 'Inventory', drop: 'Drop item', chat: 'Open chat', command: 'Open command', debug: 'Debug screen', perspective: 'Toggle perspective', swapHands: 'Swap item with off hand', phase: 'Phase Teleport (Starsteel armor)' };
  const keys = ctx.settings.keys, btns = {};
  let capturing = null;
  const box = el('div', 'ctlscroll', panel); // both lists scroll (wheel, scrollbar or the controller's right stick); the buttons stay below
  el('div', 'ctlhead', box, 'Keyboard');
  const grid = el('div', 'keygrid', box);
  const update = () => {
    const used = {};
    for (const a in keys) used[keys[a]] = (used[keys[a]] || 0) + 1;
    for (const a in btns) {
      btns[a].textContent = capturing === a ? '> press a key <' : keyName(keys[a]);
      btns[a].classList.toggle('conflict', used[keys[a]] > 1);
    }
  };
  const capture = e => {
    e.preventDefault();
    if (e.code !== 'Escape') keys[capturing] = e.code;
    capturing = null; VF.keyCapture = null; update(); ctx.save();
  };
  for (const a in LABELS) {
    el('span', '', grid, LABELS[a]);
    const b = el('button', 'keybtn', grid); btns[a] = b;
    b.onclick = () => { capturing = a; VF.keyCapture = capture; b.blur(); update(); }; // blur: Space would re-click the button
  }
  update();
  el('div', 'hint2', box, 'Click a key, then press the new key (Esc cancels). Mouse buttons and 1-9 are fixed. Red = used twice.');
  // controller buttons (settings.pad, read by main.js): click an action, then press the controller button for it
  el('div', 'ctlhead', box, 'Controller');
  const PLABELS = { jump: 'Jump / fly up (menus: click)', sneak: 'Sneak / fly down (menus: back)', sprint: 'Sprint', inventory: 'Inventory',
    inventory2: 'Inventory (second button)', attack: 'Attack / mine (menus: click)', use: 'Use / place (menus: right click)',
    hotbarNext: 'Next hotbar slot (menus: hold to shift-click)', hotbarPrev: 'Previous hotbar slot (menus: hold to shift-click)', pause: 'Pause',
    perspective: 'Toggle perspective', drop: 'Drop item', swapHands: 'Swap item with off hand', phase: 'Phase Teleport (Starsteel armor)' };
  const pk = ctx.settings.pad = ctx.settings.pad || { ...ctx.padDefaults }, pbtns = {};
  let pcap = null;
  const stopPad = () => { pcap = null; VF.padCapture = null; if (VF.keyCapture === padEsc) VF.keyCapture = null; };
  const pupdate = () => {
    const used = {};
    for (const a in pk) used[pk[a]] = (used[pk[a]] || 0) + 1;
    for (const a in pbtns) { pbtns[a].textContent = pcap === a ? '> press a button <' : padName(pk[a]); pbtns[a].classList.toggle('conflict', used[pk[a]] > 1); }
  };
  const padEsc = e => { e.preventDefault(); stopPad(); pupdate(); };
  const pgrid = el('div', 'keygrid', box);
  for (const a in PLABELS) {
    el('span', '', pgrid, PLABELS[a]);
    const b = el('button', 'keybtn', pgrid); pbtns[a] = b;
    b.onclick = () => {
      capturing = null; VF.keyCapture = padEsc; pcap = a; b.blur(); update();
      VF.padCapture = i => { pk[a] = i; stopPad(); pupdate(); ctx.save(); };
      pupdate();
    };
  }
  pupdate();
  el('div', 'hint2', box, 'Click an action, then press the controller button (Esc cancels). Buttons are named by their Switch positions: ' +
    'A right, B bottom, X top, Y left. The sticks are fixed: left moves (menus: the cursor), right looks (menus: scrolls), left stick click is a button.');
  el('button', '', panel, 'Reset to defaults').onclick = () => { Object.assign(keys, ctx.defaults); if (ctx.padDefaults) Object.assign(pk, ctx.padDefaults); capturing = null; VF.keyCapture = null; stopPad(); update(); pupdate(); ctx.save(); };
  el('button', '', panel, 'Done').onclick = () => { capturing = null; VF.keyCapture = null; stopPad(); ctx.onDone(); };
}

// Cheat groups that can be switched on/off per world. `cmds` is shown in the create-world screen.
const CHEATS = [
  { key: 'gamemode', label: 'Change game mode', cmds: '/gamemode' },
  { key: 'give', label: 'Spawn or clear items', cmds: '/give, /kit, /clear' },
  { key: 'teleport', label: 'Teleport', cmds: '/tp, /spawnpoint, /dimension, /locate ... tp' },
  { key: 'locate', label: 'Find structures', cmds: '/locate' },
  { key: 'time', label: 'Change the time', cmds: '/time set' },
  { key: 'weather', label: 'Change the weather', cmds: '/weather' },
  { key: 'health', label: 'Heal or kill yourself', cmds: '/heal, /kill' },
  { key: 'summon', label: 'Summon mobs', cmds: '/summon' },
  { key: 'effect', label: 'Status effects', cmds: '/effect' },
  { key: 'gamerule', label: 'Change game rules', cmds: '/gamerule' },
];
// enabled: master "Allow cheats"; commands: all cheat commands on/off; then one flag per command group
const allCheats = on => { const c = { enabled: on, commands: true }; for (const k of CHEATS) c[k.key] = true; return c; };

function keyName(code) {
  if (!code) return '(none)';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  const M = { ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt',
    Space: 'Space', Slash: '/', Backquote: '`', CapsLock: 'Caps Lock', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
  return M[code] || code;
}

VF.UI = UI; VF.buildOptions = buildOptions; VF.buildControls = buildControls; VF.CHEATS = CHEATS; VF.allCheats = allCheats; VF.keyName = keyName;
})(globalThis.VF = globalThis.VF || {});
