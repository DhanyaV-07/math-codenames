-- ============================================================================
-- Math Codenames (NMD 2026) — Migration 001: Isolated `codenames` Schema
-- Safe for shared Supabase project with Math KBC in `public`.
-- ============================================================================

create schema if not exists codenames;

-- Lock down schema access immediately (and future objects created in it)
revoke all on schema codenames from public, anon, authenticated;
grant usage on schema codenames to service_role;

alter default privileges in schema codenames revoke all on tables from public, anon, authenticated;
alter default privileges in schema codenames revoke all on sequences from public, anon, authenticated;
alter default privileges in schema codenames revoke all on functions from public, anon, authenticated;

-- 1. Authenticated Event Hosts (linked to Supabase Auth; isolated from Math KBC)
create table if not exists codenames.hosts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (btrim(email) <> ''),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. Mathematical Terms Reference Bank (100 terms from uploaded index.html)
create table if not exists codenames.math_terms (
  id uuid primary key default gen_random_uuid(),
  deck_code text not null check (deck_code in ('dual', 'analysis', 'geometry', 'prob')),
  word text not null unique check (btrim(word) <> '' and word = upper(btrim(word))),
  definition text not null check (btrim(definition) <> ''),
  is_ambiguous boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_cn_math_terms_deck_code
  on codenames.math_terms (deck_code);

-- 3. Globally Unique Event Teams (case & whitespace insensitive)
create table if not exists codenames.teams (
  id uuid primary key default gen_random_uuid(),
  team_name text not null check (char_length(btrim(team_name)) between 2 and 32),
  normalised_team_name text generated always as (
    lower(regexp_replace(btrim(team_name), '\s+', ' ', 'g'))
  ) stored unique,
  created_at timestamptz not null default now()
);

-- 4. Independent Game Rooms
create table if not exists codenames.game_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null check (room_code ~ '^[A-Z0-9]{4,12}$'),
  host_id uuid not null references codenames.hosts(user_id) on delete restrict,
  red_team_id uuid not null references codenames.teams(id) on delete restrict,
  blue_team_id uuid not null references codenames.teams(id) on delete restrict,
  selected_deck text not null check (selected_deck in ('random', 'dual', 'analysis', 'geometry', 'prob')),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'completed', 'archived')),
  current_turn text not null default 'red' check (current_turn in ('red', 'blue')),
  current_phase text not null default 'waiting_start' check (current_phase in ('waiting_start', 'waiting_clue', 'guessing', 'completed')),
  red_score integer not null default 0,
  blue_score integer not null default 0,
  red_remaining smallint not null default 9 check (red_remaining between 0 and 9),
  blue_remaining smallint not null default 8 check (blue_remaining between 0 and 8),
  turn_counter integer not null default 0 check (turn_counter >= 0),
  version bigint not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  deadline_at timestamptz,
  phase_deadline_at timestamptz,
  completed_at timestamptz,
  archived_at timestamptz,
  winner_team_id uuid references codenames.teams(id) on delete restrict,
  winner_side text check (winner_side is null or winner_side in ('red', 'blue', 'tie')),
  completion_reason text,
  constraint chk_cn_distinct_teams check (red_team_id <> blue_team_id)
);

-- Active/waiting/completed room codes stay locked until archived
create unique index if not exists idx_cn_game_rooms_active_code
  on codenames.game_rooms (room_code)
  where status in ('waiting', 'active', 'completed');

create index if not exists idx_cn_game_rooms_host_status
  on codenames.game_rooms (host_id, status);

create index if not exists idx_cn_game_rooms_status_created
  on codenames.game_rooms (status, created_at desc);

-- 5. Participant & Spectator Sessions (SHA-256 hash only — never raw tokens)
create table if not exists codenames.participant_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references codenames.game_rooms(id) on delete cascade,
  team_id uuid references codenames.teams(id) on delete restrict,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  role text not null check (role in ('red_spy', 'blue_spy', 'red_op', 'blue_op', 'spectator')),
  token_hash text not null unique check (char_length(token_hash) = 64),
  connection_status text not null default 'connected' check (connection_status in ('connected', 'disconnected')),
  session_status text not null default 'active' check (session_status in ('active', 'revoked', 'expired')),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint chk_cn_participant_team_for_role check (
    (role = 'spectator' and team_id is null)
    or (role <> 'spectator' and team_id is not null)
  )
);

-- Only one active session per restricted role per room
create unique index if not exists idx_cn_participant_sessions_active_role
  on codenames.participant_sessions (room_id, role)
  where role <> 'spectator' and session_status = 'active';

create index if not exists idx_cn_participant_sessions_room_status
  on codenames.participant_sessions (room_id, session_status);

-- 6. Server-Side Secret Board
create table if not exists codenames.game_cards (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references codenames.game_rooms(id) on delete cascade,
  term_id uuid references codenames.math_terms(id) on delete restrict,
  word text not null check (btrim(word) <> '' and word = upper(btrim(word))),
  definition text not null check (btrim(definition) <> ''),
  category text not null check (category in ('red', 'blue', 'neutral', 'assassin')),
  base_position smallint not null check (base_position between 0 and 24),
  revealed boolean not null default false,
  revealed_by uuid references codenames.participant_sessions(id) on delete set null,
  revealed_at timestamptz,
  point_delta smallint,
  unique (room_id, base_position),
  unique (room_id, word),
  unique (id, room_id)
);

create index if not exists idx_cn_game_cards_room_category
  on codenames.game_cards (room_id, category);

