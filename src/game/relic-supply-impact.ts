import Phaser from 'phaser';
import { setTextureFilter } from './texture-filter';
import { alphaRouteMarkLibrary, alphaSupplyLibrary } from './runtime-data';
import type { RouteNode, RuntimeRouteMark, RuntimeSupply } from './types';
import { supplyCompactArtAssets, waymarkCompactArtAssets } from '../art-assets';
import { parseEffect, parseEffectValue } from './effects/effect-parser';
import { prefersLeanEffects } from './graphics-quality';
import { safeStorageGet, safeStorageSet } from './safe-storage';
import { prefersReducedMotion } from './shared/preferences';
import { routeMarkAccent, routeMarkEffects, routeMarkFamilyLabel, supplyAccent, waymarkGlyph } from './shared/route-text';
import { formatEffects } from './shared/effect-text';
import { UI_BOLD, UI_FIELD, UI_FONT, UI_GOLD } from './theme';
import { FLOCK_FX_X, FLOCK_FX_Y, GAME_WIDTH } from './shared/layout-constants';
import { MIN_SUPPORTED_TOUCH_TARGET } from './ui-tokens';
import { capstoneMarks, type Capstone } from './signature-capstones';

// ─────────────────────────────────────────────────────────────────────────────
// 1. PERSISTENT RUN LEDGER & LIFETIME CODEX MASTERY STORE
// ─────────────────────────────────────────────────────────────────────────────

export interface WaymarkRunStats {
  triggers: number;
  damage: number;
  cover: number;
  healing: number;
  drawn: number;
  wingbeats: number;
  resonance: number;
  scrap: number;
  skySaved: number;
}

export interface RelicImpactRunLedger {
  runKey: string;
  contributions: Record<string, WaymarkRunStats>;
  gildedWaymarks: string[];
  temperedSupplies: string[];
  canteenSecondSipReady: string[];
  capstoneAscendant?: boolean;
  streetWaymarkMisses?: number;
}

export interface RelicMasteryStore {
  waymarksPicked: Record<string, number>;
  waymarksWon: Record<string, number>;
  suppliesUsed: Record<string, number>;
  suppliesWon: Record<string, number>;
}

const RUN_LEDGER_STORAGE_KEY = 'birdsquad.relicImpactRun';
const MASTERY_STORAGE_KEY = 'birdsquad.relicMastery';

// Practice flights swap in disposable storage, and a restored backup rewrites
// the real one. Each cached record is only good while its stored text is unchanged.
let cachedRunLedger: RelicImpactRunLedger | undefined;
let cachedRunLedgerRaw: string | null = null;
let cachedMastery: RelicMasteryStore | undefined;
let cachedMasteryRaw: string | null = null;

/** Returns the text storage now holds, so a refused write keeps the cached record. */
function storeRelicRecord(key: string, record: RelicImpactRunLedger | RelicMasteryStore): string | null {
  const raw = JSON.stringify(record);
  return safeStorageSet(key, raw) ? raw : safeStorageGet(key);
}

function emptyWaymarkStats(): WaymarkRunStats {
  return { triggers: 0, damage: 0, cover: 0, healing: 0, drawn: 0, wingbeats: 0, resonance: 0, scrap: 0, skySaved: 0 };
}

export function makeRelicRunKey(startedAtMs?: number, seed?: string): string {
  return `${startedAtMs ?? 0}:${seed ?? 'alpha'}`;
}

export function getRelicRunLedger(runKey: string): RelicImpactRunLedger {
  const raw = safeStorageGet(RUN_LEDGER_STORAGE_KEY);
  if (cachedRunLedger && cachedRunLedger.runKey === runKey && cachedRunLedgerRaw === raw) return cachedRunLedger;
  cachedRunLedgerRaw = raw;
  try {
    if (raw) {
      const parsed = JSON.parse(raw) as RelicImpactRunLedger;
      if (parsed && parsed.runKey === runKey) {
        cachedRunLedger = {
          runKey,
          contributions: parsed.contributions ?? {},
          gildedWaymarks: Array.isArray(parsed.gildedWaymarks) ? parsed.gildedWaymarks : [],
          temperedSupplies: Array.isArray(parsed.temperedSupplies) ? parsed.temperedSupplies : [],
          canteenSecondSipReady: Array.isArray(parsed.canteenSecondSipReady) ? parsed.canteenSecondSipReady : [],
          capstoneAscendant: Boolean(parsed.capstoneAscendant),
          streetWaymarkMisses: Number(parsed.streetWaymarkMisses) || 0,
        };
        return cachedRunLedger;
      }
    }
  } catch {
    // A damaged record starts over.
  }
  cachedRunLedger = {
    runKey,
    contributions: {},
    gildedWaymarks: [],
    temperedSupplies: [],
    canteenSecondSipReady: [],
    capstoneAscendant: false,
    streetWaymarkMisses: 0,
  };
  return cachedRunLedger;
}

function saveRelicRunLedger(ledger: RelicImpactRunLedger) {
  cachedRunLedger = ledger;
  cachedRunLedgerRaw = storeRelicRecord(RUN_LEDGER_STORAGE_KEY, ledger);
}

export function getRelicMasteryStore(): RelicMasteryStore {
  const raw = safeStorageGet(MASTERY_STORAGE_KEY);
  if (cachedMastery && cachedMasteryRaw === raw) return cachedMastery;
  cachedMasteryRaw = raw;
  try {
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RelicMasteryStore>;
      cachedMastery = {
        waymarksPicked: parsed.waymarksPicked ?? {},
        waymarksWon: parsed.waymarksWon ?? {},
        suppliesUsed: parsed.suppliesUsed ?? {},
        suppliesWon: parsed.suppliesWon ?? {},
      };
      return cachedMastery;
    }
  } catch {
    // A damaged record starts over.
  }
  cachedMastery = { waymarksPicked: {}, waymarksWon: {}, suppliesUsed: {}, suppliesWon: {} };
  return cachedMastery;
}

function saveRelicMasteryStore(store: RelicMasteryStore) {
  cachedMastery = store;
  cachedMasteryRaw = storeRelicRecord(MASTERY_STORAGE_KEY, store);
}

export function recordWaymarkPicked(markId: string) {
  const store = getRelicMasteryStore();
  store.waymarksPicked[markId] = (store.waymarksPicked[markId] ?? 0) + 1;
  saveRelicMasteryStore(store);
}

export function recordSupplyUsedGlobal(supplyId: string) {
  const store = getRelicMasteryStore();
  store.suppliesUsed[supplyId] = (store.suppliesUsed[supplyId] ?? 0) + 1;
  saveRelicMasteryStore(store);
}

export function recordRunRelicMastery(win: boolean, routeMarks: string[], suppliesUsed: string[]) {
  if (!win) return;
  const store = getRelicMasteryStore();
  for (const id of new Set(routeMarks)) {
    store.waymarksWon[id] = (store.waymarksWon[id] ?? 0) + 1;
  }
  for (const id of new Set(suppliesUsed)) {
    store.suppliesWon[id] = (store.suppliesWon[id] ?? 0) + 1;
  }
  saveRelicMasteryStore(store);
}

export const GILD_TRIGGER_THRESHOLD = 4;
/** A gilded Waymark also gives this much Cover, then 1 Flow, each time it fires. */
export const GILDED_TRIGGER_COVER = 2;

export function isWaymarkGilded(runKey: string, markId: string): boolean {
  return getRelicRunLedger(runKey).gildedWaymarks.includes(markId);
}

export function gildWaymark(runKey: string, markId: string): boolean {
  const ledger = getRelicRunLedger(runKey);
  if (ledger.gildedWaymarks.includes(markId)) return false;
  ledger.gildedWaymarks.push(markId);
  saveRelicRunLedger(ledger);
  return true;
}

export function recordWaymarkActivation(
  runKey: string,
  markId: string,
  effects: string[],
  ownedMarkCount = 1,
): { newlyGilded: boolean; stats: WaymarkRunStats } {
  const ledger = getRelicRunLedger(runKey);
  const row = ledger.contributions[markId] ?? (ledger.contributions[markId] = emptyWaymarkStats());
  row.triggers += 1;
  for (const raw of effects) {
    const stripped = raw.replace(/^if .+? then /, '');
    const parsed = parseEffect(stripped);
    if (!parsed) continue;
    const val = Math.max(0, parseEffectValue(parsed.args[0], 0));
    switch (parsed.name) {
      case 'gainCover':
      case 'nextCoverBonus':
      case 'bossDamageShield':
        row.cover += val;
        break;
      case 'gainCoverPerWaymark':
        row.cover += val * Math.max(1, ownedMarkCount);
        break;
      case 'damageAll':
      case 'damage':
        row.damage += val;
        break;
      case 'heal':
      case 'healCohesion':
      case 'addHeal':
        row.healing += val;
        break;
      case 'draw':
      case 'nextTurnDraw':
        row.drawn += val;
        break;
      case 'gainWingbeat':
      case 'gainEnergyNextTurn':
        row.wingbeats += val;
        break;
      case 'gainResonance':
        row.resonance += val;
        break;
      case 'gainScrap':
      case 'reducePreenPrice':
        row.scrap += val;
        break;
      case 'gainOpenSkyGuard':
      case 'reduceNextOpenSky':
      case 'reduceOpenSky':
        row.skySaved += val;
        break;
    }
  }
  let newlyGilded = false;
  if (row.triggers >= GILD_TRIGGER_THRESHOLD && !ledger.gildedWaymarks.includes(markId) && !markId.startsWith('capstone-')) {
    ledger.gildedWaymarks.push(markId);
    newlyGilded = true;
  }
  saveRelicRunLedger(ledger);
  return { newlyGilded, stats: row };
}

