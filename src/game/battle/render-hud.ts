import { setTextureFilter } from '../texture-filter';
import Phaser from 'phaser';
export { renderUnifiedRunHud } from '../run-hud';
import { MIN_SUPPORTED_TOUCH_TARGET, UI_TYPE } from '../theme';
import { fitTextExcerpt } from '../text-excerpt';
import { quietButton } from '../quiet-ui';
import { controlBindingLabel } from '../input-bindings';

export type BattleHudTooltipTarget = Phaser.GameObjects.Rectangle | Phaser.GameObjects.Arc | Phaser.GameObjects.Text;

export interface BattleHudAssetKeys {
  beatProgressFrame: string;
  cardBack: string;
  discardIcon: string;
  drawIcon: string;
  logEventBead: string;
  logFrame: string;
  pileDock: string;
  roostCommandFrame: string;
  roostIcon: string;
}

export interface BattleHudPileView {
  x: number;
  y: number;
  count: number;
  label: 'DRAW' | 'DISCARD';
  accent: number;
  onInspect: () => void;
}

export interface BattleHudBeatView {
  active: boolean;
  turn: number;
  phase: string;
  move: string;
  progress: {
    label: string;
    progress: number;
    elapsedMs: number;
    durationMs: number;
  };
  acceleration?: {
    available: boolean;
    active: boolean;
    multiplier: number;
  };
}

export interface BattleHudGuidanceView {
  text: string;
  accent: number;
}

export interface BattleHudObjectiveView {
  text: string;
  accent: number;
  detail: string;
}

export interface BattleHudRenderContext {
  scene: Phaser.Scene;
  root: Phaser.GameObjects.Container;
  gameWidth: number;
  fontFamily: string;
  boldFontStyle: string;
  assets: BattleHudAssetKeys;
  piles: [BattleHudPileView, BattleHudPileView];
  log: {
    latest: string;
    tooltip: string;
    historyLabel: string;
    onHistory: () => void;
  };
  beat: BattleHudBeatView;
  guidance?: BattleHudGuidanceView;
  objective?: BattleHudObjectiveView;
  onRoost: () => void;
  roostLabel?: string;
  roostPreview?: string;
  roostDetail?: string;
  attachTooltip: (target: BattleHudTooltipTarget, title: string, body: string) => void;
}

export interface BattleHudRenderResult {
  beatUi: Phaser.GameObjects.Container;
}

export interface BattleSelectionPreviewView {
  survival?: { before: number; after?: number; remaining?: number; uncertainty: string[]; detail: string };
  card: string;
  target: string;
  summary: string;
  fields?: { cost: string; impact: string; protection: string; notice: string; critical: boolean };
  targetHp?: {
    x: number;
    y: number;
    width: number;
    height: number;
    beforeFraction: number;
    afterFraction: number;
    after: number;
    defeated: boolean;
  };
}

export interface BattleSelectionPreviewContext {
  scene: Phaser.Scene;
  root: Phaser.GameObjects.Container;
  gameWidth: number;
  fontFamily: string;
  boldFontStyle: string;
  cyan: number;
  gold: number;
  /** Plays the selected card, exactly as a second card click or Enter would. */
  onConfirm?: () => unknown;
}

interface SelectionOutcome {
  contract: { target: string; effects: string[] };
  target?: { name: string };
  enemyStates: Array<{
    id: string;
    hpBefore: number;
    hpAfter: number;
    maxHp: number;
    blockBefore: number;
    blockAfter: number;
    defeated: boolean;
  }>;
  flockBefore: { hp: number; block: number; flow: number; energy: number; resonance: number };
  flockAfter: { hp: number; maxHp: number; block: number; flow: number; flowMax: number; energy: number; resonance: number };
  enemyDamage: number;
  coverGain: number;
  cohesionDelta: number;
  flowGain: number;
  energyDelta: number;
  resonanceDelta: number;
  nextTurnDrawDelta: number;
  nextTurnEnergyDelta: number;
  moltPowerApplied: number;
  requiresChoice?: boolean;
  bossDisruptions?: string[];
  bossPhaseBreak?: { enemyId: string; name: string; nextIntent?: string };
}

