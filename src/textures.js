// Every texture is painted here, pixel by pixel, from small recipes. No image files.
import { BLOCKS, ITEMS } from './blocks.js';
import { rng } from './noise.js';

const N = 16;
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f, c[3]];

class Tile {
  constructor(seed) { this.p = new Uint8ClampedArray(N * N * 4); this.r = rng(seed * 7919 + 13); }
  set(x, y, c) { x = ((x % N) + N) % N; y = ((y % N) + N) % N; if (typeof c === 'string') c = hex(c); this.p.set(c, (y * N + x) * 4); }
  get(x, y) { x = ((x % N) + N) % N; y = ((y % N) + N) % N; return [...this.p.slice((y * N + x) * 4, (y * N + x) * 4 + 4)]; }
  mul(x, y, f) { this.set(x, y, shade(this.get(x, y), f)); }
  fill(c) { for (let i = 0; i < 256; i++) this.set(i & 15, i >> 4, c); return this; }
  // smooth-ish mottling from a palette, dark to light
  mottle(cols, scale = 4, grain = 0.35) {
    const g = Math.ceil(N / scale), lat = Array.from({ length: g * g }, () => this.r());
    const at = (x, y) => lat[(x % g) + (y % g) * g];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = x / scale, Y = y / scale, xi = Math.floor(X), yi = Math.floor(Y), u = X - xi, v = Y - yi;
      const n = (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
      const t = n * (1 - grain) + this.r() * grain;
      this.set(x, y, cols[Math.min(cols.length - 1, Math.max(0, Math.floor((t - 0.12) / 0.76 * cols.length)))]);
    }
    return this;
  }
  specks(c, n) { for (let i = 0; i < n; i++) this.set(Math.floor(this.r() * N), Math.floor(this.r() * N), c); return this; }
  art(rows, map, ox = 0, oy = 0) { rows.forEach((row, y) => [...row].forEach((ch, x) => { if (map[ch]) this.set(x + ox, y + oy, map[ch]); })); return this; }
}

const STONE = ['#7c7a82', '#84828a', '#8b8991', '#929097'], SLATE = ['#494756', '#514f5f', '#595768', '#615f70'], DIRT = ['#7a5a42', '#86654b', '#927055', '#9d7b5f'];
const GEM = [[4, 3], [5, 3], [4, 4], [5, 4], [6, 4], [10, 2], [11, 2], [11, 3], [12, 3], [2, 9], [3, 9], [3, 10], [4, 10], [9, 8], [10, 8], [9, 9], [10, 9], [11, 9], [10, 10], [6, 13], [7, 13], [7, 12], [13, 13], [13, 12], [12, 13]];
const oreTile = (t, [dark, mid, light], base = STONE) => {
  t.mottle(base);
  const has = new Set(GEM.map(([x, y]) => x + ',' + y));
  for (const [x, y] of GEM) for (const [a, b] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (!has.has(x + a + ',' + (y + b))) t.mul(x + a, y + b, a + b > 0 ? 0.72 : 0.88);
  for (const [x, y] of GEM) t.set(x, y, !has.has(x + ',' + (y - 1)) ? light : !has.has(x + ',' + (y + 1)) ? dark : mid);
};
const bricks = (t, cols, line, h, w) => {
  t.mottle(cols, 4, 0.5);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const row = Math.floor(y / h), ox = (x + (row % 2) * (w / 2)) % w;
    if (y % h === h - 1 || ox === w - 1) t.set(x, y, line); else if (y % h === 0 || ox === 0) t.mul(x, y, 1.13);
  }
};
const cobble = (t, cols, line) => {
  const pts = Array.from({ length: 9 }, (_, i) => [(i % 3) * 5.33 + t.r() * 3.4, Math.floor(i / 3) * 5.33 + t.r() * 3.4, Math.floor(t.r() * cols.length)]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let a = 99, b = 99, k = 0, hy = 0;
    for (const p of pts) for (const ox of [-16, 0, 16]) for (const oy of [-16, 0, 16]) { const d = Math.hypot(p[0] + ox - x, (p[1] + oy - y) * 1.15); if (d < a) { b = a; a = d; k = p[2]; hy = p[1] + oy - y; } else if (d < b) b = d; }
    if (b - a < 1) t.set(x, y, line); else t.set(x, y, shade(hex(cols[k]), (hy > 1 ? 1.12 : hy < -1 ? 0.9 : 1) * (0.96 + t.r() * 0.08)));
  }
};
const bark = (t, cols, gap) => { for (let x = 0; x < N; x++) { let c = Math.floor(t.r() * cols.length); for (let y = 0; y < N; y++) { if (t.r() < 0.16) c = Math.floor(t.r() * cols.length); t.set(x, y, cols[c]); } if (gap && x % 4 === 3) for (let y = 0; y < N; y++) if (t.r() < 0.8) t.mul(x, y, 0.72); } };
const rings = (t, wood, dark, rim) => { t.fill(wood); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const d = Math.round(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))); if (d === 8) t.set(x, y, rim); else if (d % 3 === 1) t.set(x, y, dark); if (d < 8) t.mul(x, y, 0.95 + t.r() * 0.1); } };
const foliage = (t, cols) => { t.mottle(cols, 3, 0.75); for (let i = 0; i < 26; i++) { const x = Math.floor(t.r() * 16), y = Math.floor(t.r() * 16); t.set(x, y, cols[0]); t.set(x + 1, y, shade(hex(cols[0]), 0.9)); t.set(x, y - 1, cols.at(-1)); } };
const flower = (t, petals, stem = '#4c8a34') => { t.art(['.s..', '.s..', '.s..', '.sg.', 'gs..', '.s..', '.s..', '.s..'], { s: stem, g: '#5fa341' }, 6, 8); t.art(petals[0], petals[1], 5, 4); };

