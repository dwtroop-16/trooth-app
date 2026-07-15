# Winning Goal Boxes — Build Guide

A World Cup "winning-goal squares" pool you can run as a single admin. This guide
covers the product spec, the data model, user flows, wireframes, the API surface,
the component tree, and an MVP plan. It ships alongside two files:

- **`winning-goal-boxes.jsx`** — a complete, working single-file app you can use today.
- **`supabase-schema.sql`** — the production PostgreSQL/Supabase schema (tables, RLS, helpers).

---

## 0. The two builds (read this first)

You asked for Next.js + Supabase. That's the right production target, and the SQL +
API + component sections below are written for it. But a tool that "one admin runs
manually" shouldn't need a database, auth, and a deploy before it's usable — so the
included `.jsx` is a **self-contained MVP** that runs immediately and saves data on the
device. Use it to run a pool now; graduate to Supabase when you want multi-device
access or a shareable player view.

| | Runnable MVP (included) | Production (documented) |
|---|---|---|
| Stack | Single-file React | Next.js + React + Tailwind + Supabase |
| Storage | On-device key/value | PostgreSQL (Supabase) |
| Auth | None (you're the only admin) | Supabase Auth (email magic link) |
| Multi-device | No | Yes |
| Public player board | Player view + shared link | Anon `/board/<slug>` link |
| Setup time | Zero | ~30 min |

---

## 1. Product spec

### Concept
A 10×10 board (100 boxes). Players buy boxes at **$10** each → a **$1,000** pool. The
top edge holds digits 0–9, the side edge holds digits 0–9; both are assigned **at
random after all boxes are sold**, then the board is locked.

Each knockout match has exactly **one winning square**:

> **Top (columns) = last digit of the winning-goal scorer's jersey number**
> **Side (rows) = last digit of the minute the winning goal was scored**

If the match is decided by penalties:

> **Top = last digit of the decisive penalty taker's jersey number**
> **Side = last digit of the penalty round number**

The owner of the square at that (column-digit, row-digit) intersection wins that
match's payout.

> **Note on the "+" in the rules.** The pairing forms a coordinate, not a sum — a
> single summed number can't address a 2-D grid. The app treats jersey-digit and
> minute/round-digit as the two axes. This is stated in the UI so there's no ambiguity.

### Payout structure (32 games, $1,000 total)

| Round | Games | Per game | Subtotal |
|---|---|---|---|
| Round of 32 | 16 | $10 | $160 |
| Round of 16 | 8 | $20 | $160 |
| Quarterfinals | 4 | $50 | $200 |
| Semifinals | 2 | $100 | $200 |
| 3rd Place Match | 1 | $80 | $80 |
| Final | 1 | $200 | $200 |
| **Total** | **32** | | **$1,000** |

### Feature checklist
- **Admin dashboard** — create tournament; generate & edit the 32-match bracket; assign
  round + payout (auto-set per round); enter score; enter winning-goal scorer, jersey #,
  goal minute; mark as shootout and enter decisive taker + round; **auto-calculate the
  winning square**; mark each payout pending/paid.
- **Players** — add/edit; track name, phone, email, payment status; assign boxes;
  multiple boxes per player.
- **Board** — 10×10 grid; random side/top digit assignment after boxes sold; owner shown
  per square; lock; export PNG and print-to-PDF.
- **Results** — list all knockout games by round; show round, teams, kickoff, payout,
  winner, winning square, box owner; highlight winning player; track total winnings.
- **Reports** — player ledger; collected; paid out; outstanding; match-by-match winners;
  CSV export.

### Non-goals (MVP)
No live sports API. No player self-service. No online payments — the admin records cash/
Venmo status manually.

---

## 2. Database schema

Full DDL is in **`supabase-schema.sql`**. Tables: `tournaments`, `players`, `boxes`,
`board_numbers`, `matches`, `match_results`, `payouts`.

Key design points:
- **`boxes`** is one row per grid cell (`row_index`, `col_index` 0–9), with a nullable
  `player_id`. 100 rows per tournament.
- **`board_numbers`** stores the random digit for each axis slot: `(axis, position, digit)`.
  The `position` is the grid slot (0–9), `digit` is what's printed there.
- The winning square is resolved by joining a match's `winning_col`/`winning_row` digits
  against `board_numbers` to find the matching `boxes.id` — see the
  `resolve_winning_box()` SQL function.
- RLS is **owner-scoped**: `tournaments.owner_id = auth.uid()`, and every child table is
  gated through its tournament. One admin, their own data, nothing leaks.

---

## 3. User flows

**Set up the pool**
1. Create tournament → name + price per box.
2. Generate the 32-match bracket (one click / `seed_bracket`).
3. Add players (name, phone, email).

**Sell & assign boxes**
4. On the Board, pick a player and tap squares to assign them. Repeat per player.
5. Mark each player paid as money comes in.

**Lock the board**
6. When 100 boxes are sold, **Assign numbers** (random side/top digits). Re-roll if you like.
7. **Lock board.** From here, every result resolves to a real owner.

**Run each match**
8. After a game, open the match → enter score, scorer, jersey #, minute (or shootout
   taker + round). The winning square and owner appear instantly.
