// Small seeded noise toolkit.
export const hash = (x, y, z, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a, b, t) => a + (b - a) * t;
export function noise2(x, z, s) { // value noise, -1..1
  const xi = Math.floor(x), zi = Math.floor(z), u = fade(x - xi), v = fade(z - zi);
  return mix(mix(hash(xi, 7, zi, s), hash(xi + 1, 7, zi, s), u), mix(hash(xi, 7, zi + 1, s), hash(xi + 1, 7, zi + 1, s), u), v) * 2 - 1;
}
export function noise3(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const p = (dy, dz) => mix(hash(xi, yi + dy, zi + dz, s), hash(xi + 1, yi + dy, zi + dz, s), u);
  return mix(mix(p(0, 0), p(1, 0), v), mix(p(0, 1), p(1, 1), v), w) * 2 - 1;
}
export function fbm2(x, z, s, oct = 4) {
  let a = 1, f = 1, sum = 0, n = 0;
  for (let i = 0; i < oct; i++) { sum += a * noise2(x * f + i * 17.3, z * f - i * 9.1, s + i); n += a; a *= 0.5; f *= 2.03; }
  return sum / n;
}
