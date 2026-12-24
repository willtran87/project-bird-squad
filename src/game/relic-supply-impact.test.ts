import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({
  default: { Math: { Clamp: (v: number, min: number, max: number) => Math.min(max, Math.max(min, v)) } },
}));
import {
  GILD_TRIGGER_THRESHOLD,
  activeFamilyTier,
  applySetResonanceCombatMods,
  computeFamilyResonance,
  consumeTemperedOrCanteenSupply,
  formatWaymarkStatsSummary,
  getMvpWaymarkForRun,
  getRelicMasteryStore,
  isSupplyPrimedInContext,
  isSupplyTempered,
  isWaymarkGilded,
  makeRelicRunKey,
  playRelicFamilyStinger,
  prepareSupplyUsePlan,
  recordSupplyUsedGlobal,
  recordWaymarkActivation,
  recordWaymarkPicked,
  temperPackedSupplies,
  waymarkSalvageScrap,
} from './relic-supply-impact';
import { alphaRouteMarkLibrary, alphaSupplyLibrary } from './runtime-data';
import { setMemoryStorageSession } from './safe-storage';

describe('relic records and storage sessions', () => {
  const disk = (from: Array<[string, string]> = []) => {
    const entries = new Map(from);
    return { entries, getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { entries.set(key, value); }, removeItem: (key: string) => { entries.delete(key); } };
  };
  afterEach(() => { setMemoryStorageSession(undefined); vi.unstubAllGlobals(); });

  it('keeps Waymarks and Supplies from a practice flight out of the saved record', () => {
    const real = disk(), runKey = makeRelicRunKey(1700000009, 'practice-seed');
    setMemoryStorageSession(real);
    recordWaymarkPicked('quiet_landing');
    recordWaymarkActivation(runKey, 'quiet_landing', ['gainCover(4)']);
    const saved = [...real.entries];

    setMemoryStorageSession(disk(saved));
    recordWaymarkPicked('quiet_landing');
    recordSupplyUsedGlobal('seed_packet');
    for (let i = 0; i < GILD_TRIGGER_THRESHOLD; i += 1) recordWaymarkActivation(runKey, 'quiet_landing', ['gainCover(4)']);
    expect(getRelicMasteryStore().waymarksPicked.quiet_landing).toBe(2);
    expect(isWaymarkGilded(runKey, 'quiet_landing')).toBe(true);

    setMemoryStorageSession(real);
    expect([...real.entries]).toEqual(saved);
    expect(isWaymarkGilded(runKey, 'quiet_landing')).toBe(false);
    // The next real save must not carry the practice counts with it either.
    recordWaymarkPicked('quiet_landing');
    expect(JSON.parse(real.entries.get('birdsquad.relicMastery')!)).toMatchObject({ waymarksPicked: { quiet_landing: 2 }, suppliesUsed: {} });
  });

  it('plays no Waymark chime while the game is muted', () => {
    const real = disk([['birdsquad.audioMuted', '1']]);
    setMemoryStorageSession(real);
    const context = vi.fn(function (this: { state: string }) { this.state = 'suspended'; });
    vi.stubGlobal('window', { AudioContext: context });
    playRelicFamilyStinger('safety');
    expect(context).not.toHaveBeenCalled();
    real.setItem('birdsquad.audioMuted', '0');
    playRelicFamilyStinger('safety');
    expect(context).toHaveBeenCalledTimes(1);
  });
});