9. Pay the winner, then tap **Mark paid**.

**Reconcile**
10. Reports shows collected vs. outstanding vs. paid-out, a per-player ledger, and the
    match-by-match winners. Export either table to CSV.

---

## 4. Admin wireframes

```
┌──────────────────────────────────────────────────────────────┐
│  ⚽ Winning Goal Boxes        World Cup 2026 · $10/box         │  ← scoreboard header
│  SOLD 100/100  COLLECTED $720  OUTSTANDING $280  POOL $1,000   │
├──────────────────────────────────────────────────────────────┤
│  [Board] [Players] [Matches] [Reports] [Setup]                 │  ← sticky nav
├──────────────────────────────────────────────────────────────┤
│  BOARD                                   [PNG] [Print / PDF]    │
│  Paint for: (Jordan ▾)   [Assign numbers] [Lock board]         │
│  100/100 sold · $1,000 if all paid · Board locked              │
│                                                                │
│        3  7  0  9  1  5  8  2  4  6     ← top = jersey digit   │
│     ┌──┬──┬──┬──┬──┬──┬──┬──┬──┬──┐                            │
│   4 │JR│  │MK│  │██│..│  │  │  │  │  ← ██ = winning square      │
│   1 │  │..│  │JR│  │  │  │MK│  │  │     (gold, shows round)     │
│   …                                                            │
│     └──┴──┴──┴──┴──┴──┴──┴──┴──┴──┘                            │
│   ↑ side = minute / penalty-round digit                        │
└──────────────────────────────────────────────────────────────┘

ENTER RESULT (modal)
┌───────────────────────────────────────────────┐
│ Team A [Brazil]      Team B [Argentina]        │
│ Score A [2]  Score B [1]  Kickoff [Jul 5, 8pm] │
│ ☐ Decided by penalty shootout                  │
│ Scorer [Vinícius]  Jersey# [7]  Minute [83]    │
│ ┌───────────────────────────────────────────┐ │
│ │ AUTO WINNING SQUARE   7 · 3   → Jordan R.  │ │ ← live preview
│ └───────────────────────────────────────────┘ │
│             [Cancel]  [Save result]            │
└───────────────────────────────────────────────┘
```

---

## 5. API routes (Next.js production)

Thin route handlers over Supabase. All are admin-only (session required); RLS enforces
ownership server-side too.

```
POST   /api/tournaments              create + seed 32-match bracket + 100 boxes
GET    /api/tournaments/:id          tournament + summary stats

GET    /api/players?tournament=:id   list players (+ box counts, winnings)
POST   /api/players                  create
PATCH  /api/players/:id              edit / set payment_status
DELETE /api/players/:id              remove (frees their boxes)

PATCH  /api/boxes                    bulk assign { tournamentId, cells:[{r,c,playerId}] }
POST   /api/board/numbers            roll random row/col digits
POST   /api/board/lock               { locked: true|false }

GET    /api/matches?tournament=:id   list by round
PATCH  /api/matches/:id              edit teams/kickoff
POST   /api/matches/:id/result       enter result → computes winning square,
                                     resolves owner, creates/updates payout
PATCH  /api/payouts/:id              { status: 'paid'|'pending' }

GET    /api/reports/ledger?tournament=:id   player ledger (CSV via ?format=csv)
GET    /api/reports/winners?tournament=:id  match winners (CSV via ?format=csv)

-- public, no auth (anon key); reads the safe views only:
PATCH  /api/tournaments/:id/publish  { is_public: true|false }
GET    /api/board/:slug              public board: meta + cells + axes + results + leaderboard
```

**Winning-square calc (server, shared with client):**
```ts
const lastDigit = (n: number) => ((n % 10) + 10) % 10;

function winningDigits(r: MatchResult) {
  return r.isShootout
    ? { col: lastDigit(r.penaltyJersey), row: lastDigit(r.penaltyRound) }
    : { col: lastDigit(r.jerseyNumber), row: lastDigit(r.goalMinute) };
}
// then: resolve_winning_box(tournamentId, col, row) → box → player → payout
```

---

## 6. React component structure

