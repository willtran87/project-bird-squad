import Phaser from 'phaser';
import { arrivalCardState, dressArrivalCard } from './arrival-card';
import { backdropLifeState, dressBackdropLife, lightPose, runLight, runProgress } from './backdrop-life';
import { dressButtons } from './button-fx';
import { eachFrame, redrawWatch, renderPose } from './kit';
import { overlayAmbience, overlayEntranceState } from './overlay-fx';
import { routeLifeState } from './route-life';
import { staggerLists, type StaggerSpec } from './stagger';
import { dressTransition, installTransitions, lastTransition } from './transitions';

/**
 * The "life" layer: everything that makes the title, the route map and the
 * shared chrome feel alive, loaded after boot and applied from outside. The
 * scenes do not know it exists; with this chunk missing the game is complete.
 */

const LISTS: Record<string, readonly StaggerSpec[]> = {
  MenuScene: [
    { name: 'title-run-action' }, { name: 'title-utility-hit', axis: 'x' },
    { name: 'title-run-mode-option', axis: 'x' }, { name: 'title-leader-choice-backplate', axis: 'x' },
  ],
  RouteScene: [
    { name: 'route-choice-option-frame' }, { name: 'district-contract-option', axis: 'x' },
    // Route card rewards are dealt and turned over by the reward reveal instead.
    { name: 'market-card-offer-frame', axis: 'x' },
  ],
};

// The reward reveal and the loading card are their own chunks (measured
// separately), requested as soon as the layer installs.
let reveal: typeof import('./reward-reveal') | undefined;
let loading: typeof import('./loading') | undefined;
let polish: typeof import('../../title-polish') | undefined;
const extras = () => Promise.all([
  import('./reward-reveal').then(module => { reveal = module; }),
  import('./loading').then(module => { loading = module; }),
  import('../../title-polish').then(module => { polish = module; }),
]).catch(() => undefined);
let extrasReady: Promise<unknown> | undefined;

/** Dress one scene. Returns true when an exit transition is playing into it. */
export function dressLife(scene: Phaser.Scene, arriving: boolean) {
  const key = scene.scene.key;
  if (key === 'BootScene') return false;
  // The Codex and Flock Record are whole-screen readers over a run: quieten the bed.
  if (key === 'CodexScene' || key === 'ProfileScene') {
    const owner = scene.add.zone(0, 0, 1, 1).setName('overlay-ambience');
    overlayAmbience(owner, key === 'CodexScene' ? 'codex' : 'profile');
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => owner.destroy());
  }
  dressButtons(scene);
  const lists = LISTS[key];
  if (lists) {
    const redrawn = redrawWatch(scene);
    const scan = staggerLists(scene, lists);
    eachFrame(scene, () => { if (redrawn()) scan(); });
  }
  if (key === 'MenuScene' || key === 'RouteScene' || key === 'DailyFlightScene') dressBackdropLife(scene);
  if (key === 'RouteScene') dressArrivalCard(scene);
  const dress = () => {
    if (!scene.sys.settings.active) return;
    polish?.dressScenePolish(scene);
    if (key === 'RouteScene' || key === 'BattleScene') { reveal?.dressRewardReveal(scene); loading?.dressLoading(scene); }
  };
  if (reveal && loading && polish) dress(); else void (extrasReady ??= extras()).then(dress);
  // Combat barks and their copy are their own chunk, asked for when a fight opens.
  if (key === 'BattleScene') void import('../../barks/barks').then(module => { if (scene.sys.isActive()) module.dressBarks(scene); }).catch(() => undefined);
  return arriving ? dressTransition(scene) : false;
}

/** Grade a battle painting by how far the run has come. */
export function gradeBattlePainting(scene: Phaser.Scene, painting: Phaser.GameObjects.Image) {
  if (painting.getData('life-posed')) return;
  painting.setData('life-posed', true);
  renderPose(painting, () => lightPose(scene, painting.texture.key) ?? {}, 'life');
}

export function installLife(game: Phaser.Game) {
  installTransitions(game);
  extrasReady ??= extras();
  // One read-only window onto the layer for tests and debugging.
  (window as unknown as Record<string, unknown>).__birdSquadBarks = (sceneKey: string) =>
    import('../../barks/barks').then(module => module.barkState(game.scene.getScene(sceneKey)));
  (window as unknown as Record<string, unknown>).__birdSquadLife = (sceneKey: string) => {
    const scene = game.scene.getScene(sceneKey);
    const district = (scene as unknown as { runState?: { mapIndex?: number } }).runState?.mapIndex ?? 0;
    return {
      route: routeLifeState(scene), backdrop: backdropLifeState(scene), arrivalCard: arrivalCardState(scene),
      overlay: overlayEntranceState(scene), transition: lastTransition(), rewardReveal: reveal?.rewardRevealState(scene), loading: loading?.loadingState(scene),
      light: runLight(runProgress(scene, district)),
    };
  };
}
