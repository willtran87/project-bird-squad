import Phaser from 'phaser';
import { prefersLeanEffects } from '../graphics-quality';
import { bindControlActions, controlActionForCode } from '../input-bindings';
import { safeStorageSet } from '../safe-storage';
import { advanceGameTime } from '../scene-runtime';
import { announceScreenReader } from '../screen-reader-accessibility';
import { birdAudio } from '../shared/bird-audio-director';
import { GAME_HEIGHT as H, GAME_WIDTH as W } from '../shared/layout-constants';
import { currentFlashEffectsState, prefersReducedMotion } from '../shared/preferences';
import { UI_BOLD, UI_DISPLAY_FONT, UI_FONT } from '../theme';
import { BAR, barsAt, captionAlpha, FilmClock, SHOTS, shotStart, TITLE_SHOT } from './film';
import { CUES, FilmScore } from './score';
import { drawRing, FEATHER, freeTextures, noise, paintTextures, PICTURES, ShotView, VIGNETTE } from './stage';

const KEY = 'ColdOpenScene';
const LOAD_TIMEOUT_MS = 10_000;

/** Loads the film, then plays it over `from`. Resolves false, changing nothing,
 * when the pictures cannot be fetched or the player has already moved on. */
export async function playColdOpen(from: Phaser.Scene, replay = false): Promise<boolean> {
  const missing = PICTURES.filter(({ key }) => !from.textures.exists(key));
  if (missing.length) {
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, LOAD_TIMEOUT_MS);
      from.load.once(Phaser.Loader.Events.COMPLETE, () => { window.clearTimeout(timeout); resolve(); });
      missing.forEach(({ key, url }) => from.load.image(key, url));
      from.load.start();
    });
  }
  if (!from.scene.isActive() || PICTURES.some(({ key }) => !from.textures.exists(key))) return false;
  if (!from.scene.get(KEY)) from.scene.add(KEY, ColdOpenScene, false);
  from.scene.start(KEY, { replay });
  return true;
}

export class ColdOpenScene extends Phaser.Scene {
  private clock = new FilmClock();
  private phase: 'gate' | 'playing' | 'leaving' = 'gate';
  private views: ShotView[] = [];
  private drops: number[][] = [];
  private fired = new Set<string>();
  private score?: FilmScore;
  private calm = false;
  private lean = false;
  private lastNow = 0;
  private announced = '';
  private backing!: Phaser.GameObjects.Rectangle;
  private stage!: Phaser.GameObjects.Container;
  private rain!: Phaser.GameObjects.Graphics;
  private feathers: Phaser.GameObjects.Image[] = [];
  private vignette!: Phaser.GameObjects.Image;
  private bars: Phaser.GameObjects.Rectangle[] = [];
  private caption!: Phaser.GameObjects.Text;
  private gate!: Phaser.GameObjects.Container;
  private gateRing!: Phaser.GameObjects.Graphics;
  private callButton!: Phaser.GameObjects.Container;
  private skipButton!: Phaser.GameObjects.Text;

  constructor() { super(KEY); }

