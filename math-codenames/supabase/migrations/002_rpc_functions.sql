-- ============================================================================
-- Math Codenames — Migration 002: Atomic RPC Functions (`codenames` schema)
-- Strictly `service_role` executable; zero changes to `public`.
-- ============================================================================

create or replace function codenames._mc_normalize_space(p_text text)
returns text
language sql
immutable
as $$
  select regexp_replace(btrim(coalesce(p_text, '')), '\s+', ' ', 'g');
$$;

-- Internal: finalize room idempotently (caller holds FOR UPDATE lock)
create or replace function codenames._mc_finalize_room_internal(
  p_room_id uuid,
  p_winner_side text,
  p_reason text,
  p_actor_host_id uuid,
  p_action_type text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_room codenames.game_rooms%rowtype;
  v_now timestamptz := clock_timestamp();
  v_winner_team_id uuid;
  v_red_status text;
  v_blue_status text;
  v_red_own smallint := 0;
  v_red_opp smallint := 0;
  v_red_neu smallint := 0;
  v_red_ass boolean := false;
  v_blue_own smallint := 0;
  v_blue_opp smallint := 0;
  v_blue_neu smallint := 0;
  v_blue_ass boolean := false;
  v_winner_label text;
begin
  select * into v_room
  from codenames.game_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_room.status in ('completed', 'archived') then
    return jsonb_build_object(
      'already_completed', true,
      'status', v_room.status,
      'winner_side', v_room.winner_side
    );
  end if;

  if p_winner_side = 'red' then
    v_winner_team_id := v_room.red_team_id;
    v_red_status := 'win';
    v_blue_status := 'loss';
    select team_name into v_winner_label from codenames.teams where id = v_room.red_team_id;
  elsif p_winner_side = 'blue' then
    v_winner_team_id := v_room.blue_team_id;
    v_red_status := 'loss';
    v_blue_status := 'win';
    select team_name into v_winner_label from codenames.teams where id = v_room.blue_team_id;
  else
    p_winner_side := 'tie';
    v_winner_team_id := null;
    v_red_status := 'tie';
    v_blue_status := 'tie';
    v_winner_label := 'Tie';
  end if;

  update codenames.game_turns
  set turn_status = 'ended',
      completed_at = v_now,
      end_reason = p_action_type
  where room_id = p_room_id
    and turn_status in ('waiting_clue', 'guessing');

  select
    coalesce(count(*) filter (where ps.team_id = v_room.red_team_id and gc.category = 'red'), 0),
    coalesce(count(*) filter (where ps.team_id = v_room.red_team_id and gc.category = 'blue'), 0),
    coalesce(count(*) filter (where ps.team_id = v_room.red_team_id and gc.category = 'neutral'), 0),
    coalesce(bool_or(ps.team_id = v_room.red_team_id and gc.category = 'assassin'), false),
    coalesce(count(*) filter (where ps.team_id = v_room.blue_team_id and gc.category = 'blue'), 0),
    coalesce(count(*) filter (where ps.team_id = v_room.blue_team_id and gc.category = 'red'), 0),
    coalesce(count(*) filter (where ps.team_id = v_room.blue_team_id and gc.category = 'neutral'), 0),
    coalesce(bool_or(ps.team_id = v_room.blue_team_id and gc.category = 'assassin'), false)
  into
    v_red_own, v_red_opp, v_red_neu, v_red_ass,
    v_blue_own, v_blue_opp, v_blue_neu, v_blue_ass
  from codenames.game_actions ga
  join codenames.game_cards gc on gc.id = ga.card_id
  left join codenames.participant_sessions ps on ps.id = ga.participant_id
  where ga.room_id = p_room_id
    and ga.action_type in ('tile_revealed', 'assassin_hit');

  update codenames.game_rooms
  set status = 'completed',
      current_phase = 'completed',
      phase_deadline_at = null,
      completed_at = v_now,
      winner_team_id = v_winner_team_id,
      winner_side = p_winner_side,
      completion_reason = p_reason,
      version = version + 1
  where id = p_room_id;

  insert into codenames.game_results (
    room_id, team_id, side, final_score,
    own_tiles_found, opponent_tiles_hit, neutral_tiles_hit, assassin_hit,
    result_status, completion_reason, started_at, completed_at
  ) values
  (
    p_room_id, v_room.red_team_id, 'red', v_room.red_score,
    v_red_own, v_red_opp, v_red_neu, v_red_ass,
    v_red_status, p_reason, v_room.started_at, v_now
  ),
  (
    p_room_id, v_room.blue_team_id, 'blue', v_room.blue_score,
    v_blue_own, v_blue_opp, v_blue_neu, v_blue_ass,
    v_blue_status, p_reason, v_room.started_at, v_now
  )
  on conflict (room_id, team_id) do nothing;

  insert into codenames.game_actions (
    room_id, actor_host_id, action_type, score_delta, is_public, public_message, idempotency_key, created_at
  ) values (
    p_room_id,
    p_actor_host_id,
    p_action_type,
    0,
    true,
    case
      when p_winner_side = 'tie' then 'Game completed in a tie. ' || p_reason
      else v_winner_label || ' wins! ' || p_reason
    end,
    p_idempotency_key,
    v_now
  );

  return jsonb_build_object(
    'already_completed', false,
    'status', 'completed',
    'winner_side', p_winner_side,
    'completion_reason', p_reason
  );
end;
$$;

-- Internal: advance expired authoritative server timers
create or replace function codenames._mc_advance_expired_timers_internal(
  p_room_id uuid,
  p_now timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_room codenames.game_rooms%rowtype;
  v_turn codenames.game_turns%rowtype;
  v_winner text;
  v_opp_side text;
  v_opp_team_id uuid;
  v_cur_team_name text;
  v_opp_team_name text;
  v_next_deadline timestamptz;
  v_timeout_action text;
  v_timeout_msg text;
begin
  select * into v_room
  from codenames.game_rooms
  where id = p_room_id
  for update;

  if not found or v_room.status <> 'active' then
    return jsonb_build_object('changed', false, 'event', null);
  end if;

  if v_room.deadline_at is not null and p_now >= v_room.deadline_at then
    if v_room.red_score > v_room.blue_score then
      v_winner := 'red';
    elsif v_room.blue_score > v_room.red_score then
      v_winner := 'blue';
    else
      v_winner := 'tie';
    end if;

    perform codenames._mc_finalize_room_internal(
      p_room_id,
      v_winner,
      '10-minute match timer expired.',
      null,
      'game_timeout',
      'game_timeout:' || p_room_id::text
    );

    return jsonb_build_object('changed', true, 'event', 'game_timeout', 'winner_side', v_winner);
  end if;

  select * into v_turn
  from codenames.game_turns
  where room_id = p_room_id
    and turn_status in ('waiting_clue', 'guessing')
  for update;

  if found and v_turn.phase_deadline_at is not null and p_now >= v_turn.phase_deadline_at then
    v_opp_side := case when v_room.current_turn = 'red' then 'blue' else 'red' end;
    v_opp_team_id := case when v_opp_side = 'red' then v_room.red_team_id else v_room.blue_team_id end;

    select team_name into v_cur_team_name from codenames.teams where id = v_turn.team_id;
    select team_name into v_opp_team_name from codenames.teams where id = v_opp_team_id;

    if v_turn.turn_status = 'waiting_clue' then
      v_timeout_action := 'spymaster_timeout';
      v_timeout_msg := v_cur_team_name || '''s Spymaster ran out of time (30s). Turn passed to ' || v_opp_team_name || '.';
    else
      v_timeout_action := 'operative_timeout';
      v_timeout_msg := v_cur_team_name || '''s Operatives ran out of time (20s). Turn passed to ' || v_opp_team_name || '.';
    end if;

    update codenames.game_turns
    set turn_status = 'ended',
        completed_at = p_now,
        end_reason = v_timeout_action
    where id = v_turn.id;

    insert into codenames.game_actions (
      room_id, turn_id, action_type, score_delta, is_public, public_message, created_at
    ) values (
      p_room_id, v_turn.id, v_timeout_action, 0, true, v_timeout_msg, p_now
    );

    v_next_deadline := least(p_now + interval '30 seconds', v_room.deadline_at);

    insert into codenames.game_turns (
      room_id, turn_number, team_id, side, turn_status, started_at, phase_deadline_at
    ) values (
      p_room_id, v_room.turn_counter + 1, v_opp_team_id, v_opp_side, 'waiting_clue', p_now, v_next_deadline
    );

    update codenames.game_rooms
    set current_turn = v_opp_side,
        current_phase = 'waiting_clue',
        turn_counter = turn_counter + 1,
        phase_deadline_at = v_next_deadline,
        version = version + 1
    where id = p_room_id;

    return jsonb_build_object('changed', true, 'event', v_timeout_action);
  end if;

  return jsonb_build_object('changed', false, 'event', null);
end;
$$;

-- 1. Create room, register unique teams, store secret board & 5 permutations atomically
create or replace function codenames.create_room_tx(
  p_host_id uuid,
  p_room_code text,
  p_red_team_name text,
  p_blue_team_name text,
  p_selected_deck text,
  p_cards jsonb,
  p_permutations jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_red_name text := codenames._mc_normalize_space(p_red_team_name);
  v_blue_name text := codenames._mc_normalize_space(p_blue_team_name);
  v_red_team_id uuid;
  v_blue_team_id uuid;
  v_room_id uuid;
  v_scope text;
  v_cnt integer;
  v_red_cnt integer;
  v_blue_cnt integer;
  v_neu_cnt integer;
  v_ass_cnt integer;
  v_distinct_words integer;
  v_distinct_pos integer;
  v_min_pos integer;
  v_max_pos integer;
begin
  if not exists (
    select 1 from codenames.hosts where user_id = p_host_id and is_active = true
  ) then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  if v_code !~ '^[A-Z0-9]{4,12}$' then
    raise exception 'INVALID_ROOM_CODE' using errcode = 'P0001';
  end if;

  if p_selected_deck not in ('random', 'dual', 'analysis', 'geometry', 'prob') then
    raise exception 'INVALID_DECK' using errcode = 'P0001';
  end if;

  if char_length(v_red_name) not between 2 and 32 or char_length(v_blue_name) not between 2 and 32 then
    raise exception 'INVALID_TEAM_NAME' using errcode = 'P0001';
  end if;

  if lower(v_red_name) = lower(v_blue_name) then
    raise exception 'DUPLICATE_TEAM_NAME_IN_ROOM' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_cards) <> 'array' then
    raise exception 'INVALID_BOARD_CARDS' using errcode = 'P0001';
  end if;

  select
    count(*),
    count(*) filter (where c->>'category' = 'red'),
    count(*) filter (where c->>'category' = 'blue'),
    count(*) filter (where c->>'category' = 'neutral'),
    count(*) filter (where c->>'category' = 'assassin'),
    count(distinct upper(btrim(coalesce(c->>'word', '')))),
    count(distinct (c->>'base_position')::integer),
    min((c->>'base_position')::integer),
    max((c->>'base_position')::integer)
  into
    v_cnt, v_red_cnt, v_blue_cnt, v_neu_cnt, v_ass_cnt,
    v_distinct_words, v_distinct_pos, v_min_pos, v_max_pos
  from jsonb_array_elements(p_cards) as c;

  if v_cnt <> 25 or v_red_cnt <> 9 or v_blue_cnt <> 8 or v_neu_cnt <> 7 or v_ass_cnt <> 1
     or v_distinct_words <> 25 or v_distinct_pos <> 25 or v_min_pos <> 0 or v_max_pos <> 24 then
    raise exception 'INVALID_BOARD_DISTRIBUTION' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_permutations) <> 'object' then
    raise exception 'INVALID_PERMUTATIONS' using errcode = 'P0001';
  end if;

  foreach v_scope in array array['red_spy', 'blue_spy', 'red_op', 'blue_op', 'spectator'] loop
    if jsonb_typeof(p_permutations -> v_scope) <> 'array'
       or jsonb_array_length(p_permutations -> v_scope) <> 25 then
      raise exception 'INVALID_PERMUTATIONS' using errcode = 'P0001';
    end if;

    select count(distinct val::integer), min(val::integer), max(val::integer)
    into v_distinct_pos, v_min_pos, v_max_pos
    from jsonb_array_elements_text(p_permutations -> v_scope) as t(val);

    if v_distinct_pos <> 25 or v_min_pos <> 0 or v_max_pos <> 24 then
      raise exception 'INVALID_PERMUTATIONS' using errcode = 'P0001';
    end if;
  end loop;

  begin
    insert into codenames.teams (team_name)
    values (v_red_name)
    returning id into v_red_team_id;
  exception when unique_violation then
    raise exception 'RED_TEAM_NAME_TAKEN' using errcode = 'P0001';
  end;

  begin
    insert into codenames.teams (team_name)
    values (v_blue_name)
    returning id into v_blue_team_id;
  exception when unique_violation then
    raise exception 'BLUE_TEAM_NAME_TAKEN' using errcode = 'P0001';
  end;

  begin
    insert into codenames.game_rooms (
      room_code, host_id, red_team_id, blue_team_id, selected_deck,
      status, current_turn, current_phase
    ) values (
      v_code, p_host_id, v_red_team_id, v_blue_team_id, p_selected_deck,
      'waiting', 'red', 'waiting_start'
    )
    returning id into v_room_id;
  exception when unique_violation then
    raise exception 'ROOM_CODE_TAKEN' using errcode = 'P0001';
  end;

  insert into codenames.game_cards (
    room_id, term_id, word, definition, category, base_position
  )
  select
    v_room_id,
    nullif(c->>'term_id', '')::uuid,
    upper(btrim(c->>'word')),
    btrim(c->>'definition'),
    c->>'category',
    (c->>'base_position')::smallint
  from jsonb_array_elements(p_cards) as c;

  foreach v_scope in array array['red_spy', 'blue_spy', 'red_op', 'blue_op', 'spectator'] loop
    insert into codenames.board_permutations (
      room_id, role_scope, card_id, visual_position
    )
    select
      v_room_id,
      v_scope,
      gc.id,
      (t.ord - 1)::smallint
    from jsonb_array_elements_text(p_permutations -> v_scope) with ordinality as t(val, ord)
    join codenames.game_cards gc
      on gc.room_id = v_room_id
     and gc.base_position = (t.val)::smallint;
  end loop;

  insert into codenames.game_actions (
    room_id, actor_host_id, action_type, score_delta, is_public, public_message
  ) values (
    v_room_id,
    p_host_id,
    'room_created',
    0,
    true,
    'Room ' || v_code || ' created: ' || v_red_name || ' (Red) vs ' || v_blue_name || ' (Blue).'
  );

  return jsonb_build_object(
    'room_id', v_room_id,
    'room_code', v_code,
    'red_team_id', v_red_team_id,
    'blue_team_id', v_blue_team_id,
    'red_team_name', v_red_name,
    'blue_team_name', v_blue_name,
    'selected_deck', p_selected_deck,
    'status', 'waiting'
  );
end;
$$;

-- 2. Participant or Spectator Join
create or replace function codenames.join_room_tx(
  p_room_code text,
  p_team_name text,
  p_role text,
  p_display_name text,
  p_token_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_room codenames.game_rooms%rowtype;
  v_expected_team codenames.teams%rowtype;
  v_norm_input text := lower(codenames._mc_normalize_space(p_team_name));
  v_display text := codenames._mc_normalize_space(p_display_name);
  v_team_id uuid := null;
  v_team_label text := null;
  v_session_id uuid;
  v_role_label text;
begin
  if p_role not in ('red_spy', 'blue_spy', 'red_op', 'blue_op', 'spectator') then
    raise exception 'INVALID_ROLE' using errcode = 'P0001';
  end if;

  select * into v_room
  from codenames.game_rooms
  where room_code = v_code
    and status in ('waiting', 'active')
  for update;

  if not found then
    raise exception 'ROOM_NOT_AVAILABLE' using errcode = 'P0001';
  end if;

  if p_role <> 'spectator' then
    if v_norm_input = '' then
      raise exception 'TEAM_NAME_REQUIRED' using errcode = 'P0001';
    end if;

    v_team_id := case
      when p_role in ('red_spy', 'red_op') then v_room.red_team_id
      else v_room.blue_team_id
    end;

    select * into v_expected_team from codenames.teams where id = v_team_id;

    if v_expected_team.normalised_team_name <> v_norm_input then
      raise exception 'TEAM_MISMATCH' using errcode = 'P0001';
    end if;

    v_team_label := v_expected_team.team_name;
    if v_display = '' then
      v_display := v_team_label;
    end if;
  else
    if v_display = '' then
      v_display := 'Spectator';
    end if;
  end if;

  v_display := left(v_display, 40);

  begin
    insert into codenames.participant_sessions (
      room_id, team_id, display_name, role, token_hash,
      connection_status, session_status, expires_at
    ) values (
      v_room.id, v_team_id, v_display, p_role, p_token_hash,
      'connected', 'active', p_expires_at
    )
    returning id into v_session_id;
  exception when unique_violation then
    raise exception 'ROLE_ALREADY_TAKEN' using errcode = 'P0001';
  end;

  v_role_label := case p_role
    when 'red_spy' then 'Red Spymaster'
    when 'blue_spy' then 'Blue Spymaster'
    when 'red_op' then 'Red Operative'
    when 'blue_op' then 'Blue Operative'
    else 'Spectator'
  end;

  update codenames.game_rooms set version = version + 1 where id = v_room.id;

  insert into codenames.game_actions (
    room_id, participant_id, action_type, score_delta, is_public, public_message
  ) values (
    v_room.id,
    v_session_id,
    'participant_joined',
    0,
    true,
    case
      when p_role = 'spectator' then v_display || ' joined as Spectator.'
      else v_team_label || ' joined as ' || v_role_label || '.'
    end
  );

  return jsonb_build_object(
    'session_id', v_session_id,
    'room_id', v_room.id,
    'room_code', v_room.room_code,
    'role', p_role,
    'team_id', v_team_id,
    'team_name', v_team_label,
    'display_name', v_display
  );
end;
$$;

-- 3. Host Starts Game (starts authoritative 10:00 + 30s Spymaster timers)
create or replace function codenames.start_game_tx(
  p_host_id uuid,
  p_room_code text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_room codenames.game_rooms%rowtype;
  v_now timestamptz := clock_timestamp();
  v_deadline timestamptz;
  v_phase_deadline timestamptz;
  v_red_name text;
begin
  if p_idempotency_key is not null and exists (
    select 1 from codenames.game_actions where idempotency_key = p_idempotency_key
  ) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  if not exists (
    select 1 from codenames.hosts where user_id = p_host_id and is_active = true
  ) then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  select * into v_room
  from codenames.game_rooms
  where room_code = v_code and status in ('waiting', 'active', 'completed')
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_room.host_id <> p_host_id then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  if v_room.status <> 'waiting' then
    raise exception 'GAME_ALREADY_STARTED' using errcode = 'P0001';
  end if;

  v_deadline := v_now + interval '10 minutes';
  v_phase_deadline := v_now + interval '30 seconds';

  update codenames.game_rooms
  set status = 'active',
      current_turn = 'red',
      current_phase = 'waiting_clue',
      turn_counter = 1,
      started_at = v_now,
      deadline_at = v_deadline,
      phase_deadline_at = v_phase_deadline,
      version = version + 1
  where id = v_room.id;

  insert into codenames.game_turns (
    room_id, turn_number, team_id, side, turn_status, started_at, phase_deadline_at
  ) values (
    v_room.id, 1, v_room.red_team_id, 'red', 'waiting_clue', v_now, v_phase_deadline
  );

  select team_name into v_red_name from codenames.teams where id = v_room.red_team_id;

  insert into codenames.game_actions (
    room_id, actor_host_id, action_type, score_delta, is_public, public_message, idempotency_key, created_at
  ) values (
    v_room.id, p_host_id, 'game_started', 0, true,
    'Game started! 10:00 clock running. Waiting for ' || v_red_name || '''s Spymaster clue (30s).',
    p_idempotency_key, v_now
  );

  return jsonb_build_object(
    'ok', true,
    'room_id', v_room.id,
    'started_at', v_now,
    'deadline_at', v_deadline,
    'phase_deadline_at', v_phase_deadline
  );
end;
$$;

-- 4. Authoritative Timer Sync
create or replace function codenames.sync_room_timers_tx(
  p_room_code text
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_room_id uuid;
begin
  select id into v_room_id
  from codenames.game_rooms
  where room_code = v_code and status = 'active'
  for update;

  if not found then
    return jsonb_build_object('changed', false, 'event', null);
  end if;

  return codenames._mc_advance_expired_timers_internal(v_room_id, clock_timestamp());
end;
$$;

-- 5. Active Spymaster Clue Submission
create or replace function codenames.submit_clue_tx(
  p_room_code text,
  p_participant_id uuid,
  p_clue_word text,
  p_clue_number integer,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_now timestamptz := clock_timestamp();
  v_room codenames.game_rooms%rowtype;
  v_session codenames.participant_sessions%rowtype;
  v_turn codenames.game_turns%rowtype;
  v_timer_res jsonb;
  v_raw_clue text := btrim(coalesce(p_clue_word, ''));
  v_norm_clue text;
  v_own_remaining integer;
  v_max_allowed integer;
  v_next_deadline timestamptz;
  v_team_name text;
begin
  if p_idempotency_key is not null and exists (
    select 1 from codenames.game_actions where idempotency_key = p_idempotency_key
  ) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select * into v_room
  from codenames.game_rooms
  where room_code = v_code and status = 'active'
  for update;

  if not found then
    raise exception 'GAME_NOT_ACTIVE' using errcode = 'P0001';
  end if;

  v_timer_res := codenames._mc_advance_expired_timers_internal(v_room.id, v_now);
  if coalesce((v_timer_res->>'changed')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'TIMER_EXPIRED', 'event', v_timer_res->>'event');
  end if;

  select * into v_session
  from codenames.participant_sessions
  where id = p_participant_id
    and room_id = v_room.id
    and session_status = 'active'
    and expires_at > v_now;

  if not found then
    raise exception 'INVALID_SESSION' using errcode = 'P0001';
  end if;

  if v_room.current_phase <> 'waiting_clue' then
    raise exception 'INVALID_PHASE' using errcode = 'P0001';
  end if;

  if v_session.role <> (v_room.current_turn || '_spy') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  if v_raw_clue !~ '^[A-Za-z]{1,24}$' then
    raise exception 'INVALID_CLUE_WORD' using errcode = 'P0001';
  end if;

  v_norm_clue := upper(v_raw_clue);

  if exists (
    select 1 from codenames.game_cards
    where room_id = v_room.id and upper(btrim(word)) = v_norm_clue
  ) then
    raise exception 'CLUE_MATCHES_BOARD_WORD' using errcode = 'P0001';
  end if;

  v_own_remaining := case
    when v_room.current_turn = 'red' then v_room.red_remaining
    else v_room.blue_remaining
  end;
  v_max_allowed := least(v_own_remaining, 9);

  if p_clue_number is null or p_clue_number < 1 or p_clue_number > v_max_allowed then
    raise exception 'INVALID_CLUE_NUMBER' using errcode = 'P0001';
  end if;

  select * into v_turn
  from codenames.game_turns
  where room_id = v_room.id and turn_status = 'waiting_clue'
  for update;

  if not found then
    raise exception 'INVALID_PHASE' using errcode = 'P0001';
  end if;

  v_next_deadline := least(v_now + interval '20 seconds', v_room.deadline_at);

  update codenames.game_turns
  set clue_word = v_norm_clue,
      normalised_clue = v_norm_clue,
      clue_number = p_clue_number::smallint,
      turn_status = 'guessing',
      clue_submitted_at = v_now,
      phase_deadline_at = v_next_deadline
  where id = v_turn.id;

  update codenames.game_rooms
  set current_phase = 'guessing',
      phase_deadline_at = v_next_deadline,
      version = version + 1
  where id = v_room.id;

  select team_name into v_team_name from codenames.teams where id = v_turn.team_id;

  insert into codenames.game_actions (
    room_id, turn_id, participant_id, action_type, score_delta, is_public, public_message, idempotency_key, created_at
  ) values (
    v_room.id, v_turn.id, p_participant_id, 'clue_submitted', 0, true,
    v_team_name || ' Spymaster clue: "' || v_norm_clue || '" (' || p_clue_number || ').',
    p_idempotency_key, v_now
  );

  return jsonb_build_object(
    'ok', true,
    'clue_word', v_norm_clue,
    'clue_number', p_clue_number,
    'phase_deadline_at', v_next_deadline
  );
end;
$$;

-- 6. Active Operative Guess Reveal
create or replace function codenames.submit_guess_tx(
  p_room_code text,
  p_participant_id uuid,
  p_visual_position integer,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_now timestamptz := clock_timestamp();
  v_room codenames.game_rooms%rowtype;
  v_session codenames.participant_sessions%rowtype;
  v_turn codenames.game_turns%rowtype;
  v_card codenames.game_cards%rowtype;
  v_card_id uuid;
  v_timer_res jsonb;
  v_cur_side text;
  v_opp_side text;
  v_cur_team_name text;
  v_opp_team_name text;
  v_opp_team_id uuid;
  v_score_delta smallint := 0;
  v_new_own_rem smallint;
  v_new_opp_rem smallint;
  v_new_guesses smallint;
  v_bonus_unlocked boolean;
  v_bonus_used boolean;
  v_next_deadline timestamptz;
  v_game_ended boolean := false;
begin
  if p_idempotency_key is not null and exists (
    select 1 from codenames.game_actions where idempotency_key = p_idempotency_key
  ) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select * into v_room
  from codenames.game_rooms
  where room_code = v_code and status = 'active'
  for update;

  if not found then
    raise exception 'GAME_NOT_ACTIVE' using errcode = 'P0001';
  end if;

  v_timer_res := codenames._mc_advance_expired_timers_internal(v_room.id, v_now);
  if coalesce((v_timer_res->>'changed')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'TIMER_EXPIRED', 'event', v_timer_res->>'event');
  end if;

  select * into v_session
  from codenames.participant_sessions
  where id = p_participant_id
    and room_id = v_room.id
    and session_status = 'active'
    and expires_at > v_now;

  if not found then
    raise exception 'INVALID_SESSION' using errcode = 'P0001';
  end if;

  if v_room.current_phase <> 'guessing' then
    raise exception 'INVALID_PHASE' using errcode = 'P0001';
  end if;

  v_cur_side := v_room.current_turn;
  v_opp_side := case when v_cur_side = 'red' then 'blue' else 'red' end;

  if v_session.role <> (v_cur_side || '_op') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  if p_visual_position is null or p_visual_position not between 0 and 24 then
    raise exception 'INVALID_TILE_POSITION' using errcode = 'P0001';
  end if;

  select bp.card_id into v_card_id
  from codenames.board_permutations bp
  where bp.room_id = v_room.id
    and bp.role_scope = v_session.role
    and bp.visual_position = p_visual_position;

  if not found then
    raise exception 'INVALID_TILE_POSITION' using errcode = 'P0001';
  end if;

  select * into v_card
  from codenames.game_cards
  where id = v_card_id and room_id = v_room.id
  for update;

  if v_card.revealed then
    raise exception 'TILE_ALREADY_REVEALED' using errcode = 'P0001';
  end if;

  select * into v_turn
  from codenames.game_turns
  where room_id = v_room.id and turn_status = 'guessing'
  for update;

  if not found then
    raise exception 'INVALID_PHASE' using errcode = 'P0001';
  end if;

  if not (v_turn.guesses_made < v_turn.clue_number or (v_turn.bonus_guess_unlocked and not v_turn.bonus_guess_used)) then
    raise exception 'NO_GUESSES_REMAINING' using errcode = 'P0001';
  end if;

  v_opp_team_id := case when v_opp_side = 'red' then v_room.red_team_id else v_room.blue_team_id end;
  select team_name into v_cur_team_name from codenames.teams where id = v_turn.team_id;
  select team_name into v_opp_team_name from codenames.teams where id = v_opp_team_id;

  -- Own colour (+5)
  if v_card.category = v_cur_side then
    v_score_delta := 5;
    update codenames.game_cards
    set revealed = true, revealed_by = p_participant_id, revealed_at = v_now, point_delta = 5
    where id = v_card.id;

    if v_cur_side = 'red' then
      v_new_own_rem := v_room.red_remaining - 1;
      update codenames.game_rooms
      set red_score = red_score + 5,
          red_remaining = v_new_own_rem,
          version = version + 1
      where id = v_room.id;
    else
      v_new_own_rem := v_room.blue_remaining - 1;
      update codenames.game_rooms
      set blue_score = blue_score + 5,
          blue_remaining = v_new_own_rem,
          version = version + 1
      where id = v_room.id;
    end if;

    v_new_guesses := v_turn.guesses_made + 1;
    v_bonus_unlocked := v_turn.bonus_guess_unlocked;
    v_bonus_used := v_turn.bonus_guess_used;

    insert into codenames.game_actions (
      room_id, turn_id, participant_id, action_type, card_id, score_delta, is_public, public_message, idempotency_key, created_at
    ) values (
      v_room.id, v_turn.id, p_participant_id, 'tile_revealed', v_card.id, 5, true,
      v_cur_team_name || ' revealed ' || v_card.word || ' — Own tile (+5 pts).',
      p_idempotency_key, v_now
    );

    if v_new_own_rem = 0 then
      v_game_ended := true;
      perform codenames._mc_finalize_room_internal(
        v_room.id, v_cur_side, v_cur_team_name || ' cleared all their tiles.', null, 'team_won', null
      );
    elsif v_turn.guesses_made < v_turn.clue_number then
      if v_new_guesses = v_turn.clue_number then
        v_bonus_unlocked := true;
      end if;
      v_next_deadline := least(v_now + interval '20 seconds', v_room.deadline_at);

      update codenames.game_turns
      set guesses_made = v_new_guesses,
          bonus_guess_unlocked = v_bonus_unlocked,
          phase_deadline_at = v_next_deadline
      where id = v_turn.id;

      update codenames.game_rooms
      set phase_deadline_at = v_next_deadline
      where id = v_room.id;
    else
      v_bonus_used := true;
      update codenames.game_turns
      set guesses_made = v_new_guesses,
          bonus_guess_used = true,
          turn_status = 'ended',
          completed_at = v_now,
          end_reason = 'bonus_guess_used'
      where id = v_turn.id;

      v_next_deadline := least(v_now + interval '30 seconds', v_room.deadline_at);
      insert into codenames.game_turns (
        room_id, turn_number, team_id, side, turn_status, started_at, phase_deadline_at
      ) values (
        v_room.id, v_room.turn_counter + 1, v_opp_team_id, v_opp_side, 'waiting_clue', v_now, v_next_deadline
      );

      update codenames.game_rooms
      set current_turn = v_opp_side,
          current_phase = 'waiting_clue',
          turn_counter = turn_counter + 1,
          phase_deadline_at = v_next_deadline
      where id = v_room.id;
    end if;

  -- Neutral (0, ends turn)
  elsif v_card.category = 'neutral' then
    v_score_delta := 0;
    update codenames.game_cards
    set revealed = true, revealed_by = p_participant_id, revealed_at = v_now, point_delta = 0
    where id = v_card.id;

    insert into codenames.game_actions (
      room_id, turn_id, participant_id, action_type, card_id, score_delta, is_public, public_message, idempotency_key, created_at
    ) values (
      v_room.id, v_turn.id, p_participant_id, 'tile_revealed', v_card.id, 0, true,
      v_cur_team_name || ' revealed Neutral tile ' || v_card.word || ' (0 pts). Turn passed to ' || v_opp_team_name || '.',
      p_idempotency_key, v_now
    );

    update codenames.game_turns
    set guesses_made = guesses_made + 1,
        turn_status = 'ended',
        completed_at = v_now,
        end_reason = 'neutral_hit'
    where id = v_turn.id;

    v_next_deadline := least(v_now + interval '30 seconds', v_room.deadline_at);
    insert into codenames.game_turns (
      room_id, turn_number, team_id, side, turn_status, started_at, phase_deadline_at
    ) values (
      v_room.id, v_room.turn_counter + 1, v_opp_team_id, v_opp_side, 'waiting_clue', v_now, v_next_deadline
    );

    update codenames.game_rooms
    set current_turn = v_opp_side,
        current_phase = 'waiting_clue',
        turn_counter = turn_counter + 1,
        phase_deadline_at = v_next_deadline,
        version = version + 1
    where id = v_room.id;

  -- Opponent tile (-3, ends turn; immediate opponent win if last tile)
  elsif v_card.category = v_opp_side then
    v_score_delta := -3;
    update codenames.game_cards
    set revealed = true, revealed_by = p_participant_id, revealed_at = v_now, point_delta = -3
    where id = v_card.id;

    if v_cur_side = 'red' then
      v_new_opp_rem := v_room.blue_remaining - 1;
      update codenames.game_rooms
      set red_score = red_score - 3,
          blue_remaining = v_new_opp_rem,
          version = version + 1
      where id = v_room.id;
    else
      v_new_opp_rem := v_room.red_remaining - 1;
      update codenames.game_rooms
      set blue_score = blue_score - 3,
          red_remaining = v_new_opp_rem,
          version = version + 1
      where id = v_room.id;
    end if;

    insert into codenames.game_actions (
      room_id, turn_id, participant_id, action_type, card_id, score_delta, is_public, public_message, idempotency_key, created_at
    ) values (
      v_room.id, v_turn.id, p_participant_id, 'tile_revealed', v_card.id, -3, true,
      v_cur_team_name || ' revealed ' || v_opp_team_name || '''s tile ' || v_card.word || ' (-3 pts).',
      p_idempotency_key, v_now
    );

    if v_new_opp_rem = 0 then
      v_game_ended := true;
      perform codenames._mc_finalize_room_internal(
        v_room.id, v_opp_side, v_cur_team_name || ' uncovered ' || v_opp_team_name || '''s final tile.', null, 'team_won', null
      );
    else
      update codenames.game_turns
      set guesses_made = guesses_made + 1,
          turn_status = 'ended',
          completed_at = v_now,
          end_reason = 'opponent_hit'
      where id = v_turn.id;

      v_next_deadline := least(v_now + interval '30 seconds', v_room.deadline_at);
      insert into codenames.game_turns (
        room_id, turn_number, team_id, side, turn_status, started_at, phase_deadline_at
      ) values (
        v_room.id, v_room.turn_counter + 1, v_opp_team_id, v_opp_side, 'waiting_clue', v_now, v_next_deadline
      );

      update codenames.game_rooms
      set current_turn = v_opp_side,
          current_phase = 'waiting_clue',
          turn_counter = turn_counter + 1,
          phase_deadline_at = v_next_deadline
      where id = v_room.id;
    end if;

  -- Assassin (-10, immediate loss)
  else
    v_score_delta := -10;
    update codenames.game_cards
    set revealed = true, revealed_by = p_participant_id, revealed_at = v_now, point_delta = -10
    where id = v_card.id;

    if v_cur_side = 'red' then
      update codenames.game_rooms
      set red_score = red_score - 10,
          version = version + 1
      where id = v_room.id;
    else
      update codenames.game_rooms
      set blue_score = blue_score - 10,
          version = version + 1
      where id = v_room.id;
    end if;

    insert into codenames.game_actions (
      room_id, turn_id, participant_id, action_type, card_id, score_delta, is_public, public_message, idempotency_key, created_at
    ) values (
      v_room.id, v_turn.id, p_participant_id, 'assassin_hit', v_card.id, -10, true,
      v_cur_team_name || ' hit the ASSASSIN (' || v_card.word || ') for -10 pts! Match over.',
      p_idempotency_key, v_now
    );

    v_game_ended := true;
    perform codenames._mc_finalize_room_internal(
      v_room.id,
      v_opp_side,
      v_cur_team_name || ' contacted the Assassin (' || v_card.word || ').',
      null,
      'assassin_hit',
      null
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'word', v_card.word,
    'category', v_card.category,
    'score_delta', v_score_delta,
    'game_ended', v_game_ended
  );
end;
$$;

-- 7. Active Operative Voluntary End Turn
create or replace function codenames.end_turn_tx(
  p_room_code text,
  p_participant_id uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_now timestamptz := clock_timestamp();
  v_room codenames.game_rooms%rowtype;
  v_session codenames.participant_sessions%rowtype;
  v_turn codenames.game_turns%rowtype;
  v_timer_res jsonb;
  v_opp_side text;
  v_opp_team_id uuid;
  v_cur_team_name text;
  v_opp_team_name text;
  v_next_deadline timestamptz;
begin
  if p_idempotency_key is not null and exists (
    select 1 from codenames.game_actions where idempotency_key = p_idempotency_key
  ) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select * into v_room
  from codenames.game_rooms
  where room_code = v_code and status = 'active'
  for update;

  if not found then
    raise exception 'GAME_NOT_ACTIVE' using errcode = 'P0001';
  end if;

  v_timer_res := codenames._mc_advance_expired_timers_internal(v_room.id, v_now);
  if coalesce((v_timer_res->>'changed')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'TIMER_EXPIRED', 'event', v_timer_res->>'event');
  end if;

  select * into v_session
  from codenames.participant_sessions
  where id = p_participant_id
    and room_id = v_room.id
    and session_status = 'active'
    and expires_at > v_now;

  if not found then
    raise exception 'INVALID_SESSION' using errcode = 'P0001';
  end if;

  if v_room.current_phase <> 'guessing' then
    raise exception 'INVALID_PHASE' using errcode = 'P0001';
  end if;

  if v_session.role <> (v_room.current_turn || '_op') then
    raise exception 'FORBIDDEN_ROLE' using errcode = 'P0001';
  end if;

  select * into v_turn
  from codenames.game_turns
  where room_id = v_room.id and turn_status = 'guessing'
  for update;

  v_opp_side := case when v_room.current_turn = 'red' then 'blue' else 'red' end;
  v_opp_team_id := case when v_opp_side = 'red' then v_room.red_team_id else v_room.blue_team_id end;
  select team_name into v_cur_team_name from codenames.teams where id = v_turn.team_id;
  select team_name into v_opp_team_name from codenames.teams where id = v_opp_team_id;

  update codenames.game_turns
  set turn_status = 'ended',
      completed_at = v_now,
      end_reason = 'voluntary_end_turn'
  where id = v_turn.id;

  v_next_deadline := least(v_now + interval '30 seconds', v_room.deadline_at);

  insert into codenames.game_turns (
    room_id, turn_number, team_id, side, turn_status, started_at, phase_deadline_at
  ) values (
    v_room.id, v_room.turn_counter + 1, v_opp_team_id, v_opp_side, 'waiting_clue', v_now, v_next_deadline
  );

  update codenames.game_rooms
  set current_turn = v_opp_side,
      current_phase = 'waiting_clue',
      turn_counter = turn_counter + 1,
      phase_deadline_at = v_next_deadline,
      version = version + 1
  where id = v_room.id;

  insert into codenames.game_actions (
    room_id, turn_id, participant_id, action_type, score_delta, is_public, public_message, idempotency_key, created_at
  ) values (
    v_room.id, v_turn.id, p_participant_id, 'turn_ended', 0, true,
    v_cur_team_name || ' ended their turn. Turn passed to ' || v_opp_team_name || '.',
    p_idempotency_key, v_now
  );

  return jsonb_build_object('ok', true, 'next_turn', v_opp_side, 'phase_deadline_at', v_next_deadline);
end;
$$;

-- 8. Host Manual Finish & Idempotent Save
create or replace function codenames.finish_game_tx(
  p_host_id uuid,
  p_room_code text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_room codenames.game_rooms%rowtype;
  v_winner text;
begin
  if not exists (
    select 1 from codenames.hosts where user_id = p_host_id and is_active = true
  ) then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  select * into v_room
  from codenames.game_rooms
  where room_code = v_code and status in ('waiting', 'active', 'completed')
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_room.host_id <> p_host_id then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  if v_room.status = 'completed' then
    return jsonb_build_object('ok', true, 'already_completed', true, 'winner_side', v_room.winner_side);
  end if;

  if v_room.red_score > v_room.blue_score then
    v_winner := 'red';
  elsif v_room.blue_score > v_room.red_score then
    v_winner := 'blue';
  else
    v_winner := 'tie';
  end if;

  return codenames._mc_finalize_room_internal(
    v_room.id,
    v_winner,
    'Finished and saved by host.',
    p_host_id,
    'game_finished_by_host',
    p_idempotency_key
  );
end;
$$;

-- 9. Host Archive Completed Room (frees room_code for reuse)
create or replace function codenames.archive_room_tx(
  p_host_id uuid,
  p_room_code text
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_room codenames.game_rooms%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if not exists (
    select 1 from codenames.hosts where user_id = p_host_id and is_active = true
  ) then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  select * into v_room
  from codenames.game_rooms
  where room_code = v_code and status = 'completed'
  for update;

  if not found then
    raise exception 'ROOM_NOT_COMPLETED' using errcode = 'P0001';
  end if;

  if v_room.host_id <> p_host_id then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  update codenames.game_rooms
  set status = 'archived',
      archived_at = v_now,
      version = version + 1
  where id = v_room.id;

  update codenames.participant_sessions
  set session_status = 'revoked',
      connection_status = 'disconnected'
  where room_id = v_room.id and session_status = 'active';

  insert into codenames.game_actions (
    room_id, actor_host_id, action_type, score_delta, is_public, public_message, created_at
  ) values (
    v_room.id, p_host_id, 'room_archived', 0, true,
    'Room ' || v_code || ' archived by host. Code is now reusable.',
    v_now
  );

  return jsonb_build_object('ok', true, 'room_code', v_code, 'status', 'archived');
end;
$$;

-- 10. Host Revokes an Occupied Role Slot
create or replace function codenames.revoke_participant_tx(
  p_host_id uuid,
  p_room_code text,
  p_session_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_code text := upper(btrim(coalesce(p_room_code, '')));
  v_room codenames.game_rooms%rowtype;
  v_session codenames.participant_sessions%rowtype;
begin
  if not exists (
    select 1 from codenames.hosts where user_id = p_host_id and is_active = true
  ) then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  select * into v_room
  from codenames.game_rooms
  where room_code = v_code and status in ('waiting', 'active')
  for update;

  if not found or v_room.host_id <> p_host_id then
    raise exception 'FORBIDDEN_HOST' using errcode = 'P0001';
  end if;

  update codenames.participant_sessions
  set session_status = 'revoked',
      connection_status = 'disconnected'
  where id = p_session_id and room_id = v_room.id and session_status = 'active'
  returning * into v_session;

  if not found then
    raise exception 'SESSION_NOT_FOUND' using errcode = 'P0001';
  end if;

  update codenames.game_rooms set version = version + 1 where id = v_room.id;

  insert into codenames.game_actions (
    room_id, actor_host_id, participant_id, action_type, score_delta, is_public, public_message
  ) values (
    v_room.id, p_host_id, v_session.id, 'participant_revoked', 0, true,
    'Host released role slot: ' || v_session.role || '.'
  );

  return jsonb_build_object('ok', true, 'revoked_role', v_session.role);
end;
$$;

-- 11. Participant Explicit Leave
create or replace function codenames.leave_room_tx(
  p_participant_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = codenames, pg_temp
as $$
declare
  v_session codenames.participant_sessions%rowtype;
begin
  update codenames.participant_sessions
  set session_status = 'revoked',
      connection_status = 'disconnected'
  where id = p_participant_id and session_status = 'active'
  returning * into v_session;

  if not found then
    return jsonb_build_object('ok', false);
  end if;

  update codenames.game_rooms set version = version + 1 where id = v_session.room_id;

  insert into codenames.game_actions (
    room_id, participant_id, action_type, score_delta, is_public, public_message
  ) values (
    v_session.room_id, v_session.id, 'participant_left', 0, true,
    v_session.display_name || ' left the room (' || v_session.role || ').'
  );

  return jsonb_build_object('ok', true, 'room_id', v_session.room_id);
end;
$$;

-- ============================================================================
-- LOCK DOWN RPC EXECUTION STRICTLY TO `service_role` (scoped to `codenames`)
-- ============================================================================

revoke execute on all functions in schema codenames from public, anon, authenticated;

grant execute on function codenames.create_room_tx(uuid, text, text, text, text, jsonb, jsonb) to service_role;
grant execute on function codenames.join_room_tx(text, text, text, text, text, timestamptz) to service_role;
grant execute on function codenames.start_game_tx(uuid, text, text) to service_role;
grant execute on function codenames.sync_room_timers_tx(text) to service_role;
grant execute on function codenames.submit_clue_tx(text, uuid, text, integer, text) to service_role;
grant execute on function codenames.submit_guess_tx(text, uuid, integer, text) to service_role;
grant execute on function codenames.end_turn_tx(text, uuid, text) to service_role;
grant execute on function codenames.finish_game_tx(uuid, text, text) to service_role;
grant execute on function codenames.archive_room_tx(uuid, text) to service_role;
grant execute on function codenames.revoke_participant_tx(uuid, text, uuid) to service_role;
grant execute on function codenames.leave_room_tx(uuid) to service_role;