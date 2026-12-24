// Post-combat reward flow: deck-need reading, reward ceremony views and
// renderer hand-off, card/Waymark/upgrade choices and claims, skip handling
// and reward inspection. Extracted from battle-scene.ts (A36); the scene keeps
// same-named delegating methods.
import type { Card } from '../shared/runtime-types';
import { alphaMapProfileLibrary, alphaRouteMarkLibrary } from '../runtime-data';
import { distinctMeaningfulUpgradeCards, districtCardRewardLeans, districtRewardAffinity, districtRewardObservations, draftStructuredRewardChoices, getMapBalanceProfile, REWARD_RARITY_WEIGHTS, rewardBuildObservations } from '../balance';
import { compactSentenceText, formatEffects } from '../shared/effect-text';
import { ALL_ROUTE_MARK_IDS, DEFAULT_REWARD_SKIP_SCRAP, HIGH_TIER_ROUTE_MARK_IDS, KEYSTONE_AT, MARKET_ROUTE_MARK_IDS, WAYMARK_ACTIVE_CAP, WAYMARK_REWARD_CHOICE_COUNT } from '../shared/gameplay-constants';
import { activeMapIndex, activeSeed, arcanaRewardPool, cardLibrary, currentCombatNodes, currentMap } from '../shared/run-session';
import { branchUpgrade, type PreenBranch, rooftopPlanMatch } from '../flyway-rules';
import { loadBattleRewardRendererModule } from '../shared/lazy-modules';
import { LAZY_LOAD_FAILED } from '../shared/session-config';
import { firstFlightGuideStep, markFirstFlightGuideSeen, recordFirstFlightGuideEvent } from '../first-flight-guide';
import { snagCardBorderAsset, uiIconAssets, type UiIconId, waymarkCompactArtAssets } from '../../art-assets';
import { type CardCollectionRecord, discoverCards, loadAccount } from '../meta';
import { aggregateFlockStats, cardStatRows, flockStatLabel } from '../shared/card-stats';
import { decisionBrief } from '../decision-brief';
import { cardLabel, compactCardArtKey, displayName, displayText, isSnagCard } from '../shared/card-presentation';
import type { FlockStatKey, RuntimeRouteMark } from '../types';
import { suitAccentColor } from '../shared/combat-status';
import { rewardProfileForRouteNode, routeMarkFamilyLabel, waymarkGlyph, waymarkSynergyTags } from '../shared/route-text';
import { controlBindingLabel } from '../input-bindings';
import { GAME_HEIGHT, GAME_WIDTH } from '../shared/layout-constants';
import { prefersReducedMotion } from '../shared/preferences';
import { prefersLeanEffects } from '../graphics-quality';
import { colorCueState } from '../visual-accessibility';
import { UI_BOLD, UI_CYAN, UI_FONT, UI_GOLD, UI_SOFT } from '../theme';
import { addUiIconImage } from '../shared/asset-loading';
import { addWaymarkWithCapacity, playUiSound } from '../shared/ui-helpers';
import { announceScreenReader } from '../screen-reader-accessibility';
import { cloneCard, shuffle } from '../shared/run-state';
import { birdAudio } from '../shared/bird-audio-director';
import { memoryStorageSessionActive } from '../safe-storage';
import { deterministicChance, deterministicRankedIds } from '../deterministic-draw';
import { difficultyMods } from '../difficulty';
import type { BattleScene } from '../../scenes/battle-scene';

// "Treat rewards as problem solving": classify what the current deck is short
// on so the player can pick intentionally (next-level-implementation-spec Phase 4).
export function deckNeedSummary(scene: BattleScene) {
  const cards = scene.allDeckCards();
  const has = (card: Card, tag: string) => card.runtime.tags.includes(tag);
  const count = (predicate: (card: Card) => boolean) => cards.filter(predicate).length;
  const rate = (n: number): 'low' | 'steady' | 'strong' => (n <= 1 ? 'low' : n <= 3 ? 'steady' : 'strong');
  return {
    damage: rate(count((card) => card.role === 'attack' || has(card, 'attack'))),
    cover: rate(count((card) => has(card, 'cover'))),
    recovery: rate(count((card) => has(card, 'heal') || has(card, 'regen'))),
    draw: rate(count((card) => has(card, 'draw') || has(card, 'draw-next'))),
    moltSafety: rate(count((card) => card.type === 'molt' || has(card, 'molt') || has(card, 'open-sky')))
  };
}

