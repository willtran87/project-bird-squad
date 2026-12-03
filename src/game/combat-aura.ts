import Phaser from 'phaser';
import type { BattleScene } from '../scenes/battle-scene';
import type { battleActors } from './battle/actors';
import {
  type CardConditionState,
  type EnemyWardState,
  FOUR_SUITS,
  type FlowCrownRiskState,
  type RoostSealState,
  type SnagWireState,
  type SuitKey,
  enemyIntentExtras,
  enemyWardState,
  evaluateCardConditionGem,
  flowCrownRiskState,
  roostSealState,
  skyCanopyState,
  snagWireState,
  suitConstellationState,
  targetPreviewCues,
  waymarkCometColor,
} from './combat-aura-rules';
import { createCardEffectResolutionState } from './effects/card-effect-runner';
import { resolvedLeaderCall } from './flyway-rules';
import { prefersLeanEffects } from './graphics-quality';
import type { HapticMoment } from './haptic-dispatch';
import { pulseHaptic } from './haptics';
import { birdAudio } from './shared/bird-audio-director';
import { OVEREXTENSION_CARD_THRESHOLD, activeSeed, currentMove, isSnagCard, suitAccentColor } from './shared/runtime-bridge';
import { routeMarkAccent, routeMarkEffects } from './shared/route-text';
import type { RuntimeRouteMark, RuntimeSupply } from './types';
import * as relicImpactModule from './relic-supply-impact';
import {
  type BattleRelicBeltHost,
  clearQuickBeltArmed,
  computeFamilyResonance,
  fireBespokeSupplyBattleVfx,
  fireWaymarkTriggerComet,
  isWaymarkGilded,
  makeRelicRunKey,
  paintOutcomeMvpWaymark,
  presentWaymarkDiscoveryBanner,
  recordSupplyUsedGlobal,
  recordWaymarkActivation,
  recordWaymarkPicked,
  renderBattleRelicAndSupplyHud,
} from './relic-supply-impact';

export function fireCombatHaptic(scene: Phaser.Scene, moment: HapticMoment) {
  pulseHaptic(scene, moment);
}

let cursorStyleInstalled = false;
function installCursorStyles() {
  if (cursorStyleInstalled || typeof document === 'undefined') return;
  cursorStyleInstalled = true;
  const el = document.createElement('style');
  el.id = 'bs-tactical-cursors';
  el.textContent = [
    `canvas[data-cursor="grab"]{cursor:grab !important;}`,
    `canvas[data-cursor="grabbing"]{cursor:grabbing !important;}`,
    `canvas[data-cursor="target"]{cursor:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='7' fill='none' stroke='%23ffe1a3' stroke-width='1.8'/%3E%3Cpath d='M12 2v4M12 18v4M2 12h4M18 12h4' stroke='%238df4ff' stroke-width='1.8' stroke-linecap='round'/%3E%3Ccircle cx='12' cy='12' r='1.8' fill='%23ffe1a3'/%3E%3C/svg%3E") 12 12,crosshair !important;}`,
  ].join('');
  document.head.appendChild(el);
}

const auraInstalled = new WeakSet<Phaser.Scene>();

export function dressCombatAura(scene: BattleScene) {
  if (auraInstalled.has(scene)) return;
  auraInstalled.add(scene);
  installCursorStyles();
  const onNum = (group: Phaser.GameObjects.Container, plate: Phaser.GameObjects.Rectangle, kind: string, reduced: boolean) =>
    dressNumberMotion(scene, group, plate, kind, reduced);
  const onTrig = (card: Phaser.GameObjects.Container, reduced: boolean) =>
    dressTriggerGlint(scene, card, reduced);
  const onHaptic = (moment: HapticMoment) => fireCombatHaptic(scene, moment);
  const onSupply = (filled: number, cap: number, timing: string | undefined, armed: boolean, add: (o: Phaser.GameObjects.GameObject) => void) => {
    const g = scene.add.graphics().setName('supply-satchel-trim');
    const bezel = timing === 'combat' ? 0x8df4ff : timing === 'route' ? 0xf2c97d : 0xffe1a3;
    if (timing) {
      g.fillStyle(bezel, armed ? 0.2 : 0.1).fillCircle(594, 234, 48);
      g.lineStyle(armed ? 2.2 : 1.5, armed ? 0xffe1a3 : bezel, armed ? 0.95 : 0.68).strokeCircle(594, 234, 46);
    }
    const slots = Math.min(8, Math.max(0, cap));
    for (let i = 0; i < slots; i += 1) {
      const sx = 936 - (slots - 1 - i) * 20, sy = 127;
      if (i < filled) g.fillStyle(0xf2c97d, 0.88).fillRoundedRect(sx - 6, sy - 6, 12, 12, 3);
      else g.lineStyle(1.3, 0x6f8799, 0.65).strokeRoundedRect(sx - 6, sy - 6, 12, 12, 3);
    }
    add(g);
  };
  let tether: Phaser.GameObjects.Graphics | undefined;
  let backdropFx: Phaser.GameObjects.Graphics | undefined;
  let lastBlock: number | undefined;
  let lastFouled: number | undefined;
  let lastMolt: boolean | undefined;
  let lastCritical: boolean | undefined;
  let lastSatchel = false;
  let lastTerm = '';
  let roostHovered = false;
  let lastSelectedCardId = '';
  let snap = emptyAuraSnapshot();
  const relicHost = () => scene as unknown as BattleRelicBeltHost;
  const refreshRelicHud = () => {
    renderBattleRelicAndSupplyHud(relicHost(), activeSeed, roostHovered);
    const roostBtn = scene.root?.getByName('combat-roost-hit') as Phaser.GameObjects.Rectangle | null;
    if (roostBtn && !roostBtn.getData('relicRoostBound')) {
      roostBtn.setData('relicRoostBound', true);
      roostBtn.on('pointerover', () => { roostHovered = true; renderBattleRelicAndSupplyHud(relicHost(), activeSeed, true); });
      roostBtn.on('pointerout', () => { roostHovered = false; renderBattleRelicAndSupplyHud(relicHost(), activeSeed, false); });
    }
  };
  const onHud = () => {
    snap.sig = '';
    refreshRelicHud();
  };
  const onWaymarkFired = (mark: RuntimeRouteMark) => {
    const host = relicHost() as BattleRelicBeltHost & { gainBlock?: (n: number, src: string) => void };
    const runKey = makeRelicRunKey(host.runStartedAtMs, activeSeed);
    const wasGilded = isWaymarkGilded(runKey, mark.id);
    if (wasGilded && host.flock) {
      host.gainBlock?.(2, `${mark.name}+`);
      host.flock.flow = Math.min(host.flock.flowMax, host.flock.flow + 1);
    }
    const { newlyGilded } = recordWaymarkActivation(runKey, mark.id, routeMarkEffects(mark), scene.routeMarks?.length ?? 1);
    const hitsEnemy = routeMarkEffects(mark).some((e) => /\bdamage/.test(e));
    const alive = (scene.enemies ?? []).filter((e) => e.hp > 0);
    const targetX = hitsEnemy && alive.length ? 860 : 230;
    const targetY = hitsEnemy && alive.length ? 260 : 320;
    fireWaymarkTriggerComet(scene, scene.fxLayer, mark, targetX, targetY, wasGilded || newlyGilded);
    if (newlyGilded) {
      presentWaymarkDiscoveryBanner(scene, mark, { gilded: true });
    }
    refreshRelicHud();
  };
  const onSupplyUsedVfx = (supply: RuntimeSupply, repeats: number, tempered: boolean, targetPos?: { x: number; y: number }) => {
    recordSupplyUsedGlobal(supply.id);
    clearQuickBeltArmed(scene);
    fireBespokeSupplyBattleVfx(scene, scene.fxLayer, supply, targetPos, repeats, tempered);
    refreshRelicHud();
  };
  const onWaymarkClaimed = (mark: RuntimeRouteMark, replacedId?: string) => {
    recordWaymarkPicked(mark.id);
    let replacedName: string | undefined;
    let salvageScrap: number | undefined;
    if (replacedId) {
      const host = relicHost() as BattleRelicBeltHost & { runScrapEarned?: number };
      const replaced = relicImpactModule.waymarkSalvageScrap;
      const repDef = (scene as unknown as { ownedMarkDefs?: () => RuntimeRouteMark[] });
      void repDef;
      salvageScrap = replaced(undefined);
      host.scrap = (host.scrap ?? 0) + salvageScrap;
      if (typeof host.runScrapEarned === 'number') host.runScrapEarned += salvageScrap;
      replacedName = replacedId.replace(/_/g, ' ');
    }
    presentWaymarkDiscoveryBanner(scene, mark, { replacedName, salvageScrap });
  };
  const enemyBlocks = new Map<string, number>();
  const enemyLive = new Map<string, { alive: boolean; x: number; y: number; s: number }>();
  const onSetPiece = (kind: string, g: Phaser.GameObjects.Graphics, p: Record<string, unknown>, mark: () => void) =>
    paintCombatSetPiece(kind, g, p, mark, snap);
  const onFlockFlow = (g: Phaser.GameObjects.Graphics, flow: number, flowMax: number, flowPreview: number, accent: number, mark: () => void) =>
    paintFlockFlow(g, flow, flowMax, flowPreview, accent, mark, snap.flowRisk);
  const onPaint = (
    top: Phaser.GameObjects.Container,
    aura: Phaser.GameObjects.Graphics | undefined,
    point: { x: number; y: number } | undefined,
    stage: ReturnType<typeof battleActors> | undefined,
    lean: boolean,
    still: boolean,
    t: number,
    flashScale: number,
  ) => {
    const flock = scene.flock;
    const live = scene.mode === 'battle' && !scene.combatIntroActive;
    snap = refreshAuraSnapshot(scene, stage, snap);
    if (flock) {
      paintFlockStanceAura(aura, point, flock, snap, lean, still, t, flashScale);
      const molt = Boolean(flock.molt);
      const crit = live && flock.hp > 0 && flock.hp / Math.max(1, flock.maxHp) <= 0.2;
      if (crit !== lastCritical) {
        lastCritical = crit;
        void import('./audio-ambience').then(m => m.setAmbienceCritical(crit)).catch(() => undefined);
      }
      if (live && lastMolt === false && molt) pulseHaptic(scene, 'molt');
      if (live && lastBlock !== undefined && lastBlock > 0 && flock.block === 0 && point) {
        burstCoverShatter(scene, top, point.x + 18, point.y - 74, true, lean, still);
      }
      if (live && lastFouled !== undefined && lastFouled > 0 && flock.fouled === 0 && point && !lean && !still && top.active) {
        const ring = scene.add.graphics().setName('combat-fouled-cleanse').setBlendMode(Phaser.BlendModes.ADD);
        top.add(ring);
        const st = { u: 0 };
        scene.tweens.add({
          targets: st, u: 1, duration: 340, ease: 'Cubic.easeOut',
          onUpdate: () => {
            if (!ring.active) return;
            ring.clear().lineStyle(2.2 * (1 - st.u), 0x8ef5c8, 0.78 * (1 - st.u)).strokeEllipse(point.x, point.y + 26, 48 + st.u * 116, 16 + st.u * 32);
          },
          onComplete: () => ring.destroy(),
        });
      }
      lastMolt = molt;
      lastBlock = flock.block;
      lastFouled = flock.fouled;
    }
    backdropFx = paintBackdropReactivity(scene, backdropFx, snap, lean, still, t, flashScale);
    const satchelOpen = Boolean(scene.supplyDrawerOpen);
    if (satchelOpen && !lastSatchel) birdAudio.play('satchelOpen');
    lastSatchel = satchelOpen;
    for (const enemy of scene.enemies ?? []) {
      const prev = enemyBlocks.get(enemy.id);
      const ep = stage?.visualPoint(`enemy:${enemy.id}`);
      const sc = stage?.actors.get(`enemy:${enemy.id}`)?.scale ?? 1;
      if (live && prev !== undefined && prev > 0 && enemy.block === 0 && ep) {
        burstCoverShatter(scene, top, ep.x, ep.y - 44, false, lean, still);
      }
      const was = enemyLive.get(enemy.id);
      if (live && was?.alive && enemy.hp <= 0) {
        burstEnemyDissolve(scene, top, ep?.x ?? was.x, ep?.y ?? was.y, sc || was.s, lean, still);
      }
      enemyBlocks.set(enemy.id, enemy.block);
      enemyLive.set(enemy.id, { alive: enemy.hp > 0, x: ep?.x ?? was?.x ?? 900, y: ep?.y ?? was?.y ?? 320, s: sc });
    }
    const termNow = (scene as unknown as { activeTermIntroduction?: { term?: string; accent?: number } }).activeTermIntroduction?.term ?? '';
    if (termNow && termNow !== lastTerm && !still && !lean) {
      const gBanner = scene.root?.getByName('first-combat-guidance') as (Phaser.GameObjects.Rectangle & { strokeColor: number }) | null;
      if (gBanner) {
        const sweep = scene.add.rectangle(gBanner.x - 280, gBanner.y, 28, 52, gBanner.strokeColor || 0x8df4ff, 0.36).setBlendMode(Phaser.BlendModes.ADD);
        top.add(sweep);
        scene.tweens.add({ targets: sweep, x: gBanner.x + 280, alpha: 0, duration: 280, ease: 'Cubic.easeOut', onComplete: () => sweep.destroy() });
      }
    }
    if (flock) {
      const curSel = scene.selectedInstanceId ?? stage?.hand.hovered ?? '';
      if (curSel !== lastSelectedCardId) {
        lastSelectedCardId = curSel;
        refreshRelicHud();
      }
      const cradle = scene.root?.getByName('combat-flow-cradle') as Phaser.GameObjects.Graphics | null;
      if (cradle) {
        const prevPips = scene.root?.list.filter(c => c.name === 'combat-flow-preview-pip').length ?? 0;
        const flowSig = `${flock.flow}|${flock.flowMax}|${prevPips}|${snap.flowRisk}`;
        if (cradle.getData('auraFlowSig') !== flowSig) {
          paintFlockFlow(cradle, flock.flow, flock.flowMax, flock.flow + prevPips, 0xd8bc77, () => {}, snap.flowRisk);
          cradle.setData('auraFlowSig', flowSig);
        }
      }
    }
    lastTerm = termNow;
    tether = paintSelectionTether(scene, top, tether, stage, snap, lean, still, t, flashScale);
  };
  const onFxChoreo = (
    kind: 'cast' | 'hit' | 'ward' | 'draw',
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    color: number,
    scale = 1,
  ) => {
    if (prefersLeanEffects() || !layer?.active) return;
    const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setName(`combat-${kind}-choreo`);
    layer.add(g);
    const star = (cx: number, cy: number, ro: number, ri: number, rot: number, col: number, al: number) => {
      if (al <= 0.01) return;
      const pts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k < 8; k += 1) {
        const a = rot + (k * Math.PI) / 4, r = k % 2 === 0 ? ro : ri;
        pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
      }
      g.fillStyle(col, al).fillPoints(pts, true);
    };
    const plume = (cx: number, cy: number, len: number, wid: number, ang: number, bank: number, col: number, al: number) => {
      if (al <= 0.01) return;
      const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
      const w = wid * (0.35 + 0.65 * Math.abs(bank)), nx = -Math.sin(ang) * w, ny = Math.cos(ang) * w;
      g.fillStyle(col, al)
        .fillTriangle(cx + dx, cy + dy, cx + dx * 0.1 + nx, cy + dy * 0.1 + ny, cx - dx * 0.85, cy - dy * 0.85)
        .fillTriangle(cx + dx, cy + dy, cx - dx * 0.85, cy - dy * 0.85, cx - dx * 0.15 - nx * 0.72, cy - dy * 0.15 - ny * 0.72);
      g.lineStyle(1, 0xfff9ea, al * 0.8).lineBetween(cx - dx * 0.95, cy - dy * 0.95, cx + dx * 0.9, cy + dy * 0.9);
    };
    const dur = kind === 'hit' ? 280 : kind === 'ward' ? 340 : kind === 'cast' ? 380 : 520;
    const st = { u: 0.04 };
    const drawAt = (u: number) => {
      if (!g.active) return;
      g.clear();
      const fade = 1 - Math.pow(u, 1.65);
      if (kind === 'cast') {
        const rOut = (46 + u * 54) * scale, rIn = (28 + u * 32) * scale;
        g.lineStyle(1.8, color, 0.72 * fade).strokeCircle(x, y, rOut);
        g.lineStyle(1.2, 0xffe6a8, 0.58 * fade).strokeCircle(x, y, rIn);
        for (let k = 0; k < 4; k += 1) {
          const a = u * 0.6 + (k * Math.PI) / 2;
          star(x + Math.cos(a) * rOut, y + Math.sin(a) * rOut, 6.5 * scale, 1.8 * scale, a, 0xfff3d0, 0.86 * fade);
          const b = -u * 0.75 + (k * Math.PI) / 2 + Math.PI / 4;
          plume(x + Math.cos(b) * (rIn + u * 18 * scale), y + Math.sin(b) * (rIn + u * 18 * scale), 10 * scale, 3 * scale, b, Math.cos(u * 7 + k), color, 0.78 * fade);
        }
      } else if (kind === 'hit') {
        const r = (18 + u * 58) * scale;
        const isQuill = color === 0xc9a6ff || color === 0xc56cff;
        const isBasin = color === 0x6fd0e6 || color === 0x7ab8d6 || color === 0x8df4ff;
        const isNest = color === 0x8fd6a0 || color === 0x4fb37c;
        const isMajor = color === 0xd8a840 || color === 0xe8b830;
        g.lineStyle(2.2 * scale, color, 0.78 * fade).strokeEllipse(x, y, r * 2.1, r * 1.65);
        g.lineStyle(1.1 * scale, 0xfff9ea, 0.62 * fade).strokeCircle(x, y, r * 0.78);
        if (u < 0.42) {
          const sf = (1 - u / 0.42) * 0.92;
          star(x, y, (isMajor ? 34 : 26 + u * 22) * scale, (isMajor ? 5 : 3.6) * scale, isMajor ? u * 1.2 : 0.24, isMajor ? 0xffe6a8 : 0xfff9ea, sf);
        }
        if (isQuill) {
          for (const ang of [-0.58, 0.46, -0.12]) {
            const len = (36 + u * 56) * scale, dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
            g.lineStyle(2.4 * scale, 0xf2eaff, 0.88 * fade).lineBetween(x - dx, y - dy, x + dx, y + dy);
            g.lineStyle(1.2 * scale, color, 0.72 * fade).lineBetween(x - dx * 0.85, y - dy * 0.85 + 3, x + dx * 0.85, y + dy * 0.85 + 3);
          }
        } else if (isBasin) {
          for (let ring = 1; ring <= 2; ring += 1) {
            const rr = (12 + ring * 14 + u * 44) * scale;
            g.lineStyle(1.6 * scale, ring === 1 ? 0xdffbff : color, 0.68 * fade).strokeEllipse(x, y + 6 * scale, rr * 2.2, rr * 0.95);
          }
        } else if (isNest) {
          const hr = (22 + u * 34) * scale;
          const hex: Phaser.Math.Vector2[] = [];
          for (let k = 0; k < 6; k += 1) {
            const a = (k * Math.PI) / 3 + 0.52;
            hex.push(new Phaser.Math.Vector2(x + Math.cos(a) * hr, y + Math.sin(a) * hr * 0.82));
          }
          g.lineStyle(2 * scale, 0xf2c97d, 0.76 * fade).strokePoints(hex, true);
        }
        for (let i = 0; i < (isMajor ? 12 : 8); i += 1) {
          const n = isMajor ? 12 : 8;
          const a = (i / n) * Math.PI * 2 + (isQuill ? 0.35 : u * 0.25), r0 = (12 + u * 32) * scale, r1 = (24 + u * (isMajor ? 74 : 64)) * scale;
          g.lineStyle((i % 2 === 0 ? 2 : 1.3) * scale, i % 2 === 0 ? 0xfff3d0 : color, 0.84 * fade)
            .lineBetween(x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1);
        }
      } else if (kind === 'ward') {
        const rx = (68 + u * 62) * scale, ry = (28 + u * 26) * scale;
        g.lineStyle(2 * scale, 0x8df4ff, 0.72 * fade).strokeEllipse(x, y, rx * 2, ry * 2);
        g.lineStyle(1.2 * scale, 0xffe6a8, 0.54 * fade).strokeEllipse(x, y, rx * 1.68, ry * 1.62);
        for (let k = 0; k < 6; k += 1) {
          const a = -Math.PI * 0.82 + (k / 5) * Math.PI * 0.64;
          star(x + Math.cos(a) * rx * 0.88, y + Math.sin(a) * ry * 1.15, 5.5 * scale, 1.6 * scale, a + u, 0xdff8ff, 0.82 * fade);
        }
      } else {
        const head = Math.min(1, 0.16 + u * 1.32), tail = Math.max(0, u * 1.22 - 0.52);
        for (let s = 0; s < 10; s += 1) {
          const a = tail + (head - tail) * (s / 10), b = tail + (head - tail) * ((s + 1) / 10);
          const px0 = x - 52 * scale + a * 124 * scale, py0 = y + 26 * scale - a * 52 * scale - Math.sin(a * Math.PI) * 14 * scale;
          const px1 = x - 52 * scale + b * 124 * scale, py1 = y + 26 * scale - b * 52 * scale - Math.sin(b * Math.PI) * 14 * scale;
          const env = Math.sin((Math.PI * (s + 1)) / 10);
          g.lineStyle((1.4 + env * 4.2) * scale, 0x8df4ff, 0.42 * fade * env).lineBetween(px0, py0, px1, py1);
          g.lineStyle((0.8 + env * 1.8) * scale, 0xffe6a8, 0.74 * fade * env).lineBetween(px0, py0 - 1.5, px1, py1 - 1.5);
        }
        for (let i = 0; i < 5; i += 1) {
          const px = x - 34 * scale + (i * 18 + u * 54) * scale, py = y + (16 - i * 8 - u * 24) * scale;
          plume(px, py, 10 * scale, 3.2 * scale, -0.38 + Math.sin(u * 5 + i) * 0.25, Math.cos(u * 7 + i), i % 2 ? 0xffe6a8 : 0x8df4ff, 0.8 * fade);
        }
      }
    };
    drawAt(0.04);
    scene.tweens.add({ targets: st, u: 1, duration: dur, ease: 'Cubic.easeOut', onUpdate: () => drawAt(st.u), onComplete: () => g.destroy() });
  };
  (scene as unknown as { relicImpact?: typeof relicImpactModule }).relicImpact = relicImpactModule;
  const onOutcomeRendered = (cx: number, hasUnlocks: boolean, win: boolean, summaryMarks?: string[]) => {
    const host = relicHost() as BattleRelicBeltHost & { runSuppliesUsed?: string[] };
    relicImpactModule.recordRunRelicMastery(win, summaryMarks ?? scene.routeMarks ?? [], host.runSuppliesUsed ?? []);
    if (scene.root?.active) {
      paintOutcomeMvpWaymark(scene, scene.root, cx, hasUnlocks, win, host.runStartedAtMs, activeSeed, summaryMarks ?? scene.routeMarks ?? []);
    }
  };
  scene.events.on('battle-hud-rendered', onHud);
  scene.events.on('outcome-rendered', onOutcomeRendered);
  scene.events.on('relic-art-loaded', refreshRelicHud);
  scene.events.on('waymark-fired', onWaymarkFired);
  scene.events.on('supply-used-vfx', onSupplyUsedVfx);
  scene.events.on('waymark-claimed', onWaymarkClaimed);
  scene.events.on('combat-aura-number', onNum);
  scene.events.on('combat-aura-trigger', onTrig);
  scene.events.on('combat-aura-haptic', onHaptic);
  scene.events.on('combat-aura-paint', onPaint);
  scene.events.on('supply-drawer', onSupply);
  scene.events.on('paint-life-icon', paintLifeIcon);
  scene.events.on('paint-rarity-frame', paintRarityFrame);
  scene.events.on('combat-shield', paintWingShield);
  scene.events.on('paint-flock-flow', onFlockFlow);
  scene.events.on('combat-flourish', paintLeaderFlourish);
  scene.events.on('fx-streak', paintFxStreak);
  scene.events.on('combat-setpiece', onSetPiece);
  scene.events.on('combat-fx-choreo', onFxChoreo);
  if (scene.root?.active) refreshRelicHud();
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    auraInstalled.delete(scene);
    clearQuickBeltArmed(scene);
    if (scene.game?.canvas) delete scene.game.canvas.dataset.cursor;
    scene.events.off('battle-hud-rendered', onHud);
    scene.events.off('outcome-rendered', onOutcomeRendered);
    scene.events.off('relic-art-loaded', refreshRelicHud);
    scene.events.off('waymark-fired', onWaymarkFired);
    scene.events.off('supply-used-vfx', onSupplyUsedVfx);
    scene.events.off('waymark-claimed', onWaymarkClaimed);
    scene.events.off('combat-aura-number', onNum);
    scene.events.off('combat-aura-trigger', onTrig);
    scene.events.off('combat-aura-haptic', onHaptic);
    scene.events.off('combat-aura-paint', onPaint);
    scene.events.off('supply-drawer', onSupply);
    scene.events.off('paint-life-icon', paintLifeIcon);
    scene.events.off('paint-rarity-frame', paintRarityFrame);
    scene.events.off('combat-shield', paintWingShield);
    scene.events.off('paint-flock-flow', onFlockFlow);
    scene.events.off('combat-flourish', paintLeaderFlourish);
    scene.events.off('fx-streak', paintFxStreak);
    scene.events.off('combat-setpiece', onSetPiece);
    scene.events.off('combat-fx-choreo', onFxChoreo);
  });
}

