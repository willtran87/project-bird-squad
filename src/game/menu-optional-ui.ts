import type Phaser from 'phaser';
import type { MenuScene } from '../scenes/menu-scene';
import { replayFirstFlightGuide, skipFirstFlightGuide } from './first-flight-guide';
import { showDownloadRecovery } from '../update-recovery';
import { pendingOverlay } from './pending-overlay';
import { openColdOpen } from './shared/lazy-modules';
import {
  GAME_WIDTH,
  UI_BOLD,
  UI_FONT,
  birdAudio,
  firstFlightGuideState,
  getLeader,
  isLeaderUnlocked,
  leaderUnlockHints,
  loadCodexSceneModule,
  playUiSound,
  queueUiIconAssets,
  registerCodexScene,
  renderHowToPlayOverlay,
  renderSettingsMenuOverlay,
  menuSettingsUiIconIds,
  setAnimationPacePreference,
  setColorCuePreference,
  setCombatPacePreference,
  setFlashEffectsPreference,
  setGraphicsQualityPreference,
  setMotionPreference,
  setScreenReaderPreference,
  setScreenShakePreference,
  setTextPacePreference,
  setVisualContrastPreference,
} from './shared/runtime-bridge';

/** Decorative portraits load only after opening setup; labels and controls never wait. */
export async function renderSetupLeaderPortraits(scene: MenuScene) {
  const generation = scene.menuGeneration;
  const module = await import('./setup-portraits');
  if (scene.scene.isActive() && scene.menuGeneration === generation && scene.setupOpen) module.renderSetupPortraits(scene);
}

/** Non-blocking saved-flight context; never creates a second entry action. */
export function renderResumeContext(scene: MenuScene, run: {
  leaderId?: string; pendingDistrictPreens?: number; completedRouteNodeIds: string[];
  pendingCombatReward?: { stage: string };
  flyway?: { rooftopPlan?: string };
}, district: { name: string; bossNodeId: string }) {
  scene.children.getByName('title-resume-context')?.destroy();
  const next = run.pendingCombatReward ? 'Rewards ready · fight cleared' : run.pendingDistrictPreens ? 'Free Preen ready'
    : run.completedRouteNodeIds.includes(district.bossNodeId) ? 'District cleared' : 'Reach the boss';
  const plan = ({ shelter: 'Hold & Answer', tempo: 'Chorus Engine', molt: 'Storm Window' } as Record<string, string>)[run.flyway?.rooftopPlan ?? ''];
  scene.add.text(260, 316, `${getLeader(run.leaderId).name}\n${district.name} · ${next}${plan ? `\nYour plan: ${plan}` : ''}`, {
    fontFamily: UI_FONT, fontSize: '20px', color: '#bfcbd0', align: 'center',
    wordWrap: { width: 410 }, lineSpacing: 5,
  }).setResolution(2).setOrigin(0.5, 0).setName('title-resume-context').setVisible(!scene.setupOpen);
  scene.updateMenuTextState();
}

export function openCodex(scene: MenuScene, openCollectionAtlas = false, openCardId?: string) {
  if (scene.codexOpening) return;
  scene.codexOpening = true;
  const game = scene.game;
  pendingOverlay(scene, object => {
    if ('setDepth' in object && typeof object.setDepth === 'function') object.setDepth(120);
  }, loadCodexSceneModule,
    module => {
      registerCodexScene(game, module);
      game.scene.getScene('MenuScene').scene.start('CodexScene', { openCollectionAtlas, openCardId });
    }, () => {
      scene.codexOpening = false;
      scene.updateMenuTextState();
    });
}