export function formatWaymarkStatsSummary(runKey: string, markId: string): string {
  const ledger = getRelicRunLedger(runKey);
  const row = ledger.contributions[markId];
  const gilded = ledger.gildedWaymarks.includes(markId);
  if (!row || row.triggers === 0) {
    return gilded
      ? 'Gilded Waymark+ (+50% potency) · Awaiting first trigger this flight.'
      : `0 triggers recorded yet · Evolves to Gilded (+) after ${GILD_TRIGGER_THRESHOLD} triggers.`;
  }
  const parts: string[] = [];
  if (row.cover) parts.push(`+${row.cover} Cover`);
  if (row.damage) parts.push(`${row.damage} DMG`);
  if (row.healing) parts.push(`+${row.healing} Heal`);
  if (row.drawn) parts.push(`+${row.drawn} Draw`);
  if (row.wingbeats) parts.push(`+${row.wingbeats} Wingbeat`);
  if (row.resonance) parts.push(`+${row.resonance} Resonance`);
  if (row.scrap) parts.push(`+${row.scrap} Scrap`);
  if (row.skySaved) parts.push(`${row.skySaved} Sky Guard`);
  const tally = `Triggered ${row.triggers}×${parts.length ? ` · ${parts.join(' · ')}` : ''}`;
  return gilded
    ? `★ Gilded Waymark+ · ${tally}`
    : `${tally} (${Math.min(row.triggers, GILD_TRIGGER_THRESHOLD)}/${GILD_TRIGGER_THRESHOLD} to Gild ★)`;
}

