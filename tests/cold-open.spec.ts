import { expect, test, type Page } from '@playwright/test';

// The cold open skips itself in automated browsers, because every test looks
// like a first launch. `?coldOpen=1` plays it; `newPlayer` tests the real rule.
const state = (page: Page) => page.evaluate(() => JSON.parse((window as any).render_game_to_text?.() ?? '{}'));
const active = (page: Page, key: string) => page.evaluate((k) => Boolean((window as any).__birdSquadGame?.scene.isActive(k)), key);
const atTitle = (page: Page) => expect.poll(async () => await active(page, 'MenuScene') && !await active(page, 'ColdOpenScene'), { timeout: 20_000 }).toBe(true);
const atGate = (page: Page) => expect.poll(async () => (await state(page)).phase, { timeout: 20_000 }).toBe('gate');
const advance = (page: Page, ms: number) => page.evaluate((value) => (window as any).advanceTime(value), ms);
const newPlayer = (page: Page) => page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));

function watch(page: Page) {
  const seen = { errors: [] as string[], film: 0 };
  page.on('pageerror', (error) => seen.errors.push(error.message));
  page.on('request', (request) => { if (/cold-open|shot-\d\d/.test(request.url())) seen.film += 1; });
  return seen;
}

test('plays from the first press, waits for the call, and lands on a working title', async ({ page }) => {
  const seen = watch(page);
  await page.goto('./?coldOpen=1');
  await atGate(page);
  await page.keyboard.press('m');
  expect((await state(page)).phase).toBe('gate');
  await page.keyboard.press('m');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).phase).toBe('playing');
  expect(await page.evaluate(() => (window as any).__birdSquadAudio().music.active)).toBe(false);
  await advance(page, 3000);
  expect(await state(page)).toMatchObject({ shot: 'high-roost', caption: 'Every night, one call crosses the city.' });
  await advance(page, 26_000);
  expect(await state(page)).toMatchObject({ shot: 'breath', waiting: true, time: 27.6 });
  await page.keyboard.press('Space');
  await expect.poll(async () => (await state(page)).shot).toBe('first-call');
  await advance(page, 20_000);
  expect((await state(page)).shot).toBe('title');
  await page.evaluate(() => {
    const game = (window as any).__birdSquadGame, film = game.scene.getScene('ColdOpenScene'), logo = film.views.at(-1).logo;
    film.events.once('shutdown', () => {
      const home = game.scene.getScene('MenuScene').children.getByName('title-logo');
      (window as any).__logoGap = Math.hypot(logo.x + 640 - home.x, logo.y + 360 - home.y);
    });
  });
  await advance(page, 5000);
  await atTitle(page);
  // The film's logo has arrived exactly where the menu keeps its own.
  expect(await page.evaluate(() => (window as any).__logoGap)).toBeLessThan(1);
  await expect(page.locator('#flyway-launch')).toHaveCSS('opacity', '1');
  // Some test browsers have no sound at all; the film must still have played through.
  if (await page.evaluate(() => 'AudioContext' in window)) await expect.poll(() => page.evaluate(() => (window as any).__birdSquadAudio().music.active)).toBe(true);
  // The pictures are released, and the title takes input straight away.
  expect(await page.evaluate(() => (window as any).__birdSquadGame.textures.getTextureKeys().filter((key: string) => key.startsWith('cold-open-')))).toEqual([]);
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => (window as any).__birdSquadGame.scene.getScene('MenuScene').menuFocus)).not.toBe('primaryRun');
  expect(seen.errors).toEqual([]);
});

test('calls by itself when nobody presses', async ({ page }) => {
  await page.goto('./?coldOpen=1');
  await atGate(page);
  await page.mouse.click(640, 300);
  await expect.poll(async () => (await state(page)).phase).toBe('playing');
  await advance(page, 30_000);
  expect((await state(page)).waiting).toBe(true);
  await advance(page, 7000);
  expect(['breath', 'silence', 'first-call']).toContain((await state(page)).shot);
  await advance(page, 3000);
  expect((await state(page)).waiting).toBe(false);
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

test('a new player sees it once', async ({ page }) => {
  await newPlayer(page);
  await page.goto('./');
  await atGate(page);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).phase).toBe('playing');
  await page.reload();
  await atTitle(page);
});

test('returning players, shared routes and automated runs go straight to the title', async ({ page, browser }) => {
  const seen = watch(page);
  await page.goto('./');
  await atTitle(page);
  expect(seen.film).toBe(0);
  for (const [key, url] of [['birdsquad.account', './'], ['birdsquad.run.active', './'], ['', './?flight=first-shared-route&length=quick']]) {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const visit = await context.newPage();
    const requests = watch(visit);
    await newPlayer(visit);
    if (key) await visit.addInitScript((name) => { if (!localStorage.getItem(name)) localStorage.setItem(name, '{}'); }, key);
    await visit.goto(url);
    await atTitle(visit);
    expect(requests.film, key || url).toBe(0);
    await context.close();
  }
});

test('missing pictures never keep a new player from the title', async ({ page }) => {
  await newPlayer(page);
  await page.route(/shot-05/, (route) => route.abort());
  await page.goto('./');
  await atTitle(page);
});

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
  expect(target.labels).toEqual(expect.arrayContaining(['Cold Open', 'Play']));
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
  const frame = () => page.evaluate(() => {
    const scene = (window as any).__birdSquadGame.scene.getScene('ColdOpenScene');
    const walk = (list: any[]): any[] => list.flatMap((o) => [o, ...walk(o.list ?? [])]);
    const places = walk(scene.views.at(-1).root.list).map((o) => [o.x, o.y, o.scaleX, o.scaleY, o.rotation, o.alpha, o.tintTopLeft, o.tintBottomRight]);
    return { shot: scene.views.at(-1).index, places: JSON.stringify(places), rain: scene.rain.commandBuffer.length - scene.make.graphics({}, false).commandBuffer.length, feathers: scene.feathers.length };
  });
  await advance(page, 1500);
  const early = await frame();
  await advance(page, 3000);
  expect(early).toMatchObject({ shot: 0, rain: 0, feathers: 0 });
  expect(await frame()).toEqual(early);
});
