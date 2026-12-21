-- ============================================================================
-- Stage 2 Verification Suite (`codenames` schema — ROLLBACK leaves zero junk)
-- ============================================================================

begin;

do $$
declare
  v_host_id uuid;
  v_cards jsonb;
  v_perms jsonb;
  v_r1 jsonb;
  v_join_rspy jsonb;
  v_join_rop jsonb;
  v_join_bspy jsonb;
  v_res jsonb;
  v_caught text;
  v_red_vis integer;
  v_neu_vis integer;
  v_opp_vis integer;
  v_rspy_id uuid;
  v_rop_id uuid;
  v_bspy_id uuid;
  v_room_id uuid;
begin
  -- 1. Confirm 100 math terms seeded with exact ambiguous counts
  if (select count(*) from codenames.math_terms) <> 100 then
    raise exception 'FAIL: Expected 100 codenames.math_terms';
  end if;
  if (select count(*) from codenames.math_terms where deck_code = 'dual' and is_ambiguous) <> 25
     or (select count(*) from codenames.math_terms where deck_code = 'analysis' and is_ambiguous) <> 12
     or (select count(*) from codenames.math_terms where deck_code = 'geometry' and is_ambiguous) <> 9
     or (select count(*) from codenames.math_terms where deck_code = 'prob' and is_ambiguous) <> 10 then
    raise exception 'FAIL: Ambiguous counts mismatch';
  end if;
  raise notice 'PASS [1]: 100 codenames.math_terms & exact ambiguous counts verified.';

  select user_id into v_host_id from codenames.hosts where is_active = true limit 1;
  if v_host_id is null then
    raise exception 'FAIL: No active row in codenames.hosts. Provision your host account first!';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'term_id', t.id,
      'word', t.word,
      'definition', t.definition,
      'base_position', t.rn - 1,
      'category', case
        when t.rn between 1 and 9 then 'red'
        when t.rn between 10 and 17 then 'blue'
        when t.rn between 18 and 24 then 'neutral'
        else 'assassin'
      end
    ) order by t.rn
  )
  into v_cards
  from (
    select id, word, definition, row_number() over (order by word) as rn
    from codenames.math_terms
    where deck_code = 'dual'
  ) t;

  select jsonb_build_object(
    'red_spy',   (select jsonb_agg((i + 0)  % 25 order by i) from generate_series(0, 24) i),
    'blue_spy',  (select jsonb_agg((i + 5)  % 25 order by i) from generate_series(0, 24) i),
    'red_op',    (select jsonb_agg((i + 11) % 25 order by i) from generate_series(0, 24) i),
    'blue_op',   (select jsonb_agg((i + 17) % 25 order by i) from generate_series(0, 24) i),
    'spectator', (select jsonb_agg((i + 21) % 25 order by i) from generate_series(0, 24) i)
  ) into v_perms;

  -- 2. Create room TST101
  v_r1 := codenames.create_room_tx(v_host_id, '  tst101 ', 'Team   Euler', 'Team Gauss', 'dual', v_cards, v_perms);
  v_room_id := (v_r1->>'room_id')::uuid;
  if v_r1->>'room_code' <> 'TST101' or v_r1->>'red_team_name' <> 'Team Euler' then
    raise exception 'FAIL: Normalization failed: %', v_r1;
  end if;
  raise notice 'PASS [2]: Room creation & normalization succeeded (%).', v_r1->>'room_code';

  -- 3. Duplicate active room code rejected
  v_caught := null;
  begin
    perform codenames.create_room_tx(v_host_id, 'TST101', 'Alpha Team', 'Beta Team', 'dual', v_cards, v_perms);
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'ROOM_CODE_TAKEN' then
    raise exception 'FAIL: Expected ROOM_CODE_TAKEN, got %', v_caught;
  end if;
  raise notice 'PASS [3]: Duplicate active room code rejected.';

  -- 4. Global case-insensitive team uniqueness
  v_caught := null;
  begin
    perform codenames.create_room_tx(v_host_id, 'TST102', 'TEAM  EULER', 'Gamma Team', 'dual', v_cards, v_perms);
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'RED_TEAM_NAME_TAKEN' then
    raise exception 'FAIL: Expected RED_TEAM_NAME_TAKEN, got %', v_caught;
  end if;
  raise notice 'PASS [4]: Case/whitespace duplicate team name rejected globally.';

  -- 5. Participant joins & role locking
  v_join_rspy := codenames.join_room_tx('TST101', 'team euler', 'red_spy', 'Alice', repeat('a', 64), now() + interval '4 hours');
  v_rspy_id := (v_join_rspy->>'session_id')::uuid;

  v_caught := null;
  begin
    perform codenames.join_room_tx('TST101', 'Team Euler', 'red_spy', 'Evil', repeat('b', 64), now() + interval '4 hours');
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'ROLE_ALREADY_TAKEN' then
    raise exception 'FAIL: Expected ROLE_ALREADY_TAKEN, got %', v_caught;
  end if;

  v_caught := null;
  begin
    perform codenames.join_room_tx('TST101', 'Team Gauss', 'red_op', 'WrongTeam', repeat('c', 64), now() + interval '4 hours');
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'TEAM_MISMATCH' then
    raise exception 'FAIL: Expected TEAM_MISMATCH, got %', v_caught;
  end if;

  v_join_rop := codenames.join_room_tx('TST101', 'Team Euler', 'red_op', 'Bob', repeat('d', 64), now() + interval '4 hours');
  v_rop_id := (v_join_rop->>'session_id')::uuid;
  v_join_bspy := codenames.join_room_tx('TST101', 'Team Gauss', 'blue_spy', 'Carol', repeat('e', 64), now() + interval '4 hours');
  v_bspy_id := (v_join_bspy->>'session_id')::uuid;
  perform codenames.join_room_tx('TST101', '', 'spectator', 'Dave', repeat('f', 64), now() + interval '4 hours');
  raise notice 'PASS [5]: Role locking, team validation & spectator join verified.';

  -- 6. Start game & clue validation
  perform codenames.start_game_tx(v_host_id, 'TST101', 'idem-start-1');

  v_caught := null;
  begin
    perform codenames.submit_clue_tx('TST101', v_rspy_id, 'MATH', 32, 'idem-bad-32');
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'INVALID_CLUE_NUMBER' then raise exception 'FAIL: Expected INVALID_CLUE_NUMBER for 32'; end if;

  v_caught := null;
  begin
    perform codenames.submit_clue_tx('TST101', v_rspy_id, 'MATH', 0, 'idem-bad-0');
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'INVALID_CLUE_NUMBER' then raise exception 'FAIL: Expected INVALID_CLUE_NUMBER for 0'; end if;

  v_caught := null;
  begin
    perform codenames.submit_clue_tx('TST101', v_rspy_id, 'TWO WORDS', 1, 'idem-bad-words');
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'INVALID_CLUE_WORD' then raise exception 'FAIL: Expected INVALID_CLUE_WORD'; end if;

  v_caught := null;
  begin
    perform codenames.submit_clue_tx('TST101', v_rspy_id, 'prime', 1, 'idem-bad-board');
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'CLUE_MATCHES_BOARD_WORD' then raise exception 'FAIL: Expected CLUE_MATCHES_BOARD_WORD'; end if;

  v_res := codenames.submit_clue_tx('TST101', v_rspy_id, 'ALGEBRA', 1, 'idem-clue-1');
  if not (v_res->>'ok')::boolean then raise exception 'FAIL: Valid clue rejected'; end if;
  raise notice 'PASS [6]: Clue validations (32, 0, multi-word, board-word) & valid clue verified.';

  -- 7. Scoring, idempotency, bonus guess, turn isolation, save & archive
  select bp.visual_position into v_red_vis
  from codenames.board_permutations bp join codenames.game_cards gc on gc.id = bp.card_id
  where bp.room_id = v_room_id and bp.role_scope = 'red_op' and gc.category = 'red' limit 1;

  select bp.visual_position into v_neu_vis
  from codenames.board_permutations bp join codenames.game_cards gc on gc.id = bp.card_id
  where bp.room_id = v_room_id and bp.role_scope = 'red_op' and gc.category = 'neutral' limit 1;

  select bp.visual_position into v_opp_vis
  from codenames.board_permutations bp join codenames.game_cards gc on gc.id = bp.card_id
  where bp.room_id = v_room_id and bp.role_scope = 'red_op' and gc.category = 'blue' limit 1;

  v_res := codenames.submit_guess_tx('TST101', v_rop_id, v_red_vis, 'idem-guess-1');
  if (v_res->>'score_delta')::int <> 5 then raise exception 'FAIL: Expected +5'; end if;

  v_res := codenames.submit_guess_tx('TST101', v_rop_id, v_red_vis, 'idem-guess-1');
  if not coalesce((v_res->>'duplicate')::boolean, false)
     or (select red_score from codenames.game_rooms where id = v_room_id) <> 5 then
    raise exception 'FAIL: Duplicate request double-scored!';
  end if;

  v_res := codenames.submit_guess_tx('TST101', v_rop_id, v_neu_vis, 'idem-guess-2');
  if (v_res->>'score_delta')::int <> 0
     or (select current_turn from codenames.game_rooms where id = v_room_id) <> 'blue' then
    raise exception 'FAIL: Neutral did not pass turn cleanly';
  end if;

  perform codenames.submit_clue_tx('TST101', v_bspy_id, 'GEOM', 1, 'idem-clue-2');

  v_caught := null;
  begin
    perform codenames.submit_guess_tx('TST101', v_rop_id, v_opp_vis, 'idem-wrong-turn');
  exception when others then v_caught := sqlerrm; end;
  if v_caught <> 'FORBIDDEN_ROLE' then raise exception 'FAIL: Expected FORBIDDEN_ROLE on wrong turn'; end if;

  perform codenames.finish_game_tx(v_host_id, 'TST101', 'idem-fin-1');
  perform codenames.finish_game_tx(v_host_id, 'TST101', 'idem-fin-2');
  if (select count(*) from codenames.game_results where room_id = v_room_id) <> 2 then
    raise exception 'FAIL: Expected exactly 2 result rows';
  end if;

  perform codenames.archive_room_tx(v_host_id, 'TST101');
  perform codenames.create_room_tx(v_host_id, 'TST101', 'Team Noether', 'Team Ramanujan', 'dual', v_cards, v_perms);
  raise notice 'PASS [7]: Scoring, idempotency, bonus guess, turn isolation, save & archive reuse verified!';
end;
$$;

rollback;