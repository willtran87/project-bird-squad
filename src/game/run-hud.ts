import { setTextureFilter } from './texture-filter';
import Phaser from 'phaser';
import { addUi, addUiIconImage, hideKwTooltip, showKwTooltip, FLOCK_HP_BAR, GAME_WIDTH, KEYSTONE_AT, prefersReducedMotion, uiIconAssets, type UnifiedRunHudData, type UiAdd, type UiIconId } from './shared/runtime-bridge';
import { UI_FIELD, UI_FONT, UI_BOLD, UI_GOLD, UI_DISPLAY_FONT as TOKEN_DISPLAY_FONT, MIN_SUPPORTED_TOUCH_TARGET } from './theme';
import { canonicalKeyword, keywordIconId } from './keyword-definitions';
import { renderPracticeBadge, practiceHudOffset } from './practice-session';

export function renderRouteDistrictBanner(scene: Phaser.Scene, title: string) {
  // Name first, then what the chosen stop offers: the guidance sits below.
  const [ordinal, name] = title.split(' · ');
  scene.add.rectangle(382, 105, 650, 42, 0x0b1a27, 0.97).setName('route-district-banner');
  scene.add.rectangle(57, 105, 4, 42, UI_FIELD.brass, 0.95).setOrigin(0, 0.5);
  scene.add.text(78, 105, name ?? title, {
    fontFamily: TOKEN_DISPLAY_FONT, fontSize: '25px', color: UI_GOLD, resolution: 2, maxLines: 1,
  }).setOrigin(0, 0.5).setName('route-district-name');
  if (name) scene.add.text(690, 106, ordinal!, {
    fontFamily: UI_FONT, fontSize: '19px', color: '#b9cddb', resolution: 2, maxLines: 1,
  }).setOrigin(1, 0.5).setName('route-district-ordinal');
}

export function renderRouteMapFrame(scene: Phaser.Scene, { cx, cy, w, h }: { cx: number; cy: number; w: number; h: number }) {
  const accent = 0x6a8696;
  const key = uiIconAssets['route-map-frame'].key;
  if (scene.textures.exists(key)) {
    setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
    scene.add.nineslice(cx, cy, key, undefined, w, h, 64, 64, 42, 42).setAlpha(0.42).setName('route-map-frame');
    return;
  }
  const left = cx - w / 2, right = cx + w / 2, top = cy - h / 2, bottom = cy + h / 2, corner = 28;
  scene.add.rectangle(cx, top + 14, w - 34, 2, accent, 0.72);
  scene.add.rectangle(cx, bottom - 14, w - 34, 1, 0xffffff, 0.08);
  [
    [left + 15, top + 15, corner, 2], [left + 15, top + 15, 2, corner],
    [right - 15, top + 15, corner, 2], [right - 15, top + 15, 2, corner],
    [left + 15, bottom - 15, corner, 2], [left + 15, bottom - 15, 2, corner],
    [right - 15, bottom - 15, corner, 2], [right - 15, bottom - 15, 2, corner],
  ].forEach(([x, y, cw, ch], index) => {
    const ox = index === 2 || index === 6 ? -corner : 0;
    const oy = index === 5 || index === 7 ? -corner : 0;
    scene.add.rectangle(x + ox, y + oy, cw, ch, accent, 0.72).setOrigin(0, 0);
  });
}