export function cardNeedTags(scene: BattleScene, card: Card): string[] {
  const waymarks = scene.routeMarks.flatMap((id) => {
    const mark = alphaRouteMarkLibrary.get(id);
    return mark ? [mark] : [];
  });
  return rewardBuildObservations(
    card,
    scene.allDeckCards(),
    waymarks,
    (name) => compactSentenceText(name, 18, 1),
    KEYSTONE_AT,
  );
}

export function districtBias(scene: BattleScene) {
  return alphaMapProfileLibrary.get(currentMap().id)?.rewardBias ?? [];
}

export function districtLeans(scene: BattleScene) {
  return districtCardRewardLeans(scene.districtBias());
}

export function rewardObservations(scene: BattleScene, card: Card): string[] {
  const observations = districtRewardObservations(card, scene.districtBias(), scene.cardNeedTags(card));
  if (activeMapIndex === 0 && rooftopPlanMatch(scene.flyway.rooftopPlan, card.runtime)) {
    const plan = scene.flyway.rooftopPlan === 'shelter' ? 'Hold & Answer · Cover / Retain setup'
      : scene.flyway.rooftopPlan === 'tempo' ? 'Chorus Engine · Resonance / Wingbeat engine' : 'Storm Window · Molt / Open Sky safety';
    // The focused reward footer shows two rows. Keep its caution visible.
    return [plan, ...observations.filter(row => row.startsWith('!')), ...observations.filter(row => !row.startsWith('!'))];
  }
  return observations;
}

export function rewardPresentationReady(scene: BattleScene) {
  return Boolean(scene.battleRewardRendererModule) || scene.battleRewardRendererFailed;
}

export function ensureBattleRewardRenderer(scene: BattleScene) {
  if (scene.battleRewardRendererModule || scene.battleRewardRendererLoading || scene.battleRewardRendererFailed) return;
  scene.battleRewardRendererLoading = true;
  void loadBattleRewardRendererModule()
    .then((module) => {
      if (!scene.sys.settings.active) return;
      scene.battleRewardRendererModule = module;
      scene.battleRewardRendererLoading = false;
      scene.requestBattleRender();
    })
    .catch((error) => {
      console.warn(LAZY_LOAD_FAILED, error);
      if (!scene.sys.settings.active) return;
      scene.battleRewardRendererLoading = false;
      scene.battleRewardRendererFailed = true;
      scene.requestBattleRender();
    });
}

export function rewardDeckNeedView(scene: BattleScene) {
  const guideStep = firstFlightGuideStep();
  if (guideStep === 'reward') markFirstFlightGuideSeen(guideStep);
  const summary = scene.deckNeedSummary();
  const allEntries: Array<[string, 'low' | 'steady' | 'strong', UiIconId]> = [
    ['Damage', summary.damage, 'release-card'],
    ['Cover', summary.cover, 'cover-shield'],
    ['Recovery', summary.recovery, 'flock-heart'],
    ['Draw', summary.draw, 'draw-stack'],
    ['Molt safety', summary.moltSafety, 'preen-kit']
  ];
  const priority = { low: 0, steady: 1, strong: 2 } as const;
  return {
    guide: guideStep === 'reward'
      ? 'GUIDE: COMPARE THE DECK SIGNALS  /  SKIP IS AN INTENTIONAL CHOICE'
      : 'DECK READ  /  THREE MOST USEFUL SIGNALS',
    entries: [...allEntries]
      .sort((a, b) => priority[a[1]] - priority[b[1]])
      .slice(0, 3)
      .map(([label, rank, icon]) => ({ label, rank, icon }))
  };
}

