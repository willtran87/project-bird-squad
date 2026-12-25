import { setTextureFilter } from './texture-filter';
import { UI_DISPLAY_FONT as TOKEN_DISPLAY_FONT } from './ui-tokens';
import Phaser from 'phaser';
import { recoveryOwnsInput } from './recovery-input';
import { quietButton } from './quiet-ui';
import { panel } from './ui-panel';
import { memoryStorageSessionActive, storageWriteResults } from './safe-storage';
import {
  CONTROL_BINDING_DEFINITIONS,
  controlActionLabel,
  controlBindingLabel,
  controlBindingsAreDefault,
  controlCaptureRegistryKey,
  controlCodeLabel,
  controlPanelFocusRegistryKey,
  controlPanelPageRegistryKey,
  controlPanelRegistryKey,
  isBindableControlCode,
  matchesControlAction,
  resetControlBindings,
  setControlBinding,
  settingsOverlayInputRegistryKey,
  type ControlAction,
  type ControlBindingPage,
} from './input-bindings';
import type { GraphicsQualityPreference, GraphicsQualityState } from './graphics-quality';
import type {
  ColorCuePreference,
  ColorCueState,
  FlashEffectsPreference,
  FlashEffectsState,
  ScreenShakePreference,
  ScreenShakeState,
  VisualContrastPreference,
  VisualContrastState,
} from './visual-accessibility';
import type { ScreenReaderPreference, ScreenReaderState } from './screen-reader-accessibility';
import { MIN_SUPPORTED_TOUCH_TARGET, UI_FONT, UI_BOLD, UI_TYPE, MENU_UI } from './theme';
const { gold: UI_GOLD, cyan: UI_CYAN, soft: UI_SOFT, field: UI_FIELD } = MENU_UI;
import { bindActionFocus } from './action-focus';
import type { UiIconId } from '../art-assets';
import { overlayAmbience, overlayEntrance } from './spectacle/life/overlay-fx';
import { birdAudio } from './shared/bird-audio-director';
import { fastModePreference, rumbleState, setFastModePreference, setRumblePreference } from './shared/preferences';
import { pulseHaptic } from './haptics';

// Dim and soften: a slate wash mutes the scene's colour as well as its light.
// A real blur is a full-screen shader pass; like bloom and grain it would have
// to be gated off the software renderers WebKit and CI use, and this scene
// draws its overlays into the same list as the scene, so there is nothing to
// blur separately. Not built.
const SCRIM = 0x0a121c, SCRIM_ALPHA = 0.84;

const GAME_WIDTH = 1280;
const GAME_HEIGHT = 720;

const storageWriteFailed = (key: string) => !memoryStorageSessionActive() && storageWriteResults.get(key) === false;

type UiAdd = (object: Phaser.GameObjects.GameObject) => void;
type MotionPreference = 'full' | 'system' | 'reduced';
type CombatPace = 'cinematic' | 'standard' | 'snappy';
type AnimationPace = 'relaxed' | 'standard' | 'fast';
type TextPace = 'relaxed' | 'standard' | 'fast';
type SettingsRowKind = 'coldOpen' | 'toggle' | 'slider' | 'motion' | 'contrast' | 'graphics' | 'pace' | 'animationPace' | 'textPace' | 'controls' | 'screenReader' | 'colorCues' | 'screenShake' | 'flashEffects' | 'fastMode' | 'rumble';
type FieldFrame = {
  cx: number;
  cy: number;
  w: number;
  h: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
};
type FrameOptions = { alpha?: number; tint?: number };

export interface SettingsOverlayOptions {
  title: string;
  subtitle: string;
  onClose: () => void;
  onToggleAudio: () => void;
  onSetMusicVolume: (value: number) => void;
  onSetSfxVolume: (value: number) => void;
  onSetVoiceVolume: (value: number) => void;
  onSetAmbienceVolume: (value: number) => void;
  onSetMotionPreference: (value: MotionPreference) => void;
  onSetVisualContrastPreference: (value: VisualContrastPreference) => void;
  onSetColorCuePreference: (value: ColorCuePreference) => void;
  onSetScreenShakePreference: (value: ScreenShakePreference) => void;
  onSetFlashEffectsPreference: (value: FlashEffectsPreference) => void;
  onSetGraphicsQualityPreference: (value: GraphicsQualityPreference) => void;
  onSetCombatPacePreference: (value: CombatPace) => void;
  onSetAnimationPacePreference: (value: AnimationPace) => void;
  onSetTextPacePreference: (value: TextPace) => void;
  /** Both re-render the overlay; the preference itself is stored here. */
  onSetFastModePreference?: (value: 'off' | 'on') => void;
  onSetRumblePreference?: (value: 'on' | 'off') => void;
  onSetScreenReaderPreference: (value: ScreenReaderPreference) => void;
  onToggleFullscreen: () => void;
  /** Title only. Resolves false when the film could not be opened. */
  onReplayColdOpen?: () => Promise<boolean>;
}

export interface HowToPlayOverlayOptions {
  initialFocus?: number;
  onClose: () => void;
  guide: { enabled: boolean; completed: boolean };
  onGuideAction: () => void;
  onPractice?: () => void;
  /** 'loop' (default): the six-step core loop. 'terms': the Map-1 core terms. */
  page?: 'loop' | 'terms';
  onPage?: (page: 'loop' | 'terms') => void;
  /** Asked once per scene to fetch key-term icons that are not loaded yet. */
  onMissingIcons?: (ids: UiIconId[]) => void;
}

export interface PauseOverlayOptions {
  title: string;
  subtitle: string;
  saveFailed?: boolean;
  details: Array<[string, string]>;
  onResume: () => void;
  onMenu: () => void;
  onToggleAudio: () => void;
  onSettings?: () => void;
  onAbandon?: () => void;
}

export interface ConfirmRunExitOverlayOptions {
  onKeepPlaying: () => void;
  onAbandonRun: () => void;
}

export interface SystemOverlayDependencies {
  audio: {
    isMuted: () => boolean;
    snapshot: () => { musicVolume: number; sfxVolume: number; voiceVolume: number; ambienceVolume: number };
    toggleMute: () => void;
  };
  combatPacePreference: () => CombatPace;
  animationPacePreference: () => AnimationPace;
  textPacePreference: () => TextPace;
  graphicsQualityState: () => GraphicsQualityState;
  motionState: () => { preference: MotionPreference; reduced: boolean };
  colorCueState: () => ColorCueState;
  screenShakeState: () => ScreenShakeState;
  flashEffectsState: () => FlashEffectsState;
  screenReaderState: () => ScreenReaderState;
  visualContrastState: () => VisualContrastState;
  playUiSound: (kind?: 'confirm' | 'close' | 'locked') => void;
  prefersReducedMotion: () => boolean;
  activateAudioToggleControl: (scene: Phaser.Scene) => boolean;
  renderAudioToggleControl: (
    scene: Phaser.Scene,
    addTo: UiAdd,
    x: number,
    y: number,
    onToggle?: () => void,
  ) => unknown;
}

function addUi<T extends Phaser.GameObjects.GameObject>(addTo: UiAdd, object: T) {
  if (object instanceof Phaser.GameObjects.Text) object.setResolution(2);
  addTo(object);
  return object;
}

function iconKey(id: string) {
  return `ui-icon-${id}`;
}

function motionPreferenceLabel(value: MotionPreference) {
  if (value === 'full') return 'Full';
  if (value === 'reduced') return 'Reduced';
  return 'System';
}

function graphicsQualityLabel(value: GraphicsQualityPreference) {
  if (value === 'full') return 'Full';
  if (value === 'lean') return 'Lean';
  return 'Auto';
}

function combatPaceLabel(value: CombatPace) {
  if (value === 'cinematic') return 'Cinematic';
  if (value === 'snappy') return 'Snappy';
  return 'Standard';
}

function animationPaceLabel(value: AnimationPace) {
  if (value === 'relaxed') return 'Relaxed';
  if (value === 'fast') return 'Fast';
  return 'Standard';
}

function textPaceLabel(value: TextPace) {
  if (value === 'relaxed') return 'Relaxed';
  if (value === 'fast') return 'Fast';
  return 'Standard';
}

function visualContrastLabel(value: VisualContrastPreference) {
  return value === 'high' ? 'High' : 'Standard';
}

function colorCueLabel(value: ColorCuePreference) {
  return value === 'reinforced' ? 'Reinforced' : 'Standard';
}

function screenShakeLabel(state: ScreenShakeState) {
  if (state.reducedByMotion) return 'Off (Motion)';
  return state.preference === 'on' ? 'On' : 'Off';
}

function flashEffectsLabel(state: FlashEffectsState) {
  if (state.reducedByMotion) return 'Reduced (Motion)';
  return state.preference === 'reduced' ? 'Reduced' : 'Full';
}

function screenReaderLabel(value: ScreenReaderPreference) {
  return value === 'on' ? 'On' : 'Off';
}

function addIconImage(scene: Phaser.Scene, id: string, x: number, y: number, size: number) {
  const key = iconKey(id);
  if (!scene.textures.exists(key)) return undefined;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  return scene.add.image(x, y, key).setDisplaySize(size * 2.2, size * 2.2);
}