export function openSettingsOverlay(scene: MenuScene, queueAssets = true) {
  if (scene.settingsOverlay) return;
  scene.hideLeaderTooltip();
  if (scene.helpOverlay) scene.closeHelpOverlay();
  if (queueAssets) {
    queueUiIconAssets(scene, menuSettingsUiIconIds, 'Title Settings UI', () => {
      if (scene.scene.isActive() && scene.settingsOverlay?.active
        && !scene.settingsOverlay.list.some((child) => child.name === 'pending-overlay')) refreshSettingsOverlay(scene, false);
    });
  }
  const overlay = scene.add.container(0, 0).setDepth(80);
  scene.settingsOverlay = overlay;
  scene.menuFocusRing?.setVisible(false);
  const update = <T>(set: (value: T) => void) => (value: T) => { set(value); refreshSettingsOverlay(scene); };
  const volume = (channel: 'Music' | 'Sfx' | 'Voice' | 'Ambience') => update((value: number) => birdAudio[`set${channel}Volume`](value));
  const particles = <T>(set: (value: T) => void) => update((value: T) => { set(value); scene.syncHomeParticles(); });
  renderSettingsMenuOverlay(scene, (obj) => overlay.add(obj), {
    title: 'Settings',
    subtitle: 'Title controls',
    onClose: () => scene.closeSettingsOverlay(),
    onToggleAudio: () => scene.updateMenuTextState(),
    onSetMusicVolume: volume('Music'),
    onSetSfxVolume: volume('Sfx'),
    onSetVoiceVolume: volume('Voice'),
    onSetAmbienceVolume: volume('Ambience'),
    onSetMotionPreference: particles(setMotionPreference),
    onSetVisualContrastPreference: update(setVisualContrastPreference),
    onSetColorCuePreference: update(setColorCuePreference),
    onSetScreenShakePreference: update(setScreenShakePreference),
    onSetFlashEffectsPreference: update(setFlashEffectsPreference),
    onSetGraphicsQualityPreference: particles(setGraphicsQualityPreference),
    onSetCombatPacePreference: update(setCombatPacePreference),
    onSetAnimationPacePreference: update((value: Parameters<typeof setAnimationPacePreference>[1]) => setAnimationPacePreference(scene, value)),
    onSetTextPacePreference: update(setTextPacePreference),
    onSetFastModePreference: update(() => undefined),
    onSetRumblePreference: update(() => undefined),
    onSetScreenReaderPreference: update(setScreenReaderPreference),
    onToggleFullscreen: () => scene.scale.toggleFullscreen(),
    onReplayColdOpen: () => openColdOpen(scene, true),
  });
  scene.updateMenuTextState();
}

export function openHelpOverlay(scene: MenuScene, _queueAssets = true, initialFocus = 0, page?: 'loop' | 'terms') {
  if (scene.helpOverlay) return;
  scene.hideLeaderTooltip();
  if (scene.settingsOverlay) scene.closeSettingsOverlay();
  // The loop page has no image controls. A decorative download must not
  // rebuild its pending/error panel or steal the player's focused action.
  const overlay = scene.add.container(0, 0).setDepth(80).setData('page', page);
  scene.helpOverlay = overlay;
  scene.menuFocusRing?.setVisible(false);
  renderHowToPlayOverlay(scene, (obj) => overlay.add(obj), {
    initialFocus,
    page,
    onPage: (next) => {
      overlay.setData('page', next);
      playUiSound('confirm');
      scene.time.delayedCall(16, () => refreshHelpOverlay(scene, overlay));
    },
    // Key-term icons are fetched only when that page opens; text never waits.
    onMissingIcons: (ids) => queueUiIconAssets(scene, ids, 'Guide icons', () => refreshHelpOverlay(scene, overlay)),
    onClose: () => scene.closeHelpOverlay(),
    guide: firstFlightGuideState(),
    onGuideAction: () => toggleFirstFlightGuide(scene),
    onPractice: () => {
      if (overlay.getData('practiceFailed')) { showDownloadRecovery(); return; }
      if (overlay.getData('practiceLoading')) return;
      overlay.setData('practiceLoading', true);
      const control = overlay.list.find((child) => child.getData('label') === 'Practice lessons');
      control?.setData('statusLabel', 'Opening lessons…').setData('status', 'loading');
      const failed = () => {
        if (!overlay.active) return;
        overlay.setData('practiceFailed', true);
        const text = 'Lessons are unavailable. Close to keep playing, or review recovery options before reloading.';
        overlay.setData('topic', text);
        const status = overlay.list.find((child) => child.name === 'guide-download-status') as Phaser.GameObjects.Text | undefined;
        status?.setText(text);
        control?.setData('statusLabel', 'Recovery options').setData('status', 'error');
        scene.updateMenuTextState();
      };
      const timeout = setTimeout(failed, 8000);
      overlay.once('destroy', () => clearTimeout(timeout));
      void import('./practice-lessons').then(module => {
        clearTimeout(timeout);
        if (scene.scene.isActive() && scene.helpOverlay === overlay) module.openPracticeLessons(scene);
      }).catch(() => {
        clearTimeout(timeout);
        if (!overlay.active) return;
        overlay.setData('practiceLoading', false);
        failed();
        playUiSound('locked');
        scene.updateMenuTextState();
      });
    },
  });
  scene.updateMenuTextState();
}

