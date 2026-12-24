import Phaser from 'phaser';
import { GAME_HEIGHT as H, GAME_WIDTH as W } from '../shared/layout-constants';
import { flightAt, framingAt, lightAt, LOGO, levelAt, panelAt, ringAt, SHOTS, TITLE_SHOT, type Ring, type Shot } from './film';
import plates from './plates.json';

const urls = import.meta.glob('../../../assets/runtime/cold-open/shot-*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const PLACES = plates as unknown as Record<string, readonly [x: number, y: number, width: number, height: number]>;
const PARTS = ['base', 'ledge', 'bird', 'panel0', 'panel1', 'panel2', 'panel3'];
const ADD = Phaser.BlendModes.ADD;
/** Every texture the film owns starts like this, so all of them can be freed. */
const PREFIX = 'cold-open-';
export const GLOW = `${PREFIX}glow`, FOG = `${PREFIX}fog`, VIGNETTE = `${PREFIX}vignette`, FEATHER = `${PREFIX}feather`;
export const PICTURES = Object.keys(PLACES).map((name) => ({ key: PREFIX + name, url: urls[`../../../assets/runtime/cold-open/${name}.webp`] }));

export const freeTextures = (textures: Phaser.Textures.TextureManager) =>
  textures.getTextureKeys().filter((key) => key.startsWith(PREFIX)).forEach((key) => textures.remove(key));

/** Steady pseudo-random numbers, so weather and windows look the same every time. */
export const noise = (a: number, b = 0) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };

