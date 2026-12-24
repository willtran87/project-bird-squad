import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { listLine, splitByTime, summariseTimes, testsIn, timesFromLog } from '../ci-tests.mjs';

const items = (seconds) => seconds.map((value, index) => ({ key: `t${index}`, seconds: value }));

test('every test lands in exactly one job, whatever the order it was listed in', () => {
  const all = items(Array.from({ length: 137 }, (_, index) => (index * 37) % 61));
  for (const count of [1, 3, 10]) {
    const jobs = splitByTime(all, count);
    assert.equal(jobs.length, count);
    assert.deepEqual(jobs.flatMap((job) => job.items.map((item) => item.key)).sort(), all.map((item) => item.key).sort());
    // Each job works out the split for itself, so it must not depend on listing order.
    assert.deepEqual(splitByTime([...all].reverse(), count), jobs);
  }
});

test('long tests are spread out instead of sharing a job', () => {
  const jobs = splitByTime(items([300, 300, 300, 10, 10, 10, 10, 10, 10]), 3);
  assert.deepEqual(jobs.map((job) => job.seconds), [320, 320, 320]);
});

test('a report is read as project, file and full title, and unrun tests are told apart', () => {
  const spec = (title, status, results) => ({ title, file: 'a.spec.ts', tests: [{ projectName: 'chromium', status, results }] });
  const tests = testsIn({ suites: [{ title: 'a.spec.ts', specs: [spec('plain', 'expected', [{}])],
    suites: [{ title: 'group', specs: [spec('nested', 'skipped', []), spec('lost', 'unexpected', [])] }] }] });
  assert.deepEqual(tests.map((entry) => [listLine(entry), entry.ran]), [
    ['[chromium] › a.spec.ts › plain', true],
    ['[chromium] › a.spec.ts › group › nested', true],
    ['[chromium] › a.spec.ts › group › lost', false],
  ]);
});

test('timings are read from the log of a passing test, including one that passed on retry', () => {
  const log = [
    '2026-12-24T19:40:00.0Z   \x1b[32m✓\x1b[39m   1 [chromium] › tests/a.spec.ts:9:57 › group › one (at 1000x560) (1.5m)',
    '2026-12-24T19:40:00.0Z   ✘   2 [chromium] › tests/a.spec.ts:20:1 › two (14.4m)',
    '2026-12-24T19:40:00.0Z   ✓   3 [chromium] › tests/a.spec.ts:20:1 › two (retry #1) (30.0s)',
    '2026-12-24T19:40:00.0Z   ✓   4 [gate-features] › b.spec.ts:3:1 › three (250ms)',
  ].join('\n');
  const times = timesFromLog(log);
  assert.deepEqual([...times], [['a.spec.ts › group › one (at 1000x560)', 90], ['a.spec.ts › two', 30], ['b.spec.ts › three', 0.25]]);
  assert.deepEqual(summariseTimes(times), { other: 1, tests: { 'a.spec.ts › group › one (at 1000x560)': 90, 'a.spec.ts › two': 30 } });
});

test('a suite of only long tests gives a new test their average, not a token second', () => {
  assert.equal(summariseTimes(new Map([['a', 100], ['b', 200]])).other, 150);
});

test('the workflow runs every part of each suite once', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/deploy-pages.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const suite of ['gate', 'regression', 'campaigns', 'journeys']) {
    const job = new RegExp(`shard: \\[([\\d, ]+)\\](?:(?!shard: \\[)[^])*?ci-tests\\.mjs run ${suite} \\$\\{\\{ matrix\\.shard \\}\\}/(\\d+)`).exec(workflow);
    assert.ok(job, `${suite} is not run by the workflow`);
    assert.deepEqual(job[1].split(',').map(Number), Array.from({ length: Number(job[2]) }, (_, index) => index + 1), suite);
  }
  for (const browser of ['firefox', 'webkit']) {
    const parts = [...workflow.matchAll(new RegExp(`browser: ${browser}, shard: (\\d+), shards: (\\d+)`, 'g'))];
    assert.ok(parts.length, `${browser} is not run by the workflow`);
    assert.deepEqual(parts.map((part) => `${part[1]}/${part[2]}`), parts.map((_, index) => `${index + 1}/${parts.length}`), browser);
  }
});
