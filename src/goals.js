// Goals: a gentle path from "run a program" to "write a mining robot".
const has = (s, k, n = 1) => (s[k] || 0) >= n;
export const GOALS = [
  { id: 'hello', title: 'Say hello', text: 'Run hello.lua from the Files tab.', done: (s) => has(s, 'ran:hello.lua'), gift: ['coal', 16] },
  { id: 'first', title: 'Break ground', text: 'Type turtle.digDown() in the shell, or use the Drive tab.', done: (s) => has(s, 'dug'), gift: ['torch', 16] },
  { id: 'edit', title: 'Make it yours', text: 'Create a new program, or change one, and run it.', done: (s) => has(s, 'own'), gift: ['coal', 32] },
  { id: 'wood', title: 'Timber', text: 'Collect 8 logs. Point the turtle at a tree and run lumber.', of: 8, at: (s) => s['dig:log'] || 0, gift: ['chest', 2] },
  { id: 'refuel', title: 'Fill the tank', text: 'Burn something: run refuel all.', done: (s) => has(s, 'refuel'), gift: ['coal', 32] },
  { id: 'cave', title: 'Into the dark', text: 'Reach y 40 or lower. Try stairs 25.', done: (s) => has(s, 'deep40'), gift: ['torch', 32] },
  { id: 'iron', title: 'Iron age', text: 'Mine 10 iron ore. stripmine is a good start.', of: 10, at: (s) => s['dig:iron_ore'] || 0, gift: ['coal', 64] },
  { id: 'big', title: 'Hands off', text: 'Dig 200 blocks with a single program run.', of: 200, at: (s) => s.bestRun || 0, gift: ['coal', 64] },
  { id: 'store', title: 'Bank it', text: 'Place a chest and drop something into it.', done: (s) => has(s, 'stored'), gift: ['glass', 32] },
  { id: 'build', title: 'Architect', text: 'Place 60 blocks. tower.lua needs stone in the bag.', of: 60, at: (s) => s.placed || 0, gift: ['stone_bricks', 64] },
  { id: 'rock', title: 'Rock bottom', text: 'Bring a turtle down to y 5.', done: (s) => has(s, 'deep5'), gift: ['coal', 64] },
  { id: 'diamond', title: 'Diamonds!', text: 'Mine 5 diamond ore. They hide below y 17.', of: 5, at: (s) => s['dig:diamond_ore'] || 0, gift: ['coal', 64] },
  { id: 'fleet', title: 'Two shells are better', text: 'Deploy a second turtle and have one send the other a rednet message.', done: (s) => has(s, 'radio'), gift: ['coal', 64] },
];
export const reached = (g, s) => (g.of ? g.at(s) >= g.of : !!g.done(s));
