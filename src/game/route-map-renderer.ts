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
  const start = new Vector2(from.x + from.iconSize / 2, from.y);
  const end = new Vector2(to.x - to.iconSize / 2, to.y);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const side = (hashSeed(edgeKey, activeMapIndex) & 1) === 0 ? 1 : -1;
  const bend = clamp(length * 0.16, 14, 34) * side;
  const control = new Vector2(
    (start.x + end.x) / 2 + (-dy / length) * bend,
    (start.y + end.y) / 2 + (dx / length) * bend,
  );
  const curve = new Phaser.Curves.QuadraticBezier(start, control, end);
  // A flown edge reads as a flight trail, not as one more dotted option.
  if (flown) { drawFlightTrail(graphics, curve); return curve; }
  const points = curve.getSpacedPoints(Math.max(7, Math.ceil(length / 16)));

  graphics.lineStyle(Math.max(1.6, dotRadius * 1.4), color, alpha * 0.86);
  points.slice(1).forEach((point, index) => {
    const previous = points[index];
    graphics.lineBetween(previous.x, previous.y, point.x, point.y);
  });
  points.slice(1, -1).forEach((point, index) => {
    const pulse = index % 3 === 1 ? 0.9 : 1;
    graphics.fillStyle(0x06111a, Math.min(0.56, alpha * 0.8));
    graphics.fillCircle(point.x, point.y, dotRadius * pulse + 0.62);
    graphics.fillStyle(color, alpha);
    graphics.fillCircle(point.x, point.y, dotRadius * pulse);
  });
  return curve;
}

function renderNode(context: RouteMapRendererContext, node: RouteMapNodeView) {
  const { scene } = context;
  if (node.boss) context.renderBossBeacon(node, node.completed || (!node.selectable && !node.selected));

  if (node.current) {
    scene.add.circle(node.x, node.y, node.radius + 3, 0x06131d, 0.94)
      .setStrokeStyle(3, 0xe7eef7, 1).setName('route-node-current-backplate');
  } else if (!node.completed && (node.selected || node.selectable)) {
    const haloColor = node.selected ? 0xd8a840 : 0x24d0d6;
    scene.add.circle(node.x, node.y, node.radius + (node.selected ? 7 : 3), 0x06131d, node.selected ? 0.84 : 0.58)
      .setStrokeStyle(node.selected ? 3 : 2, haloColor, node.selected ? 0.98 : 0.82)
      .setName(node.selected ? 'route-node-selected-backplate' : 'route-node-selectable-backplate');
  } else if (!node.completed) {
    scene.add.circle(node.x, node.y, node.radius + 1, 0x10222b, 0.24)
      .setName('route-node-future-backplate');
  }
  if (node.selected) context.renderSelectedFocus(node);

  // Explicit circular bounds avoid the overlapping rectangular default hit
  // areas of neighboring map medallions. Both sizes exceed 44 CSS px.
  const hitRadius = node.boss ? 44 : 38;
  const hitTarget = scene.add.circle(node.x, node.y, hitRadius, 0x000000, 0)
    .setInteractive(new Phaser.Geom.Circle(hitRadius, hitRadius, hitRadius), Phaser.Geom.Circle.Contains)
    .setName('route-node-hit');
  hitTarget.input!.cursor = 'pointer';
  hitTarget.on('pointerdown', () => node.selectable ? context.selectNode(node.id) : context.inspectNode(node.id));
  let tip: Phaser.GameObjects.Container | undefined;
  hitTarget.on('pointerover', () => {
    tip = context.showNodeTooltip(node.id, node.x, node.y - node.radius - 8);
    if (tip) scene.events.emit('route-tooltip', tip, node.x);
  });
  hitTarget.on('pointerout', () => { tip?.destroy(true); tip = undefined; });

  const visualState = node.current ? 'current' : node.completed ? 'completed' : node.selected ? 'selected' : node.selectable ? 'selectable' : 'future';
  const visualAlpha = node.current ? 1 : node.completed ? 0.32 : node.selected ? 1 : node.selectable ? 0.96 : 0.9;
  hitTarget.setData({ routeNodeId: node.id, routeNodeState: visualState });
  context.renderNodeIcon(node, visualAlpha)
    .setName('route-node-icon')
    .setData({ routeNodeId: node.id, routeNodeState: visualState });
  // A crisp world sign on the medallion's upper right says the node type at a
  // glance, even where the painted medallion is too small to read.
  const reach = node.radius * 0.74, size = node.boss ? 28 : 24;
  addRouteGlyph(scene, node.type, node.x + reach, node.y - reach, size)
    ?.setAlpha(node.completed ? 0.5 : node.selectable || node.current || node.selected ? 1 : 0.86)
    .setName('route-node-glyph').setData({ routeNodeId: node.id });

  if (node.completed) {
    const x = node.x + node.radius * 0.65, y = node.y + node.radius * 0.65;
    scene.add.circle(x, y, 11, 0x0b151f, 1).setStrokeStyle(1, 0xadc9d2, 0.9)
      .setName('route-node-completed-mark').setData('routeNodeId', node.id);
    const mark = scene.add.graphics().setName('route-node-completed-check');
    mark.lineStyle(3, 0xe7f4e7, 1);
    mark.lineBetween(x - 5, y, x - 1, y + 4);
    mark.lineBetween(x - 1, y + 4, x + 6, y - 5);
  }

  if (node.current || node.selected) {
    const name = node.current ? 'route-node-current-label' : 'route-node-selected-label';
    // Tucked under the medallion: four-lane columns leave 119px between rows.
    const labelY = node.y + node.radius + 10;
    scene.add.rectangle(node.x, labelY, 104, 28, 0x06111a, 0.98)
      .setStrokeStyle(1, node.current ? 0xe7eef7 : 0xd8a840, 0.88)
      .setName(name);
    scene.add.text(node.x, labelY, node.current ? 'Here' : 'Selected', {
      fontFamily: context.fontFamily,
      fontSize: `${UI_TYPE.primary}px`,
      fontStyle: context.boldFontStyle,
      color: node.current ? '#e7eef7' : '#fff0b8',
      resolution: 2,
    }).setOrigin(0.5).setName(name);
  }
}

