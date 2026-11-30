import Phaser from 'phaser';
import { prefersReducedMotion } from '../shared/runtime-bridge';
import { prefersLeanEffects } from '../graphics-quality';
import { flashEffectsState } from '../visual-accessibility';
import { ensureSpectacleTextures } from './stage';

/**
 * Contact dressing: what a hit throws off. Everything lives on two layers this
 * module owns (never the scene's own FX lane), cleans itself up, and is
 * dropped under Lean graphics. Reduced Motion keeps only the still floor marks.
 */

const IMPACT_LAYER = 'spectacle-impact';
const MARK_LAYER = 'spectacle-marks';
const MAX_MARKS = 36;
const SUIT_PLUMES = 0xff9d4d, SUIT_BASINS = 0x7ab8d6, SUIT_QUILLS = 0xd8e0ea, SUIT_NESTS = 0x8fd6a0;

function ownedLayer(scene: Phaser.Scene, name: string, depth: number) {
  let layer = scene.data.get(name) as Phaser.GameObjects.Container | undefined;
  if (!layer?.active) {
    layer = scene.add.container(0, 0).setDepth(depth).setName(name);
    scene.data.set(name, layer);
  }
  return layer;
}

const still = () => prefersReducedMotion() || prefersLeanEffects();

/** Loose feathers: the game's signature debris. `direction` is the way the
 * blow travels (1 = rightwards). */
export function featherBurst(scene: Phaser.Scene, x: number, y: number, count: number, direction: 1 | -1, tints: number[]) {
  if (still()) return;
  const { feather } = ensureSpectacleTextures(scene);
  const angle = direction > 0 ? { min: -75, max: 32 } : { min: 148, max: 255 };
  const emitter = scene.add.particles(x, y, feather, {
    lifespan: { min: 760, max: 1320 },
    speed: { min: 85, max: 245 }, angle, gravityY: 92, accelerationX: -direction * 88,
    rotate: { start: direction * -18, end: 210 * direction, ease: 'Sine.easeOut' },
    scaleX: { min: 0.36, max: 0.68 }, scaleY: { start: 0.62, end: 0.24, ease: 'Sine.easeInOut' },
    alpha: { start: 0.96, end: 0, ease: 'Cubic.easeIn' }, tint: tints,
    emitting: false,
  });
  ownedLayer(scene, IMPACT_LAYER, 20).add(emitter);
  emitter.explode(count);
  scene.time.delayedCall(1400, () => emitter.destroy());
}

/** A hit briefly lights the wet floor and the air around it. */
export function impactLight(scene: Phaser.Scene, x: number, y: number, color: number, heavy: boolean) {
  if (prefersLeanEffects()) return;
  const reduced = prefersReducedMotion();
  if (flashEffectsState(reduced).reduced) return;
  const { glow, ring, streak } = ensureSpectacleTextures(scene);
  const size = heavy ? 300 : 210;
  const layer = ownedLayer(scene, IMPACT_LAYER, 20);
  const pool = scene.add.image(x, y + 44, glow).setTint(color).setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(size * 1.5, size * 0.42).setAlpha(heavy ? 0.5 : 0.36);
  const air = scene.add.image(x, y, glow).setTint(color).setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(size, size).setAlpha(heavy ? 0.42 : 0.3);
  layer.add([pool, air]);
  scene.tweens.add({
    targets: [pool, air], alpha: 0, duration: reduced ? 120 : 280, ease: 'Quad.easeOut',
    onComplete: () => { pool.destroy(); air.destroy(); },
  });
  if (reduced) return;
  const mapIdx = (scene as unknown as { runState?: { mapIndex?: number } }).runState?.mapIndex ?? 0;
  if (mapIdx === 0) {
    const ripple = scene.add.image(x, y + 46, ring).setTint(0x9bd7f2).setBlendMode(Phaser.BlendModes.ADD).setScale(0.28, 0.09).setAlpha(0.55);
    layer.add(ripple);
    scene.tweens.add({ targets: ripple, scaleX: 2.2, scaleY: 0.56, alpha: 0, duration: 360, ease: 'Cubic.easeOut', onComplete: () => ripple.destroy() });
  } else if (mapIdx === 1) {
    const glint = scene.add.image(x, y + 46, streak).setTint(0xffcf82).setBlendMode(Phaser.BlendModes.ADD).setAngle(90).setScale(1.4, 2.8).setAlpha(0.5);
    layer.add(glint);
    scene.tweens.add({ targets: glint, scaleY: 4.4, alpha: 0, duration: 310, ease: 'Quad.easeOut', onComplete: () => glint.destroy() });
  } else if (mapIdx === 2) {
    for (const ang of [-35, 35]) {
      const arc = scene.add.image(x, y + 42, streak).setTint(0x8df4ff).setBlendMode(Phaser.BlendModes.ADD).setAngle(ang).setScale(1.1, 1.8).setAlpha(0.68);
      layer.add(arc);
      scene.tweens.add({ targets: arc, y: y + 26, alpha: 0, duration: 210, ease: 'Cubic.easeOut', onComplete: () => arc.destroy() });
    }
  } else {
    const puff = scene.add.image(x, y + 44, glow).setTint(0xffe29e).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(96, 36).setAlpha(0.44);
    layer.add(puff);
    scene.tweens.add({ targets: puff, displayWidth: 180, y: y + 34, alpha: 0, duration: 340, ease: 'Quad.easeOut', onComplete: () => puff.destroy() });
  }
}

