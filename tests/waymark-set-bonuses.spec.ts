import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Waymark tooltips promise a bonus for owning 2 or 4 of a family. Every one of
// them must reach a real fight, and card previews must already include it.
type Mark = { id: string; family: string; rarity: string; source: string; trigger: string };
const library: Mark[] = JSON.parse(readFileSync('data/game/alpha-route-marks.json', 'utf8')).routeMarks;
/** Waymarks of one family that do nothing themselves when a fight starts. */
const owned = (family: string, count: number) =>
  library.filter(mark => mark.family === family && mark.trigger !== 'combatStart').slice(0, count).map(mark => mark.id);

async function openRoute(page: Page) {
  // A fixed flight: some generated routes have no Rival to fight.
  await page.goto('./?flight=waymark-set-bonuses&length=full');
  await page.waitForFunction(() => JSON.parse((window as any).render_game_to_text?.() ?? '{}').titleBoot?.ready);
  await page.evaluate(async () => {
    const w = window as any;
    await w.__birdSquadEnsureScene('RouteScene');
    await w.__birdSquadEnsureScene('BattleScene');
    w.__birdSquadGame.scene.getScene('MenuScene').startRun();
  });
  await page.waitForFunction(() => (window as any).__birdSquadGame.scene.isActive('RouteScene'));
  await page.evaluate(() => {
    const w = window as any, route = w.__birdSquadGame.scene.getScene('RouteScene');
    w.__setFixture = { runState: structuredClone(route.runState), nodes: w.__birdSquadCurrentMap().nodes.map((n: any) => ({ id: n.id, type: n.type })) };
  });
}

async function startFight(page: Page, type: 'street' | 'rival' | 'boss', routeMarks: string[], extra: Record<string, unknown> = {}) {
  await page.evaluate(({ type, routeMarks, extra }) => {
    const w = window as any, game = w.__birdSquadGame, { runState, nodes } = w.__setFixture;
    for (const scene of game.scene.getScenes(true)) game.scene.stop(scene.scene.key);
    const battle = game.scene.getScene('BattleScene');
    battle.combatAnimationPending = true;
    game.scene.start('BattleScene', {
      routeNodeId: nodes.find((n: any) => n.type === type).id,
      runState: { ...structuredClone(runState), routeMarks, scrap: 0, completedRouteNodeIds: [], ...extra },
    });
  }, { type, routeMarks, extra });
  await page.waitForFunction(() => {
    const w = window as any, b = w.__birdSquadGame.scene.getScene('BattleScene');
    b.combatIntroFinish?.(); // Sets pay before the intro plays, so there is no need to sit through it.
    return w.__birdSquadGame.scene.isActive('BattleScene') && b.mode === 'battle' && b.fxLayer?.active && b.combatPreviewModule
      && b.relicImpact && b.hand?.length && !b.combatIntroActive && !b.combatAnimationPending && !b.battleRenderQueued;
  });
  return page.evaluate(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    return { cover: b.flock.block, guard: b.flock.openSkyGuard, wingbeats: b.energy, resonance: b.spark, hand: b.hand.length };
  });
}