function addOverlayPanelFlourish(
  scene: Phaser.Scene,
  addTo: UiAdd,
  frame: FieldFrame,
  options: { alpha?: number; tint?: number; yOffset?: number },
  dependencies: SystemOverlayDependencies,
) {
  const key = iconKey('overlay-panel-flourish');
  if (!scene.textures.exists(key)) return undefined;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  const alpha = options.alpha ?? 0.18;
  const flourish = scene.add.image(frame.cx, frame.cy + (options.yOffset ?? 0), key)
    .setDisplaySize(Math.min(frame.w + 130, 850), Math.min(frame.h + 96, 560))
    .setAlpha(dependencies.prefersReducedMotion() ? Math.min(alpha, 0.12) : alpha)
    .setBlendMode(Phaser.BlendModes.NORMAL);
  if (options.tint !== undefined) flourish.setTint(options.tint);
  addUi(addTo, flourish);
  if (!dependencies.prefersReducedMotion()) {
    scene.tweens.add({
      targets: flourish,
      alpha: alpha * 0.68,
      duration: 2100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
  return flourish;
}

function addSystemMenuCommandFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  frame: FieldFrame,
  options: { alpha?: number; tint?: number; yOffset?: number },
  dependencies: SystemOverlayDependencies,
) {
  const key = iconKey('system-menu-command-frame');
  if (!scene.textures.exists(key)) return undefined;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  const reduced = dependencies.prefersReducedMotion();
  const alpha = reduced ? Math.min(options.alpha ?? 0.28, 0.2) : (options.alpha ?? 0.28);
  const y = frame.cy + (options.yOffset ?? 0);
  const width = Math.min(frame.w + 116, 820);
  const height = Math.min(frame.h + 6, 392);
  const frameImage = scene.add.image(frame.cx, y, key)
    .setDisplaySize(width, height)
    .setAlpha(alpha)
    .setName('system-menu-command-frame');
  const glint = scene.add.image(frame.cx, y, key)
    .setDisplaySize(width, height)
    .setAlpha(reduced ? 0.045 : 0.075)
    .setBlendMode(Phaser.BlendModes.NORMAL)
    .setName('system-menu-command-frame');
  if (options.tint !== undefined) {
    frameImage.setTint(options.tint);
    glint.setTint(options.tint);
  }
  addUi(addTo, frameImage);
  addUi(addTo, glint);
  if (!reduced) {
    scene.tweens.add({
      targets: frameImage,
      alpha: { from: alpha * 0.82, to: alpha },
      scaleX: `+=${frameImage.scaleX * 0.008}`,
      scaleY: `+=${frameImage.scaleY * 0.008}`,
      duration: 1600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    scene.tweens.add({
      targets: glint,
      alpha: { from: 0.045, to: 0.075 },
      scaleX: `+=${glint.scaleX * 0.006}`,
      scaleY: `+=${glint.scaleY * 0.006}`,
      duration: 1800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
  return frameImage;
}

function addSystemOverlayTitlePlaque(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  height: number,
  options: FrameOptions,
) {
  const key = iconKey('system-overlay-title-plaque');
  if (!scene.textures.exists(key)) return undefined;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  const plaque = scene.add.image(cx, cy, key)
    .setDisplaySize(width, height)
    .setAlpha(options.alpha ?? 0.54)
    .setName('system-overlay-title-plaque');
  if (options.tint !== undefined) plaque.setTint(options.tint);
  addUi(addTo, plaque);
  return plaque;
}

function addAssetFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  id: string,
  cx: number,
  cy: number,
  width: number,
  height: number,
  options: FrameOptions,
  reducedAlpha: number,
) {
  const key = iconKey(id);
  if (!scene.textures.exists(key)) return undefined;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  const requestedAlpha = options.alpha ?? 0.76;
  const frame = scene.add.image(cx, cy, key)
    .setDisplaySize(width, height)
    .setAlpha(requestedAlpha)
    .setName(id);
  if (options.tint !== undefined) frame.setTint(options.tint);
  addUi(addTo, frame);
  frame.setData('reducedAlpha', Math.min(requestedAlpha, reducedAlpha));
  return frame;
}

function addSystemSettingsRowFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  height: number,
  options: FrameOptions,
  dependencies: SystemOverlayDependencies,
) {
  return addUi(addTo, scene.add.rectangle(cx, cy, width, height, 0x152b39, options.alpha ?? 0.7)
    .setName('system-settings-row-surface'));
}

function addSystemSettingsToggleFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  height: number,
  options: FrameOptions,
  dependencies: SystemOverlayDependencies,
) {
  return addUi(addTo, scene.add.rectangle(cx, cy, width, height, 0x152b39, 0)
    .setName('system-settings-value-surface'));
}

function addSystemSettingsVolumeSliderFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  height: number,
  options: FrameOptions,
  dependencies: SystemOverlayDependencies,
) {
  return addUi(addTo, scene.add.rectangle(cx, cy, width, height, 0x152b39, 0)
    .setName('system-settings-value-surface'));
}

function addSystemSettingsMotionSwitchFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  height: number,
  options: FrameOptions,
  _dependencies: SystemOverlayDependencies,
) {
  // Every settings row marks its value the same way: text and arrow, no box behind some of them.
  return addUi(addTo, scene.add.rectangle(cx, cy, width, height, 0x152b39, 0)
    .setName('system-settings-value-surface'));
}

function addHowToPlayGuideFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  frame: FieldFrame,
  dependencies: SystemOverlayDependencies,
) {
  const key = iconKey('how-to-play-guide-frame');
  if (!scene.textures.exists(key)) return undefined;
  setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
  const reduced = dependencies.prefersReducedMotion();
  const alpha = reduced ? 0.24 : 0.32;
  const y = frame.cy + 16;
  const width = Math.min(frame.w + 112, 860);
  const height = Math.min(frame.h - 42, 456);
  const guide = scene.add.image(frame.cx, y, key)
    .setDisplaySize(width, height)
    .setAlpha(alpha)
    .setName('how-to-play-guide-frame');
  const glint = scene.add.image(frame.cx, y, key)
    .setDisplaySize(width, height)
    .setAlpha(reduced ? 0.035 : 0.06)
    .setBlendMode(Phaser.BlendModes.NORMAL)
    .setName('how-to-play-guide-frame');
  addUi(addTo, guide);
  addUi(addTo, glint);
  if (!reduced) {
    scene.tweens.add({
      targets: guide,
      alpha: { from: alpha * 0.82, to: alpha },
      scaleX: `+=${guide.scaleX * 0.006}`,
      scaleY: `+=${guide.scaleY * 0.006}`,
      duration: 1900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    scene.tweens.add({
      targets: glint,
      alpha: { from: 0.035, to: 0.06 },
      duration: 2100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
  return guide;
}

function addHowToPlayTopicCardFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  height: number,
  accent: number,
  dependencies: SystemOverlayDependencies,
) {
  const card = addAssetFrame(
    scene,
    addTo,
    'how-to-play-topic-card-frame',
    cx,
    cy,
    width,
    height,
    { alpha: 0.76, tint: accent },
    0.7,
  );
  if (card && dependencies.prefersReducedMotion()) card.setAlpha(card.getData('reducedAlpha'));
  return card;
}

function addHowToPlayTipRowFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  height: number,
  alpha: number,
  tint: number,
) {
  return addAssetFrame(scene, addTo, 'how-to-play-tip-row-frame', cx, cy, width, height, { alpha, tint }, alpha);
}

function addSystemPauseDetailRowFrame(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  height: number,
  alpha: number,
  dependencies: SystemOverlayDependencies,
) {
  const row = addAssetFrame(
    scene,
    addTo,
    'system-pause-detail-row-frame',
    cx,
    cy,
    width,
    height,
    { alpha },
    0.6,
  );
  if (row && dependencies.prefersReducedMotion()) row.setAlpha(row.getData('reducedAlpha'));
  return row;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function adjacentValue<T>(values: readonly T[], value: T, direction: -1 | 1): T {
  const current = Math.max(0, values.indexOf(value));
  return values[(current + direction + values.length) % values.length];
}

function renderSettingsVolumeSlider(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  width: number,
  value: number,
  accent: number,
  onChange: (value: number) => void,
  controlName: string,
  dependencies: SystemOverlayDependencies,
) {
  const normalized = clamp(value, 0, 1);
  const frame = addSystemSettingsVolumeSliderFrame(
    scene,
    addTo,
    cx,
    cy,
    width + 46,
    50,
    { alpha: 0.78, tint: accent },
    dependencies,
  );
  // Ends just past the knob's travel, clear of the percentage beside it.
  const hit = addUi(addTo, scene.add.rectangle(cx - 30, cy, width + 22, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.02)
    .setName(controlName)
    .setInteractive({ useHandCursor: true }));
  const trackWidth = width - 78;
  const trackX = cx - trackWidth / 2 - 6;
  const fillWidth = Math.max(8, trackWidth * normalized);
  const track = addUi(addTo, scene.add.rectangle(cx - 6, cy, trackWidth, 10, 0x0c1b26, frame ? 0.56 : 0.88)
    .setRounded(5).setStrokeStyle(1, 0x456678, 0.72));
  const fill = addUi(addTo, scene.add.rectangle(trackX + fillWidth / 2, cy, fillWidth, 8, accent, 0.92)
    .setRounded(4).setBlendMode(Phaser.BlendModes.NORMAL));
  const knobX = trackX + trackWidth * normalized;
  const knob = addUi(addTo, scene.add.circle(knobX, cy, 10, 0x0f2433, 0.98)
    .setStrokeStyle(2.2, 0xffe29a, 0.98));
  const glint = addUi(addTo, scene.add.circle(knobX, cy, 4.2, accent, 0.95));
  let lastStepped = Math.round(normalized * 20) / 20;
  const applyPointer = (pointer: Phaser.Input.Pointer, force = false) => {
    // The phone-landscape lens zooms the camera; read the slider in world space there.
    const px = document.documentElement.dataset.layout === 'compact' ? pointer.worldX : pointer.x;
    const stepped = Math.round(clamp((px - trackX) / trackWidth, 0, 1) * 20) / 20;
    if (!force && Math.abs(stepped - lastStepped) < 1e-6) return;
    lastStepped = stepped;
    onChange(stepped);
  };
  hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => applyPointer(pointer, true));
  hit.on('pointermove', (pointer: Phaser.Input.Pointer) => {
    if (pointer.isDown) applyPointer(pointer, false);
  });
  hit.on('pointerover', () => {
    track.setAlpha(frame ? 0.4 : 0.86);
    fill.setAlpha(0.98);
    knob.setScale(1.08);
    glint.setScale(1.12);
  });
  hit.on('pointerout', () => {
    track.setAlpha(frame ? 0.28 : 0.72);
    fill.setAlpha(0.82);
    knob.setScale(1);
    glint.setScale(1);
  });
  return hit;
}

function renderSettingsMotionSwitch(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  preference: MotionPreference,
  onChange: () => void,
  dependencies: SystemOverlayDependencies,
) {
  const state = dependencies.motionState();
  const activeIndex = preference === 'full' ? 0 : preference === 'system' ? 1 : 2;
  const frame = addSystemSettingsMotionSwitchFrame(scene, addTo, cx, cy, 268, 58, {
    alpha: state.reduced ? 0.74 : 0.82,
    tint: preference === 'reduced' ? 0xffefc4 : preference === 'full' ? 0x0b1723 : undefined,
  }, dependencies);
  const hit = addUi(addTo, scene.add.rectangle(cx, cy, 276, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.02)
    .setName('system-settings-motion-switch-hit')
    .setInteractive({ useHandCursor: true }));
  hit.on('pointerover', () => frame?.setAlpha(state.reduced ? 0.82 : 0.92));
  hit.on('pointerout', () => frame?.setAlpha(state.reduced ? 0.74 : 0.82));
  hit.on('pointerdown', () => {
    dependencies.playUiSound('confirm');
    onChange();
  });
  return hit;
}

function renderSettingsCombatPaceSwitch(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  preference: CombatPace,
  onChange: () => void,
  dependencies: SystemOverlayDependencies,
) {
  const activeIndex = preference === 'cinematic' ? 0 : preference === 'standard' ? 1 : 2;
  const frame = addSystemSettingsMotionSwitchFrame(scene, addTo, cx, cy, 268, 58, {
    alpha: 0.82,
    tint: preference === 'cinematic' ? 0xffefc4 : preference === 'snappy' ? 0x0b1723 : undefined,
  }, dependencies);
  const hit = addUi(addTo, scene.add.rectangle(cx, cy, 276, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.02)
    .setName('system-settings-combat-pace-switch-hit')
    .setInteractive({ useHandCursor: true }));
  hit.on('pointerover', () => frame?.setAlpha(0.92));
  hit.on('pointerout', () => frame?.setAlpha(0.82));
  hit.on('pointerdown', () => {
    dependencies.playUiSound('confirm');
    onChange();
  });
  return hit;
}

function renderSettingsContrastSwitch(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  preference: VisualContrastPreference,
  onChange: () => void,
  dependencies: SystemOverlayDependencies,
) {
  const highContrast = preference === 'high';
  addSystemSettingsToggleFrame(scene, addTo, cx, cy, 176, 42, {
    alpha: highContrast ? 0.88 : 0.66,
    tint: highContrast ? 0x0b1723 : undefined,
  }, dependencies);
  const hit = addUi(addTo, scene.add.rectangle(cx, cy, 184, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.02)
    .setName('system-settings-contrast-toggle-hit')
    .setInteractive({ useHandCursor: true }));
  hit.on('pointerdown', () => {
    dependencies.playUiSound('confirm');
    onChange();
  });
  return hit;
}

function renderSettingsGraphicsQualitySwitch(
  scene: Phaser.Scene,
  addTo: UiAdd,
  cx: number,
  cy: number,
  preference: GraphicsQualityPreference,
  onChange: () => void,
  dependencies: SystemOverlayDependencies,
) {
  const state = dependencies.graphicsQualityState();
  const activeIndex = preference === 'full' ? 0 : preference === 'auto' ? 1 : 2;
  const frame = addSystemSettingsMotionSwitchFrame(scene, addTo, cx, cy, 268, 58, {
    alpha: state.lean ? 0.74 : 0.82,
    tint: preference === 'lean' ? 0xffefc4 : preference === 'full' ? 0x0b1723 : undefined,
  }, dependencies);
  const hit = addUi(addTo, scene.add.rectangle(cx, cy, 276, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.02)
    .setName('system-settings-graphics-quality-switch-hit')
    .setInteractive({ useHandCursor: true }));
  hit.on('pointerover', () => frame?.setAlpha(state.lean ? 0.82 : 0.92));
  hit.on('pointerout', () => frame?.setAlpha(state.lean ? 0.74 : 0.82));
  hit.on('pointerdown', () => {
    dependencies.playUiSound('confirm');
    onChange();
  });
  return hit;
}

export function renderPauseMenuOverlay(
  scene: Phaser.Scene, addTo: UiAdd, options: PauseOverlayOptions, dependencies: SystemOverlayDependencies,
) {
  addTo = overlayEntrance(scene, 'pause', addTo);
  const lifecycle = addUi(addTo, scene.add.rectangle(640, 360, 1280, 720, SCRIM, SCRIM_ALPHA)
    .setName('pause-actions').setInteractive());
  const frame = renderQuietMenuPanel(scene, addTo, 620, options.onAbandon ? 580 : 508);
  dependencies.renderAudioToggleControl(scene, addTo, frame.right - 58, frame.top + 50, options.onToggleAudio);
  addUi(addTo, scene.add.text(640, frame.top + 48, memoryStorageSessionActive() ? 'Practice Paused' : options.title, {
    fontFamily: TOKEN_DISPLAY_FONT, fontSize: '38px', color: UI_FIELD.text,
  }).setResolution(2).setOrigin(0.5, 0));
  addUi(addTo, scene.add.text(640, frame.top + 106, memoryStorageSessionActive()
    ? 'Nothing saved. Main Menu ends practice.' : options.saveFailed
      ? 'Could not save. Your flight is still here.\nRetry Main Menu, or Resume and keep this tab open.' : options.subtitle, {
    fontFamily: UI_FONT, fontSize: UI_TYPE.secondary,
    color: options.saveFailed ? '#ffd0bf' : UI_SOFT, align: 'center', wordWrap: { width: 470 },
  }).setResolution(2).setOrigin(0.5, 0).setName('pause-status'));
  options.details.slice(0, 4).forEach(([label, value], index) => {
    const y = frame.top + 176 + index * 36;
    addUi(addTo, scene.add.text(frame.left + 100, y, label, {
      fontFamily: UI_FONT, fontSize: UI_TYPE.secondary, color: UI_SOFT,
    }).setResolution(2).setOrigin(0, 0.5).setName('pause-detail-label'));
    addUi(addTo, scene.add.text(frame.right - 100, y, value, {
      fontFamily: UI_FONT, fontSize: UI_TYPE.secondary, color: UI_FIELD.text,
    }).setResolution(2).setOrigin(1, 0.5));
  });
  const returnFocusKey = `birdsquad.pauseReturnFocus.${scene.scene.key}`;
  // Typed cues (docs/game/audio-events.md): leaving for the menu commits, Resume steps back.
  const action = (callback: () => void, cue?: 'ui.confirm' | 'ui.cancel') => () => {
    scene.registry.remove(returnFocusKey);
    if (cue) birdAudio.play(cue); else dependencies.playUiSound('confirm');
    callback();
  };
  const actions: Array<{ hit: Phaser.GameObjects.Rectangle; label: string; run: () => void }> = [];
  const addAction = (x: number, y: number, width: number, label: string, callback: () => void, primary = false, cue?: 'ui.confirm' | 'ui.cancel') => {
    const run = action(callback, cue);
    const hit = renderQuietMenuButton(scene, addTo, x, y, width, label, run, primary);
    actions.push({ hit, label, run });
    return hit;
  };
  const settings = options.onSettings ? () => {
    scene.registry.set(returnFocusKey, 1);
    options.onSettings!();
  } : undefined;
  addAction(640, frame.top + 368, 404, 'Resume', options.onResume, true, 'ui.cancel');
  if (settings) addAction(535, frame.top + 440, 194, 'Settings', settings);
  addAction(options.onSettings ? 745 : 640, frame.top + 440, options.onSettings ? 194 : 404, 'Main Menu', options.onMenu, false, 'ui.confirm');
  if (options.onAbandon) addAction(640, frame.top + 516, 404,
    memoryStorageSessionActive() ? 'End Practice…' : 'Abandon Flight…', options.onAbandon).setName('pause-abandon-hit');
  const initialIndex = scene.registry.get(returnFocusKey) ?? 0;
  bindActionFocus(scene, lifecycle, actions, action(options.onResume), {
    exclusive: true, initialIndex, onPause: action(options.onResume), onSettings: settings,
    onMute: () => { dependencies.activateAudioToggleControl(scene); },
    onFullscreen: () => { scene.scale.toggleFullscreen(); },
  });
}

export function renderConfirmRunExitOverlay(
  scene: Phaser.Scene, addTo: UiAdd, options: ConfirmRunExitOverlayOptions, dependencies: SystemOverlayDependencies,
) {
  addTo = overlayEntrance(scene, 'confirm', addTo);
  const lifecycle = addUi(addTo, scene.add.rectangle(640, 360, 1280, 720, SCRIM, SCRIM_ALPHA)
    .setName('confirm-exit-actions').setInteractive());
  overlayAmbience(lifecycle, 'confirm');
  renderQuietMenuPanel(scene, addTo, 680, 320);
  addUi(addTo, scene.add.text(640, 254, memoryStorageSessionActive() ? 'End practice?' : 'Abandon this run?', {
    fontFamily: TOKEN_DISPLAY_FONT, fontSize: '32px', color: UI_FIELD.text,
  }).setResolution(2).setOrigin(0.5));
  addUi(addTo, scene.add.text(640, 318, memoryStorageSessionActive()
    ? 'Practice is discarded. Your saved flight and collection stay unchanged.' : 'Your progress on this run will be lost.', {
    fontFamily: UI_FONT, fontSize: UI_TYPE.secondary, color: UI_SOFT, align: 'center', wordWrap: { width: 540 },
  }).setResolution(2).setOrigin(0.5).setName('route-confirm-exit-subtitle'));
  const keep = renderQuietMenuButton(scene, addTo, 500, 410, 230, 'Keep Playing', options.onKeepPlaying, true)
    .setName('route-confirm-exit-keep-hit');
  const abandon = renderQuietMenuButton(scene, addTo, 780, 410, 230, memoryStorageSessionActive() ? 'End Practice' : 'Abandon Run', options.onAbandonRun, false, true)
    .setName('route-confirm-exit-abandon-hit');
  addUi(addTo, scene.add.text(640, 472, `${controlBindingLabel('back')} / B to keep playing`, {
    fontFamily: UI_FONT, fontSize: UI_TYPE.secondary, color: UI_SOFT,
  }).setResolution(2).setOrigin(0.5).setName('route-confirm-exit-escape-hint'));
  bindActionFocus(scene, lifecycle, [
    { hit: keep, label: 'Keep Playing', run: options.onKeepPlaying },
    { hit: abandon, label: abandon.getData('label'), run: options.onAbandonRun },
  ], options.onKeepPlaying, { exclusive: true, onPause: options.onKeepPlaying });
}

const settingsInputCleanups = new WeakMap<Phaser.Scene, () => void>();

/** Pause, exit confirmation, Settings, Controls and How to Play share the overlay panel frame. */
function renderQuietMenuPanel(scene: Phaser.Scene, addTo: UiAdd, width: number, height: number): FieldFrame {
  panel(scene, { name: 'system-quiet-menu', frameName: 'system-quiet-menu-panel', x: 640, y: 360, width, height,
    fill: 0x0b1723, fillAlpha: 1 }, object => addUi(addTo, object));
  return { cx: 640, cy: 360, w: width, h: height, left: 640 - width / 2,
    right: 640 + width / 2, top: 360 - height / 2, bottom: 360 + height / 2 };
}

function renderQuietMenuButton(scene: Phaser.Scene, addTo: UiAdd, x: number, y: number, width: number, label: string, onClick: () => void, primary = false, destructive = false) {
  const hit = quietButton(scene, { x, y, width, label, name: 'system-field-button-hit',
    kind: destructive ? 'destructive' : primary ? 'primary' : 'secondary', onActivate: onClick });
  const caption = hit.getData('labelObject') as Phaser.GameObjects.Text;
  addUi(addTo, hit); addUi(addTo, caption);
  hit.setData('label', label);
  hit.setData('caption', caption);
  return hit;
}

export function renderSettingsMenuOverlay(
  scene: Phaser.Scene,
  addTo: UiAdd,
  options: SettingsOverlayOptions,
  dependencies: SystemOverlayDependencies,
) {
  // A deferred scene redraw can replace a panel before its old destroy callback.
  // Retire the previous input owner before attaching replacement handlers.
  settingsInputCleanups.get(scene)?.();
  addTo = overlayEntrance(scene, 'settings', addTo);
  const lifecycle = addUi(addTo, scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x0b1723, 1)
    .setInteractive({ useHandCursor: false }));
  overlayAmbience(lifecycle, 'settings');
  const settingsInputKey = settingsOverlayInputRegistryKey(scene);
  const controlsPanelKey = controlPanelRegistryKey(scene);
  const controlsCaptureKey = controlCaptureRegistryKey(scene);
  const reopenControlsPanel = Boolean(scene.registry.get(controlsPanelKey));
  const dismissSettingsOverlay = () => {
    scene.registry.set(controlsPanelKey, false);
    scene.registry.remove(controlsCaptureKey);
    options.onClose();
  };
  scene.registry.set(settingsInputKey, true);
  const frame = renderQuietMenuPanel(scene, addTo, 1160, 660);
  addUi(addTo, scene.add.text(frame.left + 108, frame.top + 68, options.title, {
    fontFamily: TOKEN_DISPLAY_FONT,
    fontSize: '40px',
    color: UI_FIELD.text,
  }));
  renderQuietMenuButton(scene, addTo, frame.right - 106, frame.top + 74, 128, 'Close', () => { birdAudio.play('ui.cancel'); dismissSettingsOverlay(); });

  const applyHint = addUi(addTo, scene.add.text(frame.left + 108, frame.top + 120, '', {
    fontFamily: UI_FONT, fontSize: UI_TYPE.secondary, color: UI_SOFT,
  }).setName('system-settings-apply-hint'));

  addUi(addTo, scene.add.rectangle(673, 180, 1010, 1, 0x334954));
  const audioSnapshot = dependencies.audio.snapshot();
  const motion = dependencies.motionState();
  const contrast = dependencies.visualContrastState();
  const colorCues = dependencies.colorCueState();
  const screenShake = dependencies.screenShakeState();
  const flashEffects = dependencies.flashEffectsState();
  const graphics = dependencies.graphicsQualityState();
  const pace = dependencies.combatPacePreference();
  const animationPace = dependencies.animationPacePreference();
  const textPace = dependencies.textPacePreference();
  const screenReader = dependencies.screenReaderState();
  const fastMode = fastModePreference();
  const rumble = rumbleState();
  const rows: Array<[string, string, SettingsRowKind]> = [
    ['Audio', dependencies.audio.isMuted() ? 'Muted' : 'On', 'toggle'],
    ['Music', `${Math.round(audioSnapshot.musicVolume * 100)}%`, 'slider'],
    ['SFX', `${Math.round(audioSnapshot.sfxVolume * 100)}%`, 'slider'],
    ['Card Voices', `${Math.round(audioSnapshot.voiceVolume * 100)}%`, 'slider'],
    ['Ambience', `${Math.round(audioSnapshot.ambienceVolume * 100)}%`, 'slider'],
    ['Controls', controlBindingsAreDefault() ? 'Default' : 'Custom', 'controls'],
    ['Motion', motionPreferenceLabel(motion.preference), 'motion'],
    ['Contrast', visualContrastLabel(contrast.preference), 'contrast'],
    ['Effects', graphicsQualityLabel(graphics.preference), 'graphics'],
    ['Combat Pace', combatPaceLabel(pace), 'pace'],
    ['Animation Pace', animationPaceLabel(animationPace), 'animationPace'],
    ['Text Pace', textPaceLabel(textPace), 'textPace'],
    ['Screen Reader', screenReaderLabel(screenReader.preference), 'screenReader'],
    ['Color Cues', colorCueLabel(colorCues.preference), 'colorCues'],
    ['Screen Shake', screenShakeLabel(screenShake), 'screenShake'],
    ['Flashes', flashEffectsLabel(flashEffects), 'flashEffects'],
    ['Fast Mode', fastMode === 'on' ? 'On' : 'Off', 'fastMode'],
    ['Rumble', rumble.preference === 'on' ? (rumble.enabled ? 'On' : 'Shake off') : 'Off', 'rumble'],
  ];
  const storageKeys = ['audioMuted', 'musicVolume', 'sfxVolume', 'voiceVolume', 'ambienceVolume',
    'controlBindings', 'motionPreference', 'visualContrast', 'graphicsQuality', 'combatPace',
    'animationPace', 'textPace', 'screenReader', 'colorCues', 'screenShake', 'flashEffects', 'fastMode', 'rumble', 'coldOpen'];
  if (options.onReplayColdOpen) rows.push(['Opening Film', 'Replay', 'coldOpen']);
  const refreshSaveHint = () => {
    const failed = storageKeys.some(key => storageWriteFailed(`birdsquad.${key}`));
    applyHint.setText(failed ? 'Some settings are session-only. Change them again to retry saving.' : 'Changes apply immediately.')
      .setColor(failed ? '#ffd0bf' : UI_SOFT).setData('saveFailed', failed);
  };
  refreshSaveHint();
  let musicVolume = audioSnapshot.musicVolume;
  let sfxVolume = audioSnapshot.sfxVolume;
  let voiceVolume = audioSnapshot.voiceVolume;
  let ambienceVolume = audioSnapshot.ambienceVolume;
  let motionPreference = motion.preference;
  let contrastPreference = contrast.preference;
  let colorCuePreference = colorCues.preference;
  let screenShakePreference = screenShake.preference;
  let flashEffectsPreference = flashEffects.preference;
  let graphicsPreference = graphics.preference;
  let pacePreference = pace;
  let animationPacePreference = animationPace;
  let textPacePreference = textPace;
  let screenReaderPreference = screenReader.preference;
  let controlsValueText: Phaser.GameObjects.Text | undefined;
  let audioValueText: Phaser.GameObjects.Text | undefined;
  let audioToggleFrame: Phaser.GameObjects.Rectangle | undefined;
  let openControlsPanel = (_playSound = true) => {};
  let coldOpenValueText: Phaser.GameObjects.Text | undefined;
  const replayColdOpen = () => {
    if (coldOpenValueText?.text === 'Opening…') return;
    coldOpenValueText?.setText('Opening…');
    void options.onReplayColdOpen?.().then((opened) => {
      if (!opened && coldOpenValueText?.active) coldOpenValueText.setText('Unavailable');
    });
  };
  const controlsRowIndex = rows.findIndex(([, , kind]) => kind === 'controls');
  const sections = [
    { label: 'Audio', rows: [0, 1, 2, 3, 4] },
    { label: 'Presentation', rows: [8, 9, 10, 11, 16, ...(options.onReplayColdOpen ? [18] : [])] },
    { label: 'Accessibility', rows: [6, 7, 12, 13, 14, 15] },
    { label: 'Controls', rows: [5, 17] },
  ];
  const navigationOrder = sections.flatMap((section) => section.rows);
  const explanations = [
    'Mute all sound without changing your individual volume levels.',
    'Background music volume. Muting Audio silences it without losing this level.',
    'Combat and interface cues. Muting Audio silences them without losing this level.',
    'Spoken card cues. Muting Audio silences them without losing this level.',
    'Environmental sound. Muting Audio silences it without losing this level.',
    'Remap keyboard actions. Conflicting keys swap safely.',
    'System follows your device. Reduced also disables shake and reduces flashes.',
    'High contrast strengthens labels, outlines and interaction cues.',
    'Lean reduces decorative effects. Auto adapts quality; rules stay the same.',
    'Changes combat pauses and enemy tells, not game rules.',
    'Changes card and effect animation speed independently of combat pauses.',
    'Changes how long transient messages remain visible.',
    'Announces game state and focused actions to screen-reader software.',
    'Reinforced adds patterns and symbols so cues do not rely on color alone.',
    screenShake.reducedByMotion ? 'Reduced Motion keeps shake off. Your chosen preference resumes with Full Motion.' : 'Turn camera shake on or off. Reduced Motion always keeps it off.',
    flashEffects.reducedByMotion ? 'Reduced Motion limits flashes. Your chosen preference resumes with Full Motion.' : 'Reduce bright impact flashes without hiding the action result.',
    'Speeds enemy turns, card motion and set pieces. Rules and results stay the same. Hold Hustle for a one-off boost.',
    rumble.blockedByScreenShake ? 'Screen Shake is off, so controller and touch vibration stay off too.' : 'Controller and touch vibration on heavy hits, Surge and finishing blows.',
    'Watch the opening film again. Skip it at any time.',
  ];
  const rowObjects: Phaser.GameObjects.GameObject[][] = rows.map(() => []);
  const sectionButtons: Phaser.GameObjects.Rectangle[] = [];
  let sectionDescription: Phaser.GameObjects.Text | undefined;
  const sectionForRow = (index: number) => sections.findIndex((section) => section.rows.includes(index));
  const focusRegistryKey = `birdsquad.settingsFocus.${scene.scene.key}`;
  const storedFocusIndex = Number(scene.registry.get(focusRegistryKey));
  let focusIndex = Number.isFinite(storedFocusIndex)
    ? Math.round(clamp(storedFocusIndex, 0, rows.length - 1))
    : 0;
  let focusRing: Phaser.GameObjects.Rectangle | undefined;
  const rowPosition = (index: number) => {
    const row = sections[sectionForRow(index)].rows.indexOf(index);
    const cx = frame.right - 310;
    return { cx, y: frame.top + 198 + row * 66, right: cx + 260 };
  };
  const setFocus = (index: number) => {
    focusIndex = (index + rows.length) % rows.length;
    const position = rowPosition(focusIndex);
    focusRing?.setPosition(position.cx, position.y);
    focusRing?.setData('index', focusIndex);
    focusRing?.setData('label', rows[focusIndex][0]);
    scene.registry.set(focusRegistryKey, focusIndex);
    const sectionIndex = sectionForRow(focusIndex);
    rowObjects.forEach((objects, rowIndex) => objects.forEach((object) => {
      const visible = sectionForRow(rowIndex) === sectionIndex;
      (object as Phaser.GameObjects.Rectangle).setVisible(visible);
      if (object.input) object.input.enabled = visible;
    }));
    sectionButtons.forEach((button, index) => button
      .setFillStyle(index === sectionIndex ? 0x152b39 : 0x0b1723, 0.98)
      .setStrokeStyle(0)
      .setData('selected', index === sectionIndex));
    const unsaved = storageWriteFailed(`birdsquad.${storageKeys[focusIndex]}`);
    sectionDescription?.setText(unsaved ? `Session-only. Change again to retry.\n${explanations[focusIndex]}` : explanations[focusIndex]);
    refreshSaveHint();
    scene.registry.set(`birdsquad.settingsDetail.${scene.scene.key}`, {
      section: sections[sectionIndex].label, value: rows[focusIndex][1],
      explanation: sectionDescription?.text ?? explanations[focusIndex], saveFailed: unsaved,
      position: sections[sectionIndex].rows.indexOf(focusIndex) + 1,
      count: sections[sectionIndex].rows.length,
    });
  };
  const moveFocus = (direction: number) => setFocus(navigationOrder[
    (navigationOrder.indexOf(focusIndex) + direction + navigationOrder.length) % navigationOrder.length
  ]);
  const changeSection = (direction: number) => setFocus(sections[
    (sectionForRow(focusIndex) + direction + sections.length) % sections.length
  ].rows[0]);
  const setMusicVolume = (value: number) => {
    musicVolume = Math.round(clamp(value, 0, 1) * 20) / 20;
    options.onSetMusicVolume(musicVolume);
  };
  const setSfxVolume = (value: number) => {
    sfxVolume = Math.round(clamp(value, 0, 1) * 20) / 20;
    options.onSetSfxVolume(sfxVolume);
  };
  const setVoiceVolume = (value: number) => {
    voiceVolume = Math.round(clamp(value, 0, 1) * 20) / 20;
    options.onSetVoiceVolume(voiceVolume);
  };
  const setAmbienceVolume = (value: number) => {
    ambienceVolume = Math.round(clamp(value, 0, 1) * 20) / 20;
    options.onSetAmbienceVolume(ambienceVolume);
  };
  const setMotion = (value: MotionPreference) => {
    motionPreference = value;
    options.onSetMotionPreference(value);
  };
  const setGraphics = (value: GraphicsQualityPreference) => {
    graphicsPreference = value;
    options.onSetGraphicsQualityPreference(value);
  };
  const setContrast = (value: VisualContrastPreference) => {
    contrastPreference = value;
    options.onSetVisualContrastPreference(value);
  };
  const setColorCues = (value: ColorCuePreference) => {
    colorCuePreference = value;
    options.onSetColorCuePreference(value);
  };
  const setScreenShake = (value: ScreenShakePreference) => {
    screenShakePreference = value;
    options.onSetScreenShakePreference(value);
  };
  const setFlashEffects = (value: FlashEffectsPreference) => {
    flashEffectsPreference = value;
    options.onSetFlashEffectsPreference(value);
  };
  const setPace = (value: CombatPace) => {
    pacePreference = value;
    options.onSetCombatPacePreference(value);
  };
  const setAnimationPace = (value: AnimationPace) => {
    animationPacePreference = value;
    options.onSetAnimationPacePreference(value);
  };
  const setTextPace = (value: TextPace) => {
    textPacePreference = value;
    options.onSetTextPacePreference(value);
  };
  let fastModeValue = fastMode;
  let rumbleValue = rumble.preference;
  const setFastMode = (value: 'off' | 'on') => {
    fastModeValue = value;
    setFastModePreference(scene, value);
    options.onSetFastModePreference?.(value);
  };
  const setRumble = (value: 'on' | 'off') => {
    rumbleValue = value;
    setRumblePreference(value);
    // A short confirmation pulse so the player feels what they turned on.
    if (value === 'on') pulseHaptic(scene, 'surge');
    options.onSetRumblePreference?.(value);
  };
  const setScreenReader = (value: ScreenReaderPreference) => {
    screenReaderPreference = value;
    options.onSetScreenReaderPreference(value);
  };
  const refreshAudioPresentation = () => {
    const muted = dependencies.audio.isMuted();
    rows[0][1] = muted ? 'Muted' : 'On';
    audioValueText?.setText(muted ? 'Muted' : 'On');
    if (audioToggleFrame) {
      audioToggleFrame.setAlpha(muted ? 0.52 : 0.7);
      audioToggleFrame.setFillStyle(muted ? 0x10202c : 0x152b39);
    }
  };
  const notifyAudioToggle = () => {
    refreshAudioPresentation();
    setFocus(focusIndex);
    options.onToggleAudio();
  };
  const toggleAudio = () => {
    if (sectionForRow(focusIndex) === 0 && dependencies.activateAudioToggleControl(scene)) return;
    dependencies.audio.toggleMute();
    notifyAudioToggle();
  };
  const adjustFocused = (direction: -1 | 1) => {
    if (focusIndex === 0) {
      toggleAudio();
      return;
    }
    dependencies.playUiSound('confirm');
    const kind = rows[focusIndex][2];
    if (focusIndex === 1) setMusicVolume(musicVolume + direction * 0.05);
    else if (focusIndex === 2) setSfxVolume(sfxVolume + direction * 0.05);
    else if (focusIndex === 3) setVoiceVolume(voiceVolume + direction * 0.05);
    else if (focusIndex === 4) setAmbienceVolume(ambienceVolume + direction * 0.05);
    else if (kind === 'controls') openControlsPanel();
    else if (kind === 'motion') setMotion(adjacentValue(['full', 'system', 'reduced'] as const, motionPreference, direction));
    else if (kind === 'contrast') setContrast(adjacentValue(['standard', 'high'] as const, contrastPreference, direction));
    else if (kind === 'graphics') setGraphics(adjacentValue(['full', 'auto', 'lean'] as const, graphicsPreference, direction));
    else if (kind === 'pace') setPace(adjacentValue(['cinematic', 'standard', 'snappy'] as const, pacePreference, direction));
    else if (kind === 'animationPace') setAnimationPace(adjacentValue(['relaxed', 'standard', 'fast'] as const, animationPacePreference, direction));
    else if (kind === 'textPace') setTextPace(adjacentValue(['relaxed', 'standard', 'fast'] as const, textPacePreference, direction));
    else if (kind === 'screenReader') setScreenReader(adjacentValue(['off', 'on'] as const, screenReaderPreference, direction));
    else if (kind === 'colorCues') setColorCues(adjacentValue(['standard', 'reinforced'] as const, colorCuePreference, direction));
    else if (kind === 'screenShake') setScreenShake(adjacentValue(['on', 'off'] as const, screenShakePreference, direction));
    else if (kind === 'flashEffects') setFlashEffects(adjacentValue(['full', 'reduced'] as const, flashEffectsPreference, direction));
    else if (kind === 'fastMode') setFastMode(adjacentValue(['off', 'on'] as const, fastModeValue, direction));
    else if (kind === 'rumble') setRumble(adjacentValue(['on', 'off'] as const, rumbleValue, direction));
  };
  const activateFocused = () => {
    if (focusIndex === 0) {
      toggleAudio();
      return;
    }
    dependencies.playUiSound('confirm');
    const kind = rows[focusIndex][2];
    if (focusIndex === 1) setMusicVolume(musicVolume + 0.05);
    else if (focusIndex === 2) setSfxVolume(sfxVolume + 0.05);
    else if (focusIndex === 3) setVoiceVolume(voiceVolume + 0.05);
    else if (focusIndex === 4) setAmbienceVolume(ambienceVolume + 0.05);
    else if (kind === 'controls') openControlsPanel();
    else if (kind === 'coldOpen') replayColdOpen();
    else if (kind === 'motion') setMotion(adjacentValue(['system', 'full', 'reduced'] as const, motionPreference, 1));
    else if (kind === 'contrast') setContrast(adjacentValue(['standard', 'high'] as const, contrastPreference, 1));
    else if (kind === 'graphics') setGraphics(adjacentValue(['auto', 'full', 'lean'] as const, graphicsPreference, 1));
    else if (kind === 'pace') setPace(adjacentValue(['cinematic', 'standard', 'snappy'] as const, pacePreference, 1));
    else if (kind === 'animationPace') setAnimationPace(adjacentValue(['relaxed', 'standard', 'fast'] as const, animationPacePreference, 1));
    else if (kind === 'textPace') setTextPace(adjacentValue(['relaxed', 'standard', 'fast'] as const, textPacePreference, 1));
    else if (kind === 'screenReader') setScreenReader(adjacentValue(['off', 'on'] as const, screenReaderPreference, 1));
    else if (kind === 'colorCues') setColorCues(adjacentValue(['standard', 'reinforced'] as const, colorCuePreference, 1));
    else if (kind === 'screenShake') setScreenShake(adjacentValue(['on', 'off'] as const, screenShakePreference, 1));
    else if (kind === 'flashEffects') setFlashEffects(adjacentValue(['full', 'reduced'] as const, flashEffectsPreference, 1));
    else if (kind === 'fastMode') setFastMode(adjacentValue(['off', 'on'] as const, fastModeValue, 1));
    else if (kind === 'rumble') setRumble(adjacentValue(['on', 'off'] as const, rumbleValue, 1));
  };
  const addSettingsObject = addTo;
  rows.forEach(([label, value, kind], index) => {
    const addTo: UiAdd = (object) => {
      if (object instanceof Phaser.GameObjects.Text) {
        object.setFontSize(UI_TYPE.primary).setData('settingsRow', index);
        object.setName(object.text === label ? 'system-settings-row-label' : 'system-settings-row-value');
      }
      rowObjects[index].push(object);
      addSettingsObject(object);
    };
    const position = rowPosition(index);
    const { cx, y, right } = position;
    addUi(addTo, scene.add.rectangle(cx, y, 502, 42, 0x0b1723, index % 2 === 0 ? 0.42 : 0.26));
    const focusZone = addUi(addTo, scene.add.rectangle(cx, y, 530, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.001)
      .setName(`system-settings-row-${index}-hit`)
      .setInteractive({ useHandCursor: kind !== 'slider' }));
    focusZone.on('pointerover', () => setFocus(index));
    focusZone.on('pointerdown', () => {
      setFocus(index);
      if (index === 0) toggleAudio();
      else if (kind === 'controls') openControlsPanel();
      else if (kind === 'coldOpen') { dependencies.playUiSound('confirm'); replayColdOpen(); }
      else if (kind === 'motion') setMotion(adjacentValue(['system', 'full', 'reduced'] as const, motionPreference, 1));
      else if (kind === 'contrast') setContrast(adjacentValue(['standard', 'high'] as const, contrastPreference, 1));
      else if (kind === 'graphics') setGraphics(adjacentValue(['auto', 'full', 'lean'] as const, graphicsPreference, 1));
      else if (kind === 'pace') setPace(adjacentValue(['cinematic', 'standard', 'snappy'] as const, pacePreference, 1));
      else if (kind === 'animationPace') setAnimationPace(adjacentValue(['relaxed', 'standard', 'fast'] as const, animationPacePreference, 1));
      else if (kind === 'textPace') setTextPace(adjacentValue(['relaxed', 'standard', 'fast'] as const, textPacePreference, 1));
      else if (kind === 'screenReader') setScreenReader(adjacentValue(['off', 'on'] as const, screenReaderPreference, 1));
      else if (kind === 'colorCues') setColorCues(adjacentValue(['standard', 'reinforced'] as const, colorCuePreference, 1));
      else if (kind === 'screenShake') setScreenShake(adjacentValue(['on', 'off'] as const, screenShakePreference, 1));
      else if (kind === 'flashEffects') setFlashEffects(adjacentValue(['full', 'reduced'] as const, flashEffectsPreference, 1));
      else if (kind === 'fastMode') setFastMode(adjacentValue(['off', 'on'] as const, fastModeValue, 1));
      else if (kind === 'rumble') setRumble(adjacentValue(['on', 'off'] as const, rumbleValue, 1));
    });
    addUi(addTo, scene.add.text(cx - 238, y, label, {
      fontFamily: UI_FONT,
      fontSize: '17px',
      fontStyle: UI_BOLD,
      color: UI_FIELD.text,
    }).setOrigin(0, 0.5));
    if (kind === 'slider') {
      const slider = label === 'Music'
        ? { value: audioSnapshot.musicVolume, color: UI_FIELD.cyan, name: 'music', set: setMusicVolume }
        : label === 'SFX'
          ? { value: audioSnapshot.sfxVolume, color: UI_FIELD.gold, name: 'sfx', set: setSfxVolume }
          : label === 'Card Voices'
            ? { value: audioSnapshot.voiceVolume, color: UI_FIELD.brass, name: 'voices', set: setVoiceVolume }
            : { value: audioSnapshot.ambienceVolume, color: UI_FIELD.green, name: 'ambience', set: setAmbienceVolume };
      renderSettingsVolumeSlider(
        scene,
        addTo,
        right - 214,
        y,
        254,
        slider.value,
        slider.color,
        (next) => {
          setFocus(index);
          slider.set(next);
        },
        `system-settings-${slider.name}-slider-hit`,
        dependencies,
      );
      addUi(addTo, scene.add.text(right - 62, y, value, {
        fontFamily: UI_FONT,
        fontSize: '16px',
        fontStyle: UI_BOLD,
        color: UI_FIELD.text,
        align: 'right',
      }).setOrigin(1, 0.5));
    } else if (kind === 'motion') {
      renderSettingsMotionSwitch(scene, addTo, right - 184, y, motion.preference, () => {
        setFocus(index);
        setMotion(adjacentValue(['system', 'full', 'reduced'] as const, motionPreference, 1));
      }, dependencies);
      addUi(addTo, scene.add.text(right - 62, y, value, {
        fontFamily: UI_FONT,
        fontSize: '16px',
        fontStyle: UI_BOLD,
        color: motion.reduced ? '#e4ca93' : UI_FIELD.text,
        align: 'right',
      }).setOrigin(1, 0.5));
    } else if (kind === 'pace') {
      renderSettingsCombatPaceSwitch(scene, addTo, right - 184, y, pace, () => {
        setFocus(index);
        setPace(adjacentValue(['cinematic', 'standard', 'snappy'] as const, pacePreference, 1));
      }, dependencies);
      addUi(addTo, scene.add.text(right - 62, y, value, {
        fontFamily: UI_FONT,
        fontSize: '16px',
        fontStyle: UI_BOLD,
        color: UI_FIELD.text,
        align: 'right',
      }).setOrigin(1, 0.5));
    } else if (kind === 'animationPace') {
      const toggle = addSystemSettingsToggleFrame(scene, addTo, right - 144, y, 176, 42, {
        alpha: 0.7,
        tint: animationPace === 'standard' ? undefined : 0x0b1723,
      }, dependencies);
      const animationHit = addUi(addTo, scene.add.rectangle(right - 144, y, 276, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.001)
        .setName('system-settings-animation-pace-toggle-hit')
        .setInteractive({ useHandCursor: true }));
      animationHit.on('pointerdown', () => {
        setFocus(index);
        setAnimationPace(adjacentValue(['relaxed', 'standard', 'fast'] as const, animationPacePreference, 1));
      });
      if (toggle) toggle.setName('system-settings-animation-pace-frame');
      addUi(addTo, scene.add.text(right - 62, y, value, {
        fontFamily: UI_FONT,
        fontSize: '17px',
        fontStyle: UI_BOLD,
        color: UI_FIELD.text,
        align: 'right',
      }).setOrigin(1, 0.5));
    } else if (kind === 'contrast') {
      renderSettingsContrastSwitch(scene, addTo, right - 144, y, contrast.preference, () => {
        setFocus(index);
        setContrast(adjacentValue(['standard', 'high'] as const, contrastPreference, 1));
      }, dependencies);
      addUi(addTo, scene.add.text(right - 62, y, value, {
        fontFamily: UI_FONT,
        fontSize: '17px',
        fontStyle: UI_BOLD,
        color: contrast.highContrast ? UI_CYAN : UI_FIELD.text,
        align: 'right',
      }).setOrigin(1, 0.5));
    } else if (kind === 'graphics') {
      renderSettingsGraphicsQualitySwitch(scene, addTo, right - 184, y, graphics.preference, () => {
        setFocus(index);
        setGraphics(adjacentValue(['auto', 'full', 'lean'] as const, graphicsPreference, 1));
      }, dependencies);
      addUi(addTo, scene.add.text(right - 62, y, value, {
        fontFamily: UI_FONT,
        fontSize: '16px',
        fontStyle: UI_BOLD,
        color: graphics.lean ? '#e4ca93' : UI_FIELD.text,
        align: 'right',
      }).setOrigin(1, 0.5));
    } else {
      const toggleFrame = addSystemSettingsToggleFrame(scene, addTo, right - 144, y, 176, 42, {
        alpha: label === 'Audio' && dependencies.audio.isMuted() ? 0.52 : 0.7,
        tint: (label === 'Audio' && !dependencies.audio.isMuted())
          || (kind === 'screenReader' && screenReader.enabled)
          || (kind === 'colorCues' && colorCues.reinforced)
          || (kind === 'screenShake' && screenShake.enabled)
          || (kind === 'flashEffects' && flashEffects.reduced)
          || (kind === 'fastMode' && fastMode === 'on')
          || (kind === 'rumble' && rumble.enabled)
          ? 0x0b1723
          : undefined,
      }, dependencies);
      const valueText = addUi(addTo, scene.add.text(right - (label === 'Audio' ? 96 : 62), y, value, {
        fontFamily: UI_FONT,
        fontSize: '17px',
        fontStyle: UI_BOLD,
        color: UI_FIELD.text,
        align: 'right',
      }).setOrigin(1, 0.5));
      if (label === 'Audio') {
        audioValueText = valueText.setName('system-settings-audio-value');
        audioToggleFrame = toggleFrame;
      }
      if (kind === 'controls') controlsValueText = valueText;
      if (kind === 'coldOpen') coldOpenValueText = valueText;
    }
    if (kind !== 'slider' && label !== 'Audio') addUi(addTo, scene.add.text(right - 28, y, '›', {
      fontFamily: UI_FONT, fontSize: '20px', color: UI_CYAN,
    }).setOrigin(0.5));
  });

  const initialFocusPosition = rowPosition(focusIndex);
  focusRing = addUi(addTo, scene.add.rectangle(initialFocusPosition.cx, initialFocusPosition.y, 536, MIN_SUPPORTED_TOUCH_TARGET, 0x86b1be, 0.04)
    .setStrokeStyle(2, UI_FIELD.cyan, 0.96)
    .setName('system-settings-focus-ring'));
  const audioPosition = rowPosition(0);
  dependencies.renderAudioToggleControl(scene, (object) => {
    rowObjects[0].push(object);
    addTo(object);
  }, audioPosition.right - 48, audioPosition.y, () => {
    setFocus(0);
    notifyAudioToggle();
  });
  sections.forEach((section, index) => {
    const x = frame.left + 226;
    const y = frame.top + 198 + index * 68;
    const button = addUi(addTo, scene.add.rectangle(x, y, 280, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.98)
      .setInteractive({ useHandCursor: true })
      .setName(`system-settings-section-${index}-hit`)
      .setData('label', section.label));
    button.on('pointerdown', () => {
      dependencies.playUiSound('confirm');
      setFocus(section.rows[0]);
    });
    sectionButtons.push(button);
    addUi(addTo, scene.add.text(x - 118, y, section.label, {
      fontFamily: UI_FONT, fontSize: UI_TYPE.primary, fontStyle: UI_BOLD, color: UI_GOLD,
    }).setOrigin(0, 0.5));
  });
  sectionDescription = addUi(addTo, scene.add.text(frame.left + 108, frame.top + 454, '', {
    fontFamily: UI_FONT, fontSize: UI_TYPE.secondary, color: UI_SOFT,
    wordWrap: { width: 340 },
  }).setName('system-settings-section-description'));
  addUi(addTo, scene.add.text(frame.cx, frame.bottom - 32, '↑ / ↓ / Tab: move  ·  ← / →: adjust  ·  PgUp / PgDn or LB / RB: section', {
    fontFamily: UI_FONT, fontSize: UI_TYPE.secondary, color: UI_CYAN,
    align: 'center', fixedWidth: 1040,
  }).setOrigin(0.5).setName('system-settings-navigation-hint'));
  setFocus(focusIndex);
  renderQuietMenuButton(scene, addTo, frame.left + 226, frame.bottom - 82, 280, scene.scale.isFullscreen ? 'Windowed' : 'Full Screen', () => {
    dependencies.playUiSound('confirm');
    options.onToggleFullscreen();
  });

  const controlsPageKey = controlPanelPageRegistryKey(scene);
  const controlsFocusKey = controlPanelFocusRegistryKey(scene);
  let controlsPanel: Phaser.GameObjects.Container | undefined;
  let controlsFocusRing: Phaser.GameObjects.Rectangle | undefined;
  let controlsRowFrames: Array<Phaser.GameObjects.Rectangle | undefined> = [];
  const restingControlsRowFrameAlpha = (index: number) => index % 2 === 0 ? 0.42 : 0.28;
  let controlsPage: ControlBindingPage = scene.registry.get(controlsPageKey) === 'utility' ? 'utility' : 'play';
  let controlsFocusIndex = Number(scene.registry.get(controlsFocusKey));
  if (!Number.isFinite(controlsFocusIndex)) controlsFocusIndex = 0;
  controlsFocusIndex = Math.round(clamp(controlsFocusIndex, 0, 6));
  const storedCaptureAction = scene.registry.get(controlsCaptureKey);
  let captureAction = reopenControlsPanel
    && CONTROL_BINDING_DEFINITIONS.some((definition) => definition.action === storedCaptureAction)
      ? storedCaptureAction as ControlAction
      : undefined;
  let controlsStatus = '';
  let renderControlsPanel = () => {};

  const pageDefinitions = () => CONTROL_BINDING_DEFINITIONS.filter((definition) => definition.page === controlsPage);
  const controlsFocusGeometry = (index: number, controlFrame: FieldFrame) => index < 6
    ? { x: controlFrame.cx, y: controlFrame.top + 200 + index * MIN_SUPPORTED_TOUCH_TARGET, width: 566, height: MIN_SUPPORTED_TOUCH_TARGET }
    : { x: controlFrame.cx, y: controlFrame.bottom - 58, width: 196, height: 58 };

  const updateControlsValue = () => {
    rows[controlsRowIndex][1] = controlBindingsAreDefault() ? 'Default' : 'Custom';
    controlsValueText?.setText(rows[controlsRowIndex][1]);
  };

  const setControlsFocus = (index: number, controlFrame?: FieldFrame) => {
    controlsFocusIndex = (index + 7) % 7;
    scene.registry.set(controlsFocusKey, controlsFocusIndex);
    if (!controlsFocusRing || !controlFrame) return;
    const geometry = controlsFocusGeometry(controlsFocusIndex, controlFrame);
    controlsFocusRing.setPosition(geometry.x, geometry.y).setSize(geometry.width, geometry.height);
    controlsFocusRing.setDisplaySize(geometry.width, geometry.height);
    const definition = pageDefinitions()[controlsFocusIndex];
    controlsFocusRing.setData('index', controlsFocusIndex);
    controlsFocusRing.setData('label', definition?.label ?? 'Reset Defaults');
    controlsRowFrames.forEach((rowFrame, rowIndex) => {
      rowFrame?.setAlpha(rowIndex === controlsFocusIndex ? 0.82 : restingControlsRowFrameAlpha(rowIndex));
    });
  };

  const closeControlsPanel = (playSound = true) => {
    const wasOpen = Boolean(controlsPanel?.active) || Boolean(scene.registry.get(controlsPanelKey));
    captureAction = undefined;
    scene.registry.remove(controlsCaptureKey);
    scene.registry.set(controlsPanelKey, false);
    controlsPanel?.destroy(true);
    controlsPanel = undefined;
    controlsFocusRing = undefined;
    if (wasOpen) {
      if (focusRing?.active) focusRing.setVisible(true);
      setFocus(controlsRowIndex);
      if (playSound) birdAudio.play('ui.cancel');
    }
  };

  const setControlsPage = (page: ControlBindingPage) => {
    if (controlsPage === page) return;
    controlsPage = page;
    controlsFocusIndex = Math.min(controlsFocusIndex, 5);
    captureAction = undefined;
    controlsStatus = '';
    scene.registry.set(controlsPageKey, page);
    scene.registry.remove(controlsCaptureKey);
    dependencies.playUiSound('confirm');
    renderControlsPanel();
  };

  const beginControlCapture = (action: ControlAction) => {
    captureAction = action;
    controlsStatus = `Listening for ${controlActionLabel(action)}`;
    scene.registry.set(controlsCaptureKey, action);
    dependencies.playUiSound('confirm');
    renderControlsPanel();
  };

  const resetAllControls = () => {
    const persisted = resetControlBindings();
    captureAction = undefined;
    controlsStatus = persisted ? 'Default keyboard bindings restored' : 'Defaults applied for this session only. Could not save.';
    scene.registry.remove(controlsCaptureKey);
    updateControlsValue();
    refreshSaveHint();
    dependencies.playUiSound('confirm');
    renderControlsPanel();
  };

  const activateControlsFocus = () => {
    const definition = pageDefinitions()[controlsFocusIndex];
    if (definition) beginControlCapture(definition.action);
    else resetAllControls();
  };

  renderControlsPanel = () => {
    controlsPanel?.destroy(true);
    scene.registry.get(`birdsquad.settingsDetail.${scene.scene.key}`).controlsStatus = controlsStatus;
    const panel = scene.add.container(0, 0).setName('system-controls-panel');
    controlsPanel = addUi(addTo, panel);
    controlsRowFrames = [];
    const addPanel: UiAdd = (object) => {
      if (object instanceof Phaser.GameObjects.Text) object.setFontSize(
        Math.max(UI_TYPE.secondary, Number.parseFloat(String(object.style.fontSize))),
      );
      panel.add(object);
    };
    addUi(addPanel, scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x0b1723, 1)
      .setInteractive({ useHandCursor: false })
      .setName('system-controls-modal-backdrop'));
    const controlFrame = renderQuietMenuPanel(scene, addPanel, 760, 660);
    panel.setData('frame', controlFrame);
    addUi(addPanel, scene.add.text(controlFrame.left + 97, controlFrame.top + 42, 'Controls', {
      fontFamily: UI_FONT,
      fontSize: '32px',
      fontStyle: UI_BOLD,
      color: UI_FIELD.text,
    }));
    addUi(addPanel, scene.add.text(controlFrame.left + 97, controlFrame.top + 84, 'Keyboard bindings  /  Controller: Standard', {
      fontFamily: UI_FONT,
      fontSize: '14px',
      fontStyle: UI_BOLD,
      color: UI_CYAN,
    }));
    renderQuietMenuButton(scene, addPanel, controlFrame.right - 149, controlFrame.top + 70, 104, 'Close', () => closeControlsPanel());

    (['play', 'utility'] as const).forEach((page, index) => {
      const x = controlFrame.cx - 96 + index * 192;
      const active = page === controlsPage;
      addSystemSettingsToggleFrame(scene, addPanel, x, controlFrame.top + 132, 174, 40, {
        alpha: active ? 0.84 : 0.5,
        tint: active ? 0x0b1723 : undefined,
      }, dependencies);
      const hit = addUi(addPanel, scene.add.rectangle(x, controlFrame.top + 132, 180, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.001)
        .setName(`system-controls-${page}-tab-hit`)
        .setInteractive({ useHandCursor: true }));
      hit.on('pointerdown', () => setControlsPage(page));
      addUi(addPanel, scene.add.text(x, controlFrame.top + 132, page === 'play' ? 'Play' : 'Utility', {
        fontFamily: UI_FONT,
        fontSize: UI_TYPE.primary,
        fontStyle: UI_BOLD,
        color: active ? UI_CYAN : UI_FIELD.muted,
      }).setOrigin(0.5));
    });

    const definitions = pageDefinitions();
    definitions.forEach((definition, index) => {
      const y = controlFrame.top + 200 + index * MIN_SUPPORTED_TOUCH_TARGET;
      addUi(addPanel, scene.add.rectangle(controlFrame.cx, y, 548, 42, 0x0b1723, index % 2 === 0 ? 0.42 : 0.26));
      const rowFrame = addSystemSettingsRowFrame(scene, addPanel, controlFrame.cx, y, 566, MIN_SUPPORTED_TOUCH_TARGET, {
        alpha: restingControlsRowFrameAlpha(index),
      }, dependencies);
      rowFrame?.setName(`system-controls-row-frame-${index}`);
      controlsRowFrames[index] = rowFrame;
      const hit = addUi(addPanel, scene.add.rectangle(controlFrame.cx, y, 566, MIN_SUPPORTED_TOUCH_TARGET, 0x0b1723, 0.001)
        .setName(`system-controls-binding-${definition.action}-hit`)
        .setInteractive({ useHandCursor: true }));
      hit.on('pointerover', () => setControlsFocus(index, controlFrame));
      hit.on('pointerdown', () => {
        setControlsFocus(index, controlFrame);
        beginControlCapture(definition.action);
      });
      addUi(addPanel, scene.add.text(controlFrame.left + 126, y, definition.label, {
        fontFamily: UI_FONT,
        fontSize: UI_TYPE.primary,
        fontStyle: UI_BOLD,
        color: UI_FIELD.text,
      }).setOrigin(0, 0.5));
      addSystemSettingsToggleFrame(scene, addPanel, controlFrame.cx + 173, y, 196, 40, {
        alpha: captureAction === definition.action ? 0.9 : 0.68,
        tint: captureAction === definition.action ? 0xffefc4 : 0x0b1723,
      }, dependencies);
      addUi(addPanel, scene.add.text(controlFrame.cx + 173, y, captureAction === definition.action ? 'Press a key' : controlBindingLabel(definition.action), {
        fontFamily: UI_FONT,
        fontSize: UI_TYPE.primary,
        fontStyle: UI_BOLD,
        color: captureAction === definition.action ? UI_GOLD : UI_CYAN,
        align: 'center',
      }).setOrigin(0.5));
    });

    addUi(addPanel, scene.add.text(controlFrame.cx, controlFrame.bottom - 118, controlsStatus, {
      fontFamily: UI_FONT,
      fontSize: '12px',
      fontStyle: UI_BOLD,
      color: captureAction ? UI_GOLD : UI_SOFT,
      align: 'center',
      wordWrap: { width: 520 },
    }).setOrigin(0.5));

    renderQuietMenuButton(scene, addPanel, controlFrame.cx, controlFrame.bottom - 58, 190, 'Reset Defaults', resetAllControls);
    const resetGeometry = controlsFocusGeometry(6, controlFrame);
    const resetHit = addUi(addPanel, scene.add.rectangle(resetGeometry.x, resetGeometry.y, resetGeometry.width, resetGeometry.height, 0x0b1723, 0.001)
      .setName('system-controls-reset-hit')
      .setInteractive({ useHandCursor: true }));
    resetHit.on('pointerover', () => setControlsFocus(6, controlFrame));
    resetHit.on('pointerdown', () => {
      setControlsFocus(6, controlFrame);
      resetAllControls();
    });

    const geometry = controlsFocusGeometry(controlsFocusIndex, controlFrame);
    controlsFocusRing = addUi(addPanel, scene.add.rectangle(geometry.x, geometry.y, geometry.width, geometry.height, 0x86b1be, 0.04)
      .setStrokeStyle(2, UI_FIELD.cyan, 0.98)
      .setName('system-controls-focus-ring'));
    setControlsFocus(controlsFocusIndex, controlFrame);
  };

  openControlsPanel = (playSound = true) => {
    if (controlsPanel?.active) return;
    setFocus(controlsRowIndex);
    focusRing?.setVisible(false);
    scene.registry.set(controlsPanelKey, true);
    scene.registry.set(controlsPageKey, controlsPage);
    if (playSound) dependencies.playUiSound('confirm');
    renderControlsPanel();
  };
  if (reopenControlsPanel) openControlsPanel(false);

  const onKeyDown = (event: KeyboardEvent) => {
    if (cleanedUp || !lifecycle.active || !scene.sys.settings.active) return;
    let handled = true;
    if (controlsPanel?.active) {
      if (captureAction) {
        if (event.code === 'Escape' && captureAction !== 'back') {
          captureAction = undefined;
          controlsStatus = 'Binding unchanged';
          scene.registry.remove(controlsCaptureKey);
          birdAudio.play('ui.cancel');
          renderControlsPanel();
        } else if (!isBindableControlCode(event.code)) {
          controlsStatus = `${controlCodeLabel(event.code)} is reserved`;
          dependencies.playUiSound('locked');
          renderControlsPanel();
        } else {
          const action = captureAction;
          const update = setControlBinding(action, event.code);
          captureAction = undefined;
          scene.registry.remove(controlsCaptureKey);
          if (update) {
            controlsStatus = !update.persisted ? 'Binding applied for this session only. Could not save.' : update.swappedAction
              ? `${controlActionLabel(action)}: ${controlCodeLabel(event.code)}  /  swapped with ${controlActionLabel(update.swappedAction)}`
              : `${controlActionLabel(action)}: ${controlCodeLabel(event.code)}`;
            updateControlsValue();
            refreshSaveHint();
            dependencies.playUiSound('confirm');
          }
          renderControlsPanel();
        }
      } else if (event.key === 'ArrowUp') setControlsFocus(controlsFocusIndex - 1, controlsPanel.getData('frame'));
      else if (event.key === 'ArrowDown') setControlsFocus(controlsFocusIndex + 1, controlsPanel.getData('frame'));
      else if (event.key === 'Tab') setControlsFocus(controlsFocusIndex + (event.shiftKey ? -1 : 1), controlsPanel.getData('frame'));
      else if (event.key === 'ArrowLeft' || matchesControlAction(event, 'previous')) {
        if (controlsFocusIndex >= 6) setControlsFocus(6, controlsPanel.getData('frame'));
        else setControlsPage(controlsPage === 'play' ? 'utility' : 'play');
      } else if (event.key === 'ArrowRight' || matchesControlAction(event, 'next')) {
        if (controlsFocusIndex >= 6) setControlsFocus(6, controlsPanel.getData('frame'));
        else setControlsPage(controlsPage === 'play' ? 'utility' : 'play');
      } else if (event.key === 'Enter' || event.key === ' ' || matchesControlAction(event, 'confirm')) activateControlsFocus();
      else if (event.key === 'Escape' || matchesControlAction(event, 'back')) closeControlsPanel();
      else handled = false;
    } else if (event.key === 'PageUp') changeSection(-1);
    else if (event.key === 'PageDown') changeSection(1);
    else if (event.key === 'ArrowUp') moveFocus(-1);
    else if (event.key === 'ArrowDown') moveFocus(1);
    else if (event.key === 'Tab') moveFocus(event.shiftKey ? -1 : 1);
    else if (event.key === 'ArrowLeft' || matchesControlAction(event, 'previous')) adjustFocused(-1);
    else if (event.key === 'ArrowRight' || matchesControlAction(event, 'next')) adjustFocused(1);
    else if (event.key === 'Enter' || event.key === ' ' || matchesControlAction(event, 'confirm')) activateFocused();
    else if (event.key === 'Escape' || matchesControlAction(event, 'back')) dismissSettingsOverlay();
    else if (matchesControlAction(event, 'mute')) toggleAudio();
    else if (matchesControlAction(event, 'fullscreen')) options.onToggleFullscreen();
    else handled = false;
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  const onGamepadDown = (_pad: Phaser.Input.Gamepad.Gamepad, button: Phaser.Input.Gamepad.Button) => {
    if (recoveryOwnsInput()) return;
    if (cleanedUp || !lifecycle.active || !scene.sys.settings.active) return;
    if (controlsPanel?.active) {
      const controlFrame = controlsPanel.getData('frame') as FieldFrame;
      if (captureAction && button.index === 1) {
        captureAction = undefined;
        controlsStatus = 'Binding unchanged';
        scene.registry.remove(controlsCaptureKey);
        birdAudio.play('ui.cancel');
        renderControlsPanel();
      } else if (!captureAction && button.index === 12) setControlsFocus(controlsFocusIndex - 1, controlFrame);
      else if (!captureAction && button.index === 13) setControlsFocus(controlsFocusIndex + 1, controlFrame);
      else if (!captureAction && button.index === 14) {
        if (controlsFocusIndex >= 6) setControlsFocus(6, controlFrame);
        else setControlsPage(controlsPage === 'play' ? 'utility' : 'play');
      } else if (!captureAction && button.index === 15) {
        if (controlsFocusIndex >= 6) setControlsFocus(6, controlFrame);
        else setControlsPage(controlsPage === 'play' ? 'utility' : 'play');
      } else if (!captureAction && button.index === 0) activateControlsFocus();
      else if (!captureAction && button.index === 1) closeControlsPanel();
      return;
    }
    if (button.index === 4) changeSection(-1);
    else if (button.index === 5) changeSection(1);
    else if (button.index === 12) moveFocus(-1);
    else if (button.index === 13) moveFocus(1);
    else if (button.index === 14) adjustFocused(-1);
    else if (button.index === 15) adjustFocused(1);
    else if (button.index === 0) activateFocused();
    else if (button.index === 1) dismissSettingsOverlay();
  };
  scene.input.keyboard?.on('keydown', onKeyDown);
  scene.input.gamepad?.on('down', onGamepadDown);
  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    scene.input.keyboard?.off('keydown', onKeyDown);
    scene.input.gamepad?.off('down', onGamepadDown);
    controlsPanel?.destroy(true);
    controlsPanel = undefined;
    controlsFocusRing = undefined;
    if (settingsInputCleanups.get(scene) === cleanup) {
      scene.registry.set(settingsInputKey, false);
      settingsInputCleanups.delete(scene);
    }
    lifecycle.off(Phaser.GameObjects.Events.DESTROY, cleanup);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onSceneShutdown);
  };
  const onSceneShutdown = () => {
    cleanup();
  };
  settingsInputCleanups.set(scene, cleanup);
  lifecycle.once(Phaser.GameObjects.Events.DESTROY, cleanup);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onSceneShutdown);
}

