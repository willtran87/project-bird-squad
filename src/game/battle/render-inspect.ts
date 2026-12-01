import { setTextureFilter } from '../texture-filter';
import Phaser from 'phaser';
import { MIN_SUPPORTED_TOUCH_TARGET } from '../theme';
import { fitTextExcerpt } from '../text-excerpt';
import { addRarityFrame, handFaceInfo } from './card-objects';
import { bindChoiceHint } from '../choice-input-hints';
import { controlBindingLabel } from '../input-bindings';
import { prefersReducedMotion, birdAudio } from '../shared/runtime-bridge';
import { addSuitWatermark } from '../world-glyphs';

const prevZoneTabX = new WeakMap<Phaser.Scene, number>();
const lastInspectSoundAt = new WeakMap<Phaser.Scene, number>();

export type BattleInspectMode = 'deck' | 'draw' | 'discard' | 'cleared';

export interface BattleInspectStatView {
  icon?: string;
  value: number;
}

export interface BattleInspectCardView {
  id: string;
  name: string;
  bird: string;
  label: string;
  zone: string;
  zoneIcon: string;
  zoneRank: number;
  cost: number;
  upgraded: boolean;
  type: 'major' | 'minor' | 'molt' | 'aviary';
  usesMolt: boolean;
  currentText: string;
  alternateText: string;
  targetIcon: string;
  targetLabel: string;
  roleIcon: string;
  roleLabel: string;
  stats: BattleInspectStatView[];
  artKey?: string;
  snag: boolean;
}

export interface BattleInspectRenderContext {
  scene: Phaser.Scene;
  target: Phaser.GameObjects.Container;
  width: number;
  height: number;
  mode: BattleInspectMode;
  title: string;
  cards: BattleInspectCardView[];
  selectedCardId?: string;
  scroll: number;
  visibleRows: number;
  rowHeight: number;
  drawCount: number;
  deckCount: number;
  discardCount: number;
  clearedCount: number;
  fontFamily: string;
  boldFontStyle: string;
  goldColor: string;
  softColor: string;
  cyanColor: string;
  onClose: () => void;
  renderSnagArt: (cardId: string, x: number, y: number, width: number, height: number, alpha: number) => boolean;
  onInspect: (cardId: string) => void;
  onRead: () => void;
  onScroll: (delta: number) => void;
  onSwitchMode: (mode: BattleInspectMode) => void;
  onConfirmSound: () => void;
}

const DETAIL = {
  artX: 664,
  artY: 402,
  artW: 236,
  artH: 354,
  textX: 810,
  textW: 296,
};

function textureReady(scene: Phaser.Scene, key: string) {
  if (!key || !scene.textures.exists(key)) return false;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  return true;
}

function renderZoneCount(
  context: BattleInspectRenderContext,
  mode: BattleInspectMode,
  label: string,
  value: number,
  x: number,
  accent: number,
) {
  const y = 146;
  const active = context.mode === mode;
  context.target.add(context.scene.add.rectangle(x, y, 236, 54, active ? 0x102736 : 0x09131f, active ? 0.98 : 0.78)
    .setRounded(8)
    .setStrokeStyle(active ? 2 : 1.2, active ? 0x8df4ff : accent, active ? 0.96 : 0.42)
    .setName(`combat-pile-zone-${mode}-frame`));
  context.target.add(context.scene.add.text(x, y, `${label} · ${value}`, {
    fontFamily: context.fontFamily,
    fontSize: '20px', resolution: 2,
    fontStyle: context.boldFontStyle,
    color: active ? '#fff6dc' : '#dce8f2',
  }).setOrigin(0.5).setName(`combat-pile-zone-${mode}-label`));
  if (active) {
    const bar = context.scene.add.rectangle(x, y + 24, 206, 3, 0x8df4ff, 1);
    const prev = prevZoneTabX.get(context.scene);
    prevZoneTabX.set(context.scene, x);
    if (prev !== undefined && prev !== x && !prefersReducedMotion()) {
      bar.setX(prev);
      context.scene.tweens.add({ targets: bar, x, duration: 115, ease: 'Cubic.easeOut' });
    }
    context.target.add(bar);
  }
  const hit = context.scene.add.rectangle(x, y, 236, MIN_SUPPORTED_TOUCH_TARGET, 0x020409, 0.001)
    .setInteractive({ useHandCursor: true })
    .setName(`combat-pile-zone-${mode}-hit`)
    .setData('mode', mode)
    .setData('active', active);
  hit.on('pointerdown', () => {
    if (active) return;
    context.onConfirmSound();
    context.onSwitchMode(mode);
  });
  context.target.add(hit);
}

