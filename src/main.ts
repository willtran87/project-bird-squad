import './style.css';
import Phaser from 'phaser';
import { routeBlueprints } from './game/runtime-data';
import { generateRouteMap, hashSeed } from './game/route-gen';
import type { RuntimeRouteMap } from './game/types';
import { applyVisualContrastPreference } from './game/visual-accessibility';
import { initializeScreenReaderAccessibility } from './game/screen-reader-accessibility';
import { getMapBalanceProfile } from './game/balance';
import type { AudioMood, RenderPayload, RunSummary } from './game/shared/runtime-types';
import { fastModeState } from './game/shared/preferences';
import { GAME_HEIGHT, GAME_WIDTH } from './game/shared/layout-constants';
import { loadCodexSceneModule, loadProfileSceneModule, registerCodexScene } from './game/shared/lazy-modules';
import { currentMap } from './game/shared/run-session';
import { birdAudio } from './game/shared/bird-audio-director';
import { setSpectacleReady } from './game/shared/spectacle-ready';
import { MenuScene } from './scenes/menu-scene';
import { BootScene } from './scenes/boot-scene';
import { RouteScene } from './scenes/route-scene';
import { BattleSceneLoader, ensureBattleScene } from './scenes/battle-scene-loader';
import { showKwTooltip } from './game/shared/ui-helpers';

export * from './game/shared/runtime-bridge';

declare global {
  interface Window {
    render_game_to_text?: () => string;
    advanceTime?: (ms: number) => void;
    __birdSquadState?: () => RenderPayload;
    __birdSquadGame?: Phaser.Game;
    __birdSquadLastRun?: RunSummary;
    __birdSquadExportRuns?: () => string;
    __birdSquadCurrentMap?: () => RuntimeRouteMap;
    __routeAudit?: readonly [
      typeof routeBlueprints,
      typeof generateRouteMap,
      typeof hashSeed,
      typeof getMapBalanceProfile,
    ];
    __birdSquadEnsureScene?: (sceneKey: string) => Promise<boolean>;
    __birdSquadAudio?: () => {
      muted: boolean;
      mood: AudioMood;
      unlocked: boolean;
      musicVolume?: number;
      sfxVolume?: number;
      voiceVolume?: number;
      ambienceVolume?: number;
      music?: { pattern: string; active: boolean; step: number; pulses: number };
    };
    __birdSquadShowKeywordTooltip?: (sceneKey: string, keyword: string, x: number, y: number) => boolean;
    __birdSquadFastMode?: () => ReturnType<typeof fastModeState>;
  }
}

function shouldPreserveDrawingBufferForCapture() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('capture') === '1' || params.get('preserveDrawingBuffer') === '1' || navigator.webdriver;
}

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO, // prefer WebGL: real texture filtering + mipmaps for crisp art
  title: 'Bird Squad',
  parent: 'game-container',
  backgroundColor: '#08101d',
  // The card art is detailed 1024x1536 illustrations shown small, so we want
  // smooth (LINEAR) minification + mipmaps, NOT nearest-neighbour pixel-art mode.
  pixelArt: false,
  antialias: true,
  roundPixels: false,
  render: {
    // Art and high-resolution text already carry smooth alpha edges. Avoid a
    // multisampled backbuffer on every frame; keep texture antialiasing and
    // trilinear minification above/below for the illustrated assets.
    antialiasGL: false,
    mipmapFilter: 'LINEAR_MIPMAP_LINEAR', // trilinear: sharp, alias-free downscaling
    powerPreference: 'high-performance',
    preserveDrawingBuffer: shouldPreserveDrawingBufferForCapture()
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    min: { width: 320, height: 180 },
    max: { width: 1920, height: 1080 }
  },
  input: {
    keyboard: true,
    mouse: true,
    touch: true,
    gamepad: true
  },
  // BattleScene's ~240 KB lives in its own chunk; the loader holds its slot.
  scene: [BootScene, MenuScene, RouteScene, BattleSceneLoader]
};

// --- Global text crispness -------------------------------------------------
// Phaser bakes each Text object to its own canvas at `resolution`x device
// pixels (default 1). Our UI is authored at 1280x720 then FIT-scaled up to the
// display (~1.5x on a 1080p monitor, ~3x on HiDPI), which softens every glyph.
// Bake text at a higher resolution so it stays sharp after upscaling. Card art
// is unaffected - it downsamples through mipmaps. This one patch raises detail
// for every `this.add.text(...)` in the game.
const TEXT_RESOLUTION = Math.min(4, Math.max(3, Math.ceil((window.devicePixelRatio || 1) * 2)));

const _factoryText = Phaser.GameObjects.GameObjectFactory.prototype.text;

Phaser.GameObjects.GameObjectFactory.prototype.text = function (
  this: Phaser.GameObjects.GameObjectFactory,
  x: number,
  y: number,
  text: string | string[],
  style?: Phaser.Types.GameObjects.Text.TextStyle
) {
  return _factoryText.call(this, x, y, text, { resolution: TEXT_RESOLUTION, ...style });
};

applyVisualContrastPreference();

window.__birdSquadGame = new Phaser.Game(config);
{
  // Device-pixel-ratio backing store, shape batching and the Auto quality
  // step all need the booted WebGL renderer; they load beside boot, not in it.
  const game = window.__birdSquadGame;
  const installRendering = () => {
    import('./game/platform-rendering').then(module => module.installPlatformRendering(game), () => undefined);
  };
  if (game.isRunning) installRendering();
  else game.events.once(Phaser.Core.Events.READY, installRendering);
}
setSpectacleReady(import('./game/spectacle/stage').then((m) => m.installSpectacle(window.__birdSquadGame!), () => undefined));

initializeScreenReaderAccessibility();

window.__birdSquadEnsureScene = async (sceneKey: string) => {
  const game = window.__birdSquadGame;
  if (!game) return false;
  if (sceneKey === 'CodexScene') registerCodexScene(game, await loadCodexSceneModule());
  if (sceneKey === 'ProfileScene') (await loadProfileSceneModule()).registerRuntimeProfileScene(game);
  if (sceneKey === 'BattleScene') return ensureBattleScene(game);
  return Boolean(game.scene.getScene(sceneKey));
};

window.__birdSquadCurrentMap = () => currentMap();

window.__routeAudit = [
  routeBlueprints,
  generateRouteMap,
  hashSeed,
  getMapBalanceProfile,
];

window.__birdSquadAudio = () => birdAudio.snapshot();

window.__birdSquadFastMode = () => fastModeState();

window.__birdSquadShowKeywordTooltip = (sceneKey: string, keyword: string, x: number, y: number) => {
  const scene = window.__birdSquadGame?.scene.getScene(sceneKey);
  if (scene) showKwTooltip(scene, keyword, x, y);
  return !!scene;
};
