// Turns a 16x16x16 section into geometry: hidden faces removed, soft corner shading baked in.
import { AIR, CAVE, BLOCKS, OPAQUE } from './blocks.js';
import { TILE } from './textures.js';
import { noise2 } from './noise.js';

// face: normal, then four corners with uv, counter-clockwise from outside
const FACES = [
  { n: [0, 1, 0], c: [[0, 1, 1, 0, 0], [1, 1, 1, 1, 0], [1, 1, 0, 1, 1], [0, 1, 0, 0, 1]], t: 0 },
  { n: [0, -1, 0], c: [[0, 0, 0, 0, 0], [1, 0, 0, 1, 0], [1, 0, 1, 1, 1], [0, 0, 1, 0, 1]], t: 2 },
  { n: [0, 0, 1], c: [[0, 0, 1, 0, 0], [1, 0, 1, 1, 0], [1, 1, 1, 1, 1], [0, 1, 1, 0, 1]], t: 1 },
  { n: [0, 0, -1], c: [[1, 0, 0, 0, 0], [0, 0, 0, 1, 0], [0, 1, 0, 1, 1], [1, 1, 0, 0, 1]], t: 1 },
  { n: [1, 0, 0], c: [[1, 0, 1, 0, 0], [1, 0, 0, 1, 0], [1, 1, 0, 1, 1], [1, 1, 1, 0, 1]], t: 1 },
  { n: [-1, 0, 0], c: [[0, 0, 0, 0, 0], [0, 0, 1, 1, 0], [0, 1, 1, 1, 1], [0, 1, 0, 0, 1]], t: 1 },
];
// natural blocks are turned at random so the ground does not look tiled
const TURN = new Set(['grass_top', 'dirt', 'stone', 'sand', 'gravel', 'deepslate', 'granite', 'diorite', 'andesite', 'snow', 'leaves', 'birch_leaves', 'bedrock', 'cobble', 'cobbled_deepslate', 'lava'].map((n) => TILE[n]));
const spin = (L, x, y, z, u, v) => { if (!TURN.has(L)) return [u, v]; const k = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 5 & 3; return k === 0 ? [u, v] : k === 1 ? [v, 1 - u] : k === 2 ? [1 - u, 1 - v] : [1 - v, u]; };
const AO = [0.46, 0.66, 0.84, 1];
export class Buf {
  constructor() { this.pos = []; this.nor = []; this.tile = []; this.col = []; this.glow = []; this.idx = []; this.n = 0; }
  quad(pts, nor, uv, layer, cols, glow, flip) {
    for (let i = 0; i < 4; i++) { this.pos.push(...pts[i]); this.nor.push(...nor); this.tile.push(uv[i][0], uv[i][1], layer); this.col.push(...cols[i]); this.glow.push(glow[i]); }
    const n = this.n; if (flip) this.idx.push(n + 1, n + 2, n + 3, n + 1, n + 3, n); else this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    this.n += 4;
  }
}
const P = 18, ids = new Uint8Array(P * P * P), pi = (x, y, z) => x + 1 + (z + 1) * P + (y + 1) * P * P;
export function tintAt(x, z, seed) { const n = noise2(x / 23, z / 23, seed + 201), m = noise2(x / 5, z / 5, seed + 211) * 0.04; return [1 + n * 0.12 + m, 1 + n * 0.03 + m, 1 - n * 0.14 + m]; }

