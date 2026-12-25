// Turtles, items and simulated time. No rendering and no DOM in here, so tests can run it headless.
import { AIR, CAVE, B, BLOCKS, ITEMS, byName, dropsOf, DX, DZ, FACING } from './blocks.js';
import { H, pk, treeCells, World } from './world.js';
import { Computer } from './computer.js';

export const FUEL_LIMIT = 100000;
const COST = { forward: 0.4, back: 0.4, up: 0.4, down: 0.4, turnLeft: 0.4, turnRight: 0.4, dig: 0.4, place: 0.4, drop: 0.25, suck: 0.25, attack: 0.4, refuel: 0.1 };
export const COLORS = ['#ff8a3d', '#2fc4b2', '#f2607d', '#9a7bff', '#ffd23f', '#5aa9ff'];

export class Turtle {
  constructor(o) {
    Object.assign(this, { id: 1, label: 'Turtle', color: COLORS[0], x: 0, y: 64, z: 0, facing: 0, fuel: 1000, slots: Array(16).fill(null), selected: 0, moved: 0, dug: 0 }, o);
    this.queue = []; this.busy = false; this.anim = null; this.lastCall = null;
  }
  save() {
    const { id, label, color, x, y, z, facing, fuel, slots, selected, moved, dug } = this;
    return { id, label, color, x, y, z, facing, fuel, slots, selected, moved, dug };
  }
}

export class Sim {
  constructor(world) {
    this.world = world; this.time = 0; this.speed = 2;
    this.turtles = []; this.computers = new Map(); this.items = []; this.ticks = [];
    this.stats = {}; this.listeners = []; this.nextItem = 1; this.dirty = false;
    world.onChange = (...a) => this.changed(...a);
    this.onBlock = () => {};
  }
  on(f) { this.listeners.push(f); }
  emit(type, data = {}) { for (const f of this.listeners) f(type, data); }