function paintFxStreak(
  slash: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, color: number, mark: () => void,
) {
  const dx = x2 - x1, dy = y2 - y1, distance = Math.max(1, Math.hypot(dx, dy));
  const bow = Math.min(34, distance * 0.085) * (dx >= 0 ? -1 : 1);
  const cx = (x1 + x2) * 0.5 - (dy / distance) * bow, cy = (y1 + y2) * 0.5 + (dx / distance) * bow;
  for (let s = 0; s < 8; s += 1) {
    const u0 = s / 8, u1 = (s + 1) / 8, w = Math.sin(Math.PI * Math.pow(u1, 0.72));
    const qx = (u: number) => (1 - u) * (1 - u) * x1 + 2 * (1 - u) * u * cx + u * u * x2;
    const qy = (u: number) => (1 - u) * (1 - u) * y1 + 2 * (1 - u) * u * cy + u * u * y2;
    slash.lineStyle(1.2 + w * 5.2, color, 0.24 + w * 0.68).lineBetween(qx(u0), qy(u0), qx(u1), qy(u1));
    slash.lineStyle(0.6 + w * 1.8, 0xffffff, 0.2 + w * 0.52).lineBetween(qx(u0), qy(u0), qx(u1), qy(u1));
  }
  mark();
}

function paintCombatSetPiece(kind: string, g: Phaser.GameObjects.Graphics, p: Record<string, unknown>, mark: () => void, snap?: AuraSnapshot) {
  if (kind === 'boss') {
    const bx = p.bx as number, y = p.y as number, alpha = p.alpha as number, fs = p.fs as number;
    const glow = p.glow as Phaser.GameObjects.Graphics;
    glow.clear().fillStyle(0xff5a42, 0.18 * alpha * fs).fillEllipse(bx, y, 660, 110);
    g.clear().lineStyle(1.4, 0xffe1a3, 0.78 * alpha)
      .lineBetween(bx - 330, y, bx - 262, y).lineBetween(bx + 262, y, bx + 330, y);
    for (const [cx0, cy0, sx, sy] of [[bx - 250, y - 28, 1, 1], [bx + 250, y - 28, -1, 1], [bx - 250, y + 28, 1, -1], [bx + 250, y + 28, -1, -1]] as const) {
      g.lineBetween(cx0, cy0, cx0 + sx * 12, cy0).lineBetween(cx0, cy0, cx0, cy0 + sy * 10);
    }
    g.fillStyle(0xff8a6b, 0.9 * alpha).fillTriangle(bx, y - 39, bx + 6, y - 34, bx, y - 29).fillTriangle(bx, y - 39, bx - 6, y - 34, bx, y - 29);
  } else if (kind === 'ring') {
    const x = p.x as number, y = p.y as number, color = p.color as number, radius = p.radius as number;
    const k = p.k as number, t = p.t as number, count = p.count as number, fs = p.fs as number, fade = 1 - t;
    g.clear().lineStyle(3.2 * (1 - t * 0.4), color, 0.85 * fade).strokeEllipse(x, y, radius * 2 * k, radius * 1.45 * k);
    g.lineStyle(1.6, 0xffffff, 0.55 * fade * fs).strokeCircle(x, y, radius * 0.62 * k);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + i * 0.21, r = radius * (0.78 + (i % 3) * 0.18) * k;
      const tip = r + (14 - 8 * t), px = -Math.sin(a) * 2.6, py = Math.cos(a) * 2.6;
      const bx = x + Math.cos(a) * r, by = y + Math.sin(a) * r * 0.82;
      const tx = x + Math.cos(a) * tip, ty = y + Math.sin(a) * tip * 0.82;
      g.fillStyle(i % 2 ? color : 0xfff3d0, 0.92 * fade).fillTriangle(tx, ty, bx + px, by + py, bx - px, by - py);
    }
  } else if (kind === 'finishing') {
    const cx = p.cx as number, cy = p.cy as number, s = p.s as number, t = p.t as number, k = p.k as number;
    const a = k * (1 - t) * (t < 0.1 ? t / 0.1 : 1), sc = 1 + t * 0.85, arm = (95 * s) * (1 - t * 0.35);
    g.clear().fillStyle(0xffcf78, a * 0.42).fillCircle(cx, cy, 82 * s * sc);
    g.fillStyle(0xfff9e6, a * 0.88).fillCircle(cx, cy, 34 * s * (1 - t * 0.4));
    for (const ang of [-0.35, 1.22]) {
      const dx = Math.cos(ang) * arm, dy = Math.sin(ang) * arm, nx = -Math.sin(ang) * 4, ny = Math.cos(ang) * 4;
      g.fillStyle(0xfff9e6, a * 0.92).fillTriangle(cx + dx, cy + dy, cx + nx, cy + ny, cx - nx, cy - ny)
        .fillTriangle(cx - dx, cy - dy, cx + nx, cy + ny, cx - nx, cy - ny);
    }
  } else if (kind === 'victory') {
    const cx = p.cx as number, h = p.h as number, fade = p.fade as number;
    g.clear();
    for (const [off, bw, al] of [[-95, 85, 0.11], [0, 150, 0.2], [105, 95, 0.12]] as const) {
      const rx = cx + off;
      g.fillStyle(0xffe4a0, al * fade)
        .fillTriangle(rx - bw * 0.35, 0, rx + bw * 0.35, 0, rx - bw * 0.85, h)
        .fillTriangle(rx + bw * 0.35, 0, rx + bw * 0.15, h, rx - bw * 0.85, h);
    }
  } else if (kind === 'waymark') {
    const sx = p.sx as number, sy = p.sy as number, t = p.t as number, head = p.head as number, tail = p.tail as number;
    const curves = p.curves as Phaser.Curves.QuadraticBezier[];
    const fx = (p.fx as string[] | undefined) ?? [];
    const col = waymarkCometColor(fx);
    const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
    g.clear().setData('cometColor', col);
    if (t < 0.4) g.lineStyle(1.6, col, (1 - t / 0.4) * 0.76).strokeCircle(sx, sy, 8 + t * 44);
    for (const curve of curves) {
      for (let i = 0; i < 10; i += 1) {
        const u0 = tail + (head - tail) * (i / 10), u1 = tail + (head - tail) * ((i + 1) / 10);
        const p0 = curve.getPoint(u0), p1 = curve.getPoint(u1);
        g.lineStyle(1 + (i / 10) * 3.4, col, (0.22 + 0.66 * (i / 10)) * fade).lineBetween(p0.x, p0.y, p1.x, p1.y);
      }
      const hp = curve.getPoint(head);
      g.fillStyle(col, 0.38 * fade).fillCircle(hp.x, hp.y, 11);
      for (const a of [0, Math.PI / 2]) {
        const dx = Math.cos(a + t * 2) * 8.5, dy = Math.sin(a + t * 2) * 8.5;
        g.lineStyle(1.3, 0xfff8ea, 0.9 * fade).lineBetween(hp.x - dx, hp.y - dy, hp.x + dx, hp.y + dy);
      }
      g.fillStyle(0xffffff, 0.96 * fade).fillCircle(hp.x, hp.y, 3.8);
    }
  } else if (kind === 'enemy-cover') {
    const point = p.point as { x: number; y: number }, s = p.s as number, pulse = p.pulse as number, k = p.k as number;
    const enemyId = (p.id as string | undefined) ?? '';
    const ward = snap?.enemyWard.get(enemyId) ?? 'intact';
    g.setData('wardState', ward);
    const cx = point.x + 18 * s, cy = point.y - 52 * s, r = 96 * s;
    const shatter = ward === 'shatter', chip = ward === 'chip';
    const arcCol = shatter ? 0xffb35c : chip ? 0x9ef4ff : 0x7acbff;
    const rimCol = shatter ? 0xffe9be : 0xe8f9ff;
    for (let seg = -5; seg <= 5; seg++) {
      if (shatter && (seg === 0 || seg === -1)) continue;
      const a0 = Math.PI + seg * 0.064, a1 = a0 + 0.06, taper = 1 - Math.abs(seg) / 6;
      g.lineStyle((1.3 + 3.6 * taper) * s, arcCol, (shatter ? 0.34 + 0.34 * pulse : 0.2 + 0.28 * pulse) * taper * k);
      g.lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
      g.lineStyle((0.85 + 1.4 * taper) * s, rimCol, (0.28 + 0.34 * pulse) * taper * k);
      g.lineBetween(cx + 4 * s + Math.cos(a0) * (r - 6 * s), cy + Math.sin(a0) * (r - 6 * s), cx + 4 * s + Math.cos(a1) * (r - 6 * s), cy + Math.sin(a1) * (r - 6 * s));
    }
    const kx = cx - r - 2 * s, ky = cy, ks = 9.5 * s;
    const crest = [
      new Phaser.Math.Vector2(kx, ky - ks),
      new Phaser.Math.Vector2(kx + ks * 0.72, ky - ks * 0.52),
      new Phaser.Math.Vector2(kx + ks * 0.56, ky + ks * 0.28),
      new Phaser.Math.Vector2(kx, ky + ks),
      new Phaser.Math.Vector2(kx - ks * 0.56, ky + ks * 0.28),
      new Phaser.Math.Vector2(kx - ks * 0.72, ky - ks * 0.52),
    ];
    g.fillStyle(shatter ? 0x261207 : 0x0b2033, 0.8 * k).fillPoints(crest, true);
    g.lineStyle(1.4 * s, shatter ? 0xffc66d : chip ? 0xfff3d0 : 0xe8fcff, (0.76 + 0.2 * pulse) * k).strokePoints(crest, true);
    if (shatter) {
      g.lineStyle(1.6 * s, 0xff7a5c, 0.94 * k)
        .lineBetween(kx - ks * 0.52, ky - ks * 0.62, kx + ks * 0.14, ky - ks * 0.04)
        .lineBetween(kx + ks * 0.14, ky - ks * 0.04, kx - ks * 0.18, ky + ks * 0.18)
        .lineBetween(kx - ks * 0.18, ky + ks * 0.18, kx + ks * 0.5, ky + ks * 0.68);
    } else if (chip) {
      g.lineStyle(1.2 * s, 0xffe6a8, (0.5 + 0.35 * pulse) * k).strokeCircle(kx, ky, ks * 1.18);
    }
  } else if (kind === 'edge') {
    const w = p.w as number, h = p.h as number, color = p.color as number, a = p.a as number;
    if (p.webgl) {
      g.fillGradientStyle(color, color, color, color, a, a, 0, 0).fillRect(0, 0, w, 58);
      g.fillGradientStyle(color, color, color, color, 0, 0, a, a).fillRect(0, h - 58, w, 58);
      g.fillGradientStyle(color, color, color, color, a * 0.85, 0, a * 0.85, 0).fillRect(0, 0, 72, h);
      g.fillGradientStyle(color, color, color, color, 0, a * 0.85, 0, a * 0.85).fillRect(w - 72, 0, 72, h);
    } else g.lineStyle(10, color, a).strokeRect(5, 5, w - 10, h - 10);
  } else if (kind === 'defeat') {
    const w = p.w as number, h = p.h as number, a = p.a as number;
    if (p.webgl) {
      g.fillGradientStyle(0x03060c, 0x03060c, 0x03060c, 0x03060c, a, a, 0, 0).fillRect(0, 0, w, 130);
      g.fillGradientStyle(0x03060c, 0x03060c, 0x03060c, 0x03060c, 0, 0, a, a).fillRect(0, h - 130, w, 130);
      g.fillGradientStyle(0x03060c, 0x03060c, 0x03060c, 0x03060c, a * 0.85, 0, a * 0.85, 0).fillRect(0, 0, 160, h);
      g.fillGradientStyle(0x03060c, 0x03060c, 0x03060c, 0x03060c, 0, a * 0.85, 0, a * 0.85).fillRect(w - 160, 0, 160, h);
    } else g.fillStyle(0x03060c, a * 0.5).fillRect(0, 0, w, h);
  } else if (kind === 'feathers') {
    const objs = p.objs as Array<Phaser.GameObjects.Image | Phaser.GameObjects.Graphics>;
    const x = p.x as number, y = p.y as number, count = p.count as number, color = p.color as number;
    const spread = p.spread as number, down = p.down as boolean, hasTex = p.hasTex as boolean, k = p.k as number, t = p.t as number;
    objs.forEach((obj, i) => {
      if (!hasTex && !obj.getData('drawn')) {
        const pts = [[0, -10], [3.8, -4], [2.8, 4], [0, 10], [-2.2, 5], [-3.2, -3]].map(([px, py]) => new Phaser.Math.Vector2(px, py));
        (obj as Phaser.GameObjects.Graphics).clear().fillStyle(color, 0.94).fillPoints(pts, true).lineStyle(1.2, 0xfff6e5, 0.72).lineBetween(0, -9, 0, 10);
        obj.setData('drawn', true);
      }
      const a = count === 1 ? Math.PI / 2 : down ? Math.PI * (0.15 + 0.7 * i / (count - 1)) : (i / count) * Math.PI * 2 + 0.3;
      const v = spread * (0.6 + ((i * 37) % 10) / 25), spin = (i % 2 ? 1 : -1) * (68 + i * 9);
      const sway = Math.sin(t * 6.5 + i * 1.7) * 14 * t;
      const bank = hasTex ? 0.22 + 0.26 * Math.abs(Math.cos(t * 7.5 + i)) : 0.75 + 0.25 * Math.abs(Math.cos(t * 7.5 + i));
      obj.setPosition(x + Math.cos(a) * v * k + sway, y + Math.sin(a) * v * k + (count === 1 ? 58 * t : 32 * t * t))
        .setAngle(spin * k + Math.cos(t * 6.5 + i) * 18)
        .setScale(hasTex ? 0.48 : 1, bank)
        .setAlpha(1 - t * t);
    });
  }
  mark();
}

