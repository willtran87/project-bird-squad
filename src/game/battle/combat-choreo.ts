import Phaser from 'phaser';
import { currentFlashEffectsState, currentScreenShakeState, prefersReducedMotion } from '../shared/runtime-bridge';
import { animationPaceTimeScale } from '../shared/preferences';
import { graphicsQualityState } from '../graphics-quality';
import { getLeader } from '../leaders';
import { UI_FONT } from '../ui-tokens';
import {
  AWAKENING_MS, awakeningFrame, cablePoint, crimsonGold, districtProps, earnsFinisher, FINISHER_COLORS, type FinisherKind, finisherKind,
  GHOST_LIFE_MS, ghostBudget, heavyStrike, lanternStyle, type MotionGate, particleCount, sparrowFlight, type Sway, swayKick, swayStep,
} from './combat-choreo-rules';
import type { BattleActor, BattleActorStage, MotionKey } from './actors';
import type { BattleScene } from '../../scenes/battle-scene';
import type { Card, Enemy } from '../shared/runtime-types';

/**
 * Combat choreography: a lazy layer over the retained actor stage and combat
 * life that adds expressive pose layers (afterimage trails on lunges and
 * dives, hurt smears, a lethal stagger, a Cover rim dome), the boss Phase II
 * awakening, suit-signature finishers for Major Arcana and big strikes, and
 * reactive rooftop props (lanterns, capacitors, sparrows).
 *
 * It listens to the cues battle code already emits (`living-enemy-cue`,
 * `living-flock-cue`, `living-cast`, `flyway-card`) and watches scene state on
 * the scene clock. It never writes game state or layout. Reduced Motion keeps
 * static marks only; Lean drops particles and afterimages; Flash Effects and
 * Screen Shake gate lightning, flashes, the camera punch and shakes; Animation
 * Pace and Fast Mode scale its clock.
 */

type Host = Phaser.Scene & Partial<Pick<BattleScene, 'battleActors' | 'enemies' | 'flock' | 'spark' | 'mode' | 'runLeaderId'
  | 'inspectOverlay' | 'waymarkDrawerOpen' | 'supplyDrawerOpen' | 'pauseOverlayOpen'>>
  & { combatChoreo?: CombatChoreo; backdropLayer?: Phaser.GameObjects.Container };
interface Piece { name: string; start: number; duration: number; objects: Phaser.GameObjects.GameObject[];
  update: (t: number) => void; end?: () => void; skippable?: boolean }
interface Ghost { img: Phaser.GameObjects.Image; born: number; alpha: number }
interface Trail { next: number; every: number; left: number; color: number }
interface Sparrow { node: Phaser.GameObjects.Container; wing: Phaser.GameObjects.Graphics; x: number; y: number; seed: number; scared: number; away: number }
interface Lantern { node: Phaser.GameObjects.Container; sway: Sway; seed: number }

const GLOW = 'spectacle-glow', STREAK = 'spectacle-streak', FEATHER = 'spectacle-feather';
const ADD = Phaser.BlendModes.ADD;
const M = new Phaser.GameObjects.Components.TransformMatrix();
const P = new Phaser.GameObjects.Components.TransformMatrix();
const quadOut = (t: number) => t * (2 - t);
const cubicOut = (t: number) => 1 - (1 - t) ** 3;
const sineInOut = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
// Nameplate cracks, as flat [x, y, ...] polylines around the plate centre.
const CRACKS = [[-150, -36, -128, -12, -146, 6, -120, 36], [168, -36, 150, -6, 176, 12, 152, 36], [-8, -36, 6, -14, -10, 10, 4, 36]];
const SCARE_MS = 4200;
const MAX_GHOSTS = 24;

export class CombatChoreo {
  readonly seen: Record<string, number> = {};
  time = 0;
  private scene: Host;
  private last: number;
  private gateAt = -1e9;
  private gate: MotionGate & { shake: boolean; flash: boolean; fs: number } = { reduced: false, tier: 'full', shake: true, flash: true, fs: 1 };
  private sky: Phaser.GameObjects.Container;
  private props: Phaser.GameObjects.Container;
  private back: Phaser.GameObjects.Container;
  private front: Phaser.GameObjects.Container;
  private top: Phaser.GameObjects.Container;
  private pieces: Piece[] = [];
  private ghosts: Ghost[] = [];
  private spare: Phaser.GameObjects.Image[] = [];
  private trails = new Map<string, Trail>();
  private pending?: { suit?: string | null; type?: string; at: number; fired: boolean };
  private lastFinisher = -1e9;
  private majorsSeen = new Set<string>();
  private district = -1;
  private sparrows: Sparrow[] = [];
  private lanterns: Lantern[] = [];
  private caps: Phaser.GameObjects.Image[] = [];
  private cable?: [number, number, number, number, number];
  private watched?: { weak: number; spark: number; phase: Map<string, number> };
  private aura?: { id: string; glow: Phaser.GameObjects.Image; emitter?: Phaser.GameObjects.Particles.ParticleEmitter };