function renderHeader(context: BattleInspectRenderContext) {
  const close = context.scene.add.rectangle(1062, 78, 148, 58, 0x10202c, 0.98)
    .setRounded(8)
    .setStrokeStyle(1.3, 0xc9b079, 0.78).setInteractive({ useHandCursor: true }).setName('combat-pile-close-hit');
  close.on('pointerdown', context.onClose);
  close.on('pointerover', () => close.setFillStyle(0x183040, 1).setStrokeStyle(2, 0x8df4ff, 1));
  close.on('pointerout', () => close.setFillStyle(0x10202c, 0.98).setStrokeStyle(1.3, 0xc9b079, 0.78));
  context.target.add(close);
  const back = context.scene.add.text(1062, 78, '', {
    fontFamily: context.fontFamily, fontSize: '20px', fontStyle: context.boldFontStyle, resolution: 2, color: '#f3ede0',
  }).setOrigin(0.5).setName('combat-pile-close-label');
  context.target.add(back);
  bindChoiceHint(context.scene, back, mode => mode === 'pointer' ? 'Back' : `Back · ${mode === 'controller' ? 'B' : controlBindingLabel('back')}`);
  context.target.add(context.scene.add.text(142, 63, context.title, {
    fontFamily: context.fontFamily,
    fontSize: '30px', resolution: 2,
    fontStyle: context.boldFontStyle,
    color: context.goldColor,
  }).setName('combat-pile-title'));
  renderZoneCount(context, 'deck', 'Deck', context.deckCount, 252, 0xd8a840);
  renderZoneCount(context, 'draw', 'Draw', context.drawCount, 510, 0x8df4ff);
  renderZoneCount(context, 'discard', 'Discard', context.discardCount, 768, 0xffb86b);
  renderZoneCount(context, 'cleared', 'Cleared', context.clearedCount, 1026, 0xc98bff);
  const hint = context.scene.add.text(548, 608, '', {
    fontFamily: context.fontFamily,
    fontSize: '18px', resolution: 2,
    color: '#b9c9d8',
    wordWrap: { width: 580, useAdvancedWrap: true }, lineSpacing: 3,
  }).setName('combat-pile-input-hint');
  context.target.add(hint);
  bindChoiceHint(context.scene, hint, mode => mode === 'pointer'
    ? 'Choose a pile, then a card.\nFull rules reads without playing it.'
    : mode === 'controller' ? 'D-pad: card / pile · LB / RB: page\nR3: full rules · B: back'
    : `Up / Down: card · ${controlBindingLabel('previous')} / ${controlBindingLabel('next')}: pile\n${controlBindingLabel('guide')}: full rules · ${controlBindingLabel('back')}: back`);
}

