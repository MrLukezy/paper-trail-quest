// Debug script: is the art really in the atlas? Dumps the atlas canvas and per-piece alpha coverage.
import fs from 'node:fs';
export default async function ({ page, snap, wait }) {
  await wait(800);
  const out = await page.evaluate(() => {
    const g = window.__game;
    const a = g.art.atlas;
    const ctx = a.ctx;
    const rows = [];
    for (const [name, p] of Object.entries(g.art.pieces)) {
      const r = p.rect;
      const d = ctx.getImageData(Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)).data;
      let on = 0, n = 0;
      for (let i = 3; i < d.length; i += 4 * 37) { n++; if (d[i] > 127) on++; }
      rows.push(`${name} rect(${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}) cover=${(on / n).toFixed(2)}`);
    }
    return { size: [a.canvas.width, a.canvas.height], rows, png: a.canvas.toDataURL('image/png') };
  });
  console.log('atlas', out.size.join('x'));
  console.log(out.rows.join('\n'));
  fs.writeFileSync('_ptq_shots/atlas.png', Buffer.from(out.png.split(',')[1], 'base64'));
  console.log('wrote _ptq_shots/atlas.png');
}
