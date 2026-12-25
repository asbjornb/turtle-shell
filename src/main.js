// Turtle Shell: wires the simulation, the 3D view and the interface together.
import { World } from './world.js';
import { Sim, COLORS } from './sim.js';
import { View } from './view.js';
import { SAMPLES } from './rom.js';
import { BLOCKS, ITEMS, FACING, DX, DZ, B } from './blocks.js';
import { PALETTE } from './term.js';
import { iconURL } from './textures.js';
import { Editor } from './editor.js';
import { DOCS } from './docs.js';
import { GOALS, reached } from './goals.js';
import { audio, sfx, unlock } from './audio.js';

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs) { const v = attrs[k]; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'cls') e.className = v; else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); }
  e.append(...kids.filter((k) => k != null)); return e;
};
const short = (n) => n.replace('minecraft:', '');
const wide = () => matchMedia('(min-width:860px),(min-width:640px) and (max-height:520px)').matches;

// ---------------------------------------------------------------- saving
const KEY = 'turtle-shell/v1';
const store = {
  ok: true,
  get(k) { try { return localStorage.getItem(KEY + k); } catch { this.ok = false; return null; } },
  set(k, v) { try { localStorage.setItem(KEY + k, v); if (!this.ok) this.ok = true; return true; } catch (e) { if (this.ok) toast('Saving is not working here', 'The browser refused to store the game, so changes may be lost on refresh.', 'bad'); this.ok = false; return false; } },
};
let sim, view, sel, comp, ui = { tab: 'shell', mode: 'half', path: null, sound: true, cut: true, trail: true };
let filesDirty = false, resetting = false;
const allFiles = () => Object.fromEntries([...sim.computers].map(([id, c]) => [id, c.fs.files]));
function saveFiles() { filesDirty = false; store.set(':files', JSON.stringify(allFiles())); }
function saveWorld() { sim.dirty = sim.world.dirty = false; store.set(':world', JSON.stringify(sim.save())); }
function saveUI() { store.set(':ui', JSON.stringify({ tab: ui.tab, mode: ui.mode, path: ui.path, sound: audio.on, cut: ui.cut, trail: ui.trail, sel: sel?.id, cam: view && { yaw: view.cam.yaw, pitch: view.cam.pitch, dist: view.cam.dist } })); }
function saveAll() { if (!sim || resetting) return; flushEditor(); saveFiles(); saveWorld(); saveUI(); }

const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
function newSim(seed, files) {
  const s = new Sim(new World(seed)), w = s.world, p = w.findSpawn();
  let facing = 0, best = 99;
  for (let f = 0; f < 4; f++) for (let d = 5; d < 17; d++) { const b = w.block(p.x + DX[f] * d, p.y, p.z + DZ[f] * d); if (/_log/.test(b.name) && d < best) { best = d; facing = f; } if (b.opaque) break; }
  const slots = Array(16).fill(null); slots[0] = { name: 'minecraft:coal', count: 16 }; slots[1] = { name: 'minecraft:torch', count: 8 }; slots[2] = { name: 'minecraft:chest', count: 1 };
  s.addTurtle({ ...p, facing, id: 1, label: 'Shelly', fuel: 1500, slots }, files || { ...SAMPLES });
  return s;
}