function renderConfirmButton(context: RouteMapRendererContext) {
  const { scene, confirm } = context;
  if (!confirm) return;
  const hitLeft = confirm.labelCx - confirm.labelWidth / 2;
  const hitRight = confirm.cx + confirm.hitSize / 2;
  const hit = scene.add.rectangle(
    (hitLeft + hitRight) / 2,
    confirm.cy,
    hitRight - hitLeft,
    confirm.hitSize,
    0x000000,
    0.01,
  ).setName('route-commit-hit').setInteractive({ useHandCursor: true });
  const icon = confirm.addIcon();
  icon?.setAlpha(0.98);
  scene.add.rectangle(confirm.labelCx, confirm.cy, confirm.labelWidth, 44, 0x06111a, 0.96)
    .setStrokeStyle(1, confirm.goldColor, 0.72)
    .setName('route-commit-label');
  scene.add.text(confirm.labelCx, confirm.cy, 'TAKE ROUTE', {
    fontFamily: context.fontFamily,
    fontSize: `${UI_TYPE.primary}px`,
    fontStyle: context.boldFontStyle,
    color: confirm.goldText,
  }).setOrigin(0.5).setName('route-commit-label');
  const iconBaseScaleX = icon?.scaleX ?? 1;
  const iconBaseScaleY = icon?.scaleY ?? 1;
  let tip: Phaser.GameObjects.Container | undefined;
  hit.on('pointerover', () => {
    icon?.setScale(iconBaseScaleX * 1.1, iconBaseScaleY * 1.1);
    tip = confirm.showTooltip();
  });
  hit.on('pointerout', () => {
    icon?.setScale(iconBaseScaleX, iconBaseScaleY);
    tip?.destroy(true);
    tip = undefined;
  });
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
    const color = edge.lit ? 0x87b884 : edge.primaryPreview ? 0xf0be52 : edge.available ? 0x7be4ec : edge.secondaryPreview ? 0xb5d0dc : 0x67808f;
    const alpha = edge.lit ? 0.9 : edge.primaryPreview ? 1 : edge.available ? 0.95 : edge.secondaryPreview ? 0.78 : 0.42;
    const dotRadius = edge.lit ? 1.5 : edge.primaryPreview ? 2.2 : edge.available ? 1.8 : edge.secondaryPreview ? 1.5 : 1.3;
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
  context.nodes.forEach((node) => renderNode(context, node));
  renderRouteLifeOver(context);
  renderConfirmButton(context);
}
