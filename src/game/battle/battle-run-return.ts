// Run bookkeeping when a fight ends: combat economy awards, district contract
// finalisation, reward checkpoints, the route-return state, combat results and
// the run summary. Extracted from battle-scene.ts (A36); the scene keeps
// same-named delegating methods.
import { activeMapIndex, activeSeed, cardLibrary, currentCombatNodes, currentMap, recordCardAcquisitions } from '../shared/run-session';
import { conditions, finishStory, journal, normalizeFlyway, restoreDistrict, rivalChapter } from '../flyway-rules';
import { DISTRICT_CONTRACT_DEFINITIONS, districtContractProgressValue, nextRunMapIndex, POST_COMBAT_RECOVERY, runDistrictOrdinal } from '../shared/gameplay-constants';
import { birdAudio } from '../shared/bird-audio-director';
import { alphaMaps, alphaRouteMarkLibrary } from '../runtime-data';
import { memoryStorageSessionActive } from '../safe-storage';
import { displayName } from '../shared/card-presentation';
import type { RewardCheckpoint } from '../reward-checkpoint';
import { clearActiveRun, completedRunId, persistActiveRun, saveCards } from '../shared/run-state';
import { announceScreenReader } from '../screen-reader-accessibility';
import type { CombatResultSummary, NextCombatMods, RunState, RunSummary } from '../shared/runtime-types';
import type { RouteNode } from '../types';
import { combatScrapReward, routeMarkEffects } from '../shared/route-text';
import { parseEffect, parseEffectValue } from '../effects/effect-parser';
import { setVictoryScrap } from '../waymark-sets';
import { totalContributions } from '../card-contributions';
import { animationPacePreference, combatPacePreference } from '../shared/preferences';
import { firstFlightGuideState } from '../first-flight-guide';
import type { BattleScene } from '../../scenes/battle-scene';

export function returnToRouteMap(battle: BattleScene) {
  // Persist the committed decision before either scene transition or collection
  // writes. A failed write leaves a retryable reward step, not a lost flight.
  const completedNodeId = currentCombatNodes()[battle.currentRouteIndex]?.id;
  if (completedNodeId && !battle.completedRouteNodeIds.includes(completedNodeId)) {
    battle.completedRouteNodeIds.push(completedNodeId);
  }
  battle.finalizeDistrictContract(completedNodeId);
  const settlementId = `${activeMapIndex}:${completedNodeId}`;
  if (!battle.flyway.settledNodes.includes(settlementId)) {
    battle.flyway.settledNodes.push(settlementId);
    battle.flightCombat.completed = true;
    if (battle.statTaken === 0) battle.flyway.cleanFights += 1;
    const node = currentCombatNodes()[battle.currentRouteIndex];
    if (node?.type === 'rival' && !battle.flyway.rivalNodes.includes(node.id)) {
      battle.flyway.rivalWins += 1; battle.flyway.rivalNodes.push(node.id);
      journal(battle.flyway, battle.flyway.rivalWins<=3?rivalChapter(battle.flyway.rivalWins-1).ending:`The flock clears another rival crossing in ${currentMap().name}.`);
    }
    const bonus = conditions[battle.flyway.condition].reward;
    if (bonus) { battle.scrap += bonus; battle.runScrapEarned += bonus; journal(battle.flyway, `${conditions[battle.flyway.condition].name} cleared: +${bonus} Scrap.`); }
    battle.flyway.condition = 'clear'; battle.flyway.conditionNode = undefined;
  }
  if (completedNodeId === currentMap().bossNodeId) restoreDistrict(battle.flyway, activeMapIndex);
  if (!battle.saveRewardCheckpoint('route')) { battle.renderAll(); return; }

  if (completedNodeId === currentMap().bossNodeId) {
    // Final district boss Ã¢â€ â€™ run complete; otherwise advance to the next district.
    const nextMapIndex = nextRunMapIndex(battle.runMode, activeMapIndex);
    if (nextMapIndex === undefined) {
      battle.mode = 'runComplete';
      birdAudio.setMood('victory');
      birdAudio.play('victory');
      battle.emitRunSummary('win');
      battle.renderAll();
      return;
    }
    const fromMap = currentMap();
    const toMap = alphaMaps[nextMapIndex];
    const advanceState = battle.createRouteReturnState(completedNodeId);
    battle.applyMapStartMarks(); // reopened_roofline-style Waymarks stock the next district
    advanceState.supplies = [...battle.runSupplies];
    advanceState.freePreenNextDistrict = battle.freePreenNextDistrict;
    advanceState.scrap = battle.scrap;
    advanceState.mapIndex = nextMapIndex;
    advanceState.currentRouteNodeId = undefined;
    advanceState.districtAdvanceNotice = {
      fromMapName: fromMap.name,
      toMapName: toMap.name,
      toMapIndex: runDistrictOrdinal(battle.runMode, nextMapIndex)
    };
    advanceState.routeLog = [
      ...advanceState.routeLog,
      `${fromMap.name} cleared -- onward to ${toMap.name}.`
    ].slice(-8);
    battle.logEvent(`${currentMap().name} cleared - onward to ${toMap.name}.`);
    battle.scene.start('RouteScene', { runState: advanceState });
    return;
  }

  const runState = battle.createRouteReturnState(completedNodeId);
  battle.scene.start('RouteScene', { runState });
}

