// Waymark (route mark) trigger bookkeeping for BattleScene: owned-mark lookup,
// trigger fan-out, once-per-turn/combat latches, Roost retain planning, the
// mapStart district hand-off and the in-combat Waymark drawer. Extracted from
// battle-scene.ts (A36); every function takes the scene as its host and the
// scene keeps same-named delegating methods, so call paths are unchanged.
import type { NextCombatMods, RetainSource } from '../shared/runtime-types';
import { activeSeed, currentCombatNodes } from '../shared/run-session';
import { flywayCoverGain } from '../flyway-rules';
import { alphaRouteMarkLibrary, alphaSupplyLibrary } from '../runtime-data';
import { capstoneMarks } from '../signature-capstones';
import { setBonuses, setBonusText, type SetMoment } from '../waymark-sets';
import { parseEffect, parseEffectValue } from '../effects/effect-parser';
import { birdAudio } from '../shared/bird-audio-director';
import { FLOCK_FX_X, FLOCK_FX_Y } from '../shared/layout-constants';
import { prefersReducedMotion } from '../shared/preferences';
import type { RuntimeRouteMark } from '../types';
import { routeMarkAccent, routeMarkEffects, routeMarkEffectText, routeMarkFamilyLabel } from '../shared/route-text';
import { retainedInOriginalOrder, retainPriorityItems, roostRetainTriggerMatches } from '../effects/retain';
import { OVEREXTENSION_CARD_THRESHOLD } from '../shared/gameplay-constants';
import { loadWaymarkReviewModule, ownedWaymarkReviewEntry } from '../shared/lazy-modules';
import { UI_FONT, UI_SOFT } from '../theme';
import { clamp, playUiSound, renderCloseControl } from '../shared/ui-helpers';
import { withRuntimeLoadTimeout } from '../shared/asset-loading';
import { LAZY_LOAD_FAILED } from '../shared/session-config';
import type { BattleScene } from '../../scenes/battle-scene';

// Consume route-granted pending combat modifiers at combat start (Supplies,
// Signals, and Waymarks that set up the next fight).
export function applyNextCombatMods(scene: BattleScene, pending: NextCombatMods | undefined) {
  if (!pending) return;
  if (pending.wingbeatBonus) { scene.energy += pending.wingbeatBonus; scene.logEvent(`Ivo’s relay adds ${pending.wingbeatBonus} Wingbeat on the opening turn.`); }
  if (pending.openSkyGuard) scene.flock.openSkyGuard += pending.openSkyGuard;
  if (pending.reduceNextOpenSky) scene.flock.openSkyReduction += pending.reduceNextOpenSky;
  if (pending.startOpenSky) { scene.flock.exposed = true; scene.flock.exposedTurns = 2; }
  if (pending.enemyCover) scene.enemies.forEach((enemy) => { enemy.block += pending.enemyCover ?? 0; });
  if (pending.bossDamageShield && currentCombatNodes()[scene.currentRouteIndex]?.type === 'boss') {
    const cover = flywayCoverGain(scene.flyway, pending.bossDamageShield);
    scene.flock.block += cover;
    scene.observeCardEffect('cover', cover);
    scene.logEvent(`Boss prep adds ${cover} Cover.`);
  }
}

// --- Waymarks --------------------------------------------------------------
// Waymarks are persistent run-long item modifiers. Each owned mark fires its authored
// `effect` at its `trigger` through resolveMarkEffect, so authored marks
// actually reshape combat instead of being decorative collectibles.
export function ownedMarkDefs(scene: BattleScene) {
  return [...scene.routeMarks
    .map((id) => alphaRouteMarkLibrary.get(id))
    .filter((mark): mark is NonNullable<typeof mark> => !!mark), ...capstoneMarks(scene.flyway.capstone)];
}

