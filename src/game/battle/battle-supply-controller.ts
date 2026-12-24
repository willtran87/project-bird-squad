// Supply use in combat: the Supply drawer (lazy route-supply-drawer reader),
// arming/confirming a Supply, interruptible discard/return choices, conditional
// Supply effects and the feedback strip. Extracted from battle-scene.ts (A36);
// the scene keeps same-named delegating methods.
import type { RuntimeSupply } from '../types';
import { formatEffects } from '../shared/effect-text';
import { fitTextExcerpt } from '../text-excerpt';
import { UI_BODY, UI_BOLD, UI_FONT, UI_GOLD } from '../theme';
import { alphaSupplyLibrary } from '../runtime-data';
import { loadRouteSupplyDrawerModule } from '../shared/lazy-modules';
import { LAZY_LOAD_FAILED } from '../shared/session-config';
import { playUiSound } from '../shared/ui-helpers';
import { announceScreenReader } from '../screen-reader-accessibility';
import { GAME_HEIGHT, GAME_WIDTH } from '../shared/layout-constants';
import { supplyAccent } from '../shared/route-text';
import { controlBindingLabel } from '../input-bindings';
import { activeSeed, currentMap } from '../shared/run-session';
import { birdAudio } from '../shared/bird-audio-director';
import { parseEffect, parseEffectValue } from '../effects/effect-parser';
import Phaser from 'phaser';
import { burst } from '../fx';
import { cleanseFlockDebuffs } from '../enemy-damage';
import type { BattleScene } from '../../scenes/battle-scene';

export function supplyFeedbackSummary(scene: BattleScene, supply: RuntimeSupply, repeats = 1) {
  const summary = formatEffects(supply.effects)
    .replace(/\s+/g, ' ')
    .replace(/\.$/, '');
  return repeats > 1 ? `x${repeats}: ${summary}` : summary;
}

export function showSupplyFeedback(scene: BattleScene, supply: RuntimeSupply, repeats = 1) {
  const summary = scene.supplyFeedbackSummary(supply, repeats);
  scene.supplyFeedback = [
    { id: supply.id, name: supply.name, summary, timing: supply.timing, turn: scene.turn },
    ...scene.supplyFeedback
  ].slice(0, 4);

  scene.presentTriggerFeedback(supply.name, summary, 0xffb86b);
}

export function supplyGlyph(scene: BattleScene, supply: RuntimeSupply) {
  switch (supply.category) {
    case 'snack': return 'S';
    case 'flare': return 'F';
    case 'tool': return 'T';
    case 'call': return 'C';
    default: return '?';
  }
}

export function renderSupplyFeedbackStrip(scene: BattleScene) {
  const latest = scene.supplyFeedback[0];
  if (!latest) return;
  if (latest.turn === scene.turn && scene.fxLayer?.active) return;
  const x = 194;
  const y = 184;
  scene.root.add(scene.add.rectangle(x, y, 286, 64, 0x07101c, 0.96)
    .setStrokeStyle(1, 0xffb86b, 0.5).setName('combat-supply-feedback-frame'));
  scene.root.add(fitTextExcerpt(scene.add.text(x - 129, y - 25, '', {
    fontFamily: UI_FONT, fontSize: '21px', fontStyle: UI_BOLD, color: UI_GOLD,
    wordWrap: { width: 258, useAdvancedWrap: true }, resolution: 2,
  }).setName('combat-supply-feedback-name'), latest.name, 1));
  scene.root.add(scene.add.text(x - 129, y + 3, 'Used · Read in Supplies', {
    fontFamily: UI_FONT, fontSize: '19px', color: UI_BODY, resolution: 2,
  }).setName('combat-supply-feedback-hint'));
}

export function battleUsableSupplyIndices(scene: BattleScene) {
  return scene.runSupplies.flatMap((id, index) => {
    const supply = alphaSupplyLibrary.get(id);
    return supply && supply.timing !== 'route' ? [index] : [];
  });
}