export function renderHowToPlayOverlay(
  scene: Phaser.Scene,
  addTo: UiAdd,
  options: HowToPlayOverlayOptions,
  dependencies: SystemOverlayDependencies,
) {
  addTo = overlayEntrance(scene, 'how-to-play', addTo);
  const lifecycle = addUi(addTo, scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x0b1723, 1)
    .setInteractive({ useHandCursor: false }).setName('how-to-play-actions'));
  overlayAmbience(lifecycle, 'how-to-play');
  const frame = renderQuietMenuPanel(scene, addTo, 1160, 660);
  addUi(addTo, scene.add.text(168, 98, 'How to Play', {
    fontFamily: TOKEN_DISPLAY_FONT, fontSize: '40px', color: UI_FIELD.text,
  }).setResolution(2));
  const termsPage = options.page === 'terms';
  addUi(addTo, scene.add.text(168, 158, termsPage
    ? 'Key terms, basics first. Each themed name has a plain gloss.'
    : 'Build a flock. Find your rhythm. Make every choice count.', {
    fontFamily: UI_FONT, fontSize: UI_TYPE.primary, color: UI_SOFT, wordWrap: { width: 940 },
  }).setResolution(2).setName('guide-download-status'));
  const close = renderQuietMenuButton(scene, addTo, frame.right - 82, 94, 104, 'Close',
    () => { birdAudio.play('ui.cancel'); options.onClose(); });
  const pageLabel = termsPage ? 'Core loop' : 'Key terms';
  const pageToggle = options.onPage
    ? renderQuietMenuButton(scene, addTo, frame.right - 238, 94, 180, pageLabel,
      () => options.onPage?.(termsPage ? 'loop' : 'terms'))
    : undefined;
  pageToggle?.setData('page', termsPage ? 'terms' : 'loop');

  if (termsPage) {
    renderHowToPlayTerms(scene, addTo, frame);
    const missing = HOW_TO_PLAY_TERMS.map((term) => term.icon).filter((id) => !scene.textures.exists(iconKey(id)));
    if (missing.length && options.onMissingIcons && !termIconRequests.has(scene)) {
      termIconRequests.add(scene);
      options.onMissingIcons(missing);
    }
  } else renderHowToPlayLoop(scene, addTo, frame);

  const tips: Array<[string, string]> = [
    [
      'Quick keys',
      `${controlBindingLabel('roost')} Roost  |  ${controlBindingLabel('confirm')} Confirm  |  1-9 Cards  |  ${controlBindingLabel('skipReward')} Skip  |  ${controlBindingLabel('mute')} Mute`,
    ],
    ['Waymarks', `Shift+${controlBindingLabel('skipReward')} or RT: read your Waymarks without spending a turn.`],
  ];
  renderHowToPlayTips(scene, addTo, frame, tips);

  const guideLabel = options.guide.enabled && !options.guide.completed ? 'Skip Guide' : 'Replay Guide';
  const guide = renderQuietMenuButton(scene, addTo, options.onPractice ? 752 : frame.cx, frame.bottom - 42, 190, guideLabel, options.onGuideAction);
  const actions = [{ hit: guide, label: guideLabel, run: options.onGuideAction }, { hit: close, label: 'Close', run: options.onClose }];
  if (pageToggle) actions.push({ hit: pageToggle, label: pageLabel, run: () => options.onPage?.(termsPage ? 'loop' : 'terms') });
  if (options.onPractice) {
    const practice = renderQuietMenuButton(scene, addTo, 526, frame.bottom - 42, 230, 'Practice lessons', options.onPractice, true);
    actions.unshift({ hit: practice, label: 'Practice lessons', run: options.onPractice });
  }
  bindActionFocus(scene, lifecycle, actions, options.onClose, { exclusive: true, initialIndex: options.initialFocus });
}

