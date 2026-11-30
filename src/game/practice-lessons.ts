import { UI_FONT as TOKEN_FONT, UI_DISPLAY_FONT as TOKEN_DISPLAY_FONT } from './ui-tokens';
import Phaser from 'phaser';
import { createInitialRunState, cardArtAssets, prefersReducedMotion } from './shared/runtime-bridge';
import { bindActionFocus } from './action-focus';
import { beginPracticeSession, endPracticeSession, renderPracticeBadge } from './practice-session';
import { skipFirstFlightGuide } from './first-flight-guide';
import { announceScreenReader } from './screen-reader-accessibility';
import { controlBindingLabel } from './input-bindings';
import { openHelpOverlay } from './menu-optional-ui';
import { DECISION_UI } from './theme';
import { quietButton } from './quiet-ui';
import type { BattleScene } from '../scenes/battle-scene';
import type { MenuScene } from '../scenes/menu-scene';
import type { RouteScene } from '../scenes/route-scene';

const KEY = 'GuidedPracticeScene';
const STATE = 'birdsquad.practiceLesson';
const lessons = [
  { id: 'cover', title: 'Protect the flock', description: 'Read an intent, build Cover, then Roost through the attack.',
    cards: ['pentacles_04', 'swords_ace', 'cups_fledgling', 'wands_ace'],
    steps: ['Play Locked Nest. Cover absorbs the damage shown by the enemy intent.',
      'Roost. Cover absorbs damage first; any remaining damage reaches Cohesion.'],
    conclusion: 'Cover absorbs hits before Cohesion. Check the incoming-damage preview before you Roost.' },
  { id: 'flow', title: 'Find your Flow', description: 'Combine suits to reach Surge using the Fledgling’s signature.',
    cards: ['pentacles_fledgling', 'wands_ace', 'swords_ace', 'cups_fledgling', 'major_00'],
    steps: ['Play Nest Fledgling, Plume Flash, and Quill Point to reach Surge.'],
    conclusion: 'Attacks build Flow. This Leader also gains Flow from each suit’s first play each combat. Cover helps you hold it through incoming hits.' },
  { id: 'molt', title: 'Turn through Molt', description: 'Change your cards, use an alternate effect, and see the cost of Roosting.',
    cards: ['aviary_25', 'pentacles_04', 'wands_ace', 'cups_fledgling'],
    steps: ['Play Hot Feathers to change your cards and reduce their costs.',
      'Play Plume Flash: in Molt it grants Cover instead of attacking.',
      'Roost to see Molt end and Open Sky expose the flock.'],
    conclusion: 'Molt changes every card’s ability and reduces non-Molt costs by 1. Roost ends Molt and leaves the flock Open Sky for the enemy turn.' },
  { id: 'preen', title: 'Preen a card', description: 'Read the before and after rules, then upgrade one flight card.',
    cards: ['pentacles_04', 'swords_ace', 'cups_fledgling', 'wands_ace', 'pentacles_fledgling', 'aviary_25'],
    steps: ['Read a card, confirm Preen, then choose its branch. Nothing is saved.'],
    conclusion: 'Preen changes this flight’s copy and passive stats without adding to the draw pool. Read both its normal and Molt rules before committing.' },
  { id: 'deck', title: 'Shape your deck', description: 'Compare draw chances and passive losses, then try Release.',
    cards: ['pentacles_04', 'swords_ace', 'cups_fledgling', 'wands_ace', 'pentacles_fledgling', 'aviary_25'],
    steps: ['Read a Release candidate’s Full flight impact, then select and confirm a removal.'],
    conclusion: 'Release removes a card and its passive stats from this flight. Fewer cards can improve access to those left, but losing a draw bonus can offset that. Your collection stays unchanged.' },
] as const;
type Lesson = typeof lessons[number];

const lessonRun = (lesson: Lesson) => createInitialRunState('fledgling', 0, 'quick', `lesson-${lesson.id}`,
  lesson.cards.map(id => ({ id, upgraded: false })));

function button(scene: Phaser.Scene, root: Phaser.GameObjects.Container, x: number, y: number, width: number, label: string, run: () => void) {
  const hit = quietButton(scene, { x, y, width, label, name: 'practice-lesson-action', onActivate: run });
  hit.setData('label', label);
  root.add([hit, hit.getData('labelObject')]);
  return { hit, label, run };
}

