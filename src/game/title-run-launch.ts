import { setTextureFilter } from './texture-filter';
import Phaser from 'phaser';
import { prefersLeanEffects } from './graphics-quality';
import { safeStorageSet } from './safe-storage';
import {
  GAME_HEIGHT,
  GAME_WIDTH,
  SHARED_ROUTE_SEED,
  UI_FIELD,
  birdAudio,
  createInitialRunState,
  loadActiveRun,
  motionState,
  playUiSound,
} from './shared/runtime-bridge';
import { loadAccount } from './meta';
import { getLeader } from './leaders';
import { controlBindingLabel } from './input-bindings';
import { announceScreenReader } from './screen-reader-accessibility';
import type { MenuScene } from '../scenes/menu-scene';

const TITLE_RUN_LAUNCH_DELAY_MS = 220;

export function startRunAnimated(
  scene: MenuScene,
  resume: boolean,
  confirmAlreadyPlayed = false,
  x = 780,
  y = 642,
  w = 286,
) {
  if (!resume && presentLeaderChoice(scene)) return;
  const saved = resume ? loadActiveRun() : undefined;
  if (resume && !saved) {
    startRunAnimated(scene, false, confirmAlreadyPlayed, x, y, w);
    return;
  }
  if (!confirmAlreadyPlayed) playUiSound('confirm');
  birdAudio.play('route', 0.76);
  if (!saved) safeStorageSet('birdsquad.activeSleeve', '');
  const runState = saved ?? createInitialRunState(
    scene.selectedLeaderId,
    scene.selectedDifficulty,
    scene.selectedRunMode,
    SHARED_ROUTE_SEED,
  );
  titleRunLaunchFx(scene, x, y, w);
  scene.time.delayedCall(motionState().reduced ? 0 : TITLE_RUN_LAUNCH_DELAY_MS, () => {
    scene.titleRunLaunchPending = false;
    if (!scene.scene.isActive()) return;
    scene.storageRecoveryNotice = undefined;
    scene.enterRoute(runState);
  });
}

/** New players must meet Leaders before flying, and anyone with more than one
 * unlocked should pick deliberately. A new run first opens the leader choice
 * (once per title visit) with Start Run focused, so a second Enter or click
 * flies with the selected Leader. */
function presentLeaderChoice(scene: MenuScene) {
  const account = scene.menuAccount ?? loadAccount();
  // A shared-route link ("Fly Shared Route") is already a configured flight.
  if (SHARED_ROUTE_SEED || scene.setupOpen || scene.leaderChoicePresented
    || (account.runs > 0 && account.unlockedLeaders.length < 2)) return false;
  scene.titleRunLaunchPending = false;
  scene.leaderChoicePresented = true;
  scene.setSetupOpen(true);
  // With a saved run, the new-run command is the secondary one.
  scene.menuFocus = scene.menuHasSavedRun ? 'secondaryRun' : 'primaryRun';
  scene.updateMenuFocusRing();
  scene.updateMenuTextState();
  announceScreenReader(`Choose your leader. ${getLeader(scene.selectedLeaderId).name} is selected. ${controlBindingLabel('confirm')} or Start Run flies.`);
  return true;
}

function titleRunLaunchFx(scene: MenuScene, x: number, y: number, w: number) {
  scene.titleRunLaunchFlourishBursts += 1;
  const reduced = motionState().reduced;
  const leanEffects = prefersLeanEffects();
  const texture = 'title-run-launch-flourish';
  const group = scene.add.container(0, 0).setDepth(160).setName('title-run-launch-flourish');
  const blocker = scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x020409, 0.001)
    .setInteractive({ useHandCursor: false })
    .setName('title-run-launch-flourish-blocker');
  const plate = scene.add.ellipse(x, y, w + 156, 72, UI_FIELD.cyan, 0.14)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setName('title-run-launch-flourish');
  group.add([blocker, plate]);

  if (scene.textures.exists(texture)) {
    setTextureFilter(scene.textures.get(texture), Phaser.Textures.FilterMode.LINEAR);
    const displayW = Math.max(436, w + 216);
    const glow = scene.add.image(x, y - 2, texture)
      .setDisplaySize(displayW + 48, 154)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(reduced ? 0.2 : 0.42)
      .setName('title-run-launch-flourish');
    const flourish = scene.add.image(x - (reduced ? 0 : 22), y - 2, texture)
      .setDisplaySize(displayW, 140)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(reduced ? 0.62 : 0.88)
      .setName('title-run-launch-flourish');
    group.add([glow, flourish]);
    if (!reduced) {
      scene.tweens.add({
        targets: flourish,
        x: x + 28,
        scaleX: '+=0.12',
        scaleY: '+=0.05',
        alpha: { value: 0, duration: 110, delay: 110 },
        duration: TITLE_RUN_LAUNCH_DELAY_MS,
        ease: 'Cubic.easeOut',
      });
      scene.tweens.add({
        targets: glow,
        scaleX: '+=0.08',
        scaleY: '+=0.06',
        alpha: { value: 0, duration: 115, delay: 105 },
        duration: TITLE_RUN_LAUNCH_DELAY_MS,
        ease: 'Cubic.easeOut',
      });
    }
  } else {
    group.add(scene.add.triangle(x, y, -44, -20, -44, 20, 76, 0, UI_FIELD.cyan, 0.68)
      .setStrokeStyle(2, UI_FIELD.brass, 0.82)
      .setName('title-run-launch-flourish'));
  }

  let choreographed = false;
  scene.events.emit('title-launch-choreo', group, x, y, w, TITLE_RUN_LAUNCH_DELAY_MS, reduced, leanEffects, () => {
    choreographed = true;
  });
  if (!choreographed) {
    const ring = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setName('title-run-launch-flourish');
    ring.lineStyle(2, UI_FIELD.brass, 0.82).strokeRoundedRect(x - w / 2 - 4, y - 26, w + 8, 52, 10);
    group.add(ring);
  }

  if (!reduced) {
    scene.tweens.add({
      targets: plate,
      alpha: { value: 0, duration: 115, delay: 105 },
      scaleX: '+=0.08',
      duration: TITLE_RUN_LAUNCH_DELAY_MS,
      ease: 'Cubic.easeOut',
      onComplete: () => group.destroy(true),
    });
  }
  scene.updateMenuTextState();
}