function refreshHelpOverlay(scene: MenuScene, overlay: Phaser.GameObjects.Container | undefined) {
  if (!overlay || !scene.scene.isActive() || scene.helpOverlay !== overlay || !overlay.active) return;
  const page = overlay.getData('page') as 'loop' | 'terms' | undefined;
  const focusData = overlay.list.find((child) => child.name === 'how-to-play-actions')?.getData('actionFocus') as { index?: number } | undefined;
  const index = focusData?.index ?? 0;
  scene.closeHelpOverlay();
  openHelpOverlay(scene, false, index, page);
}

function refreshSettingsOverlay(scene: MenuScene, queueAssets = true) {
  const overlay = scene.settingsOverlay;
  scene.time.delayedCall(16, () => {
    if (!scene.scene.isActive() || !overlay?.active || scene.settingsOverlay !== overlay) return;
    scene.closeSettingsOverlay();
    openSettingsOverlay(scene, queueAssets);
  });
}

export function toggleFirstFlightGuide(scene: MenuScene) {
  const overlay = scene.helpOverlay;
  const guide = firstFlightGuideState();
  if (guide.enabled && !guide.completed) skipFirstFlightGuide();
  else replayFirstFlightGuide();
  playUiSound('confirm');
  scene.time.delayedCall(16, () => {
    refreshHelpOverlay(scene, overlay);
  });
}

export function showLeaderTooltip(scene: MenuScene, id: string, _anchorX: number) {
  if (scene.settingsOverlay || scene.helpOverlay || !scene.setupOpen) return;
  scene.hideLeaderTooltip();
  const leader = getLeader(id);
  const unlocked = isLeaderUnlocked(scene.menuAccount, leader.id);
  const tooltip = scene.add.container(GAME_WIDTH / 2, 355).setDepth(100);
  const style = { fontFamily: UI_FONT, fontSize: '21px', align: 'center', wordWrap: { width: 1080 } };
  const title = scene.add.text(0, -21, unlocked
    ? `${leader.name} - ${leader.suit} / ${leader.bird}`
    : `${leader.name} - Locked`, {
    ...style,
    fontStyle: UI_BOLD,
    color: unlocked ? '#dfc18b' : '#a4b6c2',
  }).setResolution(2).setOrigin(0.5).setName('title-leader-description-title');
  const body = scene.add.text(0, 0, unlocked
    ? `${leader.blurb} Signature: ${leader.signatureName} - ${leader.signatureText}`
    : leaderUnlockHints[leader.id] ?? 'Locked', {
    ...style,
    color: unlocked ? '#c5d1d8' : '#a4b6c2',
  }).setResolution(2).setOrigin(0.5, 0).setName('title-leader-description-body');
  body.setLineSpacing(2);
  tooltip.add([title, body]);
  scene.leaderTooltip = tooltip;
  scene.updateMenuTextState();
}