// ---------------------------------------------------------------- small helpers
function toast(title, text, kind = '') { const t = el('div', { cls: 'toast ' + kind }, el('b', {}, title), text || ''); $('toasts').append(t); while ($('toasts').children.length > 2) $('toasts').firstChild.remove(); setTimeout(() => t.remove(), kind === 'good' ? 5200 : 3600); }
function dialog(build) { const d = $('dialog'); d.replaceChildren(); build(d); const h = d.querySelector('h2'); if (h) { const bar = el('div', { cls: 'dbar' }); h.replaceWith(bar); bar.append(h, closeX()); } $('veil').hidden = false; d.scrollTop = 0; return d; }
function closeX() { return el('button', { cls: 'key x', 'aria-label': 'Close', onclick: closeDialog }, svg('M3 3h2v2h2v2h2V5h2V3h2v2h-2v2H9v2h2v2h2v2h-2v-2H9V9H7v2H5v2H3v-2h2V9h2V7H5V5H3z')); }
function closeDialog() { $('veil').hidden = true; $('dialog').replaceChildren(); }
function ask(title, text, value, okText, cb) {
  dialog((d) => {
    const i = el('input', { type: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', id: 'askin' }); i.value = value;
    const go = () => { const v = i.value.trim(); if (v && cb(v) !== false) closeDialog(); };
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    d.append(el('h2', {}, title), el('p', {}, text), i, el('div', { cls: 'row' }, el('button', { cls: 'key', onclick: closeDialog }, 'Cancel'), el('button', { cls: 'run', onclick: go }, okText)));
    setTimeout(() => { i.focus(); const dot = value.lastIndexOf('.'); i.setSelectionRange(0, dot > 0 ? dot : value.length); }, 30);
  });
}
function confirmBox(title, text, okText, cb) { dialog((d) => d.append(el('h2', {}, title), el('p', {}, text), el('div', { cls: 'row' }, el('button', { cls: 'key', onclick: closeDialog }, 'Cancel'), el('button', { cls: 'stop', onclick: () => { closeDialog(); cb(); } }, okText)))); }

// ---------------------------------------------------------------- panel
let keyboard = false;
const LIMITS = () => { const h = innerHeight; return { peek: 152, half: Math.round(Math.min(h * 0.56, Math.max(330, h * 0.5))), full: h - 64 }; };
function layout() {
  const vv = window.visualViewport, h = vv && vv.height < innerHeight - 90 ? vv.height : innerHeight, side = wide();
  keyboard = !side && (document.activeElement?.matches('input,textarea,.cm-content') ?? false) && (vv ? vv.height < screen.height * 0.72 && innerWidth < 700 && matchMedia('(pointer:coarse)').matches : false);
  document.body.classList.toggle('key-open', keyboard);
  const s = $('sheet'); let bottom = 0;
  if (!side) {
    const L = LIMITS(); let H = L[ui.mode];
    if (keyboard) { H = $('dialog').children.length ? L.half : Math.round(ui.tab === 'files' ? h - 6 : h * 0.62); s.style.bottom = Math.max(0, innerHeight - h - (vv?.offsetTop || 0)) + 'px'; } else s.style.bottom = '0px';
    s.style.height = H + 'px'; bottom = H + (keyboard ? innerHeight - h : 0);
    $('float').style.bottom = Math.min(bottom + 10, innerHeight - 170) + 'px'; $('float').style.visibility = bottom > innerHeight - 200 ? 'hidden' : '';
  } else { s.style.height = ''; s.style.bottom = '0px'; $('float').style.bottom = ''; $('float').style.visibility = ''; }
  const w = side ? s.offsetWidth : 0;
  view?.resize(innerWidth, innerHeight, { bottom: Math.min(bottom, innerHeight * 0.75), right: w, top: 60 });
  fitTerm();
}
function fitTerm() { const w = $('term').clientWidth || innerWidth - 16; $('term').style.setProperty('--tf', Math.min(22, Math.max(9, (w - 17) / 39 / 0.6)).toFixed(2) + 'px'); $('term').scrollTop = 1e6; }
function setMode(m) { ui.mode = m; ui.autoFull = false; layout(); }
function setTab(t, keep) {
  if (ui.tab === t && !keep && !wide()) setMode(ui.mode === 'peek' ? 'half' : 'peek'); else if (ui.mode === 'peek' && !keep) ui.mode = 'half';
  if (t !== 'files' && ui.autoFull && ui.mode === 'full') ui.mode = 'half';
  ui.tab = t;
  for (const b of $('tabs').children) { const on = b.dataset.t === t; b.classList.toggle('sel', on); b.setAttribute('aria-current', on ? 'page' : 'false'); $('p-' + b.dataset.t).hidden = !on; }
  layout(); refresh(true);
}
function gripSetup() {
  const g = $('grip'), s = $('sheet'); let st = null;
  g.addEventListener('pointerdown', (e) => { st = { y: e.clientY, h: s.offsetHeight, m: 0 }; g.setPointerCapture(e.pointerId); s.classList.add('drag'); });
  g.addEventListener('pointermove', (e) => { if (!st) return; st.m = st.y - e.clientY; s.style.height = Math.max(120, Math.min(innerHeight - 50, st.h + st.m)) + 'px'; });
  const up = () => { if (!st) return; s.classList.remove('drag'); const L = LIMITS(), H = st.h + st.m, order = ['peek', 'half', 'full']; if (Math.abs(st.m) < 6) setMode(ui.mode === 'half' ? 'full' : 'half'); else { const i = order.indexOf(ui.mode); let best = order.reduce((a, b) => (Math.abs(L[b] - H) < Math.abs(L[a] - H) ? b : a)); if (best === ui.mode && Math.abs(st.m) > 40) best = order[Math.max(0, Math.min(2, i + Math.sign(st.m)))]; setMode(best); } st = null; };
  g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
}

// ---------------------------------------------------------------- shell tab
let termV = -1, termC = null, backN = -1, histAt = -1, pendingRun = null;
const rowEl = (r, cur) => {
  const d = el('div'); let i = 0;
  while (i < r.ch.length) { let j = i; if (i === cur) j = i + 1; else while (j < r.ch.length && j !== cur && r.fg[j] === r.fg[i] && r.bg[j] === r.bg[i]) j++; const s = el('span', i === cur ? { cls: 'cur' } : {}, i === cur && r.ch[i] === ' ' ? '_' : r.ch.slice(i, j).join('')); s.style.color = PALETTE[r.fg[i]]; if (r.bg[i] !== 32768) s.style.background = PALETTE[r.bg[i]]; d.append(s); i = j; }
  return d;
};
function drawTerm() {
  const t = comp.term; if (termV === t.version && termC === t) return;
  const T = $('term'), stick = T.scrollTop + T.clientHeight > T.scrollHeight - 30 || termC !== t;
  if (backN !== t.back.length || termC !== t || t.back.length >= 300) { const bk = $('back'); if (termC !== t || t.back.length < backN || t.back.length >= 300) bk.replaceChildren(...t.back.map((r) => rowEl(r, -1))); else bk.append(...t.back.slice(backN).map((r) => rowEl(r, -1))); backN = t.back.length; }
  let end = Math.max(t.cy + 1, 1); t.rows.forEach((r, y) => { if (y >= end && (r.ch.some((c) => c !== ' ') || r.bg[0] !== 32768)) end = y + 1; });
  $('screen').replaceChildren(...t.rows.slice(0, end).map((r, y) => rowEl(r, t.blink && y === t.cy ? t.cx : -1)));
  termV = t.version; termC = t; if (stick) T.scrollTop = 1e6;
  const last = t.rows.slice(0, t.cy + 1).map((r) => r.ch.join('').trimEnd()).filter((s) => s && s !== '>').at(-1); $('out').textContent = comp.running || comp.lastErr ? last || '' : last || '';
}
function setInput(s) { const i = $('line'); i.value = s; if (!matchMedia('(pointer:coarse)').matches) { i.focus(); } drawChips(); }
function drawChips() {
  const v = $('line').value, box = $('chips'), mine = comp.fs.list('').filter((n) => comp.fs.isFile(n) && !n.startsWith('.')).map((n) => n.replace(/\.lua$/, ''));
  let list = [];
  if (!comp.alive) list = []; else if (comp.running && !comp.reading) list = []; else if (comp.running) list = [];
  else if (!v) list = [...(sim.stats.goals?.hello || !mine.includes('hello') ? [] : ['hello']), ...comp.history.slice(-2).reverse(), 'help', 'ls', ...mine, 'refuel all', 'inv', 'excavate 3', 'tunnel 8', 'turtle.forward()'];
  else {
    const last = v.split(/\s+/).at(-1), head = v.slice(0, v.length - last.length), first = !head.trim();
    const pool = first ? [...comp.history.slice().reverse(), ...mine, 'help', 'ls', 'cat', 'edit', 'rm', 'cp', 'mv', 'mkdir', 'clear', 'refuel', 'inv', 'excavate', 'tunnel', 'go', 'dance', 'label', 'reboot', 'lua', ...DOCS.slice(0, 5).flatMap(([, l]) => l.map(([s]) => s)), 'turtle.dropUp()', 'turtle.dropDown()', 'turtle.suckUp()', 'turtle.suckDown()'] : [...comp.fs.list(''), ...(v.startsWith('go ') ? ['forward', 'back', 'up', 'down', 'left', 'right'] : []), ...(v.startsWith('refuel') ? ['all'] : [])];
    list = pool.filter((p) => p.toLowerCase().startsWith((first ? v : last).toLowerCase()) && p !== v && p !== last).map((p) => (first ? p : head + p));
  }
  list = [...new Set(list)].slice(0, 14);
  const key = list.join('\n'); if (box.dataset.k === key) return; box.dataset.k = key;
  box.replaceChildren(...list.map((c) => el('button', { type: 'button', cls: !v && c === 'hello' && !sim.stats.goals?.hello ? 'first' : '', onclick: () => { sfx.tap(); if (/^(cat|edit|rm|cp|mv|mkdir|go|label|excavate|tunnel)$/.test(c)) { $('line').value = c + ' '; $('line').focus(); drawChips(); } else if (v) { $('line').value = c; $('line').focus(); drawChips(); } else submit(c); } }, c))); box.scrollLeft = 0;
}
function submit(s) { if (!comp.alive) return power(); if (!comp.reading) return; hideFix(); comp.submit(s); $('line').value = ''; histAt = -1; drawChips(); }
function power() { comp.boot(); toast(sel.label + ' is starting', ''); refresh(true); }
// run a command from anywhere: stops what is running first
function run(cmd) {
  hideFix(); editor?.setBad(0);
  if (!comp.alive) comp.boot();
  if (comp.running) { comp.terminate(); }
  pendingRun = { id: sel.id, cmd, t: performance.now() };
}
function hideFix() { $('fix').hidden = true; $('ferr').hidden = true; }
const quote = (p) => (/\s/.test(p) ? '"/' + p + '"' : p);

// ---------------------------------------------------------------- files tab
let editor = null, editTimer = 0, cwd = '';
const about = (s) => { const m = s.match(/^--\s*(.*)/); if (m) return m[1].replace(/^[\w.]+(\s*[<[][^:]*)?[:\s]\s*/, (x) => (/\.lua/.test(x) || /[<[]/.test(x) ? '' : x)); const n = s.split('\n').length; return n + (n === 1 ? ' line' : ' lines'); };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function drawFiles() {
  const fs = comp.fs, L = $('list'); if (cwd && !fs.isDir(cwd)) cwd = '';
  $('cwd').textContent = cwd ? cwd : sel.label + "'s programs";
  const rows = [], names = fs.list(cwd).filter((n) => n !== 'rom' && !n.startsWith('.'));
  const row = (p, name, ro) => {
    const src = fs.read(p);
    return el('div', { cls: 'file' }, el('button', { cls: 'open', onclick: () => openFile(p) }, el('b', {}, name), el('small', {}, cap(about(src)))),
      ro ? null : el('button', { cls: 'more', 'aria-label': 'More for ' + name, onclick: () => fileMenu(p) }, '⋯'), /\.lua$/.test(name) || !name.includes('.') ? el('button', { cls: 'run', style: 'margin-inline-end:7px', 'aria-label': 'Run ' + name, onclick: () => { run(quote(p)); setTab('shell', true); } }, 'Run') : null);
  };
  if (cwd) rows.push(el('div', { cls: 'file' }, el('button', { cls: 'open', onclick: () => { cwd = cwd.split('/').slice(0, -1).join('/'); drawFiles(); } }, el('b', {}, '..'), el('small', {}, 'Back'))));
  for (const n of names) { const p = cwd ? cwd + '/' + n : n; if (fs.isDir(p)) rows.push(el('div', { cls: 'file' }, el('button', { cls: 'open', onclick: () => { cwd = p; drawFiles(); } }, el('b', {}, n + '/'), el('small', {}, 'Folder')), el('button', { cls: 'more', 'aria-label': 'More for ' + n, onclick: () => fileMenu(p) }, '⋯'))); }
  for (const n of names) { const p = cwd ? cwd + '/' + n : n; if (fs.isFile(p)) rows.push(row(p, n)); }
  if (!names.length) rows.push(el('p', { cls: 'sub' }, 'Nothing here yet.'));
  if (!cwd) { rows.push(el('h3', { cls: 'sub' }, 'Built in, read only')); for (const n of ['excavate.lua', 'tunnel.lua', 'refuel.lua', 'go.lua', 'dance.lua', 'inv.lua']) { const r = row('rom/programs/' + n, n, true); r.querySelector('.run').onclick = null; const b = el('button', { cls: 'run', style: 'margin-inline-end:7px', onclick: () => { const need = { 'excavate.lua': 'excavate 3', 'tunnel.lua': 'tunnel 8', 'refuel.lua': 'refuel all', 'go.lua': 'go forward 3' }[n]; setTab('shell', true); if (need) { $('line').value = need; $('line').focus(); drawChips(); } else run(n.replace('.lua', '')); } }, 'Run'); r.querySelector('.run').replaceWith(b); rows.push(r); } }
  L.replaceChildren(...rows);
}
function fileMenu(p) {
  const fs = comp.fs, name = p.split('/').at(-1), dir = p.split('/').slice(0, -1).join('/'), at = (n) => (dir ? dir + '/' : '') + n;
  const attempt = (f) => { try { f(); drawFiles(); return true; } catch (e) { toast('That did not work', e.message, 'bad'); return false; } };
  dialog((d) => d.append(el('h2', {}, name), el('div', { cls: 'stackb' },
    el('button', { cls: 'key', onclick: () => ask('Rename', 'New name for ' + name, name, 'Rename', (v) => attempt(() => { if (v !== name) fs.move(p, at(v)); if (ui.path === p) ui.path = at(v); })) }, 'Rename'),
    el('button', { cls: 'key', onclick: () => { closeDialog(); attempt(() => { let i = 2, n; do n = at(name.replace(/(\.\w+)?$/, (x) => i + x)); while (fs.exists(n) && ++i); fs.copy(p, n); }); } }, 'Duplicate'),
    el('button', { cls: 'key danger', onclick: () => confirmBox('Delete ' + name + '?', 'This cannot be undone.', 'Delete', () => { if (ui.path === p) { clearTimeout(editTimer); editTimer = 0; ui.path = null; } attempt(() => fs.remove(p)); }) }, 'Delete'),
    el('button', { cls: 'key', onclick: closeDialog }, 'Cancel'))));
}
function newFile() {
  let n = 'program.lua', i = 2; while (comp.fs.exists((cwd ? cwd + '/' : '') + n)) n = 'program' + i++ + '.lua';
  ask('New program', 'Give it a name.', n, 'Create', (v) => {
    if (!v.includes('.')) v += '.lua'; const p = (cwd ? cwd + '/' : '') + v;
    if (comp.fs.exists(p)) { toast('That name is taken', '', 'bad'); return false; }
    try { comp.fs.write(p, '-- ' + v + '\n'); } catch (e) { toast('That did not work', e.message, 'bad'); return false; }
    setTimeout(() => { openFile(p); editor.view.dispatch({ selection: { anchor: editor.view.state.doc.length } }); editor.view.focus(); }, 0);
  });
}
function openFile(p, line) {
  flushEditor(); const ro = comp.fs.ro(p); let src = ''; try { src = comp.fs.read(p); } catch { if (ro) return; }
  ui.path = p; ui.pathT = sel.id; $('browse').hidden = true; $('edit').hidden = false; $('edit').classList.toggle('ro', ro); $('fname').textContent = p.split('/').at(-1); $('fstate').textContent = ro ? 'Read only' : 'Saved'; $('ferr').hidden = true;
  editor.load(src, ro); setTab('files', true); if (!wide() && ui.mode !== 'full' && !line) { setMode('full'); ui.autoFull = true; } if (line) editor.setBad(line); drawRun();
}
function closeFile() { flushEditor(); ui.path = null; $('edit').hidden = true; $('browse').hidden = false; if (ui.mode === 'full') setMode('half'); drawFiles(); }
function flushEditor() { if (!editTimer || !ui.path) return; clearTimeout(editTimer); editTimer = 0; const c = sim.computers.get(ui.pathT); if (!c) return; try { selfWrite = true; c.fs.write(ui.path, editor.text()); $('fstate').textContent = 'Saved'; bump('edited:' + ui.path); saveFiles(); } catch (e) { toast('Could not save', e.message, 'bad'); } finally { selfWrite = false; } }
let selfWrite = false;
function runEditor() { flushEditor(); if (comp.fs.ro(ui.path)) { setTab('shell', true); $('line').value = ui.path.split('/').at(-1).replace('.lua', '') + ' '; $('line').focus(); return; } run(quote('/' + ui.path)); document.activeElement?.blur(); if (!wide()) setMode('half'); }
const KEYS = [['undo', () => editor.undo()], ['redo', () => editor.redo()], ['tab', () => editor.insert('  ')], ['()', () => editor.insert('()', 1)], ['" "', () => editor.insert('""', 1)], ['=', () => editor.insert(' = ')], ['forward', 'turtle.forward()'], ['dig', 'turtle.dig()'], ['turnLeft', 'turtle.turnLeft()'], ['turnRight', 'turtle.turnRight()'], ['up', 'turtle.up()'], ['down', 'turtle.down()'], ['digUp', 'turtle.digUp()'], ['digDown', 'turtle.digDown()'], ['for', 'for i = 1, 5 do\n  \nend'], ['if', 'if turtle.detect() then\n  \nend'], ['while', 'while turtle.detect() do\n  \nend'], ['function', 'local function name()\n  \nend'], ['place', 'turtle.place()'], ['print', () => editor.insert('print("")', 2)], ['{ }', () => editor.insert('{}', 1)], ['[ ]', () => editor.insert('[]', 1)]];

// ---------------------------------------------------------------- drive tab
let rec = null, held = null;
const ARROW = { f: 'M7 2h2v2h2v2h2v2H9v6H7V8H3V6h2V4h2z', b: 'M7 14h2v-2h2v-2h2V8H9V2H7v6H3v2h2v2h2z', l: 'M3 6h6V4h4v9h-3V9H6v3H4v-2H2V8h1z', r: 'M13 6H7V4H3v9h3V9h4v3h2v-2h2V8h-1z', u: 'M7 1h2v2h2v2h2v2H3V5h2V3h2zM5 9h6v5H5z', d: 'M7 15h2v-2h2v-2h2V9H3v2h2v2h2zM5 2h6v5H5z', dig: 'M5 2h6v1h2v2h1v4h-2V6h-1V5h-1v2H9v2H8v2H7v2H6v2H3v-3h1v-1h1v-1h1V9h1V7h1V5H7V4H5z', put: 'M2 2h12v12H2zM7 4v3H4v2h3v3h2V9h3V7H9V4z' };
const svg = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); p.setAttribute('fill-rule', 'evenodd'); s.append(p); return s; };
function buildDrive() {
  const go = (label, op, dir, icon, style) => {
    const b = el('button', { cls: 'key', style, 'aria-label': label }, icon ? svg(ARROW[icon]) : null, label);
    const fire = () => {
      if (comp.running) { toast('A program is driving', 'Stop it first to take over.'); held = null; return; }
      const me = held; drive(op, dir, (ok) => { if (held === me && me && ok) fire(); });
    };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); held = b; b.setPointerCapture?.(e.pointerId); b.classList.add('on'); fire(); });
    const up = () => { held = null; b.classList.remove('on'); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(); } }); return b;
  };
  const moves = el('div', { cls: 'moves' }, go('Up', 'move', 'up', 'u'), go('Forward', 'move', 'forward', 'f'), go('Down', 'move', 'down', 'd'), go('Left', 'turnLeft', null, 'l'), el('span'), go('Right', 'turnRight', null, 'r'), el('span'), go('Back', 'move', 'back', 'b'), el('span'));
  const acts = el('div', { cls: 'acts' }, el('span', {}, 'Dig'), el('span', {}, 'Place'), go('Above', 'dig', 'up', 'dig'), go('Above', 'place', 'up', 'put'), go('Ahead', 'dig', 'forward', 'dig'), go('Ahead', 'place', 'forward', 'put'), go('Below', 'dig', 'down', 'dig'), go('Below', 'place', 'down', 'put'));
  $('driveIn').replaceChildren(el('div', { cls: 'pad' }, moves, acts), el('div', { cls: 'rec' }, el('p', { id: 'recT' }), el('button', { cls: 'run', id: 'recB', onclick: toggleRec })));
  drawRec();
}
const CALL = (op, dir) => 'turtle.' + (op === 'move' ? dir : op.startsWith('turn') ? op : op + (dir === 'up' ? 'Up' : dir === 'down' ? 'Down' : '')) + '()';
function drive(op, dir, cb) {
  const t = sel; if (t.queue.length > 1) return cb?.(false);
  t.lastCall = { op, dir, ok: null }; const call = t.lastCall; comp.where = null;
  sim.act(t, op, dir, undefined, (ok, err) => { call.ok = ok; call.err = err; if (ok && rec) { rec.push(CALL(op, dir)); drawRec(); } cb?.(ok); });
}
function drawRec() { const p = $('recT'), b = $('recB'); if (!p) return; p.textContent = rec ? rec.length + (rec.length === 1 ? ' step recorded' : ' steps recorded') : 'Record your moves and turn them into a program.'; b.className = rec ? 'stop' : 'run'; b.replaceChildren(...(rec ? ['Finish'] : [el('i'), 'Record'])); }
function toggleRec() {
  if (!rec) { rec = []; drawRec(); return; }
  const steps = rec; rec = null; drawRec(); if (!steps.length) return toast('Nothing recorded', 'Press Record, then drive the turtle.');
  const out = []; for (let i = 0; i < steps.length;) { let j = i; while (steps[j] === steps[i]) j++; const n = j - i; if (n > 2) out.push(`for i = 1, ${n} do ${steps[i]} end`); else for (let k = 0; k < n; k++) out.push(steps[i]); i = j; }
  let n = 'recorded.lua', i = 2; while (comp.fs.exists(n)) n = 'recorded' + i++ + '.lua';
  comp.fs.write(n, '-- ' + n + ': recorded with the Drive tab\n' + out.join('\n') + '\n'); toast('Saved as ' + n, 'Run it, or edit it like any program.', 'good'); openFile(n);
}