// The closed mark-effect verb set the runtime honors at a trigger point.
// Economy/passive verbs (gainScrap/addHeal/reducePreenPrice/reduceOpenSky/
// gainSupplyChoice) are consumed at their own dedicated sites, not here.
export function resolveMarkEffect(scene: BattleScene, effect: string, markName: string) {
  const parsed = parseEffect(effect);
  if (!parsed) return;
  const rawValue = parseEffectValue(parsed.args[1] ?? parsed.args[0], 0);
  const value = ['gainCover', 'bossDamageShield'].includes(parsed.name) ? flywayCoverGain(scene.flyway, rawValue) : rawValue;
  switch (parsed.name) {
    case 'gainCover':
      scene.flock.block += value;
      scene.observeCardEffect('cover', value);
      if (value > 0) {
        birdAudio.play('cover', Math.min(1.25, 0.72 + value / 14));
        scene.queueFlockMotion('brace');
        scene.presentNumberFeedback(FLOCK_FX_X, FLOCK_FX_Y, '#c9a6ff', {
          target: 'flock', kind: 'cover', source: `Waymark: ${markName}`, amount: value, suffix: ' Cover', reducedMotion: prefersReducedMotion(),
        });
        scene.coverBuildFx('nests');
      }
      break;
    case 'gainCoverPerWaymark': {
      const cover = flywayCoverGain(scene.flyway, value * scene.routeMarks.length);
      scene.flock.block += cover;
      scene.observeCardEffect('cover', cover);
      if (cover > 0) {
        birdAudio.play('cover', Math.min(1.25, 0.72 + cover / 14));
        scene.queueFlockMotion('brace');
        scene.presentNumberFeedback(FLOCK_FX_X, FLOCK_FX_Y, '#c9a6ff', {
          target: 'flock', kind: 'cover', source: `Waymark: ${markName}`, amount: cover, suffix: ' Cover', reducedMotion: prefersReducedMotion(),
        });
        scene.coverBuildFx('nests');
      }
      break;
    }
    case 'gainWingbeat':
      scene.energy += value;
      scene.observeCardEffect('wingbeats', value);
      scene.wingbeatGainFx(value);
      break;
    case 'gainEnergyNextTurn':
      scene.nextTurnEnergyBonus += value;
      scene.bankNextTurnFx(value, `+${value} next Wingbeat`, '#dffbff', 0x8df4ff);
      break;
    case 'gainResonance':
      scene.gainResonance(value);
      break;
    case 'gainScrap':
      scene.scrap += value;
      scene.runScrapEarned += Math.max(0, value);
      break;
    case 'gainOpenSkyGuard':
      scene.gainOpenSkyGuard(value, markName);
      break;
    case 'reduceNextOpenSky':
      scene.flock.openSkyReduction += value;
      break;
    case 'draw':
      scene.drawCards(value);
      break;
    case 'damageAll':
      scene.enemies
        .filter((enemy) => enemy.hp > 0)
        .forEach((enemy) => scene.damageEnemy(enemy.id, value, markName));
      break;
    case 'heal':
      scene.healFlock(value, markName);
      break;
    case 'nextCoverBonus':
      scene.pendingNestCoverBonus += value;
      scene.bankNextTurnFx(value, `+${value} next Cover`, '#c9a6ff', 0xc9a6ff);
      break;
    case 'retainHand':
      scene.retainCards(value, markName);
      break;
    case 'nextTurnDraw':
      scene.nextTurnDrawBonus += value;
      scene.bankNextTurnFx(value, value >= 0 ? `+${value} next draw` : `${value} next draw`, '#f7d889', 0xf7d889);
      break;
    case 'repeatNextSupply':
      scene.pendingSupplyRepeats += value;
      break;
    case 'cleanseFlock':
      scene.cleanseFlock(value, markName);
      break;
    case 'bossDamageShield':
      if (currentCombatNodes()[scene.currentRouteIndex]?.type === 'boss') {
        scene.flock.block += value;
        scene.observeCardEffect('cover', value);
        if (value > 0) {
          birdAudio.play('cover', Math.min(1.25, 0.72 + value / 14));
          scene.queueFlockMotion('brace');
          scene.presentNumberFeedback(FLOCK_FX_X, FLOCK_FX_Y, '#ffe1a3', {
            target: 'flock', kind: 'cover', source: `Waymark: ${markName}`, amount: value, suffix: ' Cover', reducedMotion: prefersReducedMotion(),
          });
          scene.coverBuildFx('nests');
        }
      }
      break;
  }
}