export function meshSection(world, cx, sy, cz) {
  const bx = cx * 16, by = sy * 16, bz = cz * 16;
  let any = false;
  for (let y = -1; y < 17; y++) for (let z = -1; z < 17; z++) for (let x = -1; x < 17; x++) {
    const id = world.get(bx + x, by + y, bz + z); ids[pi(x, y, z)] = id; if (id > 1) any = true;
  }
  const solid = new Buf(), cut = new Buf(), water = new Buf();
  if (!any) return { solid, cut, water };
  const lamps = [];
  for (const [tx, ty, tz] of world.torches.values()) if (tx > bx - 9 && tx < bx + 25 && ty > by - 9 && ty < by + 25 && tz > bz - 9 && tz < bz + 25) lamps.push([tx + 0.5, ty + 0.6, tz + 0.5]);
  const lampAt = (x, y, z) => { let g = 0; for (const l of lamps) { const d = Math.hypot(l[0] - x, l[1] - y, l[2] - z); if (d < 9) g += (1 - d / 9) ** 2; } return Math.min(1, g); };
  for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const id = ids[pi(x, y, z)];
    if (id === AIR) continue;
    const b = BLOCKS[id], wx = bx + x, wy = by + y, wz = bz + z;
    if (b.shape === 'cross') {
      const t = b.tint ? tintAt(wx, wz, world.seed) : [1, 1, 1], L = TILE[b.tiles[1]], sky = wy >= world.top(wx, wz) ? 1 : 0.6, g = b.glow || lampAt(wx + 0.5, wy + 0.5, wz + 0.5) * 0.7;
      const ox = b.light ? 0 : (((wx * 73 + wz * 37) & 7) / 7 - 0.5) * 0.3, oz = b.light ? 0 : (((wx * 31 + wz * 91) & 7) / 7 - 0.5) * 0.3;
      const lo = t.map((v) => v * sky * 0.72), hi = t.map((v) => v * sky), uv = [[0, 0], [1, 0], [1, 1], [0, 1]], u = [0, 1, 0];
      for (const [x0, z0, x1, z1] of [[0.12, 0.12, 0.88, 0.88], [0.88, 0.12, 0.12, 0.88]]) {
        const p = [[wx + x0 + ox, wy, wz + z0 + oz], [wx + x1 + ox, wy, wz + z1 + oz], [wx + x1 + ox, wy + 1, wz + z1 + oz], [wx + x0 + ox, wy + 1, wz + z0 + oz]];
        cut.quad(p, u, uv, L, [lo, lo, hi, hi], [g, g, g, g]);
        cut.quad([p[1], p[0], p[3], p[2]], u, [uv[1], uv[0], uv[3], uv[2]], L, [lo, lo, hi, hi], [g, g, g, g]);
      }
      continue;
    }
    const liquid = b.shape === 'liquid', glass = b.shape === 'glass', out = liquid ? water : glass ? cut : solid;
    const tint = b.tint ? tintAt(wx, wz, world.seed) : null;
    for (let f = 0; f < 6; f++) {
      const F = FACES[f], [nx, ny, nz] = F.n, nid = ids[pi(x + nx, y + ny, z + nz)];
      if (OPAQUE[nid] || nid === id) continue;
      if (id === CAVE && nid !== AIR) continue;
      if (liquid && f === 1) continue;
      let L = TILE[b.tiles[F.t]];
      if (b.front && f === 2) L = TILE[b.front];
      const wxn = wx + nx, wzn = wz + nz, wyn = wy + ny, open = wyn >= world.top(wxn, wzn);
      const sky = open ? 1 : 0.8, pts = [], cols = [], glow = [], ao = [], uv = [];
      const drop = liquid && ids[pi(x, y + 1, z)] !== id ? 0.12 : 0;
      for (const [vx, vy, vz, u, v] of F.c) {
        let a = 3;
        if (!liquid) {
          const dx = vx * 2 - 1, dy = vy * 2 - 1, dz = vz * 2 - 1;
          let s1, s2, c;
          if (nx) { s1 = OPAQUE[ids[pi(x + nx, y + dy, z)]]; s2 = OPAQUE[ids[pi(x + nx, y, z + dz)]]; c = OPAQUE[ids[pi(x + nx, y + dy, z + dz)]]; }
          else if (ny) { s1 = OPAQUE[ids[pi(x + dx, y + ny, z)]]; s2 = OPAQUE[ids[pi(x, y + ny, z + dz)]]; c = OPAQUE[ids[pi(x + dx, y + ny, z + dz)]]; }
          else { s1 = OPAQUE[ids[pi(x + dx, y, z + nz)]]; s2 = OPAQUE[ids[pi(x, y + dy, z + nz)]]; c = OPAQUE[ids[pi(x + dx, y + dy, z + nz)]]; }
          a = s1 && s2 ? 0 : 3 - s1 - s2 - c;
        }
        ao.push(a);
        const k = AO[a] * sky;
        const tt = tint && (f === 0 || b.leaves) ? tint : null;
        cols.push(tt ? [k * tt[0], k * tt[1], k * tt[2]] : [k, k, k]);
        pts.push([wx + vx, wy + vy - (vy ? drop : 0), wz + vz]); uv.push(spin(L, wx, wy, wz, u, v));
        glow.push(b.glow || (lamps.length ? lampAt(wx + vx, wy + vy, wz + vz) * 0.75 * AO[a] : 0));
      }
      out.quad(pts, F.n, uv, L, cols, glow, ao[0] + ao[2] < ao[1] + ao[3]);
    }
  }
  return { solid, cut, water };
}

