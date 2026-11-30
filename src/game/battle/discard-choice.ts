import Phaser from 'phaser';
import { bindChoiceHint } from '../choice-input-hints';
import { controlBindingLabel } from '../input-bindings';
import { UI_TYPE } from '../theme';
import { quietButton } from '../quiet-ui';

export interface DiscardChoiceState {
  source: string;
  max: number;
  optional: boolean;
  candidateIds: string[];
  selectedIds: string[];
  onResolve: (discarded: number) => void;
}

export interface DiscardChoiceCardView {
  instanceId: string;
  id: string;
  name: string;
}

export type InterruptibleDecision =
  | { kind: 'discard'; amount: number; optional: boolean }
  | { kind: 'return'; filter: string; drawAfter: number };

export function candidateHandIndices(candidateIds: string[], handIds: string[]) {
  return candidateIds.map((id) => handIds.indexOf(id)).filter((index) => index >= 0);
}

export function toggleDiscardSelection(choice: DiscardChoiceState, instanceId: string) {
  if (!choice.candidateIds.includes(instanceId)) return 'invalid' as const;
  const selectedIndex = choice.selectedIds.indexOf(instanceId);
  if (selectedIndex >= 0) {
    choice.selectedIds.splice(selectedIndex, 1);
    return 'deselected' as const;
  }
  if (choice.selectedIds.length >= choice.max) return 'full' as const;
  choice.selectedIds.push(instanceId);
  return 'selected' as const;
}

export function discardChoiceTextState(
  choice: DiscardChoiceState,
  cards: DiscardChoiceCardView[],
  input: { choose: string; toggle: string; confirm: string; cancel: string },
) {
  return {
    source: choice.source,
    optional: choice.optional,
    max: choice.max,
    required: choice.optional ? 0 : choice.max,
    selectedCount: choice.selectedIds.length,
    canConfirm: choice.optional || choice.selectedIds.length === choice.max,
    candidates: choice.candidateIds.flatMap((instanceId) => {
      const card = cards.find((candidate) => candidate.instanceId === instanceId);
      if (!card) return [];
      const order = choice.selectedIds.indexOf(instanceId);
      return [{ ...card, selected: order >= 0, order: order >= 0 ? order + 1 : undefined }];
    }),
    input,
  };
}

export function runInterruptibleSequence<T>(options: {
  items: T[];
  detect: (item: T) => InterruptibleDecision | undefined;
  apply: (item: T) => void;
  choose: (decision: InterruptibleDecision, resume: (resolved: number) => void) => void;
  onResolved?: (decision: InterruptibleDecision, resolved: number) => void;
  onComplete: () => void;
}) {
  const advance = (index: number) => {
    for (let i = index; i < options.items.length; i += 1) {
      const decision = options.detect(options.items[i]);
      if (decision) {
        options.choose(decision, (count) => {
          options.onResolved?.(decision, count);
          advance(i + 1);
        });
        return;
      }
      options.apply(options.items[i]);
    }
    options.onComplete();
  };
  advance(0);
}