const FRAME_INK: Record<string, { line: string; bright: string; width: number; bracket: number }> = {
  common: { line: 'rgba(164,178,194,0.5)', bright: '#c5d0dc', width: 1, bracket: 0 },
  uncommon: { line: 'rgba(146,222,204,0.8)', bright: '#d6fff5', width: 1.25, bracket: 15 },
  rare: { line: '#f0c050', bright: '#ffe69a', width: 1.75, bracket: 21 },
  legendary: { line: '#f6cf6a', bright: '#fff3c9', width: 2.5, bracket: 27 },
};

function paintRarityFrame(ctx: CanvasRenderingContext2D, rarity: string, w: number, h: number, mark: () => void) {
  const ink = FRAME_INK[rarity] ?? FRAME_INK.common, inset = 5.5;
  const rPath = (x: number, y: number, rw: number, rh: number, r: number) => {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + rw, y, x + rw, y + rh, r); ctx.arcTo(x + rw, y + rh, x, y + rh, r);
    ctx.arcTo(x, y + rh, x, y, r); ctx.arcTo(x, y, x + rw, y, r); ctx.closePath();
  };
  const dia = (x: number, y: number, r: number) => {
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill();
  };
  ctx.lineJoin = 'round';
  const lip = (y0: number, y1: number, c0: string, c1: string, y: number, hh: number) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, c0); g.addColorStop(1, c1);
    ctx.fillStyle = g; rPath(inset, y, w - inset * 2, hh, 6); ctx.fill();
  };
  lip(inset, inset + 26, 'rgba(235,248,255,0.12)', 'rgba(235,248,255,0)', inset, 26);
  lip(h - inset - 30, h - inset, 'rgba(2,5,10,0)', 'rgba(2,5,10,0.34)', h - inset - 30, 30);
  let stroke: string | CanvasGradient = ink.line, bright: string | CanvasGradient = ink.bright;
  if (rarity === 'legendary') {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    for (const [stop, color] of [[0, '#ffe08a'], [0.3, '#ff9fb4'], [0.55, '#c9a2ff'], [0.8, '#8fe6ff'], [1, '#ffe08a']] as const) gradient.addColorStop(stop, color);
    stroke = gradient; bright = gradient;
  }
  ctx.strokeStyle = stroke; ctx.lineWidth = ink.width;
  rPath(inset, inset, w - inset * 2, h - inset * 2, 6); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,252,240,0.3)'; ctx.lineWidth = 0.85;
  ctx.beginPath(); ctx.moveTo(inset + 8, inset + 1.2); ctx.lineTo(w - inset - 8, inset + 1.2); ctx.stroke();
  if (rarity === 'legendary' || rarity === 'rare') {
    ctx.globalAlpha = rarity === 'legendary' ? 0.55 : 0.28; ctx.strokeStyle = stroke; ctx.lineWidth = 0.9;
    rPath(inset + 3.5, inset + 3.5, w - inset * 2 - 7, h - inset * 2 - 7, 4); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const b = ink.bracket || 9, e = ink.bracket ? 3.5 : 5.5;
  ctx.strokeStyle = bright; ctx.fillStyle = bright; ctx.lineCap = 'round';
  ctx.lineWidth = !ink.bracket ? 1.4 : rarity === 'uncommon' ? 2.5 : 3;
  for (const [x, y, sx, sy] of [[e, e, 1, 1], [w - e, e, -1, 1], [e, h - e, 1, -1], [w - e, h - e, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x, y + sy * b); ctx.lineTo(x, y + sy * 4.5); ctx.quadraticCurveTo(x, y, x + sx * 4.5, y); ctx.lineTo(x + sx * b, y); ctx.stroke();
    if (ink.bracket && rarity !== 'uncommon') dia(x + sx * 9.5, y + sy * 9.5, rarity === 'legendary' ? 4 : 3.2);
  }
  if (ink.bracket && rarity !== 'uncommon') { dia(inset, h / 2, 3.6); dia(w - inset, h / 2, 3.6); }
  if (rarity === 'legendary') {
    dia(w / 2, inset, 4.6); dia(w / 2 - 11, inset, 2.6); dia(w / 2 + 11, inset, 2.6);
    dia(w / 2, h - inset, 4.2);
  }
  mark();
}

function paintLifeIcon(ctx: CanvasRenderingContext2D, icon: string, r: number, hex: string, mark: () => void) {
  ctx.save();
  ctx.strokeStyle = hex;
  ctx.fillStyle = hex;
  ctx.lineWidth = Math.max(1.45, r * 0.23);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (icon === 'cover' || icon === 'defend' || icon === 'guard') {
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.84);
    ctx.quadraticCurveTo(r * 0.82, -r * 0.64, r * 0.72, r * 0.06);
    ctx.quadraticCurveTo(r * 0.48, r * 0.68, 0, r * 0.9);
    ctx.quadraticCurveTo(-r * 0.48, r * 0.68, -r * 0.72, r * 0.06);
    ctx.quadraticCurveTo(-r * 0.82, -r * 0.64, 0, -r * 0.84);
    ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    ctx.strokeStyle = '#eefaff'; ctx.lineWidth *= 0.65;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.54); ctx.lineTo(0, r * 0.56); ctx.stroke();
  } else if (icon === 'attack') {
    for (const o of [-0.46, 0, 0.46]) {
      ctx.beginPath();
      ctx.moveTo((-0.55 + o * 0.35) * r, (-0.65 + o * 0.25) * r);
      ctx.quadraticCurveTo((0.1 + o * 0.3) * r, (-0.1 + o * 0.2) * r, (0.55 + o * 0.3) * r, (0.62 + o * 0.2) * r);
      ctx.stroke();
    }
  } else if (icon === 'winded') {
    for (const [y0, dir] of [[-0.28, 1], [0.32, -1]] as const) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, y0 * r);
      ctx.bezierCurveTo(-r * 0.15, (y0 - 0.36 * dir) * r, r * 0.55, (y0 - 0.34 * dir) * r, r * 0.52, (y0 + 0.08 * dir) * r);
      ctx.arc(r * 0.26, (y0 + 0.08 * dir) * r, r * 0.22, 0, Math.PI * 1.35 * dir, dir < 0);
      ctx.stroke();
    }
  } else if (icon === 'ruffled') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.64, -r * 0.62);
    ctx.lineTo(r * 0.22, -r * 0.14);
    ctx.lineTo(-r * 0.22, r * 0.16);
    ctx.lineTo(r * 0.64, r * 0.64);
    ctx.stroke();
  } else if (icon === 'openSky') {
    ctx.beginPath();
    ctx.arc(0, r * 0.2, r * 0.78, Math.PI * 1.14, Math.PI * 1.86);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, r * 0.48); ctx.lineTo(0, -r * 0.1); ctx.lineTo(r * 0.48, r * 0.48);
    ctx.stroke();
  } else if (icon === 'resonance') {
    ctx.beginPath();
    ctx.moveTo(r * 0.18, -r * 0.84);
    ctx.lineTo(-r * 0.46, r * 0.04);
    ctx.lineTo(r * 0.06, r * 0.04);
    ctx.lineTo(-r * 0.18, r * 0.84);
    ctx.lineTo(r * 0.48, -r * 0.06);
    ctx.lineTo(-r * 0.04, -r * 0.06);
    ctx.closePath();
    ctx.globalAlpha = 0.32; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
  } else if (icon === 'molt') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, r * 0.66);
    ctx.quadraticCurveTo(-r * 0.62, -r * 0.35, r * 0.58, -r * 0.68);
    ctx.quadraticCurveTo(r * 0.35, r * 0.38, -r * 0.56, r * 0.66);
    ctx.globalAlpha = 0.28; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.64, r * 0.72); ctx.quadraticCurveTo(-r * 0.06, -r * 0.04, r * 0.54, -r * 0.64); ctx.stroke();
  } else if (icon === 'fouled') {
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.82);
    ctx.bezierCurveTo(r * 0.68, -r * 0.06, r * 0.64, r * 0.78, 0, r * 0.82);
    ctx.bezierCurveTo(-r * 0.64, r * 0.78, -r * 0.68, -r * 0.06, 0, -r * 0.82);
    ctx.globalAlpha = 0.3; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
  } else if (icon === 'buff' || icon === 'debuff') {
    const d = icon === 'buff' ? -1 : 1;
    for (const o of [-0.26, 0.28]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.54, (o - d * 0.24) * r);
      ctx.lineTo(0, (o + d * 0.26) * r);
      ctx.lineTo(r * 0.54, (o - d * 0.24) * r);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.arc(0, -r * 0.22, r * 0.38, Math.PI * 0.88, Math.PI * 0.15, false);
    ctx.quadraticCurveTo(0, r * 0.08, 0, r * 0.26);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, r * 0.62, r * 0.13, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  mark();
}

