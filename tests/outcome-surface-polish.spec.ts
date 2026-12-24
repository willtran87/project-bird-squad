import { test, expect } from '@playwright/test';
import { settleCanvas } from './helpers/settled-canvas';
import { installVirtualController, pressController } from './helpers/virtual-controller';

for (const mode of ['runComplete', 'defeat']) test(`quiet outcome surface: ${mode}`, async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await page.waitForFunction(() => JSON.parse((window as any).render_game_to_text?.() ?? '{}').titleBoot?.ready);
  await page.evaluate(async () => {
    const w = window as any;
    await w.__birdSquadEnsureScene('BattleScene');
    w.__birdSquadGame.scene.start('BattleScene', { routeNodeId: 'm1_entry' });
    w.__birdSquadGame.scene.stop('MenuScene');
  });
  await page.waitForFunction(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    return b.flock && b.fxLayer?.active && !b.combatIntroActive && !b.combatAnimationPending;
  });
  await page.evaluate(mode => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    b.completedRouteNodeIds = ['won-combat', 'visited-cache'];
    b.runCombatResults = [{ nodeId: 'won-combat', damageDealt: 25, cohesionLost: 6 }, { nodeId: 'lost-combat', damageDealt: 11, cohesionLost: 32 }];
    b.retireCombatFxForOutcome(); b.mode = mode;
    if (mode === 'defeat') b.emitRunSummary('loss');
    b.renderAll();
  }, mode);
  await page.waitForFunction(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    return b.bossDossierModule && b.textures.exists('ui-icon-run-outcome-crest');
  });
  for (const unlocks of [false, true]) {
    await page.evaluate(unlocks => {
      const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
      b.outcomeUnlockHighlights = () => unlocks ? [{ id: 'test', name: 'A New Flight', kind: 'record', description: 'Personal record' }] : [];
      b.renderAll();
    }, unlocks);
    for (const size of [{ width: 1000, height: 560 }]) {
      await page.setViewportSize(size); await settleCanvas(page);
      const metrics = await page.evaluate(() => {
        const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
        const nodes = b.root.list, scale = b.game.canvas.getBoundingClientRect().height / 720;
        const labels = nodes.filter((n: any) => n.name === 'run-outcome-stat-label');
        const values = nodes.filter((n: any) => n.name === 'run-outcome-stat-value');
        const hits = nodes.filter((n: any) => n.name === 'run-outcome-command-hit');
        const commands = nodes.filter((n: any) => n.name === 'run-outcome-command-label');
        const goal = nodes.find((n: any) => n.name === 'leader-mastery-next-goal');
        const copy = nodes.find((n: any) => n.name === 'run-outcome-flight-link-label');
        const copyHit = nodes.find((n: any) => n.name === 'run-outcome-flight-link-hit');
        return {
          gaps: labels.map((n: any, i: number) => values[i].getBounds().left - n.getBounds().right),
          labelFonts: labels.map((n: any) => n.style.fontSize),
          rows: { top: Math.min(...labels.map((n: any) => n.getBounds().top)), bottom: Math.max(...labels.map((n: any) => n.getBounds().bottom)) },
          unlockBottom: nodes.find((n: any) => n.name === 'run-outcome-unlock-surface')?.getBounds().bottom ?? 0,
          reviewTop: nodes.find((n: any) => n.name === 'run-defeat-review')?.getBounds().top,
          cleared: values[1].text,
          targetHeights: hits.map((n: any) => n.height * scale),
          commandsContained: commands.every((n: any, i: number) => n.getBounds().left >= hits[i].getBounds().left && n.getBounds().right <= hits[i].getBounds().right),
          goal: { bottom: goal.getBounds().bottom, top: goal.getBounds().top, font: goal.style.fontSize },
          copy: { text: copy.text, font: copy.style.fontSize, height: copyHit.height * scale,
            contained: copy.getBounds().left >= copyHit.getBounds().left && copy.getBounds().right <= copyHit.getBounds().right
              && copy.getBounds().top >= copyHit.getBounds().top && copy.getBounds().bottom <= copyHit.getBounds().bottom,
            role: copyHit.getData('controlKind'), gap: Math.min(...hits.map((n: any) => n.getBounds().top)) - copyHit.getBounds().bottom },
          frames: nodes.filter((n: any) => /run-outcome-(stat-row-frame|command-frame|report-frame|title-plaque)/.test(n.texture?.key ?? '')).length,
          unlock: nodes.filter((n: any) => /run-outcome-unlock-(icon|heading|names)$/.test(n.name)).map((n: any) => ({ left: n.getBounds().left, right: n.getBounds().right, top: n.getBounds().top, bottom: n.getBounds().bottom })),
        };
      });
      expect(metrics.frames).toBe(0); expect(metrics.gaps).toHaveLength(3);
      expect(metrics.unlock).toHaveLength(unlocks ? 3 : 0);
      metrics.unlock.forEach((bounds: any) => { expect(bounds.left).toBeGreaterThanOrEqual(546); expect(bounds.right).toBeLessThanOrEqual(984); expect(bounds.top).toBeGreaterThanOrEqual(mode === 'defeat' ? 235 : 243); expect(bounds.bottom).toBeLessThanOrEqual(mode === 'defeat' ? 289 : 297); });
      // The recap rows sit between the unlock strip and the Flight Review, touching neither.
      expect(metrics.rows.top).toBeGreaterThanOrEqual(metrics.unlockBottom);
      if (mode === 'defeat') expect(metrics.rows.bottom).toBeLessThanOrEqual(metrics.reviewTop);
      metrics.gaps.forEach((gap: number) => expect(gap).toBeGreaterThan(12));
      expect(metrics.labelFonts).toEqual(['21px', '21px', '21px']);
      expect(metrics.cleared).toBe('1');
      metrics.targetHeights.forEach((height: number) => expect(height).toBeGreaterThanOrEqual(44));
      expect(metrics.commandsContained).toBe(true);
      expect(metrics.goal.font).toBe('19px'); expect(metrics.goal.top).toBeGreaterThan(615); expect(metrics.goal.bottom).toBeLessThan(667);
      expect(metrics.copy.text).toBe('Copy Flight Link'); expect(metrics.copy.font).toBe('21px');
      expect(metrics.copy.contained).toBe(true); expect(metrics.copy.role).toBe('secondary');
      expect(metrics.copy.height).toBeGreaterThanOrEqual(44); expect(metrics.copy.gap).toBeGreaterThanOrEqual(8);
      await page.screenshot({ path: info.outputPath(`${mode}-${unlocks ? 'unlock' : 'plain'}-${size.width}.png`) });
    }
  }
  expect(errors).toEqual([]);
});

