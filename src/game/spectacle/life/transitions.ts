import Phaser from 'phaser';
import { clamp01, eachFrame, motion, paced, sceneNow } from './kit';

/**
 * Scene exit transitions: a wing sweeps across and carries the old scene away.
 *
 * Scene changes stay instantaneous. When a scene asks for the next one, the
 * frame it was showing is drawn once into a texture; the new scene starts at
 * once, fully live, and that picture is laid over it and wiped off behind the
 * wing. Nothing waits on the animation and no scene is kept alive for it.
 */

const SNAPSHOT = 'life-exit-snapshot';
const WING = 'life-wing';
const DEPTH = 30000;

interface Style { direction: 1 | -1; tint: number; ms: number }
const GOLD = 0xffd98a, CYAN = 0x8df4ff;
const STYLES: Record<string, Style> = {
  'MenuScene>RouteScene': { direction: 1, tint: GOLD, ms: 560 },
  'MenuScene>BattleScene': { direction: 1, tint: GOLD, ms: 560 },
  'DailyFlightScene>RouteScene': { direction: 1, tint: GOLD, ms: 560 },
  'RouteScene>BattleScene': { direction: 1, tint: CYAN, ms: 480 },
  'BattleScene>RouteScene': { direction: -1, tint: CYAN, ms: 480 },
  'RouteScene>MenuScene': { direction: -1, tint: GOLD, ms: 480 },
  'BattleScene>MenuScene': { direction: -1, tint: GOLD, ms: 480 },
};
/** Entering a new district: slower, gold, and it hands over to the arrival card. */
const DISTRICT: Style = { direction: 1, tint: GOLD, ms: 760 };

let pending: { pair: string; to: string; frame: number; snapshot: boolean } | undefined;
/** True from the start of a game step until its frame has been drawn. */
let stepping = false;
let last: { pair: string; style: string; snapshot: boolean } | undefined;

function wingTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(WING)) return WING;
  const canvas = scene.textures.createCanvas(WING, 560, 1040), ctx = canvas?.getContext();
  if (!canvas || !ctx) return WING;
  let painted = false;
  scene.game.events.emit('paint-wing-veil', ctx, () => { painted = true; });
  if (!painted) {
    const veil = ctx.createLinearGradient(0, 0, 420, 0);
    veil.addColorStop(0, '#050b14');
    veil.addColorStop(0.7, '#081220');
    veil.addColorStop(1, 'rgba(8,18,32,0)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, 420, 1040);
  }
  canvas.refresh();
  return WING;
}

/** Draw the outgoing scene's current frame into a texture. */
function capture(scene: Phaser.Scene) {
  const { textures, renderer } = scene.game;
  // Drawing between frames (a DOM handler, a test calling `scene.start`
  // directly) leaves the WebGL batch in a state the next frame trips over.
  // Those changes get the wing without the outgoing picture.
  if (renderer.type !== Phaser.WEBGL || !stepping) return false;
  try {
    if (textures.exists(SNAPSHOT)) textures.remove(SNAPSHOT);
    const { width, height } = scene.scale.gameSize;
    const texture = textures.addDynamicTexture(SNAPSHOT, width, height);
    if (!texture) return false;
    texture.fill(0x08101d);
    texture.draw(scene.children.list.filter(child => (child as unknown as { visible?: boolean }).visible !== false));
    texture.render();
    return true;
  } catch {
    if (textures.exists(SNAPSHOT)) textures.remove(SNAPSHOT);
    return false;
  }
}

/** Note every scene change as it is requested. Call once per game. */
export function installTransitions(game: Phaser.Game) {
  game.events.on(Phaser.Core.Events.PRE_STEP, () => { stepping = true; });
  game.events.on(Phaser.Core.Events.POST_RENDER, () => { stepping = false; });
  const plugin = Phaser.Scenes.ScenePlugin.prototype as unknown as {
    start: (this: Phaser.Scenes.ScenePlugin, key?: string | Phaser.Scene, data?: object) => Phaser.Scenes.ScenePlugin;
  };
  const start = plugin.start;
  plugin.start = function (key, data) {
    try {
      const from = this.scene, to = typeof key === 'string' ? key : key?.scene?.key ?? '';
      const pair = `${from.scene.key}>${to}`;
      pending = undefined;
      if (STYLES[pair] && motion() !== 'lean' && from.sys.isActive()) {
        pending = { pair, to, frame: from.game.loop.frame, snapshot: capture(from) };
      }
    } catch { pending = undefined; }
    return start.call(this, key, data);
  };
}