export function flushRewardClaims(scene: BattleScene) {
  return scene.rewardClaims.every(claim => {
    const acquisition = recordCardAcquisitions([claim.id], 'combat_reward', claim.receipt);
    if (acquisition.saved === false) return false;
    if (!acquisition.replayed && !memoryStorageSessionActive()) {
      const first = acquisition.firstCopies.includes(claim.id);
      const target = acquisition.completedTargets.includes(claim.id);
      birdAudio.play(first || target ? 'objectiveComplete' : 'reward');
      const name = displayName(cardLibrary[claim.id]);
      scene.logEvent(target ? `Hunt complete! ${name} joins this flight. Permanent milestone recorded.`
        : first ? `First collection claim! ${name} joins this flight.`
        : `${name} joins this flight. Collection history updated.`);
    }
    return true;
  });
}

export function saveRewardCheckpoint(scene: BattleScene, stage: RewardCheckpoint['stage']) {
  const nodeId = currentCombatNodes()[scene.currentRouteIndex]?.id;
  if (!nodeId) return false;
  const run = scene.createRouteReturnState(nodeId, true);
  run.pendingCombatReward = {
    version: 1, nodeId, stage,
    choices: (stage === 'waymarkReward' ? scene.waymarkChoices
      : stage === 'cardReward' ? scene.rewardChoices : stage === 'upgradeReward' ? scene.upgradeChoices : []).map(choice => choice.id),
    scrapAwarded: scene.combatScrapAwarded,
    waymarkAwarded: scene.combatRouteMarkAwarded?.id,
    claims: scene.rewardClaims.map(claim => ({ ...claim })),
  };
  scene.battleRouteCheckpoint = run;
  const saved = persistActiveRun(run) && scene.flushRewardClaims();
  scene.pauseSaveFailed = !saved;
  if (!saved) {
    scene.setBattlePaused(true);
    announceScreenReader('Rewards could not be saved. Keep this tab open. Retry Main Menu to save this reward step.');
  }
  return saved;
}

export function finalizeDistrictContract(scene: BattleScene, completedNodeId: string | undefined) {
  const contract = scene.runDistrictContracts.find((candidate) => candidate.mapIndex === activeMapIndex);
  if (!contract || contract.confirmed === false || contract.completed) return;
  const definition = DISTRICT_CONTRACT_DEFINITIONS.find((candidate) => candidate.id === contract.id);
  if (!definition) return;
  const progress = districtContractProgressValue(
    contract,
    currentMap(),
    scene.allDeckCards(),
    scene.combatResultsForRouteReturn(completedNodeId),
    scene.runRewardEvents,
    completedNodeId,
    scene.completedRouteNodeIds
  );
  if (progress < definition.target) return;
  contract.completed = true;
  if (!contract.rewardClaimed) {
    contract.rewardClaimed = true;
    scene.scrap += definition.rewardScrap;
    scene.runScrapEarned += definition.rewardScrap;
    scene.relicImpact?.awardContractGild(scene, scene.runStartedAtMs, activeSeed, scene.routeMarks);
  }
  scene.logEvent(`Contract complete: ${definition.name}. +${definition.rewardScrap} Scrap and record badge secured.`);
}

