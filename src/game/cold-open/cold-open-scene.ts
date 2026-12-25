import Phaser from 'phaser';
import { prefersLeanEffects } from '../graphics-quality';
import { bindControlActions, controlActionForCode } from '../input-bindings';
import { advanceGameTime } from '../scene-runtime';
import { announceScreenReader } from '../screen-reader-accessibility';
import { birdAudio } from '../shared/bird-audio-director';
import { GAME_HEIGHT as H, GAME_WIDTH as W } from '../shared/layout-constants';
import { currentFlashEffectsState, prefersReducedMotion } from '../shared/preferences';
import { UI_DISPLAY_FONT, UI_FONT } from '../theme';
import { BAR, barsAt, FilmClock, LOGO, SHOTS, TITLE_SHOT } from './film';
import { Painter } from './painter';
import { PH, PW } from './pixel/frame';
import { CUES, FilmScore } from './score';

const KEY = 'ColdOpenScene', SHEET = 'cold-open-sheet';

/** The picture for one moment, and how the player likes to see it. */
const order = (shot: number, seconds: number, mix: number, live: number) => ({
  shot, mix, moment: { t: seconds, live, lean: prefersLeanEffects(), flash: !currentFlashEffectsState().reduced, calm: prefersReducedMotion() },
});

/** Draws the first picture, then plays the film over `from`. Resolves false,
 * changing nothing, when it cannot be drawn or the player has already moved on. */
export async function playColdOpen(from: Phaser.Scene, replay = false): Promise<boolean> {
  const painter = await Painter.open(order(0, 0, replay ? 0 : 1, 0), replay);
  if (!from.scene.isActive()) {
    painter.close();
    return false;
  }
  if (!from.scene.get(KEY)) from.scene.add(KEY, ColdOpenScene, false);
  from.scene.start(KEY, { replay, painter });
  return true;
}

export class ColdOpenScene extends Phaser.Scene {
  private clock = new FilmClock();
  private phase: 'gate' | 'playing' | 'leaving' = 'gate';
  private painter!: Painter;
  private replay = false;
  private live = 0;
  private after = 0;
  private asked = { at: 0, what: '' };
  private drawn = -1;
  private fired = new Set<string>();
  private score?: FilmScore;
  private calm = false;
  private lastNow = 0;
  private backing!: Phaser.GameObjects.Rectangle;
  private sheet!: Phaser.Textures.CanvasTexture;
  private splash!: Phaser.GameObjects.Image;
  private logo!: Phaser.GameObjects.Container;
  private bars: Phaser.GameObjects.Rectangle[] = [];
  private gate!: Phaser.GameObjects.Container;
  private skipButton!: Phaser.GameObjects.Container;

  constructor() { super(KEY); }