// ---------------------------------------------------------------- bag tab
let bagKey = '';
const KIT = [['coal', 64, 'coal'], ['torch', 16, 'torches'], ['cobblestone', 64, 'cobblestone'], ['oak_planks', 64, 'planks'], ['glass', 32, 'glass'], ['chest', 2, 'chests'], ['oak_sapling', 8, 'saplings']];
function drawBag(force) {
  const k = JSON.stringify([sel.id, sel.slots, sel.selected, sel.fuel >> 3]); if (k === bagKey && !force) return; bagKey = k;
  const s = sel.slots[sel.selected], it = s && ITEMS.get(s.name);
  const grid = el('div', { cls: 'grid' }, ...sel.slots.map((x, i) => el('button', { cls: 'slot' + (i === sel.selected ? ' sel' : ''), 'aria-label': 'Slot ' + (i + 1) + (x ? ', ' + x.count + ' ' + ITEMS.get(x.name).label : ', empty'), onclick: () => { sfx.tap(); sel.selected = i; sim.dirty = true; drawBag(); } }, ...(x ? [el('img', { src: iconURL(x.name), alt: '' }), x.count > 1 ? el('em', {}, x.count) : null] : []))));
  const side = el('div', { cls: 'bagside' }, el('div', {}, el('b', {}, it ? it.label : 'Empty slot'), it ? 'Slot ' + (sel.selected + 1) + ', ' + s.count + ' held' : 'Slot ' + (sel.selected + 1)),
    el('div', {}, el('b', {}, sel.fuel.toLocaleString('en')), 'moves of fuel left'),
    el('button', { cls: 'key', disabled: !it?.fuel, onclick: () => sim.act(sel, 'refuel', null, undefined, () => drawBag()) }, it?.fuel ? 'Burn for ' + it.fuel * s.count : 'Not a fuel'),
    el('button', { cls: 'key', disabled: !it, onclick: () => { sim.act(sel, 'drop', 'forward', undefined, () => drawBag()); } }, 'Drop in front'));
  $('bagIn').replaceChildren(el('div', { cls: 'bagtop' }, grid, side), el('h3', { cls: 'sub', style: 'margin:4px 0 0' }, 'Free supplies'), el('div', { cls: 'kit' }, ...KIT.map(([n, c, w]) => el('button', { cls: 'key', onclick: () => { sfx.place('wood'); const left = sim.give(sel, 'minecraft:' + n, c); if (left === c) toast('The bag is full', '', 'bad'); drawBag(); } }, el('img', { src: iconURL('minecraft:' + n), alt: '' }), c + ' ' + w))));
}

