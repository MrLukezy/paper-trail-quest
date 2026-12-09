// Probe: does R actually restart from the win card?
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, '..', '_ptq_test', 'package.json'));
const puppeteer = require('puppeteer-core');
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  fs.readFile(path.join(root, rel), (err, data) => {
    if (err) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': rel.endsWith('.js') ? 'text/javascript' : 'text/html', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.stack ? e.stack.split('\n').slice(0, 5).join(' | ') : e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(base + '?autostart&god', { waitUntil: 'load' });
await page.waitForFunction('window.__game && window.__game.state === "play"', { timeout: 30000 });
await page.evaluate(() => { window.__keys = []; window.addEventListener('keydown', (e) => window.__keys.push(e.code)); });
// jump straight to the boss and kill it
await page.evaluate(() => {
  const g = window.__game;
  g.wave = 3;
  g.queue.length = 0;
  g.monsters.spawnNear('king', g.player.x + 3, g.player.z);
  g.monsters.boss.hurt(999, 0, 0, 0, g);
  g.onKill(g.monsters.boss);
});
await page.waitForFunction('window.__game.state === "win"', { timeout: 20000 });
const before = await page.evaluate(() => ({ state: window.__game.state, stateT: +window.__game.stateT.toFixed(2), card: window.__game.hud.cardOn }));
await new Promise((r) => setTimeout(r, 1400));
await page.keyboard.press('r');
await new Promise((r) => setTimeout(r, 800));
const after = await page.evaluate(() => ({
  state: window.__game.state,
  stateT: +window.__game.stateT.toFixed(2),
  keys: window.__keys,
  pressed: [...window.__game.input.pressed],
  card: window.__game.hud.cardOn,
}));
console.log(JSON.stringify({ before, after, errs }, null, 1));
await browser.close();
server.close();