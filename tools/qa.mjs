// QA harness: serves the game, drives it with real input, and asserts the flow.
// Usage: node tools/qa.mjs [scenario]
//   flow  – title -> waves 1..3 -> boss -> win, records wave transitions
//   death – kill the player and assert the LOSE card (not the win card)
//   all   – both (default)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, '..', '_ptq_test', 'package.json'));
const puppeteer = require('puppeteer-core');
const scenario = process.argv[2] || 'all';
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8' };

const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
});

const problems = [];
const out = {};

async function newPage(query) {
  const page = await browser.newPage();
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error') logs.push(`[console] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()}`));
  await page.goto(base + query, { waitUntil: 'load' });
  await page.waitForFunction('window.__game && window.__game.time > 0.05', { timeout: 60000 });
  return { page, logs };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = (page) => page.evaluate(() => {
  const g = window.__game;
  return {
    state: g.state,
    wave: g.wave,
    queue: g.queue.length,
    alive: g.monsters.alive,
    hp: g.player.hp,
    kills: g.kills,
    score: g.score,
    boss: g.monsters.boss ? { hp: g.monsters.boss.hp, phase: g.monsters.boss.phase } : null,
    endT: g.endT,
    win: g.win,
  };
});

if (scenario === 'flow' || scenario === 'all') {
  const { page, logs } = await newPage('?autostart&god');
  const seen = [];
  let last = null;
  await page.waitForFunction('window.__game.state === "play"', { timeout: 20000 });
  const t0 = Date.now();

  // 1) real combat: swing for a while inside wave 1 and confirm kills happen
  await page.keyboard.down('j');
  while (Date.now() - t0 < 45000) {
    const s = await state(page);
    if (s.wave !== last) { seen.push({ wave: s.wave, alive: s.alive, kills: s.kills, t: +((Date.now() - t0) / 1000).toFixed(1) }); last = s.wave; }
    const near = await page.evaluate(() => {
      const g = window.__game, p = g.player;
      let best = null, bd = 1e9;
      for (const m of g.monsters.list) {
        if (!m.active) continue;
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        if (d < bd) { bd = d; best = { dx: m.x - p.x, dz: m.z - p.z, d }; }
      }
      return best;
    });
    for (const k of ['w', 'a', 's', 'd']) await page.keyboard.up(k);
    if (near) {
      if (Math.abs(near.dx) > 0.6) await page.keyboard.down(near.dx > 0 ? 'd' : 'a');
      if (Math.abs(near.dz) > 0.6) await page.keyboard.down(near.dz > 0 ? 's' : 'w');
    }
    await sleep(120);
  }
  await page.keyboard.up('j');
  for (const k of ['w', 'a', 's', 'd']) await page.keyboard.up(k);
  const afterCombat = await state(page);
  out.combat = { wave: afterCombat.wave, kills: afterCombat.kills, hp: afterCombat.hp };
  if (afterCombat.kills === 0) problems.push('combat: swinging never killed anything in wave 1');

  // 2) clear the rest of the waves quickly so the boss can arrive, then check where it spawns
  let bossSpawn = null;
  for (let i = 0; i < 400; i++) {
    const s = await state(page);
    if (s.state !== 'play') break;
    if (s.wave !== last) { seen.push({ wave: s.wave, alive: s.alive, kills: s.kills, t: +((Date.now() - t0) / 1000).toFixed(1) }); last = s.wave; }
    if (s.boss) {
      await sleep(300);
      bossSpawn = await page.evaluate(() => {
        const g = window.__game;
        return { dist: +Math.hypot(g.monsters.boss.x - g.player.x, g.monsters.boss.z - g.player.z).toFixed(2), hp: g.monsters.boss.hp };
      });
      break;
    }
    // clear the current wave without touching the director
    await page.evaluate(() => {
      const g = window.__game;
      for (const m of [...g.monsters.list]) if (m.active && !m.def.boss) { m.hurt(99, 0, 0, 0, g); g.onKill(m); }
    });
    await sleep(400);
  }
  out.bossSpawn = bossSpawn;
  if (!bossSpawn) problems.push('flow: boss never spawned');
  else if (bossSpawn.dist > 16) problems.push(`boss spawned ${bossSpawn.dist} units away from the player (too far to fight)`);

  // 3) kill the boss and expect the win card
  await page.waitForFunction('window.__game.monsters.boss', { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => {
    const g = window.__game;
    if (g.monsters.boss) { g.monsters.boss.hurt(999, 0, 0, 0, g); g.onKill(g.monsters.boss); }
  });
  await page.waitForFunction('window.__game.state === "win"', { timeout: 15000 }).catch(() => {});
  await sleep(500);
  out.win = {
    state: await page.evaluate(() => window.__game.state),
    cardTitle: await page.evaluate(() => document.getElementById('cardTitle').textContent),
    cardVisible: await page.evaluate(() => document.getElementById('card').classList.contains('on')),
    bossBarHidden: await page.evaluate(() => !document.getElementById('boss').classList.contains('on')),
  };
  if (out.win.state !== 'win') problems.push(`flow: boss killed but state is "${out.win.state}"`);
  if (!out.win.cardVisible) problems.push('flow: win card never appeared');
  if (!out.win.bossBarHidden) problems.push('flow: boss bar still visible after the fight');

  // 4) restart from the win card
  await sleep(1200);                     // R is ignored for the first 0.8 s of the end card
  await page.keyboard.press('r');
  await page.waitForFunction('window.__game.state === "play"', { timeout: 15000 }).catch(() => {});
  const re = await state(page);
  out.restart = re;
  if (re.state !== 'play') problems.push(`restart: state is "${re.state}" after pressing R`);
  if (re.wave !== -1 && re.wave > 0) problems.push(`restart: wave counter is ${re.wave}, expected a fresh run`);
  if (re.kills !== 0) problems.push(`restart: kills not cleared (${re.kills})`);

  out.flow = { waves: seen, logs };
  if (!seen.some((w) => w.wave === 2)) problems.push('flow: never reached wave 3');
  if (logs.length) problems.push(...logs.map((l) => 'flow ' + l));
  await page.close();
}

if (scenario === 'death' || scenario === 'all') {
  const { page, logs } = await newPage('?autostart');
  await page.waitForFunction('window.__game.state === "play"', { timeout: 20000 });
  // real damage, not a state poke: the first wave is already walking in
  await page.evaluate(() => {
    const g = window.__game;
    g.player.inv = 0;
    g.player.hurt(99, g.player.x + 1, g.player.z);
  });
  await page.waitForFunction('window.__game.state === "win" || window.__game.state === "lose"', { timeout: 15000 }).catch(() => {});
  await sleep(400);
  out.death = {
    state: await page.evaluate(() => window.__game.state),
    winFlag: await page.evaluate(() => window.__game.win),
    cardTitle: await page.evaluate(() => document.getElementById('cardTitle').textContent),
    cardVisible: await page.evaluate(() => document.getElementById('card').classList.contains('on')),
  };
  if (out.death.state !== 'lose') problems.push(`death: ended in state "${out.death.state}" (card "${out.death.cardTitle}") instead of lose`);
  if (logs.length) problems.push(...logs.map((l) => 'death ' + l));
  await page.close();
}

await browser.close();
server.close();
console.log(JSON.stringify(out, null, 1));
console.log(problems.length ? 'PROBLEMS:\n' + problems.map((p) => ' - ' + p).join('\n') : 'QA: PASS');
process.exit(problems.length ? 2 : 0);