export function renderRouteGuidance(context: {
  scene: Phaser.Scene;
  text: string;
  name: string;
  selected: boolean;
  fontFamily: string;
  boldFontStyle: string;
  goldColor: number;
  cyanColor: number;
}) {
  const { scene } = context;
  scene.add.rectangle(382, 154, 650, 56, 0x06111a, 0.94).setName(context.name);
  scene.add.rectangle(57, 154, 4, 56, context.selected ? context.goldColor : context.cyanColor, 0.6).setOrigin(0, 0.5);
  const style = { fontFamily: context.fontFamily, fontSize: '19px', color: '#e4eef5', lineSpacing: 2,
    wordWrap: { width: 612, useAdvancedWrap: true } };
  const copy = scene.add.text(78, 154, context.text, style).setOrigin(0, 0.5).setResolution(2).setName(context.name);
  // Tint the two lead words in place, so benefit and danger separate at a glance.
  context.text.split('\n').forEach((line, index, lines) => {
    const lead = /^(GAIN|RISK)/.exec(line)?.[0];
    if (!lead || copy.getWrappedText().length !== lines.length) return;
    scene.add.text(78, copy.y - copy.height / 2 + index * (copy.height / lines.length), lead, { ...style, color: lead === 'GAIN' ? '#8fe3b0' : '#ffb59c' })
      .setResolution(2).setName('route-guidance-lead');
  });
}

// Hover shows the merged glossary entry with its gloss ("WINGBEAT (ENERGY)");
// chip labels stay short so 1280x720 still fits.
const termHelp = (scene: Phaser.Scene, hit: Phaser.GameObjects.Rectangle, term: string) => hit.setInteractive()
  .on('pointerover', () => showKwTooltip(scene, term, hit.x, hit.y + 22, hit))
  .on('pointerout', () => hideKwTooltip(scene));

// Shared Route/Battle presentation. Imported only by their existing lazy renderers.
function hudIconForLabel(label: string): UiIconId | undefined {
  const term = canonicalKeyword(label);
  if (term) return keywordIconId(term);
  switch (label) {
    case 'Scrap': return 'scrap-gear';
    case 'Deck': return 'deck-stack';
    case 'Waymarks': return 'waymark-compass';
    case 'Supplies': return 'supply-pouch';
    default: return undefined;
  }
}

