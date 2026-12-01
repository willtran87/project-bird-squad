import { parseEffect, parseEffectValue } from './effects/effect-parser';

export type EnemyWardState = 'none' | 'intact' | 'chip' | 'shatter';
export type FlowCrownRiskState = 'calm' | 'fracture' | 'locked';
export type CardConditionState = 'none' | 'dormant' | 'primed';
export type RoostSealState = 'safe' | 'caution' | 'lethal';
export type SkyCanopyMode = 'none' | 'exposed' | 'sheltered';
export type SnagWireState = 'none' | 'active' | 'neutralized';
export type HybridIntentGem = 'none' | 'winded' | 'ruffled' | 'fouled' | 'openSky' | 'snag';

/** #1: Enemy Cover ward state under the active card preview. */
export function enemyWardState(blockBefore: number, blockAfter?: number): EnemyWardState {
  if (blockBefore <= 0) return 'none';
  if (blockAfter === undefined || blockAfter >= blockBefore) return 'intact';
  return blockAfter <= 0 ? 'shatter' : 'chip';
}

/** #2: Flow crown state relative to projected Roost damage. */
export function flowCrownRiskState(
  flow: number,
  incoming?: { total: number; hpLoss: number },
): FlowCrownRiskState {
  if (flow <= 0 || !incoming) return 'calm';
  if (incoming.hpLoss > 0) return 'fracture';
  if (incoming.total > 0) return 'locked';
  return 'calm';
}

/** #3: Inspect a card's active effects and evaluate whether its conditional clauses are dormant or primed. */
export function evaluateCardConditionGem(
  effects: readonly string[],
  resonance: number,
  targetWinded: number,
  previousDefeated: boolean,
  checkCondition: (condition: string, spentResonance: boolean, previousDamageDefeated: boolean) => boolean,
): CardConditionState {
  let hasCondition = false;
  let anyPrimed = false;
  let simResonance = resonance;
  let simSpent = false;

  for (const raw of effects) {
    const condMatch = /^if ([a-zA-Z][a-zA-Z0-9]*(?:\([a-zA-Z0-9_,-]+\))?) then (.+)$/.exec(raw);
    if (condMatch) {
      hasCondition = true;
      const cond = condMatch[1];
      const met = cond === 'spentResonance'
        ? simSpent
        : cond === 'defeatsEnemy'
          ? previousDefeated
          : checkCondition(cond, simSpent, previousDefeated);
      if (met) anyPrimed = true;
      continue;
    }
    const parsed = parseEffect(raw);
    if (!parsed) continue;
    if (parsed.name === 'spendResonance') {
      const need = Math.max(1, parseEffectValue(parsed.args[0], 0));
      if (simResonance >= need) {
        simResonance -= need;
        simSpent = true;
      }
    } else if (parsed.name === 'resonanceBurst') {
      hasCondition = true;
      if (simResonance > 0) {
        anyPrimed = true;
        simResonance = 0;
        simSpent = true;
      }
    } else if (parsed.name === 'windedBurst') {
      hasCondition = true;
      if (targetWinded > 0) anyPrimed = true;
    }
  }

  if (!hasCondition) return 'none';
  return anyPrimed ? 'primed' : 'dormant';
}

/** #4: Target lethal & Boss 50% Phase-II break flags from simulated card outcome. */
export function targetPreviewCues(
  enemyState?: { hpBefore: number; hpAfter: number; maxHp: number; defeated: boolean },
  bossPhaseBreakEnemyId?: string,
  enemyId?: string,
): { lethal: boolean; phaseBreak: boolean } {
  if (!enemyState || enemyState.hpBefore <= 0) return { lethal: false, phaseBreak: false };
  const lethal = enemyState.defeated && enemyState.hpAfter <= 0;
  const phaseBreak = !lethal && Boolean(bossPhaseBreakEnemyId && enemyId && bossPhaseBreakEnemyId === enemyId);
  return { lethal, phaseBreak };
}

/** #5: Roost End-Turn button seal state. */
export function roostSealState(incoming?: { hpLoss: number; afterHp: number }): RoostSealState {
  if (!incoming || incoming.hpLoss <= 0) return 'safe';
  return incoming.afterHp <= 0 ? 'lethal' : 'caution';
}

