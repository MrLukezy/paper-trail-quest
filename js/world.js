// World — the page: a printed ground sheet, pop-up scenery, lantern posts, colliders.
// Everything is procedural and seeded, so the page is the same on every load.

import * as THREE from 'three';
import { paperMaterial, SHARED } from './paper.js';
import { makeStandee } from './mesh.js';
import { rng, TAU, lerp, clamp01, catmull, distToPolyline, makeCanvas, easeOutBack, easeOutCubic } from './util.js';

export const PLAY_R = 22;        // walkable radius of the clearing
export const PAGE = 46;          // half-size of the printed page
export const POST_COUNT = 6;     // lanterns to hang

const POST_R = 14.5;
const MAIN_PATH = [[0, 46], [0.4, 30], [1.4, 16], [0, 2], [-1.2, -12], [0, -24], [0, -46]];
const WEST_PATH = [[0, 2], [-7, 4], [-13, 8.5], [-17.5, 12.5]];
const EAST_PATH = [[0, 2], [8, -1.5], [15, -7], [21, -13]];
const RIVER = [[-50, -25], [-34, -29], [-18, -27], [-4, -29.5], [10, -32], [28, -28.5], [50, -31]];

/* ------------------------------------------------------------------- page */

/** Paints the whole page as one printed sheet. Canvas top = north (far), left = west. */
function paintPage(size) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const k = size / (PAGE * 2);                 // pixels per world unit
  const P = (v) => (v + PAGE) * k;
  const R = rng(90210);

  g.fillStyle = '#c6a865';
  g.fillRect(0, 0, size, size);

  // watercolour washes
  const washes = ['#b7a25c', '#aaa35f', '#d0b470', '#bd9d53', '#a3a462', '#cba95b', '#b5ad6c'];
  for (let i = 0; i < 300; i++) {
    const x = R() * size, y = R() * size, r = (1.5 + R() * R() * 11) * k;
    const col = washes[(R() * washes.length) | 0];
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col + '66');
    gr.addColorStop(1, col + '00');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // the woods beyond the clearing are a touch greener and deeper
  {
    const gr = g.createRadialGradient(P(0), P(0), (PLAY_R - 2) * k, P(0), P(0), (PLAY_R + 16) * k);
    gr.addColorStop(0, 'rgba(128, 132, 66, 0)');
    gr.addColorStop(1, 'rgba(128, 132, 66, 0.42)');
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
  }

  const line = (pts, w, style, alpha = 1) => {
    g.save();
    g.globalAlpha = alpha;
    g.strokeStyle = style;
    g.lineWidth = w * k;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(P(x), P(z)) : g.moveTo(P(x), P(z))));
    g.stroke();
    g.restore();
  };

  // river: sand bank, pale shallows, teal water, a deeper thread, white wave ticks
  const river = catmull(RIVER, false, 16);
  line(river, 8.2, '#e2d6a8', 0.45);
  line(river, 6.8, '#9cc7c2');
  line(river, 6.0, '#5e9c9a');
  line(river, 2.4, '#3f7f84', 0.3);
  g.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  g.lineWidth = 0.09 * k;
  g.lineCap = 'round';
  for (let i = 0; i < river.length; i++) {
    const [x, z] = river[i];
    const [x2, z2] = river[Math.min(i + 1, river.length - 1)];
    const dx = x2 - x, dz = z2 - z, l = Math.hypot(dx, dz) || 1;
    const tx = dx / l, tz = dz / l, nx = -tz, nz = tx;
    for (let j = 0; j < 2; j++) {
      const o = (R() - 0.5) * 4.6, len = 0.5 + R() * 0.9;
      const cx = x + nx * o + (R() - 0.5) * 0.6, cz = z + nz * o + (R() - 0.5) * 0.6;
      g.beginPath();
      g.moveTo(P(cx - tx * len), P(cz - tz * len));
      g.quadraticCurveTo(P(cx - tx * len * 0.3 + nx * 0.22), P(cz - tz * len * 0.3 + nz * 0.22), P(cx), P(cz));
      g.quadraticCurveTo(P(cx + tx * len * 0.3 - nx * 0.22), P(cz + tz * len * 0.3 - nz * 0.22), P(cx + tx * len), P(cz + tz * len));
      g.stroke();
    }
  }

  // footpaths: a tan halo, a cream ribbon, ragged torn edges
  const paths = [catmull(MAIN_PATH, false, 14), catmull(WEST_PATH, false, 12), catmull(EAST_PATH, false, 12)];
  for (const p of paths) {
    line(p, 4.3, '#d9c088', 0.35);
    line(p, 3.7, '#e8d4a6', 0.7);
    line(p, 3.2, '#f0e0b8');
  }
  for (const p of paths) {
    for (const [x, z] of p) {
      for (let j = 0; j < 5; j++) {
        const a = R() * TAU, d = 1.25 + R() * 0.75;
        g.fillStyle = R() < 0.5 ? '#f0e0b8' : '#e8d4a6';
        g.globalAlpha = 0.55 + R() * 0.4;
        g.beginPath();
        g.arc(P(x + Math.cos(a) * d), P(z + Math.sin(a) * d * 0.9), (0.25 + R() * 0.5) * k, 0, TAU);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  // plank bridge where the main path crosses the river
  {
    const x = 0, z0 = -33, z1 = -25.5, w = 3.4;
    g.fillStyle = '#8a5a3c';
    g.fillRect(P(x - w / 2 - 0.2), P(z0 - 0.2), (w + 0.4) * k, (z1 - z0 + 0.4) * k);
    g.fillStyle = '#c99a5e';
    g.fillRect(P(x - w / 2), P(z0), w * k, (z1 - z0) * k);
    g.strokeStyle = 'rgba(106, 70, 48, 0.55)';
    g.lineWidth = 0.08 * k;
    for (let z = z0 + 0.5; z < z1; z += 0.5) {
      g.beginPath();
      g.moveTo(P(x - w / 2), P(z));
      g.lineTo(P(x + w / 2), P(z));
      g.stroke();
    }
  }

  // printed flecks: tiny white flowers, grass ticks, specks
  for (let i = 0; i < 1700; i++) {
    const x = (R() * 2 - 1) * PAGE, z = (R() * 2 - 1) * PAGE;
    if (distToPolyline(x, z, river, false) < 4.4) continue;
    const px = P(x), pz = P(z), s = (0.07 + R() * 0.1) * k, t = R();
    if (t < 0.45) {
      g.fillStyle = `rgba(255, 250, 236, ${0.5 + R() * 0.4})`;
      for (let q = 0; q < 4; q++) {
        const a = (q * TAU) / 4 + 0.4;
        g.beginPath();
        g.arc(px + Math.cos(a) * s, pz + Math.sin(a) * s, s * 0.62, 0, TAU);
        g.fill();
      }
    } else if (t < 0.75) {
      g.strokeStyle = `rgba(96, 112, 58, ${0.35 + R() * 0.3})`;
      g.lineWidth = 0.05 * k;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(px - s, pz);
      g.lineTo(px - s * 0.2, pz - s * 1.6);
      g.moveTo(px + s * 0.2, pz);
      g.lineTo(px + s * 0.9, pz - s * 1.4);
      g.stroke();
    } else {
      g.fillStyle = `rgba(92, 66, 40, ${0.18 + R() * 0.2})`;
      g.beginPath();
      g.arc(px, pz, s * 0.5, 0, TAU);
      g.fill();
    }
  }

  // page margin: a pale rule, and the sheet darkening toward its edges
  g.strokeStyle = 'rgba(244, 233, 207, 0.55)';
  g.lineWidth = 0.22 * k;
  g.strokeRect(1.6 * k, 1.6 * k, size - 3.2 * k, size - 3.2 * k);
  const edge = g.createRadialGradient(size / 2, size / 2, size * 0.4, size / 2, size / 2, size * 0.74);
  edge.addColorStop(0, 'rgba(90, 58, 30, 0)');
  edge.addColorStop(1, 'rgba(90, 58, 30, 0.4)');
  g.fillStyle = edge;
  g.fillRect(0, 0, size, size);
  return c;
}

/* ------------------------------------------------------------------ world */

export class World {
  constructor(scene, art, { groundSize = 4096 } = {}) {
    this.scene = scene;
    this.art = art;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.playR = PLAY_R;
    this.colliders = [];       // { x, z, r } circles the actors cannot walk through
    this.pieces = [];          // pop-up sheets that fold up when the page opens
    this.posts = [];           // lamp posts that take a lantern
    this.glowMats = [];        // materials with a glow mask (lamp panes, windows)
    this.night = 0;
    this.t = 0;                                   // seconds since the page began to open
    this._ground(groundSize);
    this._scenery();
    this._posts();
  }

  /* ---------------------------------------------------------------- build */

  _ground(size) {
    const canvas = paintPage(size);
    this.pageCanvas = canvas;                       // kept for the Tab map
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = paperMaterial({ map: tex, tone: 0, tooth: 0.1, cloud: 0.1, normal: 0.35, scale: 0.5, trans: 0 });
    const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE * 2, PAGE * 2).rotateX(-Math.PI / 2), mat);
    page.receiveShadow = true;
    this.group.add(page);
    // the desk the page lies on, only ever seen at the edges
    const desk = new THREE.Mesh(
      new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: '#3b2a1f' }),
    );
    desk.position.y = -0.06;
    this.group.add(desk);
  }

  /** Adds one pop-up sheet. o: yaw, sway, r (collider radius), glow, jitter (unfold delay) */
  _add(name, x, z, h, o = {}) {
    const mesh = makeStandee(this.art, name, h, { sway: o.sway ?? 0, trans: o.trans ?? 0.3, tone: o.tone ?? 0.07, glow: o.glow });
    mesh.position.set(x, o.y ?? 0, z);
    mesh.rotation.y = o.yaw ?? 0;
    this.group.add(mesh);
    const u = mesh.material.userData.paper;
    u.uPaperFold.value = 0;
    this.pieces.push({ u, delay: Math.hypot(x, z) * 0.026 + (o.jitter ?? 0.25), t: 0, dur: 0.85, done: false });
    if (o.r) this.colliders.push({ x, z, r: o.r });
    if (o.glow) this.glowMats.push({ mat: mesh.material, k: o.glowK ?? 1 });
    return mesh;
  }

  _scenery() {
    const R = rng(1337);
    const paths = [catmull(MAIN_PATH, false, 8), catmull(WEST_PATH, false, 8), catmull(EAST_PATH, false, 8)];
    const river = catmull(RIVER, false, 8);
    const onPath = (x, z, d = 2.6) => paths.some((p) => distToPolyline(x, z, p, false) < d);
    const onRiver = (x, z, d = 4.6) => distToPolyline(x, z, river, false) < d;
    const taken = [];                                   // [x, z, r] footprints to keep clear
    const free = (x, z, r) => taken.every(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) > r + tr);
    const claim = (x, z, r) => taken.push([x, z, r]);

    // hand-placed landmarks
    this._add('house0', -18, 13.5, 3.7, { yaw: 0.22, r: 1.95, glow: true, jitter: 0 });
    this._add('house1', 18.5, 5.5, 3.4, { yaw: -0.28, r: 1.8, glow: true, jitter: 0.05 });
    this._add('house2', -11, -38, 3.5, { yaw: 0.1, glow: true, jitter: 0 });
    claim(-18, 13.5, 3.2);
    claim(18.5, 5.5, 3.2);
    claim(-11, -38, 3.2);
    this._add('sign', 2.4, 3.6, 1.5, { yaw: -0.1, r: 0.28 });
    this._add('sign', -2.1, -10.5, 1.5, { yaw: 0.15, r: 0.28 });
    this._add('sign', 9.8, 1.4, 1.4, { yaw: -0.2, r: 0.28 });
    this.villager = { x: -15.2, z: 15.3, mesh: this._add('villager', -15.2, 15.3, 1.12, { yaw: 0.25, r: 0.36, jitter: 0.02 }) };
    claim(-15.2, 15.3, 1.0);
    for (const [x, z, yaw] of [[-21.4, 15.8, 0.5], [-19.4, 17.6, 0.2], [21.6, 7.8, -0.6], [19.8, 9.8, -0.2]]) {
      this._add('fence', x, z, 0.78, { yaw });
    }
    for (const [x, z, name, h] of [
      [-9.5, -9, 'tree20', 3.5], [11.5, 9, 'tree21', 3.3], [-11.5, -4.5, 'tree00', 3.2], [5.2, -17, 'tree10', 3.7],
      [-5, 17, 'tree20', 3.3], [16, 14, 'tree11', 3.6], [-15, -14, 'tree21', 3.4],
      [6.2, 5.4, 'rock0', 0.8], [-6.8, -4.8, 'rock1', 0.7], [2.8, 17, 'rock0', 0.75], [-16.5, 4.6, 'rock1', 0.85],
    ]) {
      const wide = name.startsWith('rock');
      this._add(name, x, z, h, { yaw: (R() - 0.5) * 0.5, r: wide ? h * 0.55 : 0.55, sway: wide ? 0 : 0.06 });
      claim(x, z, wide ? 1.2 : 1.6);
    }

    // lantern posts are fixed; keep the scatter away from them
    for (let i = 0; i < POST_COUNT; i++) claim(Math.cos((i / POST_COUNT) * TAU) * POST_R, Math.sin((i / POST_COUNT) * TAU) * POST_R, 1.5);

    // a few groves inside the clearing; nothing tall in the southern foreground, where it would hide the traveller
    let groves = 0;
    for (let k = 0; k < 400 && groves < 18; k++) {
      const a = R() * TAU, r = 7 + Math.sqrt(R()) * (PLAY_R - 9);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (z > 3 || onPath(x, z, 3) || !free(x, z, 1.7)) continue;
      const t = R();
      const name = 'tree' + (t < 0.55 ? 2 : t < 0.8 ? 1 : 0) + (R() < 0.5 ? 0 : 1);
      this._add(name, x, z, 3.1 + R() * 1.3, { yaw: (R() - 0.5) * 0.7, r: 0.55, sway: 0.05 + R() * 0.05 });
      claim(x, z, 1.7);
      groves++;
    }

    const scatter = (n, fn, tries = 30) => {
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < tries; k++) {
          const a = R() * TAU, r = Math.sqrt(R()) * (PLAY_R - 1);
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          if (Math.hypot(x, z) < 4.5 || onPath(x, z, 2.2) || !free(x, z, 1.1)) continue;
          fn(x, z);
          claim(x, z, 1.1);
          break;
        }
      }
    };
    scatter(13, (x, z) => this._add(R() < 0.5 ? 'bush0' : 'bush1', x, z, 0.75 + R() * 0.3, { yaw: (R() - 0.5) * 0.6, sway: 0.02 }));
    scatter(30, (x, z) => this._add(R() < 0.5 ? 'tuft0' : 'tuft1', x, z, 0.42 + R() * 0.2, { yaw: (R() - 0.5) * 0.7, sway: 0.05 }));
    scatter(24, (x, z) => this._add('flower', x, z, 0.5 + R() * 0.2, { yaw: (R() - 0.5) * 0.7, sway: 0.05 }));

    // the forest edge: tall pieces stand clear of the southern foreground so they never hide the traveller
    const ring = (n, r0, r1, fn) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + R() * 0.8) / n) * TAU, r = lerp(r0, r1, R());
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (onPath(x, z, 2.6) || onRiver(x, z, 5.2) || !free(x, z, 1.4)) continue;
        fn(x, z, a);
      }
    };
    const tree = (x, z) => {
      const south = z > 5 && Math.hypot(x, z) < PLAY_R + 11;
      if (south) return this._add(R() < 0.5 ? 'bush0' : 'bush1', x, z, 0.85 + R() * 0.35, { yaw: (R() - 0.5) * 0.6, sway: 0.02 });
      const t = R();
      const name = 'tree' + (t < 0.5 ? 2 : t < 0.75 ? 1 : 0) + (R() < 0.5 ? 0 : 1);
      return this._add(name, x, z, 3.3 + R() * 1.5, { yaw: (R() - 0.5) * 0.7, sway: 0.05 + R() * 0.06 });
    };
    ring(46, PLAY_R + 2.4, PLAY_R + 9, tree);
    ring(30, PLAY_R + 10, PLAY_R + 20, tree);
    ring(26, PLAY_R + 2, PLAY_R + 14, (x, z) => this._add(R() < 0.5 ? 'bush0' : 'bush1', x, z, 0.8 + R() * 0.4, { yaw: (R() - 0.5) * 0.6, sway: 0.02 }));
    ring(18, PLAY_R + 2, PLAY_R + 16, (x, z) => this._add(R() < 0.5 ? 'rock0' : 'rock1', x, z, 0.7 + R() * 0.6, { yaw: (R() - 0.5) * 0.6 }));
    ring(34, PLAY_R + 1.5, PLAY_R + 16, (x, z) => this._add(R() < 0.5 ? 'tuft0' : 'tuft1', x, z, 0.45 + R() * 0.25, { yaw: (R() - 0.5) * 0.7, sway: 0.05 }));
    ring(16, PLAY_R + 1.5, PLAY_R + 16, (x, z) => this._add('flower', x, z, 0.5 + R() * 0.25, { yaw: (R() - 0.5) * 0.7, sway: 0.05 }));

    // reeds along both banks
    for (let i = 0; i < 26; i++) {
      const j = 4 + ((R() * (river.length - 9)) | 0);
      const [x, z] = river[j];
      const [x2, z2] = river[j + 1];
      const dx = x2 - x, dz = z2 - z, l = Math.hypot(dx, dz) || 1;
      const side = R() < 0.5 ? -1 : 1, o = 3.9 + R() * 0.9;
      const rx = x - (dz / l) * o * side, rz = z + (dx / l) * o * side;
      if (Math.abs(rx) > PAGE - 2 || Math.abs(rz) > PAGE - 2 || onPath(rx, rz, 2.4)) continue;
      this._add('reed', rx, rz, 0.9 + R() * 0.45, { yaw: (R() - 0.5) * 0.5, sway: 0.07 });
    }

    // backdrop hills
    for (let i = 0; i < 11; i++) {
      const a = ((i + R() * 0.5) / 11) * TAU, r = 39 + R() * 4;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (onRiver(x, z, 7)) continue;
      this._add('hill' + (i % 3), x, z, 5.5 + R() * 2.5, { yaw: (R() - 0.5) * 0.3, trans: 0.1, tone: 0.04, jitter: 0.1 });
    }
  }

  _posts() {
    for (let i = 0; i < POST_COUNT; i++) {
      const a = (i / POST_COUNT) * TAU;
      const x = Math.cos(a) * POST_R, z = Math.sin(a) * POST_R;
      const mesh = this._add('lamp', x, z, 2.3, { r: 0.32, glow: true, jitter: 0 });
      const light = new THREE.PointLight('#ffb45e', 0, 12, 1.8);
      light.position.set(x, 2.0, z + 0.7);
      this.group.add(light);
      this.posts.push({ i, x, z, mesh, light, lit: false, lantern: null, fly: -1, from: null, pulse: 0 });
    }
  }

  /* ------------------------------------------------------------- gameplay */

  litCount() { return this.posts.reduce((n, p) => n + (p.lit ? 1 : 0), 0); }

  /** True when (x, z) stands in the pool of light of a lit lantern. */
  litNear(x, z, r = 4.2) {
    for (const p of this.posts) if (p.lit && Math.hypot(p.x - x, p.z - z) < r) return true;
    return false;
  }

  /** True when a circle at (x, z) would overlap any piece of scenery. */
  blocked(x, z, r) {
    for (const c of this.colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return true;
    return false;
  }

  /** Nearest unlit post within reach of (x, z), or null. */
  postNear(x, z, reach = 2.3) {
    let best = null, bd = reach;
    for (const p of this.posts) {
      if (p.lit) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** The traveller hangs a lantern on a post: it flies up from the hand and settles under the lamp head. */
  hang(post, fromX, fromZ) {
    post.lit = true;
    post.fly = 0;
    post.from = { x: fromX, y: 1.5, z: fromZ };
    post.lantern = makeStandee(this.art, 'lantern', 0.58, { local: true, tone: 0, trans: 0.5, glow: true, cast: false, segY: 3 });
    post.lantern.position.set(fromX, 1.5, fromZ);
    this.group.add(post.lantern);
  }

  reset() {
    for (const p of this.posts) {
      if (p.lantern) {
        this.group.remove(p.lantern);
        p.lantern.material.dispose();
      }
      p.lantern = null;
      p.lit = false;
      p.fly = -1;
      p.pulse = 0;
      p.light.intensity = 0;
    }
  }

  /** Folds every sheet back down, ready for the page to open again. */
  close() {
    this.t = 0;
    for (const p of this.pieces) {
      p.t = 0;
      p.done = false;
      p.u.uPaperFold.value = 0;
    }
  }

  /** Pushes a walker (anything with x, z) out of the scenery and back inside the clearing. */
  resolve(p, r, clampOnly = false) {
    if (!clampOnly) {
      for (const c of this.colliders) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + r;
        if (d < min) {
          if (d < 1e-4) { p.x = c.x + min; continue; }
          p.x = c.x + (dx / d) * min;
          p.z = c.z + (dz / d) * min;
        }
      }
    }
    const d = Math.hypot(p.x, p.z), max = PLAY_R - r;
    if (d > max) {
      p.x *= max / d;
      p.z *= max / d;
    }
  }

  /* --------------------------------------------------------------- update */

  /** k: 0 = day, 1 = night. Drives lamp panes, windows, lanterns and their pools of light. */
  setNight(k, time) {
    this.night = k;
    for (const p of this.posts) {
      const f = 0.9 + 0.1 * Math.sin(time * 9 + p.i * 2.1) * Math.sin(time * 5.3 + p.i);
      p.light.intensity = p.lit ? (0.25 + k * 0.75) * 15 * f : 0;
      if (p.lantern) p.lantern.material.emissiveIntensity = 0.35 + k * 3.4 * f + p.pulse * 4;
    }
    for (const g of this.glowMats) g.mat.emissiveIntensity = k * 2.8 * g.k;
  }

  update(dt, time) {
    SHARED.uPaperTime.value = time;
    this.t += dt;
    for (const p of this.pieces) {
      if (p.done) continue;
      p.t += dt;
      const k = clamp01((p.t - p.delay) / p.dur);
      p.u.uPaperFold.value = k <= 0 ? 0 : easeOutBack(k);
      if (k >= 1) p.done = true;
    }
    for (const p of this.posts) {
      if (p.fly >= 0 && p.lantern) {
        p.fly += dt / 0.5;
        const k = easeOutCubic(clamp01(p.fly));
        const tx = p.x, ty = 1.36, tz = p.z + 0.07;
        p.lantern.position.set(lerp(p.from.x, tx, k), lerp(p.from.y, ty, k) + Math.sin(k * Math.PI) * 0.7, lerp(p.from.z, tz, k));
        p.lantern.rotation.z = Math.sin(k * Math.PI) * 0.5;
        if (p.fly >= 1) {
          p.fly = -1;
          p.pulse = 1;
          p.lantern.position.set(tx, ty, tz);
          p.lantern.rotation.z = 0;
        }
      }
      p.pulse = Math.max(0, p.pulse - dt * 1.6);
      if (p.lantern && p.fly < 0) p.lantern.rotation.z = Math.sin(time * 1.7 + p.i) * 0.07;
    }
  }
}
