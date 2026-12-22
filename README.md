# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/jiaobichi/botarena-entry/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/jiaobichi/botarena-entry/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete static browser app in which autonomous bot strategies
compete in **sealed-bid delivery-order duels**. Developers use it to watch a
duel live, replay a loss move by move, and compare two versions of their own
bot on identical tasks.

## Open the app

Open **`game/index.html`** in desktop Chrome (double-click it, or
`File → Open`). No build step, no server, no network requests — the app runs
entirely from its own files (`game/index.html`, `game/style.css`,
`game/engine.js`, `game/app.js`).

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each order needs **1–5 capacity
  units** and pays at most **8–28 points** (its price ceiling).
- Each bot starts with **24 capacity units**. Cost is **3 points per unit**.
- On every order both bots see the order size, the price ceiling and their own
  remaining capacity, and submit one hidden integer bid, or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and
  the bot has **enough capacity left**.
- The **lowest valid bid wins**; on equal bids a **fixed seat priority**
  (seat 0) decides. The winner spends the capacity and earns **bid − cost**.
- Every order sequence is played **twice with the seats swapped** (two legs),
  so each bot holds tie priority once. The higher total score wins the duel;
  equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play the duel order
   by order with both bids, the winner, capacity left and running score
   visible; play, pause, step forward and back.
2. **Replay** — open any finished duel from its seed (bots + seed reproduce
   it exactly) and step through every order, with a plain-language reason why
   each order was won or lost. Seed and duel-log hash are shown.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders via the two legs), with wins/draws/losses, league points
   (3 per win, 1 per draw) and average score.
4. **Version comparison** — run version X and version Y (default
   Taktik v1 → v2) against the same three opponents on the same seeds; see the
   score difference per duel and every order where the result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import
   of a full duel log (import verifies the hash and re-plays the duel from its
   seed before opening it in Replay).

## Determinism

The same seed and the same two bots always produce exactly the same duel log.
Order sequences come from a seeded PRNG (mulberry32 over an FNV-1a hash of
the seed); bots get a deterministic `state.random`. The replay and arena
screens show the seed and a short hash (cyrb53) of the canonical duel log.

## Built-in bots

| Bot | Behaviour |
|---|---|
| **Sprint v1** | Bids low (cost + ~15% of the spread) to win volume, skipping thin orders. |
| **Marge v1** | Bids for margin (~72% of the spread), passes thin orders. |
| **Taktik v1 / v2** | Adapts to remaining capacity and orders left; v2 asks more, especially when capacity is scarce. |
| **Zufall-fix v1** | Seeded pseudo-random bid in the valid range. |
| **Kalkül v1** | Value-density bot: only chases orders whose ceiling per unit clears a rising threshold. |

## The bot interface

A bot is a JavaScript function that receives the visible state and returns an
integer bid, or `null` to pass:

```js
// state = {
//   seed, leg (0|1), orderIndex (0..29), ordersLeft (incl. current),
//   size (1..5), ceiling (8..28), cost (= 3 * size),
//   myCapacity (starts at 24), myScore, seat (0|1),
//   random: deterministic 0..1 for this seed/bot/leg/order
// }
function myBot(state) {
  if (state.myCapacity < state.size) return null;
  if (state.ceiling <= state.cost) return null; // no profitable bid exists
  return state.cost + 2;
}
```

### Add a bot

1. Open `game/engine.js` and add an entry to the `BOTS` array:
   `{ id, name, version, blurb, bid: myBot }`.
2. Reload `game/index.html` — the bot appears in every picker, the
   leaderboard and version comparisons.
3. Keep it deterministic: no `Math.random()`, no clock — use `state.random`.

## Repository layout

- `game/` — the app (`index.html` at its root, no build step).
- `screenshots/` — live duel, replay, leaderboard, version comparison.
- `main.ts` — Node 22 hand-in program: writes `game/`, `screenshots/` and
  `dossier.json` to `/output` (kit vendored at `vendor/makefun-game.ts`).
- `validate.mjs` — local checks: `node validate.mjs` replays duels, verifies
  rules/determinism/leaderboard/comparison and the hand-in output.

## License

MIT — see `LICENSE`.

## Run it

```sh
# open game/index.html in desktop Chrome, or write the hand-in output:
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=1bj3yj2z&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
