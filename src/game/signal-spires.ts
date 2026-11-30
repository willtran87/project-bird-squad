import Phaser from 'phaser';
import { birdAudio, cardLibrary, formatEffects, killTweensForTree, prefersReducedMotion, UI_FONT } from './shared/runtime-bridge';
import { journal, spirePreens, spireRelayProgress, type FlywayState } from './flyway-rules';
import { prefersLeanEffects } from './graphics-quality';
import type { FlywaySceneHost } from './shared/scene-hosts';

type Scene = FlywaySceneHost;
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) => {
  const node = document.createElement(tag); if (text) node.textContent = text; return node;
};
export function renderSignalSpires(parent: HTMLElement, scene: Scene, state: FlywayState, change: (fn: () => void) => boolean, portraitUrl?: string) {
  const story = element('section'); story.dataset.spireStory = 'relay'; parent.append(story);
  story.append(element('h2', 'Ivo’s answering line'));
  if (portraitUrl) { const img = element('img'); img.src = portraitUrl; img.alt = 'Ivo Tallymast'; img.className = 'flyway-resident'; story.append(img); }
  const runState = scene.runState;
  const route = Boolean(scene.scene.key === 'RouteScene' && runState && !scene.nodeChoiceOpen && !scene.marketOpen);
  const map = runState?.mapIndex ?? scene.flywayMapIndex;
  const relay = state.spireRelay, progress = spireRelayProgress(state);
  const button = (label: string, action: () => void, disabled = false, owner: HTMLElement = story) => {
    const control = element('button', label); control.type = 'button'; control.disabled = disabled; control.onclick = action; owner.append(control); return control;
  };
  if (!relay) {
    story.append(element('p', '“The lamps work. Nobody answers. Help me repair the line, then clear two Spires fights so the couriers can reach the far mast.”'));
    story.append(element('p', 'Optional: invest 18 Scrap once. Wires grant 1 Wingbeat next fight; lenses grant 2 Open Sky Guard next fight. Restore the relay to carry a final warning to High Roost.'));
    for (const pledge of ['wires', 'lenses'] as const) button(`Repair relay ${pledge} · 18 Scrap`, () => {
      if (!route || !runState || map !== 2 || state.spireRelay || runState.scrap < 18) return;
      if (change(() => {
        runState.scrap -= 18; runState.scrapSpent = (runState.scrapSpent ?? 0) + 18;
        state.spireRelay = { pledge, startedAt: spireRelayProgress(state).clears };
        journal(state, `Ivo repairs the relay ${pledge}. Clear two Spires crossings to reconnect the answering line.`);
      })) birdAudio.play('spireRepair', .65);
    }, !route || !runState || map !== 2 || runState.scrap < 18);
  } else if (!relay.rewarded) {
    story.append(element('p', progress.ready ? 'A distant courier answers. The line is clear; Ivo is ready to reconnect the city.' : `${Math.min(2, Math.max(0, progress.clears - relay.startedAt))}/2 Spires victories since your pledge. The far mast is still isolated.`));
    const gift = relay.pledge === 'wires' ? '1 Wingbeat' : '2 Open Sky Guard';
    button(`Reconnect relay · ${gift} next fight`, () => {
      if (!route || !runState || relay.rewarded || !spireRelayProgress(state).ready) return;
      if (change(() => {
        runState.nextCombat ??= {};
        const key = relay.pledge === 'wires' ? 'wingbeatBonus' : 'openSkyGuard';
        runState.nextCombat[key] = (runState.nextCombat[key] ?? 0) + (relay.pledge === 'wires' ? 1 : 2);
        relay.rewarded = true; state.residents.ivo = Math.min(8, state.residents.ivo + 1);
        journal(state, `Ivo reconnects the ${relay.pledge} relay: ${gift} next fight. The final warning will reach High Roost.`);
      })) birdAudio.play('spireAnswer');
    }, !route || !progress.ready);
  } else {
    story.append(element('p', 'The answering line is open. Couriers signal from mast to mast; Ivo keeps your repair mark on the switchboard.'));
    if (!relay.delivered) {
      const ferry = state.canalFerry?.rewarded === true;
      story.append(element('p', `At High Roost, receive Ivo’s warning: 1 Wingbeat next fight${ferry ? ', plus 2 Open Sky Guard from Oren’s ferry delivery' : ''}. One delivery per flight.`));
      button('Receive High Roost relay delivery', () => {
        if (!route || !runState || map !== 3 || relay.delivered) return;
        if (change(() => {
          runState.nextCombat ??= {};
          runState.nextCombat.wingbeatBonus = (runState.nextCombat.wingbeatBonus ?? 0) + 1;
          if (ferry) runState.nextCombat.openSkyGuard = (runState.nextCombat.openSkyGuard ?? 0) + 2;
          relay.delivered = true;
          journal(state, `High Roost answers Ivo: 1 Wingbeat next fight.${ferry ? ' Oren’s restored ferry brings 2 Open Sky Guard.' : ''}`);
        })) birdAudio.play('spireAnswer');
      }, !route || map !== 3);
    } else story.append(element('p', 'High Roost received the warning. Your one-time delivery has been collected.'));
  }
  if (map !== 2) return;
  const guide = element('section'); parent.append(guide); guide.append(element('h2', 'Spires signatures · choose your timing'));
  guide.append(element('p', 'Unpreened birds can choose these at a Spires Preen. Already-Preened birds may retrain here for 25 Scrap; this replaces their active branch, preserves passive Flock Stats, and grants no extra Preen. Compare normal and Molt rules at a Preen or in Full rules after retraining.'));
  const grid = element('div'); grid.className = 'flyway-grid'; guide.append(grid);
  for (const branch of spirePreens) {
    const box = element('section'); grid.append(box);
    box.append(element('h3', `${branch.name} · ${cardLibrary[branch.card].name}`), element('p', `${branch.plan}: ${branch.tradeoff}`));
    const runtime = cardLibrary[branch.card].runtime, cost = branch.cost ?? runtime.cost;
    box.append(element('p', `Cost: ${cost} Wingbeats. ${formatEffects(branch.effects)} Molt (${Math.max(0,cost-(runtime.kind==='molt'?0:1))} Wingbeats): ${formatEffects(branch.moltEffects)}`));
    const card = runState?.deck.find(c => c.id === branch.card);
    if (!card?.upgraded) { box.append(element('p', 'Choose at a Spires Preen when this unpreened bird is in your flock.')); continue; }
    if (card.preenBranch === branch.id) { box.append(element('p', 'This signature is already trained.')); continue; }
    const select = button(`Retrain ${branch.name} · 25 Scrap`, () => {
      if (box.querySelector('[data-confirm-retrain]')) return;
      const confirm = element('section'); confirm.dataset.confirmRetrain = branch.id; box.append(confirm);
      confirm.append(element('p', `Replace the current branch with ${branch.name} for 25 Scrap? ${branch.tradeoff}`));
      button(`Confirm ${branch.name} · 25 Scrap`, () => {
        if (!route || !runState || runState.mapIndex !== 2 || !card.upgraded || card.preenBranch === branch.id || runState.scrap < 25) return;
        if (change(() => {
          runState.scrap -= 25; runState.scrapSpent = (runState.scrapSpent ?? 0) + 25;
          card.preenBranch = branch.id;
          journal(state, `${cardLibrary[branch.card].name} retrains as ${branch.name} at the signal mast.`);
        })) birdAudio.play('spireRepair');
      }, false, confirm);
      button('Keep current Preen', () => { confirm.remove(); select.focus(); }, false, confirm);
      confirm.querySelector<HTMLButtonElement>('button')?.focus();
    }, !route || !runState || runState.scrap < 25, box);
  }
}