test('sets that open a fight pay exactly what their tooltip says', async ({ page }) => {
  test.setTimeout(150_000);
  await openRoute(page);
  // Tempo 2 also readies Supplies used on the route.
  await page.waitForFunction(() => (window as any).__birdSquadGame.scene.getScene('RouteScene').relicImpact);
  const onRoute = (marks: string[]) => page.evaluate(marks => {
    const route = (window as any).__birdSquadGame.scene.getScene('RouteScene');
    route.runState.routeMarks = marks;
    return route.checkRouteCondition('visitedNodeType(basin)');
  }, marks);
  expect([await onRoute(owned('route', 1)), await onRoute(owned('route', 2))]).toEqual([false, true]);

  const base = { street: await startFight(page, 'street', []), rival: await startFight(page, 'rival', []), boss: await startFight(page, 'boss', []) };
  const cases: Array<[string, number, 'street' | 'rival' | 'boss', Partial<typeof base.street>, Record<string, unknown>?]> = [
    ['safety', 2, 'street', { cover: 4 }],
    ['safety', 4, 'street', { cover: 8, guard: 1 }],
    ['economy', 2, 'street', { cover: 3 }, { scrap: 130 }],
    ['economy', 4, 'street', { cover: 6 }, { scrap: 130 }],
    ['route', 4, 'street', { hand: 1 }],
    ['bossPrep', 2, 'street', {}],
    ['bossPrep', 2, 'rival', { cover: 6, resonance: 1 }],
    ['bossPrep', 2, 'boss', { cover: 6, resonance: 1 }],
  ];
  for (const [family, count, node, gains, extra] of cases) {
    const got = await startFight(page, node, owned(family, count), extra);
    const gained = Object.fromEntries(Object.entries(got).map(([key, value]) => [key, value - base[node][key as keyof typeof got]]));
    expect(gained, `${family} ${count} on ${node}`).toEqual({ cover: 0, guard: 0, wingbeats: 0, resonance: 0, hand: 0, ...gains });
  }

  // Tempo 2 readies Supplies in the very first fight, before any Stop is complete.
  const primed = () => page.evaluate(() => (window as any).__birdSquadGame.scene.getScene('BattleScene').checkSupplyCondition('visitedNodeType(basin)'));
  await startFight(page, 'street', owned('route', 1));
  expect(await primed()).toBe(false);
  await startFight(page, 'street', owned('route', 2));
  expect(await primed()).toBe(true);
});

test('Molt and Suit sets pay out during play and match the card preview', async ({ page }) => {
  test.setTimeout(120_000);
  await openRoute(page);
  /** Plays one card and reports what the board gained next to what its preview promised. */
  const play = (kind: 'molt' | 'plain') => page.evaluate(async kind => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    // Waymarks' own triggers are not under test, so mark them as already used.
    b.markFiredThisCombat = new Set(b.routeMarks); b.markFiredThisTurn = new Set(b.routeMarks);
    b.energy = 5; b.flock.flow = 0; b.spark = 0;
    for (const enemy of b.enemies) { enemy.hp = enemy.maxHp = 400; enemy.block = 0; }
    const card = b.hand[0], enemyId = b.enemies[0].id;
    card.cost = 0; card.runtime.cost = 0; card.runtime.moltEffects = [];
    card.runtime.effects = kind === 'molt' ? ['enterMolt()'] : ['applyWinded(1)'];
    card.runtime.target = kind === 'molt' ? 'self' : 'enemy';
    const board = () => ({ cover: b.flock.block, flow: b.flock.flow, wingbeats: b.energy, resonance: b.spark, enemyHp: b.enemies[0].hp, cards: b.hand.length });
    const preview = b.simulateCardOutcome(card, enemyId), before = board();
    b.playCard(card, enemyId, { resolveDelayMs: 0 });
    const after = board();
    return {
      gained: { cover: after.cover - before.cover, wingbeats: after.wingbeats - before.wingbeats, resonance: after.resonance - before.resonance,
        damage: before.enemyHp - after.enemyHp, drawn: after.cards - before.cards + 1 },
      flow: after.flow,
      preview: { cover: preview.projectedFlock.block - before.cover, wingbeats: preview.energyDelta, resonance: preview.resonanceDelta,
        damage: before.enemyHp - preview.projectedEnemies[0].hp, drawn: preview.drawCount },
      previewFlow: preview.projectedFlock.flow,
    };
  }, kind);
  const nextTurn = () => page.evaluate(() => { const b = (window as any).__birdSquadGame.scene.getScene('BattleScene'); b.flock.hp = b.flock.maxHp; b.endTurn({}); });
  const none = { cover: 0, wingbeats: 0, resonance: 0, damage: 0, drawn: 0 };

  await startFight(page, 'street', []);
  const plainMolt = await play('molt');
  for (const [count, gains] of [[2, { cover: 3 }], [4, { cover: 3, wingbeats: 1, drawn: 1 }]] as const) {
    await startFight(page, 'street', owned('molt', count));
    const first = await play('molt');
    expect(first.gained, `Molt ${count}`).toEqual({ ...plainMolt.gained, ...gains });
    expect(first.flow - plainMolt.flow, `Molt ${count} Flow`).toBe(2);
    expect(first.preview, `Molt ${count} preview`).toEqual(first.gained);
    expect(first.previewFlow).toBe(first.flow);
    // Already in Molt: nothing more this turn.
    const again = await play('molt');
    expect(again.gained, `Molt ${count} twice`).toEqual(none);
    expect(again.preview).toEqual(none);
  }

  for (const [count, gains] of [[2, { cover: 2 }], [4, { cover: 2, resonance: 1, damage: 4 }]] as const) {
    await startFight(page, 'street', owned('suit', count));
    for (const turn of [1, 2]) {
      for (const nth of [1, 2, 3, 4]) {
        const played = await play('plain');
        expect(played.preview, `Suit ${count} turn ${turn} card ${nth} preview`).toEqual(played.gained);
        expect(played.previewFlow).toBe(played.flow);
        if (nth === 3) expect(played.gained, `Suit ${count} turn ${turn}`).toMatchObject(gains);
      }
      await nextTurn();
    }
  }
});

