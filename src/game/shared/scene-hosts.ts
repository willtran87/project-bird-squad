import type Phaser from 'phaser';
import type { BattleFxMoteOptions } from '../battle/fx-presenter';
import type { FlywayState, newFlightCombat, PreenBranch } from '../flyway-rules';
import type { Capstone } from '../signature-capstones';
import type { signaturePhase } from '../signature-fights';
import type { EnemyMove, RouteNode } from '../types';
import type { CombatDiscardChoice, CombatReturnChoice } from './lazy-modules';
import type {
  BattleSceneData,
  Card,
  Enemy,
  EnemyMotionCue,
  EnemyTurnBeat,
  Flock,
  GameMode,
  InspectOverlay,
  RunState,
  SavedCard,
} from './runtime-types';
import type { TurnCheckpoint, TurnResult } from '../turn-practice';

export type FlightCombat = ReturnType<typeof newFlightCombat>;
export type SignaturePhase = ReturnType<typeof signaturePhase>;

export type FlywayPage = 'flight' | 'crew' | 'city' | 'stories' | 'journal' | 'call' | 'workshop' | 'gift';

export interface PreenCandidateCard {
  id: string;
  upgraded?: boolean;
  preenBranch?: PreenBranch;
}

export interface CombatMotionFocus {
  cardId: string;
  instanceId: string;
  name: string;
  bird: string;
  target: string;
  style: string;
  phase: string;
  active: boolean;
}

export interface CombatMotionPayoff {
  text: string;
  detail: string;
  until: number;
  cardId: string;
  results: string[];
}

export interface TimedSceneReaction {
  text: string;
  detail?: string;
  until: number;
}

export interface FlywaySceneHooks {
  flywayBookOpen?: boolean;
  flywayPreenRequest?: (card: PreenCandidateCard, accept: (branch: PreenBranch) => void, isCurrent?: () => boolean) => boolean;
  flywayCancelPreen?: () => void;
  openFlyway?: (page?: FlywayPage, force?: boolean) => void;
  previewCapstone?: (choice: Capstone) => void;
}

export interface WaymarkSceneHost extends Phaser.Scene {
  waymarkDrawerOpen?: boolean;
  pauseOverlayOpen?: boolean;
  settingsOverlayOpen?: boolean;
  root?: Phaser.GameObjects.Container;
  updateTextState?(): void;
}

export interface BattleWaymarkSceneHost extends WaymarkSceneHost {
  waymarkDrawerScroll: number;
  requestBattleRender(): void;
  scrollWaymarkDrawer(rows: number): void;
}

export interface CombatReadingSceneHost {
  flyway?: FlywayState;
  flightCombat: FlightCombat;
  hand: Card[];
  energy: number;
  effectiveCost(card: Card): number;
  isGuidedFirstCombat?(): boolean;
}

export interface LivingPerformancesSceneHost extends Phaser.Scene {
  mode?: GameMode;
  enemies: Enemy[];
  runLeaderId?: string;
  flywayMapIndex?: number;
  root?: Phaser.GameObjects.Container;
  fxLayer?: Phaser.GameObjects.Container;
  backdropLayer?: Phaser.GameObjects.Container;
  combatAnimationPending?: boolean;
  combatIntroActive?: boolean;
  pauseOverlayOpen?: boolean;
  settingsOverlayOpen?: boolean;
  motionFocus?: CombatMotionFocus;
  livingPerformances?: {
    ready: boolean;
    active: Array<{ bird: string; pose: string }>;
    crew: never[];
    calls: number;
    artPolicy: string;
  };
}

export interface CombatFxSceneHost extends Phaser.Scene {
  fxLayer: Phaser.GameObjects.Container;
  enemies: Enemy[];
  flock: Flock;
  mode: GameMode;
  runSeenEnemyMoves: Set<string>;
  combatRoostHandoffBursts: number;
  combatPlayerTurnRallyBursts: number;
  combatEnemyCommitmentSealBursts: number;
  fxGlowPulse(x: number, y: number, color: number, radius?: number, duration?: number, alpha?: number): void;
  fxMoteBurst(x: number, y: number, color: number, options?: BattleFxMoteOptions): void;
  enemyView(enemy: Enemy): { x: number; y: number; scale: number };
  incomingAttackDamage(enemy: Enemy): number;
  enemyMoveTimingScale(enemy: Enemy, move: EnemyMove): number;
  enemyMovePacingKey(enemy: Enemy, move: EnemyMove): string;
  combatTimingDelay(ms: number, timingScale?: number): number;
  setEnemyTurnBeat(beat: EnemyTurnBeat, move?: string, durationMs?: number): void;
  combatTurnBanner(text: string, color: string, accent: number): void;
  enemyTurnPreambleDelay(): number;
  tickOpenSkyAfterEnemyPhase(): void;
  queueOptionalCombatFxAssetLoad(): void;
  prepareEnemyMoveContext(): void;
  queueEnemyMotion(enemyId: string, cue: EnemyMotionCue, detail?: number): void;
  refreshBeatProgressBadge(): void;
  enemyAttackWindupFx(enemy: Enemy, move: EnemyMove): void;
  enemyAttackCommitmentSealFx(enemy: Enemy, move: EnemyMove): void;
  enemyAttackReleaseFx(enemy: Enemy, move: EnemyMove): void;
  resolveEnemyEffect(enemy: Enemy, effectText: string, moveLabel?: string): void;
  advanceEnemyIntent(enemy: Enemy): void;
  renderAll(): void;
  enemyAttackRecoveryAfterglowFx(enemy: Enemy, move: EnemyMove): void;
  combatRoostHandoff(x?: number, y?: number, scale?: number): void;
}