export function formatBattleSelectionOutcome(
  card: string,
  enemyId: string,
  fallbackSummary: string,
  moltPowerTotal: number,
  outcome: SelectionOutcome,
) {
  const targetState = outcome.enemyStates.find((enemy) => enemy.id === enemyId);
  const phaseBreak = outcome.bossPhaseBreak;
  const parts: string[] = outcome.bossDisruptions?.length ? ['Boss attack disrupted'] : [];
  if (outcome.contract.target !== 'allEnemies' && targetState && targetState.hpAfter !== targetState.hpBefore) {
    parts.push(targetState.defeated
      ? `Enemy Cohesion ${targetState.hpBefore} -> DEFEATED`
      : `Enemy Cohesion ${targetState.hpBefore} -> ${targetState.hpAfter}`);
  } else if (outcome.enemyDamage > 0) {
    const defeated = outcome.enemyStates.filter((enemy) => enemy.hpBefore > 0 && enemy.defeated).length;
    parts.push(`${outcome.enemyDamage} total damage${defeated > 0 ? ` / ${defeated} defeated` : ''}`);
  }
  if (phaseBreak) parts.push(`Phase II: ${phaseBreak.name}${phaseBreak.nextIntent ? ` / next ${phaseBreak.nextIntent}` : ''}`);
  if (targetState && targetState.blockAfter !== targetState.blockBefore) {
    parts.push(`Enemy Cover ${targetState.blockBefore} -> ${targetState.blockAfter}`);
  }
  if (outcome.moltPowerApplied > 0) parts.push(`Molt Power +${outcome.moltPowerApplied}`);
  if (outcome.coverGain !== 0) parts.push(`Cover ${outcome.flockBefore.block} -> ${outcome.flockAfter.block}`);
  if (outcome.cohesionDelta !== 0) parts.push(`Flock ${outcome.flockBefore.hp} -> ${outcome.flockAfter.hp} Cohesion`);
  if (outcome.flowGain > 0) parts.push(outcome.flockAfter.flow >= outcome.flockAfter.flowMax
    ? `Flow ${outcome.flockBefore.flow} -> Surge`
    : `Flow ${outcome.flockBefore.flow} -> ${outcome.flockAfter.flow}`);
  // Always expose the actual card-only resource forecast, including refunds and
  // free plays. Full inspection retains every subsequent effect in written order.
  parts.unshift(`Wingbeats ${outcome.flockBefore.energy} → ${outcome.flockAfter.energy}`);
  if (outcome.resonanceDelta !== 0) parts.push(`Resonance ${outcome.flockBefore.resonance} -> ${outcome.flockAfter.resonance}`);
  if (outcome.nextTurnDrawDelta !== 0) parts.push(`Next draw ${outcome.nextTurnDrawDelta > 0 ? '+' : ''}${outcome.nextTurnDrawDelta}`);
  if (outcome.nextTurnEnergyDelta !== 0) parts.push(`Next Wingbeats ${outcome.nextTurnEnergyDelta > 0 ? '+' : ''}${outcome.nextTurnEnergyDelta}`);
  const defeated = outcome.enemyStates.filter(enemy => enemy.hpBefore > 0 && enemy.defeated).length;
  const impact = outcome.contract.target === 'allEnemies' && outcome.enemyDamage > 0
    ? defeated ? `${defeated} enemies defeated` : `${outcome.enemyDamage} total damage`
    : targetState && targetState.hpAfter !== targetState.hpBefore
      ? targetState.defeated ? 'Enemy DEFEATED' : `Enemy ${targetState.hpBefore} → ${targetState.hpAfter}`
      : outcome.cohesionDelta !== 0 ? `Cohesion ${outcome.flockBefore.hp} → ${outcome.flockAfter.hp}`
      : outcome.resonanceDelta !== 0 ? `Resonance ${outcome.flockBefore.resonance} → ${outcome.flockAfter.resonance}`
      : outcome.flowGain > 0 ? `Flow ${outcome.flockBefore.flow} → ${outcome.flockAfter.flow >= outcome.flockAfter.flowMax ? 'SURGE' : outcome.flockAfter.flow}`
      : 'Utility · Full rules';
  const warnings = [phaseBreak ? 'PHASE II' : '', outcome.bossDisruptions?.length ? 'ATTACK DISRUPTED' : '',
    outcome.requiresChoice ? 'CHOICE: later effects pending' : ''].filter(Boolean);
  return {
    card,
    fields: {
      cost: `Wingbeats ${outcome.flockBefore.energy} → ${outcome.flockAfter.energy}`,
      impact,
      protection: `Cover ${outcome.flockBefore.block} → ${outcome.flockAfter.block}`,
      notice: warnings.join(' · ') || 'Card-only forecast · Full rules',
      critical: warnings.length > 0,
    },
    target: outcome.contract.target === 'enemy'
      ? outcome.target?.name ?? 'Choose target'
      : outcome.contract.target === 'allEnemies' ? 'All enemies' : 'Flock',
    // The resource line is additional information: preserve the previous three
    // outcome slots (two before a choice) so Surge and phase cues are not lost.
    // The measured renderer still bounds the displayed excerpt; details are full.
    summary: outcome.requiresChoice
      ? [...parts.slice(0, 3), 'Choose cards; later effects depend on your choice.'].join('  /  ')
      : parts.length > 0 ? [...parts.slice(0, 4), ...(parts.length > 4 ? ['…'] : [])].join('  /  ') : fallbackSummary,
    details: [...(parts.length ? parts : [fallbackSummary]),
      ...(outcome.requiresChoice ? ['Choose cards; later effects depend on your choice.'] : [])].join('\n\n'),
    moltPower: outcome.moltPowerApplied > 0
      ? { total: moltPowerTotal, applied: outcome.moltPowerApplied }
      : undefined,
    result: {
      bossPhaseBreak: phaseBreak,
      targetHp: targetState ? {
        enemyId: targetState.id,
        before: targetState.hpBefore,
        after: targetState.hpAfter,
        max: targetState.maxHp,
        defeated: targetState.defeated
      } : undefined,
      targetCover: targetState ? { before: targetState.blockBefore, after: targetState.blockAfter } : undefined,
      flockCohesion: { before: outcome.flockBefore.hp, after: outcome.flockAfter.hp, max: outcome.flockAfter.maxHp },
      flockCover: { before: outcome.flockBefore.block, after: outcome.flockAfter.block },
      flow: { before: outcome.flockBefore.flow, after: outcome.flockAfter.flow, max: outcome.flockAfter.flowMax }
    }
  };
}