```
app/
  layout.tsx
  page.tsx                      → redirect to /t/[id] or onboarding
  board/[slug]/page.tsx         → PUBLIC read-only board (anon, no auth)
  t/[id]/
    layout.tsx                  ScoreboardHeader + Nav + money summary
    board/page.tsx              <BoardView/>
    players/page.tsx            <PlayersView/>
    matches/page.tsx            <MatchesView/>
    reports/page.tsx            <ReportsView/>
    setup/page.tsx              <SetupView/>

components/
  ScoreboardHeader.tsx          tournament + Stat pills
  Nav.tsx
  public/
    PublicBoard.tsx             read-only grid + leaderboard + results (safe views)
  board/
    BoardGrid.tsx               10×10 grid, owner initials, gold winning cells
    BoardControls.tsx           player picker · assign numbers · lock · export
  players/
    PlayerTable.tsx
    PlayerForm.tsx              (modal)
  matches/
    MatchCard.tsx               teams · score · winning square · payout toggle
    ResultForm.tsx              (modal) live winning-square preview
  reports/
    MoneyCards.tsx
    LedgerTable.tsx
    WinnersTable.tsx
  ui/ Btn, Field, TextInput, Modal, Stat, Card

lib/
  supabase/client.ts  server.ts
  squares.ts                    lastDigit · winningDigits · deriveWinner
  rounds.ts                     ROUNDS config (counts + payouts)
  csv.ts                        downloadCSV
  board-image.ts                canvas → PNG export
```

The included `.jsx` mirrors this structure inside one file — `BoardView`,
`PlayersView`, `MatchesView`, `ReportsView`, `SetupView`, the `ui` primitives, and the
`squares`/`csv`/`board-image` helpers are all there, ready to split out.

---

## 7. Supabase setup

1. Create a Supabase project.
2. Paste **`supabase-schema.sql`** into the SQL editor and run it.
3. Enable **Email** auth (magic link is simplest for a solo admin).
4. Add env vars to Next.js: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
5. On first login: `insert into tournaments(owner_id, name) values (auth.uid(), 'World Cup 2026')`,
   then `select seed_bracket('<id>')`.
6. RLS is already on and owner-scoped — no extra config needed.

---

## 7b. Public read-only board for players

A board players can watch without being able to edit anything — and without seeing
each other's contact details, payment status, or amounts owed.

**In the runnable app.** Tap **Player view** (top-right of the header) to switch to the
read-only board: the grid with owners and lit winning squares, a leaderboard, and the
results table. Nothing is editable, and only names + box counts + winnings are shown.
The view is mirrored to the app's *shared* storage, so if you share the app link, anyone
who opens it can switch to Player view and see the same live board. A link ending in
`#player` opens straight into Player view. Tap **Admin** to return.

What players never see: phone, email, paid/unpaid status, amount owed, net position,
or any of the admin controls.

**In the production build.** Each tournament gets a hard-to-guess `public_slug` and an
`is_public` flag. Flip `is_public` on and share `https://your-app.com/board/<slug>`. That
page reads five anon-accessible **views** (`public_board_meta`, `public_board_cells`,
`public_board_axes`, `public_results`, `public_leaderboard`) that expose safe columns
only — the underlying tables stay locked behind owner-scoped RLS. Flip `is_public` off to
revoke the link instantly.

---

**Phase 0 — Use it now (done).** Run `winning-goal-boxes.jsx`. Sell boxes, assign
numbers, enter results, export. Zero infra.

**Phase 1 — Port to Next.js (½ day).** Scaffold `create-next-app` + Tailwind, drop in
the components above, keep state local (no DB yet). Mostly a copy/restructure of the JSX.

**Phase 2 — Wire Supabase (1 day).** Run the schema, add auth, replace local state with
Supabase reads/writes, move `resolve_winning_box` to the DB. Add the API routes.

**Phase 3 — Share & polish (½ day).** Public read-only board link (uncomment the anon
`select` policy, scope to one tournament), deploy to Vercel, add CSV download routes.

**Stretch.** SMS the winner via Twilio on result entry; multiple concurrent tournaments;
audit log of payout changes.

---

## Appendix — calculation examples

| Situation | Inputs | Square (top · side) |
|---|---|---|
| Open play | jersey 17, minute 83 | **7 · 3** |
| Open play | jersey 9, minute 90 | **9 · 0** |
| Open play | jersey 23, minute 45 | **3 · 5** |
| Shootout | taker jersey 11, round 4 | **1 · 4** |
| Shootout | taker jersey 7, round 12 | **7 · 2** |

The owner of the cell whose **top digit** matches the first number and whose **side
digit** matches the second number wins the match payout.
