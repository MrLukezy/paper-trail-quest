// Headless smoke test: serves the game, loads it in Chrome, reports console errors, takes screenshots.
// Usage: node tools/shot.mjs [outDir] [query] [script.js]
//   query e.g. "?autostart" or "?autostart&low"; script.js is evaluated in the page before the screenshot
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, '..', '_ptq_test', 'package.json'));
const puppeteer = require('puppeteer-core');
const [outDir = '_shots', query = '', scriptFile] = process.argv.slice(2);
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
const url = `http://127.0.0.1:${server.address().port}/${query}`;

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack || ''}`));
page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()}`));

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction('window.__game && window.__game.time > 0.05', { timeout: 60000 }).catch(() => logs.push('[timeout] game did not start'));
fs.mkdirSync(outDir, { recursive: true });

const shots = [];
const snap = async (name) => {
  const file = path.join(outDir, name + '.png');
  await page.screenshot({ path: file });
  shots.push(file);
};

if (scriptFile) {
  const mod = await import(pathToFileUrl(path.resolve(scriptFile)));
  await mod.default({ page, snap, wait: (ms) => new Promise((r) => setTimeout(r, ms)) });
} else {
  await new Promise((r) => setTimeout(r, 2500));
  await snap('shot');
}

const info = await page.evaluate(() => {
  const g = window.__game;
  if (!g) return null;
  const r = g.renderer.info;
  return { state: g.state, wave: g.wave, hp: g.player.hp, alive: g.monsters.alive, calls: r.render.calls, tris: r.render.triangles, programs: r.programs.length, scale: g.scale };
}).catch(() => null);
console.log(JSON.stringify(info));
console.log(logs.length ? logs.slice(0, 40).join('\n') : 'no console errors');
console.log(shots.join('\n'));
await browser.close();
server.close();

function pathToFileUrl(p) {
  return new URL('file:///' + p.replace(/\\/g, '/')).href;
}
