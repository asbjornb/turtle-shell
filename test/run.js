// Headless tests: the real Lua VM, world and turtle rules, no browser.
import { World, H } from '../src/world.js';
import { Sim } from '../src/sim.js';
import { SAMPLES, ROM } from '../src/rom.js';
import { B, BLOCKS } from '../src/blocks.js';

let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (process.env.V) console.log(c ? 'ok' : 'FAIL', m); if (c) pass++; else { fail++; console.log('FAIL', m, extra ?? ''); } };
const make = (seed = 7) => {
  const w = new World(seed), s = new Sim(w), p = w.findSpawn();
  s.speed = 1;
  const t = s.addTurtle({ ...p, facing: 0, fuel: 20000 }, { ...SAMPLES });
  const g = { w, s, t, c: s.computers.get(1) }; settle(g); return g;
};
function settle(g, secs = 1) { for (let i = 0; i < secs * 20; i++) g.s.advance(0.05, 1e9); }
const run = (g, line, max = 3000) => {
  settle(g, 0.2); g.c.submit(line);
  let i = 0; do g.s.advance(0.25, 1e9); while ((g.c.running || !g.c.reading) && g.c.alive && i++ < max * 4);
  return g.c.term.text();
};
const lua = (g, code) => { g.c.term.clear(); g.c.term.cy = 0; g.c.term.cx = 0; g.c.fs.write('t.lua', code); return run(g, 't').split('\n').slice(1, -1).join('\n'); };

