// A 39x13 character screen like a turtle's, with scrollback.
export const PALETTE = { 1: '#f0f0f0', 2: '#f2b233', 4: '#e57fd8', 8: '#99b2f2', 16: '#e9e06f', 32: '#7fcc19', 64: '#f2b2cc', 128: '#6b6b74', 256: '#a5a5ad', 512: '#4cc3b9', 1024: '#b266e5', 2048: '#5b86e8', 4096: '#a07a52', 8192: '#57a64e', 16384: '#ff6a5e', 32768: '#14111a' };
const HEX = '0123456789abcdef';
export class Term {
  constructor(w = 39, h = 13) { this.w = w; this.h = h; this.version = 0; this.reset(); }
  reset() { this.fg = 1; this.bg = 32768; this.cx = 0; this.cy = 0; this.blink = true; this.back = []; this.rows = []; for (let i = 0; i < this.h; i++) this.rows.push(this.blank()); this.version++; }
  blank() { return { ch: Array(this.w).fill(' '), fg: Array(this.w).fill(this.fg), bg: Array(this.w).fill(this.bg) }; }
  write(s) {
    const r = this.rows[this.cy];
    for (const c of s) {
      if (r && this.cx >= 0 && this.cx < this.w) { r.ch[this.cx] = c < ' ' ? ' ' : c; r.fg[this.cx] = this.fg; r.bg[this.cx] = this.bg; }
      this.cx++;
    }
    this.version++;
  }
  blit(s, f, b) {
    const col = (x, d) => { const i = HEX.indexOf(x); return i < 0 ? d : 1 << i; }, r = this.rows[this.cy];
    [...s].forEach((c, i) => {
      if (r && this.cx >= 0 && this.cx < this.w) { r.ch[this.cx] = c; r.fg[this.cx] = col(f[i], this.fg); r.bg[this.cx] = col(b[i], this.bg); }
      this.cx++;
    });
    this.version++;
  }
  clear() { // keep what was on screen reachable by scrolling up
    let n = this.h; while (n && this.rows[n - 1].ch.every((c) => c === ' ')) n--;
    this.push(this.rows.slice(0, n));
    this.rows = this.rows.map(() => this.blank()); this.version++;
  }
  push(rows) { this.back.push(...rows); if (this.back.length > 300) this.back.splice(0, this.back.length - 300); }
  clearLine() { if (this.rows[this.cy]) this.rows[this.cy] = this.blank(); this.version++; }
  scroll(n) {
    n = Math.trunc(n);
    if (n > 0) for (let i = 0; i < Math.min(n, this.h); i++) { this.push([this.rows.shift()]); this.rows.push(this.blank()); }
    else for (let i = 0; i < Math.min(-n, this.h); i++) { this.rows.pop(); this.rows.unshift(this.blank()); }
    this.version++;
  }
  text() { return this.rows.map((r) => r.ch.join('').trimEnd()).join('\n').trimEnd(); }
}