// ---------------------------------------------------------------- guide tab
function buildDocs() {
  const box = el('div'), q = el('input', { type: 'text', id: 'docq', placeholder: 'Search the guide', 'aria-label': 'Search the guide', autocapitalize: 'off', spellcheck: 'false' });
  const draw = () => {
    const f = q.value.toLowerCase(); box.replaceChildren();
    if (!f) box.append(el('p', { style: 'color:var(--dim);margin:10px 4px 0' }, 'A turtle runs Lua. Type any of these in the shell to try it, or put them in a program. Your world and programs are saved on this device.'));
    for (const [h, l] of DOCS) { const m = l.filter(([s, d]) => (s + d).toLowerCase().includes(f)); if (!m.length) continue; box.append(el('h3', { cls: 'sub' }, h), ...m.map(([s, d]) => el('div', { cls: 'doc' }, el('div', {}, el('code', {}, s), el('p', {}, d)), s.includes('\n') || /^local|parallel|\(t\)/.test(s) ? (ui.path && !comp.fs.ro(ui.path) ? el('button', { cls: 'key', onclick: () => { setTab('files', true); editor.statement(s); } }, 'Insert') : null) : el('button', { cls: 'key', onclick: () => { setTab('shell', true); $('line').value = s; drawChips(); $('line').focus(); } }, 'Try')))); }
    if (box.children.length === 0) box.append(el('p', { cls: 'sub' }, 'No match. Try dig, fuel or chest.'));
  };
  q.addEventListener('input', draw); $('docsIn').replaceChildren(q, box); draw(); buildDocs.draw = draw;
}