function textureReady(scene: Phaser.Scene, key: string) {
  if (!key || !scene.textures.exists(key)) return false;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  return true;
}

function renderPile(context: BattleHudRenderContext, pile: BattleHudPileView) {
  const { scene, root, assets, fontFamily, boldFontStyle } = context;
  const { x, y, count, label, onInspect, accent } = pile;
  const draw = label === 'DRAW';
  const hit = scene.add.rectangle(x, y - 3, 110, 106, 0x0a1722, 0.72)
    .setRounded(10).setName('combat-pile-hit').setInteractive({ useHandCursor: true });
  const paint = (hot: boolean) => hit.setFillStyle(hot ? 0x162b36 : 0x0a1722, hot ? 0.92 : 0.72)
    .setStrokeStyle(hot ? 1.6 : 1.2, hot ? 0x8bd0d6 : accent, hot ? 0.9 : count ? 0.54 : 0.28);
  paint(false);
  hit.on('pointerdown', onInspect).on('pointerover', () => paint(true)).on('pointerout', () => paint(false));
  context.attachTooltip(hit, draw ? 'Draw Pile' : 'Discard Pile',
    `Cards ${draw ? 'left to draw' : 'already discarded'}. Click to inspect them.`);
  root.add(hit);
  if (textureReady(scene, assets.cardBack)) {
    for (let i = count >= 7 ? 2 : count >= 3 ? 1 : 0; i >= 1; i -= 1) {
      root.add(scene.add.image(x - 21 - i * 2.5, y - 9 + i * 2, assets.cardBack).setDisplaySize(30, 42).setTint(0x8ea4b5).setAlpha(0.45));
    }
    root.add(scene.add.image(x - 21, y - 9, assets.cardBack).setDisplaySize(30, 42).setAlpha(count ? 0.94 : 0.35).setName('combat-card-back'));
  }
  const txt = (tx: number, ty: number, val: string, size: string, color: string, name: string) =>
    scene.add.text(tx, ty, val, { fontFamily, fontSize: size, fontStyle: boldFontStyle, color, resolution: 2 }).setOrigin(0.5).setName(name);
  root.add([txt(x + 21, y - 9, `${count}`, '25px', count ? '#eef6f9' : '#889ba5', 'combat-pile-count').setData('pile', label),
    txt(x, y + 30, label, '18px', '#d0dfe6', 'combat-pile-label')]);
}

