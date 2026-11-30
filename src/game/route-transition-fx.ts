import { setTextureFilter } from './texture-filter';
import Phaser from 'phaser';
import { uiIconAssets, birdAudio, activeMapIndex, currentMap, prefersReducedMotion, clamp } from './shared/runtime-bridge';
import { prefersLeanEffects } from './graphics-quality';
import { UI_FONT, UI_BOLD } from './theme';
import { ROUTE_BOSS_NODE_RADIUS, ROUTE_NODE_RADIUS } from './shared/layout-constants';
import { flyFlockMarker } from './spectacle/life/route-life';
import type { RouteScene } from '../scenes/route-scene';
const ROUTE_COMMIT_STREAK_TEXTURE = 'route-commit-streak';

export function renderRouteBossBeaconRing(scene: Phaser.Scene, x: number, y: number, completed: boolean) {
  const key = uiIconAssets['route-boss-beacon-ring'].key;
  if (!scene.textures.exists(key)) return;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  const reduced = prefersReducedMotion();
  const beacon = scene.add.image(x, y, key).setDisplaySize(204, 204)
    .setAlpha(completed ? 0.24 : reduced ? 0.36 : 0.46).setName('route-boss-beacon-ring');
  if (!completed && !reduced) scene.tweens.add({
    targets: beacon, alpha: 0.64, scaleX: beacon.scaleX * 1.045, scaleY: beacon.scaleY * 1.045,
    duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
  });
}

export function renderDistrictAdvanceFlourish(scene: RouteScene) {
    if (!scene.shouldShowDistrictAdvanceFlourish()) return;
    const key = uiIconAssets['district-advance-flourish'].key;
    if (!scene.textures.exists(key)) return;
    const plaqueKey = uiIconAssets['district-advance-title-plaque'].key;

    setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
    if (!scene.districtAdvanceFlourishShown) {
      scene.districtAdvanceFlourishShown = true;
      scene.districtAdvanceFlourishBursts += 1;
      birdAudio.play('districtAdvance', 1);
      scene.time.delayedCall(2600, () => {
        scene.districtAdvanceNotice = undefined;
      });
    }

    const layout = scene.routeLayout();
    const x = layout.map.cx;
    const y = layout.map.cy - 34;
    const reduced = prefersReducedMotion();
    const leanEffects = prefersLeanEffects();
    const glow = scene.add.ellipse(x, y + 10, 760, 248, 0x26d5dc, reduced ? 0.08 : 0.12)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setName('district-advance-flourish');
    const base = scene.add.image(x, y, key)
      .setDisplaySize(742, 348)
      .setAlpha(reduced ? 0.34 : 0.42)
      .setName('district-advance-flourish');
    const glint = scene.add.image(x, y - 2, key)
      .setDisplaySize(768, 360)
      .setAlpha(reduced ? 0.12 : 0.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setName('district-advance-flourish');
    const plaqueParts: Phaser.GameObjects.GameObject[] = [];
    if (scene.textures.exists(plaqueKey)) {
      setTextureFilter(scene.textures.get(plaqueKey), Phaser.Textures.FilterMode.LINEAR);
      const plaqueY = y - 36;
      const plaque = scene.add.image(x, plaqueY, plaqueKey)
        .setDisplaySize(610, 134)
        .setAlpha(reduced ? 0.78 : 0.92)
        .setName('district-advance-title-plaque');
      const title = scene.add.text(x, plaqueY - 15, `DISTRICT ${scene.districtAdvanceNotice?.toMapIndex ?? activeMapIndex + 1}`, {
        fontFamily: UI_FONT,
        fontSize: '22px',
        fontStyle: UI_BOLD,
        color: '#ffe3a8',
        align: 'center',
        stroke: '#02060b',
        strokeThickness: 4,
        fixedWidth: 420
      }).setOrigin(0.5).setName('district-advance-title-plaque');
      const subtitle = scene.add.text(x, plaqueY + 20, scene.districtAdvanceNotice?.toMapName ?? currentMap().name, {
        fontFamily: UI_FONT,
        fontSize: '15px',
        fontStyle: UI_BOLD,
        color: '#dffbff',
        align: 'center',
        stroke: '#02060b',
        strokeThickness: 3,
        fixedWidth: 432
      }).setOrigin(0.5).setName('district-advance-title-plaque');
      plaqueParts.push(plaque, title, subtitle);
    }
    let districtChoreo = false;
    scene.events.emit('district-advance-choreo', x, y, reduced, leanEffects, () => {
      districtChoreo = true;
    });
    const motes: Phaser.GameObjects.GameObject[] = [];
    const moteCount = districtChoreo ? 6 : leanEffects ? 6 : 12;
    for (let i = 0; i < moteCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const startX = x + side * Phaser.Math.Between(72, 332);
      const startY = y + Phaser.Math.Between(-86, 106);
      const mote = scene.add.triangle(startX, startY, 0, -2.4, side * 20, 0, 0, 2.4, 0xf0c36f, districtChoreo ? 0.42 : 0.64)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setName('district-advance-flourish');
      motes.push(mote);
    }

    if (reduced) {
      scene.time.delayedCall(2600, () => {
        [glow, base, glint, ...plaqueParts, ...motes].forEach(part => { if (part.active) part.destroy(); });
      });
      return;
    }
    scene.tweens.add({
      targets: motes,
      alpha: 0,
      y: '-=28',
      duration: 2200,
      ease: 'Sine.easeOut',
      onComplete: () => motes.forEach((part) => part.destroy())
    });
    scene.tweens.add({
      targets: [glow, base],
      alpha: { value: 0, duration: 700, delay: 1700 },
      scaleX: '+=0.022',
      scaleY: '+=0.022',
      duration: 2400,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        glow.destroy();
        base.destroy();
      }
    });
    scene.tweens.add({
      targets: glint,
      alpha: { value: 0, duration: 700, delay: 1700 },
      scaleX: '+=0.045',
      scaleY: '+=0.03',
      angle: 1.5,
      duration: 2400,
      ease: 'Sine.easeInOut',
      onComplete: () => glint.destroy()
    });
    scene.tweens.add({
      targets: plaqueParts,
      alpha: { value: 0, duration: 700, delay: 1700 },
      y: '-=4',
      duration: 2400,
      ease: 'Sine.easeOut',
      onComplete: () => plaqueParts.forEach((part) => part.destroy())
    });
  }

