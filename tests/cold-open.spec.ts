import { expect, test, type Page } from '@playwright/test';

// The cold open plays on every load, except in automated browsers, where it would
// stand in front of every other test. `?coldOpen=1` plays it; `asPlayer` tests the
// real rule.
const state = (page: Page) => page.evaluate(() => JSON.parse((window as any).render_game_to_text?.() ?? '{}'));
const active = (page: Page, key: string) => page.evaluate((k) => Boolean((window as any).__birdSquadGame?.scene.isActive(k)), key);
const atTitle = (page: Page) => expect.poll(async () => await active(page, 'MenuScene') && !await active(page, 'ColdOpenScene'), { timeout: 20_000 }).toBe(true);
const atGate = (page: Page) => expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toBe('gate');
const advance = (page: Page, ms: number) => page.evaluate((value) => (window as any).advanceTime(value), ms);
/** A fingerprint of the picture on screen. */
const picture = (page: Page) => page.evaluate(() => {
  const { context, width, height } = (window as any).__birdSquadGame.scene.getScene('ColdOpenScene').sheet;
  return new Uint32Array(context.getImageData(0, 0, width, height).data.buffer).reduce((sum: number, color: number) => (Math.imul(sum, 31) + color) | 0, 7);
});
const asPlayer = (page: Page) => page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));

function watch(page: Page) {
  const seen = { errors: [] as string[], film: 0 };
  page.on('pageerror', (error) => seen.errors.push(error.message));
  page.on('request', (request) => { if (/cold-open|film-(?:worker|frame)/.test(request.url())) seen.film += 1; });
  return seen;
}

test('plays from one press to a working title, with no words and no stops', async ({ page }) => {
  const seen = watch(page);
  await page.goto('./?coldOpen=1');
  await atGate(page);
  await page.keyboard.press('m');
  expect((await state(page)).phase).toBe('gate');
  await page.keyboard.press('m');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).phase).toBe('playing');
  expect(await page.evaluate(() => (window as any).__birdSquadAudio().music.active)).toBe(false);
  await expect.poll(async () => (await state(page)).picture).toBe('high-roost');
  await advance(page, 3000);
  expect((await state(page)).shot).toBe('high-roost');
  // Nothing is written on the film but Skip.
  const words = () => page.evaluate(() => {
    const walk = (list: any[]): any[] => list.flatMap((o) => [o, ...walk(o.list ?? [])]);
    return walk((window as any).__birdSquadGame.scene.getScene('ColdOpenScene').children.list).filter((o) => o.type === 'Text' && o.alpha > 0).map((o) => o.text);
  });
  expect(await words()).toEqual(['Skip']);
  // Pressing during the film neither stops it nor moves it along.
  const before = (await state(page)).time;
  await page.keyboard.press('Space');
  await page.mouse.click(400, 360);
  await advance(page, 24_000);
  const later = await state(page);
  expect(later.phase).toBe('playing');
  expect(later.time - before).toBeGreaterThan(23.9);
  expect(later.time - before).toBeLessThan(30);
  expect(await words()).toEqual(['Skip']);
  await expect.poll(async () => (await state(page)).picture, { timeout: 20_000 }).toBe(later.shot);
  await advance(page, Math.max(0, (63.7 - (await state(page)).time) * 1000));
  expect((await state(page)).shot).toBe('title');
  await page.evaluate(() => {
    const game = (window as any).__birdSquadGame, film = game.scene.getScene('ColdOpenScene'), logo = film.logo;
    film.events.once('shutdown', () => {
      const home = game.scene.getScene('MenuScene').children.getByName('title-logo');
      (window as any).__logoGap = Math.hypot(logo.x - home.x, logo.y - home.y);
    });
  });
  await advance(page, 5000);
  await atTitle(page);
  // The film's logo has arrived exactly where the menu keeps its own.
  expect(await page.evaluate(() => (window as any).__logoGap)).toBeLessThan(1);
  await expect(page.locator('#flyway-launch')).toHaveCSS('opacity', '1');
  // Some test browsers have no sound at all; the film must still have played through.
  if (await page.evaluate(() => 'AudioContext' in window)) await expect.poll(() => page.evaluate(() => (window as any).__birdSquadAudio().music.active)).toBe(true);
  // The film's canvas is released, and the title takes input straight away.
  expect(await page.evaluate(() => (window as any).__birdSquadGame.textures.getTextureKeys().filter((key: string) => key.startsWith('cold-open-')))).toEqual([]);
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => (window as any).__birdSquadGame.scene.getScene('MenuScene').menuFocus)).not.toBe('primaryRun');
  expect(seen.errors).toEqual([]);
});

for (const [where, start] of [['the first frame', false], ['mid-film', true]] as const) {
  test(`skips from ${where} without pressing anything on the title`, async ({ page }) => {
    const seen = watch(page);
    await page.goto('./?coldOpen=1');
    await atGate(page);
    if (start) { await page.keyboard.press('Enter'); await advance(page, 9000); }
    await page.mouse.dblclick(1198, 686);
    await page.mouse.click(1066, 642);
    await atTitle(page);
    expect(await active(page, 'RouteScene')).toBe(false);
    expect(seen.errors).toEqual([]);
  });
}

test('Escape and a controller B button skip', async ({ page }) => {
  await page.goto('./?coldOpen=1');
  await atGate(page);
  await page.keyboard.press('Escape');
  await atTitle(page);
  await page.goto('./?coldOpen=1');
  await atGate(page);
  await page.evaluate(() => (window as any).__birdSquadGame.scene.getScene('ColdOpenScene').input.gamepad.emit('down', {}, { index: 1 }));
  await atTitle(page);
});