export function rewardCardView(scene: BattleScene, card: Card, index: number, collection?: CardCollectionRecord, targeted = false) {
  const needTags = scene.mode === 'cardReward' ? scene.rewardObservations(card) : scene.cardNeedTags(card);
  const stats = cardStatRows(card).slice(0, 2);
  return {
    quickRead: decisionBrief({ ...card, upgraded: scene.mode === 'upgradeReward' || card.upgraded, name: displayName(card) }, scene.allDeckCards().map(c => ({ ...c, name: displayName(c) }))),
    passiveDelta: (() => {
      const before = aggregateFlockStats(scene.allDeckCards());
      const after = aggregateFlockStats(scene.mode === 'upgradeReward'
        ? scene.allDeckCards().map(c => c.id === card.id ? { ...c, upgraded: true } : c) : [...scene.allDeckCards(), card]);
      return Object.keys(after).flatMap(key => {
        const delta = (after[key as FlockStatKey] ?? 0) - (before[key as FlockStatKey] ?? 0);
        const label = ({cohesion:'HP',damage:'ATK',cover:'Cover',regen:'Regen',draw:'Draw',resonance:'Res',moltPower:'Molt',openSkyGuard:'Guard'} as Record<string,string>)[key] ?? flockStatLabel(key as FlockStatKey);
        return delta ? [`${label} ${delta > 0 ? '+' : ''}${delta}`] : [];
      }).join(' · ') || 'No passive stat change';
    })(),
    id: card.id,
    name: displayName(card),
    bird: card.bird,
    cost: card.cost,
    label: cardLabel(card),
    summary: displayText(card),
    molt: Boolean(card.moltText),
    upgraded: Boolean(card.upgraded),
    accent: card.upgraded ? 0x24d0d6 : card.type === 'major' ? 0xd8a840 : card.type === 'molt' ? 0xc56cff : suitAccentColor(card),
    accentText: card.type === 'major' ? '#ffe1a3' : card.type === 'molt' ? '#e6c4ff' : '#8df4ff',
    footerRows: needTags.length ? needTags : stats,
    footerUsesObservations: needTags.length > 0,
    collectionStatus: scene.mode === 'cardReward'
      ? { firstClaim: !collection, timesClaimed: collection?.timesClaimed ?? 0, targeted }
      : undefined,
    decisionPreview: {
      kind: (scene.mode === 'upgradeReward' ? 'preen' : 'add') as 'add' | 'preen',
      deckBefore: scene.allDeckCards().length,
      before: card.text,
      after: card.upgradedText,
      moltBefore: card.moltText,
      moltAfter: card.moltTextUpgraded,
      statChanges: cardStatRows({ ...card, upgraded: true }).filter((row) => !cardStatRows(card).includes(row)),
    },
    artKey: compactCardArtKey(card),
    snag: isSnagCard(card),
    focused: !scene.rewardSkipArmed && scene.battleInputActive && index === scene.controllerChoiceIndex,
    armed: scene.rewardChoiceArmedId === card.id,
  };
}

export function rewardWaymarkView(scene: BattleScene, mark: RuntimeRouteMark, index: number) {
  return {
    id: mark.id,
    name: mark.name,
    glyph: waymarkGlyph(mark),
    familyLabel: routeMarkFamilyLabel(mark.family),
    source: mark.source,
    rarity: mark.rarity,
    trigger: mark.trigger,
    familyCount: scene.routeMarks.filter((id) => alphaRouteMarkLibrary.get(id)?.family === mark.family).length,
    description: mark.description,
    tags: waymarkSynergyTags(mark),
    accent: mark.family === 'bossPrep' ? 0xff6b57 : mark.family === 'molt' ? 0xc9a6ff : 0xd8a840,
    artKey: waymarkCompactArtAssets[mark.id]?.key,
    focused: scene.battleInputActive && index === scene.controllerChoiceIndex,
    armed: scene.rewardChoiceArmedId === mark.id,
  };
}

