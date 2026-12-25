import { type FlywayState, rivalFormation } from '../flyway-rules';
import { alphaEnemyLibrary } from '../runtime-data';
import type { RouteNode } from '../types';
import type { Enemy, Flock } from './runtime-types';
import { encounterKind, encounterScale, packOpeningIntent, scaledEnemyHealth } from './encounter-scaling';
import { activeMapIndex, currentCombatNodes } from './run-session';
import { getEncounterEnemiesByPayload } from './enemy-moves';

export function createFlock(): Flock {
  return {
    hp: 36,
    maxHp: 36,
    block: 0,
    weak: 0,
    frail: 0,
    fouled: 0,
    exposed: false,
    exposedTurns: 0,
    molt: false,
    openSkyGuard: 0,
    openSkyReduction: 0,
    flow: 0,
    flowMax: 5
  };
}


export function selectedCombatRouteNode(routeNodeId: string | undefined) {
  if (routeNodeId) {
    const routeNode = currentCombatNodes().find((node) => node.id === routeNodeId);
    if (routeNode) return routeNode;
  }
  return currentCombatNodes()[0];
}



// Build every enemy an encounter declares (its enemies[] array). When the same
// enemy id appears more than once, each instance gets a unique id ("roof_rat#0")
// and a disambiguating display suffix ("Roof Rat A") so targeting/selection and
// per-enemy state stay independent.
export function createEncounterEnemiesForRouteNode(routeNode: RouteNode, flyway?: FlywayState): Enemy[] {
  const runtimes = routeNode.type === 'rival' && flyway && flyway.rivalWins<3
    ? rivalFormation(flyway.rivalWins, id=>alphaEnemyLibrary.get(id)!)
    : getEncounterEnemiesByPayload(routeNode.payloadId);
  const kind = encounterKind(routeNode.type, runtimes.length);
  const scale = encounterScale(activeMapIndex, kind, runtimes.length);
  const totalById = new Map<string, number>();
  runtimes.forEach((r) => totalById.set(r.id, (totalById.get(r.id) ?? 0) + 1));
  const seenById = new Map<string, number>();
  return runtimes.map((runtime) => {
    const seen = seenById.get(runtime.id) ?? 0;
    seenById.set(runtime.id, seen + 1);
    const duplicated = (totalById.get(runtime.id) ?? 1) > 1;
    const maxHp = scaledEnemyHealth(runtime.health, scale);
    return {
      id: duplicated ? `${runtime.id}#${seen}` : runtime.id,
      name: duplicated ? `${runtime.name} ${String.fromCharCode(65 + seen)}` : runtime.name,
      hp: maxHp,
      maxHp,
      block: 0,
      weak: 0,
      intentIndex: packOpeningIntent(seen),
      phase: 1,
      hitThisTurn: false,
      nextAttackBonus: 0,
      damageBonus: scale.damage,
      roles: runtime.roles ?? [],
      solo: kind === 'solo',
      runtime
    };
  });
}
