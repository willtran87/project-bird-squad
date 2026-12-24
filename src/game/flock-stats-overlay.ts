import { UI_DISPLAY_FONT, UI_FONT as TOKEN_FONT } from './ui-tokens';
import type Phaser from 'phaser';
import { bindControlActions, controlBindingLabel } from './input-bindings';
import { bindChoiceHint } from './choice-input-hints';
import { UI_TYPE, UI_FIELD, UI_FONT, UI_SOFT } from './theme';
import { quietButton } from './quiet-ui';

export interface FlockStatRow { label: string; base: number; bonus: number; total: number }
// Keep scene adapters stable; this reader no longer needs ornate frames.
export interface RouteFlockStatsContext {
  scene: Phaser.Scene;
  rows: FlockStatRow[];
  renderFieldPanel: unknown;
  renderCloseControl: unknown;
  onClose: () => void;
  reducedMotion: boolean;
}
export interface BattleFlockStatsContext extends RouteFlockStatsContext {
  root: Phaser.GameObjects.Container;
  battleRows: Array<[string, string]>;
}

function trimBox(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, cx: number, cy: number, w: number, h: number) {
  const l = cx - w / 2, r = cx + w / 2, t = cy - h / 2, b = cy + h / 2;
  const g = scene.add.graphics();
  g.lineStyle(1, 0xdcc084, 0.24).strokeRoundedRect(l + 8, t + 8, w - 16, h - 16, 9);
  g.lineStyle(1.6, 0xf2d398, 0.76);
  for (const [bx, by, sx, sy] of [[l + 15, t + 15, 1, 1], [r - 15, t + 15, -1, 1], [l + 15, b - 15, 1, -1], [r - 15, b - 15, -1, -1]] as const) {
    g.lineBetween(bx, by, bx + sx * 16, by).lineBetween(bx, by, bx, by + sy * 16);
  }
  g.fillStyle(0xf2d398, 0.95).fillTriangle(cx, t + 3, cx + 6, t + 8, cx, t + 13).fillTriangle(cx, t + 3, cx - 6, t + 8, cx, t + 13);
  parent.add(g);
}