export function markFeedbackSummary(scene: BattleScene, mark: RuntimeRouteMark) {
  const effect = routeMarkEffectText(mark).replace(/\.$/, '')
    .replace(/^The next Supply resolves /, 'Next Supply x')
    .replace(/^Next district starts with /, 'Next district: ');
  const map: Record<string, string> = {
    onSupplyUsed: 'Supply combo', onEnemyCoverBroken: 'Cover broken', onEnterMolt: 'Molt',
    onHealFlock: 'Healing', onRoostWithWingbeat: 'Unspent Wingbeat',
    onRoostWithCardsInHand: 'Held card', onTurnEndNoOverextension: 'Clean Roost',
  };
  if (map[mark.trigger]) return `${map[mark.trigger]}: ${effect}`;
  const suit = /^onSuitPlayed\(([^)]+)\)$/.exec(mark.trigger)?.[1];
  if (suit) return `${suit[0].toUpperCase()}${suit.slice(1)}: ${effect}`;
  const nth = /^onNthCardThisTurn\((\d+)\)$/.exec(mark.trigger)?.[1];
  if (nth) return `Card ${nth}: ${effect}`;
  const lowCard = /^onLowCardTurn\((\d+)\)$/.exec(mark.trigger)?.[1];
  return lowCard ? `${lowCard}-card Roost: ${effect}` : effect;
}

export function showWaymarkFeedback(scene: BattleScene, mark: RuntimeRouteMark) {
  const summary = scene.markFeedbackSummary(mark);
  scene.waymarkFeedback = [
    { id: mark.id, name: mark.name, summary, turn: scene.turn },
    ...scene.waymarkFeedback
  ].slice(0, 4);

  scene.presentTriggerFeedback(mark.name, summary, scene.waymarkAccent(mark));
  scene.events.emit('waymark-fired', mark);
}

export function triggerWaymark(scene: BattleScene, mark: RuntimeRouteMark) {
  routeMarkEffects(mark).forEach((effect) => scene.resolveMarkEffect(effect, mark.name));
  scene.showWaymarkFeedback(mark);
  scene.logEvent(`${mark.name}: ${mark.description}`);
}

export function applyMarkTrigger(scene: BattleScene, trigger: string) {
  for (const mark of scene.ownedMarkDefs()) {
    if (mark.trigger !== trigger) continue;
    scene.triggerWaymark(mark);
  }
}

// Sum the numeric arg of a verb across owned marks at a trigger (for passive
// modifiers like quiet_landing's reduceOpenSky).
export function markValue(scene: BattleScene, trigger: string, verb: string) {
  let total = 0;
  for (const mark of scene.ownedMarkDefs()) {
    if (mark.trigger !== trigger) continue;
    for (const effect of routeMarkEffects(mark)) {
      const parsed = parseEffect(effect);
      if (parsed && parsed.name === verb) total += parseEffectValue(parsed.args[1] ?? parsed.args[0], 0);
    }
  }
  return total;
}

// Reset the per-combat latches and fire combatStart marks. Called once per
// combat from create() (after fxLayer exists), so cover/wingbeat marks land
// on turn 1 and aren't wiped by the next turn's energy/block reset.
export function applyCombatStartMarks(scene: BattleScene) {
  // Practising a later turn restores that turn's board; the fight has already started.
  if (scene.turn > 1) return;
  scene.markFiredThisCombat = new Set();
  scene.markFiredThisTurn = new Set();
  scene.markFirstOpenSkyConsumed = false;
  scene.cardsPlayedThisTurn = 0;
  applySetBonuses(scene, 'combatStart');
  scene.applyMarkTrigger('combatStart');
}

