// Papertrail Quest — a small pop-up-book action demo. Boot, game loop, wave director, lighting.

import * as THREE from 'three';
import { buildArt } from './art.js';
import { makeFibreTexture, SHARED, PostFX, QUALITY } from './paper.js';
import { World, POST_COUNT } from './world.js';
import { Input } from './input.js';
import { CameraRig } from './camera.js';
import { Fx } from './fx.js';
import { Player, REACH } from './player.js';
import { Monsters } from './monsters.js';
import { Pickups } from './pickups.js';
import { Hud } from './hud.js';
import { Sfx } from './audio.js';
import { clamp01, lerp, TAU } from './util.js';

const WAVES = [
  { name: '第一波', list: ['inkling', 'inkling2', 'inkling', 'inkling2'] },
  { name: '第二波', list: ['inkling', 'moth', 'inkling2', 'inkling', 'moth', 'inkling2', 'inkling'] },
  { name: '第三波', list: ['brute', 'inkling', 'moth', 'inkling2', 'moth', 'inkling', 'brute'] },
  { name: '墨王', boss: true, list: ['king'] },
];
const TALK = [
  '墨怪怕灯。挂一盏灯笼，能回一颗心。',
  '连挥三下，第三下是回旋斩。',
  '看见红圈就翻滚（空格），别硬扛。',
  '墨王冲撞前会压低身子——往侧面滚。',
  '纸飞机飞得远，但只能戳一下。',
];
const MAX_ALIVE = 7;

const DAY = { sun: [1.0, 0.93, 0.8], sunI: 2.5, sky: [1.0, 0.95, 0.86], ground: [0.69, 0.56, 0.36], hemiI: 1.15, fog: [0.8, 0.7, 0.48], grade: [1, 1, 1] };
const NIGHT = { sun: [0.6, 0.68, 1.0], sunI: 0.6, sky: [0.24, 0.29, 0.46], ground: [0.11, 0.1, 0.16], hemiI: 0.9, fog: [0.09, 0.1, 0.17], grade: [0.9, 0.94, 1.06] };

