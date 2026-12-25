import { test, expect, type Page } from '@playwright/test';
import { bootForSurfaces, openSurface } from './helpers/screen-surfaces';

// Bleeds the general sweep cannot see: a passive plate drawn over a command,
// an icon whose picture was never loaded, an outline drawn past the stage edge,
// and a title card left behind the report panel.

const pauseIconShown = (page: Page, scene: string) => page.waitForFunction((name) => {
  const s = (window as any).__birdSquadGame.scene.getScene(name);
  const all = (list: any[]): any[] => list.flatMap((o: any) => [o, ...all(o.list ?? [])]);
  const nodes = all(s.children.list), hit = nodes.find((o) => o.name === 'pause-toggle-control-hit');
  return hit && nodes.some((o) => o.texture?.key === 'ui-icon-pause-medallion' && o.visible && o.alpha > 0.5
    && Math.abs(o.x - hit.x) < 2 && Math.abs(o.y - hit.y) < 2);
}, scene);

test('the map keeps Inspect map clear of the district contract and shows its Pause icon', async ({ page }) => {
  await openSurface(page, 'route');
  await pauseIconShown(page, 'RouteScene');
  const gaps = await page.evaluate(() => {
    const r = (window as any).__birdSquadGame.scene.getScene('RouteScene');
    const bounds = (name: string) => r.children.getByName(name)?.getBounds();
    const before = Boolean(bounds('district-contract'));
    r.showsDistrictContract = () => true;
    r.renderAll();
    const plate = bounds('district-contract'), inspect = bounds('route-map-inspect');
    return { before, plate: Boolean(plate), gap: inspect.top - plate.bottom, right: inspect.right };
  });
  expect(gaps.before).toBe(false);
  expect(gaps.plate).toBe(true);
  expect(gaps.gap).toBeGreaterThanOrEqual(4);
  expect(gaps.right).toBeLessThanOrEqual(1240);
});

test('the fight keeps Roost and its outline on the stage and shows its Pause icon', async ({ page }) => {
  await openSurface(page, 'combat');
  await pauseIconShown(page, 'BattleScene');
  const right = await page.evaluate(() =>
    (window as any).__birdSquadGame.scene.getScene('BattleScene').root.getByName('combat-roost-hit').getBounds().right);
  // The outline is drawn 3 units outside the button.
  expect(right + 3).toBeLessThanOrEqual(1276);
});

test('a boss title card never shows behind the report panel', async ({ page }) => {
  await bootForSurfaces(page);
  await page.evaluate(async () => {
    const w = window as any;
    await w.__birdSquadEnsureScene('BattleScene');
    w.__birdSquadGame.scene.stop('MenuScene');
    w.__birdSquadGame.scene.start('BattleScene', { routeNodeId: w.__birdSquadCurrentMap().bossNodeId });
  });
  const card = () => {
    const s = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    const all = (list: any[]): any[] => list.flatMap((o: any) => [o, ...all(o.list ?? [])]);
    return all(s.children.list).some((o) => o.name === 'combat-boss-name-card');
  };
  // End the fight on the same frame the card is first seen, before it can fade by itself.
  await page.waitForFunction(() => {
    const s = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    if (!s?.scene.isActive()) return false;
    const all = (list: any[]): any[] => list.flatMap((o: any) => [o, ...all(o.list ?? [])]);
    if (!all(s.children.list).some((o) => o.name === 'combat-boss-name-card')) return false;
    s.retireCombatFxForOutcome();
    s.mode = 'runComplete';
    s.emitRunSummary('win');
    s.renderAll();
    const life = s.events;
    (window as any).__framesAfterWin = 0;
    life.on('postupdate', () => { (window as any).__framesAfterWin += 1; });
    return true;
  });
  await page.waitForFunction(() => (window as any).__framesAfterWin >= 2);
  expect(await page.evaluate(card)).toBe(false);
});
