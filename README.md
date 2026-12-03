[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/660877-star/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/660877-star/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — radar-2

The best token launch radar for make.fun's `token-radar-01` bounty: a board of every
pre-token protocol in the sealed DefiLlama snapshot, ranked by an implied value, with a
farm plan for each one.

## What it is

- `main.ts` (Node 22, standard library only) reads the sealed snapshot at
  `/input/snapshot.json`, scores every protocol with the model in `lib/model.ts`, writes
  the ranked board to `/output/board.json`, the dashboard's data to `/output/data.js`,
  copies `dashboard/` and `screenshots/` to `/output`, and writes `/output/dossier.json`
  with `buildDossier` from `vendor/makefun-board.ts`.
- `dashboard/` is a static page with no network: board, filters, a detail view for every
  protocol, and the live-token set kept apart.

## The board

198 rows: the 40-protocol watchlist, plus every other protocol that passes the house's
watchlist rule as far as the snapshot shows it (no token on record, not a wrapped, staked
or bridged product, not versioned, not an exchange's product), floor removed. The
snapshot carries no parent-protocol field, so that part of the house's rule cannot be
checked from it; the page says so.

## The model (radar-2)

```
implied = round( tvl_usd x 0.25
  x (1e9 / (1e9 + tvl_usd)) ^ 0.15
  x (1 + clamp(change_7d, -60, 120) / 100 x 0.5)
  x (0.6 + min(age_days, 1095) / 1095 x 0.4)
  x (1 + 0.02 x min(chains, 10)) )
```

Five factors, all from the snapshot's own figures: TVL, a size decay (a token's FDV/TVL
falls as TVL grows), seven-day growth, age with no token, and chain reach. No protocol
name is special-cased. Every row's multipliers are shown in its detail view, and the
page recomputes each row from the same function and checks it against `board.json`.

## Farm plans

Six steps per protocol, derived from its own record (category, first chain, TVL, age):
a fresh wallet, the category's position, a recurring action that keeps the position
counted, a hold window, a claim-safety check, and a farm log. Costs name the chain's
gas; times are per step.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input token-radar-01-kit/input/snapshot.json
node token-radar-01-kit/cli/makefun.mjs check --kit token-radar-01-kit --repo . --commit <commit-sha>
```

Screenshots live in `screenshots/` (board, detail, filtered). The dashboard renders
from `out/data.js` + `out/dashboard/` with no network.

## License

MIT — see `LICENSE`.