function paintFlockFlow(
  g: Phaser.GameObjects.Graphics,
  flow: number,
  flowMax: number,
  flowPreview: number,
  accent: number,
  mark: () => void,
  risk: FlowCrownRiskState = 'calm',
) {
  const cx = 230, yCrown = 169, surging = flowMax > 0 && flow >= flowMax;
  const fracture = risk === 'fracture', locked = risk === 'locked';
  const span = Math.max(54, ((flowMax - 1) / 2) * 18 + 14);
  g.clear().setData('flowRisk', risk);
  g.fillStyle(0x040b14, 0.52).fillEllipse(244, 171, 314, 25);
  if (surging) g.fillStyle(fracture ? 0xff6f5f : 0x3ad6f0, 0.16).fillEllipse(cx, 170, span * 2.2, 20);
  const railMain = fracture ? 0xff856e : locked ? 0xf5d38a : surging ? 0x8df4ff : 0xd8bc77;
  const railSub = fracture ? 0xffb89e : locked ? 0xffe9b5 : 0x76d6ec;
  const segs = 14;
  for (let s = 0; s < segs; s += 1) {
    const u0 = s / segs - 0.5, u1 = (s + 1) / segs - 0.5;
    const w = Math.sin((Math.PI * (s + 0.5)) / segs);
    const x0 = cx + u0 * span * 2, y0 = yCrown + 1 + u0 * u0 * 18;
    const x1 = cx + u1 * span * 2, y1 = yCrown + 1 + u1 * u1 * 18;
    g.lineStyle(1 + w * 0.9, railMain, 0.38 + w * 0.38).lineBetween(x0, y0, x1, y1);
    g.lineStyle(0.8, railSub, 0.2 + w * 0.22).lineBetween(x0, y0 - 2, x1, y1 - 2);
  }
  for (const side of [-1, 1] as const) {
    const fx = cx + side * (span + 2), fy = yCrown + 5.5;
    g.fillStyle(railMain, 0.84)
      .fillTriangle(fx + side * 9, fy + 1.4, fx, fy - 2, fx + side * 1.5, fy + 2.2);
  }
  for (let i = 0; i < flowMax; i += 1) {
    const u = i - (flowMax - 1) / 2;
    const px = cx + u * 18, py = yCrown - 0.5 + u * u * 1.1;
    const filled = i < flow, preview = !filled && i < flowPreview;
    const rx = filled ? 5.6 : preview ? 5.3 : 4.6, ry = filled ? 7.2 : preview ? 6.6 : 5.8;
    const outer = [
      new Phaser.Math.Vector2(px, py - ry), new Phaser.Math.Vector2(px + rx, py),
      new Phaser.Math.Vector2(px, py + ry), new Phaser.Math.Vector2(px - rx, py),
    ];
    if (filled || preview) {
      g.fillStyle(filled ? (fracture ? 0xff6f5f : 0x4ae0f8) : 0xf2c97d, 0.24).fillCircle(px, py, 8.6);
    }
    g.fillStyle(filled ? (fracture ? 0xc95248 : 0x22b8d6) : preview ? 0xdba84c : 0x091420, filled ? 0.94 : preview ? 0.88 : 0.84).fillPoints(outer, true);
    if (filled || preview) {
      const inner = [
        new Phaser.Math.Vector2(px, py - ry * 0.56), new Phaser.Math.Vector2(px + rx * 0.54, py),
        new Phaser.Math.Vector2(px, py + ry * 0.56), new Phaser.Math.Vector2(px - rx * 0.54, py),
      ];
      g.fillStyle(filled ? (fracture ? 0xffc8b8 : 0x9ef8ff) : 0xfff0be, 0.88).fillPoints(inner, true);
      g.fillStyle(0xffffff, 0.92).fillCircle(px, py - 0.6, 1.4);
      const dir = u >= 0 ? 1 : -1;
      g.fillStyle(filled ? (fracture ? 0xffb39e : 0xffe6a8) : 0xfff3d0, 0.78)
        .fillTriangle(px + dir * (rx - 1), py - 1.2, px + dir * (rx + 4.8), py - 3.6, px + dir * rx, py + 1.8);
    }
    g.lineStyle(filled ? 1.5 : 1.2, filled ? (fracture ? 0xffdfcf : locked ? 0xffe7a3 : 0xe8fcff) : preview ? 0xfff3d0 : accent, filled ? 0.95 : preview ? 0.92 : 0.48).strokePoints(outer, true);
    if (filled && fracture) {
      g.lineStyle(1.35, 0x2b0706, 0.9).lineBetween(px - rx * 0.58, py - ry * 0.36, px + rx * 0.58, py + ry * 0.36);
      g.lineStyle(0.95, 0xfff0dc, 0.88).lineBetween(px - rx * 0.52, py - ry * 0.44, px + rx * 0.52, py + ry * 0.28);
    } else if (filled && locked) {
      g.lineStyle(1.25, 0xf5d38a, 0.88)
        .lineBetween(px - rx * 0.82, py - ry * 0.62, px, py - ry * 1.24)
        .lineBetween(px, py - ry * 1.24, px + rx * 0.82, py - ry * 0.62);
    }
  }
  g.setData('auraPainted', true);
  mark();
}

function paintWingShield(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  pulse: number,
  built: number,
  mark: () => void,
  state: 'incoming' | 'shield' = 'shield',
) {
  const cx = x + 16, cy = y - 88, r = 108, span = 0.56 * built;
  if (span <= 0.01) { mark(); return; }
  const kx = cx + r + 3, ky = cy, ks = 12 * built;
  if (state === 'incoming') {
    const segs = 14;
    for (let s = 0; s < segs; s += 1) {
      if (s === 6 || s === 7) continue;
      const u0 = s / segs, u1 = (s + 1) / segs, w = Math.sin((Math.PI * (s + 0.5)) / segs);
      const a0 = -span + u0 * span * 2, a1 = -span + u1 * span * 2;
      g.lineStyle(8 * w, 0xff5247, (0.14 + 0.1 * pulse) * w * built)
        .lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 1.08, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 1.08);
      g.lineStyle(0.9 + 1.6 * w, 0xffb4a2, (0.52 + 0.34 * pulse) * w * built)
        .lineBetween(cx + Math.cos(a0) * (r + 3), cy + Math.sin(a0) * (r + 3) * 1.08, cx + Math.cos(a1) * (r + 3), cy + Math.sin(a1) * (r + 3) * 1.08);
    }
    const bSpan = 0.38 * built;
    for (let s = 0; s < 8; s += 1) {
      if (s === 3 || s === 4) continue;
      const a0 = -bSpan + (s / 8) * bSpan * 2, a1 = -bSpan + ((s + 1) / 8) * bSpan * 2;
      g.lineStyle(1.2, 0xff9d4d, (0.42 + 0.2 * pulse) * built)
        .lineBetween(cx + Math.cos(a0) * (r - 6), cy + Math.sin(a0) * (r - 6) * 1.08, cx + Math.cos(a1) * (r - 6), cy + Math.sin(a1) * (r - 6) * 1.08);
    }
    for (const side of [-1, 1] as const) {
      const rx = cx + Math.cos(side * bSpan) * (r - 6), ry = cy + Math.sin(side * bSpan) * (r - 6) * 1.08;
      g.fillStyle(0xffcf7a, 0.78 * built).fillCircle(rx, ry, 2);
    }
    const ix = kx - pulse * 2.2 * built;
    const plate = [
      new Phaser.Math.Vector2(ix, ky - ks * 1.05),
      new Phaser.Math.Vector2(ix + ks * 0.92, ky),
      new Phaser.Math.Vector2(ix, ky + ks * 1.05),
      new Phaser.Math.Vector2(ix - ks * 1.05, ky),
    ];
    g.fillStyle(0x26080c, 0.78 * built).fillPoints(plate, true);
    g.lineStyle(1.4, 0xff6f5f, (0.72 + 0.22 * pulse) * built).strokePoints(plate, true);
    for (const off of [-0.38, 0, 0.38] as const) {
      const x0 = ix + (0.46 + off * 0.26) * ks, y0 = ky + (-0.54 + off * 0.34) * ks;
      const x1 = ix + (-0.42 + off * 0.26) * ks, y1 = ky + (0.46 + off * 0.34) * ks;
      g.lineStyle(2.6, 0xff5a4e, (0.55 + 0.25 * pulse) * built).lineBetween(x0, y0, x1, y1);
      g.lineStyle(1.35, 0xfff0dc, (0.86 + 0.14 * pulse) * built).lineBetween(x0, y0, x1, y1);
    }
    g.lineStyle(1.6, 0xffcf7a, (0.82 + 0.18 * pulse) * built)
      .lineBetween(ix - ks * 0.52, ky - ks * 0.42, ix - ks * 0.96, ky)
      .lineBetween(ix - ks * 0.96, ky, ix - ks * 0.52, ky + ks * 0.42);
    mark();
    return;
  }
  const segs = 14;
  for (let s = 0; s < segs; s += 1) {
    const u0 = s / segs, u1 = (s + 1) / segs, w = Math.sin((Math.PI * (s + 0.5)) / segs);
    const a0 = -span + u0 * span * 2, a1 = -span + u1 * span * 2;
    g.lineStyle(8.5 * w, 0x6fd4ff, (0.12 + 0.08 * pulse) * w * built)
      .lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 1.08, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 1.08);
    g.lineStyle(0.8 + 1.6 * w, 0xe6fbff, (0.48 + 0.34 * pulse) * w * built)
      .lineBetween(cx + Math.cos(a0) * (r + 3), cy + Math.sin(a0) * (r + 3) * 1.08, cx + Math.cos(a1) * (r + 3), cy + Math.sin(a1) * (r + 3) * 1.08);
  }
  const bSpan = 0.38 * built;
  for (let s = 0; s < 8; s += 1) {
    const a0 = -bSpan + (s / 8) * bSpan * 2, a1 = -bSpan + ((s + 1) / 8) * bSpan * 2;
    g.lineStyle(1.1, 0xf2c97d, (0.36 + 0.16 * pulse) * built)
      .lineBetween(cx + Math.cos(a0) * (r - 6), cy + Math.sin(a0) * (r - 6) * 1.08, cx + Math.cos(a1) * (r - 6), cy + Math.sin(a1) * (r - 6) * 1.08);
  }
  for (const side of [-1, 1] as const) {
    const rx = cx + Math.cos(side * bSpan) * (r - 6), ry = cy + Math.sin(side * bSpan) * (r - 6) * 1.08;
    g.fillStyle(0xffe6a8, 0.72 * built).fillCircle(rx, ry, 2);
  }
  const shield = [
    new Phaser.Math.Vector2(kx, ky - ks),
    new Phaser.Math.Vector2(kx + ks * 0.76, ky - ks * 0.56),
    new Phaser.Math.Vector2(kx + ks * 0.6, ky + ks * 0.28),
    new Phaser.Math.Vector2(kx, ky + ks * 1.06),
    new Phaser.Math.Vector2(kx - ks * 0.6, ky + ks * 0.28),
    new Phaser.Math.Vector2(kx - ks * 0.76, ky - ks * 0.56),
  ];
  g.fillStyle(0x0b2033, 0.78 * built).fillPoints(shield, true);
  g.fillStyle(0x8df4ff, (0.28 + 0.16 * pulse) * built).fillTriangle(kx, ky - ks * 0.76, kx + ks * 0.5, ky - ks * 0.32, kx, ky + ks * 0.76);
  g.lineStyle(1.65, 0xe8fcff, (0.82 + 0.18 * pulse) * built).strokePoints(shield, true);
  g.lineStyle(1.15, 0xf2c97d, 0.78 * built).lineBetween(kx, ky - ks * 0.65, kx, ky + ks * 0.72);
  mark();
}

function paintLeaderFlourish(
  g: Phaser.GameObjects.Graphics, kind: string, color: number, cx: number, cy: number, py: number, t: number, k: number, mark: () => void,
) {
  const fade = 1 - t;
  if (kind === 'spiral') {
    for (let arm = 0; arm < 3; arm += 1) {
      const base = (arm / 3) * Math.PI * 2 + k * 4.2;
      for (let s = 0; s < 14; s += 1) {
        const u0 = s / 14, u1 = (s + 1) / 14;
        const r0 = (18 + 96 * u0) * k, r1 = (18 + 96 * u1) * k;
        const a0 = base + u0 * 2.6, a1 = base + u1 * 2.6;
        g.lineStyle(1 + u1 * 3.6, color, fade * (0.25 + u1 * 0.65))
          .lineBetween(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0 * 0.78, cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1 * 0.78);
      }
      const ha = base + 2.6, hr = 114 * k;
      g.fillStyle(0xffffff, 0.9 * fade).fillCircle(cx + Math.cos(ha) * hr, cy + Math.sin(ha) * hr * 0.78, 3.2);
    }
  } else if (kind === 'arc') {
    for (const off of [-48, 0, 48]) {
      let lx = cx + off * 0.5, ly = cy - 92;
      for (let s = 1; s <= 6; s += 1) {
        const u = s / 6, nx = cx + off + ((s % 2 ? 1 : -1) * (18 - s * 2)) * (1 - Math.abs(u - 0.5)), ny = cy - 92 + (py - 14 - (cy - 92)) * u * k;
        g.lineStyle(5.2, color, 0.34 * fade).lineBetween(lx, ly, nx, ny);
        g.lineStyle(1.8, 0xf2fbff, 0.92 * fade).lineBetween(lx, ly, nx, ny);
        lx = nx; ly = ny;
      }
      g.lineStyle(1.8, color, 0.65 * fade).strokeEllipse(lx, ly, 36 * k, 11 * k);
    }
  } else if (kind === 'slash') {
    for (let b = -1; b <= 1; b += 1) {
      const r = (74 + b * 22) * (0.55 + 0.55 * k), tilt = -0.65 + b * 0.32 + k * 0.45;
      for (let s = 0; s < 12; s += 1) {
        const u0 = s / 12, u1 = (s + 1) / 12, w = Math.sin(Math.PI * u1);
        const a0 = tilt - 0.85 + u0 * 1.7, a1 = tilt - 0.85 + u1 * 1.7;
        g.lineStyle(1 + w * 7, color, 0.72 * fade * w)
          .lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
        g.lineStyle(0.8 + w * 2.2, 0xffffff, 0.88 * fade * w)
          .lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
      }
    }
  } else if (kind === 'ripple') {
    for (let i = 0; i < 3; i += 1) {
      const rk = Math.max(0, k - i * 0.14) / (1 - i * 0.14);
      if (rk <= 0) continue;
      g.lineStyle(3 - i * 0.6, color, 0.78 * fade * (1 - i * 0.2)).strokeEllipse(cx, py - 12, 210 * rk, 58 * rk);
      g.lineStyle(1.2, 0xe8fbff, 0.55 * fade).strokeEllipse(cx, py - 12, 192 * rk, 50 * rk);
    }
    for (let d = 0; d < 8; d += 1) {
      const a = (d / 8) * Math.PI * 2 + 0.4, rx = cx + Math.cos(a) * 76 * k, ry = py - 16 - k * (42 + (d % 3) * 18);
      g.fillStyle(0xdff8ff, 0.85 * fade).fillCircle(rx, ry, 2.8 * (1 - t * 0.4));
    }
  } else {
    const r = (58 + 52 * k);
    for (const [sc, lw, col, al] of [[1, 3.2, color, 0.82], [0.76, 1.5, 0xfff1c9, 0.7], [1.22, 1.4, color, 0.36]] as const) {
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2 + k * 0.22;
        return new Phaser.Math.Vector2(cx + Math.cos(a) * r * sc, cy + Math.sin(a) * r * sc * 0.88);
      });
      g.lineStyle(lw, col, al * fade).strokePoints(pts, true);
      if (sc === 1) pts.forEach(pt => g.fillStyle(0xffe1a3, 0.88 * fade).fillCircle(pt.x, pt.y, 2.6));
    }
  }
  mark();
}

export type AuraHost = Phaser.Scene & Partial<Pick<BattleScene,
  | 'flock'
  | 'root'
  | 'backdropLayer'
  | 'handLayer'
  | 'mode'
  | 'energy'
  | 'spark'
  | 'turn'
  | 'cardsPlayedThisTurn'
  | 'enemies'
  | 'selectedEnemyId'
  | 'selectedInstanceId'
  | 'hand'
  | 'handCardRects'
  | 'discardChoice'
  | 'returnChoice'
  | 'cardObjects'
  | 'activeCardContract'
  | 'effectiveCost'
  | 'drawPilePos'
  | 'discardPilePos'
  | 'combatAnimationPending'
  | 'combatIntroActive'
  | 'combatCardDetail'
  | 'inspectOverlay'
  | 'waymarkChoices'
  | 'routeMarks'
  | 'controllerChoiceIndex'
  | 'waymarkDrawerOpen'
  | 'supplyDrawerOpen'
  | 'pauseOverlayOpen'
  | 'runSupplies'
  | 'playedSuitsThisTurn'
  | 'flightCombat'
  | 'flyway'
  | 'runLeaderId'
  | 'simulateCardOutcome'
  | 'checkCardCondition'
  | 'flockStats'
  | 'keystoneActive'
  | 'incomingFlockDamagePreview'
>>;

const lastHoveredCard = new WeakMap<Phaser.Scene, string>();

const DISTRICT_TINTS = [0x111b26, 0x20160d, 0x0e1e26, 0x201a0f] as const;
export function districtEnemyTint(scene: Phaser.Scene): number {
  const idx = (scene as unknown as { runState?: { mapIndex?: number } }).runState?.mapIndex ?? 0;
  return DISTRICT_TINTS[idx] ?? 0x111822;
}

export function dressNumberMotion(scene: Phaser.Scene, group: Phaser.GameObjects.Container, plate: Phaser.GameObjects.Rectangle, kind: string, reducedMotion: boolean) {
  const accent = kind === 'damage' ? 0xf2b556 : kind === 'heal' ? 0x6ee7a8 : 0x7ce8ff;
  plate.setStrokeStyle(1.25, accent, 0.68);
  const pip = scene.add.rectangle(-plate.width / 2 + 4, 0, 3, 24, accent, 0.92);
  group.addAt(pip, 1);
  if (reducedMotion) return;
  const born = scene.time.now, g = group as Phaser.GameObjects.Container & Record<string, unknown>;
  for (const m of ['renderWebGLStep', 'renderCanvas'] as const) {
    const base = g[m] as ((...args: unknown[]) => unknown) | undefined;
    if (typeof base !== 'function') continue;
    g[m] = function (this: unknown, ...args: unknown[]) {
      const dt = scene.time.now - born, dy = dt < 220 ? (1 - dt / 220) ** 2 * 10 : 0;
      if (!dy) return base.apply(this, args);
      const oy = group.y; group.y = oy + dy;
      try { return base.apply(this, args); } finally { group.y = oy; }
    };
  }
}

