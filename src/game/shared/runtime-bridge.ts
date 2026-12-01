import { normalizeFlyway } from '../flyway-rules';
import { KEYWORDS } from '../keyword-definitions';
import { memoryStorageSessionActive } from '../safe-storage';
import { alphaEnemyLibrary, alphaRouteMarkLibrary, alphaRouteMarkSet, alphaSupplyLibrary, type ReserveEnemyContract } from '../runtime-data';
import type { RuntimeEnemy, RuntimeRouteMark, RuntimeSupply } from '../types';
import { banner, floatingText } from '../fx';
import { flockLeaders, getLeader, defaultLeaderId } from '../leaders';
import { difficultyMods, difficultyLabel } from '../difficulty';
import { isLeaderUnlocked, leaderUnlockHints, loadAccount, leaderMastery } from '../meta';
import { UI_BODY, UI_BOLD, UI_CYAN, UI_FIELD, UI_FONT, UI_GOLD, UI_MUTED, UI_SOFT, UI_DISPLAY_FONT as TOKEN_DISPLAY_FONT, MIN_SUPPORTED_TOUCH_TARGET } from '../theme';
import { quietButton } from '../quiet-ui';
import { queueRuntimeImageAssets, uniqueImageAssets, type RuntimeImageAsset } from '../runtime-images';
import { advanceGameTime, countTextureInGameObjects, killTweensForScene, killTweensForTree } from '../scene-runtime';
import { firstFlightGuideState, firstMoltGuideState } from '../first-flight-guide';
import { bindControlActions, controlActionForCode, controlBindingLabel, controlBindingsSnapshot } from '../input-bindings';
import { graphicsQualityState, setGraphicsQualityPreference } from '../graphics-quality';
import { colorCuePreference, colorCueState, screenShakePreference, flashEffectsPreference, setColorCuePreference, setFlashEffectsPreference, setScreenShakePreference, setVisualContrastPreference, visualContrastState } from '../visual-accessibility';
import { screenReaderPreference, screenReaderState, setScreenReaderPreference } from '../screen-reader-accessibility';
import { fitTextExcerpt } from '../text-excerpt';
import { RETAIN_PRIORITY_RULE } from '../effects/retain';
import type { ActiveCardContract, BossDossierModule, Card, CodexDataModule, CodexEnemyEntry, CodexEnemySource, CodexGlossaryTerm, CodexItemEntry, CodexItemTab, CodexSection, FlockState, MarketCardListing, MarketUtilityListing, MarketWaymarkListing, RenderPayload, TextureVisibleBounds } from './runtime-types';
import { isRunOutcome, LAZY_LOAD_FAILED, SHARED_ROUTE_SEED } from './session-config';
import { DISTRICT_CONTRACT_DEFINITIONS, KEYSTONE_AT, OVEREXTENSION_CARD_THRESHOLD, runDistrictOrdinal, runMapIndices } from './gameplay-constants';
import { animationPacePreference, animationPacingState, combatPacePreference, combatPacingState, controlsTextState, currentFlashEffectsState, currentScreenShakeState, motionPreference, motionState, prefersReducedMotion, setAnimationPacePreference, setCombatPacePreference, setMotionPreference, setTextPacePreference, settingsFocusState, syncSceneAnimationPace, textPacePreference, textPaceScale, textPacingState } from './preferences';
import { ENEMY_ATTACK_WINDUP_MS, ENEMY_FX_X, ENEMY_FX_Y, FLOCK_FX_X, FLOCK_FX_Y, FLOCK_HP_BAR, FLOW_HUD_HEIGHT, FLOW_HUD_PIP_GAP, FLOW_HUD_PIP_OFFSET, FLOW_HUD_WIDTH, FLOW_HUD_X_OFFSET, FLOW_HUD_Y_OFFSET, GAME_HEIGHT, GAME_WIDTH, HUD_MENU_PANEL, MENU_BORDER_WIDTH } from './layout-constants';
import { loadBossDossierModule, loadCodexSceneModule, registerCodexScene } from './lazy-modules';
import { addRewardRevealHaloFx, addSupplyArtImage, addWaymarkArtImage, BATTLEFIELD_ASSETS, cardArtAssets, codexUiIconIds, DEFAULT_BATTLEFIELD_ASSET, deferredHowToPlayUiIconIds, deferredMenuSettingsUiIconIds, enemyArtAssets, howToPlayUiIconIds, MARKET_KIT_ASSETS, menuSettingsUiIconIds, reserveEnemyArtAsset, ROUTE_SET_PIECE_PROFILES, supplyArtAssets, supplyCompactArtAssets, titleMenuCompactIconIds, titleMenuUiIconIds, uiIconAssets, type UiIconId, waymarkArtAssets, waymarkCompactArtAssets } from '../../art-assets';
import { addUiIconImage, queueUiIconAssets, sceneCanQueueRuntimeAssets } from './asset-loading';
import { buttonIconForLabel, collectionGoalSummary } from './ui-iconography';
import { activeMapIndex, activeSeed, buildOutcomeFlightDetailsFor, cardLibrary, currentCombatNodes, currentMap } from './run-session';
import { birdAudio } from './bird-audio-director';
import type { BattleScene } from '../../scenes/battle-scene';
import { cardsFromSave, cloneCard, createInitialRunState, getMaxUnlockedTier, hasActiveRun, loadActiveRun, loadRunHistory, playtestRating, RUN_HISTORY_KEY, sanitizeActiveRun, sanitizedPlaytestFeedback, sanitizeRunHistory } from './run-state';
import { cardCompactArtAsset, cardLabel, compactCardArtKey, displayName, isAviaryCard, isSnagCard, loadedCardArtKey, renderSnagCardBorder } from './card-presentation';
import { flockStatuses, suitAccentColor, suitFxMeta } from './combat-status';
import { activateRenderedAudioToggleControl, addRouteWaymarkScrollRailFrame, addUi, audioToggleWaveBurstState, clamp, flowHudPresentation, hideKwTooltip, keywordTooltipState, playUiSound, renderAudioToggleControl, renderCloseControl, renderFieldPanel, renderHowToPlayOverlay, renderRichText, renderSettingsMenuOverlay, showKwTooltip, type UiAdd, type UnifiedRunHudData } from './ui-helpers';
import { compactEffectSummary, compactSentenceText, formatEffects } from './effect-text';
import { aggregateFlockStats, cardStatEntries, cardStatRows, flockStatLabel } from './card-stats';
import { formatWaymarkTrigger, routeEffectTokens, routeMarkEffectText, routeMarkFamilyLabel, routeNodeTypeLabel, supplyAccent, supplyCategoryLabel, waymarkGlyph, waymarkSynergyTags } from './route-text';
import { currentMove } from './enemy-moves';