export function renderRewardCeremony(battle: BattleScene) {
  battle.queueBattleRewardUiLoad();
  if (battle.mode === 'waymarkReward') battle.queueWaymarkRewardArtLoad();
  else battle.queueCardArtLoad(battle.mode === 'cardReward' ? battle.rewardChoices : battle.upgradeChoices);
  if (!battle.rewardPresentationReady()) {
    battle.ensureBattleRewardRenderer();
    battle.renderRewardRendererLoading();
    return;
  }
  if (!battle.battleRewardRendererModule) {
    battle.renderRewardRendererFallback();
    return;
  }
  battle.normalizeCombatChoiceIndex();
  const mode = battle.mode;
  const isCardReward = mode === 'cardReward';
  const cards = mode === 'cardReward' ? battle.rewardChoices : mode === 'upgradeReward' ? battle.upgradeChoices : [];
  const account = isCardReward ? loadAccount() : undefined;
  const cardCollection = account?.cardCollection ?? {};
  const collectionTargets = new Set(account?.hunt ?? []);
  const title = mode === 'cardReward' ? 'Add to the Flock' : mode === 'upgradeReward' ? 'Preen a Card' : 'Claim a Waymark';
  const districtLean = isCardReward ? battle.districtLeans() : [];
  const subtitle = mode === 'cardReward'
    ? `Pick a card or take Scrap.${districtLean.length ? ` District lean: ${districtLean.join(' / ')}.` : ''}`
    : mode === 'upgradeReward' ? 'Pick one card.' : `Read effects, then choose one Waymark. ${controlBindingLabel('roost')} / Y: Read.`;
  const result = battle.battleRewardRendererModule.renderRewardCeremony({
    scene: battle,
    target: battle.root,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    kind: mode === 'waymarkReward' ? 'waymark' : mode === 'upgradeReward' ? 'upgrade' : 'card',
    title,
    subtitle,
    reducedMotion: prefersReducedMotion(),
    leanEffects: prefersLeanEffects(),
    reinforcedColorCues: colorCueState().reinforced,
    fontFamily: UI_FONT,
    boldFontStyle: UI_BOLD,
    goldColor: UI_GOLD,
    cyanColor: UI_CYAN,
    softColor: UI_SOFT,
    textures: {
      ceremonyBackdrop: uiIconAssets['reward-ceremony-backdrop'].key,
      headerPlaque: uiIconAssets['reward-header-plaque'].key,
      choiceSpotlight: uiIconAssets['reward-choice-spotlight'].key,
      choiceGlowBurst: uiIconAssets['reward-choice-glow-burst'].key,
      choiceHoverRing: uiIconAssets['reward-choice-hover-ring'].key,
      choiceCardFrame: uiIconAssets['reward-choice-card-frame'].key,
      deckNeedChipFrame: uiIconAssets['reward-deck-need-chip-frame'].key,
      skipCommandFrame: uiIconAssets['reward-skip-command-frame'].key,
      snagBorder: snagCardBorderAsset.key
    },
    deckNeeds: isCardReward ? battle.rewardDeckNeedView() : undefined,
    cards: cards.map((card, index) => battle.rewardCardView(card, index, cardCollection[card.id], collectionTargets.has(card.id))),
    waymarks: battle.waymarkChoices.map((mark, index) => battle.rewardWaymarkView(mark, index)),
    waymarkBuildCards: battle.allDeckCards(),
    waymarkSupplyCount: battle.runSupplies.length,
    skip: isCardReward ? {
      scrap: battle.currentSkipScrapReward(),
      deckSize: battle.allDeckCards().length,
      scrapAfter: battle.scrap + battle.currentSkipScrapReward(),
      armed: battle.rewardSkipArmed,
    } : undefined,
    addIcon: (icon, x, y, size) => addUiIconImage(battle, icon as UiIconId, x, y, size),
    onCardSelect: (cardId) => battle.requestRewardChoice(cardId),
    onCardInspect: (cardId) => battle.openRewardCardInspection(cardId),
    failedArtKeys: battle.rewardArtFailedKeys,
    onCardArtRetry: (cardId) => {
      const card = cards.find(candidate => candidate.id === cardId);
      if (card) battle.queueCardArtLoad([card], true);
    },
    onCardOut: () => battle.hideCardPreview(),
    onWaymarkSelect: (waymarkId) => battle.requestRewardChoice(waymarkId),
    onWaymarkInspect: (waymarkId) => battle.openWaymarkRewardDetail(waymarkId),
    onWaymarkBuildRead: (waymarkId, observations) => {
      battle.waymarkRewardBuildObservations[waymarkId] = observations;
    },
    onSkip: () => battle.requestSkipCardReward()
  });
  battle.rewardChoiceGlowBurstBursts += result.glowBursts;
}