test('Economy pays per victory, salvage follows rarity, and a practised turn starts only once', async ({ page }) => {
  test.setTimeout(120_000);
  await openRoute(page);
  const win = () => page.evaluate(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    b.enemies.forEach((enemy: any) => { enemy.hp = 0; }); b.checkOutcome();
    return b.combatScrapAwarded;
  });
  await startFight(page, 'street', owned('economy', 2));
  const two = await win();
  await startFight(page, 'street', owned('economy', 4));
  expect(await win() - two).toBe(6);

  // A full rack of six gives up its oldest Waymark to a battle reward.
  const pay = { common: 24, uncommon: 38, rare: 55 } as Record<string, number>;
  const replaceable = library.filter(mark => mark.rarity !== 'boss' && mark.source !== 'boss');
  for (const rarity of ['common', 'uncommon', 'rare']) {
    const oldest = replaceable.find(mark => mark.rarity === rarity)!.id;
    const rack = [oldest, ...replaceable.map(mark => mark.id).filter(id => id !== oldest).slice(0, 5)];
    const claim = replaceable.find(mark => !rack.includes(mark.id))!.id;
    await startFight(page, 'street', rack);
    const swap = await page.evaluate(id => {
      const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
      const before = b.scrap, marks = [...b.routeMarks];
      b.claimWaymarkReward(id);
      return { paid: b.scrap - before, replaced: marks.filter((mark: string) => !b.routeMarks.includes(mark)) };
    }, claim);
    expect(swap.replaced, rarity).toEqual([oldest]);
    expect(swap.paid, rarity).toBe(pay[rarity]);
  }

  // Losing on turn 2 offers that turn again. It restores the turn, so Shelter must not open the fight a second time.
  await startFight(page, 'street', owned('safety', 4));
  const lost = await page.evaluate(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    b.flock.hp = b.flock.maxHp; b.endTurn();
    const start = { turn: b.turn, cover: b.flock.block, guard: b.flock.openSkyGuard };
    b.enemies.forEach((enemy: any) => { enemy.damageBonus = 500; }); b.endTurn();
    return start;
  });
  expect(lost.turn).toBe(2);
  await page.waitForFunction(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    return b.mode === 'defeat' && !b.combatAnimationPending && !b.combatIntroActive && !b.outcomeDetailsOpen;
  });
  await page.locator('#flyway-launch').click();
  await page.getByRole('button', { name: 'Practice & feedback', exact: true }).click();
  await page.getByRole('button', { name: 'Retry this turn', exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    b.combatIntroFinish?.();
    return { practice: b.practiceTurn, mode: b.mode, stage: !!b.fxLayer?.active, intro: !!b.combatIntroActive, busy: !!b.combatAnimationPending };
  }), { timeout: 45_000 }).toEqual({ practice: true, mode: 'battle', stage: true, intro: false, busy: false });
  expect(await page.evaluate(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    return { turn: b.turn, cover: b.flock.block, guard: b.flock.openSkyGuard };
  })).toEqual(lost);
});
