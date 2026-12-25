import { test, expect } from '@playwright/test';

// Browsers without WebGL get Phaser's canvas renderer. It throws on drawing WebGL
// shrugs off, such as an arc with a negative radius, and one throw ends the game loop.
test.use({ launchOptions: { args: ['--disable-3d-apis'] } });

test('a fight keeps running without WebGL while Cover opens and enemies act', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Uses a Chromium switch to turn WebGL off.');
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await page.waitForFunction(() => JSON.parse((window as any).render_game_to_text?.() ?? '{}').titleBoot?.ready);
  expect(await page.evaluate(() => (window as any).__birdSquadGame.renderer.type), 'canvas renderer').toBe(1);
  await page.evaluate(async () => {
    const w = window as any;
    await w.__birdSquadEnsureScene('RouteScene');
    await w.__birdSquadEnsureScene('BattleScene');
    w.__birdSquadGame.scene.getScene('MenuScene').startRun();
  });
  await page.waitForFunction(() => (window as any).__birdSquadGame.scene.isActive('RouteScene'));
  await page.evaluate(() => {
    const route = (window as any).__birdSquadGame.scene.getScene('RouteScene');
    route.scene.start('BattleScene', { runState: structuredClone(route.runState), routeNodeId: 'm1_entry' });
  });
  await page.waitForFunction(() => {
    const w = window as any, battle = w.__birdSquadGame.scene.getScene('BattleScene');
    return w.__birdSquadGame.scene.isActive('BattleScene') && battle.hand?.length && battle.combatChoreo
      && !battle.combatIntroActive && !battle.combatAnimationPending;
  });
  await page.evaluate(() => {
    const battle = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    battle.flock.block = 30;
    battle.resolveEnemyTurn();
    // Hold the effects on their first instant, when shapes that open from nothing are smallest.
    battle.time.paused = true;
  });
  await page.waitForFunction(() => (window as any).__birdSquadGame.scene.getScene('BattleScene').combatChoreo.seen['cover-dome'] > 0);
  for (const paused of [true, false]) {
    const frame = await page.evaluate(hold => {
      const game = (window as any).__birdSquadGame;
      game.scene.getScene('BattleScene').time.paused = hold;
      return game.loop.frame;
    }, paused);
    await page.waitForFunction(from => (window as any).__birdSquadGame.loop.frame > from + 20, frame, { timeout: 15_000 });
  }
  expect(errors).toEqual([]);
});
