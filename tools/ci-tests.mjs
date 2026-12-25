#!/usr/bin/env node
// Splits the browser suites across CI jobs by how long each test takes, so the
// jobs finish together. Playwright's own --shard splits by count, which once
// gave one campaign job 41 minutes of flights and another 4.
//
//   node tools/ci-tests.mjs run <suite> <shard>/<shards>   run one job's tests
//   node tools/ci-tests.mjs plan <suite> <shards>          show the split
//   node tools/ci-tests.mjs times <run id>                 refresh the timings
//
// Timings only steer the balance. The tests come from Playwright's own list, a
// test without a timing still gets a job, and `run` fails if any test it was
// given has no result.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserSmokeFiles, browserSmokeGrep } from './browser-smoke-set.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const timesFile = path.join(root, 'tools', 'ci-test-times.json');
const cli = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');

const campaigns = 'seeded run progression|strategy audit:|starter combat control journey:';
const journeys = 'reference flight';
const browserSmoke = (browser, workers) => ({
  select: [...browserSmokeFiles.map((name) => `tests/${name}.spec.ts`), 'tests/smoke-', '--grep', browserSmokeGrep, `--project=${browser}`],
  options: [`--workers=${workers}`, '--timeout=90000'],
  env: { BIRD_SQUAD_BROWSER_MATRIX: '1', BIRD_SQUAD_SMOKE_PORT: process.env.BIRD_SQUAD_SMOKE_PORT ?? '43040' },
  job: `Browser qualification (${browser}`,
});

// `select` picks the tests, `options` sets how they run, `job` starts the CI job's name.
const suites = {
  gate: {
    select: ['--config=playwright.gate.config.ts'],
    options: ['--workers=2', '--timeout=90000'],
    env: { BIRD_SQUAD_GATE_BROWSER_SMOKE: '1' },
    job: 'Gate (',
  },
  // Heavy UI specs time out at two workers a job under software GL.
  regression: {
    select: [`--grep-invert=${journeys}|${campaigns}`],
    options: ['--workers=1', '--timeout=90000'],
    job: 'Production regression (',
  },
  campaigns: { select: [`--grep=${campaigns}`], options: ['--workers=2'], job: 'Campaign progression (' },
  journeys: { select: [`--grep=${journeys}`], options: ['--workers=2'], job: 'Live-control journey (' },
  firefox: browserSmoke('firefox', 2),
  // WebKit under software rendering is too slow for two workers a job.
  webkit: browserSmoke('webkit', 1),
};

/** Longest first, each to the job with the least work so far. Every item lands in exactly one job. */
export function splitByTime(items, count) {
  const jobs = Array.from({ length: count }, () => ({ seconds: 0, items: [] }));
  const order = [...items].sort((a, b) => b.seconds - a.seconds || (a.key < b.key ? -1 : 1));
  for (const item of order) {
    const job = jobs.reduce((least, next) => (next.seconds < least.seconds ? next : least));
    job.items.push(item);
    job.seconds += item.seconds;
  }
  return jobs;
}

/** Every test in a Playwright JSON report, as `file › describe › title`. */
export function testsIn(report) {
  const tests = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        tests.push({
          project: test.projectName,
          key: [spec.file, ...titles, spec.title].join(' › '),
          ran: test.results.length > 0 || test.status === 'skipped',
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, [...titles, child.title]);
  };
  for (const file of report.suites) walk(file, []);
  return tests;
}

export const listLine = (test) => `[${test.project}] › ${test.key}`;