export interface FlywaySceneHost extends Phaser.Scene, FlywaySceneHooks {
  // Shared / Menu / Route / Battle optional surface
  runState?: RunState;
  flyway?: FlywayState;
  flightCombat?: FlightCombat;
  flywayMapIndex?: number;
  runLeaderId?: string;
  mode?: GameMode;
  turn?: number;
  energy?: number;
  spark?: number;
  cardsPlayedThisTurn?: number;
  currentRouteIndex?: number;
  selectedInstanceId?: string;
  selectedEnemyId?: string;
  selectedNodeId?: string;
  selectableNodeIds?: Set<string>;
  routeMarks?: string[];
  combatHistory?: string[];
  flock?: Flock;
  enemies?: Enemy[];
  hand?: Card[];
  resolvingCard?: Card;
  enemyDefeatedTurns?: Map<string, number>;
  enemyPoseGroups?: Map<string, { group: Phaser.GameObjects.Container; enemy: Enemy; scale: number }>;

  // Modal & readiness flags
  confirmExitOpen?: boolean;
  routeCommitPending?: boolean;
  pauseOverlayOpen?: boolean;
  settingsOverlayOpen?: boolean;
  settingsOverlay?: Phaser.GameObjects.Container;
  helpOverlay?: Phaser.GameObjects.Container;
  leaderTooltip?: Phaser.GameObjects.Container;
  titleRunLaunchPending?: boolean;
  codexOpening?: boolean;
  combatAnimationPending?: boolean;
  combatIntroActive?: boolean;
  discardChoice?: CombatDiscardChoice;
  returnChoice?: CombatReturnChoice;
  inspectOverlay?: InspectOverlay;
  combatCardDetail?: Phaser.GameObjects.Container;
  outcomeDetailsOpen?: boolean;
  supplyDrawerOpen?: boolean;
  waymarkDrawerOpen?: boolean;
  deckOverlayOpen?: boolean;
  flockOverlayOpen?: boolean;
  nodeChoiceOpen?: boolean;
  marketOpen?: boolean;
  pendingRouteReward?: unknown;
  cardPickerMode?: string;
  routeEssentialAssetsReady?: boolean;
  routeCheckpointIndicator?: Phaser.GameObjects.Container;
  flywayArchiveSaved?: boolean;

  // Containers
  root?: Phaser.GameObjects.Container;
  fxLayer?: Phaser.GameObjects.Container;
  backdropLayer?: Phaser.GameObjects.Container;
  handLayer?: Phaser.GameObjects.Container;

  // Practice / Turn workshop
  turnCheckpoint?: TurnCheckpoint;
  practiceTurn?: boolean;
  practiceTurnResult?: TurnResult;
  battleStartingData?: BattleSceneData;

  // Telemetry & presentation state installed by lazy modules
  flywayPresentation?: { cameos: number; suitActions: number; moltTransitions: number; impacts: number; phaseChanges: number };
  canalMarkets?: { pulses: number; active: number; phase: number; restored: boolean };
  signalSpires?: { pulses: number; active: number; restored: boolean };
  highRoost?: { dawn: number; pose: string; answers: number };
  openingDistrict?: { reactions: number; last: string };
  openingReaction?: TimedSceneReaction;
  identityAnnouncement?: TimedSceneReaction;
  identityPacing?: { decisionMs: number; animationMs: number; rewardMs: number; cleanupMs: number; signatures: number };
  motionFocus?: CombatMotionFocus;
  motionPayoff?: CombatMotionPayoff;
  signatureFight?: SignaturePhase;
  combatReading?: { text: string; detail: string; visible: boolean; kind?: string; actor?: CombatMotionFocus };
  lastFlockCard?: { id: string; name: string; turn: number };
  flockCombination?: { name: string; first: string; cardId: string };
  livingPerformances?: LivingPerformancesSceneHost['livingPerformances'];

  // Methods
  shouldChooseDistrictContract?(): boolean;
  renderAll?(): void;
  runMaxHp?(): number;
  nodeDetail?(node: RouteNode): { title: string; lesson?: string } | undefined;
  allDeckCards?(): Array<Card | SavedCard>;
  effectiveCost?(card: Card): number;
  isGuidedFirstCombat?(): boolean;
  resolvePlayableEnemyTarget?(enemyId: string): Enemy | undefined;
  activateFlywayCall?(): void;
  enterRoute?(runState: RunState): void;
  saveFlywayEnding?(): void;
  ensureOutcomeSaved?(): boolean;
}