export function openPracticeLessons(menu: MenuScene, initialFocus = 0) {
  menu.closeHelpOverlay();
  const root = menu.add.container(0, 0).setDepth(80);
  menu.helpOverlay = root;
  menu.menuFocusRing?.setVisible(false);
  root.setData('topic', 'Practice lessons. Choose Cover, Flow, Molt, Preen, or deck shaping. Nothing is saved.');
  const back = () => { menu.closeHelpOverlay(); openHelpOverlay(menu); };
  root.setData('onBack', back);
  root.add(menu.add.rectangle(640, 360, 1280, 720, DECISION_UI.surface, 1).setInteractive());
  root.add(menu.add.text(180, 100, 'Learn by playing', {
    fontFamily: TOKEN_DISPLAY_FONT, fontSize: '38px', color: DECISION_UI.text,
  }).setResolution(2));
  root.add(menu.add.text(180, 159, 'Short, replayable lessons. Your active flight and collection stay safe.', {
    fontFamily: TOKEN_FONT, fontSize: '20px', color: DECISION_UI.secondary,
  }).setResolution(2).setName('how-to-play-readable'));
  let launching = false;
  const actions = lessons.map((lesson, index) => {
    const y = 230 + index * 78;
    const action = button(menu, root, 340, y, 320, lesson.title, () => openLessonBriefing(menu, lesson, index, () => {
      if (launching) return;
      launching = true;
      const cards = lesson.cards.map(id => ({ id, upgraded: false }));
      if (!beginPracticeSession(cards)) { launching = false; return; }
      try {
        skipFirstFlightGuide();
        const runState = lessonRun(lesson);
        if (lesson.id === 'preen' || lesson.id === 'deck') {
          const key = 'GuidedDeckPracticeScene';
          if (!menu.game.scene.getScene(key)) menu.game.scene.add(key, GuidedDeckPracticeScene, false);
          menu.scene.start('RouteScene', { runState });
          menu.scene.launch(key, { id: lesson.id });
          return;
        }
        if (!menu.game.scene.getScene(KEY)) menu.game.scene.add(KEY, GuidedPracticeScene, false);
        menu.scene.start('BattleScene', { runState, routeNodeId: 'm1_entry' });
        menu.scene.launch(KEY, { id: lesson.id });
      } catch (error) {
        endPracticeSession(); launching = false;
        announceScreenReader('The lesson could not open. Please try again.');
        console.warn('Practice lesson could not open', error);
      }
    }));
    root.add(menu.add.text(548, y, lesson.description, {
      fontFamily: TOKEN_FONT, fontSize: '22px', color: DECISION_UI.secondary,
      wordWrap: { width: 540 }, lineSpacing: 4,
    }).setResolution(2).setOrigin(0, 0.5).setName('how-to-play-readable'));
    return action;
  });
  actions.push(button(menu, root, 640, 635, 240, 'Back to guide', back));
  bindActionFocus(menu, root, actions, back, { exclusive: true, initialIndex: initialFocus });
  menu.updateMenuTextState();
}

/** A single illustrated introduction for every lesson. No saved state changes
 * until Start; Back restores the exact lesson selection. Art is already loaded. */