export function renderDiscardChoiceRail(options: {
  scene: Phaser.Scene;
  target: Phaser.GameObjects.Container;
  gameWidth: number;
  fontFamily: string;
  boldFontStyle: string;
  gold: number;
  danger: number;
  choice: Pick<DiscardChoiceState, 'max' | 'optional' | 'selectedIds'>;
  onConfirm: () => void;
}) {
  const { scene, target, gameWidth, fontFamily, boldFontStyle, gold, danger, choice } = options;
  const selected = choice.selectedIds.length;
  const ready = choice.optional || selected === choice.max;
  const prompt = choice.optional ? `Discard up to ${choice.max}` : `Discard ${choice.max}`;
  const y = 408;
  const buttonX = gameWidth - 152;
  const rail = scene.add.rectangle(gameWidth / 2 + 160, y, 880, 58, 0x020711, 0.98)
    .setStrokeStyle(ready ? 1.8 : 1, ready ? 0xffe1a3 : gold, ready ? 0.85 : 0.55)
    .setName('combat-discard-choice-rail');
  target.add(rail);
  const sheen = scene.add.graphics();
  if ('fillGradientStyle' in sheen) {
    sheen.fillGradientStyle(0x283848, 0x283848, 0x020711, 0x020711, 0.34, 0.34, 0, 0)
      .fillRect(gameWidth / 2 + 160 - 439, y - 28, 878, 26);
  }
  target.add(sheen);
  target.add(scene.add.text(382, y - 14, `${prompt} · ${selected} selected${choice.optional ? '' : ' · Required'}`, {
    fontFamily, fontSize: '20px', fontStyle: boldFontStyle, color: '#f4fdff',
  }).setOrigin(0, 0.5).setName('combat-discard-choice-prompt'));
  const hint = scene.add.text(382, y + 13, '', {
    fontFamily, fontSize: '18px', color: '#bed5df',
  }).setOrigin(0, 0.5).setName('combat-discard-choice-hint');
  target.add(bindChoiceHint(scene, hint, mode => mode === 'pointer'
    ? 'Tap cards to toggle · Confirm when ready'
    : `${mode === 'controller' ? 'D-pad' : `${controlBindingLabel('previous')}/${controlBindingLabel('next')}`}: choose · ${mode === 'controller' ? 'A' : controlBindingLabel('confirm')}: toggle · ${mode === 'controller' ? 'Y' : controlBindingLabel('roost')}: confirm${choice.optional ? ` · ${mode === 'controller' ? 'B' : controlBindingLabel('back')}: keep hand` : ''}`));
  const confirm = quietButton(scene, { x: buttonX, y, width: 208, name: 'combat-discard-confirm',
    label: ready && choice.optional && selected === 0 ? 'Keep hand' : ready ? `Discard ${selected}` : `Choose ${choice.max - selected} more`,
    kind: 'primary', enabled: ready, onActivate: options.onConfirm });
  target.add([confirm, confirm.getData('labelObject').setName('combat-discard-confirm-label')]);
}

export function renderDiscardChoiceTag(options: {
  scene: Phaser.Scene;
  target: Phaser.GameObjects.Container;
  x: number;
  y: number;
  selected: boolean;
  order?: number;
  fontFamily: string;
  boldFontStyle: string;
}) {
  const { scene, target, x, y, selected, order, fontFamily, boldFontStyle } = options;
  if (!selected) return; // The command lane already teaches how to choose.
  // Hands now page full-size cards; use the reserved choice slot, not the old
  // overlap-era left offset (which collided with the identity/Molt badges).
  target.add(scene.add.rectangle(x, y, 84, 28, 0x401219, 0.98)
    .setStrokeStyle(1, 0xff6b57, 0.96)
    .setName('combat-discard-choice-tag')
    .setData('order', order ?? 0));
  target.add(scene.add.text(x, y, `Drop ${order}`, {
    fontFamily, fontSize: UI_TYPE.secondary, resolution: UI_TYPE.resolution, fontStyle: boldFontStyle, color: '#ffd9d4', align: 'center',
  }).setOrigin(0.5).setName('combat-discard-choice-tag').setData('order', order ?? 0));
}

export function beginDiscardChoice(
  host: import('../../scenes/battle-scene').BattleScene,
  source: string,
  count: number,
  optional: boolean,
  onResolve: (discarded: number) => void,
  excludedInstanceId?: string,
) {
  const candidateIds = host.hand
    .filter((card) => card.instanceId !== excludedInstanceId)
    .map((card) => card.instanceId);
  const max = Math.min(Math.max(0, Math.floor(count)), candidateIds.length);
  if (max === 0) {
    onResolve(0);
    return;
  }
  host.selectedInstanceId = undefined;
  host.discardChoice = { source, max, optional, candidateIds, selectedIds: [], onResolve };
  host.controllerChoiceIndex = Math.max(0, host.hand.findIndex((card) => card.instanceId === candidateIds[0]));
  host.battleInputActive = true;
  host.hideCardPreview();
  host.hideDiscardChoiceTooltip();
  host.announceDiscardChoice(optional
    ? `Choose up to ${max} card${max === 1 ? '' : 's'} to discard for ${source}, or press Back to keep the hand.`
    : `Choose ${max} card${max === 1 ? '' : 's'} to discard for ${source}.`);
  host.requestBattleRender();
}