export function renderUnifiedRunHud(
  scene: Phaser.Scene,
  addTo: UiAdd,
  data: UnifiedRunHudData
) {
  renderPracticeBadge(scene);
  const offset = data.context === 'battle' ? practiceHudOffset() : 0;
  if (offset) {
    const attach = addTo;
    addTo = (obj) => {
      const positioned = obj as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform;
      positioned.y += offset;
      attach(obj);
    };
  }
  const accent = data.statusColor ? Phaser.Display.Color.HexStringToColor(data.statusColor).color : UI_FIELD.gold;
  const highlight = data.statusLabel && !['ROUTE', 'HOLDING'].includes(data.statusLabel);
  if (data.railIcon && scene.textures.exists(uiIconAssets[data.railIcon].key)) {
    setTextureFilter(scene.textures.get(uiIconAssets[data.railIcon].key), Phaser.Textures.FilterMode.LINEAR);
    const rail = scene.add.image(GAME_WIDTH / 2, data.context === 'battle' ? 54 : 47, uiIconAssets[data.railIcon].key)
      .setDisplaySize(1284, data.context === 'battle' ? 112 : 118)
      .setAlpha(data.context === 'battle' ? 0.28 : prefersReducedMotion() ? 0.42 : 0.54);
    addUi(addTo, rail);
    if (!prefersReducedMotion() && data.context !== 'battle') {
      scene.tweens.add({
        targets: rail,
        alpha: 0.42,
        scaleX: rail.scaleX * 1.004,
        scaleY: rail.scaleY * 1.006,
        duration: 2100,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
    }
  }
  const battleHud = data.context === 'battle';
  addUi(addTo, scene.add.rectangle(GAME_WIDTH / 2, battleHud ? 56 : 47, GAME_WIDTH - 28, battleHud ? 80 : 62, 0x08111c, battleHud ? 0.90 : 0.80)
    .setRounded(8).setStrokeStyle(1.2, accent, battleHud ? 0.34 : highlight ? 0.78 : 0.34)
    .setName('run-hud-surface'));
  addUi(addTo, scene.add.rectangle(GAME_WIDTH / 2, 16, GAME_WIDTH - 62, 2, accent, battleHud ? 0.42 : highlight ? 0.82 : 0.38));
  addUi(addTo, scene.add.rectangle(GAME_WIDTH / 2, battleHud ? 96 : 76, GAME_WIDTH - 62, 1, 0xffe6a8, 0.14));

  const [hp, maxHp] = parseHudRatio(data.cohesion);
  const hpFrac = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  const hpLeft = FLOCK_HP_BAR.x - FLOCK_HP_BAR.w / 2;
  addUi(addTo, scene.add.rectangle(FLOCK_HP_BAR.x, FLOCK_HP_BAR.y, FLOCK_HP_BAR.w, FLOCK_HP_BAR.h, 0x091410, 0.96)
    .setRounded(5).setStrokeStyle(1, 0x000000, 0.6));
  const barW = FLOCK_HP_BAR.w * hpFrac, barH = FLOCK_HP_BAR.h - 6;
  addUi(addTo, scene.add.rectangle(hpLeft + barW / 2, FLOCK_HP_BAR.y, Math.max(2, barW), barH, hpFrac > 0.34 ? 0x4fb37c : 0xe6b44c, 0.96).setRounded(3));
  if (hpFrac > 0.02) addUi(addTo, scene.add.rectangle(hpLeft + barW / 2, FLOCK_HP_BAR.y - barH * 0.26, Math.max(2, barW - 2), Math.max(2, barH * 0.36), 0xffffff, 0.22));
  for (const frac of [0.25, 0.5, 0.75]) {
    addUi(addTo, scene.add.rectangle(hpLeft + FLOCK_HP_BAR.w * frac, FLOCK_HP_BAR.y - barH * 0.3, 1, 5, 0xffe6a8, 0.28));
  }
  addUi(addTo, scene.add.rectangle(FLOCK_HP_BAR.x, FLOCK_HP_BAR.y,
    FLOCK_HP_BAR.w, FLOCK_HP_BAR.h, 0, 0).setRounded(5).setStrokeStyle(1.3, 0xc9b079, battleHud ? 0.58 : 0.8)
    .setName('combat-cohesion-gauge-frame'));
  const incoming = data.incoming;
  if (incoming && incoming.hpLoss > 0 && maxHp > 0) {
    const afterFrac = Math.max(0, Math.min(1, incoming.afterHp / maxHp));
    const currentX = hpLeft + FLOCK_HP_BAR.w * hpFrac;
    const afterX = hpLeft + FLOCK_HP_BAR.w * afterFrac;
    const riskW = Math.max(2, currentX - afterX);
    const riskBar = scene.add.rectangle(afterX + riskW / 2, FLOCK_HP_BAR.y, riskW, FLOCK_HP_BAR.h - 6, incoming.afterHp <= 0 ? 0xb53c3b : 0x913f3e, 0.84)
      .setName('combat-incoming-forecast-risk');
    addUi(addTo, riskBar);
    if (incoming.afterHp <= 0 && !prefersReducedMotion()) {
      scene.tweens.add({ targets: riskBar, alpha: 0.48, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      riskBar.once(Phaser.GameObjects.Events.DESTROY, () => scene.tweens.killTweensOf(riskBar));
    }
    const riskHatch = scene.add.graphics().setName('combat-incoming-forecast-hatch');
    riskHatch.lineStyle(1, 0xffc6ae, 0.42);
    for (let hatchX = afterX + 3; hatchX < currentX - 3; hatchX += 8) {
      riskHatch.lineBetween(hatchX, FLOCK_HP_BAR.y + 10, Math.min(hatchX + 6, currentX - 2), FLOCK_HP_BAR.y - 10);
    }
    addUi(addTo, riskHatch);
    addUi(addTo, scene.add.rectangle(afterX, FLOCK_HP_BAR.y, 2, FLOCK_HP_BAR.h + 4, 0xffd0c9, 0.78)
      .setName('combat-incoming-forecast-marker'));
    const forecastKey = uiIconAssets['combat-incoming-forecast-frame'].key;
    const fx = FLOCK_HP_BAR.x;
    const fy = FLOCK_HP_BAR.y + 33;
    if (data.context !== 'battle' && scene.textures.exists(forecastKey)) {
      setTextureFilter(scene.textures.get(forecastKey), Phaser.Textures.FilterMode.LINEAR);
      addUi(addTo, scene.add.image(fx, fy, forecastKey)
        .setDisplaySize(188, 38)
        .setAlpha(0.9)
        .setName('combat-incoming-forecast-frame'));
    } else {
      addUi(addTo, scene.add.rectangle(fx, fy, 188, 28, 0x20090c, 0.88)
        .setRounded(6).setStrokeStyle(1, 0xff7a6e, 0.68)
        .setName('combat-incoming-forecast-frame-fallback'));
    }
    const est = incoming.uncertainty?.length ? 'Est. ' : '';
    const forecastMath = `${est}${incoming.hpLoss} Cohesion at risk`;
    const forecastLabel = scene.add.text(fx, fy, battleHud
      ? `${est}−${incoming.hpLoss} HP · ${incoming.afterHp} left`
      : `${forecastMath}\n${incoming.afterHp} Cohesion left`, {
      fontFamily: UI_FONT, fontSize: battleHud ? '19px' : '13px', fontStyle: UI_BOLD, color: '#ffe5dd',
      stroke: '#180807', strokeThickness: battleHud ? 0 : 3, resolution: 2, align: 'center', maxLines: 2
    }).setOrigin(0.5).setName('combat-incoming-forecast-label')
      .setData('fullText', `${forecastMath}; ${incoming.afterHp} Cohesion left`);
    if (battleHud && forecastLabel.width > 188) forecastLabel.setText(`${est}−${incoming.hpLoss} HP`);
    addUi(addTo, forecastLabel);
  }
  const flockIcon = addUiIconImage(scene, 'flock-heart', hpLeft, FLOCK_HP_BAR.y + 1, 28);
  if (flockIcon) addUi(addTo, flockIcon);
  addUi(addTo, scene.add.text(FLOCK_HP_BAR.x, FLOCK_HP_BAR.y, `${data.cohesion}`, {
    fontFamily: UI_FONT,
    fontSize: '21px',
    fontStyle: UI_BOLD,
    color: '#eaf6ee',
    stroke: '#0a1410',
    strokeThickness: 3
  }).setOrigin(0.5).setName('hud-value-Cohesion'));
  if (data.onFlock) {
    const cohesionHit = addUi(addTo, scene.add.rectangle(
      FLOCK_HP_BAR.x,
      FLOCK_HP_BAR.y,
      Math.max(FLOCK_HP_BAR.w, MIN_SUPPORTED_TOUCH_TARGET),
      MIN_SUPPORTED_TOUCH_TARGET,
      0x020409,
      0.001,
    ).setInteractive({ useHandCursor: true })
      .setName('hud-cohesion-hit'));
    termHelp(scene, cohesionHit.on('pointerdown', data.onFlock), 'Cohesion');
  }

  const cover = data.cover ?? 0;
  const contextualMetrics = data.context === 'route'
    ? []
    : [
        { label: 'Cover', value: `${cover}`, width: 98, color: 0x7ab8d6, text: '#dffbff', icon: 'cover-shield' as UiIconId },
        { label: 'Wingbeats', value: `${data.wingbeats ?? '0/3'}`, width: 130, color: 0xf5d38a, text: '#ffe7a8', icon: 'wingbeats' as UiIconId },
        ...(`${data.resonance ?? '0/5'}` !== '0/5' ? [{ label: 'Resonance', value: `${data.resonance}`, width: 134, color: 0x8df4ff, text: '#dffbff', icon: 'resonance-battery' as UiIconId }] : [])
      ];
  let contextualX = hpLeft + FLOCK_HP_BAR.w + 10;
  contextualMetrics.forEach((metric) => {
    termHelp(scene, renderHudMetricChip(scene, addTo, contextualX + metric.width / 2, FLOCK_HP_BAR.y + 3, metric.width, metric.label, metric.value, metric.color, {
      valueColor: metric.text,
      icon: metric.icon,
      emphasis: battleHud ? 'primary' : undefined,
    }), metric.label);
    contextualX += metric.width + 8;
  });

  addUi(addTo, scene.add.rectangle(652, FLOCK_HP_BAR.y + 3, 1, 38, 0x49606d, 0.55));

  const chips: Array<{ label: string; value: string | number; width: number; color: number; text?: string; icon?: UiIconId }> = [
    { label: 'Scrap', value: data.scrap, width: 100, color: 0x8df4ff, text: '#dffbff', icon: 'scrap-gear' },
    { label: 'Deck', value: data.deckSize, width: 96, color: UI_FIELD.gold, text: UI_FIELD.warm, icon: 'deck-stack' },
    { label: 'Supplies', value: data.supplies, width: battleHud ? 120 : 126, color: 0xffb86b, text: '#ffe1a3', icon: 'supply-pouch' },
    { label: 'Waymarks', value: data.waymarks, width: battleHud ? 130 : 136, color: UI_FIELD.violet, text: '#e6d8ff', icon: 'waymark-compass' }
  ];
  // The map's Supply and Waymark icons begin at x 754; the four chips end before them.
  const chipGap = data.context === 'route' ? 8 : 10;
  let x = data.context === 'route' ? hpLeft + FLOCK_HP_BAR.w + 14 : 666;
  chips.forEach((chip) => {
    const cx = x + chip.width / 2;
    renderHudMetricChip(scene, addTo, cx, FLOCK_HP_BAR.y + 3, chip.width, chip.label, `${chip.value}`, chip.color, {
      valueColor: chip.text,
      icon: chip.icon,
      emphasis: battleHud ? 'secondary' : undefined,
    });
    if (chip.label === 'Deck' && data.onDeck) {
      const hit = addUi(addTo, scene.add.rectangle(cx, FLOCK_HP_BAR.y + 1, chip.width, MIN_SUPPORTED_TOUCH_TARGET, 0x020409, 0.001)
        .setName('hud-deck-chip')
        .setInteractive({ useHandCursor: true }));
      hit.on('pointerdown', data.onDeck);
    }
    if (chip.label === 'Waymarks' && data.onWaymarks) {
      const hit = addUi(addTo, scene.add.rectangle(cx, FLOCK_HP_BAR.y + 1, chip.width, MIN_SUPPORTED_TOUCH_TARGET, 0x020409, 0.001)
        .setName('hud-waymarks-chip')
        .setInteractive({ useHandCursor: true }));
      hit.on('pointerdown', data.onWaymarks);
    }
    if (chip.label === 'Supplies' && data.onSupplies) {
      const hit = addUi(addTo, scene.add.rectangle(cx, FLOCK_HP_BAR.y + 1, chip.width, MIN_SUPPORTED_TOUCH_TARGET, 0x020409, 0.001)
        .setName('hud-supplies-chip')
        .setInteractive({ useHandCursor: true }));
      hit.on('pointerdown', data.onSupplies);
    }
    x += chip.width + chipGap;
  });

  if (data.suitCounts) {
    const suitMeta: Array<[string, string, string]> = [
      ['plumes', 'Plumes', '#ffcf6b'],
      ['quills', 'Quills', '#c9a6ff'],
      ['basins', 'Basins', '#6fd0e6'],
      ['nests', 'Nests', '#8fd6a0']
    ];
    const frameKey = uiIconAssets['combat-suit-keystone-chip-frame'].key;
    const hasFrame = !battleHud && scene.textures.exists(frameKey);
    if (hasFrame) setTextureFilter(scene.textures.get(frameKey), Phaser.Textures.FilterMode.LINEAR);
    const chipW = battleHud ? 116 : 84;
    const chipH = 24;
    const chipY = FLOCK_HP_BAR.y + 40;
    let chipCx = battleHud ? 732 : 716;
    suitMeta.filter(([suit]) => (data.suitCounts?.[suit] ?? 0) >= KEYSTONE_AT).forEach(([suit, label, hex]) => {
      const n = data.suitCounts?.[suit] ?? 0;
      const on = n >= KEYSTONE_AT;
      const accentColor = Phaser.Display.Color.HexStringToColor(hex).color;
      addUi(addTo, scene.add.rectangle(chipCx, chipY, chipW - 14, chipH - 8, 0x07101c, on ? 0.78 : 0.7));
      if (hasFrame) {
        addUi(addTo, scene.add.image(chipCx, chipY, frameKey)
          .setDisplaySize(chipW, chipH)
          .setAlpha(on ? 0.98 : 0.86)
          .setName('combat-suit-keystone-chip-frame'));
      } else {
        addUi(addTo, scene.add.rectangle(chipCx, chipY, chipW, chipH, 0x10202c, on ? 0.82 : 0.62)
          .setStrokeStyle(1, accentColor, on ? 0.72 : 0.48)
          .setName('combat-suit-keystone-chip-frame-fallback'));
      }
      addUi(addTo, scene.add.text(chipCx, chipY, `${on ? '* ' : ''}${label} ${n}`, {
        fontFamily: UI_FONT,
        fontSize: battleHud ? '19px' : '10px',
        fontStyle: on ? UI_BOLD : 'normal',
        color: on ? hex : '#d9e9f2',
        stroke: '#081018',
        strokeThickness: battleHud ? 0 : on ? 3 : 2,
        fixedWidth: chipW - 10,
        align: 'center'
      }).setOrigin(0.5));
      chipCx += chipW + 5;
    });
  }

}

function parseHudRatio(value: string): [number, number] {
  const match = value.match(/(\d+)\s*\/\s*(\d+)/);
  if (!match) return [0, 0];
  return [Number(match[1]), Number(match[2])];
}

function renderHudMetricChip(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  label: string,
  value: string,
  accent: number,
  opts: { valueColor?: string; icon?: UiIconId; emphasis?: 'primary' | 'secondary' } = {}
) {
  const height = 38;
  const left = cx - width / 2;
  const primary = opts.emphasis === 'primary';
  const secondary = opts.emphasis === 'secondary';
  // One quiet plate; the accent is a short edge beside the icon, not a lid over the label.
  addUi(addTo, scene.add.rectangle(cx, cy, width, height + 12, 0x0f1e2c, primary ? 0.86 : 0.62).setRounded(6));
  addUi(addTo, scene.add.rectangle(left + 1.5, cy, 3, height - 6, accent, primary ? 0.9 : 0.55).setRounded(1.5));
  const iconId = opts.icon ?? hudIconForLabel(label);
  const icon = iconId && addUiIconImage(scene, iconId, left + 23, cy, 18);
  if (icon) addUi(addTo, icon.setAlpha(secondary ? 0.88 : 0.98));
  const textLeft = left + (iconId && scene.textures.exists(uiIconAssets[iconId].key) ? 42 : 12);
  // 36px above the value: some systems draw this font a pixel taller, and the two must not touch.
  addUi(addTo, scene.add.text(textLeft, cy - 25, label, {
    fontFamily: UI_FONT, fontSize: '19px', color: secondary ? '#a4bac8' : '#bcd0dc', resolution: 2
  }).setName(`hud-label-${label}`));
  addUi(addTo, scene.add.text(textLeft, cy + 11, value, {
    fontFamily: UI_FONT,
    fontSize: primary ? (label === 'Wingbeats' ? '23px' : '22px') : secondary ? '19px' : '21px',
    fontStyle: UI_BOLD,
    color: secondary ? '#d4e4ef' : opts.valueColor ?? '#eef6ff', resolution: 2
  }).setOrigin(0, 0.5).setName(`hud-value-${label}`)
    .setData('textRole', secondary ? 'secondary' : 'primary'));
  return addUi(addTo, scene.add.rectangle(cx, cy, width, height, 0x0b1017, 0).setStrokeStyle(0, accent, 0));
}

