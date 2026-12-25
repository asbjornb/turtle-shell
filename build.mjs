// Bundles the game with esbuild. `node build.mjs` writes dist/, `--serve` runs a dev server, `--test` builds the headless tests.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const plugin = {
  name: 'turtle-shell',
  setup(b) {
    // Fengari only needs these in Node; the game brings its own files and clock.
    b.onResolve({ filter: /^(fs|path|child_process|tmp|os|readline-sync)$/ }, (a) => (a.importer.includes('fengari') ? { path: a.path, namespace: 'empty' } : null));
    b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'module.exports = { platform: () => "linux", setDefaultOptions() {} };' }));
    // ComputerCraft runs Lua 5.1, where every number is a double. Fengari is 5.3, so keep numbers as floats.
    const patch = (file, pairs) => b.onLoad({ filter: new RegExp('fengari[\\\\/]src[\\\\/]' + file + '\\.js$') }, (a) => {
      let s = fs.readFileSync(a.path, 'utf8');
      for (const [x, y] of pairs) { if (!s.includes(x)) throw new Error('Fengari changed: ' + file + ': ' + x); s = s.replace(x, y); }
      return { contents: s, loader: 'js' };
    });
    patch('lobject', [['let s2i = l_str2int(s);', 'let s2i = null;']]);
    patch('lmathlib', [['pushnumint(L, Math.floor(luaL_checknumber(L, 1)));', 'lua_pushnumber(L, Math.floor(luaL_checknumber(L, 1)));'], ['pushnumint(L, Math.ceil(luaL_checknumber(L, 1)));', 'lua_pushnumber(L, Math.ceil(luaL_checknumber(L, 1)));']]);
    // Upstream bug: after a caught error the count hook stayed off, so endless loops could not be interrupted.
    patch('lapi', [['ci.callstatus &= ~lstate.CIST_OAH | L.allowhook;', 'ci.callstatus = (ci.callstatus & ~lstate.CIST_OAH) | L.allowhook;']]);
    patch('lauxlib', [['const luaL_checkinteger = function(L, arg) {', 'const luaL_checkinteger = function(L, arg) {\n    if (lua_type(L, arg) === LUA_TNUMBER) { const v = Math.trunc(lua_tonumber(L, arg)); return Number.isFinite(v) ? Math.max(-2147483648, Math.min(2147483647, v)) : 0; }']]);
    // import * as X from './dir/*.lua'  ->  { "name.lua": source }
    b.onResolve({ filter: /\*\.lua$/ }, (a) => ({ path: path.join(a.resolveDir, path.dirname(a.path)), namespace: 'luadir' }));
    b.onLoad({ filter: /.*/, namespace: 'luadir' }, (a) => {
      const files = fs.readdirSync(a.path).filter((f) => f.endsWith('.lua')).sort();
      return { contents: 'export default ' + JSON.stringify(Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(a.path, f), 'utf8')]))), watchDirs: [a.path], watchFiles: files.map((f) => path.join(a.path, f)) };
    });
  },
};
const base = {
  bundle: true, loader: { '.lua': 'text', '.woff2': 'dataurl' }, plugins: [plugin], logLevel: 'info', legalComments: 'none',
  define: { 'process.env.FENGARICONF': JSON.stringify(JSON.stringify({ LUA_COMPAT_FLOATSTRING: true })) },
};
const arg = process.argv[2];
if (arg === '--test') {
  await esbuild.build({ ...base, entryPoints: ['test/run.js'], logLevel: 'warning', outfile: 'dist-test/run.mjs', format: 'esm', platform: 'node' });
} else {
  fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist');
  fs.copyFileSync(path.join(root, 'src/index.html'), 'dist/index.html');
  const opts = { ...base, entryPoints: { game: 'src/main.js', style: 'src/style.css' }, outdir: 'dist', format: 'iife', target: ['es2022', 'safari16'], minify: true };
  if (arg === '--serve') {
    const ctx = await esbuild.context({ ...opts, minify: false, sourcemap: true });
    await ctx.watch();
    const s = await ctx.serve({ servedir: 'dist', port: 5173 });
    console.log('http://localhost:' + s.port);
  } else {
    await esbuild.build(opts);
    for (const f of fs.readdirSync('dist')) console.log(f, (fs.statSync('dist/' + f).size / 1024).toFixed(0) + ' KB');
  }
}