function renderScrollButton(
  context: BattleInspectRenderContext,
  x: number,
  y: number,
  direction: 'up' | 'down',
  enabled: boolean,
) {
  const accent = enabled ? 0xd8a840 : 0x3f4c58;
  const button = context.scene.add.rectangle(x, y, 54, 54, enabled ? 0x0f1c28 : 0x090f17, enabled ? 0.96 : 0.62)
    .setRounded(8)
    .setStrokeStyle(1.4, accent, enabled ? 0.85 : 0.42);
  context.target.add(button);
  context.target.add(context.scene.add.text(x, y, direction === 'up' ? '↑' : '↓', {
    fontFamily: context.fontFamily, fontSize: '24px', resolution: 2,
    color: enabled ? '#f3ede0' : '#6e8391',
  }).setOrigin(0.5).setName(`combat-pile-scroll-${direction}-label`));
  const hit = context.scene.add.rectangle(x, y, MIN_SUPPORTED_TOUCH_TARGET, MIN_SUPPORTED_TOUCH_TARGET, 0x020409, 0.001)
    .setName(`combat-pile-scroll-${direction}-hit`);
  context.target.add(hit);
  if (!enabled) return;
  hit.setInteractive({ useHandCursor: true });
  hit.on('pointerover', () => button.setFillStyle(0x183040, 1).setStrokeStyle(2, 0x8df4ff, 1));
  hit.on('pointerout', () => button.setFillStyle(0x0f1c28, 0.96).setStrokeStyle(1.4, accent, 0.85));
  hit.on('pointerdown', () => {
    context.onConfirmSound();
    context.onScroll(direction === 'up' ? -1 : 1);
  });
}

const SUIT_SPINE: Record<string, number> = { wands: 0xff9d4d, cups: 0x7ab8d6, swords: 0xd8e0ea, pentacles: 0x8fd6a0, major: 0xf0c36f };

function renderRow(context: BattleInspectRenderContext, card: BattleInspectCardView, index: number, selected: boolean) {
  const x = 140, y = 200 + index * context.rowHeight;
  const spine = SUIT_SPINE[card.id.split('_')[0]] ?? (card.snag ? 0xd06b6b : 0xc9a6ff);
  context.target.add(context.scene.add.rectangle(x + 150, y + 15, 312, 54, selected ? 0x172e3b : index % 2 ? 0x0a131d : 0x0d1824, 0.96)
    .setRounded(7)
    .setStrokeStyle(selected ? 1.5 : 1, selected ? 0x8df4ff : 0x2e4352, selected ? 0.85 : 0.48));
  context.target.add(context.scene.add.rectangle(x - 2, y + 15, 3, 40, spine, selected ? 0.98 : 0.72));
  context.target.add(context.scene.add.circle(x + 18, y + 15, 14, 0x060b12, 0.96)
    .setStrokeStyle(1.8, card.cost === 0 ? 0x24d0d6 : 0xe8b830, 0.92));
  const cost = context.scene.add.text(x + 18, y + 15, String(card.cost), {
    fontFamily: context.fontFamily, fontSize: '18px', resolution: 2,
    fontStyle: context.boldFontStyle, color: card.cost === 0 ? '#8df4ff' : '#ffd978',
  }).setOrigin(0.5);
  context.target.add(cost);
  const name = context.scene.add.text(x + 40, y + 15, card.name, {
    fontFamily: context.fontFamily, fontSize: '18px', resolution: 2,
    fontStyle: context.boldFontStyle, color: selected ? '#fff3d6' : '#dce8f2',
    wordWrap: { width: 238, useAdvancedWrap: true }, lineSpacing: 1,
  }).setOrigin(0, 0.5).setName('combat-pile-row-title');
  fitTextExcerpt(name, card.name, 2);
  context.target.add(name);
  if (card.upgraded) {
    context.target.add(context.scene.add.rectangle(x + 292, y + 15, 7, 7, 0xffe1a3, 0.92).setAngle(45));
  }
  if (selected) {
    context.target.add(context.scene.add.rectangle(x + 150, y + 15, 326, MIN_SUPPORTED_TOUCH_TARGET, 0x06151b, 0.02)
      .setRounded(8)
      .setStrokeStyle(2, 0x8df4ff, 0.98).setName('combat-pile-input-focus-ring').setData('instanceId', card.id));
    context.target.add(context.scene.add.rectangle(x - 12, y + 15, 4, 34, 0x8df4ff, 0.96)
      .setName('combat-pile-input-focus-marker'));
  }
  const hit = context.scene.add.rectangle(x + 150, y + 15, 312, MIN_SUPPORTED_TOUCH_TARGET, 0x020409, 0.001)
    .setInteractive({ useHandCursor: true }).setName('combat-pile-row-hit')
    .setData('instanceId', card.id).setData('selected', selected);
  hit.on('pointerdown', () => context.onInspect(card.id));
  context.target.add(hit);
}