// The sliced view. Rock in the turtle's layer is cut low, so the whole turtle shows. Every edge towards dug-out space gets a bright rim.
export const CUT = 0.2, RIM = 0.09;
export function meshCap(world, X, Y, Z, R) {
  const out = new Buf(), up = [0, 1, 0], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const solidAt = (x, z) => { const id = world.get(x, Y, z), b = BLOCKS[id]; return id !== AIR && (b.opaque || b.shape === 'liquid'); };
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    if (x * x + z * z > R * R) continue;
    const wx = X + x, wz = Z + z;
    if (!solidAt(wx, wz)) continue;
    const id = world.get(wx, Y, wz), b = BLOCKS[id], y = Y + CUT, special = b.ore || b.glow;
    const L = TILE[b.tiles[1] === 'grass_side' ? 'dirt' : b.tiles[1]], n = ((Math.imul(wx, 73856093) ^ Math.imul(wz, 83492791) ^ Math.imul(Y, 19349663)) >>> 7 & 15) / 15, q = special ? 0.8 : 0.34 + n * 0.09, col = special ? [q, q, q] : [q * 0.95, q * 0.92, q * 1.14], g = b.glow || (b.ore ? 0.14 : 0);
    out.quad([[wx, y, wz + 1], [wx + 1, y, wz + 1], [wx + 1, y, wz], [wx, y, wz]], up, uv.map(([a, c]) => spin(L, wx, Y, wz, a, c)), L, [col, col, col, col], [g, g, g, g]);
    if (id === CAVE) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = wx + dx, nz = wz + dz, solid = solidAt(nx, nz);
      if (!solid) { // rim
        const c = [1.1, 1.02, 0.95], G = 0.34, e = 0.004, a0 = dx > 0 ? wx + 1 - RIM : wx, a1 = dx < 0 ? wx + RIM : wx + 1, b0 = dz > 0 ? wz + 1 - RIM : wz, b1 = dz < 0 ? wz + RIM : wz + 1;
        out.quad([[a0, y + e, b1], [a1, y + e, b1], [a1, y + e, b0], [a0, y + e, b0]], up, uv.map(([u, v]) => [u * 0.2 + 0.4, v * 0.2 + 0.4]), L, [c, c, c, c], [G, G, G, G]);
      }
    }
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { // join the rims at inner corners
      if (solidAt(wx + dx, wz + dz) || !solidAt(wx + dx, wz) || !solidAt(wx, wz + dz)) continue;
      const c = [1.1, 1.02, 0.95], a0 = dx > 0 ? wx + 1 - RIM : wx, b0 = dz > 0 ? wz + 1 - RIM : wz, h = y + 0.004;
      out.quad([[a0, h, b0 + RIM], [a0 + RIM, h, b0 + RIM], [a0 + RIM, h, b0], [a0, h, b0]], up, uv.map(([u, v]) => [u * 0.2 + 0.4, v * 0.2 + 0.4]), L, [c, c, c, c], [0.34, 0.34, 0.34, 0.34]);
    }
  }
  return out;
}