  create({ replay = false }: { replay?: boolean } = {}) {
    this.clock = new FilmClock();
    this.phase = 'gate';
    this.views = [];
    this.fired.clear();
    this.announced = '';
    this.score = undefined;
    this.lastNow = this.time.now;
    this.calm = prefersReducedMotion();
    this.lean = prefersLeanEffects();
    // Far rain is thin and slow, near rain long and fast.
    this.drops = this.calm || this.lean ? [] : Array.from({ length: 150 }, (_, i) => [Math.random() * W * 1.15, Math.random() * H, i % 5 ? 0.45 + Math.random() * 0.35 : 1.3 + Math.random() * 0.5]);
    paintTextures(this.textures);
    birdAudio.setFilm(true);

    this.backing = this.add.rectangle(W / 2, H / 2, W, H, 0x04070d);
    this.stage = this.add.container(0, 0);
    this.rain = this.add.graphics();
    this.feathers = this.calm || this.lean ? [] : Array.from({ length: 18 }, (_, i) => this.add.image(0, 0, FEATHER).setTint(i % 3 ? 0xf6e2c4 : 0xb98a62).setAlpha(0));
    this.vignette = this.add.image(W / 2, H / 2, VIGNETTE).setDisplaySize(W, H).setAlpha(0);
    this.bars = [0, 1].map((edge) => this.add.rectangle(W / 2, edge * H, W, BAR, 0x04070d).setOrigin(0.5, edge).setScale(1, 0));
    this.caption = this.add.text(W / 2, H - BAR / 2, '', {
      fontFamily: UI_DISPLAY_FONT, fontSize: '36px', color: '#fff3d6', stroke: '#04070d', strokeThickness: 6,
    }).setOrigin(0.5).setAlpha(0).setName('cold-open-caption');
    this.buildGate();
    this.buildCallButton();
    this.buildSkip();

    this.input.on('pointerdown', () => this.press());
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.input.gamepad?.on('down', this.onPad, this);
    bindControlActions(this, {
      back: () => this.leave(),
      mute: () => birdAudio.toggleMute(),
      fullscreen: () => this.scale.toggleFullscreen(),
    });
    // The manual test clock moves scene time without running update().
    this.events.on('clock-advanced', this.step, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    window.advanceTime = (ms: number) => advanceGameTime(this.game, ms);
    window.render_game_to_text = () => JSON.stringify({
      mode: 'coldOpen', scene: KEY, phase: this.phase, shot: SHOTS[this.clock.shot].id, waiting: this.clock.waiting,
      time: Number(this.clock.time.toFixed(2)), caption: this.caption.alpha > 0 ? this.caption.text : '', reducedMotion: this.calm,
    });

    const shell = document.getElementById('boot-shell');
    shell?.classList.add('boot-shell-done');
    window.setTimeout(() => shell?.remove(), 240);
    // Opened from Settings, the press that asked for it has already unlocked sound.
    if (replay) this.begin();
    else announceScreenReader('Bird Squad opening film. Press Enter to play, or Escape to skip.');
  }

  update() { this.step(); }

  private buildGate() {
    this.gateRing = this.add.graphics();
    const label = this.add.text(W / 2, H / 2, birdAudio.isMuted() ? 'Press to begin' : 'Press to listen', {
      fontFamily: UI_DISPLAY_FONT, fontSize: '40px', color: '#fff3d6',
    }).setOrigin(0.5).setName('cold-open-gate');
    // The sleeping city, far out of focus, until someone wants to hear it.
    const city = this.add.image(W / 2, H / 2, 'cold-open-shot-07-base').setDisplaySize(W, H).setAlpha(0.6);
    this.gate = this.add.container(0, 0, [city, this.gateRing, label]);
  }

  private buildCallButton() {
    const plate = this.add.graphics();
    plate.fillStyle(0xf0c36f, 0.25).fillRoundedRect(-88, -40, 176, 80, 40);
    plate.fillStyle(0xf0c36f, 1).fillRoundedRect(-80, -32, 160, 64, 32);
    const label = this.add.text(0, 0, 'Call', { fontFamily: UI_FONT, fontSize: '26px', fontStyle: UI_BOLD, color: '#14100a' }).setOrigin(0.5);
    this.callButton = this.add.container(310, 360, [plate, label]).setSize(220, 110).setVisible(false).setName('cold-open-call');
    this.callButton.setInteractive({ useHandCursor: true });
  }

  private buildSkip() {
    // Padding makes the target thumb-sized on a phone without a visible box.
    this.skipButton = this.add.text(W - 12, H + 11, 'Skip', {
      fontFamily: UI_FONT, fontSize: '24px', color: '#eee8d8', stroke: '#04070d', strokeThickness: 5, padding: { x: 52, y: 34 },
    }).setOrigin(1).setAlpha(0.8).setName('cold-open-skip').setInteractive({ useHandCursor: true });
    this.skipButton.on('pointerover', () => this.skipButton.setAlpha(1)).on('pointerout', () => this.skipButton.setAlpha(0.8));
    this.skipButton.on('pointerdown', (_p: unknown, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      this.leave();
    });
  }

  private onKey(event: KeyboardEvent) {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    // Leaving, muting and full screen belong to the player's own bindings below.
    if (['back', 'mute', 'fullscreen'].includes(controlActionForCode(event.code) ?? '')) return;
    if (event.key === 'Escape') this.leave();
    else if (event.key === 'Enter' || event.key.length === 1) { event.preventDefault(); this.press(); }
  }

  private onPad(_pad: unknown, button: Phaser.Input.Gamepad.Button) {
    if (button.index === 1 || button.index === 9) this.leave();
    else this.press();
  }

  /** One press does the only thing there is to do: start the film, or call. */
  private press() {
    if (this.phase === 'gate') this.begin();
    else if (this.phase === 'playing') this.clock.call();
  }

  private begin() {
    this.phase = 'playing';
    this.tweens.add({ targets: this.gate, alpha: 0, duration: this.calm ? 1 : 900, onComplete: () => this.gate.destroy() });
    // Remember it now, so nothing that goes wrong later can trap a new player here.
    safeStorageSet('birdsquad.coldOpen', '1');
    const audio = birdAudio.filmOutput();
    if (audio) this.score = new FilmScore(audio.context, audio.output);
  }

  private step() {
    const now = this.time.now;
    const dt = Phaser.Math.Clamp((now - this.lastNow) / 1000, 0, 0.1);
    this.lastNow = now;
    if (this.phase === 'gate') this.drawGate(now / 1000);
    // This menu button is HTML, so it sits above the canvas and needs its own fade.
    if (this.phase === 'leaving') document.getElementById('flyway-launch')?.style.setProperty('opacity', String(1 - this.cameras.main.alpha));
    if (this.phase !== 'playing') return;
    this.clock.advance(dt);
    const { shot, seconds } = this.clock;
    this.drawShots(shot, seconds);
    this.drawRain(shot, dt);
    this.drawFeathers();
    const bars = barsAt(this.clock.time);
    this.bars.forEach((bar) => bar.setScale(1, bars));
    this.vignette.setAlpha(shot < TITLE_SHOT - 1 ? bars : 0);
    this.playCues(shot, seconds);
    const entry = SHOTS[shot];
    this.caption.setText(entry.caption?.text ?? '').setAlpha(captionAlpha(entry, seconds));
    this.callButton.setVisible(this.clock.waiting);
    this.announce(this.clock.waiting ? 'The sparrow waits. Press Enter to call.' : this.caption.alpha > 0 ? this.caption.text : '');
    if (this.clock.done) this.leave(true);
  }

  private drawGate(seconds: number) {
    if (this.calm) return;
    this.gateRing.clear();
    for (const offset of [0, 1.6]) drawRing(this.gateRing, [offset, W / 2, H / 2, 0xffce78, 0.5], 420, (seconds % 3.2 + 3.2 - offset) % 3.2 + offset, 0.5);
  }

  private view(index: number) {
    let view = this.views.find((entry) => entry.index === index);
    if (!view) this.views.push(view = new ShotView(this, this.stage, index, this.calm, this.lean));
    return view;
  }

  private drawShots(shot: number, seconds: number) {
    const softest = shot === TITLE_SHOT - 1 && currentFlashEffectsState().reduced ? 1 : this.calm ? 0.6 : 0;
    const dissolve = Math.max(SHOTS[shot].dissolve, softest);
    const mix = dissolve ? Math.min(1, seconds / dissolve) : 1;
    this.views = this.views.filter((view) => {
      if (view.index === shot || (view.index === shot - 1 && mix < 1)) return true;
      view.destroy();
      return false;
    });
    if (mix < 1 && this.views.some((view) => view.index === shot - 1)) this.view(shot - 1).draw(SHOTS[shot - 1].seconds + seconds, 1);
    this.view(shot).draw(seconds, mix);
  }

  private drawRain(shot: number, dt: number) {
    if (!this.drops.length) return;
    this.rain.clear();
    if (!SHOTS[shot].rain || SHOTS[shot].panels) return;
    const strength = SHOTS[shot].waitAt === undefined ? 1 : 0.5;
    for (const drop of this.drops) {
      const speed = drop[2], near = speed > 1;
      drop[0] -= dt * 190 * speed;
      drop[1] += dt * 1080 * speed;
      if (drop[1] > H + 20) { drop[0] = Math.random() * W * 1.2; drop[1] = -60; }
      this.rain.lineStyle(near ? 2.4 : 1.2, 0xb8d2f6, (near ? 0.13 : 0.2) * strength);
      this.rain.lineBetween(drop[0], drop[1], drop[0] - 7 * speed, drop[1] + 40 * speed);
    }
  }

  /** Shaken loose by the leap, still falling when the title arrives. */
  private drawFeathers() {
    const since = this.clock.time - shotStart(TITLE_SHOT - 1);
    this.feathers.forEach((feather, i) => {
      const t = since - noise(i, 4) * 0.9, sway = Math.sin(t * (1.1 + noise(i, 5)) + i);
      const out = 1 - Math.exp(-Math.max(0, t) * 2.4), angle = noise(i, 6) * Math.PI * 2, far = 160 + noise(i, 7) * 520;
      feather.setAlpha(Phaser.Math.Clamp(Math.min(t / 0.3, (6.2 - t) / 1.6), 0, 0.9)).setScale(0.35 + noise(i, 8) * 0.75, (0.35 + noise(i, 8) * 0.75) * (0.55 + 0.45 * Math.abs(sway)));
      feather.setPosition(800 + Math.cos(angle) * far * out + sway * 34, 330 + Math.sin(angle) * far * 0.6 * out + Math.max(0, t) * (34 + noise(i, 9) * 40)).setRotation(sway * 0.7 + i);
    });
  }

  private playCues(shot: number, seconds: number) {
    if (!this.score) return;
    const levels = birdAudio.snapshot();
    this.score.update(shot, { muted: levels.muted, music: levels.musicVolume, sfx: levels.sfxVolume, voice: levels.voiceVolume, ambience: levels.ambienceVolume });
    CUES[shot].forEach(([at], cue) => {
      const id = `${shot}.${cue}`;
      if (seconds < at || this.fired.has(id)) return;
      this.fired.add(id);
      // After a long stall, a late sound is worse than a missing one.
      if (seconds < at + 0.4) this.score!.play(shot, cue);
    });
  }

  private announce(line: string) {
    if (!line || line === this.announced) return;
    this.announced = line;
    announceScreenReader(line);
  }

  /** The real title starts underneath, and the last picture fades off it. */
  private leave(finished = false) {
    if (this.phase === 'leaving') return;
    this.phase = 'leaving';
    safeStorageSet('birdsquad.coldOpen', '1');
    this.score?.stop(finished ? 3 : 0.5);
    birdAudio.setFilm(false);
    [this.skipButton, this.callButton, this.caption].forEach((object) => object.setVisible(false));
    // Presses made during the fade stop here instead of reaching the menu. Only now:
    // before the first drawn frame, Phaser cannot tell this lies below Skip.
    this.backing.setInteractive();
    const menu = this.scene.get('MenuScene'), logo = this.views.find((view) => view.logo)?.logo;
    // The last frame stays up until there is a menu behind it, however long that takes.
    menu.events.once(Phaser.Scenes.Events.CREATE, () => {
      const home = menu.children.getByName('title-logo') as Phaser.GameObjects.Container | null;
      if (logo && home) this.tweens.add({
        targets: logo, duration: 480, ease: 'Sine.easeInOut',
        ...(this.calm ? { alpha: 0 } : { x: home.x - W / 2, y: home.y - H / 2, scale: 1, alpha: 1 }),
      });
      this.tweens.add({
        targets: this.cameras.main, alpha: 0, delay: logo ? 600 : 260, duration: finished ? 700 : 320, ease: 'Sine.easeInOut',
        onComplete: () => this.scene.stop(),
      });
    });
    this.scene.launch('MenuScene');
    this.scene.bringToTop();
  }

  private shutdown() {
    this.score?.stop(0.2);
    document.getElementById('flyway-launch')?.style.removeProperty('opacity');
    this.events.off('clock-advanced', this.step, this);
    this.input.keyboard?.off('keydown', this.onKey, this);
    this.input.gamepad?.off('down', this.onPad, this);
    this.views = [];
    // Full-screen pictures are only worth keeping while the film runs.
    freeTextures(this.textures);
  }
}
