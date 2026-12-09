// Probe: why does the first wave never connect in the headless run?
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, '..', '_ptq_test', 'package.json'));
const puppeteer = require('puppeteer-core');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(root, rel));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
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
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(base + '?autostart&god', { waitUntil: 'load' });
await page.waitForFunction('window.__game && window.__game.state === "play"', { timeout: 30000 });
await page.keyboard.down('j');
const rows = [];
for (let i = 0; i < 14; i++) {
  const s = await page.evaluate(() => {
    const g = window.__game, p = g.player;
    return {
      t: +g.time.toFixed(1),
      wave: g.wave,
      playerState: p.state,
      kills: g.kills,
      x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(2),
      alive: g.monsters.alive,
      mon: g.monsters.list.filter((m) => m.active).map((m) => ({ s: m.state, d: +Math.hypot(m.x - p.x, m.z - p.z).toFixed(2), hp: m.hp })),
    };
  });
  rows.push(s);
  await new Promise((r) => setTimeout(r, 1000));
}
await page.keyboard.up('j');
console.log(JSON.stringify(rows, null, 1));
await browser.close();
server.close();