export function ensureBattleSupplyDrawer(scene: BattleScene) {
  if (scene.battleSupplyDrawerModule || scene.battleSupplyDrawerLoading || scene.battleSupplyDrawerFailed) return;
  scene.battleSupplyDrawerLoading = true;
  void loadRouteSupplyDrawerModule()
    .then((module) => {
      if (!scene.sys.settings.active) return;
      scene.battleSupplyDrawerModule = module;
      scene.battleSupplyDrawerLoading = false;
      if (scene.supplyDrawerOpen) scene.requestBattleRender();
    })
    .catch((error) => {
      scene.battleSupplyDrawerLoading = false;
      scene.battleSupplyDrawerFailed = true;
      console.warn(LAZY_LOAD_FAILED, error);
      if (scene.sys.settings.active && scene.supplyDrawerOpen) scene.requestBattleRender();
    });
}

export function toggleBattleSupplyDrawer(scene: BattleScene, inputActive = false) {
  if (scene.supplyDrawerOpen) {
    scene.supplyDrawerOpen = false;
    scene.supplyDrawerArmedIndex = undefined;
    scene.supplyDrawerInputActive = false;
    scene.requestBattleRender();
    return;
  }
  if (scene.mode !== 'battle' || scene.combatInteractionLocked() || scene.inspectOverlay || scene.waymarkDrawerOpen) return;
  const usable = scene.battleUsableSupplyIndices();
  scene.supplyDrawerOpen = true;
  scene.supplyDrawerFocusIndex = usable[0] ?? 0;
  scene.supplyDrawerArmedIndex = undefined;
  scene.supplyDrawerInputActive = inputActive;
  scene.inspectOverlay = undefined;
  scene.waymarkDrawerOpen = false;
  scene.queueCurrentSupplyArtLoad();
  scene.queueBattleDrawerUiLoad();
  scene.ensureBattleSupplyDrawer();
  scene.requestBattleRender();
}

export function moveBattleSupplyFocus(scene: BattleScene, direction: -1 | 1) {
  if (scene.pauseOverlayOpen || scene.settingsOverlayOpen) return;
  const usable = scene.runSupplies.map((_id, index) => index);
  if (!usable.length) {
    playUiSound('locked');
    return;
  }
  const current = usable.indexOf(scene.supplyDrawerFocusIndex);
  scene.supplyDrawerFocusIndex = usable[(current < 0 ? 0 : current + direction + usable.length) % usable.length];
  scene.supplyDrawerArmedIndex = undefined;
  scene.supplyDrawerInputActive = true;
  playUiSound('confirm');
  scene.requestBattleRender();
}

export function requestBattleSupplyUse(scene: BattleScene, index: number) {
  const id = scene.runSupplies[index];
  const supply = id ? alphaSupplyLibrary.get(id) : undefined;
  if (!supply || supply.timing === 'route' || scene.combatInteractionLocked()) {
    if (supply && !scene.combatInteractionLocked()) {
      scene.supplyDrawerFocusIndex = index;
      scene.supplyDrawerArmedIndex = undefined;
      scene.requestBattleRender();
    }
    playUiSound('locked');
    return;
  }
  scene.supplyDrawerFocusIndex = index;
  scene.supplyDrawerInputActive = true;
  if (scene.supplyDrawerArmedIndex !== index) {
    scene.supplyDrawerArmedIndex = index;
    playUiSound('confirm');
    announceScreenReader(`${supply.name} selected. Confirm again to use it, or Back to keep it packed.`);
    scene.requestBattleRender();
    return;
  }
  scene.supplyDrawerArmedIndex = undefined;
  scene.useSupply(index);
}