// Side-effect-free shared runtime bridge for lazy scenes and feature modules.
// Keeping these bindings separate from src/main.ts prevents Phaser boot side
// effects and circular module evaluation when importing game helpers.
export {
  aggregateFlockStats, cardsFromSave, cardStatRows, flockStatLabel, KEYSTONE_AT,
  addUi, flowHudPresentation, FLOCK_HP_BAR, FLOW_HUD_X_OFFSET, FLOW_HUD_Y_OFFSET, FLOW_HUD_WIDTH, FLOW_HUD_HEIGHT, FLOW_HUD_PIP_OFFSET, FLOW_HUD_PIP_GAP,
  addRewardRevealHaloFx,
  addRouteWaymarkScrollRailFrame, addSupplyArtImage, addUiIconImage, addWaymarkArtImage,
  SHARED_ROUTE_SEED, advanceGameTime, alphaEnemyLibrary, alphaRouteMarkLibrary, alphaRouteMarkSet, alphaSupplyLibrary,
  animationPacePreference, animationPacingState, audioToggleWaveBurstState,
  bindControlActions, birdAudio, cardArtAssets, cardCompactArtAsset, cardLabel, cardLibrary, clamp,
  collectionGoalSummary, colorCuePreference, colorCueState, combatPacePreference, combatPacingState, createInitialRunState,
  compactSentenceText, controlActionForCode, controlBindingLabel, controlBindingsSnapshot, currentMap,
  controlsTextState, currentFlashEffectsState, currentScreenShakeState,
  codexUiIconIds, compactCardArtKey, compactEffectSummary,
  countTextureInGameObjects, displayName, enemyArtAssets, flockLeaders,
  deferredHowToPlayUiIconIds, deferredMenuSettingsUiIconIds, DISTRICT_CONTRACT_DEFINITIONS,
  firstFlightGuideState, formatEffects, GAME_HEIGHT, GAME_WIDTH, getLeader, getMaxUnlockedTier, howToPlayUiIconIds,
  graphicsQualityState, hasActiveRun, hideKwTooltip, isAviaryCard, isLeaderUnlocked, isSnagCard,
  KEYWORDS, killTweensForScene, killTweensForTree, LAZY_LOAD_FAILED, leaderUnlockHints,
  loadAccount, loadActiveRun, loadBossDossierModule, loadCodexSceneModule,
  loadRunHistory, loadedCardArtKey, menuSettingsUiIconIds, motionPreference, motionState, playUiSound,
  prefersReducedMotion, sceneCanQueueRuntimeAssets,
  queueRuntimeImageAssets, queueUiIconAssets, activateRenderedAudioToggleControl,
  renderAudioToggleControl, renderCloseControl,
  renderFieldPanel, renderHowToPlayOverlay, renderRichText, renderSettingsMenuOverlay,
  renderSnagCardBorder, reserveEnemyArtAsset, ROUTE_SET_PIECE_PROFILES, routeEffectTokens, routeMarkEffectText,
  routeMarkFamilyLabel, routeNodeTypeLabel, registerCodexScene,
  sanitizeActiveRun, sanitizeRunHistory, screenReaderPreference, screenReaderState,
  buildOutcomeFlightDetailsFor, playtestRating, sanitizedPlaytestFeedback, RUN_HISTORY_KEY,
  screenShakePreference, flashEffectsPreference, settingsFocusState, setAnimationPacePreference, setColorCuePreference, setCombatPacePreference,
  setFlashEffectsPreference, setGraphicsQualityPreference, setMotionPreference, setScreenReaderPreference,
  setScreenShakePreference, setTextPacePreference, setVisualContrastPreference,
  showKwTooltip, keywordTooltipState, suitAccentColor, supplyAccent, supplyArtAssets, supplyCategoryLabel, supplyCompactArtAssets,
  HUD_MENU_PANEL, UI_BODY, UI_BOLD, UI_CYAN, UI_FIELD, UI_FONT, UI_GOLD, UI_MUTED, UI_SOFT,
  syncSceneAnimationPace, textPacePreference, textPacingState, titleMenuCompactIconIds, titleMenuUiIconIds,
  uiIconAssets, uniqueImageAssets, visualContrastState, waymarkArtAssets, waymarkCompactArtAssets, waymarkGlyph,
  waymarkSynergyTags,
  BATTLEFIELD_ASSETS, DEFAULT_BATTLEFIELD_ASSET, normalizeFlyway, memoryStorageSessionActive, difficultyMods, difficultyLabel,
  isRunOutcome, firstMoltGuideState, OVEREXTENSION_CARD_THRESHOLD, RETAIN_PRIORITY_RULE,
  flockStatuses, currentMove, currentCombatNodes, TOKEN_DISPLAY_FONT, fitTextExcerpt, activeSeed, runMapIndices,
  runDistrictOrdinal, activeMapIndex, leaderMastery, defaultLeaderId,
  ENEMY_ATTACK_WINDUP_MS, ENEMY_FX_X, ENEMY_FX_Y, FLOCK_FX_X, FLOCK_FX_Y, banner, floatingText, suitFxMeta,
  textPaceScale, MARKET_KIT_ASSETS, MENU_BORDER_WIDTH, MIN_SUPPORTED_TOUCH_TARGET, buttonIconForLabel, cardStatEntries, cloneCard, quietButton,
  formatWaymarkTrigger,
};

export type {
  ActiveCardContract, BattleScene, BossDossierModule, Card, CodexDataModule, CodexEnemyEntry, CodexEnemySource,
  CodexGlossaryTerm, CodexItemEntry, CodexItemTab, CodexSection, FlockState, MarketCardListing, MarketUtilityListing,
  MarketWaymarkListing, RenderPayload, ReserveEnemyContract, RuntimeEnemy, RuntimeImageAsset, RuntimeRouteMark,
  RuntimeSupply, TextureVisibleBounds, UiAdd, UiIconId, UnifiedRunHudData,
};
