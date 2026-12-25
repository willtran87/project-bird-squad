import Phaser from 'phaser';
export { renderDistrictFraming } from './district-framing';
export { renderDistrictAdvanceFlourish, routeCommitStreakFx, renderRouteBossBeaconRing } from './route-transition-fx';
export { renderUnifiedRunHud, renderRouteGuidance, renderRouteMapFrame, renderRouteDistrictBanner } from './run-hud';
import { UI_TYPE } from './theme';
import { addRouteGlyph } from './world-glyphs';
import { drawFlightTrail, edgeCurveKey, renderRouteLifeOver, renderRouteLifeUnder } from './spectacle/life/route-life';

export interface RouteMapNodeView {
  id: string;
  type: string;
  x: number;
  y: number;
  radius: number;
  iconSize: number;
  completed: boolean;
  current: boolean;
  selected: boolean;
  selectable: boolean;
  boss: boolean;
}

export interface RouteMapEdgeView {
  from: string;
  to: string;
  key: string;
  lit: boolean;
  primaryPreview: boolean;
  secondaryPreview: boolean;
  available: boolean;
}

export interface RouteMapRendererContext {
  scene: Phaser.Scene;
  nodes: RouteMapNodeView[];
  edges: RouteMapEdgeView[];
  activeMapIndex: number;
  fontFamily: string;
  boldFontStyle: string;
  renderNodeIcon: (node: RouteMapNodeView, alpha: number) => Phaser.GameObjects.GameObject;
  renderBossBeacon: (node: RouteMapNodeView, subdued: boolean) => void;
  renderSelectedFocus: (node: RouteMapNodeView) => void;
  showNodeTooltip: (nodeId: string, x: number, anchorY: number) => Phaser.GameObjects.Container | undefined;
  selectNode: (nodeId: string) => void;
  inspectNode: (nodeId: string) => void;
  confirm?: {
    cx: number;
    cy: number;
    labelCx: number;
    labelWidth: number;
    hitSize: number;
    goldColor: number;
    goldText: string;
    addIcon: () => Phaser.GameObjects.Image | undefined;
    showTooltip: () => Phaser.GameObjects.Container;
    commit: () => void;
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function hashSeed(value: string, salt: number) {
  let hash = (2166136261 ^ salt) >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function drawEdgePath(
  graphics: Phaser.GameObjects.Graphics,
  from: RouteMapNodeView,
  to: RouteMapNodeView,
  edgeKey: string,
  color: number,
  alpha: number,
  dotRadius: number,
  activeMapIndex: number,
  flown = false,
) {
  const { Vector2 } = Phaser.Math;
  // Leave and arrive on the rims that face each other, so steep hops stay visible.
  const heading = new Vector2(to.x - from.x, to.y - from.y).normalize();
  const start = new Vector2(from.x, from.y).add(heading.clone().scale(from.radius + 4));
  const end = new Vector2(to.x, to.y).subtract(heading.clone().scale(to.radius + 6));
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const side = (hashSeed(edgeKey, activeMapIndex) & 1) === 0 ? 1 : -1;
  const bend = clamp(length * 0.08, 2, 8) * side;
  const control = new Vector2(
    (start.x + end.x) / 2 - heading.y * bend,
    (start.y + end.y) / 2 + heading.x * bend,
  );
  const curve = new Phaser.Curves.QuadraticBezier(start, control, end);
  if (flown) { drawFlightTrail(graphics, curve); return curve; }
  const points = curve.getSpacedPoints(Math.max(7, Math.ceil(length / 16)));
  graphics.lineStyle(Math.max(1.6, dotRadius * 1.4), color, alpha * 0.86);
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i], prev = points[i - 1];
    graphics.lineBetween(prev.x, prev.y, p.x, p.y);
    if (i < points.length - 1) {
      const r = dotRadius * ((i - 1) % 3 === 1 ? 0.9 : 1);
      graphics.fillStyle(0x06111a, Math.min(0.56, alpha * 0.8)).fillCircle(p.x, p.y, r + 0.62)
        .fillStyle(color, alpha).fillCircle(p.x, p.y, r);
    }
  }
  return curve;
}

function renderNode(context: RouteMapRendererContext, node: RouteMapNodeView) {
  const { scene } = context;
  const { id, x, y, radius: r, completed, current, selected, selectable, boss } = node;
  if (boss) context.renderBossBeacon(node, completed || (!selectable && !selected));
  if (current) {
    scene.add.circle(x, y, r + 3, 0x06131d, 0.94).setStrokeStyle(3, 0xe7eef7, 1).setName('route-node-current-backplate');
  } else if (!completed && (selected || selectable)) {
    scene.add.circle(x, y, r + (selected ? 7 : 3), 0x06131d, selected ? 0.84 : 0.58)
      .setStrokeStyle(selected ? 3 : 2, selected ? 0xd8a840 : 0x24d0d6, selected ? 0.98 : 0.95)
      .setName(`route-node-${selected ? 'selected' : 'selectable'}-backplate`);
  } else if (!completed) {
    scene.add.circle(x, y, r + 1, 0x12293a, 0.92).setStrokeStyle(1.6, 0x7f9fb3, 0.62).setName('route-node-future-backplate');
  }
  if (selected) context.renderSelectedFocus(node);

  const hr = boss ? 44 : 38;
  const hitTarget = scene.add.circle(x, y, hr, 0x000000, 0)
    .setInteractive(new Phaser.Geom.Circle(hr, hr, hr), Phaser.Geom.Circle.Contains).setName('route-node-hit');
  hitTarget.input!.cursor = 'pointer';
  let tip: Phaser.GameObjects.Container | undefined;
  hitTarget.on('pointerdown', () => selectable ? context.selectNode(id) : context.inspectNode(id))
    .on('pointerover', () => { tip = context.showNodeTooltip(id, x, y - r - 8); if (tip) scene.events.emit('route-tooltip', tip, x); })
    .on('pointerout', () => { tip?.destroy(true); tip = undefined; });

  const state = current ? 'current' : completed ? 'completed' : selected ? 'selected' : selectable ? 'selectable' : 'future';
  const data = { routeNodeId: id, routeNodeState: state };
  hitTarget.setData(data);
  context.renderNodeIcon(node, current || selected ? 1 : completed ? 0.36 : 1).setName('route-node-icon').setData(data);
  const reach = r * 0.74;
  addRouteGlyph(scene, node.type, x + reach, y - reach, boss ? 28 : 24)
    ?.setAlpha(completed ? 0.5 : 1)
    .setName('route-node-glyph').setData({ routeNodeId: id });

  if (completed) {
    const cx = x + r * 0.65, cy = y + r * 0.65;
    scene.add.circle(cx, cy, 11, 0x0b151f, 1).setStrokeStyle(1, 0xadc9d2, 0.9).setName('route-node-completed-mark').setData('routeNodeId', id);
    scene.add.graphics().setName('route-node-completed-check').lineStyle(3, 0xe7f4e7, 1)
      .lineBetween(cx - 5, cy, cx - 1, cy + 4).lineBetween(cx - 1, cy + 4, cx + 6, cy - 5);
  }
  if (current || selected) {
    const name = `route-node-${current ? 'current' : 'selected'}-label`, ly = y + r + 10;
    scene.add.rectangle(x, ly, 104, 28, 0x06111a, 0.98).setStrokeStyle(1, current ? 0xe7eef7 : 0xd8a840, 0.88).setName(name);
    scene.add.text(x, ly, current ? 'Here' : 'Selected', {
      fontFamily: context.fontFamily, fontSize: `${UI_TYPE.primary}px`, fontStyle: context.boldFontStyle,
      color: current ? '#e7eef7' : '#fff0b8', resolution: 2,
    }).setOrigin(0.5).setName(name);
  }
}

function renderConfirmButton(context: RouteMapRendererContext) {
  const { scene, confirm } = context;
  if (!confirm) return;
  const { cx, cy, labelCx, labelWidth, hitSize, goldColor, goldText } = confirm;
  const hitLeft = labelCx - labelWidth / 2, hitRight = cx + hitSize / 2;
  const hit = scene.add.rectangle((hitLeft + hitRight) / 2, cy, hitRight - hitLeft, hitSize, 0x000000, 0.01)
    .setName('route-commit-hit').setInteractive({ useHandCursor: true });
  const pillW = cx - hitLeft;
  const labelBox = scene.add.rectangle(hitLeft + pillW / 2, cy, pillW, 52, 0x0d1f2d, 0.98)
    .setRounded(10).setName('route-commit-label');
  scene.add.rectangle(hitLeft + pillW / 2 - 12, cy - 23, pillW - 36, 1.5, 0xffe6aa, 0.42);
  scene.add.text((hitLeft + cx - 31) / 2, cy, 'TAKE ROUTE', {
    fontFamily: context.fontFamily, fontSize: `${UI_TYPE.primary}px`, fontStyle: context.boldFontStyle, color: goldText, resolution: 2,
  }).setOrigin(0.5).setName('route-commit-label');
  const seal = scene.add.circle(cx, cy, 31, 0x09131d, 1).setStrokeStyle(1.6, goldColor, 0.88);
  const icon = confirm.addIcon()?.setAlpha(0.98);
  if (icon) scene.children.bringToTop(icon);
  const paint = (hot: boolean) => {
    labelBox.setFillStyle(hot ? 0x163144 : 0x0d1f2d, 0.99)
      .setStrokeStyle(hot ? 2 : 1.6, hot ? 0xffe29a : goldColor, hot ? 1 : 0.86);
    seal.setStrokeStyle(hot ? 2 : 1.6, hot ? 0xffe29a : goldColor, hot ? 1 : 0.88);
  };
  paint(false);
  const sx = icon?.scaleX ?? 1, sy = icon?.scaleY ?? 1;
  let tip: Phaser.GameObjects.Container | undefined;
  hit.on('pointerover', () => { icon?.setScale(sx * 1.08, sy * 1.08); paint(true); tip = confirm.showTooltip(); });
  hit.on('pointerout', () => { icon?.setScale(sx, sy); paint(false); tip?.destroy(true); tip = undefined; });
  hit.on('pointerdown', confirm.commit);
}

export function renderRouteMap(context: RouteMapRendererContext) {
  const nodes = new Map(context.nodes.map((node) => [node.id, node]));
  const lines = context.scene.add.graphics().setName('route-edge-layer');
  const curves = new Map<string, Phaser.Curves.QuadraticBezier>();
  context.edges.forEach((edge) => {
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    if (!from || !to) return;
    const color = edge.lit ? 0x87b884 : edge.primaryPreview ? 0xf0be52 : edge.available ? 0x7be4ec : edge.secondaryPreview ? 0xcfe3ec : 0x8fabbc;
    const alpha = edge.lit ? 0.9 : edge.primaryPreview ? 1 : edge.available ? 0.95 : edge.secondaryPreview ? 0.9 : 0.66;
    const dotRadius = edge.lit ? 1.5 : edge.primaryPreview ? 2.2 : edge.available ? 1.8 : edge.secondaryPreview ? 1.7 : 1.5;
    const curve = drawEdgePath(lines, from, to, edge.key, color, alpha, dotRadius, context.activeMapIndex, edge.lit);
    curves.set(edgeCurveKey(edge.from, edge.to), curve);
    if (edge.available || edge.primaryPreview) {
      const marker = curve.getPointAt(0.65);
      const tangent = curve.getTangentAt(0.65);
      const arrow = context.scene.add.graphics().setName('route-edge-direction')
        .setData('routeEdgeKey', edge.key);
      arrow.lineStyle(3, edge.primaryPreview ? 0xd8a840 : 0x77d9df, 1);
      for (const side of [-1, 1]) arrow.lineBetween(marker.x, marker.y,
        marker.x - tangent.x * 8 - tangent.y * 5 * side,
        marker.y - tangent.y * 8 + tangent.x * 5 * side);
    }
  });
  renderRouteLifeUnder(context, curves);
  // The stop in focus is drawn last: its label must not slide under a neighbour.
  [...context.nodes].sort((a, b) => Number(a.current || a.selected) - Number(b.current || b.selected))
    .forEach((node) => renderNode(context, node));
  renderRouteLifeOver(context);
  renderConfirmButton(context);
}