/** Small soft pictures drawn once: a glow, a cloud bank, dark corners, a feather. */
export function paintTextures(textures: Phaser.Textures.TextureManager) {
  const paint = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
    if (textures.exists(key)) return;
    const canvas = textures.createCanvas(key, w, h)!;
    draw(canvas.context);
    canvas.refresh();
  };
  const blob = (c: CanvasRenderingContext2D, x: number, y: number, r: number, stops: [number, string][]) => {
    const fill = c.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(([at, color]) => fill.addColorStop(at, color));
    c.fillStyle = fill;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  paint(GLOW, 256, 256, (c) => blob(c, 128, 128, 128, [[0, '#fff'], [0.12, 'rgba(255,255,255,.62)'], [0.4, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,0)']]));
  paint(FOG, 512, 192, (c) => {
    for (let i = 0; i < 70; i += 1) {
      const r = 22 + noise(i, 1) * 56;
      blob(c, r + noise(i, 2) * (512 - 2 * r), 96 + (noise(i, 3) - 0.5) * (192 - 2 * r), r, [[0, 'rgba(255,255,255,.17)'], [1, 'rgba(255,255,255,0)']]);
    }
  });
  paint(VIGNETTE, 320, 180, (c) => {
    c.scale(1, 180 / 320);
    blob(c, 160, 160, 226, [[0.45, 'rgba(3,6,14,0)'], [0.78, 'rgba(3,6,14,.42)'], [1, 'rgba(3,6,14,.86)']]);
  });
  paint(FEATHER, 64, 20, (c) => {
    c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(4, 11); c.quadraticCurveTo(24, -3, 60, 6); c.quadraticCurveTo(34, 21, 4, 11); c.fill();
    c.strokeStyle = 'rgba(120,80,50,.7)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(0, 12); c.quadraticCurveTo(26, 9, 58, 6.5); c.stroke();
  });
}

/** Draws one ring of the call: a bright edge, soft air around it, two echoes behind. */
export function drawRing(lines: Phaser.GameObjects.Graphics, ring: Ring, reach: number, seconds: number, strength = 1) {
  const state = ringAt(ring, reach, seconds);
  if (!state) return;
  const [, x, y, color, squash] = ring;
  for (const [width, alpha, size] of [[40, 0.06, 0.985], [18, 0.12, 0.995], [6, 0.26, 1], [2, 0.95, 1], [2, 0.3, 0.93], [1.5, 0.14, 0.87]]) {
    const radius = state.radius * size;
    lines.lineStyle(width, color, state.alpha * alpha * strength).strokeEllipse(x, y, radius * 2, radius * 2 * squash, 80);
  }
}

interface Cell { image: Phaser.GameObjects.Image; corners: [number, number, number, number] }
interface Part { name: string; box: Phaser.GameObjects.Container; picture: Phaser.GameObjects.Image; light?: Phaser.GameObjects.Image }

/** One shot on stage: its pictures at their own depths, its lights and its rings. */
export class ShotView {
  readonly root: Phaser.GameObjects.Container;
  readonly lines: Phaser.GameObjects.Graphics;
  readonly logo?: Phaser.GameObjects.Container;
  private entry: Shot;
  private parts: Part[] = [];
  private cells: Cell[] = [];
  private corners: [x: number, y: number, late: number][] = [];
  private flares: Phaser.GameObjects.Image[] = [];
  private fog: Phaser.GameObjects.Image[] = [];

  constructor(private scene: Phaser.Scene, stage: Phaser.GameObjects.Container, readonly index: number, private calm: boolean, lean: boolean) {
    this.entry = SHOTS[index];
    this.root = scene.add.container(W / 2, H / 2);
    this.lines = scene.add.graphics({ x: -W / 2, y: -H / 2 }).setBlendMode(ADD);
    stage.add(this.root);
    const prefix = `shot-${String(index + 1).padStart(2, '0')}-`;
    for (const name of PARTS) {
      const place = PLACES[prefix + name];
      if (!place) continue;
      const picture = this.picture(prefix + name), box = scene.add.container(0, 0, [picture]);
      const part: Part = { name, box, picture };
      const light = `${prefix}${name}-light`;
      this.parts.push(part);
      this.root.add(box);
      if (name === 'base') {
        if (PLACES[light]) this.buildCells(light, box);
        this.flares = this.entry.rings.map(([, x, y, color]) => scene.add.image(x - W / 2, y - H / 2, GLOW).setBlendMode(ADD).setTint(color));
        box.add([...this.flares, this.lines]);
        if (!lean) this.fog = [0, 1].map((i) => scene.add.image(0, 0, FOG).setBlendMode(ADD).setTint(0x6f8fd0).setDisplaySize(W * 1.9, H * (0.7 + i * 0.35)));
        this.root.add(this.fog);
      } else if (PLACES[light]) {
        part.light = this.picture(light).setBlendMode(ADD);
        box.add(part.light);
      }
    }
    if (index === TITLE_SHOT) {
      // The title screen's own logo; the scene glides it to its place on the menu.
      this.logo = scene.add.container(0, 200 - H / 2, [
        scene.add.image(-10, -51, 'title-bird').setDisplaySize(284, 136),
        scene.add.image(6, 38, 'title-squad').setDisplaySize(315, 125),
      ]).setAlpha(0);
      this.root.add([scene.add.image(0, 0, 'splash').setDisplaySize(W, H), this.lines, this.logo]);
    }
  }

  private picture(name: string) {
    const [x, y, width, height] = PLACES[name];
    return this.scene.add.image(x - W / 2, y - H / 2, PREFIX + name).setDisplaySize(width, height);
  }

  /** Cuts the city's lights into tiles whose corners brighten on their own, so a
   * ring can switch windows on as it passes. */
  private buildCells(name: string, box: Phaser.GameObjects.Container) {
    const [cx, cy, width, height] = PLACES[name];
    const texture = this.scene.textures.get(PREFIX + name), { width: tw, height: th } = texture.getSourceImage();
    const columns = 20, rows = Math.max(1, Math.round(columns * height / width));
    for (let r = 0; r <= rows; r += 1) for (let c = 0; c <= columns; c += 1) {
      this.corners.push([cx + (c / columns - 0.5) * width, cy + (r / rows - 0.5) * height, noise(c, r) * (this.entry.soft ? 20 : 190)]);
    }
    const at = (c: number, r: number) => r * (columns + 1) + c;
    for (let r = 0; r < rows; r += 1) for (let c = 0; c < columns; c += 1) {
      const [x0, x1] = [c, c + 1].map((n) => Math.round(n * tw / columns)), [y0, y1] = [r, r + 1].map((n) => Math.round(n * th / rows));
      const frame = `${c}.${r}`;
      if (!texture.has(frame)) texture.add(frame, 0, x0, y0, x1 - x0, y1 - y0);
      const image = this.scene.add.image(cx + (x0 / tw - 0.5) * width - W / 2, cy + (y0 / th - 0.5) * height - H / 2, PREFIX + name, frame)
        .setOrigin(0).setScale(width / tw, height / th).setBlendMode(ADD);
      this.cells.push({ image, corners: [at(c, r), at(c + 1, r), at(c, r + 1), at(c + 1, r + 1)] });
    }
    box.add(this.cells.map((cell) => cell.image));
  }

  draw(time: number, alpha: number) {
    const { entry, calm } = this, seconds = calm ? entry.still : time;
    const [scale, x, y] = framingAt(entry, calm ? entry.seconds : seconds), [flyX, flyY] = flightAt(entry, seconds);
    this.root.setAlpha(alpha);
    for (const { name, box, picture, light } of this.parts) {
      if (entry.panels) {
        const { shown, light: level } = panelAt(entry, Number(name.at(-1)), seconds);
        box.setAlpha(shown).setX((shown - 1) * 70);
        light?.setAlpha(level);
        continue;
      }
      const depth = name === 'base' ? 1 : entry.near;
      box.setScale(1 + (scale - 1) * depth).setPosition(x * depth * W / 100, y * depth * H / 100);
      if (name === 'base' && entry.warm) {
        const heat = levelAt(entry.lit, seconds);
        picture.setTint(Phaser.Display.Color.GetColor(255, 255 - 105 * heat, 255 - 150 * heat));
      }
      if (name !== 'bird') continue;
      const beat = Math.sin(seconds * Math.PI * 2 / (entry.fly[0] ? 1.7 : 3.6)) * entry.bob;
      box.setPosition(box.x + flyX, box.y + flyY + (calm ? 0 : beat)).setRotation(entry.tilt * Math.min(1, seconds / 0.22));
      light?.setAlpha(levelAt(entry.lit, seconds));
    }
    // Paintings are taller than the stage: only the rows on screen cost anything.
    const base = this.parts[0]?.box, stageY = (py: number) => H / 2 + (base.y + (py - H / 2) * base.scaleY);
    const colors = this.corners.map(([px, py, late]) => {
      if (Math.abs(stageY(py) - H / 2) > H * 0.6) return 0;
      const [red, green, blue] = lightAt(entry, seconds, px, py, late);
      return Math.round(red * 255) << 16 | Math.round(green * 255) << 8 | Math.round(blue * 255);
    });
    for (const { image, corners } of this.cells) {
      const [a, b, c, d] = corners.map((corner) => colors[corner]);
      const seen = Boolean(a | b | c | d);
      image.setVisible(seen);
      if (seen) image.setTint(a, b, c, d);
    }
    entry.rings.forEach((ring, i) => {
      const since = seconds - ring[0], size = entry.ember ? 300 : 420 + since * 260, burst = since > 0 ? Math.min(1, since / 0.1) * Math.exp(-since * 1.6) : 0;
      // Past the rings, an ember marks where each call came from.
      const ember = since > 0 ? Math.min(1, since / 0.3) * entry.ember : 0;
      this.flares[i]?.setAlpha(Math.max(burst * 0.8, ember)).setDisplaySize(size, size * ring[4]);
    });
    this.fog.forEach((bank, i) => bank.setAlpha(entry.fog * (0.17 + i * 0.1)).setPosition(Math.sin(this.index * 2 + i * 3 + seconds * 0.06) * W * 0.36, H * (0.1 + i * 0.26)));
    this.lines.clear();
    entry.rings.forEach((ring) => drawRing(this.lines, ring, entry.reach, seconds));
    if (this.logo) {
      const p = Phaser.Math.Clamp((seconds - LOGO.at) / LOGO.seconds, 0, 1);
      this.logo.setAlpha(p).setScale(calm ? 1 : 1 + 0.14 * (1 - p) ** 3);
    }
  }

  destroy() { this.root.destroy(); }
}
