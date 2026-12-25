// One turtle's computer: a Lua VM (Fengari) driven by events, the way CraftOS works.
import { lua, lauxlib, lualib, to_luastring, to_jsstring } from 'fengari';
import { Term } from './term.js';
import { FileSystem, combine } from './fsys.js';
import { BLOCKS, ITEMS } from './blocks.js';
import { pk } from './world.js';
import BIOS from './lua/bios.lua';
import { ROM } from './rom.js';

const S = to_luastring;
class Tbl { constructor(p) { this.pairs = p; } }
const js = (v) => to_jsstring(v, undefined, undefined, true);

function push(L, v) {
  if (v === undefined || v === null) lua.lua_pushnil(L);
  else if (typeof v === 'boolean') lua.lua_pushboolean(L, v);
  else if (typeof v === 'number') lua.lua_pushnumber(L, v);
  else if (typeof v === 'string') lua.lua_pushstring(L, S(v));
  else if (v instanceof Tbl) { lua.lua_newtable(L); for (const [k, x] of v.pairs) { push(L, k); push(L, x); lua.lua_rawset(L, -3); } }
  else if (Array.isArray(v)) { lua.lua_newtable(L); v.forEach((x, i) => { if (x != null) { push(L, x); lua.lua_rawseti(L, -2, i + 1); } }); }
  else { lua.lua_newtable(L); for (const k in v) { push(L, k); push(L, v[k]); lua.lua_rawset(L, -3); } }
}
function pull(L, i, depth = 0) {
  switch (lua.lua_type(L, i)) {
    case lua.LUA_TBOOLEAN: return lua.lua_toboolean(L, i);
    case lua.LUA_TNUMBER: return lua.lua_tonumber(L, i);
    case lua.LUA_TSTRING: return js(lua.lua_tostring(L, i));
    case lua.LUA_TTABLE: {
      if (depth > 8) return undefined;
      const a = lua.lua_absindex(L, i), out = [];
      lauxlib.luaL_checkstack(L, 4, null);
      lua.lua_pushnil(L);
      while (lua.lua_next(L, a)) { const v = pull(L, -1, depth + 1), k = pull(L, -2, depth + 1); if (k !== undefined && v !== undefined) out.push([k, v]); lua.lua_pop(L, 1); }
      return new Tbl(out);
    }
    default: return undefined;
  }
}

export class Computer {
  constructor(turtle, sim, files) {
    this.t = turtle; this.sim = sim; this.term = new Term();
    this.fs = new FileSystem(files, ROM, (p) => { sim.dirty = true; this.onFile?.(p); });
    this.history = []; this.timers = new Map(); this.running = null; this.where = null; this.reading = null;
    this.boot();
  }

  boot() {
    this.queue = [['boot']]; this.filter = null; this.preempted = false; this.killed = false; this.alive = true; this.reading = null; this.running = null; this.stack = [];
    for (const e of this.timers.values()) this.sim.cancel(e);
    this.timers.clear(); this.timerId = 0; this.t0 = this.sim.time; this.gen = (this.gen || 0) + 1;
    this.term.reset();
    const L = (this.L = lauxlib.luaL_newstate());
    for (const [n, f] of [['_G', lualib.luaopen_base], ['string', lualib.luaopen_string], ['table', lualib.luaopen_table], ['math', lualib.luaopen_math], ['coroutine', lualib.luaopen_coroutine], ['debug', lualib.luaopen_debug], ['utf8', lualib.luaopen_utf8]]) {
      lauxlib.luaL_requiref(L, S(n), f, 1); lua.lua_pop(L, 1);
    }
    lua.lua_newtable(L);
    const api = this.natives();
    for (const k in api) { this.fn(L, api[k]); lua.lua_setfield(L, -2, S(k)); }
    lua.lua_setglobal(L, S('_host'));
    this.co = lua.lua_newthread(L);
    lua.lua_sethook(this.co, (l) => this.hook(l), lua.LUA_MASKCOUNT, 1500);
    if (lauxlib.luaL_loadbuffer(this.co, S(BIOS), null, S('@bios')) !== lua.LUA_OK) throw new Error(js(lua.lua_tostring(this.co, -1)));
  }
  fn(L, f) {
    lua.lua_pushcfunction(L, (l) => {
      const n = lua.lua_gettop(l), args = [];
      for (let i = 1; i <= n; i++) args.push(pull(l, i));
      let r, err;
      try { this.curL = l; r = f(...args); } catch (e) { if (!(e instanceof Error)) throw e; err = e; }
      if (err) { lua.lua_pushstring(l, S(err.message)); return lua.lua_error(l); }
      if (r === undefined) return 0;
      if (!Array.isArray(r)) r = [r];
      lauxlib.luaL_checkstack(l, r.length + 2, null);
      for (const v of r) push(l, v);
      return r.length;
    });
  }
  hook(l) {
    if (this.killed) { this.killed = false; return lauxlib.luaL_error(l, S('Terminated')); }
    const now = performance.now();
    if (now < this.deadline) return;
    if (l === this.co && lua.lua_isyieldable(l)) { this.preempted = true; lua.lua_yield(l, 0); return; }
    if (now > this.deadline + 4000) return lauxlib.luaL_error(l, S('Too long without yielding'));
  }