const RECIPES = {
  black: (t) => t.fill('#1d1730'),
  grass_top: (t) => t.mottle(['#77a950', '#80b257', '#8abb5f', '#94c468'], 5, 0.5),
  grass_side: (t) => { t.mottle(DIRT, 4, 0.6).specks('#a88768', 8).specks('#6b4e39', 10); for (let x = 0; x < N; x++) { const d = 3 + Math.floor(t.r() * 2.6); for (let y = 0; y < d; y++) t.set(x, y, ['#94c468', '#8abb5f', '#80b257', '#77a950'][Math.min(3, y)]); t.mul(x, d, 0.72); } },
  dirt: (t) => t.mottle(DIRT, 4, 0.6).specks('#a88768', 8).specks('#6b4e39', 12),
  stone: (t) => { t.mottle(STONE, 5, 0.3); for (let i = 0; i < 5; i++) { const x = Math.floor(t.r() * 16), y = Math.floor(t.r() * 16), l = 2 + t.r() * 3; for (let k = 0; k < l; k++) t.mul(x + k, y, 0.93); } },
  cobble: (t) => cobble(t, ['#7f8088', '#8c8d95', '#74757c', '#96979e'], '#53545b'),
  sand: (t) => t.mottle(['#dcc88f', '#e4d199', '#ead9a4', '#efe0b0'], 5, 0.6).specks('#cdb67c', 12),
  gravel: (t) => cobble(t, ['#827c7b', '#968f8c', '#6f6a6b', '#a39c97', '#7b6d66'], '#5d5859'),
  sandstone: (t) => { t.mottle(['#d9c388', '#e0cc93', '#e7d59e'], 5, 0.4); for (const y of [3, 9, 14]) for (let x = 0; x < N; x++) t.mul(x, y, 0.86 + t.r() * 0.06); for (let x = 0; x < N; x++) t.mul(x, 0, 1.06); },
  sandstone_top: (t) => t.mottle(['#e0cc93', '#e7d59e', '#ecdca9'], 6, 0.35),
  oak_side: (t) => bark(t, ['#6a4c2c', '#765634', '#82613c', '#5c4126'], true),
  oak_end: (t) => rings(t, '#c49a5e', '#a87f48', '#6a4c2c'),
  birch_side: (t) => { t.mottle(['#d6d3c7', '#e2dfd4', '#ebe9e0'], 4, 0.4); for (let i = 0; i < 9; i++) { const x = Math.floor(t.r() * 16), y = Math.floor(t.r() * 16), l = 2 + Math.floor(t.r() * 3); for (let k = 0; k < l; k++) t.set(x + k, y, k ? '#3d3a38' : '#6b6661'); } },
  birch_end: (t) => rings(t, '#dcc68f', '#c3a970', '#d6d3c7'),
  leaves: (t) => foliage(t, ['#447a38', '#4d8840', '#579548', '#62a251', '#70ae5c']),
  birch_leaves: (t) => foliage(t, ['#6f9640', '#7ca34a', '#89b054', '#97bc60', '#a5c86c']),
  planks: (t) => { t.mottle(['#a97f4a', '#b48a53', '#be955e'], 5, 0.5); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (y % 4 === 3) t.mul(x, y, 0.7); else if (x === [4, 12, 7, 14][y >> 2]) t.mul(x, y, 0.76); else if (y % 4 === 0) t.mul(x, y, 1.08); } },
  coal_ore: (t) => oreTile(t, ['#1c1c22', '#2a2a32', '#45454f']),
  iron_ore: (t) => oreTile(t, ['#b0805f', '#d8a884', '#f0cfb4']),
  copper_ore: (t) => { oreTile(t, ['#b4583a', '#e07b52', '#f7a77e']); for (const [x, y] of [[5, 4], [10, 9], [3, 10]]) t.set(x, y, '#58b196'); },
  gold_ore: (t) => oreTile(t, ['#d29a1f', '#f8cf3e', '#fff19a']),
  redstone_ore: (t) => oreTile(t, ['#8e0f16', '#e02530', '#ff7a75'], SLATE),
  lapis_ore: (t) => oreTile(t, ['#1d3d9e', '#2f62d9', '#7ea6ff']),
  diamond_ore: (t) => oreTile(t, ['#1fa7ad', '#4fe3e0', '#d4fffb'], SLATE),
  bedrock: (t) => t.mottle(['#1f1f24', '#35353c', '#53535c', '#77777f'], 3, 0.6),
  water: (t) => { t.mottle(['#2f86c9', '#3591d3', '#3c9bdb', '#48a8e4'], 5, 0.2); for (let i = 0; i < 6; i++) { const x = Math.floor(t.r() * 16), y = Math.floor(t.r() * 16); for (let k = 0; k < 4; k++) t.set(x + k, y, '#6cc0ef'); } },
  lava: (t) => t.mottle(['#d1410f', '#e8640f', '#f98a1c', '#ffb733', '#ffe067'], 4, 0.25),
  chest_side: (t) => { t.mottle(['#a3703a', '#ae7a41', '#b88549'], 5, 0.5); for (let i = 0; i < N; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i], [i, 6]]) t.set(x, y, '#54371b'); for (let i = 1; i < 15; i++) t.mul(i, 1, 1.15); },
  chest_front: (t) => { RECIPES.chest_side(t); t.art(['dddd', 'dlld', 'dmmd', 'dddd'], { d: '#3a3a42', l: '#e8e8ee', m: '#a9a9b5' }, 6, 5); },
  chest_top: (t) => { t.mottle(['#a3703a', '#ae7a41', '#b88549'], 5, 0.5); for (let i = 0; i < N; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) t.set(x, y, '#54371b'); },
  torch: (t) => t.art(['yy', 'wy', 'oo', 'bk', 'bk', 'bk', 'bk', 'bk', 'bk', 'bk'], { y: '#ffd95e', w: '#fff8cf', o: '#ff9a3c', b: '#8f6a3c', k: '#6d4d29' }, 7, 6),
  glass: (t) => { for (let i = 0; i < N; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) t.set(x, y, '#cfe9ee'); for (const [x, y] of [[3, 5], [4, 4], [5, 3], [3, 7], [4, 6], [5, 5], [6, 4], [7, 3], [11, 12], [12, 11]]) t.set(x, y, '#e9f8fb'); },
  granite: (t) => t.mottle(['#8d5b4a', '#9a6755', '#a87563', '#b78875'], 3, 0.6),
  diorite: (t) => t.mottle(['#a3a3a6', '#bcbcbf', '#cfcfd2', '#dedee0'], 3, 0.6),
  andesite: (t) => t.mottle(['#73767a', '#7f8286', '#8a8d90', '#979a9c'], 3, 0.55),
  deepslate: (t) => { t.mottle(SLATE, 4, 0.4); for (let y = 2; y < N; y += 4) for (let x = 0; x < N; x++) if (t.r() < 0.7) t.mul(x, y + (t.r() < 0.3 ? 1 : 0), 0.89); },
  cobbled_deepslate: (t) => cobble(t, ['#4d4e58', '#585963', '#44454e', '#62636d'], '#2c2c34'),
  obsidian: (t) => t.mottle(['#120d1c', '#1b142a', '#271d3c', '#3a2c57'], 4, 0.4),
  tuft: (t) => { for (let i = 0; i < 11; i++) { let x = 1 + Math.floor(t.r() * 14), h = 3 + Math.floor(t.r() * 6), l = t.r() < 0.5 ? -1 : 1; for (let k = 0; k < h; k++) { t.set(x, 15 - k, ['#6b9e48', '#7aad52', '#8cbd60', '#a0cf72'][Math.min(3, Math.floor(k / 2.4))]); if (k > 2 && k < h - 1 && t.r() < 0.22) { x += l; t.set(x, 15 - k, ['#6b9e48', '#7aad52', '#8cbd60', '#a0cf72'][Math.min(3, Math.floor(k / 2.4))]); } } } },
  poppy: (t) => flower(t, [['.rr.', 'rkrr', 'rrrd', '.dd.'], { r: '#e8393c', k: '#3a1216', d: '#b3222b' }]),
  dandelion: (t) => flower(t, [['....', '.yy.', 'yyyo', '.oo.'], { y: '#ffdc3a', o: '#e7ac1c' }]),
  cornflower: (t) => flower(t, [['b.b.', 'bbbb', '.ddb', '.bb.'], { b: '#5a8cf2', d: '#3f63c9' }]),
  snow: (t) => t.mottle(['#e3ecf5', '#edf4fa', '#f7fbfe'], 5, 0.4),
  cactus: (t) => { t.mottle(['#3f7a31', '#4a8a3a', '#569a45'], 4, 0.4); for (let y = 0; y < N; y++) for (const x of [2, 7, 12]) { t.mul(x, y, 0.75); if (y % 4 === 1) t.set(x + 1, y, '#e6efc2'); } },
  cactus_top: (t) => { t.mottle(['#569a45', '#62a84f', '#6fb65b'], 4, 0.4); for (let i = 0; i < N; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) t.set(x, y, '#3f7a31'); },
  oak_sapling: (t) => t.art(['..gg..', '.gGGg.', 'gGgGGg', '.gGgg.', '..bg..', '..b...', '..b...', '..b...'], { g: '#3a7d30', G: '#56a245', b: '#6a4c2c' }, 5, 8),
  birch_sapling: (t) => t.art(['..gg..', '.gGGg.', 'gGgGGg', '.gGgg.', '..bg..', '..b...', '..b...', '..b...'], { g: '#78a340', G: '#9cc55c', b: '#d6d3c7' }, 5, 8),
  bricks: (t) => bricks(t, STONE, '#5b5c63', 8, 16),
  dead_bush: (t) => t.art(['b..b...b', '.b.b..b.', '.bb.b.b.', '...bbb..', 'b..bb..b', '.bb.b.b.', '...bbb..', '....b...', '....b...'], { b: '#8a6235' }, 4, 7),
};
export const TILE = Object.fromEntries(Object.keys(RECIPES).map((k, i) => [k, i]));
const tiles = Object.entries(RECIPES).map(([, f], i) => {
  const t = new Tile(i + 1); f(t);
  // give see-through pixels the average colour, so distant plants do not turn black
  let n = 0; const a = [0, 0, 0]; for (let k = 0; k < 1024; k += 4) if (t.p[k + 3]) { n++; for (let c = 0; c < 3; c++) a[c] += t.p[k + c]; }
  if (n < 256) for (let k = 0; k < 1024; k += 4) if (!t.p[k + 3]) for (let c = 0; c < 3; c++) t.p[k + c] = a[c] / n;
  return t;
});
export const TILE_COUNT = tiles.length;
export function atlasData() { const d = new Uint8Array(N * N * 4 * tiles.length); tiles.forEach((t, i) => d.set(t.p, i * N * N * 4)); return d; }
export const swatch = BLOCKS.map((b) => { const t = tiles[TILE[b.tiles[1]]], o = []; for (let i = 0; i < 256; i += 23) if (t.p[i * 4 + 3]) o.push([t.p[i * 4], t.p[i * 4 + 1], t.p[i * 4 + 2]]); return o; });