/** Family set bonuses (waymark-sets.ts): at combat start, on entering Molt, and on the third card of every turn. */
export function applySetBonuses(scene: BattleScene, moment: SetMoment, targetId = scene.selectedEnemyId) {
  if (!scene.enemies.some(enemy => enemy.hp > 0)) return;
  const nodeType = currentCombatNodes()[scene.currentRouteIndex]?.type;
  for (const bonus of setBonuses(moment, scene.routeMarks, scene.flyway.capstone, { nodeType, scrap: scene.scrap })) {
    const gain = (verb: string, value = 0) => { if (value) scene.resolveMarkEffect(`${verb}(${value})`, bonus.name); };
    gain('gainCover', bonus.cover);
    gain('gainOpenSkyGuard', bonus.skyGuard);
    gain('gainWingbeat', bonus.wingbeats);
    gain('gainResonance', bonus.resonance);
    gain('draw', bonus.draw);
    if (bonus.flow) {
      const before = scene.flock.flow;
      scene.flock.flow = Math.min(scene.flock.flowMax, before + bonus.flow);
      scene.observeCardEffect('flow', scene.flock.flow - before);
      scene.flowGainFx(scene.flock.flow - before);
    }
    const target = bonus.damage ? scene.enemies.find(enemy => enemy.id === targetId && enemy.hp > 0) ?? scene.enemies.find(enemy => enemy.hp > 0) : undefined;
    if (target && bonus.damage) scene.damageEnemy(target.id, bonus.damage, bonus.name);
    const summary = setBonusText(bonus);
    scene.presentTriggerFeedback(bonus.name, summary, routeMarkAccent(bonus));
    scene.logEvent(`${bonus.name}: ${summary}.`);
  }
}

export function roostRestraintMarkMatches(scene: BattleScene, mark: RuntimeRouteMark, cardsHeld: number, wingbeat: number, cardsPlayed: number) {
  return roostRetainTriggerMatches(mark.trigger, cardsHeld, wingbeat, cardsPlayed, OVEREXTENSION_CARD_THRESHOLD);
}

export function projectedRoostRetainCount(scene: BattleScene) {
  const triggered = scene.ownedMarkDefs()
    .filter((mark) => !scene.markFiredThisCombat.has(mark.id))
    .filter((mark) => scene.roostRestraintMarkMatches(mark, scene.hand.length, scene.energy, scene.cardsPlayedThisTurn))
    .reduce((total, mark) => total + routeMarkEffects(mark).reduce((sum, effect) => {
      const parsed = parseEffect(effect);
      return sum + (parsed?.name === 'retainHand' ? Number(parsed.args[0]) || 0 : 0);
    }, 0), 0);
  return Math.min(scene.hand.length, Math.max(0, scene.pendingRetainHand + triggered));
}

export function retentionPlan(scene: BattleScene) {
  const count = scene.projectedRoostRetainCount();
  const cards = retainPriorityItems(scene.hand, count, scene.selectedInstanceId);
  return {
    count,
    cards,
    selectedPriority: cards.some((card) => card.instanceId === scene.selectedInstanceId)
      ? scene.selectedInstanceId
      : undefined,
  };
}

export function retainCards(scene: BattleScene, amount: number, source: string): RetainSource {
  if (scene.roostRetainPool.length) {
    const retained = retainedInOriginalOrder(
      scene.roostRetainPool,
      amount,
      scene.roostRetainPriorityInstanceId,
    );
    if (retained.length) {
      const retainedIds = new Set(retained.map((card) => card.instanceId));
      scene.roostRetainPool = scene.roostRetainPool.filter((card) => !retainedIds.has(card.instanceId));
      scene.discardPile = scene.discardPile.filter((card) => !retainedIds.has(card.instanceId));
      scene.hand.push(...retained);
      scene.logEvent(`${source} retains ${retained.length} card${retained.length === 1 ? '' : 's'} for next turn.`);
      scene.bankNextTurnFx(retained.length, `Retain ${retained.length}`, '#dffbff', 0x8df4ff);
      return 'roostDiscard';
    }
  }
  scene.pendingRetainHand += amount;
  scene.logEvent(`${source} retains ${amount} card${amount === 1 ? '' : 's'} for next turn.`);
  scene.bankNextTurnFx(amount, `Retain ${amount}`, '#dffbff', 0x8df4ff);
  return 'pending';
}

export function fireOncePerCombatMark(scene: BattleScene, mark: RuntimeRouteMark) {
  if (scene.markFiredThisCombat.has(mark.id)) return;
  scene.markFiredThisCombat.add(mark.id);
  scene.triggerWaymark(mark);
}

export function fireOncePerTurnMark(scene: BattleScene, mark: RuntimeRouteMark) {
  if (scene.markFiredThisTurn.has(mark.id)) return;
  scene.markFiredThisTurn.add(mark.id);
  scene.triggerWaymark(mark);
}