export function renderSupplyDrawer(scene: BattleScene) {
  scene.ensureBattleSupplyDrawer();
  if (!scene.battleSupplyDrawerModule) {
    scene.root.add(scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x020409, 0.76)
      .setInteractive({ useHandCursor: false }));
    scene.root.add(scene.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2, scene.battleSupplyDrawerFailed ? 'Supply drawer unavailable' : 'Opening Supply drawer...', {
      fontFamily: UI_FONT,
      fontSize: '20px',
      fontStyle: UI_BOLD,
      color: scene.battleSupplyDrawerFailed ? '#ffb09a' : '#ffe1a3',
    }).setOrigin(0.5));
    return;
  }
  const capacity = scene.runSupplyCapacity;
  scene.battleSupplyDrawerModule.renderRouteSupplyDrawer(scene, {
    recent: scene.supplyFeedback,
    entries: Array.from({ length: capacity }, (_entry, index) => {
      const supply = alphaSupplyLibrary.get(scene.runSupplies[index] ?? '');
      if (!supply) return {};
      return {
        id: supply.id,
        glyph: scene.supplyGlyph(supply),
        accent: supplyAccent(supply),
        name: supply.name,
        summary: formatEffects(supply.effects),
        timing: supply.timing,
        usable: !scene.combatInteractionLocked() && supply.timing !== 'route',
      };
    }),
    filled: scene.runSupplies.length,
    capacity,
    focusIndex: scene.supplyDrawerFocusIndex,
    inputActive: scene.supplyDrawerInputActive,
    armedIndex: scene.supplyDrawerArmedIndex,
    confirmLabel: controlBindingLabel('confirm'),
    backLabel: controlBindingLabel('back'),
    addTo: (object) => scene.root.add(object),
    onClose: () => scene.handleBattleBack(),
    onActivate: (index) => scene.requestBattleSupplyUse(index),
    onBrowse: (direction) => scene.moveBattleSupplyFocus(direction),
  });
}

export function useSupply(scene: BattleScene, index: number) {
  if (scene.combatInteractionLocked()) return;
  const id = scene.runSupplies[index];
  const supply = id ? alphaSupplyLibrary.get(id) : undefined;
  if (!supply || supply.timing === 'route') return;
  const repeats = scene.pendingSupplyRepeats > 0 ? 1 + scene.pendingSupplyRepeats : 1;
  scene.pendingSupplyRepeats = 0;
  const plan = scene.relicImpact?.prepareSupplyUsePlan(scene.runStartedAtMs, activeSeed, id, supply, repeats);
  const effects = plan ? plan.effects : Array.from({ length: repeats }, () => supply.effects).flat();
  const tv = scene.normalizeSelectedEnemy() ? scene.enemyView(scene.normalizeSelectedEnemy()!) : undefined;
  scene.supplyDrawerOpen = false;
  scene.supplyDrawerArmedIndex = undefined;
  scene.supplyDrawerInputActive = false;
  scene.resolveSupplyEffectsInteractive(effects, supply.name, () => {
    const retain = Boolean(scene.relicImpact?.finalizeSupplyConsumption(scene.runStartedAtMs, activeSeed, id));
    if (!retain) {
      const liveIndex = scene.runSupplies.indexOf(id);
      if (liveIndex >= 0) scene.runSupplies.splice(liveIndex, 1);
    }
    scene.runSuppliesUsed.push(id);
    scene.showSupplyFeedback(supply, repeats);
    birdAudio.play('supplyUse', Math.min(1.25, 0.86 + repeats * 0.08));
    scene.combatSupplyUseBurst(tv?.x ?? 344, tv?.y ?? 232, repeats > 1 ? 0.76 : 0.64);
    scene.events.emit('supply-used-vfx', supply, repeats, Boolean(plan?.tempered), tv);
    scene.checkSupplyUsedMarks();
    scene.updateFlywayBossBreaks();
    scene.logEvent(`Used ${supply.name}.`);
    scene.checkOutcome();
    scene.requestBattleRender();
  });
}