-- 7. Independent Role-Specific Board Permutations
create table if not exists codenames.board_permutations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references codenames.game_rooms(id) on delete cascade,
  role_scope text not null check (role_scope in ('red_spy', 'blue_spy', 'red_op', 'blue_op', 'spectator')),
  card_id uuid not null,
  visual_position smallint not null check (visual_position between 0 and 24),
  unique (room_id, role_scope, visual_position),
  unique (room_id, role_scope, card_id),
  foreign key (card_id, room_id) references codenames.game_cards(id, room_id) on delete cascade
);

-- 8. Turn History & Phase Timers
create table if not exists codenames.game_turns (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references codenames.game_rooms(id) on delete cascade,
  turn_number integer not null check (turn_number >= 1),
  team_id uuid not null references codenames.teams(id) on delete restrict,
  side text not null check (side in ('red', 'blue')),
  clue_word text,
  normalised_clue text,
  clue_number smallint check (clue_number is null or clue_number between 1 and 9),
  turn_status text not null check (turn_status in ('waiting_clue', 'guessing', 'ended')),
  guesses_made smallint not null default 0 check (guesses_made >= 0),
  bonus_guess_unlocked boolean not null default false,
  bonus_guess_used boolean not null default false,
  started_at timestamptz not null default now(),
  clue_submitted_at timestamptz,
  phase_deadline_at timestamptz not null,
  completed_at timestamptz,
  end_reason text,
  unique (room_id, turn_number)
);

create unique index if not exists idx_cn_game_turns_single_open
  on codenames.game_turns (room_id)
  where turn_status in ('waiting_clue', 'guessing');

-- 9. Durable Activity Log & Idempotency Ledger
create table if not exists codenames.game_actions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references codenames.game_rooms(id) on delete cascade,
  turn_id uuid references codenames.game_turns(id) on delete set null,
  participant_id uuid references codenames.participant_sessions(id) on delete set null,
  actor_host_id uuid references codenames.hosts(user_id) on delete set null,
  action_type text not null check (
    action_type in (
      'room_created',
      'participant_joined',
      'participant_left',
      'participant_revoked',
      'game_started',
      'clue_submitted',
      'tile_revealed',
      'turn_ended',
      'spymaster_timeout',
      'operative_timeout',
      'assassin_hit',
      'team_won',
      'game_timeout',
      'game_finished_by_host',
      'room_archived'
    )
  ),
  card_id uuid references codenames.game_cards(id) on delete set null,
  score_delta smallint not null default 0,
  is_public boolean not null default true,
  public_message text not null,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_cn_game_actions_room_created
  on codenames.game_actions (room_id, created_at desc);

-- 10. Final Saved Game Results (idempotent per room & team)
create table if not exists codenames.game_results (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references codenames.game_rooms(id) on delete cascade,
  team_id uuid not null references codenames.teams(id) on delete restrict,
  side text not null check (side in ('red', 'blue')),
  final_score integer not null,
  own_tiles_found smallint not null default 0 check (own_tiles_found between 0 and 9),
  opponent_tiles_hit smallint not null default 0 check (opponent_tiles_hit between 0 and 9),
  neutral_tiles_hit smallint not null default 0 check (neutral_tiles_hit between 0 and 7),
  assassin_hit boolean not null default false,
  result_status text not null check (result_status in ('win', 'loss', 'tie')),
  completion_reason text not null,
  started_at timestamptz,
  completed_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (room_id, team_id),
  unique (room_id, side)
);

-- 11. Event-Wide Cumulative Leaderboard View
create or replace view codenames.event_leaderboard
with (security_invoker = true) as
select
  rank() over (
    order by
      sum(gr.final_score) desc,
      sum(case when gr.result_status = 'win' then 1 else 0 end) desc,
      min(gr.completed_at) asc
  )::integer as rank,
  t.id as team_id,
  t.team_name,
  count(gr.id)::integer as games_played,
  sum(gr.final_score)::integer as total_score,
  sum(case when gr.result_status = 'win' then 1 else 0 end)::integer as wins,
  sum(case when gr.result_status = 'loss' then 1 else 0 end)::integer as losses,
  sum(case when gr.result_status = 'tie' then 1 else 0 end)::integer as ties,
  string_agg(rm.room_code, ', ' order by gr.completed_at asc) as room_codes,
  max(gr.completed_at) as last_played_at
from codenames.game_results gr
join codenames.teams t on t.id = gr.team_id
join codenames.game_rooms rm on rm.id = gr.room_id
group by t.id, t.team_name;

-- ============================================================================
-- ROW LEVEL SECURITY & `service_role`-ONLY GRANTS (scoped strictly to `codenames`)
-- ============================================================================

alter table codenames.hosts enable row level security;
alter table codenames.math_terms enable row level security;
alter table codenames.teams enable row level security;
alter table codenames.game_rooms enable row level security;
alter table codenames.participant_sessions enable row level security;
alter table codenames.game_cards enable row level security;
alter table codenames.board_permutations enable row level security;
alter table codenames.game_turns enable row level security;
alter table codenames.game_actions enable row level security;
alter table codenames.game_results enable row level security;

revoke all on all tables in schema codenames from public, anon, authenticated;
revoke all on all sequences in schema codenames from public, anon, authenticated;
revoke all on codenames.event_leaderboard from public, anon, authenticated;

grant all on all tables in schema codenames to service_role;
grant all on all sequences in schema codenames to service_role;
grant select on codenames.event_leaderboard to service_role;