let tiltFrame = -1;
let tiltReduced = false;
function attachTilt(scene: Phaser.Scene, obj: Phaser.GameObjects.GameObject & { x: number; y: number; scaleX: number; scaleY: number; rotation: number }) {
  const g = obj as unknown as Record<string, unknown>;
  for (const m of ['renderWebGLStep', 'renderCanvas'] as const) {
    const base = g[m] as ((...args: unknown[]) => unknown) | undefined;
    if (typeof base !== 'function') continue;
    g[m] = function (this: unknown, ...args: unknown[]) {
      const f = scene.game?.loop?.frame ?? -1;
      if (f !== tiltFrame) { tiltFrame = f; tiltReduced = prefersReducedMotion(); }
      if (tiltReduced) return base.apply(this, args);
      const p = scene.input?.activePointer;
      if (!p || Math.abs(p.worldX - DETAIL.artX) > DETAIL.artW * 0.56 || Math.abs(p.worldY - DETAIL.artY) > DETAIL.artH * 0.54) {
        return base.apply(this, args);
      }
      const nx = (p.worldX - DETAIL.artX) / (DETAIL.artW * 0.5), ny = (p.worldY - DETAIL.artY) / (DETAIL.artH * 0.5);
      const ox = obj.x, oy = obj.y, sx = obj.scaleX, sy = obj.scaleY, or = obj.rotation;
      obj.x = ox - nx * 2; obj.y = oy - 3 - ny * 1.5;
      obj.scaleX = sx * (1.02 - Math.abs(nx) * 0.014); obj.scaleY = sy * (1.02 - Math.abs(ny) * 0.01);
      obj.rotation = or + nx * 0.026;
      try { return base.apply(this, args); } finally { obj.x = ox; obj.y = oy; obj.scaleX = sx; obj.scaleY = sy; obj.rotation = or; }
    };
  }
}

function renderCardArt(context: BattleInspectRenderContext, card: BattleInspectCardView) {
  if (context.mode === 'cleared' && !prefersReducedMotion()) {
    const ash = context.scene.add.graphics().setName('combat-pile-cleared-embers').setBlendMode(Phaser.BlendModes.ADD);
    for (let i = 0; i < 7; i += 1) {
      ash.fillStyle(i % 2 ? 0xc98bff : 0xffb8e0, 0.34).fillCircle(DETAIL.artX - 88 + i * 29, DETAIL.artY - 140 + (i * 47) % 260, 2.6);
    }
    context.target.add(ash);
  }
  paintCardArt(context, card);
  // Pile cards wear the same rarity frame as the hand and reward faces.
  const frame = addRarityFrame(context.scene, DETAIL.artX, DETAIL.artY, DETAIL.artW + 12, DETAIL.artH + 12,
    handFaceInfo(context.scene, card.id).rarity, { name: 'combat-pile-card-rarity' });
  context.target.add(frame);
  frame.forEach(part => attachTilt(context.scene, part as Phaser.GameObjects.GameObject & { x: number; y: number; scaleX: number; scaleY: number; rotation: number }));
  const art = context.target.getByName('combat-pile-card-art') as (Phaser.GameObjects.Image & { x: number; y: number; scaleX: number; scaleY: number; rotation: number }) | null;
  if (art) attachTilt(context.scene, art);
}

