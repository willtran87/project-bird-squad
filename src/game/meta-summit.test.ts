import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_DIFFICULTY } from './difficulty';
import { achievements, loadAccount, recordRun, sanitizeAccount, saveAccount, type RunRecord } from './meta';
import { setMemoryStorageSession } from './safe-storage';

const win = (difficulty: number, overrides: Partial<RunRecord> = {}): RunRecord => ({
  result: 'win', leaderId: 'fledgling', difficulty, cohesion: 10, maxCohesion: 60, turns: 8, deckSize: 16,
  ...overrides,
});

describe('Summit Master', () => {
  beforeEach(() => {
    const memory = new Map<string, string>();
    setMemoryStorageSession({
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => { memory.set(key, value); },
      removeItem: (key) => { memory.delete(key); },
    });
  });
  afterEach(() => setMemoryStorageSession(undefined));

  it('names and requires the top Ascension tier', () => {
    const summit = achievements.find((ach) => ach.id === 'summit')!;
    expect(summit.desc).toContain(`Tier ${MAX_DIFFICULTY}`);
    expect(recordRun(win(MAX_DIFFICULTY - 1)).newAchievements).not.toContain('summit');
    expect(recordRun(win(MAX_DIFFICULTY)).newAchievements).toContain('summit');
  });

  it('keeps Summit Master for players who earned it under the old Tier 6 rule', () => {
    const account = loadAccount();
    account.achievements.push('summit');
    expect(saveAccount(account)).toBe(true);
    const result = recordRun(win(6));
    expect(result.account.achievements).toContain('summit');
    expect(loadAccount().achievements).toContain('summit');
  });

  it('persists Ascension Tiers 7 through MAX_DIFFICULTY personal clear records across loadAccount()', () => {
    for (let tier = 7; tier <= MAX_DIFFICULTY; tier += 1) {
      const fullRes = recordRun(win(tier, { runMode: 'full', totalRunTurns: 20 + tier }));
      expect(fullRes.saved).toBe(true);
      expect(fullRes.newPersonalRecords).toContainEqual({
        leaderId: 'fledgling',
        mode: 'full',
        tier,
        turns: 20 + tier,
        firstClear: true,
        newAscensionClear: true,
      });

      const quickRes = recordRun(win(tier, { runMode: 'quick', totalRunTurns: 10 + tier }));
      expect(quickRes.saved).toBe(true);
    }

    const reloaded = loadAccount();
    const clears = reloaded.leaderRecords.fledgling?.clears ?? {};
    for (let tier = 7; tier <= MAX_DIFFICULTY; tier += 1) {
      expect(clears[`full:${tier}`]).toEqual({ wins: 1, fastestRunTurns: 20 + tier });
      expect(clears[`quick:${tier}`]).toEqual({ wins: 1, fastestRunTurns: 10 + tier });
    }

    // Re-clearing Tier 10 slower should not falsely re-trigger firstClear or newAscensionClear.
    const repeat = recordRun(win(MAX_DIFFICULTY, { runMode: 'full', totalRunTurns: 99 }));
    expect(repeat.newPersonalRecords).toEqual([]);
    expect(loadAccount().leaderRecords.fledgling?.clears[`full:${MAX_DIFFICULTY}`]).toEqual({
      wins: 2,
      fastestRunTurns: 20 + MAX_DIFFICULTY,
    });
  });

  it('rejects out-of-range or malformed leader clear keys during account sanitization', () => {
    const sanitized = sanitizeAccount({
      leaderRecords: {
        fledgling: {
          clears: {
            'full:0': { wins: 1, fastestRunTurns: 14 },
            [`full:${MAX_DIFFICULTY}`]: { wins: 2, fastestRunTurns: 18 },
            [`quick:${MAX_DIFFICULTY}`]: { wins: 1, fastestRunTurns: 9 },
            [`full:${MAX_DIFFICULTY + 1}`]: { wins: 1, fastestRunTurns: 15 },
            'full:-1': { wins: 1, fastestRunTurns: 15 },
            'full:07': { wins: 1, fastestRunTurns: 15 },
            'other:7': { wins: 1, fastestRunTurns: 15 },
          },
        },
      },
    });
    expect(Object.keys(sanitized?.leaderRecords.fledgling?.clears ?? {}).sort()).toEqual([
      'full:0',
      `full:${MAX_DIFFICULTY}`,
      `quick:${MAX_DIFFICULTY}`,
    ]);
  });
});