export function dressTriggerGlint(scene: Phaser.Scene, card: Phaser.GameObjects.Container, reducedMotion: boolean) {
  card.add(scene.add.rectangle(0, -25.5, 492, 1, 0xffffff, 0.12));
  if (reducedMotion) return;
  const glint = scene.add.rectangle(-247, -18, 4, 16, 0xffffff, 0.82).setBlendMode(Phaser.BlendModes.ADD);
  card.add(glint);
  scene.tweens.add({ targets: glint, y: 18, alpha: 0, duration: 280, ease: 'Cubic.easeOut', onComplete: () => glint.destroy() });
  card.once(Phaser.GameObjects.Events.DESTROY, () => scene.tweens.killTweensOf(glint));
}

export function burstCoverShatter(
  scene: Phaser.Scene,
  top: Phaser.GameObjects.Container,
  x: number,
  y: number,
  isFlock: boolean,
  lean: boolean,
  still: boolean,
) {
  pulseHaptic(scene, 'coverBreak');
  birdAudio.play('cover.break', { pan: isFlock ? -0.24 : 0.24 });
  if (lean || still || !top.active) return;
  const g = scene.add.graphics().setName('combat-cover-shatter').setBlendMode(Phaser.BlendModes.ADD);
  top.add(g);
  const state = { t: 0 };
  scene.tweens.add({
    targets: state, t: 1, duration: 360, ease: 'Cubic.easeOut',
    onUpdate: () => {
      if (!g.active) return;
      g.clear();
      const u = state.t, fade = 1 - u;
      g.lineStyle(2.5 * fade, 0xc6ecff, 0.72 * fade).strokeCircle(x, y, 22 + u * 72);
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * Math.PI * 2 + 0.35 + u * (i % 2 ? 0.6 : -0.6);
        const r = 16 + u * (54 + (i % 3) * 18);
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.8 + u * u * 24;
        const s = 8 - u * 4;
        g.fillStyle(i % 2 ? 0xdff6ff : 0x7ab8d6, 0.82 * fade);
        g.fillTriangle(px, py - s, px + s * 0.8, py + s * 0.6, px - s * 0.8, py + s * 0.6);
      }
    },
    onComplete: () => g.destroy(),
  });
}

export function burstEnemyDissolve(
  scene: Phaser.Scene,
  top: Phaser.GameObjects.Container,
  x: number,
  y: number,
  s: number,
  lean: boolean,
  still: boolean,
) {
  if (lean || still || !top.active) return;
  const g = scene.add.graphics().setName('combat-enemy-dissolve');
  top.add(g);
  const state = { t: 0 };
  scene.tweens.add({
    targets: state, t: 1, duration: 360, ease: 'Cubic.easeOut',
    onUpdate: () => {
      if (!g.active) return;
      g.clear();
      const u = state.t, fade = 1 - u;
      g.fillStyle(0x0b1520, 0.36 * fade).fillEllipse(x, y - 34 * s - u * 18, 92 * s * (1 - u * 0.25), 118 * s * (1 + u * 0.14));
      for (let i = 0; i < 9; i += 1) {
        const a = -Math.PI * 0.88 + (i / 8) * Math.PI * 0.76 + (i % 2 ? 0.14 : -0.14);
        const r = (18 + u * (68 + (i % 3) * 22)) * s;
        const fx = x + Math.cos(a) * r, fy = y - 36 * s + Math.sin(a) * r * 0.75 - u * 26;
        const fa = a + u * (i % 2 ? 1.1 : -1.1), len = (9 - u * 3) * s;
        const tx = Math.cos(fa) * len, ty = Math.sin(fa) * len, nx = -Math.sin(fa) * 2.8 * s, ny = Math.cos(fa) * 2.8 * s;
        g.fillStyle(i % 3 === 0 ? 0xd8e0ea : 0x5c7285, 0.86 * fade)
          .fillTriangle(fx + tx, fy + ty, fx - tx * 0.4 + nx, fy - ty * 0.4 + ny, fx - tx * 0.4 - nx, fy - ty * 0.4 - ny);
        g.lineStyle(1, 0xf2f7fb, 0.55 * fade).lineBetween(fx - tx * 0.65, fy - ty * 0.65, fx + tx * 0.85, fy + ty * 0.85);
      }
    },
    onComplete: () => g.destroy(),
  });
}

interface AuraSnapshot {
  sig: string;
  incoming?: { total: number; blocked: number; hpLoss: number; afterHp: number };
  flowRisk: FlowCrownRiskState;
  roostSeal: RoostSealState;
  sky: ReturnType<typeof skyCanopyState>;
  call: { charge: number; goal: number; ready: boolean; called: boolean; color: number };
  enemyWard: Map<string, EnemyWardState>;
  lethalTargets: Set<string>;
  phaseBreakTargets: Set<string>;
  enemyExtras: Map<string, ReturnType<typeof enemyIntentExtras>>;
  cardConditions: Map<string, CardConditionState>;
  cardSnags: Map<string, SnagWireState>;
  suits: ReturnType<typeof suitConstellationState>;
  regenActive: boolean;
  supplyLifeline: boolean;
  bossPhaseTwo: boolean;
  surging: boolean;
  critical: boolean;
}

const SUIT_HEX: Record<SuitKey, number> = {
  plumes: 0xffcf6b,
  quills: 0xc9a6ff,
  basins: 0x6fd0e6,
  nests: 0x8fd6a0,
};

const LEADER_CALL_COLOR: Record<string, number> = {
  fledgling: 0xf2c97d,
  spark_caller: 0x8df4ff,
  talon: 0xc9a6ff,
  tidewarden: 0x6fd0e6,
  roostkeeper: 0x8fd6a0,
};

function emptyAuraSnapshot(): AuraSnapshot {
  return {
    sig: '',
    flowRisk: 'calm',
    roostSeal: 'safe',
    sky: { canopy: 'none', overextendWarn: false },
    call: { charge: 0, goal: 3, ready: false, called: false, color: 0xf2c97d },
    enemyWard: new Map(),
    lethalTargets: new Set(),
    phaseBreakTargets: new Set(),
    enemyExtras: new Map(),
    cardConditions: new Map(),
    cardSnags: new Map(),
    suits: { lit: [], complete: false },
    regenActive: false,
    supplyLifeline: false,
    bossPhaseTwo: false,
    surging: false,
    critical: false,
  };
}

function refreshAuraSnapshot(
  scene: BattleScene,
  stage: ReturnType<typeof battleActors> | undefined,
  prev: AuraSnapshot,
): AuraSnapshot {
  const flock = scene.flock;
  if (!flock || scene.mode !== 'battle') return emptyAuraSnapshot();
  const dragId = scene.cardObjects?.dragging;
  const hovId = stage?.hand.hovered;
  const activeCardId = !scene.discardChoice && !scene.returnChoice ? (dragId ?? scene.selectedInstanceId ?? hovId ?? '') : '';
  const activeTargetId = dragId && scene.cardObjects?.dragTarget?.kind === 'enemy'
    ? scene.cardObjects.dragTarget.id
    : scene.selectedEnemyId;
  const sig = [
    scene.mode, scene.combatIntroActive ? 1 : 0, scene.combatAnimationPending ? 1 : 0,
    scene.turn, scene.cardsPlayedThisTurn, scene.energy, scene.spark,
    flock.hp, flock.maxHp, flock.block, flock.weak, flock.frail, flock.fouled,
    flock.exposed ? 1 : 0, flock.openSkyGuard, flock.molt ? 1 : 0, flock.flow,
    activeCardId, activeTargetId,
    scene.flightCombat.charge, scene.flightCombat.called ? 1 : 0,
    [...scene.playedSuitsThisTurn].join(','), scene.runSupplies.length,
    scene.hand.map(c => c.instanceId).join(','),
    scene.enemies.map(e => `${e.hp},${e.block},${e.weak},${e.phase},${e.intentIndex},${e.nextAttackBonus}`).join(';'),
  ].join('|');
  if (sig === prev.sig) return prev;

  const live = !scene.combatIntroActive && !scene.combatAnimationPending;
  const incoming = live ? scene.incomingFlockDamagePreview() : undefined;
  const flowRisk = flowCrownRiskState(flock.flow, incoming);
  const roostSeal = roostSealState(incoming);
  const activeCard = activeCardId ? scene.hand.find(c => c.instanceId === activeCardId) : undefined;
  const activePlayable = Boolean(activeCard && scene.effectiveCost(activeCard) <= scene.energy && !isSnagCard(activeCard));
  const overextThreshold = scene.flyway.condition === 'scaffold' ? 3 : OVEREXTENSION_CARD_THRESHOLD;
  const sky = skyCanopyState(flock.exposed, flock.openSkyGuard, scene.cardsPlayedThisTurn, overextThreshold, activePlayable);

  const leaderId = scene.runLeaderId ?? 'fledgling';
  const callDef = resolvedLeaderCall(leaderId, scene.flyway);
  const callGoal = Math.max(1, callDef.goal);
  const callCharge = Math.min(callGoal, scene.flightCombat.charge);
  const callCalled = Boolean(scene.flightCombat.called);
  const call = {
    charge: callCharge,
    goal: callGoal,
    ready: !callCalled && callCharge >= callGoal,
    called: callCalled,
    color: LEADER_CALL_COLOR[leaderId] ?? 0xf2c97d,
  };

  const enemyWard = new Map<string, EnemyWardState>();
  const lethalTargets = new Set<string>();
  const phaseBreakTargets = new Set<string>();
  const enemyExtras = new Map<string, ReturnType<typeof enemyIntentExtras>>();

  const activeOutcome = live && activeCard && activePlayable ? scene.simulateCardOutcome(activeCard, activeTargetId) : undefined;
  const activeScope = activeOutcome?.contract.target;
  for (const enemy of scene.enemies) {
    if (enemy.hp <= 0) continue;
    enemyExtras.set(enemy.id, enemyIntentExtras(currentMove(enemy).effects, enemy.nextAttackBonus));
    const targeted = activeOutcome && (activeScope === 'allEnemies' || (activeScope === 'enemy' && enemy.id === activeTargetId));
    const es = targeted ? activeOutcome.enemyStates.find(s => s.id === enemy.id) : undefined;
    enemyWard.set(enemy.id, enemyWardState(enemy.block, es?.blockAfter));
    if (es) {
      const cues = targetPreviewCues(es, activeOutcome?.bossPhaseBreak?.enemyId, enemy.id);
      if (cues.lethal) lethalTargets.add(enemy.id);
      if (cues.phaseBreak) phaseBreakTargets.add(enemy.id);
    }
  }

  const cardConditions = new Map<string, CardConditionState>();
  const cardSnags = new Map<string, SnagWireState>();
  const playableSuits = new Set<string>();
  const targetEnemy = scene.enemies.find(e => e.id === scene.selectedEnemyId && e.hp > 0);
  const baseRes = createCardEffectResolutionState(0);

  for (const card of scene.hand) {
    const snag = isSnagCard(card);
    cardSnags.set(card.instanceId, snagWireState(snag, card.runtime.heldEffects, flock.block));
    if (snag) continue;
    if (scene.effectiveCost(card) <= scene.energy && card.runtime.suit) playableSuits.add(card.runtime.suit);
    const sim = live ? scene.simulateCardOutcome(card, scene.selectedEnemyId) : undefined;
    const effects = sim ? sim.contract.effects : scene.activeCardContract(card).effects;
    const defeatedAny = Boolean(sim?.enemyStates.some(s => s.hpBefore > 0 && s.defeated));
    const condState = evaluateCardConditionGem(
      effects,
      scene.spark,
      targetEnemy?.weak ?? 0,
      defeatedAny,
      (cond, spentResonance, previousDamageDefeated) =>
        scene.checkCardCondition(cond, card, scene.selectedEnemyId, { ...baseRes, spentResonance, previousDamageDefeated }),
    );
    if (condState !== 'none') cardConditions.set(card.instanceId, condState);
  }

  const suits = suitConstellationState(scene.playedSuitsThisTurn, playableSuits);
  const regenActive = Boolean((scene.flockStats().regen ?? 0) > 0 || scene.keystoneActive('basins'));
  const supplyLifeline = Boolean(incoming && incoming.afterHp <= 0 && scene.runSupplies.length > 0);
  const bossPhaseTwo = scene.enemies.some(e => e.hp > 0 && e.runtime?.type === 'boss' && e.phase === 2);
  const surging = flock.flowMax > 0 && flock.flow >= flock.flowMax;
  const critical = !scene.combatIntroActive && flock.hp > 0 && flock.hp / Math.max(1, flock.maxHp) <= 0.2;

  return {
    sig, incoming, flowRisk, roostSeal, sky, call,
    enemyWard, lethalTargets, phaseBreakTargets, enemyExtras,
    cardConditions, cardSnags, suits, regenActive, supplyLifeline,
    bossPhaseTwo, surging, critical,
  };
}

function paintBackdropReactivity(
  scene: BattleScene,
  existing: Phaser.GameObjects.Graphics | undefined,
  snap: AuraSnapshot,
  lean: boolean,
  still: boolean,
  t: number,
  flashScale: number,
): Phaser.GameObjects.Graphics | undefined {
  const layer = scene.backdropLayer;
  const active = !lean && scene.mode === 'battle' && Boolean(layer?.active) && (snap.surging || snap.bossPhaseTwo || snap.critical);
  if (!active || !layer) {
    existing?.clear().setVisible(false).setData('modes', { surging: false, bossPhaseTwo: false, critical: false });
    return existing;
  }
  const g = existing?.active && existing.parentContainer === layer ? existing : (() => {
    existing?.destroy();
    const made = scene.add.graphics().setName('combat-backdrop-reactivity');
    layer.add(made);
    return made;
  })();
  g.clear().setVisible(true).setData('modes', { surging: snap.surging, bossPhaseTwo: snap.bossPhaseTwo, critical: snap.critical });
  const w = scene.scale.width, h = scene.scale.height;
  const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 0.0038);

  if (snap.surging) {
    g.fillStyle(0x52e5ff, (0.045 + 0.03 * pulse) * flashScale).fillEllipse(w * 0.34, h * 0.24, w * 0.72, h * 0.42);
    if (!still) {
      for (let i = 0; i < 8; i += 1) {
        const u = ((t * 0.00055 + i * 0.13) % 1);
        const sx = 90 + ((i * 157) % (w - 180)), sy = h * 0.68 - u * h * 0.52;
        g.lineStyle(1.4, i % 2 ? 0xffe6a8 : 0x8df4ff, Math.sin(Math.PI * u) * 0.26 * flashScale)
          .lineBetween(sx, sy + 18, sx + 14, sy - 18);
      }
    }
  }
  if (snap.bossPhaseTwo) {
    g.fillStyle(0xff6b42, (0.05 + 0.035 * pulse) * flashScale).fillEllipse(w * 0.72, h * 0.28, w * 0.66, h * 0.44);
    if (!still) {
      for (let i = 0; i < 7; i += 1) {
        const u = ((t * 0.00048 + i * 0.17) % 1);
        const ex = w * 0.48 + ((i * 113) % (w * 0.46)), ey = h * 0.72 - u * h * 0.54;
        g.fillStyle(i % 2 ? 0xff9d5c : 0xffe09e, Math.sin(Math.PI * u) * 0.34 * flashScale).fillCircle(ex, ey, 2.2);
      }
    }
  }
  if (snap.critical) {
    const ca = (0.06 + 0.055 * (still ? 0.4 : 0.5 + 0.5 * Math.sin(t * 0.0065))) * flashScale;
    g.lineStyle(18, 0xb8292f, ca).strokeRect(9, 9, w - 18, h - 18);
  }
  return g;
}