function openLessonBriefing(menu: MenuScene, lesson: Lesson, index: number, start: () => void) {
  menu.closeHelpOverlay();
  const root = menu.add.container(0, 0).setDepth(80);
  menu.helpOverlay = root; menu.menuFocusRing?.setVisible(false);
  const back = () => openPracticeLessons(menu, index);
  root.setData('onBack', back).setData('topic', `Lesson ${index + 1}: ${lesson.title}. ${lesson.description} First: ${lesson.steps[0]} Nothing is saved.`);
  root.add(menu.add.rectangle(640, 360, 1280, 720, DECISION_UI.surface, 1).setInteractive());
  if (menu.textures.exists('splash')) root.add(menu.add.image(440, 360, 'splash').setDisplaySize(1280, 720).setName('lesson-briefing-art'));
  root.add(menu.add.rectangle(930, 360, 700, 720, DECISION_UI.surface, .98).setName('lesson-briefing-panel'));
  const seam = menu.add.graphics().setName('lesson-briefing-seam');
  if ('fillGradientStyle' in seam) {
    seam.fillGradientStyle(DECISION_UI.surface, DECISION_UI.surface, DECISION_UI.surface, DECISION_UI.surface, 0, .98, 0, .98)
      .fillRect(520, 0, 62, 720);
  }
  seam.fillStyle(0xd8bc77, .65).fillRect(580, 0, 1.5, 720).fillRect(630, 56, 560, 2);
  root.add(seam);
  lesson.cards.slice(0, 4).forEach((cardId, ci) => {
    const cx = 112 + ci * 104, cy = 594 - (ci === 1 || ci === 2 ? 8 : 0);
    const key = cardArtAssets[cardId]?.key;
    root.add(menu.add.rectangle(cx + 3, cy + 5, 78, 114, 0x02050c, .55));
    root.add(menu.add.rectangle(cx, cy, 76, 112, 0x0b1622, .96).setStrokeStyle(1.5, 0xd8bc77, .82));
    if (key && menu.textures.exists(key)) root.add(menu.add.image(cx, cy, key).setDisplaySize(70, 104));
  });
  const text = (y: number, value: string, size = 22, color: string = DECISION_UI.text) => {
    const label = menu.add.text(630, y, value, { fontFamily: TOKEN_FONT, fontSize: `${size}px`, color,
      wordWrap: { width: 570 }, lineSpacing: 6, resolution: 2 }).setName('lesson-briefing-copy');
    root.add(label); return label;
  };
  text(80, `PRACTICE · LESSON ${index + 1} / ${lessons.length}`, 20, DECISION_UI.secondary);
  text(122, lesson.title, 36).setFontFamily(TOKEN_DISPLAY_FONT);
  text(193, lesson.description, 24);
  text(286, 'YOUR FIRST ACTION', 20, '#e8c985');
  text(324, lesson.steps[0]);
  text(444, 'Use the real rules in a safe practice flight. Your active flight and collection stay unchanged.', 20, DECISION_UI.secondary);
  const actions = [button(menu, root, 810, 562, 330, 'Start lesson', start),
    button(menu, root, 1098, 562, 200, 'Back to lessons', back)];
  text(623, `${controlBindingLabel('confirm')} / A: choose · ${controlBindingLabel('back')} / B: back · Nothing saved`, 18, DECISION_UI.secondary);
  bindActionFocus(menu, root, actions, back, { exclusive: true });
  menu.updateMenuTextState();
  announceScreenReader(root.getData('topic'));
}

/** Disposable route exercise using the same inspection and commitment controls. */
class GuidedDeckPracticeScene extends Phaser.Scene {
  private lesson!: Lesson;
  private route!: RouteScene;
  private started = false;
  private finished = false;
  private copy!: Phaser.GameObjects.Text;
  constructor() { super('GuidedDeckPracticeScene'); }
  create(data: { id: string }) {
    this.lesson = lessons.find(lesson => lesson.id === data.id)!;
    this.route = this.scene.get('RouteScene') as RouteScene; this.started = false; this.finished = false;
    this.add.rectangle(640, 42, 1280, 84, DECISION_UI.surface, 1).setInteractive();
    renderPracticeBadge(this);
    this.copy = this.add.text(640, 54, this.lesson.steps[0], {
      fontFamily: TOKEN_FONT, fontSize: '20px', color: DECISION_UI.text,
      wordWrap: { width: 950 }, align: 'center',
    }).setOrigin(0.5).setResolution(2).setName('practice-deck-instruction');
    // A committed route service restarts RouteScene. Keep the exercise alive
    // across that restart so it can verify the resulting deck.
    this.events.once('shutdown', () => this.registry.remove(STATE));
    this.scene.bringToTop();
  }
  update() {
    const r = this.route;
    if (this.scene.isActive('MenuScene') || this.scene.isActive('BattleScene')) { this.scene.stop(); return; }
    if (this.finished || !this.scene.isActive('RouteScene') || !r.routeEssentialAssetsReady || !r.cardHoverDetailModule) return;
    const visible = !r.pauseOverlayOpen && !r.settingsOverlayOpen && !r.cardPickerInspectionOpen;
    this.children.list.forEach((object) => {
      if ('setVisible' in object && typeof object.setVisible === 'function') object.setVisible(visible);
    });
    if (r.pauseOverlayOpen || r.settingsOverlayOpen) return;
    if (!this.started) {
      this.started = true;
      if (r.shouldChooseDistrictContract()) r.chooseDistrictContract(r.districtContractChoices()[0].id);
      r.cardPickerMode = this.lesson.id === 'preen' ? 'preen' : 'release';
      r.cardPickerContext = 'route'; r.cardPickerFocusIndex = 0; r.cardPickerScroll = 0;
      r.renderAll();
      this.registry.set(STATE, { id: this.lesson.id, title: this.lesson.title, instruction: this.lesson.steps[0], complete: false });
      announceScreenReader(this.lesson.steps[0]);
      return;
    }
    const complete = this.lesson.id === 'preen' ? r.runState.deck.some((card) => card.upgraded)
      : r.runState.deck.length < this.lesson.cards.length;
    if (!complete && r.cardPickerMode) return;
    this.finished = true;
    r.scene.pause(); this.children.removeAll(true);
    const root = this.add.container(0, 0);
    root.add(this.add.rectangle(640, 360, 1280, 720, DECISION_UI.surface, 1).setInteractive());
    const instruction = complete ? this.lesson.conclusion : `Try this first: ${this.lesson.steps[0]} Retry here; your saved flight is unchanged.`;
    root.add(this.add.text(640, 230, complete ? 'Lesson complete' : 'Give it another try', { fontFamily: TOKEN_DISPLAY_FONT, fontSize: '36px', color: DECISION_UI.text }).setOrigin(0.5).setResolution(2));
    root.add(this.add.text(640, 340, instruction, { fontFamily: TOKEN_FONT, fontSize: '24px', color: DECISION_UI.secondary,
      wordWrap: { width: 800 }, align: 'center', lineSpacing: 6 }).setOrigin(0.5).setResolution(2));
    const back = () => { r.scene.start('MenuScene', { reopenHelp: true }); this.scene.stop(); };
    const retry = () => { r.scene.restart({ runState: lessonRun(this.lesson) }); this.scene.restart({ id: this.lesson.id }); };
    const actions = [button(this, root, 450, 510, 320, 'Back to How to Play', back),
      button(this, root, 830, 510, 280, 'Retry lesson', retry)];
    bindActionFocus(this, root, actions, back, { initialIndex: complete ? 0 : 1 });
    this.registry.set(STATE, { id: this.lesson.id, title: this.lesson.title, instruction, complete, finished: true });
    announceScreenReader(`${complete ? 'Lesson complete.' : 'Give it another try.'} ${instruction}`);
  }
}

