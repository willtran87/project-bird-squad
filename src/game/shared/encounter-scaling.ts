/**
 * Combat tuning numbers shared by live combat, forecasts, HUD labels and
 * tools/simulate-combat.mjs. Pure on purpose: no runtime data or browser
 * imports, so the simulator always measures the numbers players actually face.
 */

/** Extra damage per hit, and extra Cover per card, while Surging (full Flow). */
export const SURGE_STAT_BONUS = 2;

export type EncounterKind = 'solo' | 'multi' | 'boss';
export interface EncounterScale {
  /** Multiplies authored enemy Cohesion. */
  health: number;
  /** Flat bonus on every enemy hit. */
  damage: number;
}

// Decks outgrow authored stats as a flight goes on, so later districts scale
// harder. Boss nodes scale too: without it a crowned bird is softer than the
// elites guarding its door.
const DISTRICT_SCALING: ReadonlyArray<Record<EncounterKind, EncounterScale>> = [
  { solo: { health: 1.25, damage: 2 }, multi: { health: 1.1, damage: 2 }, boss: { health: 1.1, damage: 0 } },
  { solo: { health: 1.4, damage: 3 }, multi: { health: 1.25, damage: 2 }, boss: { health: 1.25, damage: 1 } },
  { solo: { health: 1.55, damage: 4 }, multi: { health: 1.4, damage: 3 }, boss: { health: 1.35, damage: 2 } },
  { solo: { health: 1.7, damage: 5 }, multi: { health: 1.5, damage: 4 }, boss: { health: 1.5, damage: 3 } },
];

export function encounterKind(nodeType: string, enemyCount: number): EncounterKind {
  if (nodeType === 'boss') return 'boss';
  return enemyCount > 1 ? 'multi' : 'solo';
}

/**
 * Spawn scaling for one encounter. The flat damage bonus lands once per enemy,
 * so each enemy past the second gives one point back; otherwise a four-rat pack
 * collects four times the bonus of a lone hawk.
 */
export function encounterScale(mapIndex: number, kind: EncounterKind, enemyCount = 1): EncounterScale {
  const district = DISTRICT_SCALING[Math.min(DISTRICT_SCALING.length - 1, Math.max(0, Math.floor(mapIndex) || 0))];
  const scale = district[kind];
  return kind === 'multi' ? { health: scale.health, damage: Math.max(0, scale.damage - Math.max(0, enemyCount - 2)) } : scale;
}

export function scaledEnemyHealth(health: number, scale: EncounterScale): number {
  return Math.ceil(health * scale.health);
}

/**
 * Same-species enemies open one Tell apart (A strikes, B nibbles, C braces), so
 * a pack ripples and asks "which one first?" instead of landing one giant hit.
 */
export function packOpeningIntent(duplicateIndex: number): number {
  return Math.max(0, duplicateIndex);
}