/** Background lamps are event-driven, bounded and never own input. */
export function installSignalSpires(scene: Scene) {
  const inSpires = () => (scene.runState?.mapIndex ?? scene.flywayMapIndex) === 2;
  const record = { pulses: 0, active: 0, restored: false }; scene.signalSpires = record;
  const backdrop = () => {
    const layer = scene.backdropLayer;
    if (!inSpires() || !layer?.active || layer.getByName('spire-cables')) return;
    const root = scene.add.container().setName('spire-cables'); layer.add(root);
    const cable = scene.add.graphics(); root.add(cable);
    for (let i = 0; i < 3; i++) {
      const curve = new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(360, 138 + i * 10),
        new Phaser.Math.Vector2(795, 182 + i * 11),
        new Phaser.Math.Vector2(1230, 138 + i * 10),
      );
      cable.lineStyle(1.2, 0x9ba9c6, .28);
      curve.draw(cable, 24);
      const pt = curve.getPoint((480 + i * 290 - 360) / 870);
      cable.fillStyle(0x52647c, .85).fillRect(pt.x - 2, pt.y - 8, 4, 8);
      root.add(scene.add.rectangle(pt.x, pt.y + 2, 10, 6, 0xd9c79b, .78).setStrokeStyle(1, 0x8df4ff, .35));
    }
  };
  const routeBackdrop = () => {
    const saved: FlywayState | undefined = scene.runState?.flyway;
    const idx = scene.runState?.mapIndex;
    if ((idx !== 2 && idx !== 3) || !saved?.spireRelay || scene.children.getByName('spire-relay')) return;
    record.restored = saved.spireRelay.rewarded === true;
    const root = scene.add.container(70, 682).setDepth(1).setName('spire-relay');
    root.add(scene.add.rectangle(10, 0, 4, 28, 0x9ba9c6));
    root.add(scene.add.rectangle(10, -8, 18, 2, 0x9ba9c6, .8));
    root.add(scene.add.rectangle(10, -14, 22, 7, record.restored ? 0xffd88a : 0x65748c));
    if (record.restored) {
      const tip = scene.add.circle(10, -14, 10, 0x8df4ff, .22).setBlendMode(Phaser.BlendModes.ADD);
      root.add(tip);
      if (!prefersReducedMotion() && !prefersLeanEffects()) {
        const ring = scene.add.circle(10, -14, 6).setStrokeStyle(1.4, 0x8df4ff, .75);
        root.add(ring);
        scene.tweens.add({ targets: ring, scale: 3.1, alpha: 0, duration: 1550, repeat: -1, ease: 'Cubic.easeOut' });
      }
    }
    const tag = scene.add.text(30, -6, record.restored ? 'IVO’S RELAY · LINE OPEN' : 'IVO’S RELAY · WAITING FOR AN ANSWER', {fontFamily:UI_FONT,fontSize:'12px',color:'#e0e7ff',backgroundColor:'#101b25',padding:{x:5,y:3},resolution:2});
    const b = tag.getBounds();
    root.add([scene.add.rectangle(tag.x + b.width / 2, tag.y + b.height / 2, b.width + 2, b.height + 2).setStrokeStyle(1, record.restored ? 0x8df4ff : 0x52647c, .65), tag]);
    root.once('destroy', () => killTweensForTree(scene, root));
  };
  const pulse = () => {
    if (!inSpires() || !scene.fxLayer?.active || record.active >= 2) return;
    const root = scene.add.container().setName('spire-signal-fx'); scene.fxLayer.add(root); record.active++; record.pulses++;
    const reduced = prefersReducedMotion() || prefersLeanEffects();
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(360, 148), new Phaser.Math.Vector2(795, 193), new Phaser.Math.Vector2(1230, 148));
    const fx = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD); root.add(fx);
    const drawPulse = (progress: number) => {
      fx.clear();
      for (let i = 0; i < (reduced ? 1 : 3); i++) {
        const local = reduced ? 0.5 : Phaser.Math.Clamp((progress - i * 0.14) / 0.72, 0, 1);
        const fade = reduced ? 0.85 : Math.sin(Math.PI * local);
        if (fade <= 0.01) continue;
        const pt = curve.getPoint((480 + i * 290 - 360) / 870);
        fx.fillStyle(0x8df4ff, 0.34 * fade).fillCircle(pt.x, pt.y + 2, 16 + local * 5);
        fx.fillStyle(0xffe3a6, 0.9 * fade).fillRect(pt.x - 7, pt.y - 2, 14, 8);
      }
      if (!reduced && progress > 0 && progress < 1) {
        const p = curve.getPoint(progress);
        const a = Math.sin(Math.PI * progress);
        fx.fillStyle(0x8df4ff, 0.42 * a).fillCircle(p.x, p.y, 9);
        fx.fillStyle(0xcffaff, 0.95 * a).fillCircle(p.x, p.y, 4);
      }
    };
    drawPulse(0.15);
    if (!reduced) {
      scene.tweens.addCounter({
        from: 0, to: 1, duration: 520, ease: 'Sine.easeInOut',
        onUpdate: tw => { if (fx.active) drawPulse(tw.getValue() ?? 0); },
      });
    }
    const timer = scene.time.delayedCall(650, () => root.destroy(true));
    root.once('destroy', () => {timer.remove(false);killTweensForTree(scene,root);record.active=Math.max(0,record.active-1);});
  };
  const phase = () => {if(inSpires()){pulse();birdAudio.play('spireBroadcast',.65);}};
  const combo = () => {if(inSpires()){pulse();birdAudio.play('spireAnswer',.5);}};
  scene.events.on('opening-route-backdrop',routeBackdrop); scene.events.on('spire-backdrop',backdrop);
  scene.events.on('flyway-phase',phase); scene.events.on('flyway-combination',combo);
  routeBackdrop();backdrop();
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    scene.events.off('opening-route-backdrop',routeBackdrop);scene.events.off('spire-backdrop',backdrop);
    scene.events.off('flyway-phase',phase);scene.events.off('flyway-combination',combo);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN,cleanup);scene.events.off(Phaser.Scenes.Events.DESTROY,cleanup);
    delete scene.signalSpires;
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN,cleanup);
  scene.events.once(Phaser.Scenes.Events.DESTROY,cleanup);
}