function renderStats(context: RouteFlockStatsContext, battleRows?: Array<[string, string]>) {
  const { scene, rows, onClose } = context;
  const combat = !!battleRows;
  const panel = scene.add.container(0, 0).setName('flock-stats-reader');
  if ('root' in context) (context as BattleFlockStatsContext).root.add(panel);
  const left = combat ? 110 : 220, width = combat ? 1060 : 840;
  const text = (x: number, y: number, value: string, wrap: number, size = 22, color = '#dbe8f2') => {
    const label = scene.add.text(x, y, value, { fontFamily: TOKEN_FONT, fontSize: size + 'px', color,
      resolution: 2, wordWrap: { width: wrap, useAdvancedWrap: true }, lineSpacing: 2 });
    panel.add(label); return label;
  };
  panel.add(scene.add.rectangle(640, 360, 1280, 720, 0x020409, 0.92).setInteractive());
  panel.add(scene.add.rectangle(640, 360, width, 640, 0x08111b, 1)
    .setRounded(12).setStrokeStyle(1.5, 0xc9b079, 0.76).setName('flock-stats-panel'));
  trimBox(scene, panel, 640, 360, width, 640);
  text(left + 36, 76, 'Flock Stats', width - 72, 34, '#ffe1a3').setFontFamily(UI_DISPLAY_FONT);
  text(left + 36, 130, combat ? 'Deck bonuses and current combat values.' : 'Passive bonuses from your whole deck.', width - 72, 20, '#abc4d4');
  const tableLeft = left + 36, tableWidth = combat ? 542 : 768;
  const rowName = (label: string) => combat && label === 'Cohesion' ? 'Max Cohesion' : combat && label === 'Wingbeats' ? 'Next Wingbeats' : label;
  panel.setData('summary', 'Flock Stats. Reading only. ' + rows.map(row =>
    rowName(row.label) + ': base ' + row.base + ', bonus ' + row.bonus + ', total ' + row.total + '.').join(' ') +
    (battleRows ? ' This combat: ' + battleRows.map(row => row.join(' ')).join(', ') + '. Open Sky Guard total is remaining charges.' : '') +
    ' Back or controller B closes this view without changing your decision.');
  const columns = [tableLeft, tableLeft + tableWidth - 218, tableLeft + tableWidth - 110, tableLeft + tableWidth];
  ['Stat', 'Base', 'Bonus', 'Total'].forEach((value, i) =>
    text(columns[i], 178, value, i ? 96 : 240, 18, '#c9b079').setOrigin(i ? 1 : 0, 0));
  panel.add(scene.add.rectangle(tableLeft + tableWidth / 2, 208, tableWidth, 1, 0xc9b079, 0.42));
  const bars = scene.add.graphics().setName('flock-stats-bars');
  panel.add(bars);
  rows.forEach((row, index) => {
    const y = 216 + index * 37;
    if (index % 2 === 0) panel.add(scene.add.rectangle(tableLeft + tableWidth / 2, y + 16, tableWidth, 35, 0x11202c, 0.48).setRounded(5));
    const cap = Math.max(1, row.total, row.base + Math.abs(row.bonus), row.label === 'Cohesion' ? 100 : 10);
    const barW = Math.min(184, tableWidth - 350), baseW = Math.max(4, Math.min(barW, (row.base / cap) * barW));
    bars.fillStyle(0x0c1926, 0.92).fillRoundedRect(tableLeft, y + 29, barW, 4, 2);
    if (row.base > 0) bars.fillStyle(0x5c8fae, 0.85).fillRoundedRect(tableLeft, y + 29, baseW, 4, 2);
    if (row.bonus > 0) {
      const bonX = row.base > 0 ? tableLeft + baseW : tableLeft;
      const bonW = Math.min(barW - (row.base > 0 ? baseW : 0), (row.bonus / cap) * barW);
      bars.fillStyle(0x8df4ff, 0.95).fillRoundedRect(bonX, y + 29, Math.max(4, bonW), 4, 2);
    }
    const name = rowName(row.label);
    const values = [name, String(row.base), row.bonus > 0 ? '+' + row.bonus : String(row.bonus), String(row.total)];
    values.forEach((value, i) => text(columns[i], y, value, i ? 100 : tableWidth - 330, 22,
      i === 3 ? '#ffe1a3' : i === 2 && row.bonus > 0 ? '#8df4ff' : '#dbe8f2')
      .setOrigin(i ? 1 : 0, 0).setName('flock-stats-cell-' + index + '-' + i));
  });
  if (battleRows) {
    panel.add(scene.add.rectangle(726, 385, 1, 382, 0xc9b079, 0.34));
    text(758, 178, 'THIS COMBAT', 380, 18, '#c9b079');
    battleRows.forEach(([label, value], index) => {
      const y = 218 + index * 42;
      text(758, y, label, 260, 22).setName('flock-stats-combat-label-' + index);
      text(1134, y, value, 110, 22, '#ffe1a3').setOrigin(1, 0).setName('flock-stats-combat-value-' + index);
    });
    text(758, 496, 'Next Wingbeats: starting energy next turn.\nOpen Sky Guard: remaining charges.', 376, 18, '#abc4d4');
  }
  text(left + 36, 598, 'Card bonuses change when cards join,\nleave or are Preened.', width - 320, 18, '#abc4d4');
  const closeX = left + width - 134;
  const close = quietButton(scene, { x: closeX, y: 624, width: 196, label: 'Back',
    name: 'flock-stats-close', onActivate: onClose });
  panel.add([close, close.getData('labelObject')]);
  bindChoiceHint(scene, close.getData('labelObject'), mode =>
    mode === 'pointer' ? 'Back' : 'Back · ' + (mode === 'controller' ? 'B' : controlBindingLabel('back')));
  return panel;
}