// ---------------------------------------------------------------- goals, stats
function bump(k, n = 1) { sim.stats[k] = (sim.stats[k] || 0) + n; sim.dirty = true; }
let runDug = {};
function checkGoals() {
  const s = sim.stats; s.goals ||= {};
  for (const g of GOALS) if (!s.goals[g.id] && reached(g, s)) { s.goals[g.id] = 1; const n = 'minecraft:' + g.gift[0]; sim.give(sel, n, g.gift[1]); sim.dirty = true; sfx.win(); toast('Goal: ' + g.title, 'Reward: ' + ITEMS.get(n).label.toLowerCase() + ' x' + g.gift[1], 'good'); drawGoalN(); }
}
function drawGoalN() { const n = Object.keys(sim.stats.goals || {}).length; $('goalN').textContent = n + '/' + GOALS.length; }
function goalsDialog() {
  const s = sim.stats, done = s.goals || {}; dialog((d) => d.append(el('h2', {}, 'Goals'), el('p', {}, 'Do them in any order. Each one pays in supplies.'), ...[...GOALS].sort((a, b) => !!done[a.id] - !!done[b.id]).map((g) => { const at = g.of ? Math.min(g.of, g.at(s)) : 0, bar = el('i'); bar.style.width = (g.of ? at / g.of * 100 : 0) + '%'; return el('div', { cls: 'goal' + (done[g.id] ? ' done' : '') }, el('div', { cls: 'box' }), el('b', {}, g.title), el('span', {}, g.text + (g.of && !done[g.id] ? ' ' + at + ' of ' + g.of + '.' : '')), g.of && !done[g.id] ? el('div', { cls: 'prog' }, bar) : null); }), el('div', { cls: 'foot' }, el('button', { cls: 'run', style: 'width:100%', onclick: closeDialog }, 'Back to work'))));
}
function onSim(type, e) {
  const mine = e.t === sel;
  if (type === 'action' && mine) { if (e.op === 'move') e.ok ? sfx.move() : sfx.bump(); else if (e.op.startsWith('turn')) sfx.turn(); }
  if (type === 'dig') { view.digFx(e); if (mine) { sfx.dig(e.block.sound); if (e.block.ore) sfx.ore(); } bump('dug'); const n = short(e.block.name); if (n.endsWith('_log')) bump('dig:log'); if (e.block.ore) bump('dig:' + n); if (sim.computers.get(e.t.id).running) { const r = (runDug[e.t.id] = (runDug[e.t.id] || 0) + 1); if (r > (sim.stats.bestRun || 0)) sim.stats.bestRun = r; } }
  if (type === 'place') { bump('placed'); if (mine) sfx.place(e.block.sound); }
  if (type === 'move') { if (e.t.y <= 40) sim.stats.deep40 = 1; if (e.t.y <= 5) sim.stats.deep5 = 1; }
  if (type === 'refuel' && e.n > 0) { bump('refuel'); const m = view.turtles.get(e.t); if (m) view.burst(m.x + 0.5, m.y + 1, m.z + 0.5, [[255, 160, 60], [255, 220, 120]], 10, { up: 1.5, g: 2 }); }
  if (type === 'store' && e.chest) bump('stored');
  if (type === 'radio' && sim.turtles.length > 1) bump('radio');
  if (type === 'start') { if (e.path !== 'lua') { const c = sim.computers.get(e.t.id); if (c.stack.length === 1) { runDug[e.t.id] = 0; c.lastErr = null; } bump('ran:' + e.path); if (!e.path.startsWith('rom/') && (!(e.path in SAMPLES) || c.fs.read(e.path) !== SAMPLES[e.path])) bump('own'); } }
  if (type === 'finish' && !e.ok && e.err && !/^Terminated/.test(e.err)) {
    const c = sim.computers.get(e.t.id); if (c.stack.length === 0) {
      c.lastErr = e.err; if (mine) { sfx.bad(); const m = e.err.match(/^(.+?):(\d+): ([\s\S]*)/); if (m && c.fs.isFile(m[1]) && !c.fs.ro(m[1])) { const [, f, ln, msg] = m;
        $('fix').replaceChildren('Line ' + ln + ' of ' + f.split('/').at(-1), el('button', { onclick: () => { hideFix(); openFile(f, +ln); showErr(+ln, msg); } }, 'Open in editor')); $('fix').hidden = false; if (ui.path === f && ui.tab === 'files') showErr(+ln, msg); } }
    }
  }
  if (type === 'edit' && mine) setTimeout(() => openFile(e.path), 0);
  if (type === 'label' || type === 'power' || type === 'reading') hudKey = '';
}
function showErr(ln, msg) { editor.setBad(ln); $('ferr').textContent = 'Line ' + ln + ': ' + msg; $('ferr').hidden = false; }