function paintCardArt(context: BattleInspectRenderContext, card: BattleInspectCardView) {
  if (card.artKey && textureReady(context.scene, card.artKey)) {
    context.target.add(context.scene.add.image(DETAIL.artX, DETAIL.artY, card.artKey)
      .setDisplaySize(DETAIL.artW, DETAIL.artH)
      .setAlpha(1).setName('combat-pile-card-art'));
    return;
  }
  if (card.snag && context.renderSnagArt(card.id, DETAIL.artX, DETAIL.artY, DETAIL.artW, DETAIL.artH, 0.92)) {
    context.target.add(context.scene.add.rectangle(DETAIL.artX, DETAIL.artY, DETAIL.artW, DETAIL.artH, 0x05101a, 0.12));
    return;
  }
  context.target.add(context.scene.add.rectangle(DETAIL.artX, DETAIL.artY, DETAIL.artW, DETAIL.artH, 0x141f2f, 0.95)
    .setStrokeStyle(1, 0x49606d, 0.8));
  context.target.add(context.scene.add.text(DETAIL.artX, DETAIL.artY, card.label, {
    fontFamily: context.fontFamily,
    fontSize: '18px',
    fontStyle: context.boldFontStyle,
    color: '#7ab8d6',
    wordWrap: { width: 190 },
    align: 'center',
  }).setOrigin(0.5));
}

function renderDetail(context: BattleInspectRenderContext, card: BattleInspectCardView) {
  // The canonical card frame belongs to the artwork, not a second UI frame.
  renderCardArt(context, card);
  const wm = addSuitWatermark(context.scene, card.id, DETAIL.textX + DETAIL.textW / 2, 412, 136, 0.06);
  if (wm) context.target.add(wm);
  const text = (y: number, value: string, size: number, color = '#dce8f2', name = '') => {
    const object = context.scene.add.text(DETAIL.textX, y, value, {
      fontFamily: context.fontFamily, fontSize: size + 'px', resolution: 2, color,
      wordWrap: { width: DETAIL.textW, useAdvancedWrap: true }, lineSpacing: 3,
    }).setName(name);
    context.target.add(object); return object;
  };
  const excerpt = (object: Phaser.GameObjects.Text, bottom: number) => {
    const lines = object.getWrappedText();
    let visible = lines.length;
    while (visible > 0 && object.y + object.height > bottom) {
      visible--;
      object.setText(lines.slice(0, visible).join('\n') + (visible < lines.length ? '…' : ''));
    }
    object.setData('truncated', visible < lines.length);
  };
  const title = text(222, card.name, 24, context.goldColor, 'combat-pile-detail-title').setFontStyle(context.boldFontStyle);
  excerpt(title, 282);
  const meta = text(288, card.zone + ' · ' + card.cost + ' Wingbeat' + (card.cost === 1 ? '' : 's')
    + (card.upgraded ? ' · Preened' : ''), 18, '#abc0cd', 'combat-pile-detail-meta');
  excerpt(meta, 334);
  context.target.add(context.scene.add.rectangle(DETAIL.textX + DETAIL.textW / 2, 344, DETAIL.textW, 1, 0xc9b079, 0.34));
  text(354, card.usesMolt ? 'ACTIVE · MOLT' : 'ACTIVE · NOW', 18, '#ffe7b0').setFontStyle(context.boldFontStyle);
  const body = text(384, card.currentText, 18, '#edf3f6', 'combat-pile-detail-excerpt');
  excerpt(body, 508);
  const hit = context.scene.add.rectangle(DETAIL.textX + DETAIL.textW / 2, 550, DETAIL.textW, MIN_SUPPORTED_TOUCH_TARGET, 0x132836, 0.98)
    .setRounded(8)
    .setStrokeStyle(1.3, 0x71b8c6, 0.88).setInteractive({ useHandCursor: true }).setName('combat-pile-read-hit');
  context.target.add(hit);
  hit.on('pointerover', () => hit.setFillStyle(0x1b3a4d, 1).setStrokeStyle(2, 0x8df4ff, 1));
  hit.on('pointerout', () => hit.setFillStyle(0x132836, 0.98).setStrokeStyle(1.3, 0x71b8c6, 0.88));
  hit.on('pointerdown', () => { context.onConfirmSound(); context.onRead(); });
  const read = text(550, '', 18, '#f3ede0', 'combat-pile-read-label')
    .setPosition(DETAIL.textX + DETAIL.textW / 2, 550).setOrigin(0.5).setFontStyle(context.boldFontStyle);
  bindChoiceHint(context.scene, read, mode => mode === 'pointer' ? 'Full rules'
    : `Full rules · ${mode === 'controller' ? 'R3' : controlBindingLabel('guide')}`);
}


