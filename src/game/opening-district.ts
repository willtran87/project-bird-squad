import Phaser from 'phaser';
import { cardLibrary, cardsFromSave, cardArtAssets, firstFlightGuideState, currentMove, killTweensForTree, prefersReducedMotion, textPaceScale, UI_FONT } from './shared/runtime-bridge';
import { prefersLeanEffects } from './graphics-quality';
import { rooftopPlanMatch, combinations, type FlywayState, type RooftopPlan } from './flyway-rules';
import { buildRecipes } from './build-guidance';
import { alphaRouteMarkLibrary } from './runtime-data';
import type { FlywaySceneHost } from './shared/scene-hosts';

type Scene = FlywaySceneHost;
export const rooftopPlans: Array<{ id: RooftopPlan; name: string; play: string; preen: string; cost: string }> = [
  { id: 'shelter', name: 'Hold & Answer', play: 'Block the hit, retain a strike, then answer. Nests → Quills adds 2 damage once per turn.', preen: 'Locked Nest: its upgrade rewards a full block with next-turn draw and Open Sky Guard.', cost: 'Setup uses Wingbeats now. Retained cards still need Wingbeats next turn.' },
  { id: 'tempo', name: 'Chorus Engine', play: 'Build Resonance before Plume Flash. Basins → Plumes adds 1 Resonance once per turn.', preen: 'Plume Flash: its upgrade draws when you already have Resonance.', cost: 'Playing a fourth card causes Open Sky. Extra draws do not make extra plays safe.' },
  { id: 'molt', name: 'Storm Window', play: 'Prepare Cover or Open Sky Guard, then use Hot Feathers to change the whole hand for one turn.', preen: 'Hot Feathers: its upgrade adds Open Sky Guard. Inspect alternate abilities before committing.', cost: 'Molt ends at Roost. Plan for the exposed enemy phase, even if the burst is strong.' },
];

export function renderRooftopPlans(parent: HTMLElement, scene: Scene, state: FlywayState, change: (fn: () => void) => void) {
  const heading = document.createElement('h2'); heading.textContent = 'Find your Rooftops strategy'; parent.append(heading);
  const note = document.createElement('p');
  note.textContent = 'Optional: matching cards get double draft weight in Rooftops battle rewards, making other strategies less likely. Existing reward roles and exclusions still apply; no specific card is guaranteed. Change your plan on the route before a fight.';
  parent.append(note);
  const grid = document.createElement('div'); grid.className = 'flyway-grid rooftop-plans'; parent.append(grid);
  const deck = scene.runState ? cardsFromSave(scene.runState.deck) : cardsFromSave(scene.allDeckCards?.() ?? []);
  for (const plan of rooftopPlans) {
    const box = document.createElement('section'); box.dataset.rooftopPlan = plan.id;
    const title = document.createElement('h3'); title.textContent = plan.name;
    const asset = cardArtAssets[({shelter:'pentacles_04',tempo:'wands_ace',molt:'aviary_25'} as const)[plan.id]];
    if (asset) { const art = document.createElement('img'); art.src = asset.url; art.alt = ''; art.className = 'rooftop-plan-art'; box.append(art); }
    const owned = deck.filter(card => rooftopPlanMatch(plan.id, { effects: card.upgraded ? card.runtime.upgrade.effects : card.runtime.effects }));
    box.append(title);
    const recipe = buildRecipes[plan.id];
    const marks: string[] = scene.runState?.routeMarks ?? scene.routeMarks ?? [];
    for (const text of [plan.play, plan.preen, plan.cost, `In your flock: ${owned.map(c => cardLibrary[c.id].name).join(', ') || 'no matching cards yet'}.`,
      'Complementary Preens are available at your first earned Preen. Each replaces the active upgrade; passive stats stay unchanged.',
      ...recipe.sequences, `Weakness: ${recipe.weakness}`,
      `Waymark pairings: ${recipe.marks.map(id => `${alphaRouteMarkLibrary.get(id)?.name ?? id}${marks.includes(id) ? ' (owned)' : ' (not owned)'}`).join(', ')}. Inspect each Waymark for its trigger limits.`]) {
      const p = document.createElement('p'); p.textContent = text; box.append(p);
    }
    if (scene.runState && scene.runState.mapIndex === 0) {
      const choose = document.createElement('button'); choose.type = 'button';
      choose.textContent = `Follow ${plan.name}`; choose.setAttribute('aria-pressed', String(state.rooftopPlan === plan.id));
      choose.onclick = () => change(() => { state.rooftopPlan = plan.id; }); box.append(choose);
    }
    grid.append(box);
  }
  if (scene.runState && scene.runState.mapIndex === 0 && state.rooftopPlan) {
    const clear = document.createElement('button'); clear.type = 'button'; clear.textContent = 'Keep drafts open';
    clear.onclick = () => change(() => { delete state.rooftopPlan; }); parent.append(clear);
  }
  const coaching = document.createElement('button'); coaching.type = 'button';
  coaching.textContent = state.coachingOff ? 'Enable Rooftops coaching' : 'Hide Rooftops coaching';
  coaching.onclick = () => change(() => { if (state.coachingOff) delete state.coachingOff; else state.coachingOff = true; });
  parent.append(coaching);
}