function renderCombatLog(context: BattleHudRenderContext) {
  const { scene, root, fontFamily, log } = context;
  const hit = scene.add.rectangle(1204, 687, 120, MIN_SUPPORTED_TOUCH_TARGET, 0x08121b, 0.22)
    .setInteractive({ useHandCursor: true }).setName('combat-log-hit');
  context.attachTooltip(hit, 'Combat history', `${log.tooltip}\n${log.historyLabel}. Review up to 256 recent events without changing your selection.`);
  hit.on('pointerdown', log.onHistory).on('pointerover', () => hit.setFillStyle(0x162b36, 0.95)).on('pointerout', () => hit.setFillStyle(0x08121b, 0.22));
  root.add([hit, scene.add.text(1204, 687, 'Combat history', {
    fontFamily, fontSize: UI_TYPE.secondary, color: '#b7c8d0', resolution: 2, wordWrap: { width: 108 }, maxLines: 2, align: 'center',
  }).setOrigin(0.5).setName('combat-log-latest')]);
}

export function renderBattleBeatBadge(context: BattleHudRenderContext) {
  const { scene, root, beat, fontFamily, boldFontStyle } = context;
  const beatUi = scene.add.container(0, 0).setName('combat-beat-progress-ui');
  root.add(beatUi);
  const beatX = 1107;
  const beatY = 127;
  if (beat.active) beatUi.add(scene.add.rectangle(beatX, beatY, 306, 58, 0x07101c, 0.97));

  if (!beat.active) {
    beatUi.add(scene.add.text(1252, 111, `Beat ${beat.turn}`, {
      fontFamily,
      fontSize: UI_TYPE.secondary,
      fontStyle: boldFontStyle,
      color: '#fff0b8',
    }).setOrigin(1, 0.5));
    return beatUi;
  }

  const fillColor = ({ impact: 0xff5247, recovery: 0x8fd6a0, release: 0xff9d4d } as Record<string, number>)[beat.phase] ?? 0xffcf7a;
  const railX = beatX - 141, railY = beatY + 25, railW = 282;
  const beatTxt = (bx: number, by: number, str: string, col: string, ox: number, name: string, wrap?: number) =>
    scene.add.text(bx, by, str, { fontFamily, fontSize: UI_TYPE.secondary, fontStyle: boldFontStyle, color: col, resolution: 2,
      ...(wrap ? { wordWrap: { width: wrap }, maxLines: 1 } : {}) }).setOrigin(ox, 0.5).setName(name);
  beatUi.add(scene.add.rectangle(railX + railW / 2, railY, railW, 6, 0x020409, 0.84)
    .setStrokeStyle(1, 0xffcf7a, 0.28).setName('combat-enemy-beat-progress-rail'));
  const fill = scene.add.rectangle(railX, railY, railW, 6, fillColor, 0.9)
    .setOrigin(0, 0.5).setScale(Math.max(0.025, beat.progress.progress), 1).setName('combat-enemy-beat-progress-fill');
  beatUi.add(fill);
  const remaining = Math.max(0, beat.progress.durationMs - beat.progress.elapsedMs) / (beat.acceleration?.active ? beat.acceleration.multiplier : 1);
  if (remaining > 80) scene.tweens.add({ targets: fill, scaleX: 1, duration: remaining, ease: 'Linear' });
  beatUi.add(beatTxt(railX, beatY - 16, beat.progress.label, '#ffcf7a', 0, 'combat-enemy-phase-label'));
  if (beat.acceleration?.available) {
    beatUi.add(beatTxt(beatX + 141, beatY - 16, beat.acceleration.active ? `Hustle ${beat.acceleration.multiplier}×` : 'Hold: Hustle',
      beat.acceleration.active ? '#76e6dc' : '#a8b8bf', 1, 'combat-enemy-acceleration-label'));
  }
  beatUi.add(fitTextExcerpt(beatTxt(railX, beatY + 7, '', '#f6e6bd', 0, 'combat-enemy-move-label', railW), beat.move, 1));
  return beatUi;
}

