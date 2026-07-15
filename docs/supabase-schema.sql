-- =============================================================
--  Winning Goal Boxes — Supabase / PostgreSQL schema
--  Single-admin World Cup squares pool.
--  Run top-to-bottom in the Supabase SQL editor.
-- =============================================================

-- Extensions ---------------------------------------------------
create extension if not exists "pgcrypto";   -- for gen_random_uuid()

-- =============================================================
--  TABLES
-- =============================================================

-- 1. tournaments ----------------------------------------------
create table if not exists tournaments (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users(id) on delete cascade,
  name           text not null default 'World Cup 2026',
  price_per_box  integer not null default 10,
  total_prize    integer not null default 1000,
  board_locked   boolean not null default false,
  numbers_set    boolean not null default false,
  created_at     timestamptz not null default now()
);

-- 2. players ---------------------------------------------------
create table if not exists players (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid not null references tournaments(id) on delete cascade,
  name           text not null,
  phone          text,
  email          text,
  payment_status text not null default 'pending'
                   check (payment_status in ('pending','paid')),
  created_at     timestamptz not null default now()
);
create index if not exists players_tournament_idx on players(tournament_id);

-- 3. boxes  (100 grid cells; one row per r/c) ------------------
create table if not exists boxes (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid not null references tournaments(id) on delete cascade,
  row_index      smallint not null check (row_index between 0 and 9),
  col_index      smallint not null check (col_index between 0 and 9),
  player_id      uuid references players(id) on delete set null,
  unique (tournament_id, row_index, col_index)
);
create index if not exists boxes_tournament_idx on boxes(tournament_id);
create index if not exists boxes_player_idx on boxes(player_id);

-- 4. board_numbers  (the random 0–9 digit on each axis slot) ---
create table if not exists board_numbers (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid not null references tournaments(id) on delete cascade,
  axis           text not null check (axis in ('row','col')),
  position       smallint not null check (position between 0 and 9),
  digit          smallint not null check (digit between 0 and 9),
  unique (tournament_id, axis, position)
);

-- 5. matches ---------------------------------------------------
create table if not exists matches (
  id             uuid primary key default gen_random_uuid(),
  tournament_id  uuid not null references tournaments(id) on delete cascade,
  round          text not null
                   check (round in ('R32','R16','QF','SF','3RD','FINAL')),
  game_no        integer not null,
  team_a         text,
  team_b         text,
  kickoff        timestamptz,
  payout         integer not null,
  status         text not null default 'scheduled'
                   check (status in ('scheduled','final')),
  created_at     timestamptz not null default now()
);
create index if not exists matches_tournament_idx on matches(tournament_id);

-- 6. match_results  (one per match) ----------------------------
create table if not exists match_results (
  id               uuid primary key default gen_random_uuid(),
  match_id         uuid not null unique references matches(id) on delete cascade,
  score_a          integer,
  score_b          integer,
  is_shootout      boolean not null default false,
  -- regular winning goal
  scorer_name      text,
  jersey_number    integer,
  goal_minute      integer,
  -- shootout
  penalty_taker    text,
  penalty_jersey   integer,
  penalty_round    integer,
  -- resolved
  winning_col      smallint,   -- jersey last digit  (top axis)
  winning_row      smallint,   -- minute/round digit (side axis)
  winning_box_id   uuid references boxes(id) on delete set null,
  winner_player_id uuid references players(id) on delete set null,
  created_at       timestamptz not null default now()
);

