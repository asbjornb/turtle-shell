// The 3D view: terrain, turtles, particles, sky, camera.
import * as THREE from 'three';
import { BLOCKS, OPAQUE, DX, DZ, AIR } from './blocks.js';
import { H } from './world.js';
import { atlasData, TILE, TILE_COUNT, swatch, iconCanvas } from './textures.js';
import { meshSection, meshCap, CUT } from './mesher.js';

const SECS = H / 16, V3 = THREE.Vector3;
const DARK = new THREE.Color('#1d1730'), SKY_LOW = new THREE.Color('#c3e8f5'), SKY_TOP = new THREE.Color('#4aa8dc');
const secKey = (cx, sy, cz) => cx + ',' + sy + ',' + cz;
const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class View {
  constructor(canvas, sim) {
    this.canvas = canvas; this.sim = sim;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    r.localClippingEnabled = true;
    this.maxDpr = Math.min(2, window.devicePixelRatio || 1); this.dpr = this.maxDpr;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(SKY_LOW.clone(), 40, 90); this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
    this.cam = { yaw: 0.7, pitch: 0.34, dist: 7, tx: 0, ty: 0, tz: 0, follow: true, lift: 0 };
    this.radius = 5; this.cutMode = true; this.under = 0; this.cutting = false;
    this.clip = new THREE.Plane(new V3(0, -1, 0), 1e4); this.clipTall = new THREE.Plane(new V3(0, -1, 0), 1e4);
    this.sections = new Map(); this.dirty = new Set(); this.urgent = new Set();
    this.makeLights(); this.makeMaterials(); this.makeSky(); this.makeParticles(); this.makeTrail(); this.makePicker();
    this.turtles = new Map(); this.items = new Map(); this.itemTex = new Map();
    this.capKey = ''; this.capDirty = true; this.frames = 0; this.slow = 0; this.shake = 0;
    sim.onBlock = (...a) => this.blockChanged(...a);
    this.controls();
  }
  attach(sim) { // switch to a new world
    this.sim = sim; sim.onBlock = (...a) => this.blockChanged(...a);
    for (const s of this.sections.values()) this.dropSection(s);
    this.sections.clear(); this.dirty.clear(); this.urgent.clear(); this.capDirty = true; this.capKey = '';
    for (const m of this.turtles.values()) this.scene.remove(m.root); this.turtles.clear();
    for (const m of this.items.values()) this.scene.remove(m); this.items.clear();
    this.trail.pts = []; this.pick(null); this.snap = true;
  }

  // ---- setup ----
  makeLights() {
    this.hemi = new THREE.HemisphereLight('#d6ebff', '#b5a28e', 1.95);
    this.sun = new THREE.DirectionalLight('#fff0d2', 2.7);
    this.sun.castShadow = true; const s = this.sun.shadow;
    s.mapSize.set(2048, 2048); s.camera.left = s.camera.bottom = -34; s.camera.right = s.camera.top = 34; s.camera.near = 1; s.camera.far = 170; s.bias = -0.0006; s.normalBias = 0.035;
    this.scene.add(this.hemi, this.sun, this.sun.target);
  }
  makeMaterials() {
    const tex = new THREE.DataArrayTexture(atlasData(), 16, 16, TILE_COUNT);
    tex.format = THREE.RGBAFormat; tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapLinearFilter; tex.generateMipmaps = true; tex.flipY = false; tex.anisotropy = 4; tex.needsUpdate = true;
    const U = (this.uni = { uTiles: { value: tex }, uTime: { value: 0 }, uUnder: { value: 0 }, uFocus: { value: new V3() }, uDark: { value: DARK }, uLampR: { value: 9 }, uLamps: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -999, 0, 0)) } });
    const make = (o, kind) => {
      const m = new THREE.MeshLambertMaterial({ vertexColors: true, clippingPlanes: [this.clip], clipShadows: true, ...o });
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, U);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec3 tile; attribute float glow; varying vec3 vTile; varying float vGlow; varying vec3 vWorld; varying vec3 vNor; uniform float uTime;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          vTile = vec3(tile.x, 1.0 - tile.y, tile.z); vGlow = glow; vNor = normal;
          ${kind === 'plant' ? 'if (tile.y > 0.5 && glow < 0.5) { transformed.x += sin(uTime * 1.7 + position.x * 0.6 + position.z) * 0.05; transformed.z += cos(uTime * 1.3 + position.z * 0.7) * 0.04; }' : ''}
          ${kind === 'water' ? 'transformed.y += (sin(uTime * 1.4 + position.x * 0.9) + cos(uTime * 1.1 + position.z * 0.8)) * 0.025 - 0.02;' : ''}
          vWorld = transformed;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          uniform mediump sampler2DArray uTiles; uniform float uTime, uUnder; uniform vec3 uFocus, uDark; uniform vec4 uLamps[6]; uniform float uLampR;
          varying vec3 vTile; varying float vGlow; varying vec3 vWorld; varying vec3 vNor;`)
          .replace('#include <map_fragment>', kind === 'water'
            ? `vec2 w = vWorld.xz * 0.25 + vec2(uTime * 0.03, uTime * 0.02); vec4 texel = mix(texture(uTiles, vec3(w, vTile.z)), texture(uTiles, vec3(vWorld.zx * 0.19 - uTime * 0.025, vTile.z)), 0.5); diffuseColor *= texel; diffuseColor.a = 0.74;`
            : `vec3 tuv = vTile; tuv.z = floor(tuv.z + 0.5); vec4 texel = texture(uTiles, tuv); ${kind === 'plant' ? 'if (texel.a < 0.5) discard;' : ''} ${kind === 'solid' ? `if (tuv.z == ${TILE.leaves}.0 || tuv.z == ${TILE.birch_leaves}.0) {
                vec3 ab = uFocus - cameraPosition; float along = clamp(dot(vWorld - cameraPosition, ab) / dot(ab, ab), 0.0, 1.0);
                float off = length(vWorld - cameraPosition - ab * along); float keep = smoothstep(1.3, 3.2, off / max(0.35, along)) + step(0.93, along);
                ivec2 bp = ivec2(gl_FragCoord.xy) & 3; float bayer = float(((bp.x ^ bp.y) & 1) * 8 + (bp.y & 1) * 4 + (((bp.x >> 1) ^ (bp.y >> 1)) & 1) * 2 + ((bp.y >> 1) & 1)) / 16.0 + 0.03;
                if (keep < bayer) discard; }` : ''} ${kind === 'cap' ? `vec2 gr = abs(fract(vWorld.xz + 0.5) - 0.5); float seam = smoothstep(0.0, 0.045, min(gr.x, gr.y));
                if (vGlow < 0.01) texel.rgb = mix(textureLod(uTiles, tuv, 4.0).rgb, texel.rgb, 0.8) * mix(0.84, 1.0, seam);
                else if (vGlow < 0.2) { float sat = max(texel.r, max(texel.g, texel.b)) - min(texel.r, min(texel.g, texel.b)); texel.rgb *= mix(0.42, 1.35, smoothstep(0.05, 0.2, sat)); }` : ''} diffuseColor *= vec4(texel.rgb, 1.0);`)
          .replace('#include <opaque_fragment>', `
            vec3 lampSum = vec3(0.0);
            for (int i = 0; i < 6; i++) { if (uLamps[i].w > 0.0) { vec3 d = uLamps[i].xyz - vWorld; float q = max(0.0, 1.0 - length(d) / uLampR); float nl = 0.45 + 0.55 * max(0.0, dot(normalize(d), vNor)); lampSum += vec3(1.12, 0.84, 0.55) * q * q * nl * uLamps[i].w; } }
            outgoingLight += diffuseColor.rgb * (lampSum + vGlow * vec3(1.5, 1.05, 0.62) + uUnder * (0.16 + 0.1 * vNor.y) * vec3(0.8, 0.82, 1.25));
            ${kind === 'solid' || kind === 'cap' ? 'if (tuv.z < 0.5) outgoingLight = uDark * 0.8;' : ''}
            ${kind === 'water' ? 'vec3 vd = normalize(cameraPosition - vWorld); float fr = pow(1.0 - max(0.0, vd.y), 3.0); outgoingLight = mix(outgoingLight, vec3(0.72, 0.9, 0.97), fr * 0.38 * (1.0 - uUnder)); diffuseColor.a = mix(diffuseColor.a, 0.95, fr);' : ''}
            float far = length(vWorld.xz - uFocus.xz); outgoingLight = mix(outgoingLight, uDark, uUnder * smoothstep(13.0, 26.0, far));
            #include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => kind;
      return m;
    };
    this.mat = { solid: make({}, 'solid'), cap: make({ clippingPlanes: [] }, 'cap'), cut: make({ clippingPlanes: [this.clipTall] }, 'plant'), water: make({ transparent: true, depthWrite: false }, 'water') };
    this.capMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat.cap); this.capMesh.visible = false; this.capMesh.frustumCulled = false; this.scene.add(this.capMesh);
  }
  makeSky() {
    this.skyU = { top: { value: SKY_TOP.clone() }, low: { value: SKY_LOW.clone() }, dark: { value: DARK }, under: this.uni.uUnder, sun: { value: new V3(0.55, 0.62, 0.35).normalize() } };
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, low, dark, sun; uniform float under;
        void main(){ vec3 n = normalize(d); vec3 c = mix(low, top, pow(clamp(n.y * 1.25 + 0.05, 0.0, 1.0), 0.65));
          vec3 s = abs(n - sun); float sq = max(s.x, max(s.y, s.z)); c = mix(c, vec3(1.0, 0.97, 0.82), 1.0 - smoothstep(0.045, 0.05, sq)); c += vec3(1.0, 0.8, 0.45) * pow(max(0.0, dot(n, sun)), 22.0) * 0.35;
          gl_FragColor = vec4(mix(c, dark, under), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), m); this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky);
    const g = new THREE.BoxGeometry(1, 1, 1), cm = (this.cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, fog: false, depthWrite: true }));
    this.clouds = new THREE.InstancedMesh(g, cm, 70); this.clouds.frustumCulled = false; this.cloudAt = [];
    for (let i = 0; i < 70; i++) { const big = Math.floor(i / 5), a = big * 2.4, d = 70 + ((big * 37) % 70); this.cloudAt.push([Math.cos(a) * d + ((i * 29) % 23) - 11, 128 + (big % 3) * 5, Math.sin(a) * d + ((i * 17) % 17) - 8, 12 + ((i * 7) % 12), 3 + (i % 2), 8 + ((i * 5) % 9)]); }
    this.scene.add(this.clouds);
  }
  makeParticles() {
    this.parts = { n: 0, a: [] };
    this.partMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({}), 260);
    this.partMesh.setColorAt(0, new THREE.Color('#fff')); this.partMesh.count = 0; this.partMesh.frustumCulled = false; this.scene.add(this.partMesh);
  }
  burst(x, y, z, cols, n = 14, o = {}) {
    for (let i = 0; i < n && this.parts.a.length < 260; i++) {
      const c = cols[Math.floor(Math.random() * cols.length)] || [255, 255, 255];
      this.parts.a.push({ x: x + Math.random() * 0.8 - 0.4, y: y + Math.random() * 0.8 - 0.4, z: z + Math.random() * 0.8 - 0.4, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 1.6 + (o.up || 0.4), vz: (Math.random() - 0.5) * 2, s: 0.035 + Math.random() * 0.055, t: 0, shade: 0.65 + Math.random() * 0.45, life: 0.3 + Math.random() * 0.3, g: o.g ?? 11, c: new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace) }); const q = this.parts.a.at(-1); q.c.multiplyScalar(q.shade * (1 - this.under * 0.25));
    }
  }
  makeTrail() { // breadcrumbs, one per block walked
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ fog: false }), 240);
    m.count = 0; m.frustumCulled = false; this.trail = { line: m, pts: [], id: 0 }; this.scene.add(m);
  }
  makePicker() {
    this.picker = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), new THREE.LineBasicMaterial({ color: '#ffffff', fog: false })); this.picker.visible = false; this.scene.add(this.picker);
  }

  // ---- terrain ----
  dropSection(s) { for (const m of s) { this.scene.remove(m); m.geometry.dispose(); } }
  static geometry(b) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b.nor.map((v) => v * 127)), 3, true));
    g.setAttribute('tile', new THREE.BufferAttribute(new Uint8Array(b.tile), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(b.col.map((v) => Math.min(255, v * 212))), 3, true)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(b.glow), 1));
    g.setIndex(b.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(b.idx), 1) : new THREE.BufferAttribute(new Uint16Array(b.idx), 1));
    return g;
  }
  build(k) {
    const [cx, sy, cz] = k.split(',').map(Number), b = meshSection(this.sim.world, cx, sy, cz), old = this.sections.get(k), list = [];
    if (old) this.dropSection(old);
    for (const kind of ['solid', 'cut', 'water']) {
      if (!b[kind].n) continue;
      const m = new THREE.Mesh(View.geometry(b[kind]), this.mat[kind]);
      m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = kind === 'solid'; if (kind === 'water') m.renderOrder = 2;
      this.scene.add(m); list.push(m);
    }
    this.sections.set(k, list);
  }
  blockChanged(x, y, z, old, id, quiet, lit) {
    const R = lit ? 9 : 1;
    for (let cx = (x - R) >> 4; cx <= (x + R) >> 4; cx++) for (let cz = (z - R) >> 4; cz <= (z + R) >> 4; cz++) for (let s = Math.max(0, (y - R) >> 4); s <= Math.min(SECS - 1, (y + R) >> 4); s++) {
      const k = secKey(cx, s, cz); if (this.sections.has(k)) (quiet ? this.dirty : this.urgent).add(k);
    }
    // the column below may have gained or lost daylight
    if (!quiet) { const s = (y - 1) >> 4; if (s > 0) { const k = secKey(x >> 4, s - 1, z >> 4); if (this.sections.has(k)) this.dirty.add(k); } }
    this.capDirty = true;
  }
  stream(budget) {
    const t0 = performance.now(), ccx = Math.floor(this.cam.tx) >> 4, ccz = Math.floor(this.cam.tz) >> 4, R = this.radius;
    for (const k of this.urgent) { this.urgent.delete(k); this.dirty.delete(k); this.build(k); if (performance.now() - t0 > budget * 2) break; }
    if (this.streamAt !== ccx + ',' + ccz + ',' + R) {
      this.streamAt = ccx + ',' + ccz + ',' + R; this.want = [];
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const d = a * a + b * b; if (d <= (R + 0.4) ** 2) for (let s = SECS - 1; s >= 0; s--) if (!this.sections.has(secKey(ccx + a, s, ccz + b))) this.want.push([d + (s < 3 ? 40 : 0), secKey(ccx + a, s, ccz + b)]); }
      this.want.sort((p, q) => q[0] - p[0]);
      for (const [k, s] of this.sections) { const [cx, , cz] = k.split(',').map(Number); if ((cx - ccx) ** 2 + (cz - ccz) ** 2 > (R + 2) ** 2) { this.dropSection(s); this.sections.delete(k); this.dirty.delete(k); } }
    }
    while (performance.now() - t0 < budget) {
      const d = this.dirty.values().next().value;
      if (d !== undefined) { this.dirty.delete(d); this.build(d); continue; }
      const w = this.want.pop(); if (!w) break;
      if (!this.sections.has(w[1])) this.build(w[1]);
    }
    this.pending = this.want.length;
  }

  // ---- turtles ----
  makeTurtle(t) {
    const root = new THREE.Group(), body = new THREE.Group(), C = new THREE.Color(t.color), parts = [];
    const lit = [], L = (c) => { const m = new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0 }); lit.push(m); return m; };
    const M = { shell: L(C), shell2: L(C.clone().multiplyScalar(0.62)), hull: L('#efe6d2'), hull2: L('#c9bda3'), dark: L('#2b2730'), steel: L('#aab4c0'), wood: L('#8f6538'), eye: new THREE.MeshBasicMaterial({ color: '#8ffcff' }), gem: L('#59e6e2') };
    const box = (w, h, d, x, y, z, m, to = body) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; to.add(b); parts.push(b); return b; };
    // built facing +z
    box(0.76, 0.34, 0.78, 0, -0.14, 0, M.hull); box(0.8, 0.08, 0.82, 0, -0.02, 0, M.hull2); box(0.66, 0.08, 0.68, 0, -0.34, 0, M.dark);
    box(0.7, 0.14, 0.72, 0, 0.09, -0.02, M.shell); box(0.56, 0.12, 0.58, 0, 0.21, -0.02, M.shell); box(0.34, 0.08, 0.36, 0, 0.3, -0.02, M.shell);
    for (const [x, z] of [[-0.2, -0.24], [0.2, -0.24], [-0.2, 0.2], [0.2, 0.2]]) box(0.13, 0.03, 0.13, x, 0.275, z, M.shell2);
    box(0.16, 0.03, 0.16, 0, 0.345, -0.02, M.shell2);
    for (const s of [-1, 1]) { box(0.1, 0.2, 0.26, s * 0.4, -0.3, 0.22, M.dark); box(0.1, 0.2, 0.26, s * 0.4, -0.3, -0.22, M.dark); }
    box(0.56, 0.25, 0.06, 0, -0.13, 0.4, M.dark);
    const eyes = [box(0.11, 0.13, 0.03, -0.13, -0.11, 0.435, M.eye), box(0.11, 0.13, 0.03, 0.13, -0.11, 0.435, M.eye)]; eyes.forEach((e) => (e.castShadow = false));
    box(0.3, 0.2, 0.05, 0, -0.14, -0.4, M.steel); box(0.2, 0.03, 0.02, 0, -0.12, -0.43, M.dark);
    box(0.03, 0.2, 0.03, -0.26, 0.24, -0.26, M.dark); const tip = box(0.07, 0.07, 0.07, -0.26, 0.36, -0.26, M.eye); tip.castShadow = false;
    const arm = new THREE.Group(); arm.position.set(-0.46, -0.08, 0.02); body.add(arm);
    box(0.06, 0.08, 0.5, 0, 0, 0.12, M.wood, arm); box(0.07, 0.4, 0.09, 0, 0, 0.36, M.gem, arm); box(0.07, 0.1, 0.1, 0, 0.21, 0.29, M.gem, arm); box(0.07, 0.1, 0.1, 0, -0.21, 0.29, M.gem, arm); box(0.09, 0.14, 0.14, 0, 0, 0, M.steel, arm);
    root.add(body);
    const mark = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.2, 4), new THREE.MeshBasicMaterial({ color: C, fog: false })); mark.rotation.x = Math.PI; mark.position.y = 1; root.add(mark);
    this.scene.add(root);
    return { root, body, arm, eyes, tip, mark, x: t.x, y: t.y, z: t.z, yaw: -t.facing * Math.PI / 2, phase: t.id * 1.7, eye: M.eye, lit, blink: 0 };
  }
  updateTurtles(dt, now) {
    const sim = this.sim, lamps = this.uni.uLamps.value;
    let i = 0;
    for (const t of sim.turtles) {
      let m = this.turtles.get(t); if (!m) this.turtles.set(t, (m = this.makeTurtle(t)));
      const a = t.anim, k = a ? Math.min(1, (sim.time - a.t0) / a.dur) : 1;
      let x = t.x, y = t.y, z = t.z, yaw = -t.facing * Math.PI / 2, swing = 0, bumpX = 0, bumpY = 0, bumpZ = 0;
      if (a && k < 1) {
        if (a.op === 'move' && a.ok) { x = a.from.x + (t.x - a.from.x) * k; y = a.from.y + (t.y - a.from.y) * k; z = a.from.z + (t.z - a.from.z) * k; }
        else if (a.op === 'turnLeft' || a.op === 'turnRight') { const from = -a.from.f * Math.PI / 2, s = a.op === 'turnLeft' ? 1 : -1; yaw = from + (s * Math.PI / 2) * k; }
        else if (a.op === 'dig' || a.op === 'place' || (a.op === 'move' && !a.ok)) {
          const p = Math.sin(k * Math.PI); if (a.op === 'dig') swing = Math.sin(k * Math.PI * 2) * 1.1;
          const f = 0.1 * p, up = a.dir === 'up' ? 1 : a.dir === 'down' ? -1 : 0; if (up) bumpY = f * up; else { const s = a.dir === 'back' ? -1 : 1; bumpX = DX[t.facing] * f * s; bumpZ = DZ[t.facing] * f * s; }
        }
      }
      m.x = x; m.y = y; m.z = z; m.phase += dt;
      const idle = !t.busy, hover = Math.sin(m.phase * 2.2) * (idle ? 0.035 : 0.015);
      m.root.position.set(x + 0.5 + bumpX, y + 0.5 + this.under * 0.06 + hover + bumpY, z + 0.5 + bumpZ);
      m.body.rotation.y = yaw; m.body.rotation.x = 0;
      m.arm.rotation.x = -0.5 + swing + (a && a.op === 'dig' && k < 1 ? (a.dir === 'up' ? -0.8 : a.dir === 'down' ? 0.8 : 0) : 0);
      for (const q of m.lit) q.emissiveIntensity = this.under * 0.42; m.blink -= dt; if (m.blink < -0.12) m.blink = 2 + Math.random() * 3; const s = m.blink < 0 ? 0.15 : 1; m.eyes.forEach((e) => (e.scale.y = s));
      const c = sim.computers.get(t.id); m.eye.color.set(!c.alive ? '#4a4652' : t.fuel < 1 ? '#ff5d52' : c.running ? '#fff2a0' : '#8ffcff');
      const me = t === this.selected; m.mark.visible = me && sim.turtles.length > 1; m.mark.position.y = 0.85 + Math.sin(now * 3) * 0.06; m.mark.rotation.y = now;
      if (i < 6) lamps[i].set(x + 0.5 + DX[t.facing] * 0.4, y + 0.9, z + 0.5 + DZ[t.facing] * 0.4, 0.15 + this.under * 2.5); i++;
    }
    for (; i < 6; i++) lamps[i].w = 0;
    for (const [t, m] of this.turtles) if (t.gone) { this.scene.remove(m.root); this.turtles.delete(t); }
  }
  updateItems(now) {
    const seen = new Set();
    for (const it of this.sim.items) {
      seen.add(it.id); let m = this.items.get(it.id);
      if (!m) {
        let tex = this.itemTex.get(it.name); if (!tex) { tex = new THREE.CanvasTexture(iconCanvas(it.name)); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; this.itemTex.set(it.name, tex); }
        m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, alphaTest: 0.4, clippingPlanes: [this.clipTall] })); m.scale.setScalar(0.38); this.scene.add(m); this.items.set(it.id, m);
      }
      m.position.set(it.x + 0.5 + it.dx, it.y + 0.3 + Math.sin(now * 2.4 + it.id) * 0.06, it.z + 0.5 + it.dz);
    }
    for (const [id, m] of this.items) if (!seen.has(id)) { this.scene.remove(m); m.material.dispose(); this.items.delete(id); }
  }
  updateTrail() {
    const t = this.selected, T = this.trail; if (!t) return;
    if (T.id !== t.id) { T.id = t.id; T.pts = []; }
    const p = T.pts, l = p.at(-1); let ch = false;
    if (!l || l[0] !== t.x || l[1] !== t.y || l[2] !== t.z) { p.push([t.x, t.y, t.z]); if (p.length > 238) p.splice(0, p.length - 238); ch = true; }
    if (!ch) return;
    const M = new THREE.Matrix4(), n = p.length, m = T.line; m.material.color.set(t.color).lerp(new THREE.Color('#fff'), 0.62);
let c = 0;
    for (let i = 0; i < n - 1; i++) { // only this layer
      if (p[i][1] !== t.y) continue;
      const k = 0.05 + 0.07 * (i + 1) / n; M.makeScale(k, 0.02, k).setPosition(p[i][0] + 0.5, p[i][1] + 0.02, p[i][2] + 0.5); m.setMatrixAt(c++, M);
    }
    m.count = c; m.instanceMatrix.needsUpdate = true;
  }

  // ---- camera ----
  controls() {
    const el = this.canvas, P = new Map(), c = this.cam; let tap = null, pinch = null;
    const right = () => [Math.cos(c.yaw), -Math.sin(c.yaw)];
    const pan = (dx, dy) => { const k = c.dist / this.viewH() * 0.95, [rx, rz] = right(); c.follow = false; c.tx -= (rx * dx + Math.sin(c.yaw) * dy) * k; c.tz -= (rz * dx + Math.cos(c.yaw) * dy) * k; this.onCamera?.(); };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); tap = P.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; pinch = null; this.onTouch?.(); });
    el.addEventListener('pointermove', (e) => {
      const p = P.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
      if (P.size === 1) {
        if (p.b === 2 || e.shiftKey) pan(dx, dy);
        else if (!tap) { c.yaw -= dx * 0.0062; c.pitch = Math.min(1.52, Math.max(-0.1, c.pitch + dy * 0.0055)); }
      } else if (P.size === 2) {
        const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        if (pinch) { c.dist = Math.min(60, Math.max(3.5, c.dist * pinch.d / Math.max(20, d))); if (Math.hypot(mx - pinch.sx, my - pinch.sy) > 24 || pinch.pan) { pinch.pan = true; pan(mx - pinch.mx, my - pinch.my); } }
        pinch = { d, mx, my, sx: pinch ? pinch.sx : mx, sy: pinch ? pinch.sy : my, pan: pinch?.pan };
      }
    });
    const up = (e) => { P.delete(e.pointerId); if (tap && e.type === 'pointerup' && performance.now() - tap.t < 450) this.tap(e.clientX, e.clientY); tap = null; pinch = null; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { e.preventDefault(); c.dist = Math.min(60, Math.max(3.5, c.dist * Math.exp(e.deltaY * 0.0011))); }, { passive: false });
  }
  viewH() { return Math.max(120, this.h - (this.inset?.bottom || 0)); }
  resize(w, h, inset) {
    this.w = w; this.h = h; this.inset = inset; this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the turtle centred in the part of the screen the panel does not cover
    this.shift = { x: -(inset.left || 0) / 2 + (inset.right || 0) / 2, y: (inset.bottom || 0) / 2 - (inset.top || 0) / 2 };
    const free = Math.min(1, Math.min((w - (inset.left || 0) - (inset.right || 0)) / 420, this.viewH() / 420)); this.camera.fov = 50 / Math.max(0.55, Math.min(1, (this.viewH() / h) + 0.15)); void free;
    this.camera.updateProjectionMatrix();
  }
  updateCamera(dt) {
    const c = this.cam, t = this.selected, m = t && this.turtles.get(t);
    if (m && c.follow) { const k = this.snap ? 1e4 : 9; c.tx = ease(c.tx, m.x + 0.5, k, dt); c.ty = ease(c.ty, m.y + 0.6, k, dt); c.tz = ease(c.tz, m.z + 0.5, k, dt); }
    // slice the world open when the turtle works below ground
    const w = this.sim.world; let depth = -1;
    if (t) depth = w.surfaceAt(t.x, t.z) - t.y;
    if (depth >= 1) this.cutting = this.cutMode; else if (depth < 0 || !this.cutMode) this.cutting = false;
    if (!this.cutMode) this.cutting = false;
    this.under = this.snap ? +this.cutting : ease(this.under, this.cutting ? 1 : 0, 7, dt); if (Math.abs(this.under - +this.cutting) < 0.004) this.under = +this.cutting;
    const sliceY = this.cutting ? Math.round(m ? Math.max(t.y, Math.ceil(m.y - 0.02)) : t.y) : null;
    this.sliceY = sliceY; this.clip.constant = sliceY === null ? 1e4 : sliceY + CUT + 0.004; this.clipTall.constant = sliceY === null ? 1e4 : sliceY + 1.004;
    if (sliceY !== null) {
      const X = Math.round(c.tx), Z = Math.round(c.tz), k = [X >> 2, sliceY, Z >> 2] + '';
      if (k !== this.capKey || this.capDirty) { this.capKey = k; this.capDirty = false; this.capMesh.geometry.dispose(); this.capMesh.geometry = View.geometry(meshCap(w, X, sliceY, Z, 28)); this.capMesh.updateMatrixWorld(); }
      this.capMesh.visible = true; this.capMesh.receiveShadow = false;
    } else { this.capMesh.visible = false; this.capKey = ''; }
    // look from higher up if a hill or tree trunk is in the way
    let need = c.pitch;
    const free = (p) => { const s = Math.cos(p), dx = Math.sin(c.yaw) * s, dy = Math.sin(p), dz = Math.cos(c.yaw) * s; for (let d = 0.7; d < c.dist + 0.6; d += 0.3) { const x = Math.floor(c.tx + dx * d), y = Math.floor(c.ty - 0.42 * (1 - d / c.dist) + dy * d), z = Math.floor(c.tz + dz * d); if (sliceY !== null && y >= sliceY) break; const id = w.get(x, y, z); if (OPAQUE[id] && !BLOCKS[id].leaves) return false; } return true; };
    const floor = this.cutting ? Math.max(need, 0.85) : need; need = floor;
    while (need < 1.5 && !free(need)) need += 0.09;
    c.lift = this.snap ? need : ease(c.lift, need, 6, dt); this.snap = false;
    const p = Math.min(1.53, c.lift), cp = Math.cos(p);
    this.camera.position.set(c.tx + Math.sin(c.yaw) * cp * c.dist, c.ty + Math.sin(p) * c.dist, c.tz + Math.cos(c.yaw) * cp * c.dist);
    this.camera.lookAt(c.tx, c.ty, c.tz);
    if (this.shift) this.camera.setViewOffset(this.w, this.h, this.shift.x, this.shift.y, this.w, this.h);
  }

  // ---- picking ----
  tap(px, py) {
    const v = new THREE.Vector2((px / this.w) * 2 - 1, -(py / this.h) * 2 + 1), rc = new THREE.Raycaster(); rc.setFromCamera(v, this.camera);
    const o = rc.ray.origin, d = rc.ray.direction, w = this.sim.world;
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const st = [Math.sign(d.x), Math.sign(d.y), Math.sign(d.z)], td = [Math.abs(1 / d.x), Math.abs(1 / d.y), Math.abs(1 / d.z)], tm = [d.x > 0 ? (x + 1 - o.x) * td[0] : (o.x - x) * td[0], d.y > 0 ? (y + 1 - o.y) * td[1] : (o.y - y) * td[1], d.z > 0 ? (z + 1 - o.z) * td[2] : (o.z - z) * td[2]];
    for (let i = 0; i < 260; i++) {
      const t = this.sim.turtleAt(x, y, z); if (t) return this.onPick?.({ turtle: t });
      const id = w.get(x, y, z);
      if (id !== AIR && y >= 0 && y < H && (this.sliceY === null || y <= this.sliceY)) return this.onPick?.({ x, y, z, block: BLOCKS[id] });
      const k = tm[0] < tm[1] ? (tm[0] < tm[2] ? 0 : 2) : tm[1] < tm[2] ? 1 : 2; tm[k] += td[k]; if (k === 0) x += st[0]; else if (k === 1) y += st[1]; else z += st[2];
    }
    this.onPick?.(null);
  }
  pick(p) { this.picker.visible = !!p; if (p) this.picker.position.set(p.x + 0.5, p.y + 0.5, p.z + 0.5); }

  // ---- frame ----
  frame(dt, now) {
    this.updateTurtles(dt, now); this.updateCamera(dt); this.stream(this.frames < 4 ? 60 : this.pending ? 9 : 5); this.updateItems(now); this.updateTrail();
    const c = this.cam, u = this.under, U = this.uni; U.uTime.value = now % 1000; U.uUnder.value = u; U.uLampR.value = 9 + u * 6; U.uFocus.value.set(c.tx, c.ty, c.tz);
    const far = this.radius * 16; this.scene.fog.near = far * 0.62 + c.dist * 0.4; this.scene.fog.far = far * 0.98 + c.dist * 0.6; this.scene.fog.color.copy(SKY_LOW).lerp(DARK, u);
    this.hemi.intensity = 1.95 - u * 0.95; this.sun.intensity = 2.5 - u * 1.9; this.cloudMat.opacity = 0.8 * (1 - u); this.clouds.visible = u < 0.98;
    const s = this.skyU.sun.value, q = 4, sx = Math.round(c.tx / q) * q, sz = Math.round(c.tz / q) * q; this.sun.target.position.set(sx, c.ty, sz); this.sun.position.set(sx + s.x * 80, c.ty + s.y * 80, sz + s.z * 80);
    this.sun.castShadow = u < 0.98;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), o = new V3(), sc = new V3();
    this.cloudAt.forEach((k, i) => { const x = ((k[0] + now * 0.7 + c.tx * 0 + 160) % 320 + 320) % 320 - 160; M.compose(o.set(c.tx + x, k[1], c.tz + k[2]), Q, sc.set(k[3], k[4], k[5])); this.clouds.setMatrixAt(i, M); }); this.clouds.instanceMatrix.needsUpdate = true;
    const a = this.parts.a, w = this.sim.world; let n = 0;
    for (let i = a.length - 1; i >= 0; i--) { const p = a[i]; p.t += dt; if (p.t > p.life) { a.splice(i, 1); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.z += p.vz * dt; const ny = p.y + p.vy * dt; if (OPAQUE[w.get(Math.floor(p.x), Math.floor(ny), Math.floor(p.z))]) { p.vy *= -0.25; p.vx *= 0.6; p.vz *= 0.6; } else p.y = ny; }
    for (const p of a) { const k = p.s * Math.min(1, (p.life - p.t) * 6); M.compose(o.set(p.x, p.y, p.z), Q, sc.set(k, k, k)); this.partMesh.setMatrixAt(n, M); this.partMesh.setColorAt(n, p.c); n++; }
    this.partMesh.count = n; if (n) { this.partMesh.instanceMatrix.needsUpdate = true; this.partMesh.instanceColor.needsUpdate = true; }
    this.renderer.render(this.scene, this.camera);
    // trade resolution for smoothness on slower phones
    this.frames++; if (dt > 0.03) this.slow++; else this.slow = Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.frames > 90) { this.slow = 0; if (this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.35); this.resize(this.w, this.h, this.inset); } else if (this.radius > 3) this.radius--; else if (this.sun.shadow.mapSize.x > 1024) { this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } }
  }
  digFx(e) { this.burst(e.x + 0.5, e.y + 0.5, e.z + 0.5, swatch[e.block.id], 10); }
}