class GuidedPracticeScene extends Phaser.Scene {
  private lesson!: Lesson;
  private battle!: BattleScene;
  private prompt!: Phaser.GameObjects.Container;
  private copy!: Phaser.GameObjects.Text;
  private pips?: Phaser.GameObjects.Graphics;
  private lastStep = -1;
  private moltPlays = -1;
  private moltTurn = -1;
  private usedAlternate = false;
  private protectedTurn = -1;
  private blockedBefore = 0;
  private finished = false;
  private battleShutdown?: () => void;

  constructor() { super(KEY); }

  create(data: { id: string }) {
    this.lesson = lessons.find(lesson => lesson.id === data.id)!;
    this.battle = this.scene.get('BattleScene') as BattleScene;
    this.lastStep = -1; this.moltPlays = -1; this.moltTurn = -1;
    this.protectedTurn = -1; this.usedAlternate = false; this.finished = false;
    this.prompt = this.add.container(0, 0);
    this.prompt.add(this.add.rectangle(400, 150, 600, 82, DECISION_UI.surface, 0.97).setStrokeStyle(1, 0xd8bc77, 0.52).setName('practice-lesson-panel'));
    this.pips = this.add.graphics();
    this.prompt.add(this.pips);
    this.copy = this.add.text(400, 150, '', {
      fontFamily: TOKEN_FONT, fontSize: '20px', color: DECISION_UI.text,
      wordWrap: { width: 560 }, align: 'center', lineSpacing: 3,
    }).setResolution(2).setOrigin(0.5).setName('practice-lesson-instruction');
    this.prompt.add(this.copy);
    const exit = () => this.scene.stop();
    this.battleShutdown = exit;
    this.battle.events.once('shutdown', exit);
    this.events.once('shutdown', () => {
      this.battle.events.off('shutdown', exit);
      this.registry.remove(STATE);
    });
    this.scene.bringToTop();
  }