// onNthCardThisTurn(N) marks: fire once per combat the first time the player
// has played N cards in a single turn.
export function checkNthCardMarks(scene: BattleScene, targetId?: string) {
  if (scene.cardsPlayedThisTurn === 3) applySetBonuses(scene, 'thirdCard', targetId);
  for (const mark of scene.ownedMarkDefs()) {
    const nth = /^onNthCardThisTurn\((\d+)\)$/.exec(mark.trigger);
    if (!nth || scene.cardsPlayedThisTurn !== Number(nth[1]) || scene.markFiredThisCombat.has(mark.id)) continue;
    scene.markFiredThisCombat.add(mark.id);
    scene.triggerWaymark(mark);
  }
}

export function checkRoostRestraintMarks(scene: BattleScene, cardsHeldAtRoost: number, wingbeatAtRoost: number, cardsPlayedAtRoost: number) {
  for (const mark of scene.ownedMarkDefs()) {
    if (scene.roostRestraintMarkMatches(mark, cardsHeldAtRoost, wingbeatAtRoost, cardsPlayedAtRoost)) scene.fireOncePerCombatMark(mark);
  }
}

export function checkSupplyUsedMarks(scene: BattleScene) {
  for (const mark of scene.ownedMarkDefs()) {
    if (mark.trigger !== 'onSupplyUsed') continue;
    if (routeMarkEffects(mark).some((effect) => parseEffect(effect)?.name === 'repeatNextSupply')) {
      scene.triggerWaymark(mark);
      continue;
    }
    scene.fireOncePerCombatMark(mark);
  }
}

export function checkEnterMoltMarks(scene: BattleScene) {
  applySetBonuses(scene, 'enterMolt');
  for (const m of scene.ownedMarkDefs()) if (m.trigger === 'onEnterMolt') scene.fireOncePerCombatMark(m);
}

export function checkSuitPlayedMarks(scene: BattleScene, suit: string | null) {
  if (suit) for (const m of scene.ownedMarkDefs()) if (m.trigger === `onSuitPlayed(${suit})`) scene.fireOncePerTurnMark(m);
}

export function checkHealFlockMarks(scene: BattleScene) {
  for (const m of scene.ownedMarkDefs()) if (m.trigger === 'onHealFlock') scene.fireOncePerTurnMark(m);
}

export function checkEnemyCoverBrokenMarks(scene: BattleScene) {
  for (const m of scene.ownedMarkDefs()) if (m.trigger === 'onEnemyCoverBroken') scene.fireOncePerTurnMark(m);
}

export function checkResonanceSpentMarks(scene: BattleScene) {
  for (const mark of scene.ownedMarkDefs()) {
    if (mark.trigger !== 'onResonanceSpent') continue;
    scene.fireOncePerCombatMark(mark);
  }
}

export function checkNoDamageTurnMarks(scene: BattleScene) {
  for (const mark of scene.ownedMarkDefs()) {
    if (mark.trigger !== 'onTurnEndNoHpLoss') continue;
    scene.fireOncePerCombatMark(mark);
  }
}

// mapStart marks grant their supply into the run as the flock enters the next
// district (reused this.runSupplies flows into createRouteReturnState).
export function applyMapStartMarks(scene: BattleScene) {
  for (const mark of scene.ownedMarkDefs()) {
    if (mark.trigger !== 'mapStart') continue;
    for (const effect of routeMarkEffects(mark)) {
      const parsed = parseEffect(effect);
      if (parsed && parsed.name === 'gainSupplyChoice' && scene.runSupplies.length < 2) {
        const ids = [...alphaSupplyLibrary.keys()].filter((id) => !scene.runSupplies.includes(id));
        const pick = ids[Math.floor(scene.combatRandom() * ids.length)];
        if (pick) {
          scene.runSupplies.push(pick);
          scene.logEvent(`${mark.name}: a Supply is stashed for the new district.`);
        }
      }
      if (parsed && parsed.name === 'freePreenNextDistrict') {
        const value = parseEffectValue(parsed.args[1] ?? parsed.args[0], 0) || 1;
        scene.freePreenNextDistrict += value;
        scene.logEvent(`${mark.name}: ${value} free Preen waits in the next district.`);
      }
      if (parsed && parsed.name === 'districtStartKit') {
        const value = parseEffectValue(parsed.args[1] ?? parsed.args[0], 0) || 1;
        scene.freePreenNextDistrict += value;
        for (let i = 0; i < value && scene.runSupplies.length < scene.runSupplyCapacity; i += 1) {
          const ids = [...alphaSupplyLibrary.keys()].filter((id) => !scene.runSupplies.includes(id));
          const pick = ids[Math.floor(scene.combatRandom() * ids.length)];
          if (pick) scene.runSupplies.push(pick);
        }
        scene.logEvent(`${mark.name}: the next district starts with Preen and packed gear.`);
      }
      if (parsed && parsed.name === 'gainScrap') {
        const value = parseEffectValue(parsed.args[1] ?? parsed.args[0], 0);
        scene.scrap += value;
        scene.runScrapEarned += Math.max(0, value);
        scene.logEvent(`${mark.name}: +${value} Scrap waits on the reopened route.`);
      }
    }
  }
}