export function renderRewardRendererLoading(scene: BattleScene) {
  scene.battleHandRendererModule?.renderCombatRewardLoading(scene);
}

export function renderRewardRendererFallback(scene: BattleScene) {
  scene.normalizeCombatChoiceIndex();
  scene.battleHandRendererModule?.renderCombatRewardFallback(scene);
  if (scene.mode !== 'cardReward') return;
  scene.battleHandRendererModule?.renderRewardSkipFallback(scene);
}

export function showChoiceCardDetail(scene: BattleScene, card: Card, x: number, _y: number) {
  const previewX = x <= GAME_WIDTH / 2 ? GAME_WIDTH - 170 : 170;
  scene.showCardPreview(card, previewX);
}

export function focusedRewardCard(scene: BattleScene) {
  return scene.battleHandRendererModule?.focusedRewardCard(scene);
}

export function toggleFocusedRewardCardInspection(scene: BattleScene) {
  if (scene.rewardInspectionCardId) {
    scene.closeRewardCardInspection();
    return;
  }
  const card = scene.focusedRewardCard();
  if (card) scene.openRewardCardInspection(card.id);
}

export function openRewardCardInspection(scene: BattleScene, cardId: string) {
  if (scene.mode === 'cardReward' && scene.rewardSkipArmed) return;
  scene.rewardSkipArmed = false;
  const armedChoiceId = scene.rewardChoiceArmedId;
  const choices = scene.mode === 'cardReward' ? scene.rewardChoices : scene.upgradeChoices;
  const armedReturnIndex = armedChoiceId
    ? choices.findIndex((choice) => choice.id === armedChoiceId)
    : -1;
  const card = scene.battleHandRendererModule?.openRewardCardInspection(scene, cardId);
  if (card) {
    scene.queueCardArtLoad([card], true);
    if (armedReturnIndex >= 0) {
      scene.controllerChoiceIndex = armedReturnIndex;
      scene.battleInputActive = true;
      scene.requestBattleRender();
    }
    playUiSound('confirm');
    const returnMessage = armedReturnIndex >= 0
      ? `${displayName(choices[armedReturnIndex])} remains selected; Back restores its confirmation without claiming it.`
      : 'Back returns to the same reward choice without claiming it.';
    announceScreenReader(`Inspecting ${displayName(card)}. ${returnMessage}`);
  }
}

export function closeRewardCardInspection(scene: BattleScene) {
  if (scene.battleHandRendererModule?.closeRewardCardInspection(scene)) playUiSound('close');
}

export function renderRewardCardInspection(scene: BattleScene) {
  scene.battleHandRendererModule?.syncRewardCardInspection(scene, {
    target: scene.fxLayer,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    fontFamily: UI_FONT,
    boldFontStyle: UI_BOLD,
    backLabel: controlBindingLabel('back'),
    returnLabel: scene.rewardChoiceArmedId ? 'Return to confirm pick' : 'Return to this choice',
    onClose: () => scene.closeRewardCardInspection(),
  });
}