export function renderBattleInspect(context: BattleInspectRenderContext) {
  const now = context.scene.time.now;
  if (now - (lastInspectSoundAt.get(context.scene) ?? -1e6) > 650) {
    lastInspectSoundAt.set(context.scene, now);
    birdAudio.play('folioFan');
  }
  context.target.add(context.scene.add.rectangle(context.width / 2, context.height / 2, context.width, context.height, 0x020409, 0.94)
    .setInteractive({ useHandCursor: false }));
  context.target.add(context.scene.add.rectangle(640, 360, 1060, 640, 0x08111b, 1)
    .setRounded(12)
    .setStrokeStyle(1.5, 0xc9b079, 0.72).setName('combat-pile-panel'));
  const trim = context.scene.add.graphics();
  trim.lineStyle(1, 0xdcc084, 0.24).strokeRoundedRect(118, 48, 1044, 624, 9);
  trim.lineStyle(1.6, 0xf2d398, 0.72);
  for (const [bx, by, sx, sy] of [[124, 54, 1, 1], [1156, 54, -1, 1], [124, 666, 1, -1], [1156, 666, -1, -1]] as const) {
    trim.lineBetween(bx, by, bx + sx * 16, by).lineBetween(bx, by, bx, by + sy * 16);
  }
  trim.fillStyle(0xf2d398, 0.92).fillTriangle(640, 43, 646, 48, 640, 53).fillTriangle(640, 43, 634, 48, 640, 53);
  context.target.add(trim);
  context.target.add(context.scene.add.rectangle(524, 396, 1, 412, 0xc9b079, 0.28));
  renderHeader(context);
  const cards = [...context.cards].sort((a, b) => {
    const zoneOrder = a.zoneRank - b.zoneRank;
    return zoneOrder !== 0 ? zoneOrder : a.name.localeCompare(b.name);
  });
  const maxScroll = Math.max(0, cards.length - context.visibleRows);
  const scroll = Phaser.Math.Clamp(context.scroll, 0, maxScroll);
  const selected = cards.find((card) => card.id === context.selectedCardId) ?? cards[0];
  cards.slice(scroll, scroll + context.visibleRows).forEach((card, index) => renderRow(context, card, index, selected?.id === card.id));
  if (scroll > 0) context.target.add(context.scene.add.rectangle(290, 184, 312, 10, 0x03070e, 0.72));
  if (scroll < maxScroll) context.target.add(context.scene.add.rectangle(290, 604, 312, 10, 0x03070e, 0.72));
  renderScrollButton(context, 492, 214, 'up', scroll > 0);
  renderScrollButton(context, 492, 610, 'down', scroll < maxScroll);
  const pageText = cards.length === 0
    ? '0 / 0'
    : `${scroll + 1}-${scroll + Math.min(context.visibleRows, cards.length - scroll)} / ${cards.length}`;
  context.target.add(context.scene.add.text(290, 628, pageText, {
    fontFamily: context.fontFamily,
    fontSize: '18px', resolution: 2,
    color: '#b9c9d8',
    align: 'center',
  }).setOrigin(0.5).setName('combat-pile-position'));
  if (selected) renderDetail(context, selected);
  else context.target.add(context.scene.add.text(662, 190, 'No cards in this pile.', {
    fontFamily: context.fontFamily,
    fontSize: '20px',
    fontStyle: context.boldFontStyle,
    color: '#91a6b8',
  }));
}
