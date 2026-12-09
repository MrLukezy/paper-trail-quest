// Script for tools/shot.mjs: start the game, wait for the page to open, capture day / night / fight.
export default async function ({ page, snap, wait }) {
  await wait(1500);
  await snap('01-title');
  await page.keyboard.press('Enter');
  await wait(3200);
  await snap('02-day');
  await page.evaluate(() => {
    const g = window.__game;
    for (let i = 0; i < 3; i++) g.monsters.spawnAt(i ? 'inkling' : 'brute', g.player.x + 3 + i, g.player.z - 1 + i * 1.5);
    g.monsters.spawnAt('moth', g.player.x - 4, g.player.z - 3);
  });
  await wait(1200);
  await snap('03-fight');
  await page.evaluate(() => { window.__game.nightTarget = 1; });
  await wait(3200);
  await snap('04-night');
  await page.keyboard.press('Tab');
  await wait(600);
  await snap('05-map');
  await page.keyboard.press('Tab');
  await page.evaluate(() => { const g = window.__game; g.monsters.spawnAt('king', 0, -8); });
  await wait(2600);
  await snap('06-boss');
}