export function waymarkFamilyLabel(scene: BattleScene, mark: RuntimeRouteMark) {
  return mark.family === 'suit' ? 'Suit Engine' : routeMarkFamilyLabel(mark.family);
}

export function renderWaymarkDrawer(scene: BattleScene) {
  scene.queueBattleDrawerUiLoad();
  const marks = scene.ownedMarkDefs();
  scene.queueCurrentWaymarkArtLoad();
  if (scene.waymarkReviewModule) {
    scene.waymarkReviewModule.renderBattleWaymarks(scene, marks.map(m => {
      const b = ownedWaymarkReviewEntry(m, scene.waymarkFamilyLabel(m));
      return scene.relicImpact ? scene.relicImpact.decorateWaymarkEntry(b, scene.runStartedAtMs, activeSeed, scene.routeMarks, scene.flyway?.capstone, m.family) : b;
    }), () => scene.closeBattleWaymarks());
    return;
  }
  scene.root.add(scene.add.rectangle(640, 360, 1280, 720, 0x020409, 0.9).setInteractive());
  scene.root.add(scene.add.text(640, 330, scene.waymarkReviewFailed ? 'Waymark reader unavailable. Close to keep playing; reload the game to retry.' : 'Opening Waymarks…', {
    fontFamily: UI_FONT, fontSize: '22px', color: UI_SOFT, wordWrap: { width: 700 }, align: 'center',
  }).setOrigin(0.5).setName('battle-waymark-loading'));
  renderCloseControl(scene, obj => scene.root.add(obj), 1040, 160, () => scene.closeBattleWaymarks());
  if (!scene.waymarkReviewLoading && !scene.waymarkReviewFailed) {
    scene.waymarkReviewLoading = true;
    void withRuntimeLoadTimeout(loadWaymarkReviewModule(), 'Waymark reader').then(module => {
      scene.waymarkReviewModule = module;
    }).catch(error => {
      scene.waymarkReviewFailed = true; console.warn(LAZY_LOAD_FAILED, error);
    }).finally(() => {
      scene.waymarkReviewLoading = false;
      if (scene.sys.settings.active && scene.waymarkDrawerOpen) scene.requestBattleRender();
    });
  }
}

export function closeBattleWaymarks(scene: BattleScene) {
  if (!scene.waymarkDrawerOpen || scene.pauseOverlayOpen || scene.settingsOverlayOpen) return;
  scene.waymarkDrawerOpen = false;
  playUiSound('close'); scene.requestBattleRender();
}

export function toggleBattleWaymarks(scene: BattleScene, _focusId?: string) {
  if (!scene.fxLayer?.active || scene.combatInteractionLocked() || scene.supplyDrawerOpen) return;
  if (scene.waymarkDrawerOpen) { scene.closeBattleWaymarks(); return; }
  scene.waymarkDrawerOpen = true;
  scene.waymarkReviewFailed = false;
  scene.requestBattleRender();
}

export function scrollWaymarkDrawer(scene: BattleScene, deltaRows: number) {
  if (!scene.waymarkDrawerOpen || scene.pauseOverlayOpen || scene.settingsOverlayOpen) return;
  const maxScrollRows = Math.max(0, Math.ceil(scene.ownedMarkDefs().length / 3) - 2);
  const next = clamp(scene.waymarkDrawerScroll + deltaRows, 0, maxScrollRows);
  if (next === scene.waymarkDrawerScroll) return;
  scene.waymarkDrawerScroll = next;
  scene.requestBattleRender();
}