export function createRouteReturnState(scene: BattleScene, completedNodeId: string | undefined, rewardCheckpoint = false): RunState {
  const completedRouteNode = currentCombatNodes()[scene.currentRouteIndex];
  scene.flock.block = 0;
  scene.flock.molt = false;
  scene.flock.exposed = false;
  scene.flock.exposedTurns = 0;
  scene.flock.frail = 0;
  scene.flock.weak = 0;
  scene.flock.openSkyGuard = scene.flockStats().openSkyGuard ?? 0;
  scene.applyFlockStats(false);
  scene.applyCombatEconomyRewards();
  if (!rewardCheckpoint && !scene.combatRouteMarkResolved) {
    const choices = scene.createWaymarkRewardChoices();
    if (choices[0]) scene.claimWaymarkReward(choices[0].id);
    else scene.combatRouteMarkResolved = true;
  }

  const routeLog = [
    `${currentMap().name}: ${completedRouteNode?.label ?? 'Encounter'} cleared. +${scene.combatScrapAwarded} Scrap.`,
    ...(scene.combatRouteMarkAwarded ? [`${scene.combatRouteMarkAwarded.name} Waymark claimed.`] : []),
    ...scene.log.slice(-3)
  ];

  return {
    deck: saveCards(scene.allDeckCards()),
    flyway: normalizeFlyway(scene.flyway),
    pendingCardClaims: scene.battleRouteCheckpoint.pendingCardClaims?.map(claim => ({ ...claim })),
    cardClaimSequence: scene.battleRouteCheckpoint.cardClaimSequence,
    leaderId: scene.runLeaderId,
    difficulty: scene.runDifficulty,
    runMode: scene.runMode,
    seed: activeSeed,
    currentHp: Math.min(scene.flock.maxHp, scene.flock.hp + (rewardCheckpoint ? 0 : POST_COMBAT_RECOVERY)),
    scrap: scene.scrap,
    scrapEarned: scene.runScrapEarned,
    scrapSpent: scene.runScrapSpent,
    startedAtMs: scene.runStartedAtMs,
    seenEnemyMoves: [...scene.runSeenEnemyMoves],
    districtContracts: scene.runDistrictContracts.map((contract) => ({ ...contract })),
    routeMarks: [...scene.routeMarks],
    supplies: [...scene.runSupplies],
    supplySlots: scene.runSupplyCapacity,
    mapIndex: activeMapIndex,
    completedRouteNodeIds: [...scene.completedRouteNodeIds],
    currentRouteNodeId: completedNodeId,
    routeLog,
    nextCombat: scene.afterCombatNextCombatMods(completedRouteNode),
    signalChoices: [...scene.runSignalChoices],
    rewardEvents: [...scene.runRewardEvents],
    routeDecisions: [...scene.runRouteDecisions],
    suppliesUsed: [...scene.runSuppliesUsed],
    combatResults: scene.combatResultsForRouteReturn(completedNodeId),
    freePreenNextDistrict: scene.freePreenNextDistrict
  };
}

export function combatResultsForRouteReturn(scene: BattleScene, completedNodeId: string | undefined) {
  if (!completedNodeId) return [...scene.runCombatResults];
  if (scene.runCombatResults.some((result) => result.nodeId === completedNodeId)) return [...scene.runCombatResults];
  const routeNode = currentCombatNodes()[scene.currentRouteIndex];
  return [...scene.runCombatResults, scene.currentCombatResult(routeNode, completedNodeId)];
}

export function afterCombatNextCombatMods(scene: BattleScene, routeNode: RouteNode | undefined): NextCombatMods | undefined {
  if (routeNode?.type !== 'street') return undefined;
  const mods: NextCombatMods = {};
  for (const id of scene.routeMarks) {
    const mark = alphaRouteMarkLibrary.get(id);
    if (!mark || mark.trigger !== 'afterStreetEncounter') continue;
    for (const effect of routeMarkEffects(mark)) {
      const parsed = parseEffect(effect);
      if (!parsed) continue;
      const value = parseEffectValue(parsed.args[1] ?? parsed.args[0], 0);
      if (parsed.name === 'gainOpenSkyGuard') mods.openSkyGuard = (mods.openSkyGuard ?? 0) + value;
      if (parsed.name === 'reduceNextOpenSky') mods.reduceNextOpenSky = (mods.reduceNextOpenSky ?? 0) + value;
      if (parsed.name === 'bossDamageShield') mods.bossDamageShield = (mods.bossDamageShield ?? 0) + value;
      if (parsed.name === 'startNextCombatOpenSky') mods.startOpenSky = true;
    }
  }
  return Object.keys(mods).length ? mods : undefined;
}

