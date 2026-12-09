// Hearts dropped by monsters: a paper scrap that bobs until the traveller picks it up.

import { makeStandee, makeDecal } from './mesh.js';

export class Pickups {
  constructor(scene, art, max = 8) {
    this.list = [];
    for (let i = 0; i < max; i++) {
      const mesh = makeStandee(art, 'heart', 0.42, { local: true, tone: 0, trans: 0.3, cast: false, segY: 2 });
      const shadow = makeDecal(art, 'shadow', 0.6, 0.36);
      mesh.visible = false;
      shadow.visible = false;
      scene.add(mesh, shadow);
      this.list.push({ mesh, shadow, on: false, x: 0, z: 0, t: 0, life: 0 });
    }
  }

  drop(x, z, life = 14) {
    const p = this.list.find((q) => !q.on);
    if (!p) return;
    p.on = true;
    p.x = x; p.z = z;
    p.t = 0;
    p.life = life;
    p.mesh.visible = true;
    p.shadow.visible = true;
    p.mesh.rotation.y = (Math.random() - 0.5) * 0.8;
  }

  clear() {
    for (const p of this.list) { p.on = false; p.mesh.visible = false; p.shadow.visible = false; }
  }

  /** Returns true when a heart was collected this frame. */
  update(dt, time, player, fx) {
    let got = false;
    for (const p of this.list) {
      if (!p.on) continue;
      p.t += dt;
      const d = Math.hypot(player.x - p.x, player.z - p.z);
      if (!player.dead && player.hp < player.maxHp) {
        if (d < 1.9) { p.x += ((player.x - p.x) / (d || 1)) * 7 * dt; p.z += ((player.z - p.z) / (d || 1)) * 7 * dt; }
        if (d < 0.75) {
          player.heal(1);
          fx.burst(p.x, 0.7, p.z, 8, '#f7bfcd', { speed: 2.4, up: 3 });
          fx.floater(p.x, 1.5, p.z, '+1', 'heal');
          got = true;
          p.t = p.life + 1;
        }
      }
      if (p.t >= p.life) { p.on = false; p.mesh.visible = false; p.shadow.visible = false; continue; }
      const pop = Math.min(1, p.t / 0.25);
      const blink = p.life - p.t < 3 && Math.floor(time * 10) % 2 === 0;
      p.mesh.visible = !blink;
      p.mesh.position.set(p.x, 0.42 + Math.abs(Math.sin(p.t * 3.2)) * 0.22, p.z);
      p.mesh.scale.setScalar(pop * (1 + Math.sin(p.t * 6) * 0.05));
      p.mesh.rotation.y = Math.sin(p.t * 2) * 0.5;
      p.shadow.position.set(p.x, 0.021, p.z);
      p.shadow.material.opacity = 0.8;
    }
    return got;
  }
}