-- 7. payouts ---------------------------------------------------
create table if not exists payouts (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references matches(id) on delete cascade,
  player_id   uuid references players(id) on delete set null,
  amount      integer not null,
  status      text not null default 'pending'
                check (status in ('pending','paid')),
  paid_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists payouts_match_idx on payouts(match_id);

-- =============================================================
--  HELPER: resolve a winning box from digits
--  col_digit = jersey % 10 ; row_digit = (minute|round) % 10
-- =============================================================
create or replace function resolve_winning_box(
  p_tournament uuid, p_col_digit smallint, p_row_digit smallint
) returns uuid language sql stable as $$
  select b.id
  from boxes b
  join board_numbers bnc
    on bnc.tournament_id = b.tournament_id
   and bnc.axis = 'col' and bnc.position = b.col_index
   and bnc.digit = p_col_digit
  join board_numbers bnr
    on bnr.tournament_id = b.tournament_id
   and bnr.axis = 'row' and bnr.position = b.row_index
   and bnr.digit = p_row_digit
  where b.tournament_id = p_tournament
  limit 1;
$$;

-- =============================================================
--  SEED HELPER: create the 32-game bracket for a tournament
-- =============================================================
create or replace function seed_bracket(p_tournament uuid)
returns void language plpgsql as $$
declare
  r record;
  i int;
begin
  for r in
    select * from (values
      ('R32',16,10),('R16',8,20),('QF',4,50),
      ('SF',2,100),('3RD',1,80),('FINAL',1,200)
    ) as t(round, games, payout)
  loop
    for i in 1..r.games loop
      insert into matches(tournament_id, round, game_no, payout)
      values (p_tournament, r.round, i, r.payout);
    end loop;
  end loop;
  -- create the 100 empty boxes
  for i in 0..9 loop
    insert into boxes(tournament_id, row_index, col_index)
    select p_tournament, i, g from generate_series(0,9) as g;
  end loop;
end;
$$;

-- =============================================================
--  ROW LEVEL SECURITY  (owner-scoped: each admin sees only
--  their own tournaments and everything beneath them)
-- =============================================================
alter table tournaments   enable row level security;
alter table players       enable row level security;
alter table boxes         enable row level security;
alter table board_numbers enable row level security;
alter table matches       enable row level security;
alter table match_results enable row level security;
alter table payouts       enable row level security;

-- tournaments: owner is auth.uid()
create policy "own tournaments" on tournaments
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- child tables: belong to a tournament owned by auth.uid()
create policy "own players" on players for all
  using (exists (select 1 from tournaments t where t.id = players.tournament_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from tournaments t where t.id = players.tournament_id and t.owner_id = auth.uid()));

create policy "own boxes" on boxes for all
  using (exists (select 1 from tournaments t where t.id = boxes.tournament_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from tournaments t where t.id = boxes.tournament_id and t.owner_id = auth.uid()));

create policy "own board_numbers" on board_numbers for all
  using (exists (select 1 from tournaments t where t.id = board_numbers.tournament_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from tournaments t where t.id = board_numbers.tournament_id and t.owner_id = auth.uid()));

create policy "own matches" on matches for all
  using (exists (select 1 from tournaments t where t.id = matches.tournament_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from tournaments t where t.id = matches.tournament_id and t.owner_id = auth.uid()));

create policy "own match_results" on match_results for all
  using (exists (select 1 from matches m join tournaments t on t.id = m.tournament_id
                 where m.id = match_results.match_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from matches m join tournaments t on t.id = m.tournament_id
                 where m.id = match_results.match_id and t.owner_id = auth.uid()));

create policy "own payouts" on payouts for all
  using (exists (select 1 from matches m join tournaments t on t.id = m.tournament_id
                 where m.id = payouts.match_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from matches m join tournaments t on t.id = m.tournament_id
                 where m.id = payouts.match_id and t.owner_id = auth.uid()));

-- =============================================================
--  PUBLIC READ-ONLY BOARD (shareable link for players)
--  Gated by tournaments.is_public + a hard-to-guess slug.
--  Players reach it at  /board/<public_slug>  with the anon key.
--  Views expose ONLY safe columns — never phone, email,
--  payment_status, or amounts owed.
-- =============================================================
alter table tournaments add column if not exists is_public  boolean not null default false;
alter table tournaments add column if not exists public_slug text unique
  default encode(gen_random_bytes(9), 'hex');

-- Tournament meta (safe fields only)
create or replace view public_board_meta as
  select public_slug, name, price_per_box, total_prize, board_locked, numbers_set
  from tournaments where is_public;

-- Grid cells → owner NAME only (no ids, no contact)
create or replace view public_board_cells as
  select t.public_slug, b.row_index, b.col_index, p.name as player_name
  from boxes b
  join tournaments t on t.id = b.tournament_id
  left join players p on p.id = b.player_id
  where t.is_public;

-- The random digits on each axis
create or replace view public_board_axes as
  select t.public_slug, bn.axis, bn.position, bn.digit
  from board_numbers bn
  join tournaments t on t.id = bn.tournament_id
  where t.is_public;

-- Finished matches → winner NAME only
create or replace view public_results as
  select t.public_slug, m.round, m.game_no, m.team_a, m.team_b,
         r.score_a, r.score_b, r.is_shootout, r.winning_col, r.winning_row,
         wp.name as winner_name, m.payout,
         coalesce(po.status, 'pending') as payout_status
  from matches m
  join tournaments t on t.id = m.tournament_id
  join match_results r on r.match_id = m.id
  left join players wp on wp.id = r.winner_player_id
  left join payouts po on po.match_id = m.id
  where t.is_public and m.status = 'final';

-- Leaderboard → name, box count, winnings
create or replace view public_leaderboard as
  select t.public_slug, p.name,
         (select count(*) from boxes b where b.player_id = p.id) as boxes,
         (select coalesce(sum(po.amount), 0) from payouts po where po.player_id = p.id) as winnings
  from players p
  join tournaments t on t.id = p.tournament_id
  where t.is_public;

-- Anon may read the views only. The views run as owner and bypass
-- table RLS, but each is gated by is_public and exposes safe columns,
-- so no private data leaks. Base tables stay protected by RLS above.
grant select on
  public_board_meta, public_board_cells, public_board_axes,
  public_results, public_leaderboard
to anon;

-- To publish a board:
--   update tournaments set is_public = true where id = '<id>';
--   share  https://your-app.com/board/<public_slug>
-- To unpublish:
--   update tournaments set is_public = false where id = '<id>';

-- =============================================================
--  USAGE
--    1. insert into tournaments(owner_id, name) values (auth.uid(), 'World Cup 2026') returning id;
--    2. select seed_bracket('<tournament-id>');
--    3. app reads/writes the tables above.
--    4. flip is_public to share the read-only board.
-- =============================================================