export function toggleDiscardChoice(host: import('../../scenes/battle-scene').BattleScene, instanceId: string) {
  const choice: DiscardChoiceState | undefined = host.discardChoice;
  if (!choice) return;
  const result = toggleDiscardSelection(choice, instanceId);
  if (result === 'invalid') {
    host.playDiscardChoiceSound('locked');
    return;
  }
  if (result === 'full') {
    host.playDiscardChoiceSound('locked');
    host.announceDiscardChoice(`At most ${choice.max} card${choice.max === 1 ? '' : 's'} may be discarded.`);
    return;
  }
  host.controllerChoiceIndex = Math.max(0, host.hand.findIndex((card) => card.instanceId === instanceId));
  host.playDiscardChoiceSound('confirm');
  host.requestBattleRender();
}

export function confirmDiscardChoice(host: import('../../scenes/battle-scene').BattleScene, skip = false) {
  const choice: DiscardChoiceState | undefined = host.discardChoice;
  if (!choice) return;
  const selectedIds = skip && choice.optional ? [] : [...choice.selectedIds];
  if (!choice.optional && selectedIds.length !== choice.max) {
    host.playDiscardChoiceSound('locked');
    const remaining = choice.max - selectedIds.length;
    host.announceDiscardChoice(`Choose ${remaining} more card${remaining === 1 ? '' : 's'} before confirming.`);
    return;
  }
  const selected = new Set(selectedIds);
  const discarded = host.hand.filter((card) => selected.has(card.instanceId));
  host.hand = host.hand.filter((card) => !selected.has(card.instanceId));
  discarded.forEach((card) => {
    if (!host.discardPile.some((candidate) => candidate.instanceId === card.instanceId)) host.discardPile.push(card);
    host.logEvent(`${card.upgraded ? `${card.name}+` : card.name} discarded.`);
  });
  if (discarded.length > 0) host.animateDiscard(discarded.length);
  host.discardChoice = undefined;
  host.announceDiscardChoice(discarded.length > 0
    ? `${discarded.length} card${discarded.length === 1 ? '' : 's'} discarded. ${choice.source} continues.`
    : `No cards discarded. ${choice.source} continues.`);
  choice.onResolve(discarded.length);
  host.requestBattleRender();
}

export function resolveHeldDiscardCards(
  host: import('../../scenes/battle-scene').BattleScene,
  heldCards: import('../shared/runtime-types').Card[],
  onComplete: () => void,
) {
  const advance = (index: number) => {
    const card = heldCards[index];
    if (!card) {
      onComplete();
      return;
    }
    if (!host.hand.some((candidate) => candidate.instanceId === card.instanceId)) {
      advance(index + 1);
      return;
    }
    const state = host.createDiscardEffectState();
    host.presentHeldDiscardCard(card);
    host.resolveCardEffectSequenceInteractive(card.runtime.heldEffects ?? [], card, '', state, card.upgraded ? `${card.name}+` : card.name, card.instanceId, () => {
      if (state.returnSelfToDraw) {
        host.hand = host.hand.filter((candidate) => candidate.instanceId !== card.instanceId);
        host.discardPile = host.discardPile.filter((candidate) => candidate.instanceId !== card.instanceId);
        host.drawPile = host.drawPile.filter((candidate) => candidate.instanceId !== card.instanceId);
        host.addCardToDrawRandom(card);
      }
      advance(index + 1);
    });
  };
  advance(0);
}