export function chooseRewardCard(scene: BattleScene, cardId: string) {
  const reward = scene.rewardChoices.find((card) => card.id === cardId);
  if (!reward) return;
  scene.rewardSkipArmed = false;
  scene.rewardChoiceArmedId = undefined;
  scene.rewardInspectionCardId = undefined;
  scene.rewardInspectionLayer = undefined;
  if (scene.hasCardInDeck(reward.id)) {
    scene.logEvent(`${displayName(reward)} is already in the deck.`);
    scene.rewardChoices = [];
    scene.resolvePostCardReward();
    return;
  }
  scene.rewardClaims.push({ id: reward.id, receipt: `${scene.runStartedAtMs}:${activeSeed}:${activeMapIndex}:${scene.currentRouteIndex}:${reward.id}` });
  scene.discardPile.push(cloneCard(reward.id));
  birdAudio.play('reward');
  scene.logEvent(memoryStorageSessionActive()
    ? `${displayName(reward)} joins this practice flight. Nothing saved.`
    : `${displayName(reward)} joins this flight.`);
  scene.applyFlockStats(false);
  scene.runRewardEvents.push({ offered: scene.rewardChoices.map((card) => card.id), picked: reward.id, skipped: false, decisionMs: Math.max(0, Date.now() - scene.rewardDecisionStartedAtMs) });
  recordFirstFlightGuideEvent('reward');
  scene.rewardChoices = [];
  scene.resolvePostCardReward();
}

// Decline the card reward intentionally; take a small Scrap fallback instead
// (next-level-implementation-spec "rewards support skip or fallback decisions").
export function requestSkipCardReward(scene: BattleScene) {
  scene.rewardChoiceArmedId = undefined;
  if (scene.rewardSkipArmed) return scene.skipCardReward();
  scene.rewardSkipArmed = true;
  scene.hideCardPreview();
  playUiSound('confirm');
  scene.requestBattleRender();
}

export function handleBattleSkipOrRunKit(scene: BattleScene) {
  if (scene.combatCardDetail?.active) return;
  if (scene.mode === 'cardReward') {
    if (scene.rewardPresentationReady() && !scene.settingsOverlayOpen && !scene.pauseOverlayOpen) {
      scene.requestSkipCardReward();
    }
    return;
  }
  if (scene.mode !== 'battle' || scene.settingsOverlayOpen || scene.pauseOverlayOpen || scene.inspectOverlay || scene.waymarkDrawerOpen) return;
  scene.toggleBattleSupplyDrawer(true);
}

export function skipCardReward(scene: BattleScene) {
  if (!scene.rewardChoices.length) return;
  scene.rewardSkipArmed = false;
  const skipScrap = scene.currentSkipScrapReward();
  scene.runRewardEvents.push({ offered: scene.rewardChoices.map((card) => card.id), skipped: true, fallback: 'scrap', decisionMs: Math.max(0, Date.now() - scene.rewardDecisionStartedAtMs) });
  recordFirstFlightGuideEvent('reward');
  scene.scrap += skipScrap;
  scene.runScrapEarned += Math.max(0, skipScrap);
  birdAudio.play('reward', 0.72);
  scene.logEvent(`Skipped the card reward for +${skipScrap} Scrap.`);
  scene.rewardChoices = [];
  scene.resolvePostCardReward();
}

export function currentSkipScrapReward(scene: BattleScene) {
  return getMapBalanceProfile(currentMap().id, currentMap().index).economy.skipScrap ?? DEFAULT_REWARD_SKIP_SCRAP;
}

export function beginPostCombatRewards(scene: BattleScene) {
  birdAudio.setMood('victory');
  scene.fxLayer.removeAll(true);
  scene.activeGeneratedFxSprites = 0;
  scene.activeFxParticleBursts = 0;
  scene.queueBattleRewardUiLoad();
  scene.applyCombatEconomyRewards();
  scene.waymarkChoices = scene.createWaymarkRewardChoices();
  scene.waymarkRewardBuildObservations = {};
  scene.rewardChoiceArmedId = undefined;
  if (scene.waymarkChoices.length > 1) {
    scene.mode = 'waymarkReward';
    scene.controllerChoiceIndex = 0;
    scene.battleInputActive = false;
    scene.saveRewardCheckpoint('waymarkReward');
    scene.renderAll();
    return;
  }
  if (scene.waymarkChoices.length === 1) {
    scene.claimWaymarkReward(scene.waymarkChoices[0].id);
  } else {
    scene.combatRouteMarkResolved = true;
  }
  scene.beginCardReward();
}