export function paintFlockStanceAura(
  aura: Phaser.GameObjects.Graphics | undefined,
  point: { x: number; y: number } | undefined,
  flock: NonNullable<BattleScene['flock']>,
  snap: AuraSnapshot,
  lean: boolean,
  still: boolean,
  t: number,
  flashScale: number,
) {
  if (!aura?.active || !point) return;
  aura.setData('callGauge', snap.call)
    .setData('skyCanopy', snap.sky.canopy)
    .setData('suitConstellation', snap.suits)
    .setData('bodyStatusFx', { fouled: flock.fouled > 0, regen: snap.regenActive });
  if (lean) {
    aura.setVisible(false).clear();
    return;
  }
  aura.setVisible(true).clear();
  const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 0.0052);
  const surging = flock.flow >= flock.flowMax;

  // Stance ellipse (Molt / Surge).
  if (Boolean(flock.molt) || surging) {
    const color = flock.molt ? 0xd9a2ff : 0x8df4ff;
    const rim = flock.molt ? 0xffbe86 : 0xffe291;
    aura.fillStyle(color, (0.07 + 0.06 * pulse) * flashScale).fillEllipse(point.x, point.y + 38, 134, 22);
    aura.lineStyle(1.6, rim, (0.28 + 0.24 * pulse) * flashScale).strokeEllipse(point.x, point.y + 38, 122 + pulse * 10, 18);
  }

  // #7: Leader Call segmented perch gauge & Ready crest.
  const { charge, goal, ready, called, color: callCol } = snap.call;
  const pcx = point.x, pcy = point.y + 40, prx = 72, pry = 12.5;
  if (ready) {
    aura.fillStyle(callCol, (0.11 + 0.08 * pulse) * flashScale).fillEllipse(pcx, pcy, prx * 2.15, pry * 2.2);
  }
  const arcStart = 0.14 * Math.PI, arcEnd = 0.86 * Math.PI, gap = 0.055;
  const segSpan = (arcEnd - arcStart - gap * (goal - 1)) / goal;
  for (let i = 0; i < goal; i += 1) {
    const a0 = arcStart + i * (segSpan + gap), a1 = a0 + segSpan;
    const lit = !called && i < charge;
    const col = called ? 0x3b4c59 : lit ? callCol : 0x263847;
    const al = called ? 0.34 : lit ? (ready ? 0.82 + 0.18 * pulse : 0.78) : 0.45;
    aura.lineStyle(lit ? 2.6 : 1.6, col, al);
    for (let s = 0; s < 5; s += 1) {
      const b0 = a0 + (s / 5) * segSpan, b1 = a0 + ((s + 1) / 5) * segSpan;
      aura.lineBetween(pcx + Math.cos(b0) * prx, pcy + Math.sin(b0) * pry, pcx + Math.cos(b1) * prx, pcy + Math.sin(b1) * pry);
    }
  }
  if (ready) {
    const rkx = pcx, rky = pcy + pry + 2;
    aura.fillStyle(callCol, 0.94).fillPoints([
      new Phaser.Math.Vector2(rkx, rky - 4.5), new Phaser.Math.Vector2(rkx + 4.5, rky),
      new Phaser.Math.Vector2(rkx, rky + 4.5), new Phaser.Math.Vector2(rkx - 4.5, rky),
    ], true);
    aura.fillStyle(0xffffff, 0.9).fillCircle(rkx, rky, 1.5);
  }

  // #10: Four-Suit constellation diamonds tucked cleanly below the perch.
  const suitY = point.y + 60;
  if (snap.suits.complete || snap.suits.missingPlayable) {
    aura.lineStyle(1.2, 0xf5d38a, snap.suits.complete ? 0.72 : 0.34 + 0.28 * pulse)
      .lineBetween(pcx - 27, suitY, pcx + 27, suitY);
  }
  FOUR_SUITS.forEach((suit, idx) => {
    const sx = pcx + (idx - 1.5) * 18, sy = suitY;
    const isLit = snap.suits.lit.includes(suit);
    const isRallyNext = snap.suits.missingPlayable === suit;
    const sc = SUIT_HEX[suit], r = isLit ? 4.6 : 3.8;
    const gem = [
      new Phaser.Math.Vector2(sx, sy - r), new Phaser.Math.Vector2(sx + r * 0.82, sy),
      new Phaser.Math.Vector2(sx, sy + r), new Phaser.Math.Vector2(sx - r * 0.82, sy),
    ];
    aura.fillStyle(isLit ? sc : 0x0b1724, isLit ? 0.9 : 0.72).fillPoints(gem, true);
    aura.lineStyle(isLit || isRallyNext ? 1.4 : 1, isRallyNext ? 0xffe28a : isLit ? 0xfff8ea : sc, isLit ? 0.92 : isRallyNext ? 0.55 + 0.4 * pulse : 0.36)
      .strokePoints(gem, true);
    if (isLit) aura.fillStyle(0xffffff, 0.88).fillCircle(sx, sy, 1.2);
    else if (isRallyNext) aura.lineStyle(1.1, 0xffe28a, 0.45 + 0.4 * pulse).strokeCircle(sx, sy, 6.8);
  });

  // #6: Overhead Open Sky exposure vs. Sky-Guard canopy, centered symmetrically above the bird's crown.
  if (snap.sky.canopy !== 'none') {
    const skyY = point.y - 148, skyRx = 46, skyRy = 12, half = 0.36 * Math.PI;
    if (snap.sky.canopy === 'exposed') {
      for (let s = 0; s < 8; s += 1) {
        if (s === 3 || s === 4) continue;
        const a0 = -Math.PI * 0.5 - half + (s / 8) * half * 2, a1 = a0 + half * 0.2;
        aura.lineStyle(2, 0xff9d5c, 0.52 + 0.28 * pulse)
          .lineBetween(point.x + Math.cos(a0) * skyRx, skyY + Math.sin(a0) * skyRy, point.x + Math.cos(a1) * skyRx, skyY + Math.sin(a1) * skyRy);
      }
      for (const off of [-14, 0, 14] as const) {
        const drop = still ? 0 : ((t * 0.025 + Math.abs(off)) % 6);
        aura.lineStyle(1.4, 0xffcf7a, 0.68 + 0.22 * pulse)
          .lineBetween(point.x + off, skyY - skyRy - 9 + drop, point.x + off, skyY - skyRy - 1 + drop);
      }
    } else {
      for (let s = 0; s < 12; s += 1) {
        const a0 = -Math.PI * 0.5 - half + (s / 12) * half * 2, a1 = -Math.PI * 0.5 - half + ((s + 1) / 12) * half * 2;
        const w = Math.sin((Math.PI * (s + 0.5)) / 12);
        aura.lineStyle(5 * w, 0xf2c97d, (0.18 + 0.08 * pulse) * w)
          .lineBetween(point.x + Math.cos(a0) * skyRx, skyY + Math.sin(a0) * skyRy, point.x + Math.cos(a1) * skyRx, skyY + Math.sin(a1) * skyRy);
        aura.lineStyle(1.1 + w * 0.9, 0xfff3d0, 0.66 + 0.24 * pulse)
          .lineBetween(point.x + Math.cos(a0) * (skyRx + 2), skyY + Math.sin(a0) * (skyRy + 1.5), point.x + Math.cos(a1) * (skyRx + 2), skyY + Math.sin(a1) * (skyRy + 1.5));
      }
      const capY = skyY - skyRy - 2;
      aura.fillStyle(0x0b2033, 0.88).fillCircle(point.x, capY, 4.8);
      aura.lineStyle(1.3, 0xffe1a3, 0.92).strokeCircle(point.x, capY, 4.8);
      aura.fillStyle(0x8df4ff, 0.9).fillCircle(point.x, capY, 1.9);
    }
  }

  // #11: Fouled tar droplets & Regen/Tidewatch healing updraft motes.
  if (flock.fouled > 0) {
    const drops = Math.min(5, 2 + flock.fouled);
    for (let i = 0; i < drops; i += 1) {
      const u = still ? 0.45 : ((t * 0.00085 + i / drops) % 1);
      const dx = (i - (drops - 1) / 2) * 22 + Math.sin(i * 2.1) * 5;
      const dy = -12 + u * 44;
      const r = 3.1 * (1 - u * 0.35);
      aura.fillStyle(i % 2 ? 0x9fc46a : 0x8b63c7, Math.sin(Math.PI * u) * 0.78)
        .fillCircle(point.x + dx, point.y + dy, r);
    }
  }
  if (snap.regenActive) {
    for (let i = 0; i < 4; i += 1) {
      const u = still ? 0.5 : ((t * 0.00072 + i * 0.25) % 1);
      const mx = point.x + (i % 2 ? 1 : -1) * (34 + (i >> 1) * 18) + (still ? 0 : Math.sin(u * 5 + i) * 5);
      const my = point.y + 18 - u * 96;
      const al = Math.sin(Math.PI * u) * 0.72 * flashScale;
      aura.fillStyle(i % 2 ? 0x7ee6a8 : 0x9ef8ff, al).fillCircle(mx, my, 2.4);
      aura.lineStyle(1, 0xdfffe8, al * 0.8).lineBetween(mx - 3, my, mx + 3, my).lineBetween(mx, my - 3, mx, my + 3);
    }
  }
}

