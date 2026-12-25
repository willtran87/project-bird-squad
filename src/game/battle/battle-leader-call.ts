// Leader Call and Leader signature passives in combat (Fledgling Four-Suit
// Rally, Talon Pinned Opening, Roostkeeper Perfect Brace) plus suit Keystone
// counts. Extracted from battle-scene.ts (A36) as the home for Leader passives;
// the scene keeps same-named delegating methods.
import { resolvedLeaderCall, takeCall } from '../flyway-rules';
import type { Card, Enemy } from '../shared/runtime-types';
import { KEYSTONE_AT } from '../shared/gameplay-constants';
import { defaultLeaderId, getLeader } from '../leaders';
import { FLOCK_FX_X, FLOCK_FX_Y } from '../shared/layout-constants';
import { birdAudio } from '../shared/bird-audio-director';
import Phaser from 'phaser';
import { prefersReducedMotion } from '../shared/preferences';
import type { BattleScene } from '../../scenes/battle-scene';

export function activateFlywayCall(scene: BattleScene) {
  if (scene.combatInteractionLocked() || scene.combatIntroActive || scene.supplyDrawerOpen || scene.waymarkDrawerOpen) return false;
  const leader = scene.runLeaderId ?? 'fledgling';
  if (!takeCall(scene.flightCombat, leader)) return false;
  const call = resolvedLeaderCall(leader, scene.flyway), rules = call.rules;
  const targets = rules.all ? scene.enemies.filter(e=>e.hp>0) : [scene.resolvePlayableEnemyTarget(scene.selectedEnemyId)].filter((e): e is Enemy=>!!e);
  for (const target of targets) {
    if (rules.damage) scene.damageEnemy(target.id,rules.damage,call.name,undefined,rules.pierce);
    if (rules.winded && target.hp>0) { target.weak+=rules.winded; scene.triggerTalonPinnedOpening(target); }
  }
  if (rules.energy) scene.energy+=rules.energy;
  if (rules.draw) scene.drawCards(rules.draw);
  if (rules.heal) scene.healFlock(rules.heal,call.name);
  if (rules.cover) scene.gainBlock(rules.cover,call.name);
  scene.flyway.leaderCalls += 1;
  scene.logEvent(`${call.name}: ${call.effect}`);
  scene.events.emit('flyway-call', call.name);
  scene.updateFlywayBossBreaks(); scene.checkOutcome(); scene.renderAll(); return true;
}

// --- Flock composition keystones ------------------------------------------
// The flock's SUIT MAKEUP is a live combat input: count cards by suit across
// the whole deck (stable within a fight), and when a suit crosses KEYSTONE_AT
// its keystone aura switches on (drives draw/cover-carry/first-strike/regen).
export function flockSuitCounts(scene: BattleScene): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const card of scene.allDeckCards()) {
    const suit = card.runtime.suit;
    if (suit) counts[suit] = (counts[suit] ?? 0) + 1;
  }
  return counts;
}

export function keystoneActive(scene: BattleScene, suit: string): boolean {
  return (scene.flockSuitCounts()[suit] ?? 0) >= KEYSTONE_AT;
}

export function leaderSignatureKey(scene: BattleScene, suffix: string) {
  return `${scene.runLeaderId ?? defaultLeaderId}:${suffix}`;
}

export function leaderSignatureAvailable(scene: BattleScene, leaderId: string, suffix: string) {
  return scene.runLeaderId === leaderId && !scene.leaderSignatureUsed.has(scene.leaderSignatureKey(suffix));
}

export function markLeaderSignature(scene: BattleScene, suffix: string) {
  scene.leaderSignatureUsed.add(scene.leaderSignatureKey(suffix));
}

export function leaderSignatureLabel(scene: BattleScene) {
  const leader = getLeader(scene.runLeaderId);
  return `${leader.signatureName}: ${leader.signatureText}`;
}

export function triggerFledglingSuitRally(scene: BattleScene, card: Card) {
  const suit = card.runtime.suit;
  if (scene.runLeaderId !== 'fledgling' || !suit || scene.fledglingSuitRallies.has(suit)) return;
  scene.fledglingSuitRallies.add(suit);
  const before = scene.flock.flow;
  if (scene.flock.flow < scene.flock.flowMax) scene.flock.flow += 1;
  scene.logEvent(`Four-Suit Rally: ${suit} adds +1 Flow.`);
  scene.combatFourSuitRally(FLOCK_FX_X + 58, FLOCK_FX_Y - 78, 1);
  scene.observeCardEffect('flow', scene.flock.flow - before);
  scene.flowGainFx(scene.flock.flow - before, '#ffe1a3');
}

export function triggerTalonPinnedOpening(scene: BattleScene, enemy: Enemy) {
  if (!scene.leaderSignatureAvailable('talon', 'firstWinded')) return;
  scene.markLeaderSignature('firstWinded');
  const damage = Math.min(2, enemy.hp);
  enemy.hp = Math.max(0, enemy.hp - damage);
  scene.observeCardEffect('damage', damage);
  scene.statDealt += damage;
  scene.logEvent(`Pinned Opening hits ${enemy.name} for ${damage}.`);
  const view = scene.enemyView(enemy);
  birdAudio.play('heavyAttack', 0.72);
  scene.combatPinnedOpeningStrike(view.x, view.y - 26, Phaser.Math.Clamp(0.9 + damage * 0.06, 0.96, 1.12));
  scene.combatImpactFlash(view.x, view.y - 24, 0x8df4ff, 1, false);
  scene.presentNumberFeedback(view.x, view.y, '#ffce6b', {
    target: enemy.id, kind: 'damage', source: 'Pinned Opening', amount: damage,
    suffix: ' damage', reducedMotion: prefersReducedMotion(),
  });
  if (enemy.hp <= 0) {
    scene.statDefeated += 1;
    scene.normalizeSelectedEnemy();
  }
}

export function triggerRoostkeeperPerfectBrace(scene: BattleScene, blocked: number, damage: number) {
  if (!scene.leaderSignatureAvailable('roostkeeper', 'perfectBrace') || blocked <= 0 || damage > 0) return;
  scene.markLeaderSignature('perfectBrace');
  const flowBefore = scene.flock.flow;
  if (scene.flock.flow < scene.flock.flowMax) scene.flock.flow += 1;
  const counterDamage = 3;
  scene.combatPerfectBraceRiposte(FLOCK_FX_X + 235, FLOCK_FX_Y - 22, 1);
  scene.enemies
    .filter((enemy) => enemy.hp > 0)
    .forEach((enemy) => scene.damageEnemy(enemy.id, counterDamage, 'Perfect Brace'));
  scene.logEvent('Perfect Brace: +1 Flow and a counterstrike.');
  scene.observeCardEffect('flow', scene.flock.flow - flowBefore);
  scene.flowGainFx(scene.flock.flow - flowBefore, '#8fd6a0');
}