export function routeCommitStreakFx(scene: RouteScene, routeNodeId: string) {
    const graph = scene.routeLayout().graph;
    const targetNode = currentMap().nodes.find((candidate) => candidate.id === routeNodeId);
    const to = targetNode ? scene.nodePosition(targetNode) : { x: scene.routeLayout().map.cx, y: scene.routeLayout().map.cy };
    const fromNode = currentMap().nodes.find((candidate) => candidate.id === scene.runState.currentRouteNodeId);
    let from = fromNode ? scene.nodePosition(fromNode) : { x: Math.max(graph.left + 28, to.x - 168), y: to.y + 22 };
    if (Math.hypot(to.x - from.x, to.y - from.y) < 24) {
      from = { x: Math.max(graph.left + 28, to.x - 168), y: to.y + 18 };
    }
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const angle = Math.atan2(dy, dx);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const distance = Math.max(160, Math.hypot(dx, dy));
    const reduced = prefersReducedMotion();
    const leanEffects = prefersLeanEffects();
    scene.routeCommitStreakBursts += 1;
    scene.events.emit('route-haptic', 'routeCommit');
    if (targetNode) {
      const here = scene.nodePosition(targetNode);
      flyFlockMarker(scene, { id: targetNode.id, x: here.x, y: here.y,
        radius: targetNode.type === 'boss' ? ROUTE_BOSS_NODE_RADIUS : ROUTE_NODE_RADIUS },
        scene.runState.currentRouteNodeId, scene.routeCommitDelayMs());
    }

    const arc = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(from.x, from.y),
      new Phaser.Math.Vector2((from.x + to.x) * 0.5, Math.min(from.y, to.y) - 24),
      new Phaser.Math.Vector2(to.x, to.y),
    );
    let commitChoreo = false;
    scene.events.emit('route-commit-choreo', arc, from, to, reduced, leanEffects, () => {
      commitChoreo = true;
    });
    if (!commitChoreo) {
      const rail = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setName('route-commit-streak');
      const pts = arc.getSpacedPoints(12);
      for (let s = 1; s < pts.length; s += 1) {
        const w = Math.sin((Math.PI * s) / pts.length);
        rail.lineStyle(1.4 + w * 4, 0x8df4ff, 0.52 * w).lineBetween(pts[s - 1].x, pts[s - 1].y, pts[s].x, pts[s].y);
      }
      scene.tweens.add({ targets: rail, alpha: 0, duration: reduced ? 120 : 420, onComplete: () => rail.destroy() });
    }

    if (!scene.textures.exists(ROUTE_COMMIT_STREAK_TEXTURE)) return;
    setTextureFilter(scene.textures.get(ROUTE_COMMIT_STREAK_TEXTURE), Phaser.Textures.FilterMode.LINEAR);
    const displayWidth = clamp(distance * 1.08, 390, 540);
    const displayHeight = displayWidth / 3;
    const halfX = Math.abs(cosA) * displayWidth * 0.42 + Math.abs(sinA) * displayHeight * 0.42;
    const halfY = Math.abs(sinA) * displayWidth * 0.42 + Math.abs(cosA) * displayHeight * 0.42;
    const centerX = clamp(to.x - cosA * displayWidth * 0.36, graph.left + halfX + 8, graph.right - halfX - 8);
    const centerY = clamp(to.y - sinA * displayWidth * 0.36, graph.top + halfY + 8, graph.bottom - halfY - 8);
    const offsetBack = reduced ? 0 : 28;
    const launchPlate = scene.add.ellipse(
      centerX,
      centerY,
      displayWidth * 0.72,
      displayHeight * 0.28,
      0x8df4ff,
      reduced ? 0.08 : 0.14
    )
      .setRotation(angle)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setName('route-commit-streak');
    const streak = scene.add.image(
      centerX - cosA * offsetBack,
      centerY - sinA * offsetBack,
      ROUTE_COMMIT_STREAK_TEXTURE
    )
      .setDisplaySize(displayWidth, displayHeight)
      .setRotation(angle)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(reduced ? 0.56 : 0.28)
      .setName('route-commit-streak');
    const glow = scene.add.image(centerX, centerY, ROUTE_COMMIT_STREAK_TEXTURE)
      .setDisplaySize(displayWidth * 1.05, displayHeight * 1.05)
      .setRotation(angle)
      .setAlpha(reduced ? 0.14 : 0.22)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setName('route-commit-streak');

    if (reduced) {
      scene.time.delayedCall(150, () => {
        launchPlate.destroy();
        streak.destroy();
        glow.destroy();
      });
      return;
    }
    scene.tweens.add({
      targets: streak,
      x: centerX,
      y: centerY,
      alpha: 0.94,
      scaleX: streak.scaleX * 1.05,
      scaleY: streak.scaleY * 1.05,
      duration: 150,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        scene.tweens.add({
          targets: streak,
          x: centerX + cosA * 22,
          y: centerY + sinA * 22,
          alpha: 0,
          duration: 360,
          ease: 'Cubic.easeIn',
          onComplete: () => streak.destroy()
        });
      }
    });
    scene.tweens.add({
      targets: launchPlate,
      x: centerX + cosA * 18,
      y: centerY + sinA * 18,
      alpha: 0,
      scaleX: launchPlate.scaleX * 1.18,
      scaleY: launchPlate.scaleY * 1.32,
      duration: 520,
      ease: 'Sine.easeOut',
      onComplete: () => launchPlate.destroy()
    });
    scene.tweens.add({
      targets: glow,
      alpha: 0,
      scaleX: glow.scaleX * 1.18,
      scaleY: glow.scaleY * 1.18,
      duration: 520,
      ease: 'Sine.easeOut',
      onComplete: () => glow.destroy()
    });
  }