  // ---- time ----
  after(dt, fn) {
    const e = { t: this.time + dt, fn, n: (this.seq = (this.seq || 0) + 1) };
    let lo = 0, hi = this.ticks.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.ticks[m].t <= e.t) lo = m + 1; else hi = m; }
    this.ticks.splice(lo, 0, e);
    return e;
  }
  cancel(e) { const i = this.ticks.indexOf(e); if (i >= 0) this.ticks.splice(i, 1); }
  advance(dt, budget = 12) {
    const target = this.time + dt * this.speed, end = performance.now() + budget;
    for (const c of this.computers.values()) c.yielded = false;
    for (;;) {
      for (const c of this.computers.values()) c.pump();
      const n = this.ticks[0];
      if (!n || n.t > target) { this.time = target; return; }
      if (performance.now() > end) { this.time = Math.max(this.time, Math.min(target, n.t)); return; }
      this.ticks.shift(); this.time = Math.max(this.time, n.t); n.fn();
    }
  }

  // ---- world reactions ----
  changed(x, y, z, old, id, quiet, lit) {
    this.dirty = true;
    this.onBlock(x, y, z, old, id, quiet, lit);
    if (quiet) return;
    this.after(0.1, () => this.settle(x, y, z));
    this.after(0.1, () => this.settle(x, y + 1, z));
    if (BLOCKS[id].sapling) this.after(60 + Math.random() * 60, () => this.grow(x, y, z));
    const up = this.world.block(x, y + 1, z);
    if (!BLOCKS[id].opaque && up.shape === 'cross') this.after(0.1, () => this.pop(x, y + 1, z));
  }
  pop(x, y, z) { // plants and torches need something to stand on
    const b = this.world.block(x, y, z);
    if (b.shape !== 'cross' || this.world.block(x, y - 1, z).opaque) return;
    this.world.set(x, y, z, AIR);
    const d = dropsOf(b); if (d) this.spawnItem(x, y, z, ...d);
  }
  settle(x, y, z) {
    const w = this.world;
    if (y < 1 || !w.block(x, y, z).gravity) return;
    const under = w.block(x, y - 1, z);
    if (!under.replace || this.turtleAt(x, y - 1, z)) return;
    const id = w.get(x, y, z);
    w.set(x, y, z, AIR); w.set(x, y - 1, z, id);
  }
  grow(x, y, z) {
    const w = this.world, k = w.block(x, y, z).sapling;
    if (!k) return;
    if (this.turtleAt(x, y + 1, z)) return this.after(10, () => this.grow(x, y, z));
    treeCells(k, 4 + Math.floor(Math.random() * 3), (a, b, c, id, soft) => {
      const cur = w.block(x + a, y + b, z + c);
      if (!this.turtleAt(x + a, y + b, z + c) && (cur.replace || (a === 0 && c === 0 && b === 0) || (!soft && cur.leaves))) w.set(x + a, y + b, z + c, id, true);
    }, Math.random);
    this.emit('grow', { x, y, z });
  }
  spawnItem(x, y, z, name, count) {
    const it = { id: this.nextItem++, x, y, z, name, count, dx: Math.random() * 0.4 - 0.2, dz: Math.random() * 0.4 - 0.2 };
    let g = y; while (g > 0 && this.world.block(x, g - 1, z).replace && !this.world.block(x, g - 1, z).liquid) g--;
    it.y = g;
    const mate = this.items.find((i) => i.x === x && i.y === g && i.z === z && i.name === name && i.count + count <= ITEMS.get(name).max);
    if (mate) mate.count += count;
    else { this.items.push(it); if (this.items.length > 300) this.items.shift(); }
    this.dirty = true;
  }
  turtleAt(x, y, z) { return this.turtles.find((t) => t.x === x && t.y === y && t.z === z); }

  // ---- turtles ----
  addTurtle(o, files) {
    const t = new Turtle(o);
    this.turtles.push(t);
    const c = new Computer(t, this, files);
    this.computers.set(t.id, c);
    return t;
  }
  removeTurtle(t) {
    this.computers.get(t.id)?.off(); this.computers.delete(t.id);
    this.turtles.splice(this.turtles.indexOf(t), 1);
    t.gone = true; this.dirty = true;
  }
  target(t, dir) {
    if (dir === 'up') return [t.x, t.y + 1, t.z];
    if (dir === 'down') return [t.x, t.y - 1, t.z];
    const s = dir === 'back' ? -1 : 1;
    return [t.x + DX[t.facing] * s, t.y, t.z + DZ[t.facing] * s];
  }
  look(t, dir) {
    const [x, y, z] = this.target(t, dir);
    this.world.reveal(x, y, z);
    if (this.turtleAt(x, y, z)) return { name: 'computercraft:turtle_normal', state: {}, tags: {}, turtle: true, solid: true, id: -1 };
    return this.world.block(x, y, z);
  }
  // op = verb, dir = forward|up|down|back. cb(ok, err)
  act(t, op, dir, arg, cb) { t.queue.push({ op, dir, arg, cb }); if (!t.busy) this.next(t); }
  next(t) {
    const j = t.queue.shift();
    if (!j || t.gone) { t.busy = false; return; }
    t.busy = true;
    const from = { x: t.x, y: t.y, z: t.z, f: t.facing };
    let [ok, err] = this['do_' + j.op](t, j.dir, j.arg);
    const base = COST[j.op === 'move' ? j.dir : j.op] ?? 0.05;
    const dur = ok ? base : Math.min(base, 0.2);
    t.anim = { op: j.op, dir: j.dir, ok, from, t0: this.time, dur };
    this.dirty = true;
    this.emit('action', { t, op: j.op, dir: j.dir, ok, err });
    this.after(dur, () => { t.busy = false; j.cb(ok, err); if (!t.busy) this.next(t); });
  }
  do_move(t, dir) {
    const [x, y, z] = this.target(t, dir), w = this.world;
    if (y < 0) return [false, 'Too low to move'];
    if (y >= H - 1) return [false, 'Too high to move'];
    w.reveal(x, y, z);
    const b = w.block(x, y, z);
    if (this.turtleAt(x, y, z) || !b.replace) return [false, 'Movement obstructed'];
    if (t.fuel < 1) return [false, 'Out of fuel'];
    if (b.shape === 'cross') w.set(x, y, z, AIR);
    const old = [t.x, t.y, t.z];
    t.x = x; t.y = y; t.z = z; t.fuel--; t.moved++;
    this.after(0.1, () => this.settle(old[0], old[1] + 1, old[2]));
    w.reveal(x, y, z);
    this.emit('move', { t });
    return [true];
  }
  do_turnLeft(t) { t.facing = (t.facing + 3) & 3; return [true]; }
  do_turnRight(t) { t.facing = (t.facing + 1) & 3; return [true]; }
  do_dig(t, dir) {
    const [x, y, z] = this.target(t, dir), w = this.world;
    w.reveal(x, y, z);
    if (this.turtleAt(x, y, z)) return [false, 'Cannot break protected block'];
    const b = w.block(x, y, z);
    if (b.shape === 'none' || b.id === CAVE || b.liquid) return [false, 'Nothing to dig here'];
    if (b.unbreakable) return [false, 'Unbreakable block detected'];
    const got = [], k = pk(x, y, z);
    if (b.chest && w.chests.has(k)) { got.push(...w.chests.get(k).filter(Boolean).map((s) => [s.name, s.count])); w.chests.delete(k); }
    const d = dropsOf(b); if (d) got.unshift(d);
    w.set(x, y, z, AIR);
    w.reveal(x, y, z);
    for (const [n, c] of got) { const left = this.give(t, n, c); if (left) this.spawnItem(x, y, z, n, left); }
    t.dug++;
    this.emit('dig', { t, x, y, z, block: b });
    return [true];
  }
  do_place(t, dir) {
    const s = t.slots[t.selected];
    if (!s) return [false, 'No items to place'];
    const id = ITEMS.get(s.name)?.block;
    if (id === undefined) return [false, 'Cannot place item here'];
    const [x, y, z] = this.target(t, dir), w = this.world, b = BLOCKS[id];
    if (y < 1 || y >= H) return [false, 'Cannot place block here'];
    if (!w.block(x, y, z).replace || this.turtleAt(x, y, z)) return [false, 'Cannot place block here'];
    const under = w.block(x, y - 1, z);
    if (b.shape === 'cross' && !under.opaque) return [false, 'Cannot place block here'];
    if (b.sapling && under.id !== B.grass_block && under.id !== B.dirt) return [false, 'Cannot place block here'];
    if (b.chest) w.chests.set(pk(x, y, z), Array(27).fill(null));
    w.set(x, y, z, id);
    this.take(t, t.selected, 1);
    this.emit('place', { t, x, y, z, block: b });
    return [true];
  }
  do_attack() { return [false, 'Nothing to attack here']; }
  do_drop(t, dir, n = 64) {
    const s = t.slots[t.selected];
    if (!s) return [false, 'No items to drop'];
    n = Math.min(n, s.count); if (n < 1) return [true];
    let [x, y, z] = this.target(t, dir); const w = this.world, name = s.name;
    const box = w.block(x, y, z).chest && this.chest(x, y, z), mate = this.turtleAt(x, y, z);
    if (box || mate) {
      const left = this.insert(box || mate.slots, name, n);
      if (left === n) return [false, 'No space for items'];
      this.take(t, t.selected, n - left);
      this.emit('store', { t, name, count: n - left, chest: !!box });
      return [true];
    }
    if (!w.block(x, y, z).replace) [x, y, z] = [t.x, t.y, t.z];
    this.take(t, t.selected, n); this.spawnItem(x, y, z, name, n);
    return [true];
  }
  do_suck(t, dir, n = 64) {
    const [x, y, z] = this.target(t, dir), w = this.world;
    const box = w.block(x, y, z).chest && this.chest(x, y, z);
    if (box) {
      const i = box.findIndex(Boolean);
      if (i < 0) return [false, 'No items to take'];
      const s = box[i], c = Math.min(n, s.count), left = this.give(t, s.name, c);
      if (left === c) return [false, 'No space for items'];
      s.count -= c - left; if (!s.count) box[i] = null;
      return [true];
    }
    const it = this.items.find((i) => i.x === x && i.y === y && i.z === z) || (w.block(x, y, z).replace && this.items.find((i) => i.x === t.x && i.y === t.y && i.z === t.z));
    if (!it) return [false, 'No items to take'];
    const c = Math.min(n, it.count), left = this.give(t, it.name, c);
    if (left === c) return [false, 'No space for items'];
    it.count -= c - left; if (!it.count) this.items.splice(this.items.indexOf(it), 1);
    return [true];
  }
  do_refuel(t, dir, n = 64) {
    const s = t.slots[t.selected];
    if (!s) return [false, 'No items to combust'];
    const f = ITEMS.get(s.name).fuel;
    if (!f) return [false, 'Items not combustible'];
    if (n < 1) return [true];
    n = Math.min(n, s.count, Math.ceil((FUEL_LIMIT - t.fuel) / f));
    if (n > 0) { t.fuel = Math.min(FUEL_LIMIT, t.fuel + n * f); this.take(t, t.selected, n); }
    this.emit('refuel', { t, n });
    return [true];
  }

  // ---- inventory ----
  chest(x, y, z) { const k = pk(x, y, z); let c = this.world.chests.get(k); if (!c) this.world.chests.set(k, (c = Array(27).fill(null))); return c; }
  insert(slots, name, n, first = 0) {
    const max = ITEMS.get(name).max, L = slots.length;
    for (const pass of [0, 1]) for (let k = 0; k < L && n > 0; k++) {
      const i = (first + k) % L, s = slots[i];
      if (pass === 0 ? s && s.name === name && s.count < max : !s) {
        const c = Math.min(n, max - (s ? s.count : 0));
        if (s) s.count += c; else slots[i] = { name, count: c };
        n -= c;
      }
    }
    this.dirty = true;
    return n;
  }
  give(t, name, n) { return this.insert(t.slots, name, n, t.selected); }
  take(t, i, n) { const s = t.slots[i]; s.count -= n; if (s.count <= 0) t.slots[i] = null; this.dirty = true; }
  transfer(t, to, n = 64) {
    const s = t.slots[t.selected], d = t.slots[to];
    if (!s) return false;
    if (to === t.selected) return true;
    if (d && d.name !== s.name) return false;
    n = Math.min(n, s.count, ITEMS.get(s.name).max - (d ? d.count : 0));
    if (n <= 0) return false;
    const name = s.name; this.take(t, t.selected, n);
    if (d) d.count += n; else t.slots[to] = { name, count: n };
    return true;
  }
  detail(b) {
    const o = { name: b.name, state: {}, tags: b.tags || {} };
    return o;
  }
  facingName(t) { return FACING[t.facing]; }

  // ---- saving ----
  save() {
    return {
      v: 1, time: this.time, speed: this.speed, world: this.world.save(), stats: this.stats, items: this.items,
      turtles: this.turtles.map((t) => t.save()),
    };
  }
  static load(o, files) {
    const s = new Sim(World.load(o.world));
    s.time = o.time || 0; s.speed = o.speed || 2; s.stats = o.stats || {}; s.items = o.items || [];
    s.nextItem = 1 + s.items.reduce((m, i) => Math.max(m, i.id), 0);
    for (const t of o.turtles) s.addTurtle(t, files[t.id]);
    return s;
  }
}
export { byName };