/** Play the transition into `scene`, if one was noted. Returns true when a
 * full wing wipe is playing, so the arrival light sweep can stand down. */
export function dressTransition(scene: Phaser.Scene) {
  const noted = pending;
  if (!noted || noted.to !== scene.scene.key) return false;
  pending = undefined;
  // A scene that had to load first arrives after a blank moment. Bringing the
  // old picture back would flash it, so the wing crosses on its own.
  if (scene.game.loop.frame - noted.frame > 4 && scene.textures.exists(SNAPSHOT)) scene.textures.remove(SNAPSHOT);
  const mode = motion();
  const route = scene as unknown as { districtAdvanceNotice?: unknown };
  const district = noted.pair === 'BattleScene>RouteScene' && Boolean(route.districtAdvanceNotice);
  const style = district ? DISTRICT : STYLES[noted.pair];
  const snapshot = noted.snapshot && scene.textures.exists(SNAPSHOT);
  if (mode === 'lean' || (mode === 'reduced' && !snapshot)) return false;
  last = { pair: noted.pair, style: district ? 'district' : 'wing', snapshot };
  const { width, height } = scene.scale.gameSize;
  const duration = paced(mode === 'reduced' ? 180 : style.ms);
  const start = sceneNow(scene);
  // The scenes' own 200 ms fade from black would dim the outgoing picture.
  scene.cameras.main.fadeEffect?.reset();
  let layer: Phaser.GameObjects.Container | undefined;
  let picture: Phaser.GameObjects.Image | undefined;
  let wing: Phaser.GameObjects.Image | undefined;
  let rim: Phaser.GameObjects.Image | undefined;
  let trail: Phaser.GameObjects.Graphics | undefined;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    layer?.destroy();
    if (scene.textures.exists(SNAPSHOT)) scene.textures.remove(SNAPSHOT);
  };
  const build = () => {
    layer = scene.add.container(0, 0).setDepth(DEPTH).setName('spectacle-exit-transition').setData('pair', noted.pair);
    if (snapshot) layer.add(picture = scene.add.image(0, 0, SNAPSHOT).setOrigin(0).setDisplaySize(width, height));
    if (mode !== 'full') return;
    const wH = height * 1.24, wW = 560 * wH / 1040, flip = style.direction < 0;
    wing = scene.add.image(0, height / 2, wingTexture(scene)).setOrigin(flip ? 200 / 560 : 360 / 560, 0.5)
      .setDisplaySize(wW, wH).setFlipX(flip).setTint(style.tint);
    rim = scene.add.image(0, height / 2, WING).setOrigin(wing.originX, 0.5).setDisplaySize(wW, wH)
      .setFlipX(flip).setTint(style.tint).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.38);
    trail = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    layer.add([wing, rim, trail]);
  };
  eachFrame(scene, () => {
    if (done) return;
    const t = (sceneNow(scene) - start) / duration;
    if (t >= 1) { finish(); return; }
    if (!layer?.active) build();
    if (mode !== 'full') { picture?.setAlpha(1 - clamp01(t)); return; }
    const u = clamp01(t), eased = Phaser.Math.Easing.Cubic.InOut(u);
    const reach = width * 0.34, travelled = -reach + (width + reach * 2) * eased;
    const edge = style.direction > 0 ? travelled : width - travelled;
    wing?.setX(edge);
    rim?.setX(edge);
    if (trail) scene.events.emit('wing-trail', trail, edge, style.direction, style.tint, u, height);
    if (!picture) return;
    const seam = Phaser.Math.Clamp(edge - style.direction * 140, 0, width);
    if (style.direction > 0) picture.setCrop(seam, 0, width - seam, height);
    else picture.setCrop(0, 0, seam, height);
  }, finish);
  return mode === 'full';
}

export const lastTransition = () => last;