export function getMvpWaymarkForRun(
  runKey: string,
  ownedIds: string[],
): { id: string; name: string; triggers: number; summary: string; gilded: boolean } | undefined {
  const ledger = getRelicRunLedger(runKey);
  const candidates = [...new Set([...ownedIds, ...Object.keys(ledger.contributions)])];
  let best: { id: string; score: number; triggers: number } | undefined;
  for (const id of candidates) {
    const row = ledger.contributions[id];
    const mark = alphaRouteMarkLibrary.get(id);
    if (!mark) continue;
    const triggers = row?.triggers ?? 0;
    const score = triggers * 10
      + (row?.cover ?? 0) * 1.5
      + (row?.damage ?? 0) * 2
      + (row?.healing ?? 0) * 2.5
      + (row?.drawn ?? 0) * 4
      + (row?.wingbeats ?? 0) * 5
      + (row?.resonance ?? 0) * 3
      + (row?.scrap ?? 0) * 0.5
      + (ledger.gildedWaymarks.includes(id) ? 12 : 0);
    if (!best || score > best.score) best = { id, score, triggers };
  }
  if (!best) return undefined;
  const mark = alphaRouteMarkLibrary.get(best.id);
  if (!mark) return undefined;
  return {
    id: mark.id,
    name: mark.name,
    triggers: best.triggers,
    summary: formatWaymarkStatsSummary(runKey, mark.id),
    gilded: ledger.gildedWaymarks.includes(mark.id),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. SUPPLY+ TEMPERING & REFILLABLE CANTEEN CHARGES
// ─────────────────────────────────────────────────────────────────────────────

const CANTEEN_REFILLABLE_IDS = new Set(['thermos_lid', 'warm_broth', 'seed_packet', 'clean_bandage']);

export function isSupplyTempered(runKey: string, supplyId: string): boolean {
  return getRelicRunLedger(runKey).temperedSupplies.includes(supplyId);
}

export function temperPackedSupplies(runKey: string, supplyIds: string[]): string[] {
  const ledger = getRelicRunLedger(runKey);
  const newlyTempered: string[] = [];
  for (const id of supplyIds) {
    if (!id) continue;
    if (!ledger.temperedSupplies.includes(id)) {
      ledger.temperedSupplies.push(id);
      newlyTempered.push(id);
    }
    if (CANTEEN_REFILLABLE_IDS.has(id) && !ledger.canteenSecondSipReady.includes(id)) {
      ledger.canteenSecondSipReady.push(id);
    }
  }
  if (newlyTempered.length > 0 || supplyIds.some((id) => CANTEEN_REFILLABLE_IDS.has(id))) {
    saveRelicRunLedger(ledger);
  }
  return newlyTempered;
}

export function consumeTemperedOrCanteenSupply(
  runKey: string,
  supplyId: string,
): { wasTempered: boolean; retainForSecondSip: boolean } {
  const ledger = getRelicRunLedger(runKey);
  const wasTempered = ledger.temperedSupplies.includes(supplyId);
  if (!wasTempered) return { wasTempered: false, retainForSecondSip: false };
  const sipIdx = ledger.canteenSecondSipReady.indexOf(supplyId);
  if (sipIdx >= 0) {
    ledger.canteenSecondSipReady.splice(sipIdx, 1);
    const tempIdx = ledger.temperedSupplies.indexOf(supplyId);
    if (tempIdx >= 0) ledger.temperedSupplies.splice(tempIdx, 1);
    saveRelicRunLedger(ledger);
    return { wasTempered: true, retainForSecondSip: true };
  }
  const tempIdx = ledger.temperedSupplies.indexOf(supplyId);
  if (tempIdx >= 0) ledger.temperedSupplies.splice(tempIdx, 1);
  saveRelicRunLedger(ledger);
  return { wasTempered: true, retainForSecondSip: false };
}

export function temperedBonusEffectsForSupply(supply: RuntimeSupply): string[] {
  switch (supply.category) {
    case 'snack': return ['gainCover(4)', 'healCohesion(2)'];
    case 'flare': return ['gainResonance(1)', 'damageAll(3)'];
    case 'tool': return ['applyWinded(1)', 'gainCover(3)'];
    case 'call': return ['gainWingbeat(1)', 'draw(1)'];
    default: return ['gainCover(3)'];
  }
}

export function waymarkSalvageScrap(mark: RuntimeRouteMark | undefined): number {
  if (!mark) return 25;
  switch (mark.rarity) {
    case 'boss': return 75;
    case 'rare': return 55;
    case 'uncommon': return 38;
    default: return 24;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. WAYMARK FAMILY SET RESONANCE (2-PIECE & 4-PIECE BONUSES)
// ─────────────────────────────────────────────────────────────────────────────

export interface FamilyResonanceEntry {
  family: RuntimeRouteMark['family'];
  label: string;
  count: number;
  tier: 0 | 2 | 4;
  accent: number;
  bonusSummary: string;
  nextSummary?: string;
}

const FAMILY_BONUSES: Record<RuntimeRouteMark['family'], { two: string; four: string; accent: number }> = {
  safety: {
    two: '2pc Shelter: Start combat with +4 Cover',
    four: '4pc Shelter: Start combat with +8 Cover & +1 Sky Guard',
    accent: 0x8fd6a0,
  },
  molt: {
    two: '2pc Molt: Enter Molt grants +2 Flow & +3 Cover',
    four: '4pc Molt: Enter Molt also grants +1 Wingbeat & +1 Draw',
    accent: 0xff9b6a,
  },
  suit: {
    two: '2pc Suit: 3rd card each turn grants +2 Cover & +1 Flow',
    four: '4pc Suit: 3rd card also grants +1 Resonance & 4 DMG',
    accent: 0xc9a6ff,
  },
  economy: {
    two: '2pc Economy: -15% Market Waymark cost & +Cover per 40 Scrap',
    four: '4pc Economy: +6 Scrap per victory & double Scrap-Cover',
    accent: 0xe8c24a,
  },
  route: {
    two: '2pc Tempo: All packed Supplies are always PRIMED!',
    four: '4pc Tempo: All Supplies PRIMED + Draw 1 on Turn 1',
    accent: 0x7ab8d6,
  },
  bossPrep: {
    two: '2pc Boss: +6 Cover & +1 Resonance in Rival/Boss fights',
    four: '4pc Boss: +12 Cover & +1 Wingbeat on Turn 1 vs Bosses',
    accent: 0xff6b57,
  },
};

export function computeFamilyResonance(
  routeMarkIds: string[],
  capstone?: Capstone,
): FamilyResonanceEntry[] {
  const counts = new Map<RuntimeRouteMark['family'], number>();
  const allMarks: RuntimeRouteMark[] = [
    ...capstoneMarks(capstone),
    ...routeMarkIds.flatMap((id) => {
      const m = alphaRouteMarkLibrary.get(id);
      return m ? [m] : [];
    }),
  ];
  for (const m of allMarks) {
    counts.set(m.family, (counts.get(m.family) ?? 0) + 1);
  }
  const out: FamilyResonanceEntry[] = [];
  for (const [family, count] of counts.entries()) {
    const def = FAMILY_BONUSES[family];
    if (!def) continue;
    const tier: 0 | 2 | 4 = count >= 4 ? 4 : count >= 2 ? 2 : 0;
    out.push({
      family,
      label: routeMarkFamilyLabel(family),
      count,
      tier,
      accent: def.accent,
      bonusSummary: tier === 4 ? def.four : tier === 2 ? def.two : `${count}/2 ${routeMarkFamilyLabel(family)} for Set Resonance`,
      nextSummary: tier === 0 ? def.two : tier === 2 ? def.four : undefined,
    });
  }
  return out.sort((a, b) => b.count - a.count);
}

export function activeFamilyTier(routeMarkIds: string[], family: RuntimeRouteMark['family'], capstone?: Capstone): 0 | 2 | 4 {
  const found = computeFamilyResonance(routeMarkIds, capstone).find((r) => r.family === family);
  return found?.tier ?? 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. PROCEDURAL WEBAUDIO FAMILY STINGERS & ITEM FOLEY
// ─────────────────────────────────────────────────────────────────────────────

let sharedAudioCtx: AudioContext | undefined;

function getSafeAudioContext(): AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    // Same key and value as the Mute setting.
    if (safeStorageGet('birdsquad.audioMuted') === '1') return undefined;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return undefined;
    sharedAudioCtx ??= new Ctor();
    if (sharedAudioCtx.state === 'suspended') return undefined;
    return sharedAudioCtx;
  } catch {
    return undefined;
  }
}

export function playRelicFamilyStinger(family: string, gilded = false) {
  const ctx = getSafeAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notesByFamily: Record<string, [number, number, OscillatorType]> = {
      safety: [392, 587.33, 'triangle'],
      economy: [659.25, 987.77, 'sine'],
      molt: [440, 659.25, 'sawtooth'],
      suit: [523.25, 783.99, 'triangle'],
      route: [587.33, 880, 'sine'],
      bossPrep: [293.66, 587.33, 'triangle'],
      boss: [261.63, 523.25, 'triangle'],
    };
    const [f1, f2, wave] = notesByFamily[family] ?? [493.88, 739.99, 'triangle'];
    const freqs = gilded ? [f1, f2, f2 * 1.5] : [f1, f2];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave === 'sawtooth' ? 'triangle' : wave;
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      gain.gain.setValueAtTime(0.0001, now + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.042, now + i * 0.045 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.24);
    });
  } catch {
    // Ignore audio context scheduling errors.
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. VISCERAL COMBAT & ROUTE CEREMONIES, COMETS & BESPOKE PROJECTILES
// ─────────────────────────────────────────────────────────────────────────────

const rackSlotPositions = new WeakMap<Phaser.Scene, Map<string, { x: number; y: number }>>();

export function getWaymarkRackPosition(scene: Phaser.Scene, markId: string): { x: number; y: number } | undefined {
  return rackSlotPositions.get(scene)?.get(markId);
}

export function fireWaymarkTriggerComet(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container | undefined,
  mark: RuntimeRouteMark,
  targetX: number,
  targetY: number,
  gilded = false,
) {
  playRelicFamilyStinger(mark.family, gilded);
  if (prefersReducedMotion() || prefersLeanEffects()) return;
  const origin = getWaymarkRackPosition(scene, mark.id) ?? { x: 980, y: 112 };
  const accent = gilded ? 0xffe29a : routeMarkAccent(mark);
  const host = layer?.active ? layer : undefined;

  const ring = scene.add.circle(origin.x, origin.y, 16, accent, 0.22).setStrokeStyle(2, accent, 0.95);
  if (host) host.add(ring);
  scene.tweens.add({
    targets: ring,
    scale: 1.85,
    alpha: 0,
    duration: 360,
    ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });

  const comet = scene.add.circle(origin.x, origin.y, gilded ? 6 : 4.5, accent, 0.96)
    .setBlendMode(Phaser.BlendModes.ADD);
  const trail = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  if (host) host.add([trail, comet]);
  const ctrlX = (origin.x + targetX) / 2;
  const ctrlY = Math.min(origin.y, targetY) - 48;
  const curve = new Phaser.Curves.QuadraticBezier(
    new Phaser.Math.Vector2(origin.x, origin.y),
    new Phaser.Math.Vector2(ctrlX, ctrlY),
    new Phaser.Math.Vector2(targetX, targetY),
  );
  const state = { t: 0 };
  scene.tweens.add({
    targets: state,
    t: 1,
    duration: 320,
    ease: 'Cubic.easeOut',
    onUpdate: () => {
      if (!comet.active) return;
      const p = curve.getPoint(state.t);
      const prev = curve.getPoint(Math.max(0, state.t - 0.16));
      comet.setPosition(p.x, p.y);
      trail.clear().lineStyle(gilded ? 3.2 : 2.4, accent, 0.72 * (1 - state.t * 0.4))
        .lineBetween(prev.x, prev.y, p.x, p.y);
    },
    onComplete: () => {
      trail.destroy();
      comet.destroy();
      if (!scene.sys?.isActive()) return;
      const impact = scene.add.circle(targetX, targetY, 10, accent, 0.45).setBlendMode(Phaser.BlendModes.ADD);
      if (host?.active) host.add(impact);
      scene.tweens.add({
        targets: impact,
        scale: 2.8,
        alpha: 0,
        duration: 260,
        ease: 'Quad.easeOut',
        onComplete: () => impact.destroy(),
      });
    },
  });
}

export function fireBespokeSupplyBattleVfx(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container | undefined,
  supply: RuntimeSupply,
  targetPos: { x: number; y: number } | undefined,
  repeats: number,
  tempered: boolean,
) {
  playRelicFamilyStinger(supply.category === 'flare' ? 'molt' : supply.category === 'tool' ? 'economy' : 'safety', tempered);
  if (prefersReducedMotion() || prefersLeanEffects()) return;
  const host = layer?.active ? layer : undefined;
  const accent = tempered ? 0x7ef7b8 : supplyAccent(supply);
  const offensive = ['damageNow', 'antiCover', 'tellControl', 'burstNow'].includes(supply.answerType);
  const dest = offensive && targetPos ? targetPos : { x: FLOCK_FX_X, y: FLOCK_FX_Y - 12 };

  for (let r = 0; r < Math.min(3, repeats); r += 1) {
    scene.time.delayedCall(r * 130, () => {
      if (!scene.sys?.isActive()) return;
      if (offensive && targetPos) {
        const orb = scene.add.circle(FLOCK_FX_X + 36, FLOCK_FX_Y - 18, tempered ? 7 : 5.5, accent, 0.96)
          .setStrokeStyle(1.5, 0xfff3c4, 0.9);
        const arc = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
        if (host?.active) host.add([arc, orb]);
        const curve = new Phaser.Curves.QuadraticBezier(
          new Phaser.Math.Vector2(FLOCK_FX_X + 36, FLOCK_FX_Y - 18),
          new Phaser.Math.Vector2((FLOCK_FX_X + dest.x) / 2, Math.min(FLOCK_FX_Y, dest.y) - (supply.category === 'flare' ? 120 : 68)),
          new Phaser.Math.Vector2(dest.x, dest.y),
        );
        const prog = { t: 0 };
        scene.tweens.add({
          targets: prog,
          t: 1,
          duration: 250,
          ease: 'Quad.easeIn',
          onUpdate: () => {
            if (!orb.active) return;
            const pt = curve.getPoint(prog.t);
            const tail = curve.getPoint(Math.max(0, prog.t - 0.2));
            orb.setPosition(pt.x, pt.y);
            arc.clear().lineStyle(3, accent, 0.78).lineBetween(tail.x, tail.y, pt.x, pt.y);
          },
          onComplete: () => {
            arc.destroy();
            orb.destroy();
            if (!scene.sys?.isActive()) return;
            const burst = scene.add.circle(dest.x, dest.y, 14, accent, 0.42).setStrokeStyle(2.2, 0xffe7a8, 0.92).setBlendMode(Phaser.BlendModes.ADD);
            if (host?.active) host.add(burst);
            scene.tweens.add({ targets: burst, scale: supply.category === 'flare' ? 4.2 : 2.9, alpha: 0, duration: 320, ease: 'Cubic.easeOut', onComplete: () => burst.destroy() });
          },
        });
      } else {
        for (let k = 0; k < 2; k += 1) {
          const ring = scene.add.ellipse(FLOCK_FX_X, FLOCK_FX_Y + 12 - k * 18, 86, 32, accent, 0.16)
            .setStrokeStyle(2, accent, 0.85).setBlendMode(Phaser.BlendModes.ADD);
          if (host?.active) host.add(ring);
          scene.tweens.add({
            targets: ring,
            y: ring.y - 44,
            scaleX: 1.38,
            scaleY: 1.24,
            alpha: 0,
            duration: 420 + k * 90,
            ease: 'Sine.easeOut',
            onComplete: () => ring.destroy(),
          });
        }
      }
    });
  }
}

export function presentWaymarkDiscoveryBanner(
  scene: Phaser.Scene,
  mark: RuntimeRouteMark,
  opts: { replacedName?: string; salvageScrap?: number; gilded?: boolean } = {},
) {
  if (!scene.sys?.isActive()) return;
  playRelicFamilyStinger(mark.family, Boolean(opts.gilded || mark.rarity === 'boss' || mark.rarity === 'rare'));
  const accent = opts.gilded ? 0xffe29a : routeMarkAccent(mark);
  const banner = scene.add.container(GAME_WIDTH / 2, 148).setDepth(180).setName('waymark-discovery-ceremony');
  const plate = scene.add.rectangle(0, 0, 520, 64, 0x07121e, 0.96)
    .setRounded(10).setStrokeStyle(1.8, accent, 0.92);
  const topLine = scene.add.rectangle(0, -30, 488, 2, 0xffe6a8, 0.72);
  const badgeCircle = scene.add.circle(-222, 0, 22, 0x0d1f30, 0.96).setStrokeStyle(1.5, accent, 0.9);
  banner.add([plate, topLine, badgeCircle]);

  const artKey = waymarkCompactArtAssets[mark.id]?.key;
  if (artKey && scene.textures.exists(artKey)) {
    setTextureFilter(scene.textures.get(artKey), Phaser.Textures.FilterMode.LINEAR);
    banner.add(scene.add.image(-222, 0, artKey).setDisplaySize(36, 36));
  } else {
    banner.add(scene.add.text(-222, 0, waymarkGlyph(mark), {
      fontFamily: UI_FONT, fontSize: '20px', fontStyle: UI_BOLD, color: UI_GOLD, resolution: 2,
    }).setOrigin(0.5));
  }

  const eyebrow = opts.gilded
    ? `★ WAYMARK GILDED (+50% POTENCY): ${mark.name}`
    : `WAYMARK PINNED: ${mark.name}`;
  const sub = opts.replacedName
    ? `Replaced ${opts.replacedName} (+${opts.salvageScrap ?? 25} Salvage Scrap)`
    : `${routeMarkFamilyLabel(mark.family)} · ${mark.rarity.toUpperCase()}`;

  banner.add([
    scene.add.text(-188, -11, eyebrow, {
      fontFamily: UI_FONT, fontSize: '19px', fontStyle: UI_BOLD, color: '#ffe6a8', resolution: 2, maxLines: 1,
    }).setOrigin(0, 0.5),
    scene.add.text(-188, 12, sub, {
      fontFamily: UI_FONT, fontSize: '18px', color: '#bfe8f4', resolution: 2, maxLines: 1,
    }).setOrigin(0, 0.5),
  ]);

  if (prefersReducedMotion()) {
    scene.time.delayedCall(1800, () => { if (banner.active) banner.destroy(true); });
    return;
  }
  banner.setAlpha(0).setScale(0.92);
  scene.tweens.add({
    targets: banner,
    alpha: 1,
    scale: 1,
    y: 154,
    duration: 240,
    ease: 'Back.easeOut',
    onComplete: () => {
      scene.time.delayedCall(1900, () => {
        if (!banner.active) return;
        scene.tweens.add({
          targets: banner,
          alpha: 0,
          y: 132,
          scale: 0.94,
          duration: 280,
          ease: 'Cubic.easeIn',
          onComplete: () => banner.destroy(true),
        });
      });
    },
  });
}

export function presentRouteTriggerToast(
  scene: Phaser.Scene,
  mark: RuntimeRouteMark,
  summaryText: string,
  stackIndex = 0,
) {
  if (!scene.sys?.isActive()) return;
  playRelicFamilyStinger(mark.family, false);
  const accent = routeMarkAccent(mark);
  const y = 114 + stackIndex * 52;
  const toast = scene.add.container(GAME_WIDTH - 238, y).setDepth(170).setName('route-waymark-trigger-toast');
  const bg = scene.add.rectangle(0, 0, 412, 46, 0x081523, 0.96).setRounded(8).setStrokeStyle(1.5, accent, 0.9);
  toast.add(bg);
  const artKey = waymarkCompactArtAssets[mark.id]?.key;
  if (artKey && scene.textures.exists(artKey)) {
    setTextureFilter(scene.textures.get(artKey), Phaser.Textures.FilterMode.LINEAR);
    toast.add(scene.add.image(-180, 0, artKey).setDisplaySize(30, 30));
  }
  toast.add(scene.add.text(-156, 0, `${mark.name}: ${summaryText}`, {
    fontFamily: UI_FONT, fontSize: '18px', fontStyle: UI_BOLD, color: '#ffe7a8', resolution: 2,
    wordWrap: { width: 348 }, maxLines: 1,
  }).setOrigin(0, 0.5));

  if (prefersReducedMotion()) {
    scene.time.delayedCall(1600, () => { if (toast.active) toast.destroy(true); });
    return;
  }
  toast.setAlpha(0).setX(GAME_WIDTH - 196);
  scene.tweens.add({
    targets: toast,
    alpha: 1,
    x: GAME_WIDTH - 238,
    duration: 210,
    ease: 'Cubic.easeOut',
    onComplete: () => {
      scene.time.delayedCall(1650, () => {
        if (!toast.active) return;
        scene.tweens.add({
          targets: toast,
          alpha: 0,
          y: y - 14,
          duration: 240,
          onComplete: () => toast.destroy(true),
        });
      });
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. ALWAYS-VISIBLE LIVE HUD WAYMARK RACK & BATTLEFIELD SUPPLY QUICK-BELT
// ─────────────────────────────────────────────────────────────────────────────

export interface BattleRelicBeltHost extends Phaser.Scene {
  mode: string;
  root: Phaser.GameObjects.Container;
  fxLayer: Phaser.GameObjects.Container;
  routeMarks: string[];
  runSupplies: string[];
  runSupplyCapacity: number;
  runStartedAtMs: number;
  scrap: number;
  energy: number;
  spark: number;
  turn: number;
  cardsPlayedThisTurn: number;
  combatIntroActive?: boolean;
  combatAnimationPending?: boolean;
  waymarkDrawerOpen?: boolean;
  supplyDrawerOpen?: boolean;
  inspectOverlay?: unknown;
  pauseOverlayOpen?: boolean;
  settingsOverlayOpen?: boolean;
  flyway?: { capstone?: Capstone };
  flock: { hp: number; maxHp: number; block: number; weak: number; frail: number; fouled: number; exposed: boolean; molt: boolean; flow: number; flowMax: number };
  enemies: Array<{ id: string; name: string; hp: number; maxHp: number; block: number; weak: number }>;
  selectedEnemyId?: string;
  completedRouteNodeIds: string[];
  pendingSupplyRepeats?: number;
  getSelectedCard?: () => { id: string; type: string; runtime?: { suit?: string | null; effects?: string[] } } | undefined;
  toggleBattleWaymarks?: (focusId?: string) => void;
  toggleBattleSupplyDrawer?: (keyboard?: boolean) => void;
  useSupply?: (index: number) => void;
  checkSupplyCondition?: (cond: string) => boolean;
  markFiredThisCombat?: Set<string>;
  markFiredThisTurn?: Set<string>;
  buildTooltip?: (title: string, body: string, x: number, y: number) => Phaser.GameObjects.Container;
}

const quickBeltArmedByScene = new WeakMap<Phaser.Scene, number | undefined>();

export function clearQuickBeltArmed(scene: Phaser.Scene) {
  quickBeltArmedByScene.delete(scene);
}

export function isSupplyPrimedInContext(
  supply: RuntimeSupply,
  routeMarkIds: string[],
  capstone: Capstone | undefined,
  checkCondition: (cond: string) => boolean,
): { primed: boolean; neededNodeType?: string } {
  const condEffects = supply.effects.filter((e) => e.startsWith('if visitedNodeType('));
  if (!condEffects.length) return { primed: false };
  const match = /visitedNodeType\(([a-zA-Z0-9_]+)\)/.exec(condEffects[0]);
  const neededNodeType = match?.[1];
  if (activeFamilyTier(routeMarkIds, 'route', capstone) >= 2) {
    return { primed: true, neededNodeType };
  }
  const primed = neededNodeType ? checkCondition(`visitedNodeType(${neededNodeType})`) : false;
  return { primed, neededNodeType };
}

export function supplyMatchesCombatDanger(supply: RuntimeSupply, host: BattleRelicBeltHost): boolean {
  const aliveEnemies = host.enemies.filter((e) => e.hp > 0);
  switch (supply.answerType) {
    case 'antiCover':
      return aliveEnemies.some((e) => e.block >= 6);
    case 'openSkySafety':
      return host.cardsPlayedThisTurn >= 3;
    case 'healNow':
      return host.flock.hp <= host.flock.maxHp * 0.58;
    case 'cleanseNow':
      return host.flock.weak > 0 || host.flock.frail > 0 || host.flock.fouled > 0 || host.flock.exposed;
    case 'wingbeatNow':
      return host.energy === 0;
    case 'moltNow':
      return !host.flock.molt;
    default:
      return false;
  }
}

function cardWillTriggerMark(
  mark: RuntimeRouteMark,
  card: { id: string; type: string; runtime?: { suit?: string | null; effects?: string[] } } | undefined,
  host: BattleRelicBeltHost,
  spent: boolean,
): boolean {
  if (!card || spent) return false;
  const suitMatch = /^onSuitPlayed\(([^)]+)\)$/.exec(mark.trigger)?.[1];
  if (suitMatch && card.runtime?.suit === suitMatch) return true;
  const nth = Number(/^onNthCardThisTurn\((\d+)\)$/.exec(mark.trigger)?.[1] || 0);
  if (nth > 0 && host.cardsPlayedThisTurn + 1 === nth) return true;
  if (mark.trigger === 'onEnterMolt' && !host.flock.molt && (card.type === 'molt' || card.runtime?.effects?.some((e) => e.includes('enterMolt')))) {
    return true;
  }
  if (mark.trigger === 'onHealFlock' && card.runtime?.effects?.some((e) => /\bheal\(/.test(e))) {
    return true;
  }
  if (mark.trigger === 'onResonanceSpent' && host.spark > 0 && card.runtime?.effects?.some((e) => /\b(?:spendResonance|resonanceBurst)\(/.test(e))) {
    return true;
  }
  return false;
}

/** Quick Supplies share the strip under the HUD with the Waymark rack, clear of the hand's page buttons. */
const quickSupplyPoint = (slot: number) => ({ x: 44 + slot * 66, y: 120 });

export function renderBattleRelicAndSupplyHud(
  host: BattleRelicBeltHost,
  seed: string,
  roostHovered = false,
) {
  host.root.getByName('battle-live-relic-belt')?.destroy(true);
  if (
    host.mode !== 'battle'
    || host.waymarkDrawerOpen
    || host.supplyDrawerOpen
    || Boolean(host.inspectOverlay)
    || host.pauseOverlayOpen
    || host.settingsOverlayOpen
  ) {
    return;
  }

  const container = host.add.container(0, 0).setName('battle-live-relic-belt');
  host.root.add(container);

  const runKey = makeRelicRunKey(host.runStartedAtMs, seed);
  const capstoneList = capstoneMarks(host.flyway?.capstone);
  const ownedMarks = [
    ...capstoneList,
    ...host.routeMarks.flatMap((id) => {
      const m = alphaRouteMarkLibrary.get(id);
      return m ? [m] : [];
    }),
  ];

  const posMap = new Map<string, { x: number; y: number }>();
  rackSlotPositions.set(host, posMap);

  const selectedCard = host.getSelectedCard?.();
  const activeTooltips: Phaser.GameObjects.Container[] = [];
  const showTip = (title: string, body: string, tx: number, ty: number) => {
    activeTooltips.splice(0).forEach((t) => t.destroy(true));
    if (host.buildTooltip) {
      const tip = host.buildTooltip(title, body, tx, ty);
      activeTooltips.push(tip);
    }
  };
  const clearTips = () => activeTooltips.splice(0).forEach((t) => t.destroy(true));

  // ── A. Live Waymark Rack (x = 744..1016, y = 114 when enemy beat idle) ──
  const beatBusy = Boolean(host.combatAnimationPending);
  if (ownedMarks.length > 0 && !beatBusy) {
    const startX = 748;
    const rackY = 114;
    const spacing = 35;
    const resonance = computeFamilyResonance(host.routeMarks, host.flyway?.capstone).filter((r) => r.tier >= 2);

    ownedMarks.slice(0, 8).forEach((mark, idx) => {
      const mx = startX + idx * spacing;
      posMap.set(mark.id, { x: mx, y: rackY });
      const gilded = isWaymarkGilded(runKey, mark.id);
      const spentCombat = host.markFiredThisCombat?.has(mark.id) ?? false;
      const spentTurn = host.markFiredThisTurn?.has(mark.id) ?? false;
      const spent = spentCombat || spentTurn;
      const roostMatch = roostHovered && !spent && (
        mark.trigger === 'onRoostWithWingbeat' && host.energy > 0
        || mark.trigger === 'onRoostWithCardsInHand'
        || mark.trigger === 'onTurnEndNoOverextension' && host.cardsPlayedThisTurn <= 3
        || (/^onLowCardTurn\((\d+)\)$/.test(mark.trigger) && host.cardsPlayedThisTurn >= 1 && host.cardsPlayedThisTurn <= Number(/^onLowCardTurn\((\d+)\)$/.exec(mark.trigger)?.[1] || 2))
      );
      const cardMatch = cardWillTriggerMark(mark, selectedCard, host, spent);
      const hot = cardMatch || roostMatch;
      const accent = gilded ? 0xffe29a : routeMarkAccent(mark);

      const g = host.add.graphics();
      if (hot) {
        g.fillStyle(0xffe29a, 0.24).fillCircle(mx, rackY, 19);
        g.lineStyle(2, 0xffe7a8, 0.98).strokeRoundedRect(mx - 15, rackY - 15, 30, 30, 6);
      }
      g.fillStyle(spent ? 0x0b121a : 0x0c1a28, spent ? 0.68 : 0.94)
        .fillRoundedRect(mx - 14, rackY - 14, 28, 28, 6);
      g.lineStyle(gilded ? 1.8 : 1.3, spent ? 0x465866 : accent, spent ? 0.45 : 0.9)
        .strokeRoundedRect(mx - 14, rackY - 14, 28, 28, 6);

      // Progress pips for Nth-card Waymarks (pure Graphics — no tiny text!)
      const nthTarget = Number(/^onNthCardThisTurn\((\d+)\)$/.exec(mark.trigger)?.[1] || 0);
      if (nthTarget > 0 && nthTarget <= 5 && !spent) {
        for (let p = 0; p < nthTarget; p += 1) {
          const px = mx - ((nthTarget - 1) * 5) / 2 + p * 5;
          const lit = p < host.cardsPlayedThisTurn;
          g.fillStyle(lit ? 0xffe29a : 0x2c4152, 0.95).fillCircle(px, rackY + 11, 1.8);
        }
      }
      // Gilded 4-point crown gem in upper-right corner
      if (gilded) {
        g.fillStyle(0xffe29a, 0.98)
          .fillTriangle(mx + 11, rackY - 15, mx + 14, rackY - 11, mx + 11, rackY - 7)
          .fillTriangle(mx + 11, rackY - 15, mx + 8, rackY - 11, mx + 11, rackY - 7);
      }
      container.add(g);

      const artAsset = waymarkCompactArtAssets[mark.id];
      if (artAsset && host.textures.exists(artAsset.key)) {
        setTextureFilter(host.textures.get(artAsset.key), Phaser.Textures.FilterMode.LINEAR);
        const img = host.add.image(mx, rackY - (nthTarget > 0 && !spent ? 1 : 0), artAsset.key)
          .setDisplaySize(22, 22)
          .setAlpha(spent ? 0.42 : 0.98);
        if (spent) img.setTint(0x7d8f9c);
        container.add(img);
      } else {
        if (artAsset && !host.load.isLoading()) {
          host.load.image(artAsset.key, artAsset.url);
          host.load.once(Phaser.Loader.Events.COMPLETE, () => { if (host.sys?.isActive()) host.events.emit('relic-art-loaded'); });
          host.load.start();
        }
        const dot = host.add.circle(mx, rackY, 5.5, accent, spent ? 0.38 : 0.92);
        container.add(dot);
      }

      const hit = host.add.rectangle(mx, rackY, 32, 32, 0x000000, 0.001)
        .setInteractive({ useHandCursor: true })
        .setName(`hud-live-waymark-${mark.id}`);
      hit.on('pointerover', () => {
        const famRes = computeFamilyResonance(host.routeMarks, host.flyway?.capstone).find((r) => r.family === mark.family);
        const statusLine = spent
          ? 'Status: Spent for this beat/combat'
          : hot
            ? 'Status: ★ TRIGGERS ON THIS ACTION!'
            : nthTarget > 0
              ? `Status: Armed (${Math.min(host.cardsPlayedThisTurn, nthTarget)}/${nthTarget} cards this turn)`
              : 'Status: Armed & watching';
        const resLine = famRes ? `\nResonance (${famRes.count} ${famRes.label}): ${famRes.bonusSummary}` : '';
        const impactLine = `\n${formatWaymarkStatsSummary(runKey, mark.id)}`;
        showTip(
          gilded ? `${mark.name} ★ Gilded` : mark.name,
          `${statusLine}\n${mark.description}${resLine}${impactLine}`,
          mx,
          rackY + 26,
        );
      });
      hit.on('pointerout', clearTips);
      hit.on('pointerdown', () => {
        clearTips();
        host.toggleBattleWaymarks?.(mark.id);
      });
      container.add(hit);
    });

    // Family Resonance Medallion beside the Waymark strip
    if (resonance.length > 0) {
      const rx = startX + Math.min(ownedMarks.length, 8) * spacing + 10;
      const rg = host.add.graphics();
      rg.fillStyle(0x102334, 0.95).fillCircle(rx, rackY, 13);
      rg.lineStyle(1.8, resonance[0].accent, 0.95).strokeCircle(rx, rackY, 13);
      rg.fillStyle(0xffe29a, 0.96)
        .fillTriangle(rx, rackY - 6, rx + 5, rackY, rx, rackY + 6)
        .fillTriangle(rx, rackY - 6, rx - 5, rackY, rx, rackY + 6);
      const rHit = host.add.circle(rx, rackY, 15, 0x000000, 0.001).setInteractive({ useHandCursor: true }).setName('hud-waymark-resonance-crest');
      rHit.on('pointerover', () => {
        showTip(
          'Active Waymark Resonance',
          resonance.map((r) => `• ${r.bonusSummary}`).join('\n'),
          rx,
          rackY + 26,
        );
      });
      rHit.on('pointerout', clearTips);
      rHit.on('pointerdown', () => { clearTips(); host.toggleBattleWaymarks?.(); });
      container.add([rg, rHit]);
    }
  }

  // ── B. Battlefield Supply Quick-Belt (under the HUD, left) ──
  const capacity = Math.min(4, Math.max(2, host.runSupplyCapacity || 2));
  const armedIdx = quickBeltArmedByScene.get(host);
  if (armedIdx !== undefined && !host.runSupplies[armedIdx]) {
    quickBeltArmedByScene.delete(host);
  }
  const activeArmed = quickBeltArmedByScene.get(host);

  for (let slot = 0; slot < capacity; slot += 1) {
    const { x: sx, y: sy } = quickSupplyPoint(slot);
    const supplyId = host.runSupplies[slot];
    const supply = supplyId ? alphaSupplyLibrary.get(supplyId) : undefined;

    // The HUD already counts open slots.
    if (!supply) continue;
    const sg = host.add.graphics();

    const usable = supply.timing !== 'route' && !host.combatAnimationPending;
    const tempered = isSupplyTempered(runKey, supply.id);
    const { primed, neededNodeType } = isSupplyPrimedInContext(
      supply,
      host.routeMarks,
      host.flyway?.capstone,
      (c) => host.checkSupplyCondition?.(c) ?? false,
    );
    const dangerMatch = usable && supplyMatchesCombatDanger(supply, host);
    const isArmed = activeArmed === slot;
    const accent = isArmed ? 0xffe29a : primed ? 0xffcf6b : tempered ? 0x7ef7b8 : supplyAccent(supply);

    if (isArmed || dangerMatch || primed) {
      sg.fillStyle(accent, isArmed ? 0.28 : dangerMatch ? 0.2 : 0.14).fillCircle(sx, sy, 23);
    }
    sg.fillStyle(usable ? 0x0d1c2b : 0x091119, usable ? 0.95 : 0.62)
      .fillRoundedRect(sx - 18, sy - 18, 36, 36, 8);
    sg.lineStyle(isArmed ? 2.4 : primed || tempered ? 1.8 : 1.3, usable ? accent : 0x465866, usable ? 0.95 : 0.45)
      .strokeRoundedRect(sx - 18, sy - 18, 36, 36, 8);

    // Primed golden starburst diamond (top-left)
    if (primed) {
      sg.fillStyle(0xffe29a, 0.98)
        .fillTriangle(sx - 13, sy - 19, sx - 9, sy - 14, sx - 13, sy - 9)
        .fillTriangle(sx - 13, sy - 19, sx - 17, sy - 14, sx - 13, sy - 9);
    }
    // Tempered Supply+ emerald-gold cross (top-right)
    if (tempered) {
      sg.fillStyle(0x7ef7b8, 0.98)
        .fillRect(sx + 10, sy - 17, 6, 2)
        .fillRect(sx + 12, sy - 19, 2, 6);
    }
    container.add(sg);

    const sAsset = supplyCompactArtAssets[supply.id];
    if (sAsset && host.textures.exists(sAsset.key)) {
      setTextureFilter(host.textures.get(sAsset.key), Phaser.Textures.FilterMode.LINEAR);
      const img = host.add.image(sx, sy, sAsset.key).setDisplaySize(28, 28).setAlpha(usable ? 0.98 : 0.48);
      container.add(img);
    } else {
      if (sAsset && !host.load.isLoading()) {
        host.load.image(sAsset.key, sAsset.url);
        host.load.once(Phaser.Loader.Events.COMPLETE, () => { if (host.sys?.isActive()) host.events.emit('relic-art-loaded'); });
        host.load.start();
      }
      container.add(host.add.circle(sx, sy, 7, accent, usable ? 0.9 : 0.4));
    }

    const hit = host.add.rectangle(sx, sy, MIN_SUPPORTED_TOUCH_TARGET, MIN_SUPPORTED_TOUCH_TARGET, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
      .setName(`hud-quick-supply-${slot}`);
    hit.on('pointerover', () => {
      const badges: string[] = [];
      if (primed) badges.push(`★ PRIMED (${neededNodeType ?? 'Route'} bonus active!)`);
      else if (neededNodeType) badges.push(`Unprimed (visit ${neededNodeType} to unlock bonus)`);
      if (tempered) badges.push(`✦ Tempered Supply+ (+Bonus Rider${CANTEEN_REFILLABLE_IDS.has(supply.id) ? ' & 2-Sip Canteen' : ''})`);
      if (dangerMatch) badges.push('⚡ Tactical Match for current threat!');
      const actionLine = !usable
        ? 'Route-only Supply (use on Route Map).'
        : isArmed
          ? 'ARMED — Click again to deploy now (or click an enemy to retarget)!'
          : 'Click once to aim & preview; click again to deploy!';
      showTip(
        tempered ? `${supply.name}+` : supply.name,
        `${supply.description}${badges.length ? `\n${badges.join('\n')}` : ''}\n${actionLine}`,
        sx + 18,
        sy - 6,
      );
    });
    hit.on('pointerout', clearTips);
    hit.on('pointerdown', () => {
      clearTips();
      if (!usable) {
        host.toggleBattleSupplyDrawer?.(false);
        return;
      }
      if (quickBeltArmedByScene.get(host) === slot) {
        quickBeltArmedByScene.delete(host);
        host.useSupply?.(slot);
      } else {
        quickBeltArmedByScene.set(host, slot);
        playRelicFamilyStinger('route', false);
        renderBattleRelicAndSupplyHud(host, seed, roostHovered);
      }
    });
    container.add(hit);
  }

  // ── C. Live Battlefield Targeting Arc & Supply Forecast Banner When Armed ──
  const armedSlot = quickBeltArmedByScene.get(host);
  const armedId = armedSlot !== undefined ? host.runSupplies[armedSlot] : undefined;
  const armedSupply = armedId ? alphaSupplyLibrary.get(armedId) : undefined;
  if (armedSupply && armedSlot !== undefined) {
    const repeats = (host.pendingSupplyRepeats ?? 0) > 0 ? 1 + (host.pendingSupplyRepeats ?? 0) : 1;
    const tempered = isSupplyTempered(runKey, armedSupply.id);
    const { primed } = isSupplyPrimedInContext(
      armedSupply,
      host.routeMarks,
      host.flyway?.capstone,
      (c) => host.checkSupplyCondition?.(c) ?? false,
    );
    const alive = host.enemies.filter((e) => e.hp > 0);
    const targetEnemy = alive.find((e) => e.id === host.selectedEnemyId) ?? alive[0];
    const allEffects = [
      ...armedSupply.effects,
      ...(tempered ? temperedBonusEffectsForSupply(armedSupply) : []),
    ];
    let singleDmg = 0;
    let pierceDmg = 0;
    let stripCover = 0;
    let aoeDmg = 0;
    for (const raw of allEffects) {
      let eff = raw;
      const cond = /^if (.+?) then (.+)$/.exec(eff);
      if (cond) {
        if (!primed && !(host.checkSupplyCondition?.(cond[1]) ?? false)) continue;
        eff = cond[2];
      }
      const p = parseEffect(eff);
      if (!p) continue;
      const v = (Number(p.args[0]) || 0) * repeats;
      if (p.name === 'damage') singleDmg += v;
      else if (p.name === 'damagePierce') pierceDmg += v;
      else if (p.name === 'damageAll') aoeDmg += v;
      else if (p.name === 'removeCover') stripCover += v;
    }

    const { x: sx, y: sy } = quickSupplyPoint(armedSlot);
    const arcG = host.add.graphics().setName('quick-supply-target-arc');
    const needsEnemy = singleDmg > 0 || pierceDmg > 0 || stripCover > 0 || armedSupply.effects.some((e) => e.includes('applyWinded'));
    let previewSummary = formatEffects(armedSupply.effects).replace(/\s+/g, ' ').trim();

    if (needsEnemy && targetEnemy) {
      const eIdx = Math.max(0, alive.indexOf(targetEnemy));
      const ex = alive.length === 1 ? 860 : 720 + eIdx * 210;
      const ey = 265;
      const curve = new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(sx + 18, sy - 6),
        new Phaser.Math.Vector2((sx + ex) / 2, sy + 8),
        new Phaser.Math.Vector2(ex, ey),
      );
      const pts = curve.getPoints(22);
      arcG.lineStyle(2.4, 0xffe29a, 0.86);
      for (let i = 0; i < pts.length - 1; i += 2) {
        arcG.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      }
      arcG.lineStyle(2, 0xffe29a, 0.92).strokeCircle(ex, ey, 22);

      const blockAfterStrip = Math.max(0, targetEnemy.block - stripCover);
      const blocked = Math.min(blockAfterStrip, singleDmg);
      const hpLoss = Math.max(0, singleDmg - blocked) + pierceDmg + Math.max(0, aoeDmg - Math.max(0, blockAfterStrip - blocked));
      const hpAfter = Math.max(0, targetEnemy.hp - hpLoss);
      previewSummary = `${targetEnemy.name}: ${hpAfter === 0 ? 'DEFEATED!' : `HP ${targetEnemy.hp} → ${hpAfter}`}${targetEnemy.block !== blockAfterStrip - blocked ? ` · Cover ${targetEnemy.block} → ${Math.max(0, blockAfterStrip - blocked)}` : ''}`;
    } else if (aoeDmg > 0) {
      previewSummary = `All Enemies: ${aoeDmg} AoE damage${repeats > 1 ? ` (×${repeats})` : ''}`;
    }
    container.add(arcG);

    const bannerY = 364;
    const bannerPlate = host.add.rectangle(GAME_WIDTH / 2, bannerY, 610, MIN_SUPPORTED_TOUCH_TARGET, 0x081523, 0.96)
      .setRounded(8).setStrokeStyle(1.5, 0xffe29a, 0.9)
      .setInteractive({ useHandCursor: true })
      .setName('quick-supply-forecast-banner');
    bannerPlate.on('pointerdown', () => {
      quickBeltArmedByScene.delete(host);
      host.useSupply?.(armedSlot);
    });
    const tags = [
      primed ? 'PRIMED' : '',
      tempered ? 'SUPPLY+' : '',
      repeats > 1 ? `×${repeats}` : '',
    ].filter(Boolean).join(' · ');
    const bannerTxt = host.add.text(
      GAME_WIDTH / 2 - 288,
      bannerY,
      `${armedSupply.name}${tags ? ` [${tags}]` : ''} → ${previewSummary}`,
      { fontFamily: UI_FONT, fontSize: '18px', fontStyle: UI_BOLD, color: '#ffe7a8', resolution: 2, wordWrap: { width: 450 }, maxLines: 1 },
    ).setOrigin(0, 0.5);
    const cancelHit = host.add.rectangle(GAME_WIDTH / 2 + 246, bannerY, 96, 32, 0x162838, 0.96)
      .setRounded(6).setStrokeStyle(1, 0x8df4ff, 0.75)
      .setInteractive({ useHandCursor: true });
    cancelHit.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation();
      quickBeltArmedByScene.delete(host);
      renderBattleRelicAndSupplyHud(host, seed, roostHovered);
    });
    const cancelLbl = host.add.text(GAME_WIDTH / 2 + 246, bannerY, 'Cancel', {
      fontFamily: UI_FONT, fontSize: '18px', fontStyle: UI_BOLD, color: '#dffbff', resolution: 2,
    }).setOrigin(0.5);
    container.add([bannerPlate, bannerTxt, cancelHit, cancelLbl]);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. ROUTE MAP HUD RACK & NODE HOVER SYNERGY CALLOUTS
// ─────────────────────────────────────────────────────────────────────────────

export interface RouteRelicHudHost extends Phaser.Scene {
  runState: {
    startedAtMs?: number;
    seed?: string;
    routeMarks: string[];
    supplies: string[];
    supplySlots?: number;
    completedRouteNodeIds: string[];
    flyway?: { capstone?: Capstone };
  };
  selectedNodeId?: string;
  pauseOverlayOpen?: boolean;
  settingsOverlayOpen?: boolean;
  deckOverlayOpen?: boolean;
  flockOverlayOpen?: boolean;
  waymarkDrawerOpen?: boolean;
  supplyDrawerOpen?: boolean;
  marketOpen?: boolean;
  nodeChoiceOpen?: boolean;
  pendingRouteReward?: unknown;
  cardPickerMode?: unknown;
  openWaymarkDrawer?: (selectId?: string) => void;
  openSupplyDrawer?: (keyboard?: boolean) => void;
}

export function renderRouteRelicAndSupplyHud(
  host: RouteRelicHudHost,
  nodes: RouteNode[],
) {
  host.children.getByName('route-live-relic-belt')?.destroy(true);
  const blocked = Boolean(
    host.pauseOverlayOpen
    || host.settingsOverlayOpen
    || host.deckOverlayOpen
    || host.flockOverlayOpen
    || host.waymarkDrawerOpen
    || host.supplyDrawerOpen
    || host.marketOpen
    || host.nodeChoiceOpen
    || host.pendingRouteReward
    || host.cardPickerMode
  );
  if (blocked) return;

  const container = host.add.container(0, 0).setDepth(18).setName('route-live-relic-belt');
  const runKey = makeRelicRunKey(host.runState.startedAtMs, host.runState.seed);
  const completedSet = new Set(host.runState.completedRouteNodeIds ?? []);
  const checkVisited = (cond: string) => {
    const m = /^visitedNodeType\(([a-zA-Z0-9_]+)\)$/.exec(cond);
    if (!m) return false;
    return nodes.some((n) => n.type === m[1] && completedSet.has(n.id));
  };

  // Render compact Supply Belt + Waymark Medallions inside top HUD bay (x = 766..1152, y = 46)
  let cursorX = 768;
  const hudY = 46;

  // Packed Supplies first (up to 3)
  host.runState.supplies.slice(0, 3).forEach((id) => {
    const supply = alphaSupplyLibrary.get(id);
    if (!supply || cursorX > 1144) return;
    const x = cursorX;
    cursorX += 34;
    const tempered = isSupplyTempered(runKey, id);
    const { primed } = isSupplyPrimedInContext(supply, host.runState.routeMarks, host.runState.flyway?.capstone, checkVisited);
    const accent = primed ? 0xffcf6b : tempered ? 0x7ef7b8 : supplyAccent(supply);

    const g = host.add.graphics();
    g.fillStyle(0x0b1826, 0.94).fillRoundedRect(x - 14, hudY - 14, 28, 28, 6);
    g.lineStyle(primed || tempered ? 1.8 : 1.2, accent, 0.9).strokeRoundedRect(x - 14, hudY - 14, 28, 28, 6);
    if (primed) {
      g.fillStyle(0xffe29a, 0.98)
        .fillTriangle(x - 10, hudY - 16, x - 7, hudY - 12, x - 10, hudY - 8)
        .fillTriangle(x - 10, hudY - 16, x - 13, hudY - 12, x - 10, hudY - 8);
    }
    if (tempered) {
      g.fillStyle(0x7ef7b8, 0.98).fillRect(x + 8, hudY - 15, 5, 1.8).fillRect(x + 9.6, hudY - 16.6, 1.8, 5);
    }
    container.add(g);

    const asset = supplyCompactArtAssets[id];
    if (asset && host.textures.exists(asset.key)) {
      setTextureFilter(host.textures.get(asset.key), Phaser.Textures.FilterMode.LINEAR);
      container.add(host.add.image(x, hudY, asset.key).setDisplaySize(21, 21));
    } else {
      container.add(host.add.circle(x, hudY, 5, accent, 0.9));
    }

    const hit = host.add.rectangle(x, hudY, 30, 30, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
      .setName(`route-hud-supply-${id}`);
    hit.on('pointerdown', () => host.openSupplyDrawer?.(false));
    container.add(hit);
  });

  if (host.runState.supplies.length > 0 && host.runState.routeMarks.length > 0 && cursorX <= 1136) {
    container.add(host.add.rectangle(cursorX - 10, hudY, 1, 22, 0x567184, 0.55));
    cursorX += 6;
  }

  const ownedMarks = [
    ...capstoneMarks(host.runState.flyway?.capstone),
    ...host.runState.routeMarks.flatMap((id) => {
      const m = alphaRouteMarkLibrary.get(id);
      return m ? [m] : [];
    }),
  ];
  ownedMarks.forEach((mark) => {
    if (cursorX > 1146) return;
    const x = cursorX;
    cursorX += 32;
    const gilded = isWaymarkGilded(runKey, mark.id);
    const accent = gilded ? 0xffe29a : routeMarkAccent(mark);
    const g = host.add.graphics();
    g.fillStyle(0x0c1a28, 0.94).fillRoundedRect(x - 13, hudY - 13, 26, 26, 6);
    g.lineStyle(gilded ? 1.8 : 1.2, accent, 0.9).strokeRoundedRect(x - 13, hudY - 13, 26, 26, 6);
    if (gilded) {
      g.fillStyle(0xffe29a, 0.98)
        .fillTriangle(x + 9, hudY - 14, x + 12, hudY - 10, x + 9, hudY - 6)
        .fillTriangle(x + 9, hudY - 14, x + 6, hudY - 10, x + 9, hudY - 6);
    }
    container.add(g);

    const asset = waymarkCompactArtAssets[mark.id];
    if (asset && host.textures.exists(asset.key)) {
      setTextureFilter(host.textures.get(asset.key), Phaser.Textures.FilterMode.LINEAR);
      container.add(host.add.image(x, hudY, asset.key).setDisplaySize(20, 20));
    } else {
      container.add(host.add.circle(x, hudY, 5, accent, 0.9));
    }

    const hit = host.add.rectangle(x, hudY, 28, 28, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
      .setName(`route-hud-waymark-${mark.id}`);
    hit.on('pointerdown', () => host.openWaymarkDrawer?.(mark.id));
    container.add(hit);
  });

  // Selected Route Node Synergy Callout (Primes packed Supply / Tempers Belt / Triggers Route Waymark)
  const selectedNode = nodes.find((n) => n.id === host.selectedNodeId);
  if (selectedNode) {
    const callouts: string[] = [];
    for (const id of host.runState.supplies) {
      const supply = alphaSupplyLibrary.get(id);
      if (!supply) continue;
      const { primed, neededNodeType } = isSupplyPrimedInContext(supply, host.runState.routeMarks, host.runState.flyway?.capstone, checkVisited);
      if (!primed && neededNodeType === selectedNode.type) {
        callouts.push(`Primes ${supply.name}!`);
      }
      if ((selectedNode.type === 'basin' || selectedNode.type === 'nest') && !isSupplyTempered(runKey, id)) {
        callouts.push(`Tempers ${supply.name} → +!`);
      }
    }
    const triggerMap: Partial<Record<RouteNode['type'], string>> = {
      basin: 'basinHeal',
      signal: 'signalResolved',
      cache: 'cacheChoice',
      market: 'afterMarketPurchase',
      street: 'afterStreetEncounter',
    };
    const wantTrig = triggerMap[selectedNode.type];
    if (wantTrig) {
      for (const mark of ownedMarks) {
        if (mark.trigger === wantTrig) callouts.push(`Triggers ${mark.name}`);
      }
    }
    if (callouts.length > 0) {
      const textStr = `★ Kit Synergy: ${callouts.slice(0, 2).join(' · ')}`;
      const pillX = 382;
      const pillY = 193;
      const pill = host.add.rectangle(pillX, pillY, 540, 28, 0x091c2b, 0.92)
        .setRounded(6).setStrokeStyle(1.2, 0xffe29a, 0.78)
        .setName('route-kit-synergy-pill');
      const label = host.add.text(pillX, pillY, textStr, {
        fontFamily: UI_FONT, fontSize: '18px', fontStyle: UI_BOLD, color: '#ffe7a8', resolution: 2,
        wordWrap: { width: 520 }, maxLines: 1,
      }).setOrigin(0.5);
      container.add([pill, label]);
    }
  }
}


// ─────────────────────────────────────────────────────────────────────────────
// 8. COMPACT SCENE BRIDGES (KEEPS CALLER BUNDLE CHUNKS ULTRA-LEAN)
// ─────────────────────────────────────────────────────────────────────────────

export function decorateWaymarkEntry<T extends { id: string; tileMeta: string }>(
  base: T,
  startedAtMs: number | undefined,
  seed: string | undefined,
  routeMarks: string[],
  capstone: Capstone | undefined,
  family: RuntimeRouteMark['family'],
): T {
  const rk = makeRelicRunKey(startedAtMs, seed);
  const lg = getRelicRunLedger(rk);
  const tr = lg.contributions[base.id]?.triggers ?? 0;
  const gd = lg.gildedWaymarks.includes(base.id);
  const ft = activeFamilyTier(routeMarks, family, capstone);
  const mp = [gd ? '★ Gilded' : '', tr > 0 ? `${tr}×` : '', ft >= 2 ? `${ft}pc Set` : ''].filter(Boolean);
  return mp.length ? { ...base, tileMeta: mp.join(' · ') } : base;
}

export function applySetResonanceCombatMods<T extends { routeMarks: string[]; flyway?: { capstone?: Capstone }; nextCombat?: { wingbeatBonus?: number; openSkyGuard?: number; bossDamageShield?: number } }>(
  next: T,
  nodeType?: RouteNode['type'],
): T {
  const res = computeFamilyResonance(next.routeMarks, next.flyway?.capstone);
  const tier = (fam: RuntimeRouteMark['family']) => res.find((r) => r.family === fam)?.tier ?? 0;
  let wingbeatBonus = next.nextCombat?.wingbeatBonus ?? 0;
  let openSkyGuard = next.nextCombat?.openSkyGuard ?? 0;
  let bossDamageShield = next.nextCombat?.bossDamageShield ?? 0;
  if (tier('safety') >= 4) openSkyGuard += 1;
  if (tier('route') >= 4) wingbeatBonus += 1;
  if (tier('bossPrep') >= 2 && (nodeType === 'boss' || nodeType === 'rival')) {
    bossDamageShield += tier('bossPrep') >= 4 ? 12 : 6;
    if (tier('bossPrep') >= 4) wingbeatBonus += 1;
  }
  if (wingbeatBonus || openSkyGuard || bossDamageShield) {
    next.nextCombat = { ...next.nextCombat, wingbeatBonus, openSkyGuard, bossDamageShield };
  }
  return next;
}

export function handleRouteMarkTriggered(
  scene: Phaser.Scene,
  startedAtMs: number | undefined,
  seed: string | undefined,
  ownedCount: number,
  mark: RuntimeRouteMark,
  toastIdx: number,
) {
  const rk = makeRelicRunKey(startedAtMs, seed);
  recordWaymarkActivation(rk, mark.id, routeMarkEffects(mark), ownedCount);
  scene.time.delayedCall(24, () => presentRouteTriggerToast(scene, mark, mark.description, toastIdx));
}

export function handleRouteAddMark(
  scene: Phaser.Scene,
  runState: { scrap: number; scrapEarned?: number; routeLog: string[] },
  markId: string,
  replacedId?: string,
) {
  const gained = alphaRouteMarkLibrary.get(markId);
  const replaced = replacedId ? alphaRouteMarkLibrary.get(replacedId) : undefined;
  const salvage = replacedId ? waymarkSalvageScrap(replaced) : 0;
  if (salvage > 0) {
    runState.scrap += salvage;
    runState.scrapEarned = (runState.scrapEarned ?? 0) + salvage;
  }
  if (gained) {
    recordWaymarkPicked(markId);
    scene.time.delayedCall(28, () => presentWaymarkDiscoveryBanner(scene, gained, {
      replacedName: replaced?.name,
      salvageScrap: salvage || undefined,
    }));
  }
  if (replacedId) {
    runState.routeLog.push(`${gained?.name ?? 'Waymark'} replaces ${replaced?.name ?? 'older Waymark'} (+${salvage} Salvage Scrap).`);
  }
}

export function prepareSupplyUsePlan(
  startedAtMs: number | undefined,
  seed: string | undefined,
  id: string,
  supply: RuntimeSupply,
  repeats = 1,
): { effects: string[]; tempered: boolean } {
  const rk = makeRelicRunKey(startedAtMs, seed);
  const tempered = isSupplyTempered(rk, id);
  const pass = [...supply.effects, ...(tempered ? temperedBonusEffectsForSupply(supply) : [])];
  return { effects: Array.from({ length: repeats }, () => pass).flat(), tempered };
}

export function finalizeSupplyConsumption(
  startedAtMs: number | undefined,
  seed: string | undefined,
  id: string,
): boolean {
  recordSupplyUsedGlobal(id);
  return consumeTemperedOrCanteenSupply(makeRelicRunKey(startedAtMs, seed), id).retainForSecondSip;
}

export function awardContractGild(
  scene: Phaser.Scene,
  startedAtMs: number | undefined,
  seed: string | undefined,
  routeMarks: string[],
) {
  const rk = makeRelicRunKey(startedAtMs, seed);
  const target = routeMarks.find((id) => !isWaymarkGilded(rk, id));
  if (target && gildWaymark(rk, target)) {
    const gm = alphaRouteMarkLibrary.get(target);
    if (gm) presentWaymarkDiscoveryBanner(scene, gm, { gilded: true });
  }
}

export function paintOutcomeMvpWaymark(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  cx: number,
  hasUnlocks: boolean,
  win: boolean,
  startedAtMs: number | undefined,
  seed: string | undefined,
  routeMarks: string[],
) {
  if (!win || !routeMarks.length) return;
  const mvp = getMvpWaymarkForRun(makeRelicRunKey(startedAtMs, seed), routeMarks);
  if (!mvp) return;
  const badgeY = hasUnlocks ? 504 : 492;
  root.add(scene.add.rectangle(cx + 121, badgeY, 418, 30, 0x10212e, 0.92)
    .setRounded(6).setStrokeStyle(1, 0xffe29a, 0.55).setName('run-outcome-mvp-waymark'));
  const lbl = `${mvp.gilded ? '★ ' : ''}MVP Waymark: ${mvp.name}${mvp.triggers ? ` (${mvp.triggers}×)` : ''}`;
  root.add(scene.add.text(cx + 121, badgeY, lbl.length > 40 ? `${lbl.slice(0, 39)}…` : lbl, {
    fontFamily: UI_FONT, fontSize: '18px', fontStyle: UI_BOLD, color: '#ffe7a8', resolution: 2,
  }).setOrigin(0.5));
}