/** Durations from the list reporter's lines, e.g. `✓  3 [chromium] › tests/a.spec.ts:9:1 › title (1.2m)`. */
export function timesFromLog(log) {
  const times = new Map();
  for (const raw of log.split('\n')) {
    const line = raw.replace(/\x1b\[[0-9;]*m/g, '').trimEnd();
    const match = /\s✓\s+\d+ \[[\w-]+\] › (?:tests\/)?([^:]+):\d+:\d+ › (.*?)(?: \(retry #\d+\))? \((\d+(?:\.\d+)?)(ms|s|m)\)$/.exec(line);
    if (match) times.set(`${match[1]} › ${match[2]}`, Number(match[3]) * { ms: 0.001, s: 1, m: 60 }[match[4]]);
  }
  return times;
}

function playwright(suite, args, options = {}) {
  return spawnSync(process.execPath, [cli, 'test', ...suite.select, ...args], {
    cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options,
    env: { ...process.env, ...suite.env, ...options.env },
  });
}

function plan(name, count) {
  const listed = playwright(suites[name], ['--list', '--reporter=json'], { env: { PLAYWRIGHT_JSON_OUTPUT_NAME: '' } });
  if (listed.status !== 0) throw new Error(`Playwright could not list the ${name} tests.\n${listed.stdout}\n${listed.stderr}`);
  const tests = testsIn(JSON.parse(listed.stdout));
  if (!tests.length) throw new Error(`The ${name} suite has no tests.`);
  const { other, tests: known } = JSON.parse(fs.readFileSync(timesFile, 'utf8'))[name];
  return splitByTime(tests.map((test) => ({ ...test, seconds: known[test.key] ?? other })), count);
}

function run(name, shard, count) {
  const job = plan(name, count)[shard - 1];
  if (!job?.items.length) throw new Error(`Job ${shard}/${count} of ${name} has no tests.`);
  const listFile = path.join(root, '.artifacts', `ci-tests-${name}-${shard}.txt`);
  const resultsFile = path.resolve(root, process.env.PLAYWRIGHT_JSON_OUTPUT_NAME ?? `.artifacts/ci-results-${name}-${shard}.json`);
  fs.mkdirSync(path.dirname(listFile), { recursive: true });
  fs.writeFileSync(listFile, `${job.items.map(listLine).join('\n')}\n`);
  fs.rmSync(resultsFile, { force: true });
  console.log(`${name} ${shard}/${count}: ${job.items.length} tests, about ${Math.round(job.seconds / 60)} min of test time`);
  const result = playwright(suites[name], [...suites[name].options, `--test-list=${listFile}`, '--reporter=list,json'], {
    stdio: 'inherit', env: { PLAYWRIGHT_JSON_OUTPUT_NAME: resultsFile },
  });
  if (result.error) throw result.error;
  const ran = fs.existsSync(resultsFile)
    ? new Set(testsIn(JSON.parse(fs.readFileSync(resultsFile, 'utf8'))).filter((test) => test.ran).map(listLine)) : new Set();
  const missing = job.items.map(listLine).filter((line) => !ran.has(line));
  if (missing.length) {
    console.error(`\n${missing.length} of ${job.items.length} tests have no result:\n${missing.slice(0, 20).join('\n')}`);
    return result.status || 1;
  }
  return result.status ?? 1;
}

/** Read the durations out of a finished run's logs. Needs the GitHub CLI. */
function refreshTimes(runId) {
  const gh = (args) => {
    const result = spawnSync('gh', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (result.status !== 0) throw new Error(result.stderr || `gh ${args.join(' ')} failed`);
    return result.stdout;
  };
  const jobs = gh(['api', '--paginate', `repos/{owner}/{repo}/actions/runs/${runId}/jobs?per_page=100`, '--jq', '.jobs[] | [.id, .name] | @tsv'])
    .trim().split('\n').map((line) => line.split('\t'));
  const all = JSON.parse(fs.readFileSync(timesFile, 'utf8'));
  for (const [name, suite] of Object.entries(suites)) {
    const times = new Map();
    for (const [id, jobName] of jobs.filter(([, jobName]) => jobName.startsWith(suite.job))) {
      const found = timesFromLog(gh(['api', `repos/{owner}/{repo}/actions/jobs/${id}/logs`]));
      console.log(`${jobName}: ${found.size} tests`);
      for (const [key, seconds] of found) times.set(key, seconds);
    }
    if (times.size) all[name] = summariseTimes(times);
  }
  fs.writeFileSync(timesFile, `${JSON.stringify(all, null, 1)}\n`);
}

/** Only tests of 20 s or more are listed by name; the rest share their average. */
export function summariseTimes(times) {
  const entries = [...times].sort(([a], [b]) => (a < b ? -1 : 1));
  const quick = entries.filter(([, seconds]) => seconds < 20);
  const typical = quick.length ? quick : entries;
  const average = typical.reduce((sum, [, seconds]) => sum + seconds, 0) / Math.max(1, typical.length);
  return {
    other: Math.max(1, Math.round(average * 10) / 10),
    tests: Object.fromEntries(entries.filter(([, seconds]) => seconds >= 20).map(([key, seconds]) => [key, Math.round(seconds)])),
  };
}

function main([command, first, second]) {
  if (command === 'times' && /^\d+$/.test(first ?? '')) return refreshTimes(first);
  if (suites[first] && command === 'plan' && Number(second) > 0) {
    plan(first, Number(second)).forEach((job, index) => console.log(
      `${first} ${index + 1}/${second}: ${job.items.length} tests, ${(job.seconds / 60).toFixed(1)} min of test time, longest ${(job.items[0]?.seconds / 60).toFixed(1)}`,
    ));
    return;
  }
  const part = /^(\d+)\/(\d+)$/.exec(second ?? '');
  if (suites[first] && command === 'run' && part && Number(part[1]) >= 1 && Number(part[1]) <= Number(part[2])) {
    process.exitCode = run(first, Number(part[1]), Number(part[2]));
    return;
  }
  console.error(`Usage: ci-tests.mjs run <suite> <shard>/<shards> | plan <suite> <shards> | times <run id>\nSuites: ${Object.keys(suites).join(', ')}`);
  process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
