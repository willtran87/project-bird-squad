import Phaser from 'phaser';
import type { BattleHandCardPreviewView } from './render-hand';
import { combatCardKeywordSections } from '../keyword-definitions';

export interface CardDetailContext {
  scene: Phaser.Scene;
  fontFamily: string;
  boldFontStyle: string;
  previousLabel: string;
  nextLabel: string;
  backLabel: string;
  onClose: () => void;
  announce: (text: string) => void;
  ui: typeof import('../theme').DECISION_UI;
  typography: Pick<typeof import('../theme').UI_TYPE, 'primary' | 'secondary'>;
  createButton: typeof import('../quiet-ui').quietButton;
}

/** How far the reading column moves right to make room for the large card. */
export const READER_FACE_SHIFT = 150;

/** Read-only, explicitly opened card help. It never mutates a combat decision. */
export function renderCombatCardDetail(context: CardDetailContext, card: BattleHandCardPreviewView, _source?: unknown, faceColumn = false) {
  return renderCombatReader(context, {
    faceColumn,
    name: card.name, kind: 'card', badge: `${card.cost} Wingbeat${card.cost === 1 ? '' : 's'}`,
    sections: [
      { heading: card.usesMolt ? 'ACTIVE · MOLT' : 'ACTIVE · NOW', body: card.currentText },
      ...(card.outcome ? [{ heading: 'PLAY NOW · OUTCOME', body: card.outcome }] : []),
      ...(card.sequence ? [{ heading: 'PLAY NOW · EFFECT ORDER', body: card.sequence }] : []),
      ...(card.alternateText ? [{ heading: card.alternateLabel ?? 'ALTERNATE', body: card.alternateText }] : []),
      { heading: 'PASSIVE FLOCK CONTRIBUTION', body: `${card.upgraded ? 'Preened. ' : ''}${card.stats || 'No passive contribution.'}\n\nPassive stats, not on-play effects. The combat forecast includes current modifiers.` },
      ...combatCardKeywordSections(card),
    ],
  });
}

export function renderCombatHistory(context: CardDetailContext, entries: string[]) {
  return renderCombatReader(context, {
    name: 'Combat history', kind: 'history', badge: `${entries.length} events`,
    sections: [{ heading: 'RECENT EVENTS · OLDEST FIRST', body: entries.map((entry, index) => `${index + 1}. ${entry}`).join('\n\n') || 'No events yet.' }],
  });
}