/** Each suit lands differently: Plumes slash, Basins ripple, Quills pierce
 * as a volley, Nests thud into the ground. */
export function suitImpact(scene: Phaser.Scene, x: number, y: number, color: number, heavy: boolean) {
  if (still()) return;
  const layer = ownedLayer(scene, IMPACT_LAYER, 20);
  const { ring, streak, glow } = ensureSpectacleTextures(scene);
  const reach = heavy ? 1.3 : 1;
  const fade = (targets: Phaser.GameObjects.GameObject[], to: object, duration: number) => scene.tweens.add({
    targets, ...to, alpha: 0, duration, ease: 'Cubic.easeOut',
    onComplete: () => targets.forEach(target => target.destroy()),
  });
  if (color === SUIT_PLUMES) {
    const slash = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    const r = 64 * reach, aStart = Phaser.Math.DegToRad(-74), aSpan = Phaser.Math.DegToRad(118);
    for (let s = 0; s < 14; s += 1) {
      const u0 = s / 14, u1 = (s + 1) / 14, w = Math.sin(Math.PI * u1);
      const a0 = aStart + aSpan * u0, a1 = aStart + aSpan * u1;
      slash.lineStyle(1 + w * 15, color, 0.18 + w * 0.36).lineBetween(Math.cos(a0) * r, Math.sin(a0) * r, Math.cos(a1) * r, Math.sin(a1) * r);
      slash.lineStyle(0.8 + w * 5.5, 0xffffff, 0.3 + w * 0.65).lineBetween(Math.cos(a0) * r, Math.sin(a0) * r, Math.cos(a1) * r, Math.sin(a1) * r);
    }
    slash.setPosition(x - 18, y).setAngle(-24).setScale(0.62);
    layer.add(slash);
    fade([slash], { scale: 1.28, angle: 18 }, 230);
  } else if (color === SUIT_BASINS) {
    [0, 90].forEach((delay, index) => {
      const ripple = scene.add.image(x, y + 30, ring).setTint(color).setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.3, 0.12).setAlpha(0.9 - index * 0.25);
      layer.add(ripple);
      scene.tweens.add({
        targets: ripple, scaleX: 3.4 * reach, scaleY: 1.15 * reach, alpha: 0, delay, duration: 430, ease: 'Cubic.easeOut',
        onComplete: () => ripple.destroy(),
      });
    });
  } else if (color === SUIT_QUILLS) {
    [-22, 0, 22].forEach((offset, index) => {
      const dart = scene.add.graphics({ x: x - 134, y: y + offset * 1.4 }).setBlendMode(Phaser.BlendModes.ADD)
        .setAngle(offset * 0.32).setScale(reach, 1);
      dart.fillStyle(color, 0.55).fillTriangle(26, 0, -28, -5.5, -28, 5.5);
      dart.fillStyle(0xffffff, 0.96).fillTriangle(32, 0, -18, -2.4, -18, 2.4).fillTriangle(-18, -2.4, -34, 0, -18, 2.4);
      layer.add(dart);
      scene.tweens.add({
        targets: dart, x: x + 12, y: y + offset * 0.28, alpha: 0, delay: index * 34, duration: 170, ease: 'Quad.easeIn',
        onComplete: () => {
          const pop = scene.add.image(x + 10, y + offset * 0.28, streak).setTint(0xffffff).setBlendMode(Phaser.BlendModes.ADD).setAngle(45 + offset).setScale(0.9, 1.3);
          layer.add(pop);
          scene.tweens.add({ targets: pop, scaleY: 2.2, alpha: 0, duration: 130, onComplete: () => pop.destroy() });
          dart.destroy();
        },
      });
    });
  } else if (color === SUIT_NESTS) {
    const thud = scene.add.image(x, y + 42, ring).setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(0.5, 0.16).setAlpha(0.95);
    const dust = scene.add.particles(x, y + 42, glow, {
      lifespan: { min: 380, max: 640 }, speedX: { min: -150, max: 150 }, speedY: { min: -70, max: -10 },
      scale: { start: 0.22, end: 0.5 }, alpha: { start: 0.3, end: 0 }, tint: 0xb9a583, emitting: false,
    });
    layer.add([thud, dust]);
    dust.explode(heavy ? 12 : 7);
    fade([thud], { scaleX: 3 * reach, scaleY: 0.9 * reach }, 320);
    scene.time.delayedCall(700, () => dust.destroy());
  }
}