test('plays again on a reload, watched or skipped', async ({ page }) => {
  await asPlayer(page);
  await page.goto('./');
  await atGate(page);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).phase).toBe('playing');
  await page.reload();
  await atGate(page);
  await page.keyboard.press('Escape');
  await atTitle(page);
  await page.reload();
  await atGate(page);
});

for (const [who, key, url] of [['a returning player', 'birdsquad.account', './'], ['a player with a flight in progress', 'birdsquad.run.active', './'], ['a shared route link', '', './?flight=first-shared-route&length=quick']]) {
  test(`plays for ${who}`, async ({ page }) => {
    await asPlayer(page);
    if (key) await page.addInitScript((name) => { if (!localStorage.getItem(name)) localStorage.setItem(name, '{}'); }, key);
    await page.goto(url);
    await atGate(page);
    await page.keyboard.press('Escape');
    await atTitle(page);
    // A shared link still leads to its route once the film is over.
    if (!key) expect(await page.evaluate(() => (window as any).__birdSquadGame.scene.getScene('MenuScene').menuFocusLabel())).toBe('Fly Shared Route');
  });
}

test('automated runs go straight to the title', async ({ page }) => {
  const seen = watch(page);
  await page.goto('./');
  await atTitle(page);
  expect(seen.film).toBe(0);
});

test('a fault during the film leads to the title', async ({ page }) => {
  await page.goto('./?coldOpen=1');
  await atGate(page);
  await page.keyboard.press('Enter');
  await advance(page, 2000);
  await page.evaluate(() => { (window as any).__birdSquadGame.scene.getScene('ColdOpenScene').paint = () => { throw new Error('broken picture'); }; });
  await atTitle(page);
});

for (const [what, blocked] of [['the film', /cold-open-scene/], ['its drawing code', /film-(?:worker|frame)/]] as const) {
  test(`the title still opens when ${what} cannot be loaded`, async ({ page }) => {
    await asPlayer(page);
    await page.route(blocked, (route) => route.abort());
    await page.goto('./');
    await atTitle(page);
  });
}

test('draws beside the game where there are no workers', async ({ page }) => {
  const seen = watch(page);
  await page.addInitScript(() => { delete (window as any).Worker; });
  await page.goto('./?coldOpen=1');
  await atGate(page);
  await page.keyboard.press('Enter');
  await advance(page, 7000);
  await expect.poll(async () => (await state(page)).picture, { timeout: 20_000 }).toBe('signal-spires');
  expect(seen.errors).toEqual([]);
});

for (const how of ['mouse', 'keyboard'] as const) {
  test(`the title replays it by ${how}`, async ({ page }) => {
    const seen = watch(page);
    await page.goto('./');
    await atTitle(page);
    const button = () => page.evaluate(() => {
      const hit = (window as any).__birdSquadGame.scene.getScene('MenuScene').menuFocusTargets.get('opening');
      return hit && { x: hit.x, y: hit.y, label: hit.getData('labelObject').text };
    });
    await expect.poll(async () => (await button())?.label).toBe('Replay Opening');
    // Twice in a row, because someone who replays it may well do so again.
    for (let round = 0; round < 2; round += 1) {
      await expect.poll(async () => (await button())?.label).toBe('Replay Opening');
      const { x, y } = (await button())!;
      if (how === 'mouse') await page.mouse.click(x, y);
      else {
        const focus = () => page.evaluate(() => (window as any).__birdSquadGame.scene.getScene('MenuScene').menuFocus);
        for (let presses = 0; presses < 12 && await focus() !== 'opening'; presses += 1) await page.keyboard.press('Tab');
        expect(await focus()).toBe('opening');
        await page.keyboard.press('Enter');
      }
      await expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toBe('playing');
      expect(await active(page, 'MenuScene')).toBe(false);
      await page.keyboard.press('Escape');
      await atTitle(page);
    }
    expect(seen.errors).toEqual([]);
  });
}

test('Settings replays it from the title, and only from the title', async ({ page }) => {
  await page.goto('./');
  await atTitle(page);
  await page.evaluate(() => (window as any).__birdSquadGame.scene.getScene('MenuScene').openSettingsOverlay());
  const row = () => page.evaluate(() => {
    const walk = (list: any[]): any[] => list.flatMap((o) => [o, ...walk(o.list ?? [])]);
    const objects = walk((window as any).__birdSquadGame.scene.getScene('MenuScene').settingsOverlay?.list ?? []);
    objects.find((o) => o.name === 'system-settings-section-1-hit')?.emit('pointerdown');
    const hit = objects.find((o) => o.name === 'system-settings-row-18-hit');
    return hit ? { x: hit.x, y: hit.y, visible: hit.visible, labels: objects.filter((o) => o.getData?.('settingsRow') === 18).map((o) => o.text) } : undefined;
  });
  await expect.poll(async () => (await row())?.visible).toBe(true);
  const target = (await row())!;
  expect(target.labels).toEqual(expect.arrayContaining(['Opening Film', 'Replay']));
  await page.mouse.click(target.x, target.y);
  await expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toBe('playing');
  expect(await active(page, 'MenuScene')).toBe(false);
  await page.keyboard.press('Escape');
  await atTitle(page);
});

test('reduced motion holds every picture still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?coldOpen=1');
  await atGate(page);
  await page.keyboard.press('Enter');
  await advance(page, 1300);
  await expect.poll(async () => (await state(page)).picture).toBe('high-roost');
  await page.waitForTimeout(500);
  const early = await picture(page);
  await advance(page, 1200);
  await page.waitForTimeout(500);
  expect((await state(page)).shot).toBe('high-roost');
  expect(await picture(page)).toBe(early);
});
