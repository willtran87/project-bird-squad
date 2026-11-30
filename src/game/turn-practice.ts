import type { BattleScene } from '../scenes/battle-scene';
import { hashSeed } from './route-gen';
/** Same LCG as seededRng, with an explicit private checkpoint for turn practice. */
export function combatRandom(key: string) {
  let state = hashSeed(key, 0x85ebca6b) >>> 0;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 0x100000000);
  return Object.assign(random, {snapshot: () => state, restore: (value: number) => { state = value >>> 0; }});
}
type SplitWords<S extends string, Acc extends string[] = []> =
  S extends `${infer Head} ${infer Tail}` ? SplitWords<Tail, [...Acc, Head]> : [...Acc, S];
/** Plain combat data only. Phaser objects, timers and hidden draws never enter an export. */
const FIELD_LIST = 'flock enemies hand drawPile discardPile clearedPile openingDraw energy nextTurnEnergyBonus nextTurnDrawBonus pendingNestCoverBonus pendingRetainHand roostRetainPool roostRetainPriorityInstanceId pendingSupplyRepeats spark turn selectedEnemyId flightCombat flyway routeMarks runSupplies runSuppliesUsed runSeenEnemyMoves scrap runScrapEarned runScrapSpent playedCardIdsThisCombat playedSuitsThisTurn markFiredThisCombat markFiredThisTurn markFirstOpenSkyConsumed cardsPlayedThisTurn firstAttackThisTurn leaderSignatureUsed fledglingSuitRallies enemyDefeatedTurns zeroCostThisTurn roostCards roostFree roostHeld cardContributions log combatHistory waymarkFeedback supplyFeedback killedByMove encounterObjectiveFeedbackStatus statDealt statTaken statBlocked statCardsPlayed statDefeated statOverextensions statLowCardTurns statNoOverextensionTurns statTurnEnds statCardsHeldAtRoost statUnspentWingbeatAtRoost statMaxCardsPlayedTurn statWaymarksAtStart statSurgesTriggered statInvalidActions statCancelledActions statDamageTakenByMove';
type RawTurnSnapshotKey = SplitWords<typeof FIELD_LIST>[number];
type MissingBattleKeys = Exclude<RawTurnSnapshotKey, keyof BattleScene>;
const _assertSnapshotKeysExistOnBattleScene: MissingBattleKeys extends never ? true : MissingBattleKeys = true;
void _assertSnapshotKeysExistOnBattleScene;
type TurnSnapshotKey = Extract<RawTurnSnapshotKey, keyof BattleScene>;
const fields = FIELD_LIST.split(' ') as TurnSnapshotKey[];
export type TurnSnapshotValues = { turn?: number; statDealt?: number } & Record<string, unknown>;
export type TurnResult = { cohesion: number; cover: number; wingbeats: number; resonance: number; survivors: number; damage: number };
export type TurnCheckpoint = { values: TurnSnapshotValues; random: number; result?: TurnResult };
export function turnResult(scene: BattleScene): TurnResult {
  return { cohesion: scene.flock.hp, cover: scene.flock.block, wingbeats: scene.energy, resonance: scene.spark,
    survivors: scene.enemies.filter((enemy) => enemy.hp > 0).length, damage: scene.statDealt };
}
export function captureTurn(scene: BattleScene): void {
  if (scene.practiceTurn) return;
  const values = structuredClone(
    Object.fromEntries(fields.map((key) => [key, scene[key]])),
  ) as TurnSnapshotValues;
  scene.turnCheckpoint = { values, random: scene.combatRandom.snapshot() } satisfies TurnCheckpoint;
}
export function finishPracticeTurn(scene: BattleScene): void {
  if (scene.practiceTurn) {
    if (!scene.practiceTurnResult) scene.practiceTurnResult = turnResult(scene);
  } else if (scene.turnCheckpoint && !scene.turnCheckpoint.result) scene.turnCheckpoint.result = turnResult(scene);
}
export function restoreTurn(scene: BattleScene, checkpoint: TurnCheckpoint): void {
  Object.assign(scene, structuredClone(checkpoint.values));
  scene.combatRandom.restore(checkpoint.random);
  scene.turnCheckpoint = structuredClone(checkpoint);
  scene.practiceTurn = true;
  scene.practiceTurnResult = undefined;
}