// ---- inventory icons ----
const ITEM_ART = {
  coal: [['...ddd...', '.ddmmdd..', 'ddmlmmdd.', 'dmlmmmmd.', 'dmmmmdmmd', 'ddmmdmmmd', '.dmmmmmd.', '..dddddd.'], { d: '#17171c', m: '#2d2d35', l: '#5a5a66' }],
  raw_iron: [['..ddd....', '.dlmmd...', 'dlmmmmdd.', 'dmmmdmmmd', 'dmmdmlmmd', '.dmmmmmd.', '..dddddd.'], { d: '#8f6248', m: '#d8a884', l: '#f5dcc6' }],
  diamond: [['..dddddd..', '.dlllmmmd.', 'dllmmmmmsd', 'dmllmmmssd', '.dmlmmssd.', '..dmmmsd..', '...dmsd...', '....dd....'], { d: '#167f88', m: '#4fe3e0', l: '#d9fffc', s: '#2cb9be' }],
  lapis_lazuli: [['..ddd...', '.dlmmd..', 'dlmmmmd.', 'dmmymmmd', 'dmmmmmsd', '.dmmssd.', '..dddd..'], { d: '#15296f', m: '#2f62d9', l: '#8bb0ff', s: '#2149ad', y: '#f1cf5c' }],
  redstone: [['....d....', '...dmd...', '..dmlmd..', '.dmmmmmd.', 'dmlmmmlmd', 'ddmmmmmdd', '.ddddddd.'], { d: '#7c0a12', m: '#e02530', l: '#ff8d86' }],
  stick: [['.......dd', '......dld', '.....dld.', '....dld..', '...dld...', '..dld....', '.dld.....', 'dld......', 'dd.......'], { d: '#54371b', l: '#a3703a' }],
  wheat_seeds: [['..g......', '.gG..g...', '..g.gG...', 'g....g.g.', 'Gg.g..gG.', '..gG...g.', '...g.....'], { g: '#5b8a32', G: '#a9cf62' }],
};
ITEM_ART.raw_gold = [ITEM_ART.raw_iron[0], { d: '#a86a10', m: '#f8cf3e', l: '#fff3a8' }];
ITEM_ART.raw_copper = [ITEM_ART.raw_iron[0], { d: '#8a3c24', m: '#e07b52', l: '#ffb893' }];

