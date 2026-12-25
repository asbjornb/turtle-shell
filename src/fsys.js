// In-memory filesystem for one turtle. Paths have no leading slash; "" is the root. /rom is shared and read-only.
export const LIMIT = 1000000;
export function combine(...parts) {
  const out = [];
  for (const p of parts.join('/').split(/[\/\\]/)) {
    if (!p || p === '.') continue;
    if (p === '..') { if (out.length && out.at(-1) !== '..') out.pop(); else out.push('..'); } else out.push(p.replace(/[":<>?*|]/g, ''));
  }
  return out.join('/');
}
const need = (c, m) => { if (!c) throw new Error(m); };
export class FileSystem {
  constructor(files, rom, onWrite) { this.files = files || {}; this.rom = rom; this.onWrite = onWrite; } // value null = directory
  norm(p) { p = combine(p); need(!p.startsWith('..'), '/' + p + ': Invalid Path'); return p; }
  store(p) { return p === 'rom' || p.startsWith('rom/') ? this.rom : this.files; }
  ro(p) { p = combine(p); return p === 'rom' || p.startsWith('rom/'); }
  isDir(p) { p = this.norm(p); if (p === '' || p === 'rom') return true; const s = this.store(p); return s[p] === null || Object.keys(s).some((k) => k.startsWith(p + '/')); }
  isFile(p) { p = this.norm(p); return typeof this.store(p)[p] === 'string'; }
  exists(p) { return this.isFile(p) || this.isDir(p); }
  list(p) {
    p = this.norm(p); need(this.isDir(p), '/' + p + ': Not a directory');
    const pre = p ? p + '/' : '', out = new Set(p === '' ? ['rom'] : []);
    for (const k in this.store(p)) if (k.startsWith(pre) && k !== p) out.add(k.slice(pre.length).split('/')[0]);
    return [...out].sort();
  }
  read(p) { p = this.norm(p); const v = this.store(p)[p]; need(typeof v === 'string', '/' + p + ': No such file'); return v; }
  guard(p) { need(!this.ro(p), '/' + p + ': Access denied'); }
  used() { let n = 0; for (const k in this.files) n += (this.files[k] || '').length + 50; return n; }
  write(p, s) {
    p = this.norm(p); this.guard(p); need(p !== '' && !this.isDir(p), '/' + p + ': Cannot write to directory');
    const parts = p.split('/'); for (let i = 1; i < parts.length; i++) need(!this.isFile(parts.slice(0, i).join('/')), '/' + p + ': Not a directory');
    need(this.used() + s.length - (this.files[p]?.length || 0) < LIMIT, '/' + p + ': Out of space');
    this.files[p] = s; this.onWrite?.(p);
  }
  makeDir(p) { p = this.norm(p); this.guard(p); need(!this.isFile(p), '/' + p + ': File exists'); if (!this.isDir(p)) { this.files[p] = null; this.onWrite?.(p); } }
  remove(p) { p = this.norm(p); this.guard(p); need(p !== '', '/: Access denied'); for (const k in this.files) if (k === p || k.startsWith(p + '/')) delete this.files[k]; this.onWrite?.(p); }
  copy(a, b) {
    a = this.norm(a); b = this.norm(b); this.guard(b);
    need(this.exists(a), '/' + a + ': No such file'); need(!this.exists(b), '/' + b + ': File exists'); need(!(b + '/').startsWith(a + '/'), "/" + a + ": Can't copy a directory inside itself");
    const s = this.store(a), add = {};
    for (const k in s) if (k === a || k.startsWith(a + '/')) add[b + k.slice(a.length)] = s[k];
    if (this.isDir(a) && !(a in s)) add[b] = null;
    need(this.used() + Object.values(add).reduce((n, v) => n + (v || '').length, 0) < LIMIT, '/' + b + ': Out of space');
    Object.assign(this.files, add); this.onWrite?.(b);
  }
  move(a, b) { a = this.norm(a); this.guard(a); this.copy(a, b); this.remove(a); }
}
