// Endless voxel world: seeded generation plus saved player changes.
import { AIR, CAVE, B, BLOCKS, OPAQUE } from './blocks.js';
import { fbm2, noise2, noise3, rng, hash } from './noise.js';

export const H = 112, SEA = 62, CS = 16;
const ck = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
export const idx = (x, y, z) => (x & 15) | ((z & 15) << 4) | (y << 8);
export const pk = (x, y, z) => x + ',' + y + ',' + z;

export class World {
  constructor(seed) {
    this.seed = seed | 0;
    this.chunks = new Map();
    this.mods = new Map();      // chunk key -> Map(index -> id)
    this.chests = new Map();    // "x,y,z" -> 27 slots
    this.torches = new Map();   // "x,y,z" -> [x,y,z]
    this.frontier = new Map();  // edges of opened caves still in the dark
    this.onChange = () => {};
    this.dirty = false;
    this.last = null; this.lastK = NaN;
  }

  column(x, z) {
    const s = this.seed;
    const cont = fbm2(x / 150, z / 150, s + 11, 3);
    const hills = fbm2(x / 46, z / 46, s + 23, 4);
    const ridge = 1 - Math.abs(fbm2(x / 110, z / 110, s + 37, 3));
    const m = Math.max(0, cont - 0.05) * Math.max(0, ridge - 0.62) * 170;
    let h = 66 + cont * 9 + hills * 6 + m;
    if (h > 63 && h < 69) h = 63 + (h - 63) * 0.75; // broad flats near the shore
    const dry = fbm2(x / 190 + 40, z / 190, s + 51, 3);
    return { h: Math.min(H - 14, Math.floor(h)), dry, wood: fbm2(x / 60, z / 60 + 90, s + 61, 2) };
  }
  surfaceAt(x, z) { return this.column(x, z).h; }

  chunk(cx, cz) {
    const k = ck(cx, cz);
    if (k === this.lastK) return this.last;
    let c = this.chunks.get(k);
    if (!c) {
      c = this.generate(cx, cz);
      const m = this.mods.get(k);
      if (m) for (const [i, id] of m) c.data[i] = id;
      this.computeTops(c);
      this.chunks.set(k, c);
      if (this.chunks.size > 700) this.evict(cx, cz);
    }
    this.lastK = k; this.last = c;
    return c;
  }
  evict(cx, cz) {
    for (const [k, c] of this.chunks) {
      if (Math.max(Math.abs(c.cx - cx), Math.abs(c.cz - cz)) > 12) this.chunks.delete(k);
    }
  }
  get(x, y, z) {
    if (y < 0) return B.bedrock;
    if (y >= H) return AIR;
    return this.chunk(x >> 4, z >> 4).data[idx(x, y, z)];
  }
  block(x, y, z) { return BLOCKS[this.get(x, y, z)]; }

  set(x, y, z, id, quiet) {
    if (y < 0 || y >= H) return;
    const c = this.chunk(x >> 4, z >> 4), i = idx(x, y, z), old = c.data[i];
    if (old === id) return;
    c.data[i] = id;
    const k = ck(c.cx, c.cz);
    let m = this.mods.get(k);
    if (!m) this.mods.set(k, (m = new Map()));
    m.set(i, id);
    this.dirty = true;
    const col = (x & 15) | ((z & 15) << 4);
    if (OPAQUE[id] && !BLOCKS[id].leaves) { if (y > c.tops[col]) c.tops[col] = y; }
    else if (y === c.tops[col]) { let t = y - 1; while (t > 0 && !topper(c.data[idx(x, t, z)])) t--; c.tops[col] = t; }
    const p = pk(x, y, z);
    let lit = false;
    if (id === B.torch) { this.torches.set(p, [x, y, z]); lit = true; } else if (old === B.torch) { this.torches.delete(p); lit = true; }
    this.onChange(x, y, z, old, id, quiet, lit);
  }
  top(x, z) { return this.chunk(x >> 4, z >> 4).tops[(x & 15) | ((z & 15) << 4)]; }
  computeTops(c) {
    c.tops = new Uint8Array(256);
    for (let col = 0; col < 256; col++) { let y = H - 1; while (y > 0 && !topper(c.data[col | (y << 8)])) y--; c.tops[col] = y; }
  }

