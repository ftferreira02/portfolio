import { expect, test } from '@playwright/test';
import { chooseWinner } from './padel-helpers';

test('partner bonus unlock, rewind removal and replay', async ({page}) => {
  test.setTimeout(90000);
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto('/padel');
  const match = page.locator('.padel-match');
  await expect(match).toHaveAttribute('data-ready', 'true', {timeout: 20000});
  await expect(match.locator('.bug')).toContainText('Ferreira / You');
  for (let beat = 0; beat < 16; beat++) {
    await expect(match).toHaveAttribute('data-beat', String(beat));
    const choice = page.locator('dialog[open] [data-shot]');
    if (await choice.count()) await chooseWinner(page);
    else await page.locator('[data-match="next"]').click();
  }
  await expect(match).toHaveAttribute('data-tie-break', 'true');
  await expect(match.locator('.l3 h2')).toHaveText('Secret bonus point unlocked');
  await expect(match.locator('[data-match=ptsA]')).toHaveText('4');
  await expect(match.locator('[data-match=ptsB]')).toHaveText('0');
  await expect(match.locator('.progress i:not([hidden])')).toHaveCount(5);
  await page.locator('[data-match="back"]').click();
  await expect(match).toHaveAttribute('data-beat', '15');
  await page.locator('[data-shot="vibora"]').click();
  await expect(match).toHaveAttribute('data-tie-break', 'false');
  await expect(match.locator('.progress i:not([hidden])')).toHaveCount(4);
  await expect(match.locator('.l3 h2')).toHaveText("Let's talk");
  await expect(match.locator('[data-match="ptsA"]')).toHaveText('3');
  await expect(match.locator('[data-match="ptsB"]')).toHaveText('1');
  await expect(match.locator('[data-match=card]')).toContainText('We won 3–1.');
  await expect(match.getByRole('button', {name: 'Download scorecard'})).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1)).toBe(true);
  await page.getByRole('button', {name: 'Play again'}).click();
  await expect(match).toHaveAttribute('data-beat', '0');
  await expect(match).toHaveAttribute('data-tie-break', 'false');
});

test('scene follows explicit and system themes while captions are static', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce', colorScheme: 'light'});
  await page.goto('/padel');
  const match = page.locator('.padel-match');
  await expect(match).toHaveAttribute('data-ready', 'true', {timeout: 20000});
  await expect(match).toHaveAttribute('data-scene-time', 'day');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await expect(match).toHaveAttribute('data-scene-time', 'night');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await expect(match).toHaveAttribute('data-scene-time', 'day');
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });
  await page.emulateMedia({colorScheme: 'dark'});
  await expect(match).toHaveAttribute('data-scene-time', 'night');
});

test('bonus ends with numeric score and partner result', async ({page}) => {
  test.setTimeout(90000); // clicks through all 25 shots
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto('/padel');
  const match = page.locator('.padel-match');
  await expect(match).toHaveAttribute('data-ready', 'true', {timeout: 20000});
  for (let beat = 0; beat < 25; beat++) {
    await expect(match).toHaveAttribute('data-beat',String(beat));
    if (beat === 24) await expect(page.locator('dialog[open]')).toContainText('The crowd is on its feet');
    const choices = page.locator('dialog[open] [data-shot]');
    if (await choices.count()) await chooseWinner(page);
    else await page.locator('[data-match=next]').click();
  }
  await expect(match.locator('[data-match=ptsA]')).toHaveText('5');
  await expect(match.locator('[data-match=card]')).toContainText('We won 5–0.');
  await expect(match.locator('[data-match=callout]')).not.toContainText('Game');
});

test('losing the tie-break finish keeps the bonus and scores it to the opponents', async ({page}) => {
  test.setTimeout(90000); // clicks through all 25 shots
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto('/padel');
  const match = page.locator('.padel-match');
  await expect(match).toHaveAttribute('data-ready', 'true', {timeout: 20000});
  for (let beat = 0; beat < 24; beat++) {
    await expect(match).toHaveAttribute('data-beat', String(beat));
    const choices = page.locator('dialog[open] [data-shot]');
    if (await choices.count()) await chooseWinner(page);
    else await page.locator('[data-match=next]').click();
  }
  await expect(match).toHaveAttribute('data-beat', '24');
  await page.locator('dialog[open] [data-shot="flat"]').click();
  await expect(match).toHaveAttribute('data-tie-break', 'true');
  await expect(match.locator('[data-match=card]')).toContainText('We won 4–1.');
  await page.locator('[data-match=back]').click();
  await page.locator('dialog[open] [data-shot="smash"]').click();
  await expect(match.locator('[data-match=card]')).toContainText('We won 5–0.');
});

test('shots aimed at the same corner keep their numbers apart', async ({page, isMobile}) => {
  test.skip(isMobile, 'phones have no rings on the court');
  test.setTimeout(90000);
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/projects/quests');
  await page.evaluate(() => sessionStorage.setItem('padel:resume', JSON.stringify({at: 12, point: 3, finished: false, choices: [[2, 'volley'], [7, 'bajada']]})));
  await page.goto('/padel');
  await expect(page.locator('.padel-match')).toHaveAttribute('data-ready', 'true', {timeout: 20000});
  const rings = page.locator('[data-match=targets] [data-target]');
  await expect(rings).toHaveCount(3, {timeout: 20000});
  await expect(async () => {
    const spots = await rings.evaluateAll((all) => all.map((ring) => { const m = new DOMMatrix(getComputedStyle(ring).transform); return [m.e, m.f]; }));
    for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) {
      expect(Math.abs(spots[i][0] - spots[j][0]) > 63 || Math.abs(spots[i][1] - spots[j][1]) >= 40, JSON.stringify(spots)).toBe(true);
    }
  }).toPass({timeout: 20000});
});
