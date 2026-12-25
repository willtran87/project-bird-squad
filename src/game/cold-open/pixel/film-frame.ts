import { LOGO, ringAt, SHOTS, TITLE_SHOT } from '../film';
import { B8, Frame, ink, PH, PW } from './frame';
import { looseFeathers } from './dawn';
import { SCENES } from './scenes';
import { CORNERS, type Moment, Props, type Scene } from './stage';

/** Draws any moment of the film. Scenes are built in small steps ahead of
 * time; one that is not ready when it is needed is finished on the spot. */
export class PixelFilm {
  readonly frame = new Frame();
  private readonly spare = new Uint32Array(PW * PH);
  private readonly props = new Props();
  private readonly scenes = new Map<number, { scene: Scene; next: number }>();

  /** Builds from shot `from` on, at least one step and then up to `budget`
   * milliseconds. True when nothing is left. */
  prepare(from: number, budget: number, ahead = TITLE_SHOT) {
    const start = performance.now();
    for (let shot = from; shot < Math.min(TITLE_SHOT, from + ahead); shot += 1) {
      const entry = this.entry(shot);
      while (entry.next < entry.scene.steps.length) {
        entry.scene.steps[entry.next]();
        entry.next += 1;
        if (performance.now() - start >= budget) return false;
      }
    }
    return true;
  }

  private entry(shot: number) {
    let entry = this.scenes.get(shot);
    if (!entry) this.scenes.set(shot, entry = { scene: SCENES[SHOTS[shot].id](this.props), next: 0 });
    return entry;
  }

  private paint(shot: number, playing: Moment) {
    // Reduced motion shows each shot as the one picture that stands for it.
    const { still } = SHOTS[shot], moment = playing.calm ? { ...playing, t: still, live: still } : playing;
    this.prepare(shot, Infinity, 1);
    const { scene } = this.entry(shot);
    scene.draw(this.frame, moment);
    this.frame.bloom(moment.lean ? 0 : 1);
    if (!scene.bare) this.frame.vignette(CORNERS);
  }

  /** `mix` is how far the dissolve from the shot before has come. */
  draw(shot: number, mix: number, moment: Moment) {
    const { frame, spare } = this;
    for (const old of this.scenes.keys()) if (old < shot - 1) this.scenes.delete(old);
    if (shot === TITLE_SHOT) return this.title(mix, moment);
    if (mix < 1 && shot > 0) {
      this.paint(shot - 1, { ...moment, t: SHOTS[shot - 1].seconds + moment.t });
      spare.set(frame.px);
    } else if (mix < 1) spare.fill(CORNERS);
    this.paint(shot, moment);
    if (mix < 1) frame.dissolve(spare, mix);
    return frame.px;
  }

  /** The dawn breaks up into pixels and the real title shows through. */
  private title(mix: number, moment: Moment) {
    const { frame } = this, last = TITLE_SHOT - 1;
    if (mix < 1) this.paint(last, { ...moment, t: SHOTS[last].seconds + moment.t }); else frame.px.fill(0);
    if (mix < 1) for (let i = 0; i < frame.px.length; i += 1) if (B8[(i / PW & 7) << 3 | i % PW & 7] < mix) frame.px[i] = 0;
    if (moment.calm) return frame.px;
    const ring = SHOTS[TITLE_SHOT].rings[0], state = ringAt(ring, SHOTS[TITLE_SHOT].reach, moment.t), [, x, y, color, squash] = ring;
    if (state) for (let i = 0, n = Math.ceil(state.radius * 7); i < n; i += 1) {
      const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a) * squash;
      for (const [inset, k] of [[0, 1], [1, 1], [4, 0.6], [8, 0.4], [13, 0.25], [20, 0.14]]) {
        const px = Math.round(x + c * (state.radius - inset)), py = Math.round(y + s * (state.radius - inset));
        if (px >= 0 && py >= 0 && px < PW && py < PH && B8[(py & 7) << 3 | px & 7] < state.alpha * k * 1.2) frame.px[py * PW + px] = ink(inset < 2 ? 0xfff0c0 : color);
      }
    }
    if (mix >= 1 || moment.t > LOGO.at) looseFeathers(frame, SHOTS[last].seconds + moment.t - 0.25);
    return frame.px;
  }
}

export interface Order { shot: number; mix: number; moment: Moment; pixels?: ArrayBuffer }
/** A finished picture, or, without pixels, word that every scene is built. */
export interface Print { shot: number; pixels?: ArrayBuffer }

/** Takes orders for pictures and builds the scenes to come in between. */
export function openDesk(reply: (print: Print, transfer: Transferable[]) => void) {
  const film = new PixelFilm();
  let latest = 0, waiting = false, built = false;
  const rest = () => {
    if (waiting || built) return;
    waiting = true;
    setTimeout(() => {
      waiting = false;
      built = film.prepare(latest, 0);
      if (built) reply({ shot: latest }, []); else rest();
    });
  };
  return ({ shot, mix, moment, pixels = new ArrayBuffer(PW * PH * 4) }: Order) => {
    latest = shot;
    new Uint32Array(pixels).set(film.draw(shot, mix, moment));
    reply({ shot, pixels }, [pixels]);
    rest();
  };
}