  generate(cx, cz) {
    const d = new Uint8Array(256 * H), s = this.seed, bx = cx * 16, bz = cz * 16;
    const r = rng(Math.imul(cx, 341873128) ^ Math.imul(cz, 132897987) ^ s);
    const cols = [];
    let maxH = 0;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const c = this.column(bx + x, bz + z); cols.push(c); if (c.h > maxH) maxH = c.h;
    }
    // caves: two noise sheets on a 4-block lattice, tunnels where both are near zero
    const LY = Math.ceil(maxH / 4) + 2, lat = (f, sd) => {
      const a = new Float32Array(25 * LY);
      for (let y = 0; y < LY; y++) for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++)
        a[x + z * 5 + y * 25] = noise3((bx + x * 4) / f, (y * 4) / (f * 0.62), (bz + z * 4) / f, sd);
      return a;
    };
    const n1 = lat(21, s + 71), n2 = lat(21, s + 83), n3 = lat(34, s + 97);
    const tri = (a, x, y, z) => {
      const X = x >> 2, Y = y >> 2, Z = z >> 2, u = (x & 3) / 4, v = (y & 3) / 4, w = (z & 3) / 4, i = X + Z * 5 + Y * 25;
      const l = (p) => a[p] + (a[p + 1] - a[p]) * u, q = (p) => l(p) + (l(p + 5) - l(p)) * w;
      return q(i) + (q(i + 25) - q(i)) * v;
    };
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const { h, dry } = cols[x + z * 16], wx = bx + x, wz = bz + z, col = x | (z << 4);
      const desert = dry > 0.3, beach = h <= SEA + 1, snowy = h > 84 + noise2(wx / 9, wz / 9, s) * 3, rocky = h > 77 + noise2(wx / 7, wz / 7, s + 5) * 4;
      const soil = 3 + Math.floor(hash(wx, 3, wz, s) * 2);
      const slate = 17 + Math.round(noise2(wx / 6, wz / 6, s + 9) * 2);
      for (let y = 0; y <= h; y++) {
        let id = y < slate ? B.deepslate : B.stone;
        if (y === 0 || (y < 4 && hash(wx, y, wz, s) < 0.6 - y * 0.15)) id = B.bedrock;
        else if (y > h - soil) {
          if (snowy) id = y === h ? B.snow_block : B.stone;
          else if (rocky) id = B.stone;
          else if (desert || beach) id = y > h - 3 ? B.sand : B.sandstone;
          else id = y === h ? B.grass_block : B.dirt;
        }
        if (id !== B.bedrock && y < h - 8 && y > 3) {
          const a = tri(n1, x, y, z), b = tri(n2, x, y, z), c = tri(n3, x, y, z);
          if (Math.abs(a) + Math.abs(b) < 0.105 || (c > 0.6 && y < 40)) id = y <= 9 ? B.lava : CAVE;
        }
        d[col | (y << 8)] = id;
      }
      for (let y = h + 1; y <= SEA; y++) d[col | (y << 8)] = B.water;
    }
    // pockets of other rock, then ores
    const vein = (id, tries, lo, hi, size, soft) => {
      for (let t = 0; t < tries; t++) {
        let x = r() * 16, y = lo + r() * (hi - lo), z = r() * 16;
        const n = size * (0.5 + r() * 0.8), rad = soft ? 2.6 : 0.95;
        for (let k = 0; k < n; k++) {
          const R = Math.ceil(rad);
          for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) {
            if (a * a + b * b + c * c > rad * rad) continue;
            const X = Math.floor(x + a), Y = Math.floor(y + b), Z = Math.floor(z + c);
            if (X < 0 || X > 15 || Z < 0 || Z > 15 || Y < 1 || Y >= H) continue;
            const i = X | (Z << 4) | (Y << 8), was = d[i];
            if (was === B.stone || was === B.deepslate || (!soft && was >= B.granite && was <= B.andesite)) if (soft || r() < 0.55) d[i] = id;
          }
          x += (r() - 0.5) * (soft ? 4 : 1.7); y += (r() - 0.5) * (soft ? 2.5 : 1.4); z += (r() - 0.5) * (soft ? 4 : 1.7);
        }
      }
    };
    vein(B.granite, 2, 18, 74, 3, true); vein(B.diorite, 2, 18, 74, 3, true); vein(B.andesite, 2, 18, 74, 3, true);
    vein(B.dirt, 1, 22, 64, 2, true); vein(B.gravel, 1, 12, 64, 2, true);
    vein(B.coal_ore, 30, 14, 88, 7); vein(B.iron_ore, 34, 5, 66, 4.6); vein(B.copper_ore, 18, 20, 66, 5);
    vein(B.gold_ore, 9, 4, 32, 3.2); vein(B.redstone_ore, 10, 3, 20, 3.6); vein(B.lapis_ore, 4, 6, 32, 3.2); vein(B.diamond_ore, 4, 3, 17, 2.8);

    // trees and small plants, kept inside the chunk so neighbours never disagree
    const top = (x, z) => cols[x + z * 16].h;
    const at = (x, y, z) => d[x | (z << 4) | (y << 8)];
    const tries = 9;
    for (let t = 0; t < tries; t++) {
      const x = 2 + Math.floor(r() * 12), z = 2 + Math.floor(r() * 12), roll = r(), kind = r(), tall = Math.floor(r() * 3), c = cols[x + z * 16];
      if (at(x, c.h, z) === B.sand && c.dry > 0.3 && c.h > SEA + 1 && roll < 0.16) {
        for (let i = 1; i <= 2 + (tall > 1); i++) d[x | (z << 4) | ((c.h + i) << 8)] = B.cactus;
        continue;
      }
      if (at(x, c.h, z) !== B.grass_block || roll > 0.16 + Math.max(0, c.wood + 0.12) * 1.5) continue;
      let near = false;
      for (let a = -2; a <= 2 && !near; a++) for (let b = -2; b <= 2; b++) { const l = at(x + a, Math.min(H - 1, top(x + a, z + b) + 2), z + b); if (l === B.oak_log || l === B.birch_log) near = true; }
      if (near) continue;
      treeCells(kind < 0.3 ? 2 : 1, 4 + tall, (dx, dy, dz, id, soft) => {
        const i = (x + dx) | ((z + dz) << 4) | ((c.h + 1 + dy) << 8);
        if (!soft || d[i] === AIR) d[i] = id;
      }, r);
      d[x | (z << 4) | (c.h << 8)] = B.dirt;
    }
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const h = top(x, z), i = x | (z << 4) | ((h + 1) << 8), g = d[x | (z << 4) | (h << 8)], q = r();
      if (d[i] !== AIR) continue;
      if (g === B.grass_block) {
        const patch = noise2((bx + x) / 7, (bz + z) / 7, s + 121);
        if (q < 0.1 + patch * 0.09) d[i] = B.short_grass;
        else if (patch > 0.42 && q > 0.86) d[i] = [B.poppy, B.dandelion, B.cornflower][Math.floor(hash(bx >> 3, 1, bz >> 3, s) * 3)];
      } else if (g === B.sand && cols[x + z * 16].dry > 0.3 && h > SEA + 1 && q < 0.008) d[i] = B.dead_bush;
    }
    return { cx, cz, data: d };
  }

  // Turns unexplored cave air into real air, up to a radius, as a turtle breaks in or walks on.
  reveal(x, y, z, R = 13) {
    const start = [];
    for (const [a, b, c] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
      if (this.get(x + a, y + b, z + c) === CAVE) start.push([x + a, y + b, z + c]);
    for (const [k, p] of this.frontier)
      if (Math.abs(p[0] - x) < 8 && Math.abs(p[1] - y) < 8 && Math.abs(p[2] - z) < 8) { this.frontier.delete(k); if (this.get(...p) === CAVE) start.push(p); }
    if (!start.length) return 0;
    let n = 0;
    while (start.length) {
      const [a, b, c] = start.pop();
      if (this.get(a, b, c) !== CAVE) continue;
      if ((a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2 > R * R) { this.frontier.set(pk(a, b, c), [a, b, c]); continue; }
      this.set(a, b, c, AIR, true); n++;
      start.push([a + 1, b, c], [a - 1, b, c], [a, b + 1, c], [a, b - 1, c], [a, b, c + 1], [a, b, c - 1]);
    }
    return n;
  }

  findSpawn() {
    let best = null, bs = -1e9;
    for (let i = 0; i < 500; i++) {
      const a = i * 2.4, d = Math.sqrt(i) * 9, x = Math.round(Math.cos(a) * d), z = Math.round(Math.sin(a) * d), c = this.column(x, z);
      if (c.h < SEA + 2 || c.h > 74 || c.dry > 0.2) continue;
      let v = 0, sea = 0, hill = 0;
      for (let k = 0; k < 8; k++) {
        const X = Math.cos(k * 0.785), Z = Math.sin(k * 0.785);
        v += Math.abs(this.surfaceAt(Math.round(x + X * 4), Math.round(z + Z * 4)) - c.h);
        const f = this.surfaceAt(Math.round(x + X * 20), Math.round(z + Z * 20));
        if (f < SEA) sea++; if (f > c.h + 7) hill++;
      }
      const score = -v * 2 + Math.min(sea, 3) * 3 + Math.min(hill, 3) * 3 - Math.abs(c.wood + 0.12) * 14 - d / 80;
      if (score > bs) { bs = score; best = [x, z]; }
    }
    const [x, z] = best || [0, 0];
    const clear = (X, y, Z) => { for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (let k = 2; k < 7; k++) if (this.block(X + a, y + k, Z + b).opaque) return false; return true; };
    for (let i = 0; i < 140; i++) { // step into a clearing
      const X = x + Math.round(Math.cos(i) * i * 0.15), Z = z + Math.round(Math.sin(i) * i * 0.15), y = this.surfaceAt(X, Z);
      if (this.get(X, y, Z) === B.grass_block && clear(X, y, Z)) return { x: X, y: y + 1, z: Z };
    }
    return { x, y: this.top(x, z) + 1, z };
  }

  save() {
    const mods = {};
    for (const [k, m] of this.mods) {
      const bytes = [];
      let prev = 0;
      for (const i of [...m.keys()].sort((a, b) => a - b)) {
        let v = i - prev; prev = i;
        while (v > 127) { bytes.push((v & 127) | 128); v >>= 7; }
        bytes.push(v, m.get(i));
      }
      let s = '';
      for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.slice(i, i + 4096));
      mods[k] = btoa(s);
    }
    return { seed: this.seed, mods, chests: [...this.chests], frontier: [...this.frontier.values()] };
  }
  static load(o) {
    const w = new World(o.seed);
    for (const k in o.mods) {
      const s = atob(o.mods[k]), m = new Map(), cx = Math.floor(+k / 65536) - 32768, cz = (+k % 65536) - 32768;
      let p = 0, i = 0;
      while (i < s.length) {
        let v = 0, sh = 0, b;
        do { b = s.charCodeAt(i++); v |= (b & 127) << sh; sh += 7; } while (b & 128);
        p += v; const id = s.charCodeAt(i++); m.set(p, id);
        if (id === B.torch) { const x = cx * 16 + (p & 15), y = p >> 8, z = cz * 16 + ((p >> 4) & 15); w.torches.set(pk(x, y, z), [x, y, z]); }
      }
      w.mods.set(+k, m);
    }
    w.chests = new Map(o.chests);
    for (const p of o.frontier || []) w.frontier.set(pk(...p), p);
    return w;
  }
}
const topper = (id) => OPAQUE[id] && !BLOCKS[id].leaves;

export function treeCells(kind, height, put, r) {
  const log = kind === 2 ? B.birch_log : B.oak_log, leaf = kind === 2 ? B.birch_leaves : B.oak_leaves;
  for (let y = height - 3; y <= height; y++) {
    const R = y >= height - 1 ? 1 : 2;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      if (Math.abs(a) === R && Math.abs(b) === R && (y === height || r() < 0.55)) continue;
      put(a, y, b, leaf, true);
    }
  }
  for (let y = 0; y < height; y++) put(0, y, 0, log, false);
}