export function beginCardReward(scene: BattleScene) {
  scene.rewardSkipArmed = false;
  scene.rewardChoiceArmedId = undefined;
  scene.rewardChoices = scene.createRewardChoices();
  scene.rewardDecisionStartedAtMs = Date.now();
  if (scene.rewardChoices.length) {
    scene.mode = 'cardReward';
    scene.controllerChoiceIndex = 0;
    scene.battleInputActive = false;
    scene.saveRewardCheckpoint('cardReward');
  } else {
    scene.logEvent('No crew cards remain.');
    scene.resolvePostCardReward();
    return;
  }
  scene.renderAll();
}

export function chooseWaymarkReward(scene: BattleScene, markId: string) {
  if (scene.mode !== 'waymarkReward' || !scene.waymarkChoices.some(mark => mark.id === markId)) return;
  scene.rewardChoiceArmedId = undefined;
  scene.claimWaymarkReward(markId);
  birdAudio.play('reward');
  scene.waymarkChoices = [];
  scene.beginCardReward();
}

export function claimWaymarkReward(scene: BattleScene, markId: string) {
  const mark = alphaRouteMarkLibrary.get(markId);
  if (!mark) return;
  const result = addWaymarkWithCapacity(scene.routeMarks, mark.id);
  scene.routeMarks = result.routeMarks;
  scene.combatRouteMarkAwarded = mark;
  scene.combatRouteMarkResolved = true;
  scene.events.emit('waymark-claimed', mark, result.replaced);
  if (result.replaced) {
    const replaced = alphaRouteMarkLibrary.get(result.replaced);
    scene.logEvent(`${mark.name} replaces ${replaced?.name ?? 'an older Waymark'}; active Waymarks are capped at ${WAYMARK_ACTIVE_CAP}.`);
  } else {
    scene.logEvent(`${mark.name} Waymark claimed.`);
  }
}

export function resolvePostCardReward(scene: BattleScene) {
  scene.rewardSkipArmed = false;
  scene.rewardChoiceArmedId = undefined;
  scene.upgradeChoices = scene.shouldOfferUpgradeReward() ? scene.createUpgradeChoices() : [];
  if (scene.upgradeChoices.length) {
    scene.mode = 'upgradeReward';
    scene.controllerChoiceIndex = 0;
    scene.battleInputActive = false;
    scene.saveRewardCheckpoint('upgradeReward');
    scene.renderAll();
    return;
  }
  scene.logEvent('No Preen available.');
  scene.returnToRouteMap();
}

export function chooseUpgradeCard(scene: BattleScene, cardId: string, interactive = false) {
  const card = scene.upgradeChoices.find((candidate) => candidate.id === cardId);
  if (!card) return;
  if (interactive && scene.flywayPreenRequest?.(card, (branch: PreenBranch) => {
    card.preenBranch = branch;
    card.runtime = { ...card.runtime, upgrade: branchUpgrade(card.runtime, branch) };
    card.upgradedText = formatEffects(card.runtime.upgrade.effects);
    card.moltTextUpgraded = formatEffects(card.runtime.upgrade.moltEffects ?? []);
    scene.chooseUpgradeCard(cardId);
  }, () => scene.mode === 'upgradeReward' && scene.upgradeChoices.includes(card) && !card.upgraded)) return;
  scene.rewardChoiceArmedId = undefined;
  card.upgraded = true;
  card.cost = card.runtime.upgrade.cost ?? card.runtime.cost;
  birdAudio.play('moltPower');
  scene.logEvent(`${displayName(card)} preened.`);
  scene.upgradeChoices = [];
  scene.returnToRouteMap();
}

