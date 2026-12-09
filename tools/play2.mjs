// Script for tools/shot.mjs: drives a whole run through the real input object (the same one the
// keyboard writes to), with a simple bot: walk at the nearest monster, swing when it is in reach,
// roll out of telegraphs, throw planes at range, light lanterns when passing them.
// Verifies that waves advance, the boss spawns, and the run can be won; logs the outcome.
export default async function ({ page, snap, wait }) {
  const log = (...a) => console.log(...a);
  await wait(600);
  await page.keyboard.press('Enter');
  await wait(2600);

  await page.evaluate(() => {
    const g = window.__game;
    const it = g.input;
    const bot = (window.__bot = { on: true, rolls: 0, swings: 0, planes: 0, t: 0 });
    const kd = (code) => { it.keys.add(code); it.pressed.add(code); };
    const ku = (code) => it.keys.delete(code);
    const ALL = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyJ', 'KeyQ', 'Space', 'KeyE', 'ShiftLeft'];
    const step = () => {
      if (!bot.on) return;
      bot.t++;
      const p = g.player;
      for (const k of ALL) ku(k);
      if (g.state === 'play' && !p.dead) {
        let best = null, bd = 1e9;
        for (const m of g.monsters.list) {
          if (!m.targetable) continue;
          const d = Math.hypot(m.x - p.x, m.z - p.z) - m.def.r;
          if (d < bd) { bd = d; best = m; }
        }
        const threat = g.monsters.list.find((m) => m.state === 'windup' && Math.hypot(m.x - p.x, m.z - p.z) < m.def.reach + 1.5);
        if (threat) {
          // leave the telegraph: step sideways from a charge, straight away from a slam
          const dx = p.x - threat.x, dz = p.z - threat.z, d = Math.hypot(dx, dz) || 1;
          let ex = dx / d, ez = dz / d;
          if (threat.kind === 'charge') { const s = bot.t % 2 ? 1 : -1; ex = -(dz / d) * s; ez = (dx / d) * s; }
          if (Math.abs(ex) > Math.abs(ez)) kd(ex > 0 ? 'KeyD' : 'KeyA'); else kd(ez > 0 ? 'KeyS' : 'KeyW');
          if (p.state === 'free' && p.rollCd <= 0) { kd('Space'); bot.rolls++; }
        } else if (best) {
          const dx = best.x - p.x, dz = best.z - p.z;
          if (bd < 2.1) { kd('KeyJ'); bot.swings++; }
          else {
            if (Math.abs(dx) > 0.5) kd(dx > 0 ? 'KeyD' : 'KeyA');
            if (Math.abs(dz) > 0.5) kd(dz > 0 ? 'KeyS' : 'KeyW');
            if (bd > 4 && bd < 12 && p.planeCd <= 0 && bot.t % 20 === 0) { kd('KeyQ'); bot.planes++; }
          }
        } else if (g.monsters.alive === 0) {
          // between waves: go and light the nearest dark lantern
          const post = g.world.posts.filter((q) => !q.lit).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
          if (post) {
            const dx = post.x - p.x, dz = post.z - p.z;
            if (Math.hypot(dx, dz) < 2.2) kd('KeyE');
            else {
              if (Math.abs(dx) > 0.4) kd(dx > 0 ? 'KeyD' : 'KeyA');
              if (Math.abs(dz) > 0.4) kd(dz > 0 ? 'KeyS' : 'KeyW');
              kd('ShiftLeft');
            }
          }
        }
      } else if (g.state === 'win' || g.state === 'lose') {
        bot.on = false;
        bot.result = g.state;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  let last = '';
  const t0 = Date.now();
  for (let i = 0; i < 220; i++) {
    await wait(1500);
    const s = await page.evaluate(() => {
      const g = window.__game, b = window.__bot;
      return {
        state: g.state, wave: g.wave, hp: g.player.hp, alive: g.monsters.alive, kills: g.kills, lit: g.world.litCount(),
        score: g.score, boss: g.monsters.boss ? Math.round(g.monsters.boss.hp) : null, t: Math.round(g.runTime), result: b.result || null,
      };
    });
    const line = JSON.stringify(s);
    if (line !== last) log(line);
    last = line;
    if (i === 5) await snap('run-a');
    if (s.boss !== null && s.boss < 22 && s.boss > 0 && !globalThis.__shotBoss) { globalThis.__shotBoss = true; await snap('run-boss'); }
    if (s.result) break;
    if (Date.now() - t0 > 290000) { log('timeout'); break; }
  }
  await wait(1500);
  await snap('run-end');
  const fin = await page.evaluate(() => {
    const b = window.__bot;
    return { result: b.result, swings: b.swings, rolls: b.rolls, planes: b.planes, card: document.getElementById('cardTitle').textContent, text: document.getElementById('cardText').textContent };
  });
  log('final', JSON.stringify(fin));
}