/** Map-1 core terms, basics to advanced. Icons appear once their art is loaded. */
const termIconRequests = new WeakSet<Phaser.Scene>();
const HOW_TO_PLAY_TERMS: Array<{ title: string; icon: UiIconId; body: string }> = [
  { title: 'Cohesion (flock HP)', icon: 'flock-heart', body: 'Your health. At 0 the run ends; healing restores it.' },
  { title: 'Wingbeats (energy)', icon: 'wingbeats', body: 'Spend them to play cards. They refill each turn.' },
  { title: 'Cover (block)', icon: 'cover-shield', body: 'Absorbs hits before Cohesion. Clears next turn.' },
  { title: 'Roost (end turn)', icon: 'roost-nest', body: 'Enemies act, then you draw a fresh hand.' },
  { title: 'Flow / Surge / Scatter', icon: 'codex-momentum-medallion', body: 'Cards build Flow; full Flow is Surge. Low Cohesion: Scatter.' },
  { title: 'Resonance', icon: 'resonance-battery', body: 'A combo charge you bank, then spend on payoffs.' },
  { title: 'Winded (weak)', icon: 'codex-pressure-medallion', body: 'Its attacks deal 25% less while stacks last.' },
  { title: 'Open Sky (vulnerable)', icon: 'open-sky-medallion', body: 'Exposed: incoming attacks hit harder for a while.' },
  { title: 'Molt', icon: 'codex-molt-medallion', body: 'One turn of cheaper, alternate cards. Then Open Sky.' },
  { title: 'Preen (upgrade)', icon: 'preen-kit', body: 'Improve a card for this run at Nests and markets.' },
  { title: 'Waymarks (relics)', icon: 'waymark-compass', body: 'Lasting run modifiers that trigger on their own.' },
  { title: 'Supplies (consumables)', icon: 'supply-pouch', body: 'Single-use tools for a fight or the route.' },
];