describe('relic-supply-impact engine', () => {
  it('tracks Waymark run contributions, formats summaries, and auto-gilds at threshold', () => {
    const runKey = makeRelicRunKey(1700000001, 'test-gild-seed');
    const mark = alphaRouteMarkLibrary.get('patched_harness')!;
    expect(isWaymarkGilded(runKey, mark.id)).toBe(false);

    for (let i = 1; i < GILD_TRIGGER_THRESHOLD; i += 1) {
      const res = recordWaymarkActivation(runKey, mark.id, ['gainCover(4)', 'draw(1)'], 2);
      expect(res.newlyGilded).toBe(false);
    }
    const finalRes = recordWaymarkActivation(runKey, mark.id, ['gainCover(4)', 'draw(1)'], 2);
    expect(finalRes.newlyGilded).toBe(true);
    expect(isWaymarkGilded(runKey, mark.id)).toBe(true);

    const summary = formatWaymarkStatsSummary(runKey, mark.id);
    expect(summary).toContain('Gilded Waymark+');
    expect(summary).toContain('+16 Cover');
    expect(summary).toContain('+4 Draw');

    const mvp = getMvpWaymarkForRun(runKey, [mark.id, 'chalk_wingmark']);
    expect(mvp?.id).toBe(mark.id);
    expect(mvp?.gilded).toBe(true);
    expect(mvp?.triggers).toBe(GILD_TRIGGER_THRESHOLD);
  });

  it('computes 2-piece and 4-piece Waymark Family Resonance and combat mods', () => {
    const safetyMarks = [...alphaRouteMarkLibrary.values()]
      .filter((m) => m.family === 'safety')
      .slice(0, 4)
      .map((m) => m.id);

    expect(activeFamilyTier(safetyMarks.slice(0, 1), 'safety')).toBe(0);
    expect(activeFamilyTier(safetyMarks.slice(0, 2), 'safety')).toBe(2);
    expect(activeFamilyTier(safetyMarks, 'safety')).toBe(4);

    const res = computeFamilyResonance(safetyMarks);
    expect(res[0]?.tier).toBe(4);
    expect(res[0]?.bonusSummary).toContain('4pc Shelter');

    const modded = applySetResonanceCombatMods(
      { routeMarks: safetyMarks, nextCombat: undefined as { openSkyGuard?: number } | undefined },
      'street',
    );
    expect(modded.nextCombat?.openSkyGuard).toBe(1);
  });

  it('tempers packed Supplies into Supply+, appends category riders, and retains 2-sip canteens once', () => {
    const runKey = makeRelicRunKey(1700000002, 'test-temper-seed');
    const newly = temperPackedSupplies(runKey, ['thermos_lid', 'bottlecap_popper']);
    expect(newly).toEqual(['thermos_lid', 'bottlecap_popper']);
    expect(isSupplyTempered(runKey, 'thermos_lid')).toBe(true);

    const popper = alphaSupplyLibrary.get('bottlecap_popper')!;
    const plan = prepareSupplyUsePlan(1700000002, 'test-temper-seed', 'bottlecap_popper', popper, 1);
    expect(plan.tempered).toBe(true);
    expect(plan.effects.length).toBeGreaterThan(popper.effects.length);

    // Canteen Supply retains for a second sip on first tempered consumption, then consumes on second
    const firstSip = consumeTemperedOrCanteenSupply(runKey, 'thermos_lid');
    expect(firstSip).toEqual({ wasTempered: true, retainForSecondSip: true });
    const secondSip = consumeTemperedOrCanteenSupply(runKey, 'thermos_lid');
    expect(secondSip).toEqual({ wasTempered: false, retainForSecondSip: false });
  });

  it('primes conditional Supplies via 2-piece Tempo Resonance and scales Salvage Scrap by rarity', () => {
    const routeMarks = [...alphaRouteMarkLibrary.values()]
      .filter((m) => m.family === 'route')
      .slice(0, 2)
      .map((m) => m.id);
    const conditionalSupply = [...alphaSupplyLibrary.values()].find((s) =>
      s.effects.some((e) => e.startsWith('if visitedNodeType(')),
    )!;
    expect(isSupplyPrimedInContext(conditionalSupply, [], undefined, () => false).primed).toBe(false);
    expect(isSupplyPrimedInContext(conditionalSupply, routeMarks, undefined, () => false).primed).toBe(true);

    const common = [...alphaRouteMarkLibrary.values()].find((m) => m.rarity === 'common');
    const rare = [...alphaRouteMarkLibrary.values()].find((m) => m.rarity === 'rare');
    expect(waymarkSalvageScrap(rare)).toBeGreaterThan(waymarkSalvageScrap(common));
  });
});
