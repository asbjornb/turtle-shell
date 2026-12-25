// Tiny synthesised sounds. Starts on the first tap, as browsers require.
let ac = null, out = null, noise = null, last = {};
export const audio = { on: true };
export function unlock() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.gain.value = 0.22; out.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch { ac = null; }
}
const gate = (k, ms) => { const n = performance.now(); if (!ac || !audio.on || n - (last[k] || 0) < ms) return false; last[k] = n; return true; };
function hiss(f, q, len, vol, type = 'bandpass') { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noise; b.type = type; b.frequency.value = f * (0.9 + Math.random() * 0.2); b.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(b).connect(g).connect(out); s.start(t, Math.random() * 0.2, len); }
function tone(f, len, vol, type = 'square', to = f, at = 0) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len); }
const MAT = { stone: [900, 1.2], dirt: [420, 0.8], wood: [620, 3], leaf: [2600, 0.7], glass: [3800, 4] };
export const sfx = {
  dig: (m) => { if (gate('dig', 60)) { const [f, q] = MAT[m] || MAT.stone; hiss(f, q, 0.16, 0.9); hiss(f * 0.4, 1, 0.1, 0.7); } },
  place: (m) => { if (gate('place', 60)) { const [f, q] = MAT[m] || MAT.stone; hiss(f * 0.7, q, 0.09, 0.9); } },
  move: () => { if (gate('move', 120)) tone(92, 0.13, 0.1, 'triangle', 118); },
  turn: () => { if (gate('move', 120)) tone(150, 0.09, 0.06, 'triangle', 120); },
  bump: () => { if (gate('bump', 250)) tone(110, 0.1, 0.16, 'square', 70); },
  ore: () => { if (gate('ore', 100)) { tone(880, 0.12, 0.1, 'triangle'); tone(1320, 0.18, 0.09, 'triangle', 1320, 0.06); } },
  tap: () => { if (gate('tap', 40)) tone(520, 0.035, 0.05, 'square'); },
  bad: () => { if (gate('bad', 300)) { tone(220, 0.12, 0.12, 'square', 180); tone(165, 0.2, 0.12, 'square', 130, 0.12); } },
  win: () => { if (gate('win', 300)) [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 0.1, 'triangle', f, i * 0.09)); },
};
