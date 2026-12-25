import { test, expect } from '@playwright/test';
import { settleCanvas } from './helpers/settled-canvas';

test('hand typography preserves authored rules, bounds and turn readiness', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width: 2560, height: 1600 });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__birdSquadEnsureScene);
  await page.evaluate(async () => {
    const w = window as any;
    await w.__birdSquadEnsureScene('BattleScene');
    for (const scene of w.__birdSquadGame.scene.getScenes(true)) w.__birdSquadGame.scene.stop(scene.scene.key);
    w.__birdSquadGame.scene.start('BattleScene', {routeNodeId:'m1_entry'});
  });
  await page.waitForFunction(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    return b.hand?.length && b.handLayer?.list.some((c: any) => c.name === 'combat-card-title');
  });
  await page.waitForFunction(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    return b.fxLayer?.active && !b.combatIntroActive && !b.combatAnimationPending && !b.battleRenderQueued;
  });
  for (const viewport of [{ width: 1000, height: 560 }]) {
    await page.setViewportSize(viewport);
    await settleCanvas(page);
    const result = await page.evaluate(() => {
      const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
      const cssScale = b.game.canvas.getBoundingClientRect().width / 1280;
      const named = (name: string) => b.handLayer.list.filter((c: any) => c.name === name);
      return named('combat-card-title').map((title: any, i: number) => {
        const header = named('combat-card-title-panel')[i].getBounds();
        const summary = named('combat-card-readable-summary')[i];
        const panel = named('combat-card-rules-panel')[i].getBounds();
        const contains = (outer: any, inner: any) => inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;
        return { titleFits: contains(header, title.getBounds()), rulesFit: contains(panel, summary.getBounds()),
          // Rules may use the secondary floor so no effect hides behind Inspect.
          primaryReadable: parseFloat(title.style.fontSize) * cssScale >= 16 && parseFloat(summary.style.fontSize) * cssScale >= 14,
          noOmission: !summary.getData('truncated') && !/Inspect/.test(summary.text),
          text: summary.text, wrapped: summary.getWrappedText(),
          authored: summary.getData('fullText') === b.activeCardContract(b.hand[i]).text.replace(/\s+/g,' ').trim(),
          omissionMarked: !summary.getData('truncated') || /Inspect/.test(summary.text),
          // A number never stands alone. Its noun may, but only right after "Gain 1".
          linkedQuantities: summary.getWrappedText().every((line: string, at: number, lines: string[]) =>
            !/^(?:›|\d+[.!]?|Cover[.!]?|Resonance[.!]?)$/.test(line.trim())
            || (/^(?:Cover|Resonance)/.test(line.trim()) && /\b(?:Gain|Apply|Spend) \d+$/.test((lines[at - 1] ?? '').trim()))) };
      });
    });
    expect(result.length).toBeGreaterThan(0);
    expect(result.filter((r: any) => !r.primaryReadable || !r.noOmission || !r.titleFits || !r.rulesFit || !r.authored || !r.omissionMarked || !r.linkedQuantities)).toEqual([]);
    await page.screenshot({path:info.outputPath(`hand-${viewport.width}.png`)});
  }
  await page.setViewportSize({width:2560,height:1600});
  await settleCanvas(page);
  const focus = await page.evaluate(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    b.onCardClicked(b.hand[0].instanceId);
    const control = b.cardPreview?.getByName('combat-card-inspect-hit');
    const a = control.getBounds(), history = b.root.getByName('combat-log-hit').getBounds();
    const headings = b.cardPreview.list.filter((o: any) => o.type === 'Text');
    return { right: a.right, selected: b.selectedInstanceId, modal: Boolean(b.combatCardDetail?.active),
      historyClear: a.right <= history.left || a.left >= history.right || a.bottom <= history.top || a.top >= history.bottom,
      inspectorClear: headings.length === 2 && headings[0].getBounds().bottom + 4 <= headings[1].getBounds().top };
  });
  expect(focus.selected).toBeTruthy();
  expect(focus.right).toBeLessThanOrEqual(154);
  expect(focus.modal).toBe(false);
  expect(focus.historyClear).toBe(true);
  expect(focus.inspectorClear).toBe(true);
  await page.screenshot({path:info.outputPath('selected-2560.png')});
  const turn = await page.evaluate(() => {
    const w = window as any, b = w.__birdSquadGame.scene.getScene('BattleScene');
    b.handleBattleBack(); b.hand = []; b.endTurnAnimated();
    b.time.paused = true; b.tweens.pauseAll();
    const hit=b.root.getByName('combat-roost-hit');
    const before=JSON.stringify({turn:b.turn,run:b.runState,pending:b.combatAnimationPending});
    // Shared controls retain a guarded handler; disabled input must neither
    // participate in hit testing nor commit when an event is dispatched.
    hit.emit('pointerdown'); hit.emit('pointerdown');
    return { label: b.root.getByName('combat-roost-label')?.text,
      interactive:Boolean(hit.input?.enabled), enabled:hit.getData('enabled'),
      unchanged:before===JSON.stringify({turn:b.turn,run:b.runState,pending:b.combatAnimationPending}) };
  });
  expect(turn).toEqual({label:'Enemy turn',interactive:false,enabled:false,unchanged:true});
  await page.screenshot({path:info.outputPath('enemy-turn-2560.png')});
  const ready = await page.evaluate(() => {
    const w = window as any, b = w.__birdSquadGame.scene.getScene('BattleScene');
    b.time.paused = false; b.tweens.resumeAll();
    for (let i=0;i<1600 && b.combatAnimationPending;i++) w.advanceTime(10);
    return {pending:b.combatAnimationPending, label:b.root.getByName('combat-roost-label')?.text,
      handlers:b.root.getByName('combat-roost-hit')?.listenerCount('pointerdown'),
      interactive:Boolean(b.root.getByName('combat-roost-hit')?.input?.enabled)};
  });
  expect(ready.pending).toBe(false);
  expect(ready.label).toContain('Roost');
  expect(ready.handlers).toBe(1);
  expect(ready.interactive).toBe(true);
  // Stress the renderer independently of game balance: long title/rules, Molt,
  // unaffordable cards, Retain and reinforced color cues together.
  const stress = await page.evaluate(() => {
    const b = (window as any).__birdSquadGame.scene.getScene('BattleScene');
    const original = b.battleHandCardView.bind(b);
    const originalContext = b.battleHandRenderContext.bind(b);
    b.battleHandRenderContext = () => ({...originalContext(), reinforcedColorCues:true});
    b.battleHandCardView = (card: any) => {
      const view = original(card);
      return {...view,name:'Featherwright Emergency Relay Station',canPay:false,usesMolt:true,guideCard:false,guideMolt:false,retainOrder:1,
        summary:'first: Draw 1 · +4 Cover · Winded: 8 dmg · Retain 1 · if this was your first card this combat gain 2 Resonance and draw 2 more cards',
        preview:{...view.preview,currentText:'If this is your first card this turn, draw a card. Gain 4 Cover. If the target is Winded, deal 8 damage. Retain 1 card.'}};
    };
    b.handRenderKey = ''; b.renderHand();
    const items = b.handLayer.list;
    const name = items.find((c: any) => c.name === 'combat-card-title');
    const badge = items.find((c: any) => c.name === 'combat-card-molt-badge');
    const summary = items.find((c: any) => c.name === 'combat-card-readable-summary');
    return { separated:name.getBounds().bottom < badge.getBounds().top,
      titleOmission:name.text.endsWith('…'), rulesShown:!/Inspect/.test(summary.text) && !summary.getData('truncated'),
      fullRules:summary.getData('fullText').endsWith('Retain 1 card.'),
      containedFrames: [...b.handCardFrames.entries()].every(([id, frame]: any) => {
        const outer = b.handCardRects.get(id).getBounds(), inner = frame.getBounds();
        return inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;
      }) };
  });
  // Every rule stays on the face now; nothing hides behind Inspect.
  expect(stress).toEqual({separated:true,titleOmission:true,rulesShown:true,fullRules:true,containedFrames:true});
  await page.setViewportSize({width:1000,height:560});
  await settleCanvas(page);
  await page.screenshot({path:info.outputPath('long-molt-1000.png')});
  expect(errors).toEqual([]);
});