  create({ replay = false, painter }: { replay?: boolean; painter: Painter }) {
    this.clock = new FilmClock();
    this.phase = 'gate';
    this.painter = painter;
    this.replay = replay;
    this.live = this.after = 0;
    this.asked = { at: 0, what: '' };
    this.drawn = -1;
    this.fired.clear();
    this.score = undefined;
    this.lastNow = this.time.now;
    this.calm = prefersReducedMotion();
    birdAudio.setFilm(true);

    this.backing = this.add.rectangle(W / 2, H / 2, W, H, 0x04070d);
    // The title's own painting waits under the last picture, which breaks up over it.
    this.splash = this.add.image(W / 2, H / 2, 'splash').setDisplaySize(W, H).setVisible(false);
    this.sheet = this.textures.createCanvas(SHEET, PW, PH)!;
    this.sheet.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.painter.show(this.sheet.context);
    this.sheet.refresh();
    this.add.image(W / 2, H / 2, SHEET).setDisplaySize(W, H).setName('cold-open-picture');
    this.logo = this.add.container(W / 2, 200, [
      this.add.image(-10, -51, 'title-bird').setDisplaySize(284, 136),
      this.add.image(6, 38, 'title-squad').setDisplaySize(315, 125),
    ]).setAlpha(0);
    this.bars = [0, 1].map((edge) => this.add.rectangle(W / 2, edge * H, W, BAR, 0x04070d).setOrigin(0.5, edge).setScale(1, 0));
    this.buildGate();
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
      mode: 'coldOpen', scene: KEY, phase: this.phase, shot: SHOTS[this.clock.shot].id,
      time: Number(this.clock.time.toFixed(2)), reducedMotion: this.calm,
      picture: SHOTS[this.drawn]?.id,
    });

    const shell = document.getElementById('boot-shell');
    shell?.classList.add('boot-shell-done');
    window.setTimeout(() => shell?.remove(), 240);
    // Opened from Settings, the press that asked for it has already unlocked sound.
    if (replay) this.begin();
    else announceScreenReader('Bird Squad opening film. Press Enter to play, or Escape to skip.');
  }

  update() {
    // The film plays on every visit, so a fault in it must never keep anyone from the game.
    try { this.step(); } catch (error) { console.error(error); this.leave(); }
  }

  private buildGate() {
    const label = this.add.text(W / 2, H / 2 + 6, birdAudio.isMuted() ? 'Press to begin' : 'Press to listen', {
      fontFamily: UI_DISPLAY_FONT, fontSize: '44px', color: '#fff3d6', stroke: '#04070d', strokeThickness: 8,
    }).setOrigin(0.5).setName('cold-open-gate');
    if (!this.calm) this.tweens.add({ targets: label, alpha: 0.6, duration: 1500, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 });
    // The film's first picture is already there, waiting in the dark.
    this.gate = this.add.container(0, 0, [this.add.rectangle(W / 2, H / 2, W, H, 0x04070d, 0.42), label]);
  }

  private buildSkip() {
    const plate = this.add.graphics().fillStyle(0x0b1524, 0.82).fillRoundedRect(-60, -23, 120, 46, 8)
      .lineStyle(2, 0xc9b079, 0.8).strokeRoundedRect(-60, -23, 120, 46, 8);
    const label = this.add.text(0, 0, 'Skip', { fontFamily: UI_FONT, fontSize: '24px', color: '#fff3d6' }).setOrigin(0.5);
    // The target is thumb-sized on a phone; the button drawn inside it is not.
    this.skipButton = this.add.container(W - 92, H - BAR / 2, [plate, label]).setSize(176, 96).setAlpha(0.85).setName('cold-open-skip')
      .setInteractive({ useHandCursor: true });
    this.skipButton.on('pointerover', () => this.skipButton.setAlpha(1)).on('pointerout', () => this.skipButton.setAlpha(0.85));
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

  /** The first press starts the film; browsers allow no sound before it. */
  private press() {
    if (this.phase === 'gate') this.begin();
  }

  private begin() {
    this.phase = 'playing';
    this.tweens.add({ targets: this.gate, alpha: 0, duration: this.calm ? 1 : 900, onComplete: () => this.gate.destroy() });
    const audio = birdAudio.filmOutput();
    if (audio) this.score = new FilmScore(audio.context, audio.output);
  }

  private step() {
    const now = this.time.now;
    const dt = Phaser.Math.Clamp((now - this.lastNow) / 1000, 0, 0.1);
    this.lastNow = now;
    if (this.phase === 'playing') this.clock.advance(dt);
    this.paint(dt);
    // This menu button is HTML, so it sits above the canvas and needs its own fade.
    if (this.phase === 'leaving') document.getElementById('flyway-launch')?.style.setProperty('opacity', String(1 - this.cameras.main.alpha));
    if (this.phase !== 'playing') return;
    const { shot, seconds } = this.clock;
    const bars = barsAt(this.clock.time);
    this.bars.forEach((bar) => bar.setScale(1, bars));
    if (shot === TITLE_SHOT) {
      const p = Phaser.Math.Clamp((seconds - LOGO.at) / LOGO.seconds, 0, 1);
      this.splash.setVisible(true);
      this.logo.setAlpha(p).setScale(this.calm ? 1 : 1 + 0.14 * (1 - p) ** 3);
    }
    this.playCues(shot, seconds);
    if (this.clock.done) this.leave(true);
  }

  /** Shows the picture that is ready and asks for the next one. */
  private paint(dt: number) {
    const drawn = this.painter.show(this.sheet.context);
    if (drawn !== undefined) { this.sheet.refresh(); this.drawn = drawn; }
    if (!this.calm) this.live += dt;
    if (this.phase === 'leaving') this.after += dt;
    if (this.painter.busy || this.lastNow - this.asked.at < (prefersLeanEffects() ? 48 : 30)) return;
    const { shot } = this.clock, seconds = this.clock.seconds + this.after;
    const softest = shot === TITLE_SHOT - 1 && currentFlashEffectsState().reduced ? 1 : this.calm ? 0.6 : 0;
    // The first picture is on screen before the film begins, unless it began from Settings.
    const dissolve = shot || this.replay ? Math.max(SHOTS[shot].dissolve, softest) : 0;
    const mix = dissolve ? Math.min(1, seconds / dissolve) : 1, what = `${shot} ${mix}`;
    if (this.calm && what === this.asked.what) return;
    this.asked = { at: this.lastNow, what };
    this.painter.ask(order(shot, seconds, mix, this.live));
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

  /** The real title starts underneath, and the last picture fades off it. */
  private leave(finished = false) {
    if (this.phase === 'leaving') return;
    this.phase = 'leaving';
    this.score?.stop(finished ? 3 : 0.5);
    birdAudio.setFilm(false);
    this.skipButton.setVisible(false);
    // Presses made during the fade stop here instead of reaching the menu. Only now:
    // before the first drawn frame, Phaser cannot tell this lies below Skip.
    this.backing.setInteractive();
    const menu = this.scene.get('MenuScene'), logo = this.clock.shot === TITLE_SHOT ? this.logo : undefined;
    // The last frame stays up until there is a menu behind it, however long that takes.
    menu.events.once(Phaser.Scenes.Events.CREATE, () => {
      const home = menu.children.getByName('title-logo') as Phaser.GameObjects.Container | null;
      if (logo && home) this.tweens.add({
        targets: logo, duration: 480, ease: 'Sine.easeInOut',
        ...(this.calm ? { alpha: 0 } : { x: home.x, y: home.y, scale: 1, alpha: 1 }),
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
    this.painter.close();
    this.textures.remove(SHEET);
  }
}