// ---------------------------------------------------------------- turtles menu, settings
function select(t) { flushEditor(); sel = t; comp = sim.computers.get(t.id); view.selected = t; view.cam.follow = true; if (rec) { rec = null; drawRec(); } hudKey = bagKey = ''; termC = null; backN = -1; hideFix(); if (ui.path && ui.pathT !== t.id) { if (comp.fs.isFile(ui.path)) openFile(ui.path); else { ui.path = null; $('edit').hidden = true; $('browse').hidden = false; } } $('chips').dataset.k = '-'; refresh(true); }
function deploy() {
  if (sim.turtles.length >= 6) return toast('Six is plenty', 'Remove a turtle to deploy another.');
  const w = sim.world; let spot = null;
  for (let r = 1; r < 8 && !spot; r++) for (let a = -r; a <= r && !spot; a++) for (let b = -r; b <= r && !spot; b++) { const x = sel.x + a, z = sel.z + b, y = w.top(x, z) + 1; if (Math.max(Math.abs(a), Math.abs(b)) === r && w.block(x, y, z).replace && !w.block(x, y, z).liquid && !sim.turtleAt(x, y, z)) spot = { x, y, z }; }
  if (!spot) return toast('No room nearby', 'Move somewhere more open.', 'bad');
  const id = Math.max(...sim.turtles.map((t) => t.id)) + 1, used = new Set(sim.turtles.map((t) => t.color)), slots = Array(16).fill(null); slots[0] = { name: 'minecraft:coal', count: 16 };
  const t = sim.addTurtle({ ...spot, id, label: ['Shelly', 'Digby', 'Pebble', 'Mossy', 'Tank', 'Clay'][id - 1] || 'Turtle ' + id, color: COLORS.find((c) => !used.has(c)) || COLORS[0], fuel: 1000, facing: sel.facing, slots }, { ...comp.fs.files });
  hookFiles(); if (w.block(t.x, t.y, t.z).shape === 'cross') w.set(t.x, t.y, t.z, 0); view.burst(t.x + 0.5, t.y + 0.5, t.z + 0.5, [[255, 255, 255], [143, 252, 255]], 24); sfx.win(); closeDialog(); select(t); toast(t.label + ' deployed', 'It carries a copy of your programs.', 'good'); filesDirty = true;
}
function turtlesDialog() {
  dialog((d) => d.append(el('h2', {}, 'Turtles'), el('div', { cls: 'stackb' }, ...sim.turtles.map((t) => { const i = el('i'); i.style.background = t.color; const c = sim.computers.get(t.id); return el('button', { cls: 'key tt' + (t === sel ? ' sel' : ''), onclick: () => { closeDialog(); select(t); } }, i, el('span', {}, el('b', {}, t.label), (c.running ? 'Running ' + c.running.split('/').at(-1) : 'Idle') + ', y ' + t.y + ', fuel ' + t.fuel)); })),
    el('div', { cls: 'row', style: 'margin-top:12px' }, el('button', { cls: 'key', onclick: () => ask('Rename', 'What should this turtle be called?', sel.label, 'Rename', (v) => { sel.label = v.slice(0, 20); sim.dirty = true; hudKey = ''; if (ui.tab === 'files') drawFiles(); }) }, 'Rename'), sim.turtles.length > 1 ? el('button', { cls: 'key', style: 'color:#ff9b8f', onclick: () => confirmBox('Remove ' + sel.label + '?', 'Its bag and its programs go with it.', 'Remove', () => { const t = sel; ui.path = null; $('edit').hidden = true; $('browse').hidden = false; clearTimeout(editTimer); editTimer = 0; select(sim.turtles.find((u) => u !== t)); sim.removeTurtle(t); filesDirty = true; }) }, 'Remove') : null, el('button', { cls: 'run', onclick: deploy }, 'Deploy another'))));
}
function menuDialog() {
  const sw = (label, on, f) => el('button', { cls: 'sw', role: 'switch', 'aria-checked': String(on), onclick: (e) => { const b = e.currentTarget, v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); f(v); saveUI(); } }, label, el('i'));
  dialog((d) => d.append(el('h2', {}, 'Settings'), sw('Sound', audio.on, (v) => (audio.on = v)), sw('Show the path travelled', ui.trail, (v) => { ui.trail = v; view.trail.line.visible = v; }), sw('Slice the ground open when mining', ui.cut, (v) => setCut(v)),
    el('div', { cls: 'stackb', style: 'margin:10px 0' }, el('button', { cls: 'key', onclick: backupDialog }, 'Back up or restore programs'), el('button', { cls: 'key', onclick: () => { let n = 0; for (const k in SAMPLES) if (!comp.fs.exists(k)) { comp.fs.write(k, SAMPLES[k]); n++; } closeDialog(); toast(n ? 'Sample programs restored' : 'All samples are already here'); drawFiles(); } }, 'Bring back the sample programs'), el('button', { cls: 'key danger', onclick: worldDialog }, 'Start a new world')),
    el('p', { style: 'font-size:14px' }, 'World seed ' + sim.world.seed + '. ' + (store.ok ? 'Everything is saved on this device.' : 'Saving is blocked in this browser, so back up your programs.') + ' Programs stop on refresh, except startup.lua, which runs again.'), el('button', { cls: 'run', style: 'width:100%', onclick: closeDialog }, 'Done')));
}
function backupDialog() {
  const text = JSON.stringify(comp.fs.files), t = el('textarea', { id: 'bk', 'aria-label': 'Backup text' }); t.value = text;
  dialog((d) => d.append(el('h2', {}, 'Back up programs'), el('p', {}, 'Copy this text somewhere safe. To restore, paste a backup over it.'), t, el('div', { cls: 'row' }, el('button', { cls: 'key', onclick: async () => { try { await navigator.clipboard.writeText(t.value); toast('Copied'); } catch { t.select(); toast('Select and copy the text by hand'); } } }, 'Copy'), el('button', { cls: 'key', onclick: () => { let o; try { o = JSON.parse(t.value); if (!o || typeof o !== 'object' || Array.isArray(o)) throw 0; } catch { return toast('That is not a backup', '', 'bad'); } let n = 0; for (const k in o) if (typeof o[k] === 'string') try { comp.fs.write(k, o[k]); n++; } catch { /* skip bad names */ } closeDialog(); if (ui.path && comp.fs.isFile(ui.path)) editor.load(comp.fs.read(ui.path), comp.fs.ro(ui.path)); drawFiles(); toast(n + ' programs restored', '', 'good'); } }, 'Restore'), el('button', { cls: 'run', onclick: closeDialog }, 'Close'))));
}
function worldDialog() {
  ask('New world', 'The current world, its turtles and goals are replaced. Your programs come along. Same seed, same world.', String(Math.floor(Math.random() * 1e6)), 'Start over', (v) => {
    flushEditor(); const seed = /^-?\d+$/.test(v) ? parseInt(v, 10) : [...v].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7), files = { ...comp.fs.files };
    for (const c of sim.computers.values()) c.off(); const sp = sim.speed; sim = newSim(seed, files); sim.speed = sp; begin(); view.attach(sim); select(sim.turtles[0]); view.cam.yaw = vista(); ui.mode = 'half'; setTab('shell', true); saveAll(); toast('A new world', 'Seed ' + seed, 'good');
  });
}
function setCut(v) { ui.cut = v; view.cutMode = v; $('layer').setAttribute('aria-pressed', String(v)); }

