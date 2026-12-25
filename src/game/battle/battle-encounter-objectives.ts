// Encounter objectives: authoring the per-fight objective, its status and
// progress readouts, text state and completion feedback. Extracted from
// battle-scene.ts (A36); the scene keeps same-named delegating methods.
import type { RouteNode } from '../types';
import type { EncounterObjective, EncounterObjectiveProgress } from '../shared/runtime-types';
import { activeMapIndex, activeSeed } from '../shared/run-session';
import { hashSeed } from '../route-gen';
import { birdAudio } from '../shared/bird-audio-director';
import { floatingText } from '../fx';
import { GAME_WIDTH } from '../shared/layout-constants';
import { UI_FIELD } from '../theme';
import type { BattleScene } from '../../scenes/battle-scene';

export function createEncounterObjective(scene: BattleScene, routeNode: RouteNode): EncounterObjective | undefined {
  if (routeNode.type === 'boss') return undefined;
  if (activeMapIndex === 0 && scene.runCombatResults.length === 0) return undefined;
  if (activeMapIndex === 0 && scene.runCombatResults.length === 1) {
    return {
      type: 'preserve_flow',
      title: 'Hold Formation',
      description: 'Win with at least 1 Flow',
      bonusScrap: 12
    };
  }
  if (activeMapIndex === 0 && scene.runCombatResults.length === 2) {
    return {
      type: 'clean_roost',
      title: 'Measured Flight',
      description: 'Win without overextending',
      bonusScrap: 14
    };
  }
  const swiftClear: EncounterObjective = {
    type: 'swift_clear',
    title: 'Clear The Lane',
    description: 'Win by Beat 3',
    bonusScrap: 16,
    deadlineTurn: 3
  };
  const cleanRoost: EncounterObjective = {
    type: 'clean_roost',
    title: 'Measured Flight',
    description: 'Win without overextending',
    bonusScrap: 14
  };
  const finishGuarded: EncounterObjective = {
    type: 'finish_guarded',
    title: 'Shelter Intact',
    description: 'Win with Cover remaining',
    bonusScrap: 13
  };
  const noDamage: EncounterObjective = {
    type: 'no_damage',
    title: 'Untouched Crossing',
    description: 'Win without Cohesion loss',
    bonusScrap: 18
  };
  const triggerSurge: EncounterObjective = {
    type: 'trigger_surge',
    title: 'Bright Signal',
    description: 'Trigger Surge before victory',
    bonusScrap: 15
  };
  const preserveFlow: EncounterObjective = {
    type: 'preserve_flow',
    title: 'Hold Formation',
    description: 'Win with at least 1 Flow',
    bonusScrap: 12
  };
  const bankWingbeat: EncounterObjective = {
    type: 'bank_wingbeat',
    title: 'Keep A Reserve',
    description: 'Roost with at least 1 Wingbeat unspent, then win',
    bonusScrap: 14,
    targetAmount: 1
  };
  const blockTarget = activeMapIndex >= 3 ? 12 : activeMapIndex === 1 ? 8 : 6;
  const blockDamage: EncounterObjective = {
    type: 'block_damage',
    title: activeMapIndex >= 3 ? 'Weather The Heights' : 'Breakwater Guard',
    description: `Block at least ${blockTarget} damage before victory`,
    bonusScrap: activeMapIndex >= 3 ? 18 : 15,
    targetAmount: blockTarget
  };
  const districtObjectives: Record<number, EncounterObjective[]> = {
    0: [cleanRoost, finishGuarded, noDamage, preserveFlow, bankWingbeat],
    1: [bankWingbeat, blockDamage, noDamage, cleanRoost, finishGuarded],
    2: [triggerSurge, preserveFlow, bankWingbeat, swiftClear, cleanRoost],
    3: [blockDamage, bankWingbeat, finishGuarded, noDamage, swiftClear]
  };
  const objectives: EncounterObjective[] = [...(districtObjectives[activeMapIndex] ?? districtObjectives[0])];
  if (scene.enemies.length > 1) {
    const target = [...scene.enemies].sort((a, b) => (b.roles.includes('support') ? 1 : 0) - (a.roles.includes('support') ? 1 : 0))[0];
    objectives.push({
      type: 'priority',
      title: 'Break The Signal',
      description: `Defeat ${target.name} by Beat 3`,
      bonusScrap: 14,
      targetEnemyId: target.id,
      deadlineTurn: 3
    });
  }
  const index = hashSeed(`${activeSeed}:${activeMapIndex}:${routeNode.id}:objective`, scene.enemies.length) % objectives.length;
  return objectives[index];
}