export function renderCombatReader(context: CardDetailContext, content: {
  name: string; kind: 'card' | 'history' | 'waymark'; badge: string; sections: Array<{ heading: string; body: string }>;
  /** Widen the panel and leave its left column free for the large card. */
  faceColumn?: boolean;
}) {
  const { scene, fontFamily, boldFontStyle, ui: UI, typography } = context;
  const layer = scene.add.container(0, 0).setDepth(960).setName('combat-card-detail');
  const add = <T extends Phaser.GameObjects.GameObject>(object: T) => { layer.add(object); return object; };
  // With a face column the reading column keeps its width and moves right.
  const ox = content.faceColumn ? READER_FACE_SHIFT : 0;
  const text = (x: number, y: number, value: string, size = UI.bodySize as number, width = 664) =>
    add(scene.add.text(x + ox, y, value, {
      fontFamily, fontSize: `${size}px`, color: UI.text, resolution: UI.resolution,
      wordWrap: { width, useAdvancedWrap: true }, lineSpacing: 4,
    }));
  const pw = content.faceColumn ? 1100 : 760;
  add(scene.add.rectangle(640, 360, 1280, 720, 0x02070d, 0.94).setInteractive().setName('combat-card-detail-shield'));
  add(scene.add.rectangle(640, 360, pw, 568, UI.surface, 1).setRounded(12).setStrokeStyle(1.4, 0xc9b079, 0.72).setName('combat-card-detail-panel'));
  add(scene.add.rectangle(640, 360, pw - 16, 552, 0, 0).setRounded(9).setStrokeStyle(1, 0xdcc084, 0.24));
  layer.setData('kind', content.kind);
  const kinds = { history: 'COMBAT HISTORY', waymark: 'WAYMARK DETAILS', card: 'CARD DETAILS' };
  text(288, 100, `${kinds[content.kind]} · READING ONLY`, typography.secondary).setColor(UI.secondary);
  const title = text(288, 136, content.name, UI.titleSize, 540).setFontStyle(boldFontStyle).setName('combat-card-detail-title');
  const titleLines = title.getWrappedText();
  title.setText(titleLines.slice(0, 3).join('\n') + (titleLines.length > 3 ? '…' : ''));
  const badgePill = add(scene.add.rectangle(0, 149, 40, 30, 0x102230, 0.94).setRounded(7).setStrokeStyle(1, 0xc9b079, 0.55));
  const badgeLbl = text(983, 138, content.badge, typography.secondary, 140).setOrigin(1, 0).setColor('#ffe7b0').setFontStyle(boldFontStyle);
  badgePill.setSize(badgeLbl.width + 20, 30).setX(983 + ox - badgeLbl.width / 2);
  const headingY = Math.max(224, title.y + title.height + 20);
  add(scene.add.rectangle(640 + ox, headingY - 16, 704, 1, 0xc9b079, 0.36));
  const heading = text(288, headingY, '', typography.secondary).setColor('#ffe7b0').setFontStyle(boldFontStyle).setName('combat-card-detail-heading');
  const body = text(288, headingY + 30, '').setName('combat-card-detail-body');
  const pages: Array<{ heading: string; body: string }> = [];
  const sections = [...(titleLines.length > 3 ? [{ heading: 'FULL NAME', body: content.name }] : []), ...content.sections];
  for (const s of sections) {
    let chunk: string[] = [];
    for (const line of body.getWrappedText(s.body)) {
      body.setText([...chunk, line].join('\n'));
      if (body.y + body.height > 502 && chunk.length) { pages.push({ heading: s.heading, body: chunk.join('\n') }); chunk = []; }
      chunk.push(line);
    }
    if (chunk.length) pages.push({ heading: s.heading, body: chunk.join('\n') });
  }
  const pageLabel = text(640, 526, '', typography.secondary, 200).setOrigin(0.5, 0).setColor(UI.secondary).setName('combat-card-detail-page');
  let page = 0;
  const buttons: Phaser.GameObjects.Rectangle[] = [], labels: Phaser.GameObjects.Text[] = [];
  const showPage = (index: number) => {
    page = Phaser.Math.Clamp(index, 0, pages.length - 1);
    const cur = pages[page];
    heading.setText(cur.heading); body.setText(cur.body); pageLabel.setText(`${page + 1} / ${pages.length}`);
    layer.setData({ page, pageCount: pages.length, pages, heading: cur.heading, body: cur.body });
    buttons.forEach((b, i) => {
      const on = i === 2 || (i === 0 ? page > 0 : page < pages.length - 1);
      b.setData('enabled', on).setAlpha(on ? 1 : 0.45); labels[i]?.setAlpha(on ? 1 : 0.48);
    });
    context.announce(`${content.name}. ${cur.heading}. Page ${page + 1} of ${pages.length}. ${cur.body}`);
  };
  ([
    [397, `Previous · ${context.previousLabel}`, 'previous', () => showPage(page - 1)],
    [640, `Next · ${context.nextLabel}`, 'next', () => showPage(page + 1)],
    [883, `Back · ${context.backLabel}`, 'close', context.onClose],
  ] as const).forEach(([x, lbl, slug, fn]) => {
    const hit = add(context.createButton(scene, { x: x + ox, y: 588, width: 210, label: lbl, name: `combat-card-detail-${slug}`, onActivate: fn }));
    buttons.push(hit); labels.push(add(hit.getData('labelObject') as Phaser.GameObjects.Text));
  });
  layer.setData({
    updateBindings: (prev: string, next: string, back: string) => [prev, next, back].forEach((k, i) => labels[i].setText(`${['Previous', 'Next', 'Back'][i]} · ${k}`)),
    changePage: (d: number) => showPage(page + d),
    cardName: content.name,
  });
  showPage(content.kind === 'history' ? pages.length - 1 : 0);
  return layer;
}