// ---------------------------------------------------------------- frame-by-frame interface
let hudKey = '', runKey = '';
function drawHud() {
  const t = sel, k = [t.id, t.label, t.x, t.y, t.z, t.facing, t.fuel] + ''; if (k !== hudKey) {
    hudKey = k; $('dot').style.background = t.color; $('name').textContent = t.label; $('pos').textContent = `x ${t.x}  y ${t.y}  z ${t.z}  ${FACING[t.facing]}`; $('fuelN').textContent = 'fuel ' + (t.fuel < 10000 ? t.fuel : Math.round(t.fuel / 1000) + 'k');
    $('fuel').firstChild.style.width = Math.min(100, Math.sqrt(t.fuel / 5000) * 100) + '%'; $('fuel').classList.toggle('low', t.fuel < 100);
  }
  const c = t.lastCall; if (c && c !== drawHud.c) { drawHud.c = c; drawHud.t = performance.now(); drawHud.ok = undefined; }
  if (c && c.ok !== drawHud.ok) { drawHud.ok = c.ok; const w = comp.where; $('call').replaceChildren(...(w && w.file !== '=lua' ? [el('s', {}, w.file.split('/').at(-1) + ':' + w.line + ' ')] : []), el('b', {}, CALL(c.op, c.dir)), ...(c.ok === false ? [el('i', {}, ' ' + (c.err || 'failed'))] : [])); drawHud.t = performance.now(); }
  $('call').classList.toggle('show', !!c && performance.now() - (drawHud.t || 0) < 1800);
}
function drawRun() {
  const r = comp.running, rd = comp.reading, k = [sel.id, r, !!rd, comp.alive, ui.path] + ''; if (k === runKey) return; runKey = k;
  const i = $('line'), want = rd && r; $('go').hidden = !!r && !rd; $('stop').hidden = !r; $('go').textContent = !comp.alive ? 'Start' : want ? 'Send' : 'Run'; $('stop').textContent = 'Stop';
  i.placeholder = !comp.alive ? 'The turtle is off' : want ? 'Type an answer' : r ? r.split('/').at(-1).replace('.lua', '') + ' is running' : 'Type a command'; i.type = 'text';
  $('runF').hidden = !!r; $('stopF').hidden = !r; if (ui.path && r !== '=') { const other = r && r !== ui.path; $('stopF').textContent = other ? 'Stop ' + r.split('/').at(-1).replace('.lua', '') : 'Stop'; $('fstate').textContent = other ? r.split('/').at(-1) + ' is running' : comp.fs.ro(ui.path) ? 'Read only' : 'Saved'; } if (!r) editor.setLive(0); drawChips();
}
function refresh(force) {
  if (!sel) return; drawHud(); drawRun(); drawTerm();
  if (ui.tab === 'bag') drawBag(force); if (force && ui.tab === 'files' && !ui.path) drawFiles(); if (force && ui.tab === 'docs') buildDocs.draw?.();
  if (ui.path && ui.pathT === sel.id && ui.tab === 'files') { const w = comp.running && comp.where; if (w && w.file === ui.path) editor.setLive(w.line); }
  $('center').hidden = view.cam.follow;
}
function onPick(p) {
  const box = $('pickinfo'); clearTimeout(onPick.t); if (!p) { box.hidden = true; view.pick(null); return; }
  if (p.turtle) { if (p.turtle !== sel) select(p.turtle); view.cam.follow = true; box.hidden = true; view.pick(null); return; }
  const { x, y, z, block: b } = p, kids = [], name = ITEMS.has(b.name) ? b.name : null; view.pick(p);
  if (name) kids.push(el('img', { src: iconURL(name), alt: '' }));
  const chest = b.chest && sim.world.chests.get(x + ',' + y + ',' + z)?.filter(Boolean);
  kids.push(el('div', {}, el('b', {}, b.label), el('code', {}, b.name), el('div', {}, `x ${x}  y ${y}  z ${z}`), b.chest ? el('div', {}, chest?.length ? chest.slice(0, 5).map((s) => s.count + ' ' + ITEMS.get(s.name).label.toLowerCase()).join(', ') + (chest.length > 5 ? ' and more' : '') : 'Empty') : null));
  box.replaceChildren(...kids); box.hidden = false; onPick.t = setTimeout(() => { box.hidden = true; view.pick(null); }, 5000);
}
function hookFiles() { for (const c of sim.computers.values()) c.onFile = (p) => { filesDirty = true; if (c === comp && ui.tab === 'files' && !ui.path) drawFiles.soon = true; if (c === comp && ui.path === p && !selfWrite && !editTimer && c.fs.isFile(p)) { editor.load(c.fs.read(p), false); } if (c === comp) $('chips').dataset.k = '-'; }; }
function begin() { sim.on(onSim); hookFiles(); runDug = {}; drawGoalN(); $('speed').textContent = sim.speed + 'x'; termC = null; }

const SPEEDS = [1, 2, 5, 10, 25, 100];
let last = 0, saveT = 0, slowT = 0;
function step(dt, now) {
  sim.advance(dt);
  if (pendingRun) { const c = sim.computers.get(pendingRun.id); if (!c || performance.now() - pendingRun.t > 8000) pendingRun = null; else if (c.reading && !c.running) { const p = pendingRun; pendingRun = null; c.submit(p.cmd); } else if (c.running && performance.now() - pendingRun.t > 400) c.terminate(); }
  view.frame(dt, now); refresh();
  slowT += dt; if (slowT > 0.3) { slowT = 0; checkGoals(); if (drawFiles.soon) { drawFiles.soon = false; drawFiles(); } }
  saveT += dt; if (saveT > 0.6 && filesDirty) saveFiles(); if (saveT > 2.5) { saveT = 0; if (sim.dirty || sim.world.dirty) saveWorld(); saveUI(); }
}
function loop(ms) { requestAnimationFrame(loop); if (window.__pause) return; const dt = Math.min(0.1, (ms - last) / 1000 || 0.016); last = ms; try { step(dt, ms / 1000); } catch (e) { if (!loop.bad) { loop.bad = true; console.error(e); toast('Something went wrong', String(e.message || e), 'bad'); } } }