/** Cover behaves like armour: a blocked blow throws hard, bright sparks. */
export function blockSparks(scene: Phaser.Scene, x: number, y: number, color: number, count = 12) {
  if (still()) return;
  const { streak } = ensureSpectacleTextures(scene);
  const sparks = scene.add.particles(x, y, streak, {
    lifespan: { min: 160, max: 340 }, speed: { min: 240, max: 520 }, angle: { min: 0, max: 360 },
    scaleX: 0.9, scaleY: { start: 0.9, end: 0.1 }, alpha: { start: 1, end: 0 },
    tint: [0xffffff, color], blendMode: Phaser.BlendModes.ADD, emitting: false,
  });
  // Each spark is a streak aligned with its own flight.
  sparks.onParticleEmit((particle: Phaser.GameObjects.Particles.Particle) => {
    particle.angle = Phaser.Math.RadToDeg(Math.atan2(particle.velocityY, particle.velocityX)) + 90;
  });
  ownedLayer(scene, IMPACT_LAYER, 20).add(sparks);
  sparks.explode(count);
  scene.time.delayedCall(450, () => sparks.destroy());
}

/** Gains rise; damage falls and scatters. */
export function risingMotes(scene: Phaser.Scene, x: number, y: number, color: number, count = 12) {
  if (still()) return;
  const { glow } = ensureSpectacleTextures(scene);
  const motes = scene.add.particles(x, y, glow, {
    x: { min: -56, max: 56 }, y: { min: -10, max: 60 },
    lifespan: { min: 700, max: 1200 }, speedY: { min: -150, max: -60 }, speedX: { min: -16, max: 16 },
    scale: { start: 0.16, end: 0.02 }, alpha: { start: 0.9, end: 0 }, tint: color,
    blendMode: Phaser.BlendModes.ADD, emitting: false,
  });
  ownedLayer(scene, IMPACT_LAYER, 20).add(motes);
  motes.explode(count);
  scene.time.delayedCall(1300, () => motes.destroy());
}