  constructor(scene: Phaser.Scene) {
    this.scene = scene as Host;
    this.last = scene.time.now;
    const layer = (depth: number, name: string) => scene.add.container(0, 0).setDepth(depth).setName(name);
    this.props = layer(-19.5, 'combat-choreo-props');
    this.sky = layer(-18.9, 'combat-choreo-sky');
    this.back = layer(-1, 'combat-choreo-back');
    this.front = layer(21, 'combat-choreo-front');
    this.top = layer(77, 'combat-choreo-top');
    const events = scene.events;
    const tick = () => this.tick();
    const enemyCue = (id: string, cue: string, detail?: number) => this.enemyCue(id, cue, Number(detail) || 0);
    const flockCue = (cue: string, detail?: number) => this.flockCue(cue, Number(detail) || 0);
    const cast = (budget: number, style?: string, enemyId?: string, card?: Card) => this.cast(budget, style, enemyId, card);
    const played = (card?: Card, enemyId?: string) => this.played(card, enemyId);
    const skip = () => this.skip();
    const on: Array<[string, (...args: never[]) => void]> = [['postupdate', tick], ['clock-advanced', tick], ['living-enemy-cue', enemyCue],
      ['living-flock-cue', flockCue], ['living-cast', cast], ['flyway-card', played]];
    on.forEach(([name, fn]) => events.on(name, fn));
    scene.input?.on('pointerdown', skip);
    scene.input?.keyboard?.on('keydown', skip);
    events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      on.forEach(([name, fn]) => events.off(name, fn));
      scene.input?.off('pointerdown', skip);
      scene.input?.keyboard?.off('keydown', skip);
      this.skip();
      [this.props, this.sky, this.back, this.front, this.top].forEach(c => c.destroy(true));
      if (this.scene.combatChoreo === this) delete this.scene.combatChoreo;
    });
  }

  private get stage() { return this.scene.battleActors as BattleActorStage | undefined; }

  private refreshGate() {
    const q = graphicsQualityState(), reduced = prefersReducedMotion(), flash = !currentFlashEffectsState().reduced;
    Object.assign(this.gate, { reduced, tier: q.tier, shake: currentScreenShakeState().enabled, flash, fs: flash ? 1 : 0.4 });
  }

  /** Dress the district's reactive props once per district. */
  setDistrict(mapIndex: number) {
    if (mapIndex === this.district && this.props.list.length) return;
    this.district = mapIndex;
    this.props.removeAll(true);
    this.sparrows = []; this.lanterns = []; this.caps = [];
    const scene = this.scene, kinds = districtProps(mapIndex), still = prefersReducedMotion();
    const cable = this.cable = [402, 118, 884, 126, mapIndex === 2 ? 14 : 28];
    const wire = scene.add.graphics().lineStyle(1.6, 0x0b0f14, 0.85).setName('combat-prop-cable');
    wire.beginPath();
    for (let i = 0; i <= 16; i += 1) { const p = cablePoint(...cable, i / 16); if (i) wire.lineTo(p.x, p.y); else wire.moveTo(p.x, p.y); }
    wire.strokePath();
    this.props.add(wire);
    const glow = (x: number, y: number, size: number, tint: number, alpha: number) => scene.textures.exists(GLOW)
      ? scene.add.image(x, y, GLOW).setDisplaySize(size, size).setTint(tint).setBlendMode(ADD).setAlpha(alpha) : undefined;
    if (kinds.includes('lanterns')) {
      const { color, count } = lanternStyle(mapIndex);
      for (let i = 0; i < count; i += 1) {
        const p = cablePoint(...cable, (i + 1) / (count + 1));
        const node = scene.add.container(p.x, p.y).setName('combat-prop-lantern');
        const body = scene.add.graphics().lineStyle(1.2, 0x0b0f14, 0.9).lineBetween(0, 0, 0, 14)
          .fillStyle(0x2a1a10, 0.95).fillRoundedRect(-7, 13, 14, 4, 1).fillStyle(color, 0.92).fillRoundedRect(-6, 16, 12, 17, 4)
          .fillStyle(0x2a1a10, 0.95).fillRect(-6, 22, 12, 1.4).fillRect(-6, 27, 12, 1.4).fillRoundedRect(-4, 32, 8, 3, 1);
        const halo = glow(0, 25, 70, color, 0.32);
        node.add(halo ? [halo, body] : [body]);
        this.props.add(node);
        this.lanterns.push({ node, sway: { angle: 0, vel: 0 }, seed: i * 1.9 });
      }
    }
    if (kinds.includes('capacitors')) {
      for (const [x, y] of [[cable[0], cable[1]], [cable[2], cable[3]]]) {
        const post = scene.add.graphics().setName('combat-prop-capacitor').lineStyle(3, 0x0b0f14, 0.9).lineBetween(x, y + 8, x, y + 72);
        for (let d = 0; d < 3; d += 1) post.fillStyle(0x3d5468, 0.95).fillEllipse(x, y + 12 + d * 7, 16 - d * 2, 5);
        post.fillStyle(0x9fe8ff, 0.95).fillCircle(x, y, 4.5);
        const cap = glow(x, y, 46, 0x7ceeff, 0.3);
        this.props.add(post);
        if (cap) { this.props.add(cap); this.caps.push(cap); }
      }
    }
    if (kinds.includes('sparrows')) {
      [0.14, 0.2, 0.44, 0.78, 0.84].forEach((u, seed) => {
        const p = cablePoint(...cable, u), node = scene.add.container(p.x, p.y - 4).setName('combat-prop-sparrow');
        const flip = seed % 2 ? -1 : 1;
        const body = scene.add.graphics().fillStyle(0x17110c, 0.94).fillEllipse(0, 0, 11, 7).fillCircle(5, -3, 3)
          .fillTriangle(-4, -1, -11, -3, -10, 2).fillStyle(0xd8a14a, 0.9).fillTriangle(7.5, -3.6, 10.5, -2.6, 7.5, -1.6);
        const wing = scene.add.graphics().fillStyle(0x2b1f15, 0.95).fillTriangle(-3, -1, 4, -1, -5, -9);
        wing.setScale(1, 0.3);
        node.add([body, wing]).setScale(flip * 1.1, 1.1);
        this.props.add(node);
        this.sparrows.push({ node, wing, x: p.x, y: p.y - 4, seed, scared: -1e9, away: 1 });
      });
    }
    if (still) this.lanterns.forEach(l => l.node.setAngle(0));
  }

  /** Advance the clock, react to state changes and step every live layer. */
  tick() {
    const scene = this.scene, now = scene.time.now;
    const dt = scene.time.paused ? 0 : Math.max(0, now - this.last) * animationPaceTimeScale();
    this.last = now;
    this.time += dt;
    if (!this.top.active) return;
    if (Math.abs(now - this.gateAt) > 250) { this.gateAt = now; this.refreshGate(); }
    const modal = Boolean(scene.inspectOverlay || scene.waymarkDrawerOpen || scene.supplyDrawerOpen || scene.pauseOverlayOpen);
    this.top.setVisible(!modal); this.front.setVisible(!modal);
    this.props.setVisible(scene.backdropLayer?.visible !== false);
    this.watch();
    for (let i = this.pieces.length - 1; i >= 0; i -= 1) {
      const piece = this.pieces[i];
      if (!piece) continue;
      const t = Math.min(1, (this.time - piece.start) / piece.duration);
      piece.update(t);
      if (t >= 1) this.finish(piece);
    }
    this.stepGhosts();
    this.stepProps(dt);
    this.stepAura();
  }

  private watch() {
    const scene = this.scene, enemies = scene.enemies ?? [], flock = scene.flock;
    if (!flock) return;
    let weak = flock.weak;
    for (const enemy of enemies) weak += enemy.hp > 0 ? enemy.weak : 0;
    const spark = Number(scene.spark) || 0, w = this.watched;
    if (!w) { this.watched = { weak, spark, phase: new Map(enemies.map(e => [e.id, e.phase])) }; return; }
    if (scene.mode === 'battle') {
      if (weak > w.weak) this.gust();
      if (spark < w.spark) this.crackle();
    }
    for (const enemy of enemies) {
      if (w.phase.get(enemy.id) === 1 && enemy.phase === 2 && enemy.hp > 0) this.awaken(enemy);
      w.phase.set(enemy.id, enemy.phase);
    }
    w.weak = weak; w.spark = spark;
  }

  private play(name: string, duration: number, objects: Phaser.GameObjects.GameObject[], layer: Phaser.GameObjects.Container,
    update: Piece['update'], end?: () => void, skippable = false) {
    const piece: Piece = { name, start: this.time, duration, objects, update, end, skippable };
    this.pieces.push(piece);
    this.seen[name] = (this.seen[name] ?? 0) + 1;
    objects.forEach(o => { if (!o.parentContainer) layer.add(o); });
    update(0);
    return piece;
  }

  private finish(piece: Piece) {
    const index = this.pieces.indexOf(piece);
    if (index < 0) return;
    this.pieces.splice(index, 1);
    piece.end?.();
    piece.objects.forEach(o => o.destroy());
  }

  /** Any input skips the awakening set piece. Finishers are short and run out. */
  skip() {
    for (const piece of [...this.pieces]) if (piece.skippable) this.finish(piece);
  }

  private flockX() { return this.stage?.actors.get('flock')?.slot.x ?? 230; }
  private awayOf(actor: BattleActor) { return actor.slot.x >= this.flockX() ? 1 : -1; }

  // ---- A26: expressive pose layers --------------------------------------

  private enemyCue(enemyId: string, cue: string, damage: number) {
    const key = `enemy:${enemyId}`, actor = this.stage?.actors.get(key);
    if (!actor) return;
    if (cue === 'attack') this.trail(key, 0xff6a4d, 380);
    if (cue !== 'hit' || damage <= 0) return;
    const enemy = this.scene.enemies?.find(e => e.id === enemyId), away = this.awayOf(actor), s = actor.scale;
    if (ghostBudget(this.gate)) this.ghost(actor, 0xff4a3a, 0.42, away * 12 * s);
    if (enemy && enemy.hp <= 0) {
      // Lethal: a long slumping stagger that the finishing blow's slow-mo stretches out.
      const k: MotionKey[] = [[70, away * 18 * s, -8 * s, -0.05, 0.05, away * 6, quadOut], [300, away * 26 * s, 10 * s, 0.03, -0.08, away * 14],
        [240, away * 20 * s, 24 * s, 0.05, -0.13, away * 18, quadOut], [320, 0, 0, 0, 0, 0, sineInOut]];
      this.stage?.play(key, { name: 'lethal-stagger', channel: 'react', keys: k });
      this.seen['lethal-stagger'] = (this.seen['lethal-stagger'] ?? 0) + 1;
    }
    if (heavyStrike(damage, enemy?.maxHp ?? 1)) this.scatter(actor.slot.x);
    if (earnsFinisher({ damage }, this.district)) this.finisher(this.pendingKind(), actor);
  }

  private flockCue(cue: string, damage: number) {
    const actor = this.stage?.actors.get('flock');
    if (!actor) return;
    if (cue === 'brace') this.dome(actor);
    if (cue === 'hit' && damage > 0) {
      if (ghostBudget(this.gate)) this.ghost(actor, 0xff4a3a, 0.36, -12);
      if (heavyStrike(damage, this.scene.flock?.maxHp ?? 1)) this.scatter(actor.slot.x);
    }
  }

  private cast(budget: number, style?: string, _enemyId?: string, card?: Card) {
    this.pending = { suit: card?.runtime?.suit, type: card?.type, at: this.time, fired: false };
    if ((style === 'swoop' || style === 'shove') && (this.scene.enemies?.length ?? 0) < 4) {
      this.trail('flock', this.leaderColor(), Math.max(200, (Number(budget) || 0) * 0.7));
    }
  }

  private trail(id: string, color: number, duration: number) {
    const n = ghostBudget(this.gate);
    if (n) this.trails.set(id, { next: this.time + 24, every: duration / n, left: n, color });
  }

  /** Paint a fading afterimage of an actor's body with its own texture. */
  private ghost(actor: BattleActor, color: number, alpha: number, dx = 0) {
    const src = actor.tint?.image;
    if (!src?.active || !this.back.active || this.ghosts.length >= MAX_GHOSTS) return;
    src.getWorldTransformMatrix(M, P);
    let img = this.spare.pop();
    if (!img?.active) { img = this.scene.add.image(0, 0, src.texture.key).setName('combat-afterimage'); this.back.add(img); }
    img.setTexture(src.texture.key, src.frame.name).setOrigin(src.originX, src.originY).setFlip(src.flipX, src.flipY)
      .setPosition(M.tx + dx, M.ty).setRotation(M.rotationNormalized).setScale(M.scaleX, M.scaleY)
      .setTint(color).setTintMode(Phaser.TintModes.FILL).setBlendMode(ADD).setAlpha(alpha).setVisible(true);
    this.ghosts.push({ img, born: this.time, alpha });
  }

  private stepGhosts() {
    for (const [id, trail] of this.trails) {
      const actor = this.stage?.actors.get(id);
      if (!actor || trail.left <= 0) { this.trails.delete(id); continue; }
      if (this.time < trail.next) continue;
      trail.next += trail.every; trail.left -= 1;
      this.ghost(actor, trail.color, 0.3);
    }
    const list = this.ghosts;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const g = list[i]!, age = this.time - g.born;
      if (age < GHOST_LIFE_MS && g.img.active) { g.img.setAlpha(g.alpha * (1 - age / GHOST_LIFE_MS)); continue; }
      g.img.setVisible(false);
      if (g.img.active) this.spare.push(g.img);
      list[i] = list[list.length - 1]!; list.pop();
    }
  }

  /** Braced behind Cover: a rim-lit shield dome closes over the tucked Leader. */
  private dome(actor: BattleActor) {
    const g = this.scene.add.graphics().setBlendMode(ADD).setName('combat-cover-dome'), still = this.gate.reduced, fs = this.gate.fs;
    this.play('cover-dome', 480, [g], this.front, (t) => {
      const cx = actor.slot.x + actor.pose.x + 8, cy = actor.slot.y + actor.pose.y - 64;
      const r = 122 * (still ? 1 : cubicOut(clamp01(t * 2.6))), a = (t < 0.55 ? 1 : (1 - t) / 0.45) * fs;
      // The dome opens from nothing, and the canvas renderer throws on a negative radius, which ends the game loop.
      g.clear().fillStyle(0x8fd8ff, 0.08 * a).beginPath().arc(cx, cy, r, Math.PI, Math.PI * 2).closePath().fillPath()
        .lineStyle(3, 0xc6ecff, 0.6 * a).beginPath().arc(cx, cy, r, Math.PI, Math.PI * 2).strokePath()
        .lineStyle(1.4, 0xffffff, 0.75 * a).beginPath().arc(cx, cy, Math.max(0, r - 4), Math.PI * 1.15, Math.PI * 1.6).strokePath();
    });
  }

  // ---- A27: boss Phase II awakening --------------------------------------

  private awaken(enemy: Enemy) {
    const scene = this.scene, w = scene.scale.width, x = w / 2, y = 172, gate = this.gate, cam = scene.cameras.main;
    const band = scene.add.rectangle(x, y, 520, 72, 0x12060a, 0.95).setStrokeStyle(2.5, 0xd8283c, 0.95).setName('combat-boss-awakening-plate');
    const trim = scene.add.graphics().setName('combat-boss-awakening-trim');
    const name = scene.add.text(x, y - 12, String(enemy.name).toUpperCase(), { fontFamily: UI_FONT, fontSize: '26px', fontStyle: 'bold',
      color: '#ffd98a', stroke: '#2a0508', strokeThickness: 4, resolution: 2 }).setOrigin(0.5).setName('combat-boss-awakening-title');
    const sub = scene.add.text(x, y + 18, `PHASE II · ${String(enemy.runtime?.phaseTwoName ?? 'Final Pattern').toUpperCase()}`, {
      fontFamily: UI_FONT, fontSize: '17px', fontStyle: 'bold', color: '#ff7a64', resolution: 2 }).setOrigin(0.5).setName('combat-boss-awakening-rank');
    if (name.width > 480) name.setScale(480 / name.width);
    const sheet = scene.add.rectangle(x, scene.scale.height / 2, w, scene.scale.height, 0xffd8c8, 1).setBlendMode(ADD).setAlpha(0)
      .setName('combat-boss-awakening-lightning');
    this.sky.add(sheet);
    const weather = this.weatherBurst();
    const zoomed = !gate.reduced && gate.shake;
    this.play('boss-awakening', AWAKENING_MS, [band, trim, name, sub, sheet], this.top, (t) => {
      const f = awakeningFrame(t, gate);
      if (zoomed) cam.setZoom(f.zoom);
      sheet.setAlpha(0.24 * f.lightning);
      [band, name, sub].forEach(o => o.setAlpha(f.plate));
      const gold = crimsonGold(0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.4)));
      trim.clear().lineStyle(2, gold, 0.9 * f.plate).strokeRect(x - 252, y - 30, 504, 60);
      for (const crack of CRACKS) {
        const segs = (crack.length / 2 - 1) * f.crack;
        trim.lineStyle(3.2, 0xffcf6b, 0.85 * f.plate * gate.fs).beginPath().moveTo(x + crack[0]!, y + crack[1]!);
        for (let i = 1; i <= Math.ceil(segs); i += 1) {
          const k = Math.min(1, segs - (i - 1)), px = crack[i * 2 - 2]!, py = crack[i * 2 - 1]!;
          trim.lineTo(x + px + (crack[i * 2]! - px) * k, y + py + (crack[i * 2 + 1]! - py) * k);
        }
        trim.strokePath();
      }
    }, () => { if (zoomed) cam.setZoom(1); weather?.stop(); }, true);
  }

  /** District weather surges for the awakening: driven rain, canal embers, gale feathers. */
  private weatherBurst() {
    const scene = this.scene, { width, height } = scene.scale, d = this.district;
    const n = particleCount(d === 3 ? 2 : 4, this.gate);
    if (!n) return undefined;
    const config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = d === 1
      ? { x: { min: 0, max: width }, y: height * 0.8, lifespan: 900, speedY: { min: -260, max: -150 }, speedX: { min: -40, max: 40 },
        scale: { start: 0.14, end: 0 }, alpha: { start: 0.9, end: 0 }, tint: [0xff8a3c, 0xffcf6b, 0xd8283c], frequency: 30, quantity: n }
      : d === 3
        ? { x: -40, y: { min: 120, max: height * 0.7 }, lifespan: 1400, speedX: { min: 700, max: 1000 }, speedY: { min: -60, max: 60 },
          rotate: { min: 0, max: 360 }, scale: 0.5, alpha: { start: 0.85, end: 0 }, tint: 0xfff1d0, frequency: 60, quantity: n }
        : { x: { min: 0, max: width + 300 }, y: -40, lifespan: 520, speedY: { min: 1400, max: 1700 }, speedX: { min: -520, max: -380 },
          rotate: 17, scaleX: 0.7, scaleY: { min: 0.8, max: 1.4 }, alpha: { min: 0.2, max: 0.45 }, tint: 0xd6e4ff, frequency: 12, quantity: n };
    const key = d === 1 ? GLOW : d === 3 ? FEATHER : STREAK;
    if (!scene.textures.exists(key)) return undefined;
    const emitter = scene.add.particles(0, 0, key, { ...config, blendMode: ADD, maxAliveParticles: 120 }).setName('combat-boss-awakening-weather');
    this.sky.add(emitter);
    emitter.once(Phaser.GameObjects.Events.DESTROY, () => timer.remove(false));
    const timer = scene.time.delayedCall(AWAKENING_MS + 1500, () => emitter.destroy());
    return emitter;
  }

  /** Persistent crimson-gold aura around a Phase II boss. */
  private stepAura() {
    const scene = this.scene, enemies = scene.enemies ?? [];
    let boss: Enemy | undefined;
    if (scene.mode === 'battle') for (const e of enemies) if (e.runtime?.type === 'boss' && e.phase === 2 && e.hp > 0) { boss = e; break; }
    const actor = boss && this.stage?.actors.get(`enemy:${boss.id}`);
    if (!boss || !actor || (this.aura && this.aura.id !== boss.id)) {
      if (this.aura) { this.aura.glow.destroy(); this.aura.emitter?.destroy(); this.aura = undefined; }
      if (!boss || !actor) return;
    }
    const s = actor.scale, x = actor.slot.x + actor.pose.x, y = actor.slot.y + actor.pose.y;
    if (!this.aura) {
      if (!scene.textures.exists(GLOW)) return;
      const glow = scene.add.image(x, y, GLOW).setTint(0xd8283c).setBlendMode(ADD).setDisplaySize(300 * s, 150 * s).setName('combat-boss-phase-aura');
      this.back.add(glow);
      const n = particleCount(1, this.gate);
      const emitter = n ? scene.add.particles(x, y, GLOW, { x: { min: -80 * s, max: 80 * s }, y: { min: -60 * s, max: 40 * s },
        lifespan: 1100, speedY: { min: -90, max: -40 }, speedX: { min: -12, max: 12 }, scale: { start: 0.13 * s, end: 0 },
        alpha: { start: 0.75, end: 0 }, tint: [0xd8283c, 0xffcf6b, 0xff7a3c], frequency: this.gate.tier === 'full' ? 90 : 150,
        maxAliveParticles: 24, blendMode: ADD }).setName('combat-boss-phase-aura-motes') : undefined;
      if (emitter) this.back.add(emitter);
      this.aura = { id: boss.id, glow, emitter };
      this.seen['boss-aura'] = (this.seen['boss-aura'] ?? 0) + 1;
    }
    const pulse = this.gate.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 0.004);
    this.aura.glow.setPosition(x, y + 20 * s).setAlpha((0.28 + 0.14 * pulse) * this.gate.fs);
    this.aura.emitter?.setPosition(x, y - 30 * s);
  }

  // ---- A29: suit-signature finishers --------------------------------------

  private leaderColor() {
    return ({ Plumes: 0xf2a54a, Quills: 0x9fb7d7, Basins: 0x2fc6c9, Nests: 0xe8c24a } as Record<string, number>)[getLeader(this.scene.runLeaderId).suit] ?? 0xffe1a3;
  }

  private pendingKind(): FinisherKind {
    const pending = this.pending && this.time - this.pending.at < 4000 ? this.pending : undefined;
    if (pending) pending.fired = true;
    return finisherKind(pending?.suit, getLeader(this.scene.runLeaderId).suit);
  }

  private played(card?: Card, enemyId?: string) {
    const pending = this.pending;
    this.pending = undefined;
    if (!card || pending?.fired || !earnsFinisher({ cardType: card.type, repeat: this.majorsSeen.has(card.id) }, this.district)) return;
    this.majorsSeen.add(card.id);
    const target = this.stage?.actors.get(`enemy:${enemyId}`) ?? this.stage?.actors.get('flock');
    if (target) this.finisher(finisherKind(card.runtime?.suit, getLeader(this.scene.runLeaderId).suit), target);
  }

  private finisher(kind: FinisherKind, actor: BattleActor) {
    if (this.time - this.lastFinisher < 450) return;
    this.lastFinisher = this.time;
    const scene = this.scene, gate = this.gate, still = gate.reduced, fs = gate.fs, s = Math.max(0.7, actor.scale);
    const x = actor.slot.x + actor.pose.x, y = actor.slot.y + actor.pose.y - 60 * s, ground = actor.slot.y + 60 * s;
    const [c1, c2] = FINISHER_COLORS[kind];
    const g = scene.add.graphics().setBlendMode(ADD).setName(`combat-finisher-${kind}`);
    let struck = false;
    const strike = () => {
      if (struck) return;
      struck = true;
      if (kind === 'cross-slash') this.stage?.hitStop(4);
      if (kind === 'anvil-slam' && gate.shake && !still) scene.cameras.main.shake(150, 0.006);
      this.burst(x, kind === 'anvil-slam' ? ground : y, c2, kind === 'anvil-slam' ? 14 : 10, kind === 'thermal-spiral' ? -60 : 220);
    };
    this.play(`finisher-${kind}`, 720, [g], this.front, (raw) => {
      const t = still ? 0.55 : raw, fade = still ? 1 - raw : 1;
      g.clear();
      if (kind === 'thermal-spiral') {
        const R = (30 + 130 * cubicOut(t)) * s, a = fs * (1 - t) * fade, spin = t * 5.5;
        for (let arm = 0; arm < 3; arm += 1) {
          g.lineStyle((6 - 4 * t) * s, arm ? c1 : c2, a).beginPath();
          for (let i = 0; i <= 14; i += 1) {
            const u = i / 14, ang = spin + arm * 2.094 + u * 3.6, px = x + Math.cos(ang) * R * u, py = y + Math.sin(ang) * R * u * 0.72;
            if (i) g.lineTo(px, py); else g.moveTo(px, py);
          }
          g.strokePath();
        }
        g.fillStyle(c2, 0.32 * a).fillCircle(x, y, (24 + 40 * t) * s);
        if (t > 0.1) strike();
      } else if (kind === 'tidal-prism') {
        for (let ring = 0; ring < 4; ring += 1) {
          const u = clamp01((t - ring * 0.12) / 0.6);
          if (u <= 0 || u >= 1) continue;
          const r = (20 + 150 * u) * s, a = fs * (1 - u) * fade;
          [0x2fc6c9, 0xb28dff, 0xffe08a].forEach((c, i) => g.lineStyle(2.4 * s, c, 0.85 * a).strokeEllipse(x + (i - 1) * 3 * s, ground, r * 2, r * 0.84));
        }
        const w = 26 * s * (1 + t);
        g.fillStyle(0xbff8ff, 0.2 * fs * (1 - t) * fade).fillTriangle(x, y - 150 * s, x - w, ground, x + w, ground);
        if (t > 0.05) strike();
      } else if (kind === 'cross-slash') {
        const L = 120 * s, p1 = still ? 1 : clamp01(t / 0.16), p2 = still ? 1 : clamp01((t - 0.1) / 0.16);
        const split = t > 0.34 ? quadOut((t - 0.34) / 0.66) * 16 * s : 0, a = fs * (t < 0.34 ? 1 : 1 - (t - 0.34) / 0.66) * fade;
        for (const [dir, p] of [[1, p1], [-1, p2]] as const) {
          if (p <= 0) continue;
          const sx = x - dir * L, sy = y - L, ex = sx + 2 * dir * L * p, ey = sy + 2 * L * p, ox = split * 0.7, oy = -dir * split * 0.7;
          g.lineStyle(9 * s, c2, 0.5 * a).lineBetween(sx + ox, sy + oy, ex + ox, ey + oy)
            .lineStyle(3.5 * s, c1, a).lineBetween(sx - ox, sy - oy, ex - ox, ey - oy);
        }
        if (t >= 0.26) { strike(); g.fillStyle(0xffffff, 0.3 * fs * (1 - clamp01((t - 0.26) / 0.14))).fillCircle(x, y, 150 * s); }
      } else {
        const drop = still ? 1 : clamp01(t / 0.24), ay = ground - 40 * s - 260 * s * (1 - drop ** 3);
        if (t < 0.5) {
          const a = fs * (t < 0.24 ? 1 : 1 - (t - 0.24) / 0.26) * fade;
          g.fillStyle(c1, 0.9 * a).beginPath().moveTo(x - 46 * s, ay - 22 * s).lineTo(x + 46 * s, ay - 22 * s).lineTo(x + 70 * s, ay - 12 * s)
            .lineTo(x + 30 * s, ay).lineTo(x + 24 * s, ay + 20 * s).lineTo(x - 24 * s, ay + 20 * s).lineTo(x - 30 * s, ay).closePath().fillPath();
        }
        if (drop >= 1) strike();
        for (const [delay, c] of [[0.24, c1], [0.32, c2]] as const) {
          const u = clamp01((t - delay) / (1 - delay)), r = (60 + 320 * u) * s;
          if (u > 0 && u < 1) g.lineStyle(5 * s * (1 - u), c, fs * (1 - u) * fade).strokeEllipse(x, ground, r, r * 0.28);
        }
      }
    });
  }

  private burst(x: number, y: number, tint: number, base: number, speed: number) {
    const n = particleCount(base, this.gate), scene = this.scene;
    if (!n || !scene.textures.exists(GLOW)) return;
    const emitter = scene.add.particles(x, y, GLOW, { emitting: false, lifespan: { min: 320, max: 680 },
      speed: { min: Math.abs(speed) * 0.3, max: Math.abs(speed) }, angle: speed < 0 ? { min: 240, max: 300 } : { min: 0, max: 360 },
      scale: { start: 0.16, end: 0 }, alpha: { start: 0.9, end: 0 }, tint: [0xffffff, tint], gravityY: speed < 0 ? -40 : 160,
      blendMode: ADD, maxParticles: n }).setName('combat-finisher-motes');
    this.front.add(emitter);
    emitter.explode(n);
    scene.time.delayedCall(780, () => emitter.destroy());
  }

  // ---- A30: reactive rooftop props ----------------------------------------

  /** Winded landed: the lanterns swing in a gust. */
  private gust() {
    if (!this.lanterns.length) return;
    this.seen['prop-gust'] = (this.seen['prop-gust'] ?? 0) + 1;
    this.lanterns.forEach((l, i) => swayKick(l.sway, 13 - i * 2, i % 2 ? -1 : 1));
  }

  /** Resonance spent: the capacitors arc along the cable. */
  private crackle() {
    const cable = this.cable;
    if (!this.caps.length || !cable) return;
    const g = this.scene.add.graphics().setBlendMode(ADD).setName('combat-prop-capacitor-arc'), fs = this.gate.fs, still = this.gate.reduced;
    this.play('prop-capacitor-arc', 380, [g], this.props, (t) => {
      const a = fs * (1 - t), seed = still ? 1 : Math.floor(t * 9) + 1;
      this.caps.forEach(cap => cap.setAlpha(0.3 + 0.6 * a));
      g.clear().lineStyle(2.2, 0xbff8ff, 0.9 * a).beginPath();
      for (let i = 0; i <= 12; i += 1) {
        const p = cablePoint(cable[0], cable[1], cable[2], cable[3], cable[4], i / 12), j = i % 12 ? Math.sin(i * 12.9898 * seed) * 9 : 0;
        if (i) g.lineTo(p.x, p.y + j); else g.moveTo(p.x, p.y);
      }
      g.strokePath();
    }, () => this.caps.forEach(cap => cap.setAlpha(0.3)));
  }

  /** A heavy hit flushes the perched sparrows. */
  private scatter(fromX: number) {
    if (!this.sparrows.length || this.gate.reduced) return;
    let any = false;
    for (const bird of this.sparrows) {
      if (this.time - bird.scared < SCARE_MS) continue;
      bird.scared = this.time; bird.away = bird.x >= fromX ? 1 : -1; any = true;
    }
    if (any) this.seen['prop-sparrows'] = (this.seen['prop-sparrows'] ?? 0) + 1;
  }

  private stepProps(dt: number) {
    const still = this.gate.reduced, t = this.time;
    for (const l of this.lanterns) {
      if (still) { l.sway.angle = l.sway.vel = 0; l.node.setAngle(0); continue; }
      swayStep(l.sway, dt);
      l.node.setAngle(l.sway.angle + 1.2 * Math.sin(t * 0.0016 + l.seed));
    }
    for (const bird of this.sparrows) {
      const ms = t - bird.scared;
      if (still || ms >= SCARE_MS) {
        const peck = !still && Math.sin(t * 0.0021 + bird.seed * 1.7) > 0.97;
        bird.node.setPosition(bird.x, bird.y).setAlpha(1).setAngle(peck ? 16 * Math.sign(bird.node.scaleX) : 0);
        bird.wing.setScale(1, 0.3);
      } else if (ms < 900) {
        const f = sparrowFlight(ms, bird.seed, bird.away);
        bird.node.setPosition(bird.x + f.dx, bird.y + f.dy).setAlpha(f.alpha).setAngle(-bird.away * 12);
        bird.wing.setScale(1, f.flap * (Math.sin(ms * 0.06 + bird.seed) > 0 ? 1 : -1));
      } else {
        // Gone, then drifting back onto the cable for the last 400 ms.
        bird.node.setPosition(bird.x, bird.y).setAngle(0).setAlpha(clamp01((ms - SCARE_MS + 400) / 400));
      }
    }
  }

  /** Read-only diagnostics for tests. */
  debugState() {
    this.tick();
    return { time: this.time, pieces: this.pieces.map(p => p.name), seen: { ...this.seen }, ghosts: this.ghosts.length,
      aura: Boolean(this.aura), district: this.district, lanterns: this.lanterns.map(l => Math.round(l.node.angle * 10) / 10),
      sparrowsAway: this.sparrows.filter(b => this.time - b.scared < SCARE_MS).length, zoom: this.scene.cameras.main.zoom };
  }
}

/** Install (once per scene) and dress the current district. */
export function installCombatChoreo(scene: Phaser.Scene, mapIndex: number) {
  const host = scene as Host;
  if (!scene.sys.isActive() && !scene.sys.isVisible()) return undefined;
  const choreo = host.combatChoreo ??= new CombatChoreo(scene);
  choreo.setDistrict(mapIndex);
  return choreo;
}
