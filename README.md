# Bird Squad

Bird Squad is a Phaser/Vite foundation build for a rooftop card battler about a
streetwise bird crew, singleton deckbuilding, and risky Molt turns.

**[Play in the browser](https://willtran87.github.io/project-bird-squad/)**

## Screenshots

![Bird Squad title screen showing the streetwear bird crew perched on rain-slicked neon rooftops](docs/screenshots/title.jpg)

| Rooftop Route Map | Card Combat |
| :---: | :---: |
| ![Rooftop Blocks district route graph with Fight, Rival, Signal, Roost, Nest, Cache, Market, and Boss nodes](docs/screenshots/route.jpg) | ![Rooftop card battle against a Roof Rat with five illustrated bird cards in hand and Wingbeats HUD](docs/screenshots/battle.jpg) |
| *Charting a flight across District 1: Rooftop Blocks* | *Playing a singleton hand on the rooftops against a Roof Rat* |

## Supported Displays

The playable build supports desktop browsers, landscape tablets and phones held
in landscape. Below 1000x560 CSS pixels it plays through a compact lens that
magnifies the same layout. Portrait screens and windows below 560x320 show a
branded platform gate and pause the Phaser loop without discarding the current
run. Rotating or returning to a supported display resumes the same game state.

## Opening Film

Every time the game loads, it plays the 17-shot cold open, animated pixel art
drawn entirely from code, before the title. Skip it with the Skip button,
Escape, or a controller's B button. Watch it again with **Replay Opening** on
the title, or **Settings → Opening Film**.

## Safe Practice

Open **Flock Record → Flight Folios → Flight Lab**, then choose **Practice**
(U on keyboard, Select on controller). An owned, legal Folio with an unlocked
Leader can play the real Tier 0 route, battles, rewards, and Preens even while
another flight is saved. Replay uses the original Folio and seed.

Practice never writes browser storage: the active flight, collection, records,
unlocks, and backup journals stay untouched. Main Menu or browser reload ends
practice. Settings changed during practice are also not written to storage;
reload discards those temporary preferences. **Fly This Folio** remains the
separate, progression-saving action and cannot overwrite an active flight.

## Source Of Truth

Start with `docs/README.md`. It owns the documentation map, canonical source
rules, reading paths, and guidance for where new decisions should live.

The short version:

- product direction: `docs/game/game-design.md`
- combat/cards/Molt: `docs/game/core-gameplay-spec.md`
- route/run systems: `docs/game/run-design-spec.md`
- first playable slice: `docs/game/alpha-run-spec.md`
- runtime architecture: `docs/project/runtime-architecture.md`
- visual identity: `docs/art/art-bible.md`
- runtime data: `data/game/`
- card identity data: `data/cards/`
- progress and handoff notes: `progress.md` (newest first); June and July 2026
  history is in `docs/project/progress.md`

## Project Map

| Path | Ownership |
| --- | --- |
| `src/` | Runtime TypeScript and CSS for the playable build. |
| `assets/splash/` | Splash and promotional images used by the menu or presentation. |
| `assets/fonts/ui/` | Runtime UI faces (Barlow, Fraunces; SIL OFL), rebuilt by `tools/build-ui-fonts.py`. |
| `.generated/` | Ignored generated/source masters for imagegen, concept art, screenshots, and raw art pipeline outputs. |
| `assets/runtime/` | Runtime asset manifests and optimized derived card, enemy, and backdrop targets. |
| `assets/concept-art/backdrops/`, `assets/concept-art/route-events/`, `assets/concept-art/route-event-centerpieces/` | Current editable world-demo source art; exact allowed generations are defined by `docs/art/world-asset-contract.md`. |
| `data/cards/arcana/` | Production data for Legend and Crew card identities. |
| `data/cards/reversals/` | Molt/reversal data layered over the card set. |
| `data/game/` | Runtime-ready cards, enemies, encounters, route maps, items, economy, and district content. |
| `docs/game/` | Playable design, core gameplay, run rules, and Alpha scope. |
| `docs/art/` | Art bible, prompt rules, species/style/suit direction. |
| `docs/project/` | Runtime architecture, the June and July 2026 progress log, performance notes, and repo stewardship notes. |
| `docs/README.md` | Documentation index and ownership guide. |
| `tools/` | Local validation scripts, reference material, and future project tooling. Not runtime code. |
| `tests/` | Playwright smoke tests driven by the text-state harness. |
| `.artifacts/test/` | Ignored generated browser-test captures and action payloads. |
| `.artifacts/build/` | Ignored production build output. |

## Commands

```bash
npm run dev
npm run build
npm run validate
npm run validate:docs
npm run validate:runtime
npm run test:e2e
npm run preview
```

### Browser test tiers

| Command | Tests | Time at 3 workers | Use |
| --- | --- | --- | --- |
| `npm run test:e2e:gate` | about 185 | about 15 min | Every change: ordered-sequence smoke set, feature, save/resume and typography specs |
| `npm run test:e2e:standard` | about 1,150 | about 1.8 h | Before merging large work: everything except the long specs |
| `npm run test:e2e:long` | 57 | about 50 min | Nightly: full start-to-finish flights and catalog sweeps |
| `npm run test:e2e` | all 1,210 | about 2.5 h | Before a release |

Each run builds first. Set `BIRD_SQUAD_REUSE_BUILD=1` to serve the existing
`.artifacts/build` when it already matches the source, and
`BIRD_SQUAD_WORKERS=<n>` to change the default of 3 workers. Files are split
across workers, so tests must not depend on each other's state.

In CI the game is built once per run and every test job serves that build. The
Pages build check (unit tests, validators and size budgets) runs beside the
tests, so those failures show within minutes:

| When | What else runs |
| --- | --- |
| Pull request | The gate, including the release smoke set in Chromium (10 jobs) |
| Push to `main` | The full Chromium regression (10 jobs), campaign journeys (4), and the release smoke set in Firefox (1) and WebKit (3); GitHub Pages deploys only when all of it passes |
| Nightly, manual runs, PRs labelled `full-ci` | The same as `main` plus the long live-control reference flights (2). The gate is left out because the regression and campaigns already contain every gate test |

`tools/ci-tests.mjs` gives each job an equal share of test time, using the
durations in `tools/ci-test-times.json`, and fails a job if any of its tests has
no result. A test without a recorded time still runs. When jobs drift apart,
refresh the times from a finished `full-ci` or gate run:
`node tools/ci-tests.mjs times <run id>`. GitHub runs 20 jobs at once, so adding
jobs beyond that makes a run slower.

The release smoke set lives in `tools/browser-smoke-set.mjs`;
`npm run test:cross-browser` runs it locally in every browser.

## Boundary Rules

- Put gameplay implementation in `src/`.
- Put durable design decisions in `docs/game/` or `docs/art/`.
- Put project progress and handoff notes at the top of `progress.md`.
- Put card/source data in `data/cards/` and runtime-ready game data in
  `data/game/`, not in docs.
- Keep card definitions canonical in one place. Docs may summarize card data,
  but should not carry forked prototype deck lists or duplicate card maps.
- Run `npm run validate` after changing card data, runtime game data, art maps,
  or mechanics docs.
- Put generated screenshots, Playwright states, and scratch outputs in
  `.artifacts/test/`.
- Keep `.artifacts/`, `output/`, `dist/`, and accidental root test output out of
  source control.