export function currentCombatResult(scene: BattleScene, routeNode: RouteNode | undefined, nodeId: string): CombatResultSummary {
  const isBossEntry = routeNode?.type === 'boss';
  const terminalResult = scene.flock.hp <= 0 ? 'loss' : scene.enemies.every((enemy) => enemy.hp <= 0) ? 'win' : undefined;
  const objective = scene.encounterObjectiveStatus(terminalResult);
  return {
    encounterId: routeNode?.payloadId ?? '',
    nodeId,
    nodeType: routeNode?.type ?? 'street',
    enemyIds: scene.enemies.map((enemy) => enemy.runtime.id),
    turnsTaken: scene.turn,
    damageDealt: scene.statDealt,
    cardContributions: scene.cardContributions.map(row => ({ ...row })),
    cohesionLost: scene.statTaken,
    killedByMove: scene.flock.hp <= 0 ? scene.killedByMove : undefined,
    durationMs: Math.max(0, Date.now() - scene.combatStartedAtMs),
    damageTakenByMove: [...scene.statDamageTakenByMove.values()].map((entry) => ({ ...entry })),
    objective: objective
      ? {
          type: objective.type,
          title: objective.title,
          status: objective.status,
          bonusScrap: objective.status === 'complete' ? objective.bonusScrap : 0
        }
      : undefined,
    decisionStats: {
      cardsPlayed: scene.statCardsPlayed,
      overextensions: scene.statOverextensions,
      lowCardTurns: scene.statLowCardTurns,
      noOverextensionTurns: scene.statNoOverextensionTurns,
      turnEnds: scene.statTurnEnds,
      cardsHeldAtRoost: scene.statCardsHeldAtRoost,
      unspentWingbeatAtRoost: scene.statUnspentWingbeatAtRoost,
      maxCardsPlayedTurn: scene.statMaxCardsPlayedTurn,
      waymarksAtStart: scene.statWaymarksAtStart,
      waymarksAtEnd: scene.routeMarks.length,
      surgesTriggered: scene.statSurgesTriggered,
      blockedDamage: scene.statBlocked,
      invalidActions: scene.statInvalidActions,
      cancelledActions: scene.statCancelledActions,
      bossEntryCohesion: isBossEntry ? scene.flock.hp : undefined,
      bossEntryScrap: isBossEntry ? scene.scrap : undefined
    }
  };
}

export function applyCombatEconomyRewards(scene: BattleScene) {
  if (scene.combatEconomyAwarded) return;
  const routeNode = currentCombatNodes()[scene.currentRouteIndex];
  const scrapReward = combatScrapReward(routeNode);
  const streetBonus = routeNode?.type === 'street' ? scene.markValue('afterStreetEncounter', 'gainScrap') : 0;
  const overextensionTax = routeNode?.type === 'boss'
    ? 0
    : Math.min(scrapReward + streetBonus, scene.statOverextensions * 10);
  const objective = scene.encounterObjectiveStatus();
  const objectiveBonus = objective?.status === 'complete' ? objective.bonusScrap : 0;
  const signatureBonus = scene.signatureWin()?.bonus ?? 0;
  const setBonus = setVictoryScrap(scene.routeMarks, scene.flyway.capstone);
  scene.combatScrapAwarded = scrapReward + streetBonus + objectiveBonus + signatureBonus + setBonus - overextensionTax;
  scene.scrap += scene.combatScrapAwarded;
  scene.runScrapEarned += Math.max(0, scene.combatScrapAwarded);
  scene.combatEconomyAwarded = true;
  scene.logEvent(`Recovered +${scene.combatScrapAwarded} Scrap.`);
  if (setBonus) scene.logEvent(`Economy set: +${setBonus} bonus Scrap.`);
  if (signatureBonus) scene.logEvent(`Both defenders defeated: +${signatureBonus} bonus Scrap.`);
  if (objective) scene.logEvent(objectiveBonus > 0
    ? `${objective.title} complete: +${objectiveBonus} bonus Scrap.`
    : `${objective.title} missed: no bonus Scrap.`);
  if (overextensionTax > 0) scene.logEvent(`Overextension repairs cost ${overextensionTax} Scrap.`);
}