  event(...e) { if (this.alive && this.queue.length < 256) this.queue.push(e); }
  terminate() { if (!this.alive) return; if (this.preempted) this.killed = true; else this.queue.unshift(['terminate']); }
  submit(line) { // the player pressed Enter in the input box
    if (!this.reading) return;
    if (line.trim() && !this.reading.mask && this.history.at(-1) !== line) { this.history.push(line); if (this.history.length > 60) this.history.shift(); }
    this.event('host_line', line);
  }

  pump() {
    if (!this.alive || this.yielded) return;
    this.deadline = performance.now() + 6;
    for (let guard = 0; guard < 400; guard++) {
      let n = 0;
      if (!this.preempted) {
        const e = this.queue.shift();
        if (!e) return;
        if (this.filter && e[0] !== this.filter && e[0] !== 'terminate') continue;
        for (const v of e) push(this.co, v);
        n = e.length;
      }
      this.preempted = false;
      const st = lua.lua_resume(this.co, this.L, n);
      if (this.want) return this.power();
      if (st === lua.LUA_YIELD) {
        if (this.preempted) { this.yielded = true; return; }
        this.filter = lua.lua_gettop(this.co) > 0 ? pull(this.co, 1) : null;
        lua.lua_settop(this.co, 0);
        if (performance.now() > this.deadline) { this.yielded = true; return; }
      } else {
        const msg = st === lua.LUA_OK ? 'Shell exited' : js(lauxlib.luaL_tolstring(this.co, -1));
        this.crash = msg; this.want = 'crash'; return this.power();
      }
    }
  }
  power() {
    const w = this.want; this.want = null; this.running = null; this.where = null; this.reading = null;
    if (w === 'reboot') this.boot();
    else {
      this.alive = false; this.term.fg = w === 'crash' ? 16384 : 16;
      this.term.cx = 0; this.term.cy = Math.min(this.term.cy + 1, this.term.h - 1);
      this.term.write(w === 'crash' ? this.crash : 'Turtle is off.');
    }
    this.sim.emit('power', { t: this.t });
  }
  off() { this.alive = false; }
  line(l) { // which line of the player's program made this call?
    const ar = new lua.lua_Debug();
    for (let i = 1; i < 14 && lua.lua_getstack(l, i, ar); i++) {
      lua.lua_getinfo(l, S('Sl'), ar);
      const src = js(ar.source);
      if (src[0] === '@' && src !== '@bios' && ar.currentline > 0) return { file: src.slice(1), line: ar.currentline };
    }
    return null;
  }