function renderHowToPlayTerms(scene: Phaser.Scene, addTo: UiAdd, frame: FieldFrame) {
  HOW_TO_PLAY_TERMS.forEach((term, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const left = frame.left + 108 + column * 340;
    const top = frame.top + 172 + row * 86;
    const key = iconKey(term.icon);
    let textLeft = left;
    if (scene.textures.exists(key)) {
      setTextureFilter(scene.textures.get(key), Phaser.Textures.FilterMode.LINEAR);
      addUi(addTo, scene.add.image(left + 14, top + 13, key).setDisplaySize(28, 28)
        .setName('how-to-play-term-icon').setData('icon', term.icon));
      textLeft = left + 38;
    }
    addUi(addTo, scene.add.text(textLeft, top, term.title, {
      fontFamily: UI_FONT,
      fontSize: UI_TYPE.secondary,
      fontStyle: UI_BOLD,
      color: UI_FIELD.warm,
      fixedWidth: 296 - (textLeft - left),
      maxLines: 1,
    }).setResolution(2).setName('how-to-play-term-title').setData('order', index + 1));
    addUi(addTo, scene.add.text(left, top + 30, term.body, {
      fontFamily: UI_FONT,
      fontSize: UI_TYPE.secondary,
      color: '#c5d1d8',
      lineSpacing: 1,
      wordWrap: { width: 296 },
    }).setResolution(2).setName('how-to-play-term-body'));
  });
}