for (const input of ['controller', 'keyboard'] as const) test(`a lost fight opens on Replay for the ${input}, wherever the hand was focused`, async ({ page }) => {
  if (input === 'controller') await installVirtualController(page);
  await page.goto('./');
  await page.waitForFunction(() => JSON.parse((window as any).render_game_to_text?.() ?? '{}').titleBoot?.ready);
  await page.evaluate(async () => {
    const w = window as any;
    await w.__birdSquadEnsureScene('BattleScene');
    w.__birdSquadGame.scene.start('BattleScene', { routeNodeId: 'm1_entry' });
    w.__birdSquadGame.scene.stop('MenuScene');
  });
  await page.waitForFunction(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    return b.flock && b.fxLayer?.active && b.hand.length >= 5 && !b.combatIntroActive && !b.combatAnimationPending;
  });
  const focused = await page.evaluate(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    b.controllerChoiceIndex = 4;
    b.flock.hp = 0;
    b.checkOutcome();
    b.renderAll();
    return { mode: b.mode, action: b.outcomeInputActions()[b.controllerChoiceIndex]?.id };
  });
  expect(focused).toEqual({ mode: 'defeat', action: 'replay' });
  await settleCanvas(page);
  if (input === 'controller') await pressController(page, 0); else await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__birdSquadGame.scene.isActive('RouteScene'));
});