// Emit a local run-summary artifact (localStorage + window) so playtests are
// observable (next-level-implementation-spec Phase 5).
export function emitRunSummary(scene: BattleScene, result: 'win' | 'loss') {
  finishStory(scene.flyway, result === 'win', scene.allDeckCards().length);
  scene.flywayArchiveSaved = false;
  const currentNode = currentCombatNodes()[scene.currentRouteIndex];
  const finalNodeId =
    currentNode?.id ??
    scene.completedRouteNodeIds[scene.completedRouteNodeIds.length - 1] ??
    '';
  const combatResults = finalNodeId && !scene.runCombatResults.some((combat) => combat.nodeId === finalNodeId)
    ? [...scene.runCombatResults, scene.currentCombatResult(currentNode, finalNodeId)]
    : [...scene.runCombatResults];
  const decisionStats = combatResults.reduce((totals, combat) => {
    const stats = combat.decisionStats;
    if (!stats) return totals;
    totals.cardsPlayed += stats.cardsPlayed;
    totals.overextensions += stats.overextensions;
    totals.lowCardTurns += stats.lowCardTurns;
    totals.noOverextensionTurns += stats.noOverextensionTurns;
    totals.cardsHeldAtRoost += stats.cardsHeldAtRoost;
    totals.unspentWingbeatAtRoost += stats.unspentWingbeatAtRoost;
    totals.maxCardsPlayedTurn = Math.max(totals.maxCardsPlayedTurn, stats.maxCardsPlayedTurn);
    totals.blockedDamage += stats.blockedDamage ?? 0;
    totals.invalidActions += stats.invalidActions ?? 0;
    totals.cancelledActions += stats.cancelledActions ?? 0;
    if (stats.bossEntryCohesion !== undefined) totals.bossEntryCohesion = stats.bossEntryCohesion;
    if (stats.bossEntryScrap !== undefined) totals.bossEntryScrap = stats.bossEntryScrap;
    return totals;
  }, {
    cardsPlayed: 0,
    overextensions: 0,
    lowCardTurns: 0,
    noOverextensionTurns: 0,
    cardsHeldAtRoost: 0,
    unspentWingbeatAtRoost: 0,
    maxCardsPlayedTurn: 0,
    finalWaymarks: scene.routeMarks.length,
    blockedDamage: 0,
    invalidActions: 0,
    cancelledActions: 0,
    bossEntryCohesion: undefined as number | undefined,
    bossEntryScrap: undefined as number | undefined
  });
  const totalTurnsTaken = combatResults.reduce((sum, combat) => sum + Math.max(0, combat.turnsTaken), 0);
  const most = totalContributions(combatResults)[0];
  if (most) scene.flyway.cardMoment = { cardId: most.cardId, plays: most.plays, damage: most.damage, cover: most.cover };
  const summary: RunSummary = {
    flyway: normalizeFlyway(scene.flyway),
    pendingCardClaims: scene.battleRouteCheckpoint.pendingCardClaims?.map(claim => ({ ...claim })),
    id: completedRunId(scene.runStartedAtMs, activeSeed),
    seed: activeSeed,
    result,
    leaderId: scene.runLeaderId,
    difficulty: scene.runDifficulty,
    runMode: scene.runMode,
    mapId: currentMap().id,
    finalNodeId,
    killedBy: result === 'loss' ? combatResults.at(-1)?.killedByMove ?? scene.enemies.find((enemy) => enemy.hp > 0)?.name : undefined,
    turnsTaken: totalTurnsTaken,
    durationMs: Math.max(0, Date.now() - scene.runStartedAtMs),
    currentCohesion: scene.flock.hp,
    maxCohesion: scene.flock.maxHp,
    scrapEarned: scene.runScrapEarned,
    scrapSpent: scene.runScrapSpent,
    finalScrap: scene.scrap,
    path: [...scene.completedRouteNodeIds],
    deck: saveCards(scene.allDeckCards()),
    routeMarks: [...scene.routeMarks],
    suppliesUsed: [...scene.runSuppliesUsed],
    signals: [...scene.runSignalChoices],
    cardRewards: [...scene.runRewardEvents],
    routeDecisions: [...scene.runRouteDecisions],
    combatResults,
    districtContracts: scene.runDistrictContracts.map((contract) => ({ ...contract })),
    seenEnemyMoves: [...scene.runSeenEnemyMoves],
    combatPace: combatPacePreference(),
    animationPace: animationPacePreference(),
    firstFlightGuide: firstFlightGuideState(),
    decisionStats
  };
  window.__birdSquadLastRun = summary;
  // The outcome opens on Replay, not on the hand position of the last card played.
  scene.controllerChoiceIndex = 0;
  if (memoryStorageSessionActive()) { scene.saveFlywayEnding(); clearActiveRun(); return; }
  scene.outcomeSaved = false;
  scene.ensureOutcomeSaved();
}