class Game {
  constructor() {
    const qs = new URLSearchParams(location.search);
    this.low = qs.has('low');
    this.god = qs.has('god');
    QUALITY.msaa = !this.low;

    this.canvas = document.getElementById('gl');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scale = this.low ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2a1d15');
    this.scene.fog = new THREE.Fog('#ccb27a', 34, 92);
    SHARED.uPaperFibre.value = makeFibreTexture(512);

    this.art = buildArt();
    this.world = new World(this.scene, this.art, { groundSize: this.low ? 2048 : 4096 });
    this.fx = new Fx(this.scene, this.art);
    this.player = new Player(this.scene, this.art);
    this.monsters = new Monsters(this.scene, this.art);
    this.pickups = new Pickups(this.scene, this.art);
    this.cam = new CameraRig(window.innerWidth / Math.max(1, window.innerHeight));
    this.input = new Input(this.canvas);
    this.sfx = new Sfx();
    this.hud = new Hud(this.world, this.player);
    this.post = new PostFX(this.renderer, { samples: QUALITY.msaa ? 4 : 0 });
    this.fx.proj = (x, y, z) => this._project(x, y, z);
    this.fx.onFloater = (sx, sy, text, cls) => this.hud.floater(sx, sy, text, cls);

    // one sun for the whole page, plus a sky fill
    const dir = SHARED.uPaperSunDir.value;
    this.sun = new THREE.DirectionalLight('#fff0d2', DAY.sunI);
    this.sun.position.set(dir.x * 60, dir.y * 60, dir.z * 60);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -36; sc.right = 36; sc.top = 36; sc.bottom = -36; sc.near = 10; sc.far = 130;
    this.sun.shadow.mapSize.set(this.low ? 1024 : 2048, this.low ? 1024 : 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    this.hemi = new THREE.HemisphereLight('#fff2dc', '#b08f5c', DAY.hemiI);
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.state = 'title';
    this.stateT = 0;
    this.time = 0;
    this.freeze = 0;
    this.nightTarget = 0;
    this.night = 0;
    this.wave = -1;
    this.queue = [];
    this.spawnT = 0;
    this.restT = 0;
    this.score = 0;
    this.kills = 0;
    this.runTime = 0;
    this.endT = 0;
    this.endWin = false;
    this.talk = 0;
    this.mouseT = 99;
    this._v = new THREE.Vector3();
    this._aim = { x: 0, z: 0 };
    this._frames = 0;
    this._slow = 0;
    this._last = performance.now();

    this.cam.snap(0, 0);
    this._applyNight(0);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pointerdown', () => this.sfx.unlock(), { passive: true });
    window.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey) this.sfx.unlock(); });
    document.addEventListener('visibilitychange', () => { this._last = performance.now(); });

    this.hud.showTitle(true);
    this.hud.setWave('');
    this.hud.setLanterns(0);
    if (qs.has('autostart')) this.start();
    requestAnimationFrame((t) => this.frame(t));
  }

  /* ---------------------------------------------------------------- setup */

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(this.scale);
    this.renderer.setSize(w, h, false);
    this.post.setSize(Math.round(w * this.scale), Math.round(h * this.scale));
    this.cam.setAspect(w / h);
  }

  _project(x, y, z) {
    const v = this._v.set(x, y, z).project(this.cam.cam);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }

  hitStop(t) { this.freeze = Math.max(this.freeze, t); }

  /* ----------------------------------------------------------------- flow */

  start() {
    if (this.state !== 'title') return;
    this.sfx.unlock();
    this.state = 'intro';
    this.stateT = 0;
    this.cam.zoomTarget = 1;
    this.cam.leadTarget = 0;
    this.player.fold = 0;
    this.hud.showTitle(false);
    this.hud.showHelp(true);
    this.hud.showHud(true);
    this.sfx.lantern();
    this.hud.toast('墨迹正从纸页里渗出来……', 3);
  }

  restart() {
    this.monsters.reset();
    this.pickups.clear();
    this.fx.clear();
    this.world.reset();
    this.world.close();
    this.player.reset(0, 0);
    this.player.fold = 0;
    this.wave = -1;
    this.queue.length = 0;
    this.restT = 0;
    this.score = 0;
    this.kills = 0;
    this.runTime = 0;
    this.endT = 0;
    this.endWin = false;
    this.hud.hideCard();
    this.hud.setBoss(null);
    this.hud.setScore(0);
    this.hud.setLanterns(0);
    this.hud.setWave('');
    this.cam.zoom = 1.4;
    this.cam.zoomTarget = 1;
    this.cam.leadTarget = 0;
    this.state = 'intro';
    this.stateT = 0;
    this.sfx.lantern();
  }

  _beginWave() {
    if (this.wave + 1 >= WAVES.length) return;      // the king is the last wave; nothing follows it
    this.wave++;
    const w = WAVES[this.wave];
    this.queue = w.list.slice();
    this.spawnT = 0.2;
    this.hud.setWave(w.name, `${this.wave + 1} / ${WAVES.length}`);
    if (w.boss) {
      // the king climbs out of the page right beside the traveller, not at the far rim of the clearing
      const a = Math.random() * TAU;
      const r = 8.5 + Math.random() * 1.5;
      const bx = this.player.x + Math.cos(a) * r;
      const bz = this.player.z + Math.sin(a) * r;
      const boss = this.monsters.spawnNear('king', bx, bz) || this.monsters.spawnAt('king', 0, -(this.world.playR - 4.5));
      this.queue.length = 0;
      this.sfx.boss();
      this.cam.kick(0.6);
      this.hud.toast('墨王从纸页里站了起来', 3.2);
    } else {
      this.sfx.wave();
      this.hud.toast(`${w.name} · 墨怪来了`, 2.4);
    }
  }

  _director(dt) {
    if (this.state !== 'play') return;
    if (this.restT > 0) {
      this.restT -= dt;
      if (this.restT <= 0) this._beginWave();
      return;
    }
    if (this.wave < 0) return;
    if (this.queue.length) {
      this.spawnT -= dt;
      if (this.spawnT <= 0 && this.monsters.alive < MAX_ALIVE) {
        this.monsters.spawn(this.queue.shift(), this.world);
        this.spawnT = 0.55;
      }
    } else if (this.monsters.alive === 0 && this.endT <= 0 && !WAVES[this.wave].boss) {
      this.restT = 3.4;
      this.hud.toast('这一波散了。歇口气，去点盏灯吧。', 3);
      this.sfx.wave();
    }
  }

  onKill(m) {
    this.kills++;
    this.score += m.def.score;
    this.hud.setScore(this.score);
    if (!m.def.boss && m.def.mass < 2 && Math.random() < 0.16) this.pickups.drop(m.x, m.z);
    if (m.def.mass >= 2 && !m.def.boss) this.pickups.drop(m.x, m.z);
    if (m.def.boss) {
      // the king's ink goes dry: every blot still standing folds back into the page
      for (const o of this.monsters.list) if (o !== m && o.active) o.hurt(99, 0, 0, 0, this);
      this.endT = 2.6;
      this.endWin = true;
      this.sfx.win();
      this.hud.setBoss(null);
    }
  }

  onPlayerHurt(dmg) {
    void dmg;
    this.cam.kick(0.7);
    this.hud.flashDamage();
    this.sfx.hurt();
    this.hitStop(0.07);
  }

  _end(win) {
    this.state = win ? 'win' : 'lose';
    this.stateT = 0;
    this.hud.showHelp(false);
    if (this.hud.mapOpen) this.hud.toggleMap(false);
    const lit = this.world.litCount();
    const t = Math.round(this.runTime);
    const mm = Math.floor(t / 60), ss = String(t % 60).padStart(2, '0');
    const stats = `灯笼 <b>${lit} / ${POST_COUNT}</b> · 击退 <b>${this.kills}</b> · 用时 <b>${mm}:${ss}</b> · 得分 <b>${this.score}</b>`;
    if (win) this.hud.showCard('墨迹散尽', `纸页干了，灯笼还亮着。<br>${stats}`, '<kbd>R</kbd> / 点击 再走一趟');
    else {
      this.sfx.lose();
      this.hud.showCard('纸页被墨吞没', `你倒在了${this.wave >= 0 ? WAVES[this.wave].name : '路上'}。<br>${stats}`, '<kbd>R</kbd> / 点击 重新开始');
    }
  }

  /* --------------------------------------------------------------- update */

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const real = Math.max(0, (now - this._last) / 1000);
    const raw = Math.min(0.05, real);
    this._last = now;
    this.dtReal = real;
    this._adapt(raw);
    let dt = raw;
    if (this.freeze > 0) { this.freeze -= raw; dt = raw * 0.05; }
    this.update(dt, raw);
    this.post.render(this.scene, this.cam.cam, this.time);
    this.input.endFrame();
  }

  /** Drops the resolution once if the first seconds run badly (integrated GPUs, software GL). */
  _adapt(raw) {
    if (this.low || this.scale <= 1 || this._frames > 240) return;
    this._frames++;
    if (this._frames < 40) return;
    if (raw > 0.03) this._slow++;
    if (this._frames === 240 && this._slow > 120) {
      this.scale = 1;
      this.resize();
    }
  }

  update(dt, raw) {
    const inp = this.input, p = this.player;
    this.time += dt;
    this.stateT += Math.min(0.25, this.dtReal || raw);   // wall-clock, so the end-card gate is not fps-bound
    this.mouseT += raw;

    // keys that work everywhere
    if (inp.hit('KeyM')) this.hud.toast(this.sfx.toggleMusic() ? '音乐：开' : '音乐：关', 1.4);
    if (inp.hit('KeyV') && this.state !== 'title') this.hud.toast('视角：' + this.cam.nextView(), 1.4);
    if (inp.hit('KeyN')) { this.nightTarget = this.nightTarget > 0.5 ? 0 : 1; this.hud.toast(this.nightTarget ? '入夜' : '天亮', 1.4); }
    if (inp.hit('Tab') && (this.state === 'play' || this.state === 'intro')) this.hud.toggleMap();
    if ((inp.hit('Escape') || inp.hit('KeyP')) && (this.state === 'play' || this.state === 'paused')) {
      if (this.state === 'play') { this.state = 'paused'; this.hud.showCard('暂停', '纸页先合上一会儿。', '<kbd>Esc</kbd> 继续'); }
      else { this.state = 'play'; this.hud.hideCard(); }
    }
    if (inp.mouse.has && inp.mouse.hit) this.mouseT = 0;

    if (this.state === 'title') {
      if (inp.mouse.hit || inp.hit('Enter') || inp.hit('Space')) this.start();
    } else if (this.state === 'intro') {
      p.fold = clamp01(this.stateT / 0.55);
      if (this.stateT > 1.3) { this.state = 'play'; this.restT = 0.6; }
    } else if (this.state === 'play') {
      this.runTime += dt;
      this._director(dt);
      if (this.endT > 0) {
        this.endT -= dt;
        if (this.endT <= 0) this._end(this.endWin);
      } else if (p.dead && p.fold <= 0) {
        this.endT = 0.9;
        this.endWin = false;
      }
    } else if (this.state === 'win' || this.state === 'lose') {
      if (this.stateT > 0.8 && (inp.hit('KeyR') || inp.hit('Enter') || inp.mouse.hit)) this.restart();
    }

    const playing = this.state === 'play' || this.state === 'intro';
    if (this.state === 'paused') dt = 0;

    // movement is relative to the camera: screen-right is the camera's right on the page
    const ax = playing ? inp.axes() : { x: 0, z: 0 };
    const b = this.cam.basis();
    const it = {
      mx: ax.x * b.rx + ax.z * b.fx,
      mz: ax.x * b.rz + ax.z * b.fz,
      run: inp.running,
      slow: inp.slow,
      roll: playing && inp.hit('Space'),
      attack: playing && (inp.mouse.down || inp.down('KeyJ')),
      plane: playing && (inp.mouse.right || inp.hit('KeyQ')),
      aim: null,
    };
    if (playing && !p.dead) {
      const byMouse = inp.mouse.down || inp.mouse.hit || inp.mouse.right;
      if (byMouse && this.cam.pick(inp.mouse.x, inp.mouse.y, this._aim)) {
        it.aim = this._aim;
      } else if (it.attack || it.plane) {
        // keyboard swing: face the nearest monster if one is in reach
        const m = this.monsters.nearest(p.x, p.z, REACH + 1.6);
        if (m) { this._aim.x = m.x; this._aim.z = m.z; it.aim = this._aim; }
        else if (this.mouseT < 2 && this.cam.pick(inp.mouse.x, inp.mouse.y, this._aim)) it.aim = this._aim;
      }
    }
    if (this.god && !p.dead) p.hp = p.maxHp;
    if (this.state !== 'paused') {
      p.update(dt, this.time, it, this);
      this.monsters.update(dt, this.time, this);
      this.pickups.update(dt, this.time, p, this.fx) && this.sfx.pickup();
      this.world.update(dt, this.time);
      this.fx.update(dt, this.time, p.x, p.z);
    }

    this._interact(playing && !p.dead && p.state === 'free');
    this._light(raw);
    this.cam.update(raw, p.x, p.z);
    this.hud.update(raw);
    if (this.monsters.boss && this.monsters.boss.active) this.hud.setBoss(this.monsters.boss);
    this.hud.drawMap({ monsters: this.monsters.list });
  }

  _interact(can) {
    const p = this.player;
    let prompt = '';
    const post = this.world.postNear(p.x, p.z, 2.5);
    const v = this.world.villager;
    const nearV = Math.hypot(v.x - p.x, v.z - p.z) < 2.5;
    if (can && post) {
      prompt = '挂灯笼';
      if (this.input.hit('KeyE')) {
        this.world.hang(post, p.x, p.z);
        this.sfx.lantern();
        p.heal(1);
        this.score += 25;
        this.hud.setScore(this.score);
        this.hud.setLanterns(this.world.litCount());
        this.fx.burst(post.x, 1.6, post.z, 14, '#ffc45a', { speed: 2.6, up: 3.4, life: 1.2 });
        this.fx.floater(post.x, 2.6, post.z, p.hp < p.maxHp ? '+1' : '灯火', 'heal');
        this.hud.toast(this.world.litCount() >= POST_COUNT ? '六盏灯都亮了。' : '灯亮了，暖了一点。', 2.2);
      }
    } else if (can && nearV) {
      prompt = '交谈';
      if (this.input.hit('KeyE')) {
        this.hud.toast(TALK[this.talk++ % TALK.length], 3.6);
        this.sfx.pickup();
      }
    }
    this.hud.setPrompt(prompt);
  }

  _light(dt) {
    if (this.night !== this.nightTarget) {
      const step = dt / 2.2;
      this.night = this.night < this.nightTarget ? Math.min(this.nightTarget, this.night + step) : Math.max(this.nightTarget, this.night - step);
      this._applyNight(this.night);
    }
    this.world.setNight(this.night, this.time);
    this.player.setNight(this.night);
  }

  _applyNight(k) {
    const e = k * k * (3 - 2 * k);
    const mix = (a, b) => lerp(a, b, e);
    this.sun.color.setRGB(mix(DAY.sun[0], NIGHT.sun[0]), mix(DAY.sun[1], NIGHT.sun[1]), mix(DAY.sun[2], NIGHT.sun[2]));
    this.sun.intensity = mix(DAY.sunI, NIGHT.sunI);
    this.hemi.color.setRGB(mix(DAY.sky[0], NIGHT.sky[0]), mix(DAY.sky[1], NIGHT.sky[1]), mix(DAY.sky[2], NIGHT.sky[2]));
    this.hemi.groundColor.setRGB(mix(DAY.ground[0], NIGHT.ground[0]), mix(DAY.ground[1], NIGHT.ground[1]), mix(DAY.ground[2], NIGHT.ground[2]));
    this.hemi.intensity = mix(DAY.hemiI, NIGHT.hemiI);
    this.scene.fog.color.setRGB(mix(DAY.fog[0], NIGHT.fog[0]), mix(DAY.fog[1], NIGHT.fog[1]), mix(DAY.fog[2], NIGHT.fog[2]));
    this.scene.background.copy(this.scene.fog.color);
    this.post.uniforms.uGrade.value.set(mix(DAY.grade[0], NIGHT.grade[0]), mix(DAY.grade[1], NIGHT.grade[1]), mix(DAY.grade[2], NIGHT.grade[2]));
    SHARED.uPaperSunCol.value.setRGB(this.sun.color.r, this.sun.color.g, this.sun.color.b);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    window.__game = new Game();
  } catch (err) {
    console.error(err);
    const d = document.getElementById('lost');
    d.style.display = 'flex';
    d.textContent = '这张纸页需要 WebGL2 才能翻开：' + (err && err.message ? err.message : err);
  }
});