  update() {
    const b = this.battle;
    if (this.finished || !b?.root?.active || !b?.fxLayer?.active) return;
    this.prompt.setVisible(!b.pauseOverlayOpen && !b.settingsOverlayOpen && !b.combatCardDetail?.active
      && !b.inspectOverlay && !b.supplyDrawerOpen && !b.waymarkDrawerOpen);
    if (b.pauseOverlayOpen || b.settingsOverlayOpen || b.combatAnimationPending || b.combatIntroActive) return;
    let step = 0, complete = false;
    if (this.lesson.id === 'cover') {
      if (this.protectedTurn < 0 && b.flock.block > 0 && b.statCardsPlayed > 0) {
        this.protectedTurn = b.turn; this.blockedBefore = b.statBlocked;
      }
      step = this.protectedTurn >= 0 ? 1 : 0;
      complete = this.protectedTurn >= 0 && b.turn > this.protectedTurn && b.statBlocked > this.blockedBefore;
    } else if (this.lesson.id === 'flow') {
      complete = b.statSurgesTriggered > 0;
    } else {
      if (this.moltPlays < 0 && b.flock.molt) { this.moltPlays = b.statCardsPlayed; this.moltTurn = b.turn; }
      if (b.flock.molt && this.moltPlays >= 0 && b.statCardsPlayed > this.moltPlays) this.usedAlternate = true;
      step = this.usedAlternate ? 2 : this.moltPlays >= 0 ? 1 : 0;
      complete = this.usedAlternate && b.turn > this.moltTurn && !b.flock.molt;
    }
    if (complete || b.mode !== 'battle') { this.finish(complete); return; }
    if (step !== this.lastStep) {
      const advanced = this.lastStep >= 0 && step > this.lastStep;
      this.lastStep = step;
      const instruction = this.lesson.steps[step];
      this.copy.setText(instruction);
      if (this.pips) {
        this.pips.clear();
        const n = this.lesson.steps.length;
        for (let i = 0; i < n; i += 1) {
          const px = 400 + (i - (n - 1) / 2) * 18, py = 116;
          if (i < step) this.pips.fillStyle(0x8fd6a0, 0.95).fillCircle(px, py, 4.2);
          else if (i === step) this.pips.fillStyle(0xffe1a3, 0.98).fillCircle(px, py, 4.8);
          else this.pips.lineStyle(1.4, 0x6f8799, 0.65).strokeCircle(px, py, 4);
        }
      }
      if (advanced && !prefersReducedMotion()) {
        const ring = this.add.circle(400, 116, 10).setStrokeStyle(2, 0x8fd6a0, 0.85);
        this.prompt.add(ring);
        this.tweens.add({ targets: ring, scale: 2.6, alpha: 0, duration: 320, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
      }
      this.registry.set(STATE, { id: this.lesson.id, title: this.lesson.title, step: step + 1, instruction, complete: false });
      announceScreenReader(`${this.lesson.title}. ${instruction} Pause opens the exit to Main Menu.`);
    }
  }

  private finish(complete: boolean) {
    this.finished = true;
    this.prompt.destroy(true);
    this.battle.scene.pause();
    const root = this.add.container(0, 0);
    root.add(this.add.rectangle(640, 360, 1280, 720, 0x050d15, 0.93).setInteractive());
    root.add(this.add.text(640, 245, complete ? 'Lesson complete' : 'Give it another try', {
      fontFamily: TOKEN_DISPLAY_FONT, fontSize: '36px', color: DECISION_UI.text,
    }).setResolution(2).setOrigin(0.5));
    const instruction = complete ? this.lesson.conclusion
      : `Try this first: ${this.lesson.steps[0]} Retry here; your saved flight is unchanged.`;
    root.add(this.add.text(640, 340, instruction, {
      fontFamily: TOKEN_FONT, fontSize: '24px', color: DECISION_UI.secondary,
      wordWrap: { width: 740 }, align: 'center', lineSpacing: 8,
    }).setResolution(2).setOrigin(0.5));
    const back = () => this.battle.scene.start('MenuScene', { reopenHelp: true });
    const retry = () => {
      // Restart both scenes in order without letting the outgoing battle stop
      // the new lesson. The existing in-memory practice session stays isolated.
      this.battle.events.off('shutdown', this.battleShutdown);
      this.battle.scene.restart({ runState: lessonRun(this.lesson), routeNodeId: 'm1_entry' });
      this.scene.restart({ id: this.lesson.id });
    };
    const actions = [button(this, root, 450, 478, 320, 'Back to How to Play', back),
      button(this, root, 830, 478, 280, 'Retry lesson', retry)];
    bindActionFocus(this, root, actions, back, { initialIndex: complete ? 0 : 1 });
    root.add(this.add.text(640, 550, `${controlBindingLabel('confirm')} / A: Continue  ·  Nothing saved`, {
      fontFamily: TOKEN_FONT, fontSize: '18px', color: DECISION_UI.secondary,
    }).setOrigin(0.5).setResolution(2));
    this.registry.set(STATE, { id: this.lesson.id, title: this.lesson.title, instruction, complete, finished: true });
    announceScreenReader(`${complete ? 'Lesson complete.' : 'Give it another try.'} ${instruction} ${complete ? 'Confirm returns to How to Play.' : 'Confirm retries the lesson.'}`);
  }
}