{ // language and libraries
  const g = make(); settle(g);
  ok(g.c.reading?.hint === 'shell', 'boots to a prompt', g.c.term.text());
  const eq = (code, want) => { const got = lua(g, code); ok(got === want, code, JSON.stringify(got) + ' wanted ' + JSON.stringify(want)); };
  eq('print(10/2, 7/2, 3*2, 2^10)', '5\t3.5\t6\t1024'.replace(/\t/g, '  '));
  eq('print(100000*100000, math.floor(3.7), 7%3, #"abc")', '10000000000  3  1  3');
  eq('print(("%d %s"):format(3.0, 4), ("x"):rep(2.5))', '3 4  xx');
  eq('local t={5,2,9} table.sort(t) print(table.concat(t,","), unpack(t))', '2,5,9  2  5  9');
  eq('print(pcall(error,"x")) print(select("#",1,nil))', 'false  x\n2');
  eq('print(textutils.serialize({1,a=2}))', '{\n  1,\n  a = 2,\n}');
  eq('print(textutils.unserialize("{a={3}}").a[1], textutils.unserializeJSON("{\\"k\\":[1,true]}").k[1], textutils.serializeJSON({1,2}))', '3  1  [1,2]');
  eq('local a=os.clock() sleep(1) print(math.floor(os.clock()-a+.5))', '1');
  eq('parallel.waitForAll(function() sleep(.2) print("b") end,function() print("a") end)', 'a\nb');
  eq('print(parallel.waitForAny(function() sleep(9) end,function() sleep(.1) end))', '2');
  eq('print(bit32.band(12,10),bit32.bxor(5,1),bit.blshift(1,4),bit32.bnot(0))', '8  4  16  4294967295');
  eq('local h=fs.open("d/x","w") h.writeLine("one") h.write("two") h.close() for l in io.lines("d/x") do print(l) end print(fs.getSize("d/x"),fs.exists("d"),fs.isDir("d"))', 'one\ntwo\n7  true  true');
  eq('print(pcall(fs.open,"rom/x","w")) print(fs.open("nope","r"))', 'true  nil  /rom/x: Access denied\nnil  /nope: No such file');
  eq('local f=setfenv(function() return zz end,{zz=4}) print(f())', '4');
  eq('print(vector.new(1,2,3)+vector.new(1,1,1))', '2,3,4');
  eq('print(turtle.select(3),turtle.getSelectedSlot(),turtle.getItemCount()) turtle.select(1)', 'true  3  0');
  eq('local n=0 for i=1,3e5 do n=n+i end print(n)', '45000150000');
  g.c.fs.write('m.lua', 'local M={} function M.f() return "mod" end return M'); eq('print(require("m").f())', 'mod');
  eq('error("boom")', 't.lua:1: boom'); eq('local x = nil + 1', 't.lua:1: attempt to perform arithmetic on a nil value'.replace('arithmetic ', 'arithmetic\n'));
  eq('x = = 2', "t.lua:1: unexpected symbol near '='");
  let out = run(g, 'turtle.turnLeft()'); ok(/true/.test(out), 'Lua at the prompt', out);
  out = run(g, 'nosuch'); ok(/No such program/.test(out), 'unknown program', out);
  for (const c of ['ls', 'help', 'help go', 'programs', 'id', 'inv', 'time', 'mkdir q', 'cp hello.lua q', 'mv q/hello.lua q/z.lua', 'cat q/z.lua', 'cd q', 'cd ..', 'rm q', 'label Bob', 'go up 2 down 2 left right', 'refuel', 'clear']) {
    let bad = null; const f = (e, d) => { if (e === 'finish' && !d.ok) bad = d.err; }; g.s.on(f); run(g, c); ok(!bad, 'command ' + c, bad);
  }
  ok(!g.c.fs.exists('q') && g.t.label === 'Bob', 'file commands worked');
  // stopping programs
  g.c.fs.write('loop.lua', 'while true do end'); settle(g); g.c.submit('loop');
  for (let i = 0; i < 20; i++) g.s.advance(0.05);
  ok(g.c.running === 'loop.lua', 'busy loop keeps running without freezing'); g.c.terminate(); settle(g);
  ok(!g.c.running && /Terminated/.test(g.c.term.text()), 'busy loop stops', g.c.term.text());
  g.c.submit('dance'); settle(g, 3); ok(g.c.running, 'dance runs'); g.c.terminate(); settle(g); ok(!g.c.running, 'dance stops');
  g.c.fs.write('ask.lua', 'write("Name? ") local n=read() print("Hi "..n)'); g.c.submit('ask'); settle(g); ok(g.c.reading && g.c.running, 'program waits for input'); g.c.submit('Ada'); settle(g); ok(/Hi Ada/.test(g.c.term.text()), 'read() works');
  g.c.fs.write('startup.lua', 'print("started")'); g.c.submit('reboot'); settle(g); ok(/started/.test(g.c.term.text()), 'startup runs on reboot'); g.c.submit('shutdown'); settle(g); ok(!g.c.alive, 'shutdown');
}
{ // turtle rules
  const g = make(), { t, w, s } = g, e = (x) => lua(g, `print(${x})`);
  const F = () => s.target(t, 'forward');
  const put = (id) => w.set(...F(), id);
  put(B.stone);
  ok(e('turtle.forward()') === 'false  Movement obstructed', 'blocked'); ok(e('turtle.detect()') === 'true', 'detect');
  ok(e('select(2,turtle.inspect()).name') === 'minecraft:stone', 'inspect'); ok(e('turtle.dig()') === 'true' && t.slots[0]?.name === 'minecraft:cobblestone', 'dig stone gives cobble');
  ok(e('turtle.dig()') === 'false  Nothing to dig here', 'dig air'); ok(e('turtle.place()') === 'true' && w.get(...F()) === B.cobblestone, 'place'); ok(e('turtle.place()') === 'false  No items to place', 'place empty');
  put(B.bedrock); ok(e('turtle.dig()') === 'false  Unbreakable block detected', 'bedrock');
  put(0); const fu = t.fuel; ok(e('turtle.forward()') === 'true' && t.fuel === fu - 1, 'fuel used'); t.fuel = 0; ok(e('turtle.back()') === 'false  Out of fuel', 'no fuel');
  t.slots[0] = { name: 'minecraft:coal', count: 5 }; ok(e('turtle.refuel(2)') === 'true' && t.fuel === 160 && t.slots[0].count === 3, 'refuel');
  t.slots[0] = { name: 'minecraft:chest', count: 1 }; t.slots[1] = { name: 'minecraft:dirt', count: 10 }; put(0);
  ok(e('turtle.place()') === 'true', 'place chest'); ok(e('turtle.select(2) and turtle.drop(4)') === 'true' && t.slots[1].count === 6, 'drop in chest');
  ok(e('peripheral.wrap("front").list()[1].count') === '4', 'chest peripheral'); ok(e('turtle.suck()') === 'true' && t.slots[1].count === 10, 'suck from chest');
  ok(e('turtle.drop(3)') === 'true', 'refill'); ok(e('turtle.dig()') === 'true' && t.slots.some((x) => x?.name === 'minecraft:chest') && t.slots[1].count === 10, 'breaking a chest returns contents');
  ok(e('turtle.drop(2)') === 'true' && s.items.length === 1, 'drop on ground'); 
  const [x, y, z] = F(); w.set(x, y, z, 0); for (let k = 0; k < 3; k++) w.set(x, y + 1 + k, z, B.gravel); settle(g, 3); ok(w.get(x, y, z) === B.gravel && w.get(x, y + 3, z) === 0, 'gravel falls');
  t.slots.fill(null); ok(e('(function() local n=0 while turtle.detect() do turtle.dig() sleep(.5) n=n+1 end return n end)()') === '3', 'digging a gravel column');
  // two turtles
  const u = s.addTurtle({ id: 2, label: 'Two', x: t.x + 5, y: t.y + 8, z: t.z, fuel: 100 }, {}); settle(g); const c2 = s.computers.get(2);
  c2.fs.write('rx.lua', 'local id,m=rednet.receive() print(id,m.a)'); c2.submit('rx'); settle(g); lua(g, 'rednet.broadcast({a="yo"})'); settle(g); ok(/1  yo/.test(c2.term.text()), 'rednet', c2.term.text());
  // persistence
  const files = { 1: g.c.fs.files, 2: c2.fs.files }, snap = JSON.parse(JSON.stringify({ sim: s.save(), files })), s2 = Sim.load(snap.sim, snap.files), a = s2.turtles[0];
  ok(a.x === t.x && a.y === t.y && a.fuel === t.fuel && s2.turtles.length === 2, 'turtle restored'); ok(s2.computers.get(1).fs.read('t.lua') === g.c.fs.read('t.lua'), 'files restored');
  let same = true; for (let i = -12; i < 12; i++) for (let j = -12; j < 12; j++) for (let k = 40; k < H; k++) if (w.get(t.x + i, k, t.z + j) !== s2.world.get(t.x + i, k, t.z + j)) same = false; ok(same, 'world restored');
}
for (const [cmd, chk] of [['hello'], ['stairs 40', (g, y) => g.t.y < y - 25], ['tunnel 20'], ['excavate 3 12', (g, y) => g.t.y === y], ['excavate 4', (g, y, o) => g.t.y === y], ['excavate 2 5', (g, y) => g.t.y === y], ['excavate 1 6', (g, y) => g.t.y === y], ['lumber 30'], ['tower 2 6', null, (g) => { g.t.slots[0] = { name: 'minecraft:cobblestone', count: 64 }; g.t.slots[1] = { name: 'minecraft:cobblestone', count: 64 }; g.t.slots[2] = { name: 'minecraft:cobblestone', count: 64 }; }]]) {
  for (const seed of [7, 21]) {
    const g = make(seed), y = g.t.y, p0 = [g.t.x, g.t.z]; g.t.slots[5] = { name: 'minecraft:coal', count: 64 };
    if (cmd.startsWith('tower')) g.t.slots = [0, 1, 2].map(() => ({ name: 'minecraft:cobblestone', count: 64 })).concat(Array(13).fill(null));
    let bad = null; g.s.on((e, d) => { if (e === 'finish' && !d.ok) bad = d.err; });
    const t0 = performance.now(), out = run(g, cmd, 20000), ms = performance.now() - t0;
    ok(!bad && !g.c.running && (!chk || chk(g, y, out)), cmd + ' seed ' + seed, bad || out);
    if (cmd.startsWith('excavate')) ok(g.t.x === p0[0] && g.t.z === p0[1] && g.t.facing === 0, cmd + ' returns home');
    console.log(cmd.padEnd(14), 'seed', seed, ms.toFixed(0) + 'ms', 'y', y, '->', g.t.y, '|', out.split('\n').slice(-3).join(' / '));
  }
}
{ // strip mine deep down, then a vein
  const g = make(7); run(g, 'stairs 45', 9000); const d0 = g.t.dug; console.log(run(g, 'stripmine 4 8', 9000).split('\n').slice(-3).join(' / ')); ok(g.t.dug > d0 + 60, 'stripmine digs', g.t.dug - d0);
  const [x, y, z] = g.s.target(g.t, 'forward'); for (const p of [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 1]]) g.w.set(x + p[0], y + p[1], z + p[2], B.diamond_ore);
  const at = [g.t.x, g.t.y, g.t.z] + ''; const o = run(g, 'vein'); ok(/Collected ([4-9]|\d\d)/.test(o) && at === [g.t.x, g.t.y, g.t.z] + '', 'vein', o);
}
{ // ore balance
  const w = new World(99), n = {}; const t0 = performance.now(); for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) for (const b of w.chunk(i, j).data) n[b] = (n[b] || 0) + 1;
  console.log('gen ms/chunk', ((performance.now() - t0) / 100).toFixed(2), Object.entries(n).filter(([k]) => BLOCKS[k].ore || +k === 1).map(([k, v]) => BLOCKS[k].label + ' ' + v / 100).join(', '));
}
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