  natives() {
    const { t, sim, fs, term } = this, me = this;
    const col = (c) => { if (!c || c < 1 || c > 32768 || Math.log2(c) % 1) throw new Error('Colour out of range'); return c; };
    const act = (op, dir, arg) => {
      const id = (me.actId = (me.actId || 0) + 1), gen = me.gen, w = me.line(me.curL);
      me.where = w; t.lastCall = { op, dir, arg, ok: null };
      const call = t.lastCall;
      sim.act(t, op, dir, arg, (ok, err) => { call.ok = ok; call.err = err; if (gen === me.gen) me.event('turtle_response', id, ok, err); });
      return id;
    };
    const slot = (n) => { if (typeof n !== 'number' || n < 1 || n >= 17) throw new Error('Slot number ' + n + ' out of range'); return Math.floor(n) - 1; };
    const info = (s) => (s ? { name: s.name, count: s.count } : null);
    const inv = (side) => { const d = { front: 'forward', top: 'up', bottom: 'down' }[side]; if (!d) return null; const [x, y, z] = sim.target(t, d); return sim.world.block(x, y, z).chest ? sim.chest(x, y, z) : null; };
    return {
      // screen
      write: (s) => { term.write(String(s ?? '')); }, blit: (s, f, b) => { if (s.length !== f.length || s.length !== b.length) throw new Error('Arguments must be the same length'); term.blit(s, f, b); },
      clear: () => { term.clear(); }, clearLine: () => { term.clearLine(); },
      getCursorPos: () => [term.cx + 1, term.cy + 1], setCursorPos: (x, y) => { term.cx = Math.floor(x) - 1; term.cy = Math.floor(y) - 1; term.version++; },
      setCursorBlink: (b) => { term.blink = !!b; }, getCursorBlink: () => term.blink, getSize: () => [term.w, term.h], scroll: (n) => { term.scroll(n); },
      setTextColor: (c) => { term.fg = col(c); }, setBackgroundColor: (c) => { term.bg = col(c); }, getTextColor: () => term.fg, getBackgroundColor: () => term.bg,
      reading: (on, mask, hint) => { me.reading = on ? { mask, hint } : null; sim.emit('reading', { t }); },
      // files
      exists: (p) => fs.exists(p), isDir: (p) => fs.isDir(p), list: (p) => [fs.list(p)], read: (p) => fs.read(p), save: (p, s) => { fs.write(p, s); },
      makeDir: (p) => { fs.makeDir(p); }, delete: (p) => { fs.remove(p); }, copy: (a, b) => { fs.copy(a, b); }, move: (a, b) => { fs.move(a, b); },
      combine: (...a) => combine(...a.map(String)), isReadOnly: (p) => fs.ro(p), used: () => fs.used(),
      openEditor: (p) => { sim.emit('edit', { t, path: p }); },
      // time and power
      clock: () => sim.time - me.t0, now: () => sim.time, epoch: () => Date.now(),
      startTimer: (s) => { const id = ++me.timerId; me.timers.set(id, sim.after(Math.max(0.05, s || 0), () => { me.timers.delete(id); me.event('timer', id); })); return id; },
      cancelTimer: (id) => { const e = me.timers.get(id); if (e) { sim.cancel(e); me.timers.delete(id); } },
      isNew: () => !sim.stats['ran:hello.lua'], power: (w) => { me.want = w; }, id: () => t.id, getLabel: () => t.label, setLabel: (s) => { t.label = String(s || 'Turtle').slice(0, 20); sim.dirty = true; sim.emit('label', { t }); },
      queue: (...a) => { me.event(...a); },
      begin: (p) => { me.stack.push(p); me.running = p; sim.emit('start', { t, path: p }); },
      finish: (p, ok, err) => { me.stack.pop(); me.running = me.stack.at(-1) || null; if (!me.running) me.where = null; sim.emit('finish', { t, path: p, ok, err }); },
      // turtle
      act,
      inspect: (dir) => { const b = sim.look(t, dir); return b.shape === 'none' || b.id === 1 ? [false, 'No block to inspect'] : [true, sim.detail(b)]; },
      detect: (dir) => sim.look(t, dir).solid,
      compare: (dir) => { const b = sim.look(t, dir), s = t.slots[t.selected]; return s ? b.name === s.name || (b.drop && 'minecraft:' + b.drop[0] === s.name) || false : b.shape === 'none'; },
      select: (n) => { t.selected = slot(n); sim.dirty = true; return true; }, getSelectedSlot: () => t.selected + 1,
      getItemCount: (n) => t.slots[n == null ? t.selected : slot(n)]?.count || 0,
      getItemSpace: (n) => { const s = t.slots[n == null ? t.selected : slot(n)]; return s ? ITEMS.get(s.name).max - s.count : 64; },
      getItemDetail: (n) => info(t.slots[n == null ? t.selected : slot(n)]),
      compareTo: (n) => (t.slots[slot(n)]?.name || '') === (t.slots[t.selected]?.name || ''),
      transferTo: (n, c) => sim.transfer(t, slot(n), c), getFuelLevel: () => t.fuel, position: () => [t.x, t.y, t.z],
      label: (name) => (ITEMS.get(name) || {}).label,
      // peripherals and radio
      chestAt: (s) => !!inv(s), chestList: (s) => { const c = inv(s); if (!c) throw new Error('No chest on ' + s); return [new Tbl(c.map((v, i) => [i + 1, info(v)]).filter((p) => p[1]))]; },
      radio: (to, msg, proto) => { let n = 0; for (const c of sim.computers.values()) if (c !== me && (to == null || to === c.t.id)) { c.event('rednet_message', t.id, msg, proto); n++; } sim.emit('radio', { t }); return n > 0 || to == null; },
    };
  }
}
export { BLOCKS, pk };