export function createWaymarkRewardChoices(scene: BattleScene) {
  const routeNode = currentCombatNodes()[scene.currentRouteIndex];
  if (!routeNode || scene.combatRouteMarkResolved) return [];
  const profile = rewardProfileForRouteNode(routeNode);
  const guaranteed = routeNode.type === 'rival' || routeNode.type === 'boss' || profile?.routeMarkGuaranteed;
  const pity = routeNode.type === 'street' && !scene.routeMarks.length ? Math.min(0.24, scene.runCombatResults.filter(c => c.nodeType === 'street').length * 0.08) : 0;
  const chance = Math.min(0.85, (profile?.routeMarkChance ?? 0) + pity);
  if (!guaranteed && !(chance > 0 && deterministicChance(`${activeSeed}:${routeNode.id}:route-mark`, chance))) return [];
  const primaryPoolIds = routeNode.type === 'boss' ? HIGH_TIER_ROUTE_MARK_IDS
    : routeNode.type === 'rival' ? MARKET_ROUTE_MARK_IDS.filter(id => alphaRouteMarkLibrary.get(id)?.rarity !== 'common') : MARKET_ROUTE_MARK_IDS;
  return scene.selectWaymarkRewardChoices(primaryPoolIds, routeNode.type === 'boss' ? ALL_ROUTE_MARK_IDS : MARKET_ROUTE_MARK_IDS, WAYMARK_REWARD_CHOICE_COUNT, `${activeSeed}:${routeNode.id}:waymark-reward`, routeNode.type === 'boss');
}

export function selectWaymarkRewardChoices(scene: BattleScene, primaryPoolIds: string[],
    fallbackPoolIds: string[],
    count: number,
    seedKey: string,
    anchorBossSource: boolean) {
  const owned = new Set(scene.routeMarks);
  const picked: RuntimeRouteMark[] = [];
  const pickedIds = new Set<string>();
  const addRanked = (ids: string[], limit = count) => {
    for (const id of deterministicRankedIds(ids, seedKey)) {
      if (picked.length >= limit) break;
      if (owned.has(id) || pickedIds.has(id)) continue;
      const mark = alphaRouteMarkLibrary.get(id);
      if (!mark) continue;
      picked.push(mark);
      pickedIds.add(id);
    }
  };

  if (anchorBossSource) {
    addRanked(primaryPoolIds.filter((id) => alphaRouteMarkLibrary.get(id)?.source === 'boss'), Math.min(1, count));
  }
  addRanked(primaryPoolIds);
  if (picked.length < count) addRanked(fallbackPoolIds);
  return picked.slice(0, count);
}

export function createRewardChoices(scene: BattleScene) {
  const owned = new Set(scene.allDeckCards().map((card) => card.id));
  const remaining = arcanaRewardPool.filter((id) => !owned.has(id));
  const districtBias = scene.districtBias();
  const chosen = draftStructuredRewardChoices(
    remaining,
    scene.allDeckCards().map((card) => card.id),
    difficultyMods(scene.runDifficulty).rewardChoices,
    scene.combatRandom,
    (id) => (REWARD_RARITY_WEIGHTS[cardLibrary[id]?.runtime.rarity ?? 'common'] ?? 50)
      * (activeMapIndex === 0 && rooftopPlanMatch(scene.flyway.rooftopPlan, cardLibrary[id].runtime) ? 2 : 1),
    (id) => scene.cardNeedTags(cardLibrary[id]).some((tag) => tag.includes('First ') || tag.includes('Fills ') || tag.includes('KEYSTONE')),
    (id) => cardLibrary[id]?.role,
    (id) => cardLibrary[id]?.runtime.suit ?? undefined,
    (id) => districtRewardAffinity(cardLibrary[id], districtBias).length > 0,
  );
  discoverCards(chosen); // offered cards count as "found" in the Codex
  return chosen.map((id) => cloneCard(id));
}

export function createUpgradeChoices(scene: BattleScene) {
  const candidates = distinctMeaningfulUpgradeCards(scene.allDeckCards());
  shuffle(candidates, scene.combatRandom);
  return candidates.slice(0, 3);
}

export function shouldOfferUpgradeReward(scene: BattleScene) {
  const routeNode = currentCombatNodes()[scene.currentRouteIndex];
  const profile = rewardProfileForRouteNode(routeNode);
  if (!profile || !distinctMeaningfulUpgradeCards(scene.allDeckCards()).length) return false;
  if (routeNode?.type === 'rival' || routeNode?.type === 'boss') return true;
  if (profile.preenGuaranteed || (profile.preen ?? 0) > 0) return true;
  if (!profile.preenChance) return false;
  return deterministicChance(`${activeSeed}:${routeNode?.id ?? 'combat'}:preen`, profile.preenChance);
}