function renderCommandStrip(context: BattleHudRenderContext) {
  const { scene, root } = context;
  renderCombatLog(context);
  // 156 wide at 1192: the seal outline stays inside the screen edge.
  const x = 1192;
  const y = 470;
  const busy = context.beat.active;
  const hit = quietButton(scene, { x, y, width: 156, label: busy ? 'Enemy turn' : context.roostLabel ?? 'Roost',
    name: 'combat-roost-hit', kind: 'primary', enabled: !busy, onActivate: context.onRoost });
  hit.setDisplaySize(156, 92);
  // The busy explanation is visible below; attaching a pointer tooltip would
  // re-register a deliberately disabled control with the input manager.
  if (!busy) context.attachTooltip(hit, 'End Turn', context.roostDetail ?? 'Roost and let enemies act.');

  root.add([hit, hit.getData('labelObject').setY(y - 26).setName('combat-roost-label')]);
  if (!busy) root.add(scene.add.rectangle(x, y - 10, 128, 1, 0x0b151f, 0.24));
  root.add(scene.add.text(x, y + 14, busy ? 'Enemies act\nHand returns' : context.roostPreview ?? 'Enemies act next', {
    fontFamily: context.fontFamily, fontSize: UI_TYPE.secondary, color: busy ? '#a2b1ba' : '#0b151f', resolution: 2,
    wordWrap: { width: 144 }, align: 'center',
  }).setOrigin(0.5).setName('combat-roost-preview'));
  return renderBattleBeatBadge(context);
}

function renderGuidance(context: BattleHudRenderContext) {
  if (!context.guidance) return;
  const { scene, root, gameWidth, fontFamily, boldFontStyle, guidance } = context;
  root.add(scene.add.rectangle(gameWidth / 2 - 220, 126, 600, 58, 0x06111a, 0.94)
    .setStrokeStyle(1, guidance.accent, 0.5)
    .setName('first-combat-guidance').setData('deferToCard', guidance.text.startsWith('Roost (end turn) when')));
  root.add(scene.add.text(gameWidth / 2 - 220, 126, guidance.text, {
    fontFamily,
    fontSize: UI_TYPE.primary,
    fontStyle: boldFontStyle,
    color: '#f1f8ff',
    wordWrap: { width: 572 }, resolution: 2,
    align: 'center',
  }).setOrigin(0.5).setName('first-combat-guidance').setData('deferToCard', guidance.text.startsWith('Roost (end turn) when')));
}

