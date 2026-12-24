// Boss phase logic: the Phase II transition and Flyway boss disruptions.
// Extracted from battle-scene.ts (A36) as the home for boss variants; the
// scene keeps same-named delegating methods.
import type { Enemy } from '../shared/runtime-types';
import { currentMove } from '../shared/enemy-moves';
import { birdAudio } from '../shared/bird-audio-director';
import { bossDisruption } from '../flyway-rules';
import { activeMapIndex } from '../shared/run-session';
import { moveDealsDamage } from '../combat-rules';
import type { BattleScene } from '../../scenes/battle-scene';

export function triggerBossPhaseTwo(scene: BattleScene, enemy: Enemy, hpBefore: number, view: { x: number; y: number }) {
  if (enemy.runtime.type !== 'boss'
    || enemy.phase !== 1
    || !enemy.runtime.phaseTwoMoveIds?.length
    || hpBefore <= enemy.maxHp / 2
    || enemy.hp <= 0
    || enemy.hp > enemy.maxHp / 2) return;
  const lostCover = enemy.block;
  const lostForce = enemy.nextAttackBonus;
  enemy.phase = 2;
  enemy.intentIndex = 0;
  enemy.block = 0;
  enemy.nextAttackBonus = 0;
  scene.events.emit('flyway-phase', enemy.id);
  const phaseName = enemy.runtime.phaseTwoName ?? 'Final Pattern';
  const nextMove = currentMove(enemy);
  const reset = lostCover > 0 || lostForce > 0
    ? ` Its Cover (${lostCover}) and stored force (+${lostForce}) break.`
    : '';
  scene.logEvent(`${enemy.name} enters Phase II: ${phaseName}.${reset} Next Tell: ${nextMove.label}.`);
  birdAudio.play('formation', 1.12);
  scene.combatBossPhaseBreak(view.x, view.y - 24, 1.08);
  scene.presentEnemyStatus(enemy, 'PHASE II', '#ffcf7a');
}

export function updateFlywayBossBreaks(scene: BattleScene) {
  for (const enemy of scene.enemies) {
    const rule = bossDisruption(enemy, activeMapIndex);
    if (enemy.hp <= 0 || enemy.flywayBreakUsed || !rule?.met || !moveDealsDamage(currentMove(enemy))) continue;
    enemy.flywayBroken = true; enemy.flywayBreakUsed = true;
    scene.flightCombat.bossBreaks.push(enemy.id);
    scene.logEvent(`${enemy.name}'s attack is disrupted. ${rule.rule}`);
    scene.events.emit('flyway-break', enemy.id);
  }
}