export function encounterObjectiveStatus(scene: BattleScene, terminalResult?: 'win' | 'loss'): (EncounterObjective & { status: 'active' | 'complete' | 'failed' }) | undefined {
  const objective = scene.encounterObjective;
  if (!objective) return undefined;
  if (terminalResult === 'loss') return { ...objective, status: 'failed' };
  const combatWon = scene.enemies.every((enemy) => enemy.hp <= 0) || !!scene.signatureWin();
  if (objective.type === 'priority') {
    const defeatedTurn = objective.targetEnemyId ? scene.enemyDefeatedTurns.get(objective.targetEnemyId) : undefined;
    if (defeatedTurn !== undefined) return { ...objective, status: defeatedTurn <= (objective.deadlineTurn ?? 3) ? 'complete' : 'failed' };
    return { ...objective, status: scene.turn > (objective.deadlineTurn ?? 3) ? 'failed' : 'active' };
  }
  if (objective.type === 'swift_clear') {
    return { ...objective, status: combatWon ? (scene.turn <= (objective.deadlineTurn ?? 3) ? 'complete' : 'failed') : scene.turn > (objective.deadlineTurn ?? 3) ? 'failed' : 'active' };
  }
  if (objective.type === 'clean_roost') {
    return { ...objective, status: scene.statOverextensions > 0 ? 'failed' : combatWon ? 'complete' : 'active' };
  }
  if (objective.type === 'finish_guarded') {
    return { ...objective, status: combatWon ? (scene.flock.block > 0 ? 'complete' : 'failed') : 'active' };
  }
  if (objective.type === 'no_damage') {
    return { ...objective, status: scene.statTaken > 0 ? 'failed' : combatWon ? 'complete' : 'active' };
  }
  if (objective.type === 'trigger_surge') {
    return { ...objective, status: scene.statSurgesTriggered > 0 ? 'complete' : combatWon ? 'failed' : 'active' };
  }
  if (objective.type === 'bank_wingbeat') {
    return { ...objective, status: combatWon ? (scene.statUnspentWingbeatAtRoost >= (objective.targetAmount ?? 1) ? 'complete' : 'failed') : 'active' };
  }
  if (objective.type === 'block_damage') {
    return { ...objective, status: combatWon ? (scene.statBlocked >= (objective.targetAmount ?? 1) ? 'complete' : 'failed') : 'active' };
  }
  return { ...objective, status: combatWon ? (scene.flock.flow > 0 ? 'complete' : 'failed') : 'active' };
}

export function encounterObjectiveProgress(scene: BattleScene, objective: EncounterObjective & { status: 'active' | 'complete' | 'failed' }): EncounterObjectiveProgress {
  if (objective.type === 'priority') {
    const target = scene.enemies.find((enemy) => enemy.id === objective.targetEnemyId);
    const maximum = Math.max(1, target?.maxHp ?? 1);
    const currentHp = Math.max(0, target?.hp ?? 0);
    return {
      current: maximum - currentHp,
      target: maximum,
      label: `${target?.name ?? 'Priority target'} ${currentHp}/${maximum}  /  Beat ${scene.turn}/${objective.deadlineTurn ?? 3}`
    };
  }
  if (objective.type === 'swift_clear') {
    return { current: Math.min(scene.turn, objective.deadlineTurn ?? 3), target: objective.deadlineTurn ?? 3, label: `Beat ${scene.turn}/${objective.deadlineTurn ?? 3}` };
  }
  if (objective.type === 'clean_roost') {
    return { current: scene.statOverextensions === 0 ? 1 : 0, target: 1, label: `Overextensions ${scene.statOverextensions}/0` };
  }
  if (objective.type === 'finish_guarded') {
    return { current: Math.min(1, scene.flock.block), target: 1, label: `Cover ${scene.flock.block}  /  finish guarded` };
  }
  if (objective.type === 'no_damage') {
    return { current: scene.statTaken === 0 ? 1 : 0, target: 1, label: `Cohesion lost ${scene.statTaken}/0` };
  }
  if (objective.type === 'trigger_surge') {
    return { current: Math.min(1, scene.statSurgesTriggered), target: 1, label: `Surge ${Math.min(1, scene.statSurgesTriggered)}/1` };
  }
  if (objective.type === 'bank_wingbeat') {
    const target = objective.targetAmount ?? 1;
    return { current: Math.min(target, scene.statUnspentWingbeatAtRoost), target, label: `Wingbeat banked ${Math.min(target, scene.statUnspentWingbeatAtRoost)}/${target}` };
  }
  if (objective.type === 'block_damage') {
    const target = objective.targetAmount ?? 1;
    return { current: Math.min(target, scene.statBlocked), target, label: `Damage blocked ${Math.min(target, scene.statBlocked)}/${target}` };
  }
  return { current: Math.min(1, scene.flock.flow), target: 1, label: `Flow ${scene.flock.flow}/1` };
}

export function encounterObjectiveTextState(scene: BattleScene) {
  const objective = scene.encounterObjectiveStatus();
  return objective ? { ...objective, progress: scene.encounterObjectiveProgress(objective) } : undefined;
}

export function updateEncounterObjectiveFeedback(scene: BattleScene) {
  const objective = scene.encounterObjectiveStatus();
  if (!objective) {
    scene.encounterObjectiveFeedbackStatus = undefined;
    return;
  }
  const previous = scene.encounterObjectiveFeedbackStatus;
  scene.encounterObjectiveFeedbackStatus = objective.status;
  if (objective.status === 'active' || previous !== 'active') return;

  const completed = objective.status === 'complete';
  scene.encounterObjectiveFeedbackBursts += 1;
  birdAudio.play(completed ? 'objectiveComplete' : 'objectiveMissed', completed ? 1 : 0.86);
  floatingText(
    scene,
    scene.fxLayer,
    GAME_WIDTH / 2,
    214,
    completed ? `GOAL COMPLETE  +${objective.bonusScrap}` : 'GOAL MISSED',
    completed ? '#9af0bb' : '#ff9b90',
    { name: 'combat-objective-feedback', holdMs: 900 }
  );
  if (completed) {
    scene.fxMoteBurst(GAME_WIDTH / 2, 218, UI_FIELD.green, {
      count: 12,
      speed: 82,
      lifespan: 420,
      scale: 0.54,
      gravityY: 0,
      spreadX: 170,
      spreadY: 18,
    });
  }
}