/** While an enemy winds up, a line of intent creeps from it to the flock. */
export function dangerLine(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number, windupMs: number, heavy = false) {
  if (still()) return;
  const line = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setName('spectacle-danger-line');
  ownedLayer(scene, IMPACT_LAYER, 20).add(line);
  const curve = new Phaser.Curves.QuadraticBezier(
    new Phaser.Math.Vector2(fromX, fromY),
    new Phaser.Math.Vector2((fromX + toX) * 0.5, Math.min(fromY, toY) - (heavy ? 56 : 34)),
    new Phaser.Math.Vector2(toX, toY),
  );
  const tint = heavy ? 0xff3b30 : 0xff7847;
  const draw = (reach: number, alpha: number) => {
    line.clear();
    const steps = 16;
    for (let index = 0; index < steps * reach; index += 1) {
      const a = index / steps, b = Math.min(reach, (index + 1) / steps);
      const p0 = curve.getPoint(a), p1 = curve.getPoint(b);
      const taper = Math.sin(Math.PI * Math.min(1, b / Math.max(0.05, reach)));
      const w = (heavy ? 2.2 : 1.4) + taper * (heavy ? 4.8 : 3.2);
      line.lineStyle(w * 2.1, tint, alpha * (0.14 + a * 0.22)).lineBetween(p0.x, p0.y, p1.x, p1.y);
      line.lineStyle(w * 0.62, heavy ? 0xfff0d8 : 0xffb899, alpha * (0.38 + a * 0.56)).lineBetween(p0.x, p0.y, p1.x, p1.y);
    }
    const tip = curve.getPoint(reach);
    line.fillStyle(0xfff2dc, alpha * 0.9).fillCircle(tip.x, tip.y, heavy ? 3.8 : 2.8);
    if (reach > 0.55) {
      const lock = (reach - 0.55) / 0.45, r = 22 - lock * 8, rot = lock * 0.78;
      const pts = Array.from({ length: 4 }, (_, i) => {
        const ang = rot + (i * Math.PI) / 2;
        return new Phaser.Math.Vector2(toX + Math.cos(ang) * r, toY + Math.sin(ang) * r);
      });
      line.lineStyle(heavy ? 2.2 : 1.6, tint, alpha * lock * 0.85).strokePoints(pts, true);
      line.lineStyle(1.1, 0xfff0d8, alpha * lock * 0.65).strokeCircle(toX, toY, r * 0.56);
    }
  };
  const grow = Math.max(240, windupMs * 0.6);
  scene.tweens.addCounter({
    from: 0, to: 1, duration: grow, ease: 'Sine.easeIn',
    onUpdate: (tween) => { if (line.active) draw(tween.getValue() ?? 1, 0.85); },
  });
  scene.tweens.addCounter({
    from: 0.85, to: 0, delay: Math.max(grow, windupMs - 120), duration: 200,
    onUpdate: (tween) => { if (line.active) draw(1, tween.getValue() ?? 0); },
    onComplete: () => line.destroy(),
  });
}

/** What a fight leaves behind: feathers settle on the floor and stay there. */
export function leaveMarks(scene: Phaser.Scene, x: number, y: number, count: number, tints: number[]) {
  if (prefersLeanEffects()) return;
  const { feather } = ensureSpectacleTextures(scene);
  const layer = ownedLayer(scene, MARK_LAYER, -18);
  for (let index = 0; index < count; index += 1) {
    const mark = scene.add.image(x + Phaser.Math.Between(-70, 70), y + Phaser.Math.Between(34, 62), feather)
      .setAngle(Phaser.Math.Between(-80, 80)).setScale(Phaser.Math.FloatBetween(0.36, 0.58), 0.32)
      .setTint(Phaser.Utils.Array.GetRandom(tints)).setAlpha(prefersReducedMotion() ? 0.5 : 0);
    layer.add(mark);
    if (!prefersReducedMotion()) scene.tweens.add({ targets: mark, alpha: 0.5, delay: 500 + index * 60, duration: 400 });
  }
  while (layer.length > MAX_MARKS) layer.first?.destroy();
}