/** Uses current legal cards and Tells; never assumes a future hand or recommends a forced play. */
function coaching(scene: Scene) {
  const guide = firstFlightGuideState();
  if (!scene.flyway?.rooftopPlan || scene.flyway.coachingOff || (!guide.enabled && !guide.completed) || scene.selectedInstanceId || (scene.turn ?? 1) > 3 || !scene.flock || !scene.flightCombat) return;
  const living = (scene.enemies ?? []).filter(e => e.hp > 0);
  const boss = living.find(e => e.runtime.id === 'tar_crowned_crow');
  if (boss && !boss.flywayBreakUsed) return 'Crow or escorts? Winded disrupts the Crow once. Check its next Tell before spending that opening.';
  if (scene.flock.molt) return 'Your hand has changed. Keep Cover for Roost: Molt ends before the exposed enemy phase.';
  const limit = scene.flyway.condition === 'scaffold' ? 3 : 4;
  const played = scene.cardsPlayedThisTurn ?? 0;
  if (played === limit - 1) return `${limit - 1} cards played. The next opens the sky: compare the extra payoff with the enemy Tells.`;
  const combat = scene.flightCombat;
  const energy = scene.energy ?? 0;
  const next = combinations.find(combo => combo.first === combat.previousSuit && !combat.combos.includes(combo.id)
    && (scene.hand ?? []).some(card => card.runtime.suit === combo.second && (scene.effectiveCost?.(card) ?? card.runtime.cost) <= energy));
  if (next) return `${next.name} is available. ${next.rule}`;
  if (played > 0) return;
  if (living.some(e => e.runtime.id === 'wire_hawk')) return 'Watch sets up Heavy Strike. Prepare your Cover before choosing a Molt burst.';
  if (living.length > 1) return 'Thin the attackers or stop the disruptive bird? Compare their Tells before choosing a target.';
  if (living.some(e => currentMove(e).effects.some(effect => effect.startsWith('damage('))))
    return 'Cover absorbs the next hit and protects Flow. Saving a strike can set up your next beat.';
}

