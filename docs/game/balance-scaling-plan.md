# Bird Squad Balance Scaling Plan

This pass turns run progression into a measured model instead of a loose bundle of random rewards. The goal is not to remove variety; it is to give every generated route a predictable progression spine, then let choices vary inside bounded economy and recovery ranges.

## Run Model

Balance is tracked per district in `data/game/balance-config.json`.

- `expectedFlockPower` is the target player strength entering the district.
- `routeGeneration.minimumCounts` guarantees the node mix before weighted fill is applied.
- `routeGeneration.requiredOpeningTypes` controls the first generated column after the fixed opener.
- `routeGeneration.preBossTypes` guarantees a recovery or deck-improvement branch before the boss.
- `economy` defines Scrap targets for street, rival, boss, cache, and skipped card rewards.
- `targets` defines expected fight length, Cohesion loss, boss-entry deck size, and boss-entry Waymark count.

## Flock Power Index

Use the audit script's Flock Power Index as the first-pass quantitative measure:

```text
FPI =
  damage * 1.3
  + cover
  + regen * 1.2
  + draw * 2
  + resonance * 0.8
  + openSkyGuard
  + moltPower * 1.1
  + cohesion / 6
  + suitKeystones * 3
  + preenedCards * 1.5
```

This is intentionally simple. It is a comparison tool for run pacing, not a perfect combat simulator. If a district feels too lethal, compare enemy pressure against expected FPI before changing individual cards.

## Combat Scaling

Live spawn scaling lives in one file, `src/game/shared/encounter-scaling.ts`. Combat, forecasts and the combat simulator all read it. Health multiplies authored enemy Cohesion; damage is a flat bonus on every enemy hit.

| District | Solo | Group | Boss |
| --- | ---: | ---: | ---: |
| Rooftop Blocks | 1.25 / +2 | 1.1 / +2 | 1.1 / +0 |
| Canal Markets | 1.4 / +3 | 1.25 / +2 | 1.25 / +1 |
| Signal Spires | 1.55 / +4 | 1.4 / +3 | 1.35 / +2 |
| High Roost | 1.7 / +5 | 1.5 / +4 | 1.5 / +3 |

- In a group, each enemy past the second takes one point off the flat damage bonus, never below zero.
- Same-species enemies open one Tell apart, so a pack never lands its whole attack on beat one.
- Nearly every enemy Tell threatens some Cohesion. Setup moves carry chip damage so Cover stays relevant.
- Surge adds 2 damage and 2 Cover.

Measure combat changes with the simulator before and after:

```powershell
node tools\simulate-combat.mjs --policy=tactical --map=1 --seeds=12
node tools\simulate-combat.mjs --run --policy=tactical --leader=talon --seeds=60
```

The tactical policy looks one card ahead and stands in for a player who reads Tells. The naive policy is a floor, not a typical player. Neither uses Waymarks, Supplies or district conditions, so compare runs with each other rather than reading them as live win rates.

`--set=family:2` or `--set=family:4` adds one Waymark set bonus, and `--set-from=3` starts it in district 3. Whole-run wins for the tactical policy, 200 runs each (about 3 points of noise), December 2026:

| Ascension 6, all Leaders | From district 3 | From the first fight |
| --- | ---: | ---: |
| No set | 61% | 61% |
| Shelter 2 / 4 | 64% / 68% | 68% / 72% |
| Molt 2 / 4 | 67% / 71% | 71% / 79% |
| Suit 2 / 4 | 67% / 69% | 71% / 82% |
| Economy 2 / 4 (150 Scrap held) | 66% / 69% | 67% / 71% |
| Tempo 4 | 64% | 69% |
| Boss Prep 2 | 66% | 64% |

At Ascension 0 the same policy wins 92% with no set and 88% to 97% with one. The first-fight column is a ceiling: the economy simulator averages 1 Waymark by the end of district 1, 3 by district 2, and 5 by district 3.

## Route Scaling

Generated routes should obey these constraints:

- The fixed entry node and the first generated column are combat nodes, so every run teaches combat before offering softer choices.
- Each district guarantees minimum counts for safety, economy, signals, rivals, and caches.
- The final generated column before the boss alternates between Basin and Nest nodes, preventing a seed from forcing a dry boss approach.
- Districts grow mostly through rewards, pressure, and target expectations rather than route length, keeping run time stable.

## Economy Targets

Scrap rewards scale by district:

| District | Street | Rival | Boss | Cache | Skip |
| --- | ---: | ---: | ---: | ---: | ---: |
| Rooftop Blocks | 18-30 | 55-75 | 90 | 30 | 12 |
| Canal Markets | 25-35 | 72-88 | 120 | 35 | 14 |
| Signal Spires | 31-41 | 86-104 | 120 | 40 | 16 |
| High Roost | 36-48 | 98-122 | 150 | 45 | 18 |

Boss payouts now scale through High Roost because Waymarks and late-run preening make the final district a capstone economy check, not just a conversion point. If a fifth district is added, set the next expected FPI band first, then extend the street/rival/boss bands from that target.

## Economy Simulation

Run:

```powershell
npm run audit:economy
```

The simulator samples seeded routes across all four districts and reports:

- average Scrap gained per district
- average boss-entry deck size
- average boss-entry Waymark count
- average preen/release/service opportunities
- route node mix and safety counts
- drift against `balance-config.json` targets

The simulator is not a combat AI. It uses transparent route/economy assumptions: combats pay their authored reward profile, normal combat Waymark odds use `routeMarkChance`, caches use the configured expected cache value, nests assume one Preen opportunity, and markets buy one card or Waymark only when the sampled run can afford it. Use it to catch economy drift and pacing outliers before running manual playtests.

## Audit Loop

Run:

```powershell
node tools\balance-audit.mjs
npm run audit:economy
```

Look for:

- Leader starting FPI within a narrow band.
- Encounter HP and max-hit stacks rising with expected FPI.
- No generated route path with zero safety before a boss.
- Economy EV high enough to afford one meaningful market/service action per district without guaranteeing every purchase.
- Simulated boss-entry deck size and Waymark count close to the district `targets` band.

When adjusting balance, change `balance-config.json` first, then use card/enemy edits only when the audit shows a specific outlier.