export function paintSelectionTether(
  scene: AuraHost,
  top: Phaser.GameObjects.Container,
  existing: Phaser.GameObjects.Graphics | undefined,
  stage: ReturnType<typeof battleActors> | undefined,
  snap: AuraSnapshot,
  lean: boolean,
  still: boolean,
  t: number,
  flashScale: number,
): Phaser.GameObjects.Graphics | undefined {
  const hov = stage?.hand.hovered;
  if (hov !== lastHoveredCard.get(scene)) {
    lastHoveredCard.set(scene, hov ?? '');
    if (hov && !stage?.hand.dragged && scene.mode === 'battle') {
      const order = stage?.hand.order ?? [];
      const idx = order.indexOf(hov);
      if (idx >= 0) birdAudio.play('card.hover', { index: idx, total: order.length });
    }
  }
  const modalOpen = Boolean(
    scene.combatCardDetail?.active || scene.inspectOverlay || scene.waymarkDrawerOpen
    || scene.supplyDrawerOpen || scene.pauseOverlayOpen,
  );
  if (!lean && !modalOpen && scene.mode === 'waymarkReward') {
    const wg = existing?.active ? existing : (() => {
      const n = scene.add.graphics().setName('combat-target-tether');
      top.add(n);
      return n;
    })();
    wg.clear().setVisible(true);
    wg.lineStyle(1.4, 0xd8bc77, 0.45).strokeRoundedRect(46, 28, 1188, 664, 14);
    for (const [cx, cy, sx, sy] of [[56, 38, 1, 1], [1224, 38, -1, 1], [56, 682, 1, -1], [1224, 682, -1, -1]] as const) {
      wg.lineStyle(2, 0xffe29a, 0.72).lineBetween(cx, cy, cx + sx * 22, cy).lineBetween(cx, cy, cx, cy + sy * 22);
    }
    // Vaulted pedestal spotlights & Set Resonance crowns behind Waymark choices (zero raster textures)
    const choices = scene.waymarkChoices ?? [];
    const slotXs = choices.length === 1 ? [640] : choices.length === 2 ? [468, 812] : [336, 640, 944];
    const ownedRes = computeFamilyResonance(scene.routeMarks ?? [], scene.flyway?.capstone);
    choices.forEach((choice, idx) => {
      const px = slotXs[idx] ?? 640;
      const accent = choice.rarity === 'boss' ? 0xffcf6b : routeMarkAccent(choice);
      const focused = scene.controllerChoiceIndex === idx;
      const famCount = ownedRes.find((r) => r.family === choice.family)?.count ?? 0;
      const completesResonance = famCount + 1 === 2 || famCount + 1 === 4;
      wg.fillStyle(accent, focused ? 0.11 : 0.055).fillEllipse(px, 642, 260, 26);
      wg.lineStyle(focused ? 1.8 : 1.1, accent, focused ? 0.68 : 0.34).strokeEllipse(px, 642, 242, 20);
      if (choice.rarity === 'boss' || choice.rarity === 'rare') {
        wg.lineStyle(1.2, 0xffe29a, focused ? 0.55 : 0.28).strokeCircle(px, 232, 34);
      }
      if (completesResonance) {
        wg.fillStyle(0xffe29a, 0.92)
          .fillTriangle(px, 234, px + 6, 242, px, 250)
          .fillTriangle(px, 234, px - 6, 242, px, 250);
      }
    });
    return wg;
  }
  if (lean || scene.mode !== 'battle' || modalOpen) {
    existing?.clear().setVisible(false);
    return existing;
  }
  const tether = existing?.active ? existing : (() => {
    const g = scene.add.graphics().setName('combat-target-tether');
    top.add(g);
    return g;
  })();
  const g = tether.clear().setVisible(true);
  g.setData('auraState', {
    roostSeal: snap.roostSeal,
    overextendWarn: snap.sky.overextendWarn,
    supplyLifeline: snap.supplyLifeline,
    lethalTargets: [...snap.lethalTargets],
    phaseBreakTargets: [...snap.phaseBreakTargets],
    cardConditions: Object.fromEntries(snap.cardConditions),
    cardSnags: Object.fromEntries(snap.cardSnags),
  });
  const pulse = still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 0.007);
  const breath = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 0.0032);

  const fpShadow = stage?.visualPoint('flock');
  const activeCardId = scene.cardObjects?.dragging ?? scene.selectedInstanceId ?? stage?.hand.hovered;
  const activeCardObj = activeCardId ? scene.hand?.find(c => c.instanceId === activeCardId) : undefined;
  const bounceCol = activeCardObj ? (activeCardObj.type === 'major' ? 0xd8a840 : activeCardObj.type === 'molt' ? 0xc56cff : suitAccentColor(activeCardObj)) : 0;
  if (fpShadow) {
    g.fillStyle(0x02060c, 0.32 - 0.06 * breath).fillEllipse(fpShadow.x, fpShadow.y + 42, 126 * (1 - 0.05 * breath), 18);
    if (!lean) {
      g.lineStyle(1, 0x7ac4de, 0.11 + 0.05 * breath).strokeEllipse(fpShadow.x + 4, fpShadow.y + 45, 138 + breath * 10, 20);
      if (bounceCol) g.fillStyle(bounceCol, (0.09 + 0.05 * pulse) * flashScale).fillEllipse(fpShadow.x + 8, fpShadow.y + 42, 156, 26);
    }
  }
  for (const enemy of scene.enemies ?? []) {
    if (enemy.hp <= 0) continue;
    const ep = stage?.visualPoint(`enemy:${enemy.id}`);
    const sc = stage?.actors.get(`enemy:${enemy.id}`)?.scale ?? 1;
    if (ep) {
      g.fillStyle(0x02060c, 0.3 - 0.05 * breath).fillEllipse(ep.x, ep.y + 42 * sc, 108 * sc * (1 - 0.05 * breath), 16 * sc);
      if (!lean) {
        g.lineStyle(1, 0x7ac4de, 0.09 + 0.04 * breath).strokeEllipse(ep.x, ep.y + 45 * sc, (118 + breath * 8) * sc, 18 * sc);
      }
      // #4: Gold finisher sunburst under lethal-previewed enemies.
      if (snap.lethalTargets.has(enemy.id)) {
        const fy = ep.y + 40 * sc, fr = 58 * sc;
        g.lineStyle(2, 0xffdf7c, (0.55 + 0.35 * pulse) * flashScale).strokeEllipse(ep.x, fy, fr * 2, 18 * sc);
        for (const side of [-1, 1] as const) {
          const lx = ep.x + side * (fr + 6 * sc);
          g.fillStyle(0xfff1ba, 0.85 * flashScale)
            .fillTriangle(lx + side * 8 * sc, fy, lx, fy - 3.5 * sc, lx, fy + 3.5 * sc);
        }
      }
      // #9: Rising amber charge sparks on enemies holding nextAttackBonus > 0.
      const extras = snap.enemyExtras.get(enemy.id);
      if (extras?.charged && !still) {
        for (let i = 0; i < 4; i += 1) {
          const u = ((t * 0.0014 + i * 0.25) % 1);
          const sx = ep.x + (i - 1.5) * 20 * sc + Math.sin(u * 6 + i) * 4;
          const sy = ep.y + 18 * sc - u * 64 * sc;
          g.fillStyle(i % 2 ? 0xffcf7a : 0xff8a4d, Math.sin(Math.PI * u) * 0.82 * flashScale)
            .fillTriangle(sx, sy - 4.2 * sc, sx + 2.5 * sc, sy + 2.4 * sc, sx - 2.5 * sc, sy + 2.4 * sc);
        }
      }
    }
    // #4 & #9: Enemy Tell badge enrichments (multi-hit pips, hybrid debuff gem, lethal intent cross-out, Boss Phase-II flare).
    const rootList = scene.root?.list ?? [];
    const badge = rootList.find(o => o.name === 'combat-enemy-intent-badge' && o.getData('enemyId') === enemy.id) as Phaser.GameObjects.Rectangle | undefined;
    const vitals = rootList.find(o => o.name === 'combat-enemy-vitals' && o.getData('enemyId') === enemy.id) as Phaser.GameObjects.Rectangle | undefined;
    const track = rootList.find(o => o.name === 'combat-enemy-health-track' && o.getData('enemyId') === enemy.id) as Phaser.GameObjects.Rectangle | undefined;
    const statusPanel = rootList.find(o => o.name === 'combat-enemy-status-panel' && o.getData('enemyId') === enemy.id) as Phaser.GameObjects.Rectangle | undefined;
    if (vitals?.visible) {
      const vb = vitals.getBounds(), selected = enemy.id === scene.selectedEnemyId;
      const rim = selected ? 0xffe29a : 0xc9b079, rimA = selected ? 0.85 : 0.48;
      for (const [cx, cy, sx, sy] of [[vb.left + 3, vb.top + 3, 1, 1], [vb.right - 3, vb.top + 3, -1, 1], [vb.left + 3, vb.bottom - 3, 1, -1], [vb.right - 3, vb.bottom - 3, -1, -1]] as const) {
        g.lineStyle(1.3, rim, rimA).lineBetween(cx, cy, cx + sx * 7, cy).lineBetween(cx, cy, cx, cy + sy * 7);
      }
      if (badge?.visible) {
        const bb = badge.getBounds();
        for (const side of [-1, 1] as const) {
          const sx = bb.centerX + side * (Math.min(bb.width, vb.width) * 0.42);
          g.lineStyle(1.6, rim, 0.62).lineBetween(sx, bb.bottom - 2, sx, vb.top + 3);
          g.fillStyle(0xffe6a8, 0.72).fillCircle(sx, vb.top + 2, 1.6);
        }
      }
      if (track?.visible) {
        const tb = track.getBounds();
        for (const f of [0.25, 0.5, 0.75]) {
          g.lineStyle(1, 0xffe6a8, 0.24).lineBetween(tb.left + tb.width * f, tb.top + 1, tb.left + tb.width * f, tb.top + 4);
        }
      }
      if (statusPanel?.visible) {
        const sb = statusPanel.getBounds();
        for (const side of [-1, 1] as const) {
          const sx = sb.centerX + side * (sb.width * 0.38);
          g.lineStyle(1.4, 0x8ab4c8, 0.52).lineBetween(sx, vb.bottom - 2, sx, sb.top + 2);
        }
      }
    }
    const extras = snap.enemyExtras.get(enemy.id);
    if (badge?.visible && extras) {
      const bb = badge.getBounds();
      if (extras.hits >= 2) {
        const pips = Math.min(5, extras.hits);
        for (let i = 0; i < pips; i += 1) {
          const px = bb.centerX + (i - (pips - 1) / 2) * 9, py = bb.top - 1;
          g.fillStyle(0x18090c, 0.92).fillCircle(px, py, 3.4);
          g.fillStyle(0xff9d6b, 0.95).fillCircle(px, py, 2.2);
        }
      }
      if (extras.hybrid !== 'none') {
        const hx = bb.right - 9, hy = bb.centerY;
        const hCol = extras.hybrid === 'winded' ? 0xc9d6e0
          : extras.hybrid === 'ruffled' ? 0xff9d6b
            : extras.hybrid === 'fouled' ? 0x9fc46a
              : extras.hybrid === 'openSky' ? 0xffcf7a : 0xc98bff;
        g.fillStyle(0x08131d, 0.92).fillCircle(hx, hy, 5.4);
        g.lineStyle(1.3, hCol, 0.92).strokeCircle(hx, hy, 5.4);
        g.fillStyle(hCol, 0.92).fillCircle(hx, hy, 2.3);
      }
      if (snap.lethalTargets.has(enemy.id) && extras.hits > 0) {
        const lifeNode = rootList.find(o => o.name === 'combat-life-enemy' && o.getData('enemyId') === enemy.id) as Phaser.GameObjects.Container | undefined;
        const icon = lifeNode?.getByName('combat-life-intent-icon') as Phaser.GameObjects.Image | undefined;
        const ix = icon?.visible ? icon.x : bb.left + 12, iy = bb.centerY;
        g.fillStyle(0x141006, 0.72).fillCircle(ix, iy, 9.5);
        g.lineStyle(2, 0xffdf7c, 0.96)
          .strokeCircle(ix, iy, 9.5)
          .lineBetween(ix - 6.5, iy - 6.5, ix + 6.5, iy + 6.5)
          .lineBetween(ix + 6.5, iy - 6.5, ix - 6.5, iy + 6.5);
      }
    }
    if (snap.phaseBreakTargets.has(enemy.id)) {
      const track = rootList.find(o => o.name === 'combat-enemy-health-track' && o.getData('enemyId') === enemy.id) as Phaser.GameObjects.Rectangle | undefined;
      if (track?.visible) {
        const tx = track.x, ty = track.y;
        g.fillStyle(0xff9d4d, (0.32 + 0.28 * pulse) * flashScale).fillCircle(tx, ty, 11);
        g.fillStyle(0xfff1b8, 0.95).fillPoints([
          new Phaser.Math.Vector2(tx, ty - 7.5), new Phaser.Math.Vector2(tx + 5.5, ty),
          new Phaser.Math.Vector2(tx, ty + 7.5), new Phaser.Math.Vector2(tx - 5.5, ty),
        ], true);
      }
    }
  }

  for (const rName of ['first-combat-guidance', 'encounter-objective'] as const) {
    const rBanner = scene.root?.getByName(rName) as (Phaser.GameObjects.Rectangle & { strokeColor: number }) | null;
    if (rBanner?.visible) {
      const gc = rBanner.strokeColor || 0x8df4ff, bl = rBanner.x - rBanner.width / 2, bt = rBanner.y - rBanner.height / 2;
      g.lineStyle(1.2, 0xffe6a8, 0.52).lineBetween(bl + 18, bt + 2, bl + rBanner.width - 18, bt + 2);
      g.lineStyle(1, gc, 0.28).lineBetween(bl + 28, bt + rBanner.height - 2, bl + rBanner.width - 28, bt + rBanner.height - 2);
      for (const side of [-1, 1] as const) {
        const dx = rBanner.x + side * (rBanner.width / 2 - 10), dy = rBanner.y;
        g.fillStyle(gc, 0.88).fillPoints([
          new Phaser.Math.Vector2(dx, dy - 4.5), new Phaser.Math.Vector2(dx + 4.5, dy),
          new Phaser.Math.Vector2(dx, dy + 4.5), new Phaser.Math.Vector2(dx - 4.5, dy),
        ], true);
      }
    }
  }
  const selPreview = scene.root?.getByName('combat-selection-preview') as Phaser.GameObjects.Container | null;
  if (selPreview?.visible) {
    const pBox = selPreview.list.find(o => o instanceof Phaser.GameObjects.Rectangle && o.width > 300) as Phaser.GameObjects.Rectangle | undefined;
    if (pBox?.visible) {
      const pl = pBox.x - pBox.width / 2, pt = pBox.y - pBox.height / 2;
      g.lineStyle(1.4, 0xffe29a, 0.68).lineBetween(pl + 20, pt + 2, pl + pBox.width - 20, pt + 2);
      g.fillStyle(0xffe6a8, 0.92).fillTriangle(pBox.x, pt - 2, pBox.x + 4, pt + 2, pBox.x, pt + 6)
        .fillTriangle(pBox.x, pt - 2, pBox.x - 4, pt + 2, pBox.x, pt + 6);
    }
  }
  const logHit = scene.root?.getByName('combat-log-hit') as Phaser.GameObjects.Rectangle | null;
  if (logHit?.visible) {
    const lw = logHit.width || 120, lh = logHit.height || 44, ll = logHit.x - lw / 2, lt = logHit.y - lh / 2;
    g.lineStyle(1.2, 0xc9b079, 0.48).strokeRoundedRect(ll + 2, lt + 2, lw - 4, lh - 4, 7);
    g.lineStyle(1, 0xffe6a8, 0.24).lineBetween(ll + 12, lt + 3.5, ll + lw - 12, lt + 3.5);
  }

  const retPanel = scene.root?.getByName('combat-return-choice-panel') as Phaser.GameObjects.Rectangle | null;
  if (retPanel?.visible && scene.returnChoice) {
    g.lineStyle(1.5, 0xffe1a3, 0.55).strokeRect(retPanel.x - 522, retPanel.y - 292, 1044, 584);
    for (let i = 0; i < 5; i += 1) {
      const my = retPanel.y + 180 - ((t * 0.045 + i * 74) % 340);
      g.fillStyle(i % 2 ? 0xffe1a3 : 0x8df4ff, 0.34 * flashScale).fillCircle(retPanel.x + 480 - i * 24, my, 2.2);
    }
  }

  // #5: Roost End-Turn button risk-to-safe seal & no-playable-cards pulse.
  const roostHit = scene.root?.getByName('combat-roost-hit') as Phaser.GameObjects.Rectangle | null;
  if (roostHit?.visible && roostHit.getData('enabled') !== false && !scene.combatAnimationPending && !scene.discardChoice && !scene.returnChoice) {
    const outOfPlays = Boolean(scene.hand && scene.effectiveCost && scene.hand.every(c => scene.effectiveCost!(c) > (scene.energy ?? 0)));
    const seal = snap.roostSeal;
    roostHit.setData('roostSeal', seal);
    const rw = Math.max(170, roostHit.width || 170), rh = Math.max(98, roostHit.height || 98);
    const rl = roostHit.x - rw / 2, rt = roostHit.y - rh / 2;
    const sealCol = seal === 'lethal' ? 0xff5247 : seal === 'caution' ? 0xffa654 : 0x7ee6a8;
    const borderAlpha = seal === 'lethal' ? 0.52 + 0.38 * pulse : outOfPlays ? 0.38 + 0.34 * pulse : seal === 'caution' ? 0.42 : 0.34;
    g.lineStyle(seal === 'lethal' || outOfPlays ? 2.2 : 1.5, outOfPlays && seal === 'safe' ? 0xffd98a : sealCol, borderAlpha * flashScale)
      .strokeRoundedRect(rl, rt, rw, rh, 9);
    g.lineStyle(1, 0x3a260a, 0.48).strokeRoundedRect(rl + 6, rt + 6, rw - 12, rh - 12, 6);
    for (const [cx, cy, sx0, sy0] of [[rl + 8, rt + 8, 1, 1], [rl + rw - 8, rt + 8, -1, 1], [rl + 8, rt + rh - 8, 1, -1], [rl + rw - 8, rt + rh - 8, -1, -1]] as const) {
      g.lineStyle(1.3, 0x5c3d10, 0.62).lineBetween(cx, cy, cx + sx0 * 9, cy).lineBetween(cx, cy, cx, cy + sy0 * 9);
    }
    for (const side of [-1, 1] as const) {
      const dx = roostHit.x + side * 66, dy = roostHit.y - 10;
      g.fillStyle(0x5c3d10, 0.7).fillTriangle(dx, dy - 3, dx + 3, dy, dx, dy + 3).fillTriangle(dx, dy - 3, dx - 3, dy, dx, dy + 3);
    }
    const sx = roostHit.x + rw / 2 - 14, sy = roostHit.y - rh / 2 + 14;
    if (seal === 'lethal') {
      const d = [
        new Phaser.Math.Vector2(sx, sy - 7.5), new Phaser.Math.Vector2(sx + 7, sy),
        new Phaser.Math.Vector2(sx, sy + 7.5), new Phaser.Math.Vector2(sx - 7, sy),
      ];
      g.fillStyle(0x2b0709, 0.92).fillPoints(d, true);
      g.lineStyle(1.5, 0xff6f5f, 0.96).strokePoints(d, true);
      g.lineStyle(1.8, 0xfff0dc, 0.96).lineBetween(sx, sy - 4, sx, sy + 1.2);
      g.fillStyle(0xfff0dc, 0.96).fillCircle(sx, sy + 4, 1.1);
    } else if (seal === 'caution') {
      g.fillStyle(0x261407, 0.88).fillCircle(sx, sy, 6.2);
      g.lineStyle(1.4, 0xffb366, 0.9).strokeCircle(sx, sy, 6.2);
      g.lineStyle(1.5, 0xffe4bd, 0.9).lineBetween(sx - 2.6, sy - 2.6, sx + 2.6, sy + 2.6);
    } else {
      const crest = [
        new Phaser.Math.Vector2(sx, sy - 6.8), new Phaser.Math.Vector2(sx + 5.4, sy - 3.6),
        new Phaser.Math.Vector2(sx + 4.4, sy + 2), new Phaser.Math.Vector2(sx, sy + 7),
        new Phaser.Math.Vector2(sx - 4.4, sy + 2), new Phaser.Math.Vector2(sx - 5.4, sy - 3.6),
      ];
      g.fillStyle(0x09241c, 0.9).fillPoints(crest, true);
      g.lineStyle(1.4, 0x8ef0b8, 0.92).strokePoints(crest, true);
      g.lineStyle(1.1, 0xf5d38a, 0.85).lineBetween(sx, sy - 4.2, sx, sy + 4.4);
    }
    if (outOfPlays && !still) {
      for (let i = 0; i < 3; i += 1) {
        const u = ((t * 0.0009 + i / 3) % 1);
        g.fillStyle(0xffe7aa, Math.sin(Math.PI * u) * 0.65 * flashScale)
          .fillCircle(roostHit.x - 48 + i * 48, roostHit.y - 46 - u * 18, 2.3);
      }
    }
  }

  // #12: Lifeline Supply satchel glint when incoming damage is lethal and Supplies are packed.
  if (snap.supplyLifeline) {
    const supChip = scene.root?.getByName('hud-supplies-chip') as Phaser.GameObjects.Rectangle | null;
    if (supChip?.active) {
      const sw = supChip.width || 122, sh = 38;
      g.lineStyle(2, 0xffcf6b, (0.45 + 0.42 * pulse) * flashScale)
        .strokeRoundedRect(supChip.x - sw / 2, supChip.y - sh / 2, sw, sh, 7);
      const bx = supChip.x + sw / 2 - 7, by = supChip.y - sh / 2 + 3;
      g.fillStyle(0xffe8a3, 0.92).fillPoints([
        new Phaser.Math.Vector2(bx, by - 4.5), new Phaser.Math.Vector2(bx + 4.5, by),
        new Phaser.Math.Vector2(bx, by + 4.5), new Phaser.Math.Vector2(bx - 4.5, by),
      ], true);
    }
  }

  // #6: Overextension warning wisps along the hand rail when 1 play away from Open Sky.
  if (snap.sky.overextendWarn) {
    for (let i = -3; i <= 3; i += 1) {
      const wx = 640 + i * 94, wy = 437;
      g.lineStyle(1.4, 0xffb86b, (0.34 + 0.32 * pulse) * flashScale)
        .lineBetween(wx - 14, wy + 3, wx, wy - 3)
        .lineBetween(wx, wy - 3, wx + 14, wy + 3);
    }
  }

  if (scene.cardObjects && scene.drawPilePos && scene.discardPilePos) {
    for (const [pile, pos, tint] of [
      ['DRAW', scene.drawPilePos(), 0x7ec8e3],
      ['DISCARD', scene.discardPilePos(), 0xd8b878],
    ] as const) {
      const count = scene.cardObjects.shownPileCount(pile);
      const dl = pos.x - 53, dt = pos.y - 54, dw = 106, dh = 102;
      for (const [cx, cy, sx0, sy0] of [[dl + 4, dt + 4, 1, 1], [dl + dw - 4, dt + 4, -1, 1], [dl + 4, dt + dh - 4, 1, -1], [dl + dw - 4, dt + dh - 4, -1, -1]] as const) {
        g.lineStyle(1.3, tint, (count > 0 ? 0.58 : 0.24) * flashScale)
          .lineBetween(cx, cy, cx + sx0 * 8, cy).lineBetween(cx, cy, cx, cy + sy0 * 8);
      }
      g.lineStyle(1.1, tint, (count > 0 ? 0.44 : 0.18) * flashScale).strokeCircle(pos.x + 21, pos.y - 9, 17);
      const layers = count > 0 ? Math.min(6, Math.max(1, Math.ceil(count / 3))) : 0;
      const cardX = pos.x - 21, cardY = pos.y - 9;
      for (let i = layers; i >= 1; i -= 1) {
        const ox = -i * 1.6, oy = i * 1.8;
        g.lineStyle(1.2, i % 2 === 0 ? tint : 0xdce8f2, (0.28 + (layers - i + 1) * 0.08) * flashScale)
          .lineBetween(cardX - 15 + ox, cardY + 21 + oy, cardX + 15 + ox, cardY + 21 + oy)
          .lineBetween(cardX - 15 + ox, cardY - 20 + oy, cardX - 15 + ox, cardY + 21 + oy);
      }
    }
  }

  // #3 & #8 + Atelier Tarot Card Chrome: condition gems, Snag wires, Retain clips, coin bezels, Preened stars, rules divider clasps & watermarks.
  if (scene.hand && scene.effectiveCost && !scene.discardChoice && !scene.returnChoice) {
    for (const card of scene.hand) {
      if (card.instanceId === scene.cardObjects?.dragging) continue;
      const pt = stage?.visualPoint(`card:${card.instanceId}`);
      if (!pt) continue;
      const rect = scene.handCardRects?.get(card.instanceId);
      if (rect && !rect.visible) continue;
      const cw = rect?.width ?? 180, ch = rect?.height ?? 270;
      const cost = scene.effectiveCost(card);
      const canPay = cost <= (scene.energy ?? 0);
      const free = canPay && cost === 0;
      const molt = canPay && Boolean(scene.flock?.molt && card.runtime.moltEffects?.length);
      const cond = snap.cardConditions.get(card.instanceId) ?? 'none';
      const snagState = snap.cardSnags.get(card.instanceId) ?? 'none';
      const accent = card.type === 'major' ? 0xd8a840 : card.type === 'molt' ? 0xc56cff : suitAccentColor(card);

      // Faceted Wingbeat cost coin bezel & free-play aura
      const coinX = pt.x - cw / 2 + 22, coinY = pt.y - ch / 2 + 23;
      const coinCol = free ? 0x8df4ff : canPay ? 0xf2c97d : 0x677987;
      g.lineStyle(1.2, coinCol, (canPay ? 0.78 : 0.34) * flashScale).strokeCircle(coinX, coinY, 17.2);
      for (let k = 0; k < 4; k += 1) {
        const ca = (k * Math.PI) / 2 + Math.PI / 4;
        g.fillStyle(coinCol, (canPay ? 0.85 : 0.32) * flashScale)
          .fillCircle(coinX + Math.cos(ca) * 17.2, coinY + Math.sin(ca) * 17.2, 1.3);
      }
      if (free && !still) {
        g.lineStyle(1.4, 0x8df4ff, (0.28 + 0.28 * pulse) * flashScale).strokeCircle(coinX, coinY, 19.5 + pulse * 2);
      }

      // Preened (upgraded) gold star-seal & subtle foil shimmer
      if (card.upgraded) {
        const px0 = pt.x + cw / 2 - 15, py0 = pt.y - ch / 2 + 53;
        g.fillStyle(0x09131e, (canPay ? 0.82 : 0.45) * flashScale).fillCircle(px0, py0, 7.5);
        g.lineStyle(1.1, 0xf2c97d, (canPay ? 0.78 : 0.4) * flashScale).strokeCircle(px0, py0, 7.5);
        const pStar = [
          new Phaser.Math.Vector2(px0, py0 - 5.2), new Phaser.Math.Vector2(px0 + 1.7, py0 - 1.7),
          new Phaser.Math.Vector2(px0 + 5.2, py0), new Phaser.Math.Vector2(px0 + 1.7, py0 + 1.7),
          new Phaser.Math.Vector2(px0, py0 + 5.2), new Phaser.Math.Vector2(px0 - 1.7, py0 + 1.7),
          new Phaser.Math.Vector2(px0 - 5.2, py0), new Phaser.Math.Vector2(px0 - 1.7, py0 - 1.7),
        ];
        g.fillStyle(0xffe69c, (canPay ? 0.96 : 0.5) * flashScale).fillPoints(pStar, true);
        if (!lean && !still && canPay) {
          const sweep = ((t * 0.00038 + (pt.x * 0.0017)) % 1);
          if (sweep < 0.42) {
            const su = sweep / 0.42, sy0 = pt.y - ch / 2 + 48 + su * 78;
            g.lineStyle(2, 0xfff3c4, Math.sin(Math.PI * su) * 0.22 * flashScale)
              .lineBetween(pt.x - cw / 2 + 12, sy0 + 14, pt.x + cw / 2 - 12, sy0 - 14);
          }
        }
      }

      if (free || molt) {
        g.lineStyle(1.5, molt ? 0xd9a2ff : 0x8df4ff, (0.2 + 0.18 * pulse) * flashScale)
          .strokeRoundedRect(pt.x - cw / 2 - 2, pt.y - ch / 2 - 2, cw + 4, ch + 4, 8);
      } else if (canPay && cond === 'primed') {
        g.lineStyle(1.6, accent, (0.28 + 0.24 * pulse) * flashScale)
          .strokeRoundedRect(pt.x - cw / 2 + 3, pt.y - ch / 2 + 3, cw - 6, ch - 6, 7);
      }

      if (cond !== 'none') {
        const gx = pt.x, gy = pt.y - ch / 2 + 4;
        if (cond === 'primed' && canPay) {
          g.fillStyle(accent, 0.28 + 0.2 * pulse).fillCircle(gx, gy, 8.5);
          const star = [
            new Phaser.Math.Vector2(gx, gy - 6.2), new Phaser.Math.Vector2(gx + 2.1, gy - 2.1),
            new Phaser.Math.Vector2(gx + 6.2, gy), new Phaser.Math.Vector2(gx + 2.1, gy + 2.1),
            new Phaser.Math.Vector2(gx, gy + 6.2), new Phaser.Math.Vector2(gx - 2.1, gy + 2.1),
            new Phaser.Math.Vector2(gx - 6.2, gy), new Phaser.Math.Vector2(gx - 2.1, gy - 2.1),
          ];
          g.fillStyle(accent, 0.96).fillPoints(star, true);
          g.lineStyle(1.1, 0xfff8ea, 0.92).strokePoints(star, true);
          g.fillStyle(0xffffff, 0.95).fillCircle(gx, gy, 1.8);
        } else {
          const bezel = [
            new Phaser.Math.Vector2(gx, gy - 4.6), new Phaser.Math.Vector2(gx + 4.6, gy),
            new Phaser.Math.Vector2(gx, gy + 4.6), new Phaser.Math.Vector2(gx - 4.6, gy),
          ];
          g.fillStyle(0x09131e, 0.92).fillPoints(bezel, true);
          g.lineStyle(1.2, 0x5d7485, 0.72).strokePoints(bezel, true);
        }
      }

      if (snagState !== 'none') {
        const hw = cw / 2 - 2, hh = ch / 2 - 2;
        const activeSnag = snagState === 'active';
        const wCol = activeSnag ? 0xff7662 : 0x7aa899;
        const wAl = activeSnag ? 0.68 + 0.24 * pulse : 0.52;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          const cx0 = pt.x + sx * hw, cy0 = pt.y + sy * hh;
          g.lineStyle(activeSnag ? 1.8 : 1.3, wCol, wAl)
            .lineBetween(cx0, cy0 - sy * 16, cx0, cy0)
            .lineBetween(cx0, cy0, cx0 - sx * 16, cy0);
          if (activeSnag) {
            g.lineBetween(cx0 - sx * 6, cy0, cx0 - sx * 10, cy0 - sy * 5)
              .lineBetween(cx0, cy0 - sy * 6, cx0 - sx * 5, cy0 - sy * 10);
          }
        }
        if (!activeSnag) {
          const nx = pt.x, ny = pt.y - hh + 4;
          g.fillStyle(0x0a201b, 0.92).fillCircle(nx, ny, 5.5);
          g.lineStyle(1.4, 0x8ee5be, 0.9)
            .strokeCircle(nx, ny, 5.5)
            .lineBetween(nx - 2.4, ny + 0.2, nx - 0.5, ny + 2.2)
            .lineBetween(nx - 0.5, ny + 2.2, nx + 2.8, ny - 2);
        }
      }

      const pres = rect?.getData('presentation') as Phaser.GameObjects.GameObject[] | undefined;
      const rulesPanel = pres?.find(o => o.name === 'combat-card-rules-panel') as Phaser.GameObjects.Rectangle | undefined;
      if (rulesPanel) {
        const pH = rulesPanel.height || 110, rTop = pt.y + ch / 2 - 4 - pH, rBot = pt.y + ch / 2 - 4;
        const rLeft = pt.x - cw / 2 + 6, rRight = pt.x + cw / 2 - 6;
        const cAlpha = (canPay ? 0.86 : 0.38) * flashScale;
        g.fillStyle(accent, cAlpha)
          .fillTriangle(pt.x, rTop - 3.6, pt.x + 4.2, rTop, pt.x, rTop + 3.6)
          .fillTriangle(pt.x, rTop - 3.6, pt.x - 4.2, rTop, pt.x, rTop + 3.6);
        g.fillStyle(0xffe6a8, cAlpha * 0.85).fillCircle(pt.x - 10, rTop, 1.3).fillCircle(pt.x + 10, rTop, 1.3);
        g.lineStyle(1, accent, (canPay ? 0.34 : 0.16) * flashScale)
          .lineBetween(rLeft + 2, rBot - 9, rLeft + 2, rBot - 2).lineBetween(rLeft + 2, rBot - 2, rLeft + 10, rBot - 2)
          .lineBetween(rRight - 2, rBot - 9, rRight - 2, rBot - 2).lineBetween(rRight - 2, rBot - 2, rRight - 10, rBot - 2);
        // Subtle corner suit watermark inside rules parchment
        const wx = rRight - 16, wy = rBot - 16;
        g.lineStyle(1.1, accent, 0.13 * flashScale).strokeCircle(wx, wy, 9);
        g.fillStyle(accent, 0.09 * flashScale).fillPoints([
          new Phaser.Math.Vector2(wx, wy - 6), new Phaser.Math.Vector2(wx + 4.5, wy),
          new Phaser.Math.Vector2(wx, wy + 6), new Phaser.Math.Vector2(wx - 4.5, wy),
        ], true);
      }
      if (pres?.some(o => o.name === 'combat-retain-priority-tag')) {
        const kx = pt.x + cw * 0.26, ky = pt.y - ch / 2;
        g.fillStyle(0x1f1608, 0.94).fillRoundedRect(kx - 7, ky - 5, 14, 17, 3);
        g.lineStyle(1.5, 0xf2c97d, 0.96).strokeRoundedRect(kx - 7, ky - 5, 14, 17, 3);
        g.lineStyle(1.2, 0xfff3d0, 0.9).lineBetween(kx - 3, ky - 2, kx - 3, ky + 8).lineBetween(kx + 3, ky - 2, kx + 3, ky + 8);
      }
    }
  }

  const dragId = scene.cardObjects?.dragging;
  const canvas = scene.game?.canvas;
  if (canvas) {
    const ptr = scene.input?.activePointer;
    const overEnemy = Boolean(ptr && (scene.enemies ?? []).some(e => {
      if (e.hp <= 0) return false;
      const ep = stage?.visualPoint(`enemy:${e.id}`);
      return ep && Math.hypot(ptr.worldX - ep.x, ptr.worldY - (ep.y - 40)) < 78;
    }));
    const cursorMode = dragId
      ? (scene.cardObjects?.dragTarget ? 'target' : 'grabbing')
      : (scene.selectedInstanceId && overEnemy)
        ? 'target'
        : (hov && !scene.discardChoice && !scene.returnChoice) ? 'grab' : '';
    if ((canvas.dataset.cursor ?? '') !== cursorMode) {
      if (cursorMode) canvas.dataset.cursor = cursorMode;
      else delete canvas.dataset.cursor;
    }
  }

  if (scene.discardChoice && scene.hand) {
    const dc = scene.discardChoice;
    for (const card of scene.hand) {
      const pt = stage?.visualPoint(`card:${card.instanceId}`);
      if (!pt) continue;
      const cand = dc.candidateIds.includes(card.instanceId);
      const ord = dc.selectedIds.indexOf(card.instanceId);
      if (!cand) {
        g.fillStyle(0x02050c, 0.42).fillRoundedRect(pt.x - 71, pt.y - 107, 142, 214, 7);
      } else if (ord >= 0) {
        g.lineStyle(2.2, 0xffe1a3, 0.92).strokeRoundedRect(pt.x - 73, pt.y - 109, 146, 218, 8);
        const bx = pt.x + 54, by = pt.y - 94;
        g.fillStyle(0x162634, 0.96).fillCircle(bx, by, 13);
        g.lineStyle(2, 0xffe1a3, 0.96).strokeCircle(bx, by, 13);
        for (let pip = 0; pip <= ord && pip < 3; pip += 1) {
          g.fillStyle(0xffe1a3, 1).fillCircle(bx + (pip - ord / 2) * 6, by, 2.3);
        }
      } else {
        g.lineStyle(1.4, 0x8df4ff, (0.28 + 0.2 * pulse) * flashScale).strokeRoundedRect(pt.x - 72, pt.y - 108, 144, 216, 8);
      }
    }
  }

  const sel = !scene.discardChoice && !scene.returnChoice ? (dragId ?? scene.selectedInstanceId) : undefined;
  if (!sel) return tether;
  const card = scene.hand?.find(c => c.instanceId === sel);
  const from = stage?.visualPoint(`card:${sel}`);
  if (!card || !from || !scene.activeCardContract) return tether;
  if (dragId) {
    g.fillStyle(0x01040a, 0.34).fillRoundedRect(from.x - 42, from.y - 54, 92, 134, 8);
  }
  const kind = scene.activeCardContract(card).target;
  const dragTarget = scene.cardObjects?.dragTarget;
  const targets = dragId
    ? (dragTarget?.kind === 'enemy' ? [dragTarget.id] : [])
    : kind === 'enemy'
      ? (scene.selectedEnemyId ? [scene.selectedEnemyId] : [])
      : kind === 'allEnemies'
        ? (scene.enemies ?? []).filter(e => e.hp > 0).map(e => e.id)
        : [];
  if (dragId && !targets.length) return tether;
  const points = targets.length
    ? targets.map(id => stage?.visualPoint(`enemy:${id}`)).filter((p): p is { x: number; y: number } => Boolean(p)).map(p => ({ x: p.x, y: p.y - 36 }))
    : (() => {
      const fp = stage?.visualPoint('flock');
      return fp ? [{ x: fp.x + 12, y: fp.y - 44 }] : [];
    })();
  if (!points.length) return tether;
  const outcome = (scene.root?.getByName('combat-outcome-preview') as Phaser.GameObjects.Text | null)?.text ?? '';
  const lethal = targets.length > 0 && /defeat/i.test(outcome);
  const color = lethal ? 0xffdf7c : targets.length ? 0xf6c972 : 0x8df4ff;
  const sx = from.x, sy = dragId ? from.y - 58 : from.y - 98;
  for (const to of points) {
    const cx = (sx + to.x) * 0.5 + (to.x - sx) * 0.08, cy = Math.min(sy, to.y) - 68;
    tetherCurve.p0.set(sx, sy);
    tetherCurve.p1.set(cx, cy);
    tetherCurve.p2.set(to.x, to.y);
    g.lineStyle(4, color, 0.13 * flashScale);
    tetherCurve.draw(g, 20);
    const steps = 16, phase = still ? 0 : (t * 0.0024) % 1;
    for (let i = 0; i < steps; i += 1) {
      const u0 = (i + phase) / steps;
      if (u0 >= 0.96) continue;
      tetherCurve.getPoint(u0, tetherP0);
      tetherCurve.getPoint(Math.min(1, u0 + 0.036), tetherP1);
      const env = Math.sin(Math.PI * u0);
      g.lineStyle(1.4 + u0 * 1.4, color, (0.28 + 0.52 * env) * flashScale);
      g.lineBetween(tetherP0.x, tetherP0.y, tetherP1.x, tetherP1.y);
      if (i % 3 === 1 && !lean) {
        const ang = Math.atan2(tetherP1.y - tetherP0.y, tetherP1.x - tetherP0.x);
        const wing = 4.2 + u0 * 2.2;
        g.lineStyle(1.3, 0xfff3d0, 0.62 * env * flashScale)
          .lineBetween(tetherP0.x, tetherP0.y, tetherP0.x - Math.cos(ang - 0.55) * wing, tetherP0.y - Math.sin(ang - 0.55) * wing)
          .lineBetween(tetherP0.x, tetherP0.y, tetherP0.x - Math.cos(ang + 0.55) * wing, tetherP0.y - Math.sin(ang + 0.55) * wing);
      }
    }
    const lockR = lethal ? 14 + pulse * 4 : 11;
    const rot = still ? 0.4 : t * 0.0018;
    g.lineStyle(lethal ? 2.2 : 1.6, color, (lethal ? 0.62 + 0.34 * pulse : 0.52) * flashScale)
      .strokeCircle(to.x, to.y, lockR);
    g.lineStyle(1.1, 0xffe6a8, 0.38 * flashScale).strokeCircle(to.x, to.y, lockR + 4.5);
    for (let k = 0; k < 4; k += 1) {
      const a = rot + (k * Math.PI) / 2;
      g.lineStyle(1.6, 0xfff3d0, 0.72 * flashScale)
        .lineBetween(to.x + Math.cos(a) * (lockR - 2), to.y + Math.sin(a) * (lockR - 2), to.x + Math.cos(a) * (lockR + 5), to.y + Math.sin(a) * (lockR + 5));
    }
    if (lethal) g.fillStyle(0xfff1ba, 0.82 * flashScale).fillCircle(to.x, to.y, 3.8);
  }
  return tether;
}

const tetherCurve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(), new Phaser.Math.Vector2(), new Phaser.Math.Vector2());
const tetherP0 = new Phaser.Math.Vector2();
const tetherP1 = new Phaser.Math.Vector2();