/** #6: Overhead Open Sky exposure vs. Sky-Guard canopy & Overextension rail warning. */
export function skyCanopyState(
  exposed: boolean,
  openSkyGuard: number,
  cardsPlayedThisTurn: number,
  overextensionThreshold: number,
  hoveringOrSelectingCard: boolean,
): { canopy: SkyCanopyMode; overextendWarn: boolean } {
  const canopy: SkyCanopyMode = openSkyGuard > 0 ? 'sheltered' : exposed ? 'exposed' : 'none';
  const overextendWarn = !exposed
    && overextensionThreshold > 0
    && cardsPlayedThisTurn === overextensionThreshold - 1
    && hoveringOrSelectingCard;
  return { canopy, overextendWarn };
}

/** #8: Snag card Roost wire state — active threat vs. neutralized conditional Snag. */
export function snagWireState(
  isSnag: boolean,
  heldEffects: readonly string[] | undefined,
  flockBlock: number,
): SnagWireState {
  if (!isSnag) return 'none';
  if (!heldEffects || heldEffects.length === 0) return 'active';
  let hasGate = false;
  let anyFires = false;
  for (const text of heldEffects) {
    const cond = /^if (.+?) then (.+)$/.exec(text);
    if (!cond) {
      anyFires = true;
      continue;
    }
    hasGate = true;
    if (cond[1] === 'noCover') {
      if (flockBlock <= 0) anyFires = true;
    } else {
      anyFires = true;
    }
  }
  if (anyFires) return 'active';
  return hasGate ? 'neutralized' : 'active';
}

/** #9: Enemy Tell multi-hit count, hybrid debuff gem, and charged bonus state. */
export function enemyIntentExtras(
  effects: readonly string[],
  nextAttackBonus: number,
): { hits: number; hybrid: HybridIntentGem; charged: boolean } {
  let hits = 0;
  let hybrid: HybridIntentGem = 'none';
  for (const raw of effects) {
    const inner = /^if .+ then (.+)$/.exec(raw)?.[1] ?? raw;
    const parsed = parseEffect(inner);
    if (!parsed) continue;
    if (parsed.name === 'damage') hits += 1;
    else if (hybrid === 'none') {
      if (parsed.name === 'applyWinded') hybrid = 'winded';
      else if (parsed.name === 'applyFrail') hybrid = 'ruffled';
      else if (parsed.name === 'applyPoison') hybrid = 'fouled';
      else if (parsed.name === 'applyOpenSky') hybrid = 'openSky';
      else if (parsed.name === 'addSnagToDraw' || parsed.name === 'addSnagToDiscard') hybrid = 'snag';
    }
  }
  return {
    hits,
    hybrid: hits > 0 ? hybrid : 'none',
    charged: nextAttackBonus > 0,
  };
}

export const FOUR_SUITS = ['plumes', 'quills', 'basins', 'nests'] as const;
export type SuitKey = (typeof FOUR_SUITS)[number];

/** #10: Four-Suit constellation state for the current turn. */
export function suitConstellationState(
  playedSuits: ReadonlySet<string>,
  playableHandSuits: ReadonlySet<string>,
): { lit: SuitKey[]; missingPlayable?: SuitKey; complete: boolean } {
  const lit = FOUR_SUITS.filter((s) => playedSuits.has(s));
  const complete = lit.length === FOUR_SUITS.length;
  let missingPlayable: SuitKey | undefined;
  if (lit.length === 3) {
    const missing = FOUR_SUITS.find((s) => !playedSuits.has(s));
    if (missing && playableHandSuits.has(missing)) missingPlayable = missing;
  }
  return { lit, missingPlayable, complete };
}

/** #12: Effect-coded Waymark comet color. */
export function waymarkCometColor(effects: readonly string[]): number {
  const names = effects.map((e) => /^\s*(\w+)/.exec(e)?.[1] ?? '');
  if (names.includes('damageAll')) return 0xff7a68;
  if (names.some((n) => n === 'gainCover' || n === 'gainOpenSkyGuard' || n === 'reduceOpenSky' || n === 'reduceNextOpenSky')) return 0x76dcff;
  if (names.includes('heal') || names.includes('cleanseFlock')) return 0x7ee6a8;
  if (names.some((n) => n === 'gainWingbeat' || n === 'gainEnergyNextTurn' || n === 'gainScrap')) return 0xffd275;
  return 0xc9a6ff;
}

/** #13: Context-aware route node pulse color on the Route map. */
export function routeNodePulseAccent(nodeType: string, hpRatio: number, scrap: number): number {
  if ((nodeType === 'basin' || nodeType === 'nest') && hpRatio < 0.55) return 0x7ee6a8;
  if (nodeType === 'market' && scrap >= 55) return 0xf2c97d;
  if (nodeType === 'rival' || nodeType === 'boss') return 0xff8a6b;
  if (nodeType === 'cache') return 0xffe1a3;
  return 0x5fe6ea;
}