export function resolveSupplyEffectsInteractive(scene: BattleScene, effects: string[], source: string, onComplete: () => void) {
  if (!scene.discardChoiceModule) {
    effects.forEach((effect) => scene.applySupplyEffect(effect, source));
    onComplete();
    return;
  }
  scene.discardChoiceModule.runInterruptibleSequence({
    items: effects,
    detect: (effect) => {
      let active = effect;
      const conditional = /^if (.+?) then (.+)$/.exec(active);
      if (conditional) {
        if (!scene.checkSupplyCondition(conditional[1])) return undefined;
        active = conditional[2];
      }
      const parsed = parseEffect(active);
      if (parsed && (parsed.name === 'discard' || parsed.name === 'discardUpTo')) return {
        kind: 'discard' as const,
        amount: Math.max(0, Number(parsed.args[0]) || 0),
        optional: parsed.name === 'discardUpTo',
      };
      if (parsed?.name === 'returnDiscard') return {
        kind: 'return' as const,
        filter: parsed.args[0] || 'nonMolt',
        drawAfter: Math.max(0, parseEffectValue(parsed.args[1], 0)),
      };
      return undefined;
    },
    apply: (effect) => scene.applySupplyEffect(effect, source),
    choose: (decision, resume) => {
      if (decision.kind === 'discard') scene.beginDiscardChoice(source, decision.amount, decision.optional, resume);
      else scene.beginReturnChoice(source, decision.filter, decision.drawAfter, resume);
    },
    onComplete,
  });
}

export function checkSupplyCondition(scene: BattleScene, condition: string) {
  const visitedType = /^visitedNodeType\(([a-zA-Z0-9_]+)\)$/.exec(condition);
  if (visitedType) {
    if (scene.completedRouteNodeIds.length > 0 && (scene.relicImpact?.activeFamilyTier(scene.routeMarks, 'route', scene.flyway?.capstone) ?? 0) >= 2) {
      return true;
    }
    const wantedType = visitedType[1];
    return currentMap().nodes.some((node) =>
      node.type === wantedType && scene.completedRouteNodeIds.includes(node.id)
    );
  }
  return false;
}