function renderHowToPlayTips(scene: Phaser.Scene, addTo: UiAdd, frame: FieldFrame, tips: Array<[string, string]>) {
  tips.forEach(([label, value], index) => {
    const y = frame.bottom - 124 + index * 30;
    const textAccent = index % 2 === 0 ? UI_CYAN : UI_GOLD;
    addUi(addTo, scene.add.text(frame.left + 108, y, label, {
      fontFamily: UI_FONT,
      fontSize: UI_TYPE.secondary,
      fontStyle: UI_BOLD,
      color: textAccent,
      fixedWidth: 118,
      maxLines: 1,
    }).setOrigin(0, 0.5).setResolution(2).setName('how-to-play-tip-label'));
    addUi(addTo, scene.add.text(frame.left + 234, y, value, {
      fontFamily: UI_FONT,
      fontSize: UI_TYPE.secondary,
      color: UI_FIELD.text,
      fixedWidth: 804,
      maxLines: 1,
    }).setOrigin(0, 0.5).setResolution(2).setName('how-to-play-tip-value'));
  });
}

function renderHowToPlayLoop(scene: Phaser.Scene, addTo: UiAdd, frame: FieldFrame) {
  const cards = [
    {
      title: '1 / Plan the Route',
      icon: 'route-pin',
      accent: UI_FIELD.cyan,
      body: 'Compare GAIN and RISK. Choose fights, healing, or a Market to suit your current flock.',
    },
    {
      title: '2 / Read, Play, Roost',
      icon: 'release-card',
      accent: UI_FIELD.danger,
      body: 'Read enemy intent. Spend Wingbeats (energy) on cards; Cover (block) protects Cohesion (flock HP). Roost ends your turn.',
    },
    {
      title: '3 / Add or Skip',
      icon: 'draw-stack',
      accent: UI_FIELD.green,
      body: 'Inspect rewards for fit. Adding changes your draw pool and Flock Stats. Skip keeps the deck and grants Scrap.',
    },
    {
      title: '4 / Preen a Card',
      icon: 'preen-kit',
      accent: UI_FIELD.brass,
      body: 'Preen (upgrade): compare the exact change before choosing. It improves a card for this flight without adding a copy.',
    },
    {
      title: '5 / Shape Your Deck',
      icon: 'flock-heart',
      accent: UI_FIELD.green,
      body: 'Review your deck on the route. Balance damage, Cover, and recovery; leave room to try new combinations.',
    },
    {
      title: '6 / Learn and Fly Again',
      icon: 'record-medallion',
      accent: UI_FIELD.cyan,
      body: 'Your collection record persists. Flight upgrades do not. Review the result, then try another plan.',
    },
  ];
  cards.forEach((card, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const x = frame.left + 256 + column * 340;
    const y = frame.top + 254 + row * 164;
    addUi(addTo, scene.add.rectangle(x, y - 62, 296, 1, 0x334954).setName('how-to-play-topic-rule'));
    addUi(addTo, scene.add.text(x - 148, y - 48, card.title, {
      fontFamily: UI_FONT,
      fontSize: UI_TYPE.primary,
      fontStyle: UI_BOLD,
      color: UI_FIELD.warm,
    }).setResolution(2).setName('how-to-play-readable'));
    addUi(addTo, scene.add.text(x - 148, y - 14, card.body, {
      fontFamily: UI_FONT,
      fontSize: UI_TYPE.secondary,
      color: '#c5d1d8',
      lineSpacing: 2,
      wordWrap: { width: 296 },
    }).setResolution(2).setName('how-to-play-readable'));
  });
}