function renderObjective(context: BattleHudRenderContext) {
  // The immediate enemy action takes priority while input is locked. Restore
  // the optional goal when the player can act on it again.
  if (!context.objective || context.beat.active || context.guidance) return;
  const { scene, root, fontFamily, boldFontStyle, objective } = context;
  // Reserve the quiet upper-left stage lane: the upper-right belongs to
  // enemy silhouettes. First-flight guidance temporarily owns this lane.
  const x = 230;
  const y = 128;
  const panel = scene.add.rectangle(x, y, 398, 56, 0x07101a, 0.94)
    .setStrokeStyle(1, objective.accent, 0.76)
    .setName('encounter-objective').setData('deferToCard', true);
  root.add(panel);
  context.attachTooltip(panel, objective.text.split('  /  ')[0] ?? 'Encounter Goal', objective.detail);
  root.add(scene.add.text(x, y, objective.text, {
    fontFamily,
    fontSize: UI_TYPE.secondary,
    fontStyle: boldFontStyle,
    color: '#e8f1f7',
    wordWrap: { width: 378 }, resolution: 2,
    align: 'center',
  }).setOrigin(0.5).setName('encounter-objective').setData('deferToCard', true));
}

export function renderBattleSelectionPreview(
  context: BattleSelectionPreviewContext,
  preview: BattleSelectionPreviewView,
) {
  const { scene, root, gameWidth, fontFamily, boldFontStyle } = context;
  const textStyle = { fontFamily, fontSize: '19px', resolution: 2 };
  // A new decision takes precedence over the previous hit's decoration.
  for (const layer of scene.children.list) {
    if (!(layer instanceof Phaser.GameObjects.Container)) continue;
    for (const object of [...layer.list]) {
      if (object.name === 'combat-number-feedback' && object.getData('placement') === 'target-lane') object.destroy();
    }
  }
  const targetHp = preview.targetHp;
  if (targetHp) {
    const lostWidth = Math.max(2, targetHp.width * (targetHp.beforeFraction - targetHp.afterFraction));
    const left = targetHp.x - targetHp.width / 2;
    const afterX = left + targetHp.width * targetHp.afterFraction;
    const accent = targetHp.defeated ? context.gold : context.cyan;
    root.add(scene.add.rectangle(afterX + lostWidth / 2, targetHp.y, lostWidth, targetHp.height - 6, accent, 0.62)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setName('combat-enemy-outcome-preview'));
    root.add(scene.add.rectangle(afterX, targetHp.y, 2, targetHp.height, accent, 0.96)
      .setName('combat-enemy-outcome-preview'));
    // Exact remaining Cohesion/lethal text lives in the decision forecast.
    // Keep the meter overlay; reserve the row below vitals for enemy statuses.
  }

  const y = 412;
  const container = scene.add.container(0, 0).setName('combat-selection-preview');
  const risk = root.getByName('combat-roost-preview') as Phaser.GameObjects.Text | undefined;
  if (risk && preview.survival) {
    const original = risk.text, font = risk.style.fontSize;
    const s = preview.survival;
    risk.setFontSize(18).setText(`Now: ${original.startsWith('Est.') ? '~' : ''}${s.before} HP loss\nThen: ${s.after === undefined ? '?' : `${s.uncertainty.length ? '~' : ''}${s.remaining === 0 ? 'defeat' : `${s.after} HP loss`}`}`)
      .setData('survivalDetail', s.detail);
    container.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (risk.active) risk.setFontSize(font).setText(original).setData('survivalDetail', undefined);
    });
  }
  // History and the current decision share one quiet lane above the hand.
  // A card decision temporarily takes precedence over history and the Roost
  // lesson. Cancellation restores the lesson.
  const logObjects = root.list.filter(child => child.name === 'combat-log-hit' || child.name === 'combat-log-latest' || child.getData('deferToCard')) as (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text)[];
  const previousVisibility = logObjects.map(child => child.visible);
  logObjects.forEach(child => child.setVisible(false));
  container.once(Phaser.GameObjects.Events.DESTROY, () => {
    logObjects.forEach((child, index) => { if (child.active) child.setVisible(previousVisibility[index]); });
  });
  container.add(scene.add.rectangle(gameWidth / 2, y, 600, 52, 0x07121d, 0.98)
    .setRounded(8).setStrokeStyle(1.3, context.cyan, 0.72)
    .setName('combat-outcome-preview'));
  container.add(scene.add.rectangle(gameWidth / 2, y - 24, 572, 1, 0xffffff, 0.16));
  const titleY = y - 13;
  // The selected hand card and enemy already identify the action. Keep the
  // real forecast to two rows, below the crowded enemy-status lane.
  if (!preview.fields) {
    const title = scene.add.text(gameWidth / 2 - 284, titleY, '', {
      ...textStyle,
      fontStyle: boldFontStyle,
      color: '#ffe7a8',
      fixedWidth: 368,
      wordWrap: { width: 368, useAdvancedWrap: true },
      align: 'left',
      maxLines: 1,
    }).setOrigin(0, 0.5).setName('combat-selection-card-target');
    container.add(fitTextExcerpt(title, `${preview.card} → ${preview.target}`, 1));
  }
  // The right end of the decision lane clears enemy statuses, Roost and both
  // ordinary/paged hands. The left gutter belongs to paging and inspection.
  // With fields, the confirm takes the first spot whose full touch area keeps
  // 8 units clear of every enemy panel and Roost: above Roost, then between
  // the status lane and the hand right of the forecast, then the old decision
  // lane. Enemy panels move with the cluster.
  const pad = (MIN_SUPPORTED_TOUCH_TARGET - 24) / 2;
  const blockers = root.list.filter(o => ['combat-enemy-vitals', 'combat-enemy-status-panel', 'combat-boss-phase-badge',
    'combat-objective-target', 'combat-elite-badge', 'combat-enemy-intent-badge', 'combat-roost-hit'].includes(o.name))
    .map(o => (o as unknown as Phaser.GameObjects.Components.GetBounds).getBounds());
  // Last: the left of the forecast row, below the outer enemies' statuses,
  // for crowded boss clusters whose own status sits lower.
  const sideSpots: Array<[number, number, number]> = [[1196, 387, 164], [1027, 408, 150], [1050, 400, 188], [683, 407, 188]];
  // Without fields the confirm first tries its place inside the forecast row.
  const spots = preview.fields ? sideSpots : [[gameWidth / 2 + 190, titleY, 188] as [number, number, number], ...sideSpots];
  const clearSpot = spots.find(([sx, sy, sw]) => {
    const side = sw < 188 ? 2 : 6;
    const hit = new Phaser.Geom.Rectangle(sx - sw / 2 - side - 8, sy - 12 - pad - 8, sw + side * 2 + 16, 24 + pad * 2 + 16);
    return blockers.every(b => !Phaser.Geom.Rectangle.Overlaps(hit, b));
  }) ?? spots[0];
  const [commandX, spotY, commandW] = clearSpot;
  // In the forecast row with fields, the frame takes the notice row and its
  // touch area reaches up over the static fields, still clear of the hand.
  const inRow = commandX < gameWidth / 2 + 190;
  const commandY = inRow && preview.fields ? y + 13 : spotY;
  if (inRow) {
    // The card → target title yields the row's right half to the confirm.
    const title = container.getByName('combat-selection-card-target') as Phaser.GameObjects.Text | null;
    if (title) fitTextExcerpt(title.setFixedSize(220, 0).setWordWrapWidth(220, true), `${preview.card} → ${preview.target}`, 1);
  }
  // Narrow side spots keep the label at the 18px floor by wrapping it onto two
  // lines in a taller frame; the frame stays inside the 58-unit touch area.
  const narrow = commandW < 188;
  const frameH = narrow ? 46 : 24;
  const commandFrame = scene.add.rectangle(commandX, commandY, commandW, frameH, 0x102534, 0.98)
    .setRounded(7).setStrokeStyle(1.2, context.gold, 0.78)
    .setName('combat-selection-command-frame')
    .setData('placement', { spot: spots.indexOf(clearSpot), blockers: blockers.map(b => [b.left, b.top, b.right, b.bottom].map(Math.round)) });
  container.add(commandFrame);
  const commandLabel = scene.add.text(commandX, commandY, 'CONFIRM TO PLAY', {
    ...textStyle,
    fontSize: narrow ? '18px' : textStyle.fontSize,
    fontStyle: boldFontStyle,
    color: '#dffbff',
    ...(narrow ? { align: 'center', lineSpacing: -2, wordWrap: { width: commandW - 10 } } : {}),
  }).setOrigin(0.5).setName('combat-selection-command');
  container.add(commandLabel);
  const confirm = context.onConfirm;
  if (confirm) {
    // A real control: a 44px hit area without growing the drawn frame into
    // the enemy and Roost lanes around it.
    const paint = (on: boolean) => commandFrame.setFillStyle(on ? 0x1b4a5e : 0x102534, 0.98)
      .setStrokeStyle(on ? 2 : 1, on ? 0xffe7a8 : context.gold, on ? 1 : 0.72);
    const side = narrow ? 2 : 6;
    const hitTop = spotY - 12 - pad - (commandY - frameH / 2);
    commandFrame.setInteractive(new Phaser.Geom.Rectangle(-side, hitTop, commandW + side * 2, 24 + pad * 2), Phaser.Geom.Rectangle.Contains)
      .setData({ controlKind: 'primary', enabled: true, labelObject: commandLabel,
        accessibleLabel: `Confirm to play ${preview.card} (${controlBindingLabel('confirm')})` })
      .on('pointerover', () => paint(true)).on('pointerout', () => paint(false))
      .on('pointerdown', (_p: unknown, _x: number, _y: number, event?: Phaser.Types.Input.EventData) => {
        event?.stopPropagation();
        confirm();
      });
    if (commandFrame.input) commandFrame.input.cursor = 'pointer';
  }
  if (preview.fields) {
    const { cost, impact, protection, notice, critical } = preview.fields;
    container.add([scene.add.rectangle(gameWidth / 2 - 95, y - 13, 1, 15, context.cyan, 0.26),
      scene.add.rectangle(gameWidth / 2 + 95, y - 13, 1, 15, context.cyan, 0.26)]);
    for (const [index, value] of [cost, impact, protection].entries()) {
      container.add(scene.add.text(gameWidth / 2 - 190 + index * 190, y - 13, value, {
        ...textStyle, fontStyle: boldFontStyle, color: '#dffbff',
      }).setOrigin(0.5).setName(['combat-selection-summary', 'combat-selection-impact', 'combat-selection-protection'][index]));
    }
    const survival = preview.survival;
    const reason = survival?.uncertainty[0];
    const estimate = !survival ? notice : survival.after === undefined
      ? 'Then ? · Full rules: check cost and choices'
      : reason ? `Forecast ~ ${(reason.match(/draw|Waymark|Leader/i)?.[0] ?? 'conditional').toLowerCase()} effects · Full rules`
      : notice;
    const noticeText = scene.add.text(inRow ? gameWidth / 2 - 175 : gameWidth / 2, y + 13, '', {
      ...textStyle, color: critical ? '#ffe08a' : '#a6c7d6',
      ...(inRow ? { fixedWidth: 230, wordWrap: { width: 230, useAdvancedWrap: true }, align: 'center' } : {}),
    }).setOrigin(0.5).setName('combat-selection-notice').setData('critical', critical);
    container.add(fitTextExcerpt(noticeText, critical ? notice : estimate, 1));
  } else {
    const summary = scene.add.text(gameWidth / 2, y + 13, '', {
      ...textStyle, fontStyle: boldFontStyle,
      color: '#dffbff', fixedWidth: 570, wordWrap: { width: 570, useAdvancedWrap: true },
      align: 'center', maxLines: 1,
    }).setOrigin(0.5).setName('combat-selection-summary');
    container.add(fitTextExcerpt(summary, preview.summary, 1));
  }
  root.add(container);
  return container;
}

export function renderBattleHud(context: BattleHudRenderContext): BattleHudRenderResult {
  renderBattleHudPiles(context);
  return renderBattleHudOverlay(context);
}

export function renderBattleHudPiles(context: BattleHudRenderContext) {
  context.piles.forEach((pile) => renderPile(context, pile));
}

export function renderBattleHudOverlay(context: BattleHudRenderContext): BattleHudRenderResult {
  const beatUi = renderCommandStrip(context);
  renderGuidance(context);
  renderObjective(context);
  return { beatUi };
}