export function applySupplyEffect(scene: BattleScene, effect: string, source = 'Supply') {
  const conditional = /^if (.+?) then (.+)$/.exec(effect);
  if (conditional) {
    if (scene.checkSupplyCondition(conditional[1])) scene.applySupplyEffect(conditional[2], source);
    return;
  }
  const parsed = parseEffect(effect);
  if (!parsed) return;
  const n = Number(parsed.args[0]) || 0;
  const target = () => scene.normalizeSelectedEnemy();
  switch (parsed.name) {
    case 'healCohesion': case 'heal': scene.healFlock(n, source); break;
    case 'gainResonance': scene.gainResonance(n); break;
    case 'draw': scene.drawCards(n); break;
    case 'discard': case 'discardUpTo': scene.discardCards(n); break;
    case 'gainCover': scene.gainBlock(n, source); break;
    case 'gainWingbeat':
      scene.energy += n;
      scene.observeCardEffect('wingbeats', n);
      scene.logEvent(`${source} gives ${n} Wingbeat.`);
      scene.wingbeatGainFx(n);
      break;
    case 'loseCohesion':
      scene.flock.hp = Math.max(1, scene.flock.hp - n);
      scene.logEvent(`${source} costs ${n} Cohesion.`);
      scene.presentFlockResult(-n, ' Cohesion', '#ff7a6e', source);
      break;
    case 'gainOpenSkyGuard':
      scene.gainOpenSkyGuard(n, source);
      break;
    case 'reduceNextOpenSky':
      scene.flock.openSkyReduction += n;
      scene.logEvent(`${source} softens the next Open Sky increase by ${n}.`);
      break;
    case 'damage': {
      const enemy = target();
      if (enemy) scene.damageEnemy(enemy.id, n, source);
      break;
    }
    case 'damagePierce': {
      const enemy = target();
      if (enemy) scene.damageEnemy(enemy.id, n, source, undefined, true);
      break;
    }
    case 'damageAll':
      scene.enemies
        .filter((enemy) => enemy.hp > 0)
        .forEach((enemy) => scene.damageEnemy(enemy.id, n, source));
      break;
    case 'removeCover': {
      const enemy = target();
      if (!enemy) break;
      const hadCover = enemy.block > 0;
      const removed = Math.min(enemy.block, n);
      enemy.block -= removed;
      scene.logEvent(`${source} strips ${removed} Cover from ${enemy.name}.`);
      const view = scene.enemyView(enemy);
      if (removed > 0) {
        const y = view.y + (enemy.runtime.type === 'boss' ? 56 : 48) * view.scale;
        birdAudio.play('coverBreak', Math.min(1.4, 0.82 + removed * 0.07));
        scene.combatCoverShatter(view.x, y, Phaser.Math.Clamp(0.9 + removed * 0.04, 0.96, 1.18));
        scene.fxGlowPulse(view.x, y, 0x8df4ff, 82, 340, 0.16);
        scene.fxMoteBurst(view.x, y + 6, 0xffcf7a, {
          count: Phaser.Math.Clamp(9 + removed * 2, 10, 22),
          speed: 120,
          lifespan: 340,
          scale: 0.46,
          gravityY: 0,
          spreadX: 18,
          spreadY: 10,
        });
        scene.presentEnemyStatus(enemy, `−${removed} Cover`, '#8df4ff');
      }
      if (hadCover && enemy.block <= 0) scene.checkEnemyCoverBrokenMarks();
      break;
    }
    case 'applyWinded': {
      const enemy = target();
      if (!enemy) break;
      enemy.weak += n;
      scene.logEvent(`${source} leaves ${enemy.name} Winded.`);
      const view = scene.enemyView(enemy);
      scene.presentEnemyStatus(enemy, 'Winded', '#c98bff');
      scene.windedFx(view.x, view.y);
      scene.triggerTalonPinnedOpening(enemy);
      break;
    }
    case 'returnDiscard':
      scene.returnDiscardToHand(parsed.args[0], parseEffectValue(parsed.args[1], 0));
      break;
    case 'nextCoverBonus':
      scene.pendingNestCoverBonus += n;
      scene.logEvent(`${source} primes +${n} Cover for the next Nest brace.`);
      scene.bankNextTurnFx(n, `+${n} next Cover`, '#c9a6ff', 0xc9a6ff);
      break;
    case 'gainEnergyNextTurn':
      scene.nextTurnEnergyBonus += n;
      scene.logEvent(`${source} banks +${n} Wingbeat for next turn.`);
      scene.bankNextTurnFx(n, `+${n} next Wingbeat`, '#dffbff', 0x8df4ff);
      break;
    case 'gainScrap':
      scene.scrap += n;
      scene.runScrapEarned += Math.max(0, n);
      scene.logEvent(`${source} recovers ${n} Scrap.`);
      break;
    case 'resonanceBurst': {
      const enemy = target();
      if (!enemy) break;
      const spent = scene.spark;
      const burst = spent * n;
      if (burst > 0) {
        scene.damageEnemy(enemy.id, burst, source);
        scene.logEvent(`${source} releases ${spent} Resonance for ${burst} damage.`);
        const view = scene.enemyView(enemy);
        scene.presentEnemyStatus(enemy, 'Resonance!', '#8df4ff');
        scene.sparkBurst(view.x, view.y - 22, 0x8df4ff, 30, 210);
      }
      scene.spark = 0;
      scene.observeCardEffect('spent', spent);
      if (spent > 0) scene.checkResonanceSpentMarks();
      break;
    }
    case 'cleanseFlock': {
      scene.cleanseFlock(n, source);
      break;
    }
    case 'enterMolt':
      scene.enterMolt(source);
      break;
    case 'nextTurnDraw':
      scene.nextTurnDrawBonus += n;
      scene.logEvent(n >= 0
        ? `${source} adds +${n} draw next turn.`
        : `${source} cuts ${Math.abs(n)} draw next turn.`);
      scene.bankNextTurnFx(n, n >= 0 ? `+${n} next draw` : `${n} next draw`, n >= 0 ? '#f7d889' : '#ff9d6b', n >= 0 ? 0xf7d889 : 0xff9d6b);
      break;
    case 'retainHand':
      scene.retainCards(n, source);
      break;
    default: break;
  }
}

export function cleanseFlock(scene: BattleScene, amount: number, source = 'Cleanse') {
  const cleared = cleanseFlockDebuffs(scene.flock, amount);
  if (cleared > 0) {
    scene.logEvent(`${source} clears ${cleared} pressure.`);
    scene.cleanseFx(cleared);
  }
}