export function renderRouteFlockStats(context: RouteFlockStatsContext) { return renderStats(context); }
export function renderBattleFlockStats(context: BattleFlockStatsContext) { return renderStats(context, context.battleRows); }

interface BossPrep {
  bossName: string; pressure: string; thesis?: string; phaseHint?: string;
  primaryTests: string[]; strategyHints: string[]; needs: string[]; usefulNodes: string[];
  readiness: { cover: string; damage: string; recovery: string; moltSafety: string; supplies: number };
}

/** Reuses the route dossier's modal ownership; never arms or commits travel. */
export function renderBossPrep(context: {
  scene: Phaser.Scene; prep: BossPrep; page: number; onPage: (page: number) => void;
  onClose: () => void; ownsInput: () => boolean;
}) {
  const { scene, prep, ownsInput } = context;
  const root = scene.add.container(0, 0).setName('flock-stats-reader');
  root.setData('bossPrep', true);
  root.add(scene.add.rectangle(640, 360, 1280, 720, 0x020409, 0.94).setInteractive());
  root.add(scene.add.rectangle(640, 360, 1040, 640, 0x08111b, 1)
    .setRounded(12).setStrokeStyle(1.5, 0xc9b079, 0.76).setName('boss-prep-reader-panel'));
  trimBox(scene, root, 640, 360, 1040, 640);
  const text = (parent: Phaser.GameObjects.Container, x: number, y: number, value: string,
    width = 920, size: number = UI_TYPE.primary, color = UI_FIELD.text) => {
    const label = scene.add.text(x, y, value, { fontFamily: UI_FONT, fontSize: size,
      color, resolution: UI_TYPE.resolution, wordWrap: { width, useAdvancedWrap: true }, lineSpacing: 5 });
    label.setData('primary', size >= UI_TYPE.primary);
    parent.add(label); return label;
  };
  text(root, 156, 62, 'BOSS PREPARATION · READ ONLY', 780, UI_TYPE.secondary, UI_SOFT);
  text(root, 156, 92, prep.bossName, 780, 32, UI_FIELD.warm);
  const button = (x: number, y: number, width: number, label: string, name: string, action: () => void) => {
    const hit = quietButton(scene, { x, y, width, label, name,
      onActivate: () => { if (ownsInput()) action(); } });
    root.add([hit, hit.getData('labelObject')]);
    return hit;
  };
  button(1060, 94, 140, 'Back', 'boss-prep-close', context.onClose);
  let page = Math.max(0, Math.min(2, context.page));
  const body = scene.add.container(0, 0).setName('boss-prep-reader-body');
  root.add(body);
  const names = ['Threat', 'Strategy', 'Readiness'];
  const tabs = names.map((name, index) => button(340 + index * 300, 172, 280, name,
    'boss-prep-tab-' + index, () => show(index)));
  const tabBar = scene.add.rectangle(340 + page * 300, 198, 240, 3, UI_FIELD.cyan, 0.95);
  root.add(tabBar);
  const navigation = text(root, 156, 634, '', 940, UI_TYPE.secondary, UI_SOFT);
  bindChoiceHint(scene, navigation, mode => mode === 'controller'
    ? 'D-pad / LB / RB: section · B: back · Reading does not start the fight.'
    : `${controlBindingLabel('previous')} / ${controlBindingLabel('next')}: section · ${controlBindingLabel('back')}: back · Reading does not start the fight.`);
  const show = (index: number) => {
    page = (index + names.length) % names.length;
    context.onPage(page);
    root.setData('page', page);
    body.removeAll(true);
    tabs.forEach((tab, i) => {
      const active = i === page;
      tab.setData('selected', active).setFillStyle(active ? 0x163142 : 0x0d1a26, 0.98)
        .setStrokeStyle(active ? 1.8 : 1.2, active ? 0x8df4ff : 0x567082, active ? 0.98 : 0.65);
      (tab.getData('labelObject') as Phaser.GameObjects.Text | undefined)?.setColor(active ? '#fff4d4' : '#dce8f2');
    });
    scene.tweens.killTweensOf(tabBar);
    scene.tweens.add({ targets: tabBar, x: 340 + page * 300, duration: 115, ease: 'Cubic.easeOut' });
    const lines: string[] = [];
    let y = 226;
    const paragraph = (label: string, value: string) => {
      const heading = text(body, 156, y, label, 920, UI_TYPE.secondary, UI_SOFT);
      y += heading.height + 8;
      const content = text(body, 156, y, value);
      y += content.height + 24;
      lines.push(label + ': ' + value);
    };
    if (page === 0) {
      paragraph('District challenge', prep.thesis ?? 'Prepare your deck before the final crossing.');
      paragraph('Tests your', prep.primaryTests.join(' · ') || 'Flock build');
      const pressureNames: Record<string, string> = { cover: 'Cover', heavy: 'Heavy strikes',
        snag: 'Snags', openSky: 'Open Sky', multi: 'Multi-hit', tempo: 'Tempo', winded: 'Winded' };
      paragraph('Pressure', prep.pressure.split(',').map(tag => pressureNames[tag.trim()] ?? tag.trim()).join(' · '));
      paragraph('Phase change', prep.phaseHint ?? 'No additional phase information.');
    } else if (page === 1) {
      prep.strategyHints.forEach((hint, index) => paragraph('Plan ' + (index + 1), hint));
      if (!prep.strategyHints.length) paragraph('Plan', 'Inspect enemy intents and keep a defensive option ready.');
    } else {
      const values: Array<[string, string]> = [
        ['Cover', prep.readiness.cover], ['Damage', prep.readiness.damage],
        ['Recovery', prep.readiness.recovery], ['Molt / Open Sky', prep.readiness.moltSafety],
        ['Packed supplies', String(prep.readiness.supplies)],
      ];
      const pips = scene.add.graphics().setName('boss-prep-readiness-pips');
      body.add(pips);
      values.forEach(([label, value], rIdx) => {
        text(body, 156, y, label, 420);
        if (rIdx < 4) {
          const tier = value === 'strong' ? 3 : value === 'steady' ? 2 : 1;
          const color = tier === 3 ? 0x8fd6a0 : tier === 2 ? 0xf2c97d : 0xff8f78;
          for (let p = 0; p < 3; p += 1) {
            const px = 610 + p * 18, py = y + 12;
            if (p < tier) pips.fillStyle(color, 0.92).fillRoundedRect(px, py - 5, 13, 10, 3);
            else pips.lineStyle(1.2, 0x4d6475, 0.6).strokeRoundedRect(px, py - 5, 13, 10, 3);
          }
        }
        text(body, 700, y, value, 380, UI_TYPE.primary, value === 'low' ? '#ffd0bf' : UI_FIELD.warm);
        lines.push(label + ': ' + value); y += 40;
      });
      y += 12;
      paragraph('Route for', prep.needs.join(' · ') || 'No low categories');
      paragraph('Useful stops', prep.usefulNodes.join(' · ') || 'Final crossing');
      const note = 'Coverage: low 0–1 · steady 2–3 · strong 4+ relevant cards.';
      text(body, 156, 596, note, 920, UI_TYPE.secondary, UI_SOFT);
      lines.push(note);
    }
    root.setData('summary', `Boss preparation. ${prep.bossName}. ${names[page]}. ${lines.join('. ')}. ${navigation.text}`);
  };
  const turn = (direction: number, event?: KeyboardEvent) => {
    if (root.active && ownsInput() && !event?.repeat) show(page + direction);
  };
  const unbind = bindControlActions(scene, {
    previous: event => turn(-1, event), next: event => turn(1, event),
  });
  const pad = (_pad: unknown, button: { index?: number }) => {
    if (!root.active || !ownsInput()) return;
    if ([4, 14].includes(button.index ?? -1)) show(page - 1);
    if ([5, 15].includes(button.index ?? -1)) show(page + 1);
  };
  scene.input.gamepad?.on('down', pad);
  root.once('destroy', () => {
    unbind();
    scene.input.gamepad?.off('down', pad);
  });
  show(page);
  return root;
}