export function installOpeningDistrict(scene: Scene) {
  scene.openingReaction = undefined;
  const index = () => scene.runState?.mapIndex ?? scene.flywayMapIndex ?? 0;
  const hints = (out: Array<{text: string; accent: number}>) => {
    if (index() !== 0) return;
    const text = coaching(scene); if (text) out.push({ text, accent: 0xe4b36e });
  };
  scene.events.on('opening-coaching', hints);
  // Warm light and an answered clothesline mark actual saved help, not elapsed time.
  const neighborhood = () => {
    if (scene.children.getByName('opening-neighborhood')) return;
    const saved: FlywayState | undefined = scene.runState?.flyway;
    if (!saved || !(saved.residents.sella > 0 || saved.restored.includes(0))) return;
    const root = scene.add.container().setDepth(1).setName('opening-neighborhood');
    const restored = saved.restored.includes(0);
    const wire = scene.add.graphics();
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(1056, 650), new Phaser.Math.Vector2(1133, 668), new Phaser.Math.Vector2(1210, 650));
    wire.lineStyle(1.1, 0xc9b079, .42);
    curve.draw(wire, 16);
    if (restored) {
      for (const u of [0.22, 0.5, 0.78]) {
        const p = curve.getPoint(u);
        wire.fillStyle(0xdbe8f2, .45).fillRect(p.x - 3, p.y + 1, 6, 8);
      }
    }
    root.add(wire);
    const still = prefersReducedMotion() || prefersLeanEffects();
    for (let i = 0; i < 4; i++) {
      const x = 1070 + i * 42, y = 654 + (i % 2) * 7;
      const glow = scene.add.circle(x, y, 16, 0xf0b568, .15).setBlendMode(Phaser.BlendModes.ADD);
      root.add([glow, scene.add.rectangle(x, y, 7, 11, 0xffdb91, .9)]);
      if (!still) scene.tweens.add({ targets: glow, alpha: .26, scale: 1.16, duration: 1500 + i * 260, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    const label = scene.add.text(1060, 683, restored ? 'THE ROOFTOPS ANSWER' : 'SELLA KEEPS THE LIGHT ON',
      { fontFamily: UI_FONT, fontSize: '12px', color: '#ffe0a1', backgroundColor: '#101b25', padding: {x: 5, y: 3}, resolution: 2 });
    const b = label.getBounds();
    root.add([scene.add.rectangle(label.x + b.width / 2, label.y + b.height / 2, b.width + 2, b.height + 2).setStrokeStyle(1, 0xd8bc77, .65), label]);
    root.once('destroy', () => killTweensForTree(scene, root));
  };
  scene.events.on('opening-route-backdrop', neighborhood);
  if (scene.scene.key === 'RouteScene' && scene.routeEssentialAssetsReady) neighborhood();
  let lastReaction = -Infinity;
  const record = { reactions: 0, last: '' };
  scene.openingDistrict = record;
  const react = (kind: 'block' | 'escape' | 'combo' | 'break' | 'victory') => {
    if (!scene.fxLayer?.active || scene.time.now - lastReaction < 900) return;
    lastReaction = scene.time.now; record.reactions++; record.last = kind;
    const lines: Record<string, string[]> = {
      fledgling: ['Together.', 'Still with you.', 'That’s our rhythm.', 'The crossing is ours.', 'Everyone made it.'],
      roostkeeper: ['Held.', 'Stay behind me.', 'Now answer.', 'Hold this opening.', 'Homeward.'],
      spark_caller: ['On the beat.', 'Keep the chorus.', 'Again, together!', 'There’s our cue.', 'Let them hear us.'],
      talon: ['Read it.', 'Eyes forward.', 'Clean sequence.', 'Now. Move.', 'Route clear.'],
      tidewarden: ['Shelter holds.', 'Breathe. I’m here.', 'One current.', 'Through the gap.', 'All wings home.'],
    };
    const text = (lines[scene.runLeaderId ?? 'fledgling'] ?? lines.fledgling)[['block','escape','combo','break','victory'].indexOf(kind)];
    // Share the existing feedback lane; no translucent portrait duplicate.
    scene.openingReaction = { text, until: scene.time.now + 1200 };

  };
  const impact = ({blocked, lost, hp, move}: {blocked: number; lost: number; hp: number; move?: string}) => {
    if (blocked > 0 && lost === 0) react('block');
    else if (lost > 0 && hp > 0 && scene.flock && hp <= scene.flock.maxHp * .34) react('escape');
    // Actual resolved damage, not Cover gained or forecast damage. The current
    // hit replaces a previous card's payoff in the same reading lane.
    if (blocked > 0 || lost > 0) {
      scene.motionPayoff = undefined;
      scene.openingReaction = {
        text: lost === 0 ? `Cover blocked all ${blocked} damage · no Cohesion lost.`
          : `Cover blocked ${blocked} damage · ${lost} Cohesion lost.`,
        detail: `${move ?? 'Enemy hit'}: ${blocked} damage blocked; ${lost} Cohesion lost.`,
        until: scene.time.now + 2400 * textPaceScale(),
      };
    }
  };
  const combo = () => react('combo'), broken = () => react('break');
  const card = () => { if ((scene.enemies ?? []).every(e => e.hp <= 0)) react('victory'); };
  scene.events.on('opening-impact', impact); scene.events.on('flyway-combination', combo);
  scene.events.on('flyway-break', broken); scene.events.on('flyway-card', card);
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    scene.events.off('opening-coaching', hints); scene.events.off('opening-route-backdrop', neighborhood);
    scene.events.off('opening-impact', impact); scene.events.off('flyway-combination', combo);
    scene.events.off('flyway-break', broken); scene.events.off('flyway-card', card);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, cleanup); scene.events.off(Phaser.Scenes.Events.DESTROY, cleanup);
    delete scene.openingDistrict; delete scene.openingReaction;
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  scene.events.once(Phaser.Scenes.Events.DESTROY, cleanup);
}
