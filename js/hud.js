// HUD: the little paper tags over the page (hearts, lantern count, wave, boss bar), prompts,
// damage numbers, the title card, the Tab map and the end cards. Plain DOM over the canvas.

import { TAU } from './util.js';
import { POST_COUNT } from './world.js';

const $ = (id) => document.getElementById(id);
const HEART = '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C3.5 14.6 1 10.4 1 6.8 1 3.6 3.5 1 6.5 1 9 1 11 2.6 12 4.6 13 2.6 15 1 17.5 1 20.5 1 23 3.6 23 6.8c0 3.6-2.5 7.8-11 14.2z"/></svg>';
const LANTERN = '<svg viewBox="0 0 20 26" aria-hidden="true"><rect x="5" y="1" width="10" height="3.5" rx="1"/><ellipse cx="10" cy="13" rx="8" ry="9.5"/><rect x="5" y="21.5" width="10" height="3.5" rx="1"/></svg>';

export class Hud {
  constructor(world, player) {
    this.world = world;
    this.player = player;
    this.el = {
      hud: $('hud'), hearts: $('hearts'), lanterns: $('lanterns'), wave: $('wave'), score: $('score'),
      prompt: $('prompt'), floaters: $('floaters'), boss: $('boss'), bossFill: $('bossFill'), bossName: $('bossName'),
      title: $('title'), help: $('help'), toast: $('toast'), map: $('map'), mapCanvas: $('mapCanvas'),
      card: $('card'), cardTitle: $('cardTitle'), cardText: $('cardText'), cardHint: $('cardHint'),
      damage: $('damage'), hudLanterns: $('hudLanterns'),
    };
    this._hp = -1;
    this._lan = -1;
    this._prompt = '';
    this._toastT = 0;
    this.mapOpen = false;
    this.mapCtx = this.el.mapCanvas.getContext('2d');
    this.mapBg = null;
    this.setHearts(player.hp, player.maxHp);
  }

  /* ---------------------------------------------------------------- tags */

  setHearts(hp, max) {
    if (hp === this._hp) return;
    this._hp = hp;
    let h = '';
    for (let i = 0; i < max; i++) h += `<i class="${i < hp ? 'on' : 'off'}">${HEART}</i>`;
    this.el.hearts.innerHTML = h;
  }

  setLanterns(n) {
    if (n === this._lan) return;
    this._lan = n;
    this.el.lanterns.innerHTML = `${LANTERN}<b>${n}</b><span>/ ${POST_COUNT}</span>`;
  }

  setWave(text, sub = '') {
    this.el.wave.innerHTML = text ? `<b>${text}</b>${sub ? `<span>${sub}</span>` : ''}` : '';
    this.el.wave.parentElement.classList.toggle('on', !!text);
  }

  setScore(n) {
    this.el.score.textContent = n ? String(n).padStart(4, '0') : '';
    this.el.score.parentElement.classList.toggle('on', !!n);
  }

  setPrompt(text) {
    if (text === this._prompt) return;
    this._prompt = text;
    this.el.prompt.innerHTML = text ? `<kbd>E</kbd> ${text}` : '';
    this.el.prompt.classList.toggle('on', !!text);
  }

  toast(text, dur = 2.6) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    this._toastT = dur;
  }

  floater(sx, sy, text, cls) {
    const d = document.createElement('span');
    d.className = 'floater ' + (cls || '');
    d.textContent = text;
    d.style.left = sx + 'px';
    d.style.top = sy + 'px';
    this.el.floaters.appendChild(d);
    setTimeout(() => d.remove(), 900);
  }

  setBoss(m) {
    if (!m) { this.el.boss.classList.remove('on'); return; }
    this.el.boss.classList.add('on');
    this.el.bossFill.style.transform = `scaleX(${Math.max(0, m.hp / m.maxHp)})`;
    this.el.bossName.textContent = m.enraged ? 'The Ink King · enraged' : 'The Ink King';
  }

  flashDamage() {
    const d = this.el.damage;
    d.classList.remove('on');
    void d.offsetWidth;                 // restart the CSS animation
    d.classList.add('on');
  }

  /* --------------------------------------------------------------- cards */

  showTitle(on) { this.el.title.classList.toggle('on', on); }
  showHelp(on) { this.el.help.classList.toggle('on', on); }
  showHud(on) { this.el.hud.classList.toggle('on', on); }

  showCard(title, text, hint) {
    this.el.cardTitle.textContent = title;
    this.el.cardText.innerHTML = text;
    this.el.cardHint.innerHTML = hint || '';
    this.el.card.classList.add('on');
  }
  hideCard() { this.el.card.classList.remove('on'); }
  get cardOn() { return this.el.card.classList.contains('on'); }

  /* ----------------------------------------------------------------- map */

  toggleMap(force) {
    this.mapOpen = force === undefined ? !this.mapOpen : force;
    this.el.map.classList.toggle('on', this.mapOpen);
    return this.mapOpen;
  }

  drawMap(extra) {
    if (!this.mapOpen) return;
    const c = this.el.mapCanvas, g = this.mapCtx;
    const W = c.width, H = c.height;
    if (!this.mapBg) {
      // the printed page itself, reduced, with the clearing ring drawn on top
      const bg = document.createElement('canvas');
      bg.width = W; bg.height = H;
      const b = bg.getContext('2d');
      b.drawImage(this.world.pageCanvas, 0, 0, W, H);
      const k = W / 92;
      b.strokeStyle = 'rgba(184, 57, 46, 0.85)';
      b.lineWidth = 2;
      b.setLineDash([7, 5]);
      b.beginPath();
      b.arc(W / 2, H / 2, this.world.playR * k, 0, TAU);
      b.stroke();
      this.mapBg = bg;
    }
    g.drawImage(this.mapBg, 0, 0);
    const k = W / 92;
    const X = (x) => W / 2 + x * k, Y = (z) => H / 2 + z * k;
    for (const p of this.world.posts) {
      g.beginPath();
      g.arc(X(p.x), Y(p.z), 7, 0, TAU);
      g.fillStyle = p.lit ? '#ffc45a' : 'rgba(251, 246, 234, 0.9)';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = p.lit ? '#8f2a22' : '#5a3a28';
      g.stroke();
    }
    for (const m of extra.monsters) {
      g.beginPath();
      g.arc(X(m.x), Y(m.z), m.def.boss ? 8 : 4, 0, TAU);
      g.fillStyle = m.def.boss ? '#2a2422' : '#b8392e';
      g.fill();
    }
    const p = this.player;
    g.save();
    g.translate(X(p.x), Y(p.z));
    g.rotate(-p.yaw);
    g.beginPath();
    g.moveTo(0, -10); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8);
    g.closePath();
    g.fillStyle = '#fbf6ea';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#3a2a20';
    g.stroke();
    g.restore();
  }

  /* --------------------------------------------------------------- update */

  update(dt) {
    this.setHearts(this.player.hp, this.player.maxHp);
    if (this._toastT > 0) {
      this._toastT -= dt;
      if (this._toastT <= 0) this.el.toast.classList.remove('on');
    }
  }
}