const iconCache = new Map();
export function iconCanvas(name) {
  if (iconCache.has(name)) return iconCache.get(name);
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), it = ITEMS.get(name); g.imageSmoothingEnabled = false;
  const tileCanvas = (tile, tint = 1) => { const k = document.createElement('canvas'); k.width = k.height = N; const im = k.getContext('2d'), d = im.createImageData(N, N); for (let i = 0; i < 1024; i++) d.data[i] = i % 4 === 3 ? tile.p[i] : tile.p[i] * tint; im.putImageData(d, 0, 0); return k; };
  if (it?.block !== undefined) {
    const b = BLOCKS[it.block];
    if (b.shape === 'cross') g.drawImage(tileCanvas(tiles[TILE[b.tiles[1]]]), 4, 2, 56, 56);
    else {
      const top = tiles[TILE[b.tiles[0]]], side = tiles[TILE[b.tiles[1]]], front = b.front ? tiles[TILE[b.front]] : side, u = 27 / 16;
      g.setTransform(u, u / 2, -u, u / 2, 32, 4); g.drawImage(tileCanvas(top), 0, 0);
      g.setTransform(u, u / 2, 0, 1.9, 5, 17.5); g.drawImage(tileCanvas(front, 0.86), 0, 0);
      g.setTransform(u, -u / 2, 0, 1.9, 32, 31); g.drawImage(tileCanvas(side, 0.64), 0, 0);
    }
  } else if (it) {
    const t = new Tile(1), [rows, map] = ITEM_ART[it.icon]; t.art(rows, map, Math.floor((16 - rows[0].length) / 2), Math.floor((16 - rows.length) / 2)); g.drawImage(tileCanvas(t), 0, 0, 64, 64);
  }
  iconCache.set(name, c); return c;
}
const urls = new Map();
export const iconURL = (name) => { if (!urls.has(name)) urls.set(name, iconCanvas(name).toDataURL()); return urls.get(name); };
