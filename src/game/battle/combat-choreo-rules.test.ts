import { describe, expect, it } from 'vitest';
import {
  AWAKENING_ZOOM, awakeningFrame, cablePoint, crimsonGold, districtProps, earnsFinisher, finisherDamage, finisherKind, ghostBudget,
  heavyStrike, lanternStyle, particleCount, sparrowFlight, swayKick, swayStep,
} from './combat-choreo-rules';

const full = { reduced: false, tier: 'full' as const };

describe('combat choreography rules', () => {
  it('maps every suit to its signature finisher and falls back to the Leader suit for suitless Majors', () => {
    expect(finisherKind('plumes')).toBe('thermal-spiral');
    expect(finisherKind('basins')).toBe('tidal-prism');
    expect(finisherKind('quills')).toBe('cross-slash');
    expect(finisherKind('nests')).toBe('anvil-slam');
    expect(finisherKind(null, 'Quills')).toBe('cross-slash');
    expect(finisherKind(undefined, 'Balanced')).toBe('thermal-spiral');
  });

  it('earns a finisher on a first Major Arcana play or a strike that is big for its district', () => {
    expect(earnsFinisher({ cardType: 'major', damage: 0 }, 0)).toBe(true);
    expect(earnsFinisher({ cardType: 'major', damage: 0, repeat: true }, 0)).toBe(false);
    for (const map of [0, 1, 2, 3]) {
      expect(earnsFinisher({ cardType: 'minor', damage: finisherDamage(map) }, map)).toBe(true);
      expect(earnsFinisher({ cardType: 'minor', damage: finisherDamage(map) - 1 }, map)).toBe(false);
      if (map) expect(finisherDamage(map)).toBeGreaterThan(finisherDamage(map - 1));
    }
    expect(finisherDamage(-1)).toBe(finisherDamage(0));
    expect(finisherDamage(9)).toBe(finisherDamage(3));
    expect(earnsFinisher({}, 0)).toBe(false);
  });

  it('calls a hit heavy by raw damage or share of max', () => {
    expect(heavyStrike(8, 200)).toBe(true);
    expect(heavyStrike(5, 20)).toBe(true);
    expect(heavyStrike(3, 40)).toBe(false);
    expect(heavyStrike(0, 1)).toBe(false);
  });

  it('drops afterimages and particles under Reduced Motion and Lean, trims them in the middle tier', () => {
    expect(ghostBudget(full)).toBe(5);
    expect(ghostBudget({ reduced: false, tier: 'trimmed' })).toBe(3);
    expect(ghostBudget({ reduced: false, tier: 'lean' })).toBe(0);
    expect(ghostBudget({ reduced: true, tier: 'full' })).toBe(0);
    expect(particleCount(10, full)).toBe(10);
    expect(particleCount(10, { reduced: false, tier: 'trimmed' })).toBe(6);
    expect(particleCount(10, { reduced: true, tier: 'full' })).toBe(0);
  });

  it('punches the camera to 1.05x early in the awakening and returns it to 1', () => {
    const gate = { ...full, shake: true, flash: true };
    const zooms = Array.from({ length: 101 }, (_, i) => awakeningFrame(i / 100, gate).zoom);
    expect(Math.max(...zooms)).toBeCloseTo(AWAKENING_ZOOM, 3);
    expect(zooms.indexOf(Math.max(...zooms))).toBeLessThan(25);
    expect(awakeningFrame(0, gate).zoom).toBe(1);
    expect(awakeningFrame(1, gate).zoom).toBeCloseTo(1, 6);
    expect(awakeningFrame(1, gate).plate).toBeCloseTo(0, 6);
    expect(awakeningFrame(0.06, gate).lightning).toBeCloseTo(1, 6);
  });

  it('keeps the camera still and the plate fully cracked under Reduced Motion, and gates lightning on Flash Effects', () => {
    const still = awakeningFrame(0.1, { reduced: true, tier: 'full', shake: true, flash: true });
    expect(still).toMatchObject({ zoom: 1, lightning: 0, crack: 1 });
    expect(awakeningFrame(0.1, { ...full, shake: false, flash: false })).toMatchObject({ zoom: 1, lightning: 0 });
  });

  it('blends crimson to gold', () => {
    expect(crimsonGold(0)).toBe(0xd8283c);
    expect(crimsonGold(1)).toBe(0xffcf6b);
    expect(crimsonGold(2)).toBe(0xffcf6b);
  });

  it('swings a lantern to about the kicked angle and settles it back to rest', () => {
    const s = swayKick({ angle: 0, vel: 0 }, 12);
    let peak = 0;
    for (let ms = 0; ms < 400; ms += 16) { swayStep(s, 16); peak = Math.max(peak, s.angle); }
    expect(peak).toBeGreaterThan(7);
    expect(peak).toBeLessThan(13);
    for (let ms = 0; ms < 4000; ms += 16) swayStep(s, 16);
    expect(s).toEqual({ angle: 0, vel: 0 });
  });

  it('dresses each district with its reactive props', () => {
    expect(districtProps(2)).toEqual(['capacitors', 'sparrows']);
    expect(districtProps(1)).toContain('lanterns');
    expect(lanternStyle(1).count).toBe(3);
  });

  it('flies a scattering sparrow away from the hit, upward, and fades it out', () => {
    const start = sparrowFlight(0, 3, 1), end = sparrowFlight(900, 3, 1);
    expect(start).toMatchObject({ dx: 0, alpha: 1 });
    expect(end.dx).toBeGreaterThan(100);
    expect(end.dy).toBeLessThan(-80);
    expect(end.alpha).toBeCloseTo(0, 9);
    expect(sparrowFlight(900, 3, -1).dx).toBeLessThan(-100);
  });

  it('sags a cable between its ends', () => {
    expect(cablePoint(0, 0, 100, 0, 20, 0.5)).toEqual({ x: 50, y: 20 });
    expect(cablePoint(0, 10, 100, 30, 20, 1)).toEqual({ x: 100, y: 30 });
  });
});