// ---------------------------------------------------------------- start
// Open on the turtle's face, three-quarter view, from whichever side is clearest.
function vista() {
  const front = Math.atan2(DX[sel.facing], DZ[sel.facing]), w = sim.world; let best = front + 0.6, bs = 1e9;
  for (const o of [0.6, -0.6, 0.8, -0.8, 1, -1, 1.25, -1.25]) {
    const a = front + o; let s = Math.abs(o) * 2;
    for (let d = -14; d < 13; d++) for (const side of [-2, 0, 2]) { // camera side is +, background is -
      const x = Math.round(sel.x + Math.sin(a) * d + Math.cos(a) * side), z = Math.round(sel.z + Math.cos(a) * d - Math.sin(a) * side);
      for (const k of [1, 3, 5]) if (w.block(x, sel.y + k, z).opaque) s += d > 0 ? 1.5 : d > -9 ? 1 : 0.1;
    }
    if (s < bs) { bs = s; best = a; }
  }
  return best;
}
function start() {
  const files = parse(store.get(':files')), world = parse(store.get(':world')), u = parse(store.get(':ui'));
  if (world && files) try { sim = Sim.load(world, files); if (!sim.turtles.length) sim = null; } catch (e) { console.error(e); sim = null; }
  const fresh = !sim; if (fresh) sim = newSim(Math.floor(Math.random() * 1e6), files ? Object.values(files)[0] : null);
  if (u) { ui = { ...ui, ...u, path: null }; audio.on = u.sound !== false; }
  view = new View($('view'), sim); view.onPick = onPick; view.onTouch = () => { unlock(); if (document.activeElement?.blur && document.activeElement !== document.body) document.activeElement.blur(); };
  if (u?.cam) Object.assign(view.cam, u.cam); view.trail.line.visible = ui.trail;
  editor = new Editor($('code'), () => { $('fstate').textContent = 'Editing'; $('ferr').hidden = true; editor.setBadSoon = 0; clearTimeout(editTimer); editTimer = setTimeout(flushEditor, 500); });
  buildDrive(); buildDocs(); begin(); setCut(ui.cut);
  $('keys').append(...KEYS.map(([n, f]) => el('button', { cls: typeof f === 'string' ? 'w' : '', onpointerdown: (e) => e.preventDefault(), onclick: () => { sfx.tap(); if (typeof f === 'string') editor.statement(f); else f(); } }, n)));
  $('cmd').addEventListener('submit', (e) => { e.preventDefault(); unlock(); if (!comp.alive) return power(); submit($('line').value); });
  $('line').addEventListener('input', drawChips);
  $('line').addEventListener('keydown', (e) => {
    if (comp.running && !comp.reading) { const code = { Enter: 257, Backspace: 259, ArrowUp: 265, ArrowDown: 264, ArrowLeft: 263, ArrowRight: 262, Tab: 258, ' ': 32 }[e.key] || (e.key.length === 1 ? e.key.toUpperCase().charCodeAt(0) : 0); if ((e.ctrlKey || e.metaKey) && e.key === 'c') { comp.terminate(); return; } if (code) comp.event('key', code, e.repeat); if (e.key.length === 1) comp.event('char', e.key); e.preventDefault(); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); recall(e.key === 'ArrowUp' ? 1 : -1); } if (e.key === 'Tab') { const b = $('chips').firstChild; if ($('line').value && b) { e.preventDefault(); $('line').value = b.textContent; drawChips(); } }
  });
  const recall = (d) => { const h = comp.history; histAt = Math.max(-1, Math.min(h.length - 1, histAt + d)); $('line').value = histAt < 0 ? '' : h[h.length - 1 - histAt]; drawChips(); };
  $('hist').addEventListener('click', () => { sfx.tap(); recall(1); });
  $('stop').addEventListener('click', () => comp.terminate()); $('stopF').addEventListener('click', () => comp.terminate()); $('runF').addEventListener('click', runEditor);
  $('newF').addEventListener('click', newFile); $('backF').addEventListener('click', closeFile);
  for (const b of $('tabs').children) b.addEventListener('click', () => { unlock(); sfx.tap(); setTab(b.dataset.t); });
  $('who').addEventListener('click', turtlesDialog); $('goalsB').addEventListener('click', goalsDialog); $('menuB').addEventListener('click', menuDialog);
  $('center').addEventListener('click', () => { view.cam.follow = true; }); $('layer').addEventListener('click', () => { setCut(!ui.cut); toast(ui.cut ? 'Cutaway on' : 'Cutaway off', ui.cut ? 'Below ground you see the layer the turtle is in.' : 'You see the land as it is.'); });
  $('speed').addEventListener('click', () => { sfx.tap(); sim.speed = SPEEDS[(SPEEDS.indexOf(sim.speed) + 1) % SPEEDS.length]; $('speed').textContent = sim.speed + 'x'; sim.dirty = true; });
  $('veil').addEventListener('click', (e) => { if (e.target === $('veil')) closeDialog(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDialog(); if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); flushEditor(); } if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && ui.path) { e.preventDefault(); runEditor(); } });
  addEventListener('resize', layout); visualViewport?.addEventListener('resize', layout); visualViewport?.addEventListener('scroll', layout); addEventListener('focusin', () => setTimeout(layout, 60)); addEventListener('focusout', () => setTimeout(layout, 60));
  addEventListener('pagehide', saveAll); document.addEventListener('visibilitychange', () => { if (document.hidden) saveAll(); });
  gripSetup(); select(sim.turtles.find((t) => t.id === u?.sel) || sim.turtles[0]);
  view.snap = true; if (!u?.cam) view.cam.yaw = vista(); setTab(ui.tab, true);
  if (u?.path && comp.fs.isFile(u.path)) { const m = ui.mode; const tab = ui.tab; openFile(u.path); ui.mode = m; setTab(tab, true); }
  if (fresh) saveAll();
  document.fonts?.ready.then(fitTerm);
  window.__game = { get sim() { return sim; }, get sel() { return sel; }, get comp() { return comp; }, view, ui, step, run, setTab, setMode, openFile, editor, saveAll, layout };
  requestAnimationFrame((t) => { last = t; loop(t); setTimeout(() => { $('loading').classList.add('gone'); setTimeout(() => $('loading').remove(), 600); if (fresh) toast('Meet Shelly', 'Tap hello in the row above the command line to run your first program.'); }, 350); });
}
try { start(); } catch (e) { console.error(e); $('loadmsg').textContent = /webgl/i.test(String(e)) ? 'This browser has WebGL turned off, which the 3D world needs.' : 'The game could not start: ' + (e.message || e); }
void BLOCKS; void B;
