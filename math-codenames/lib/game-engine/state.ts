import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { VerifiedParticipantSession } from "@/lib/auth/participant";
import {
  buildRoleGameStateDTO,
  type ServerCardRow,
} from "@/lib/board/filter";
import type {
  ActivityLogDTO,
  BaseRoomStateDTO,
  CardCategory,
  DeckCode,
  GamePhase,
  RestrictedRole,
  RoleGameStateDTO,
  RoomStatus,
  RosterSlotDTO,
  TeamSide,
} from "@/types/game";

const RESTRICTED_ROLES: RestrictedRole[] = [
  "red_spy",
  "blue_spy",
  "red_op",
  "blue_op",
];

function isRecentlyConnected(connectionStatus: string, lastSeenAt: string): boolean {
  if (connectionStatus !== "connected") return false;
  return Date.now() - new Date(lastSeenAt).getTime() < 60_000;
}

const ROOM_SELECT =
  "id, room_code, red_team_id, blue_team_id, selected_deck, status, current_turn, current_phase, red_score, blue_score, red_remaining, blue_remaining, version, started_at, deadline_at, phase_deadline_at, completed_at, winner_side, completion_reason";

export async function getRoleGameStateForParticipant(
  session: VerifiedParticipantSession
): Promise<RoleGameStateDTO | null> {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: getRoleGameStateForParticipant() is server-only."
    );
  }

  const admin = createSupabaseAdminClient();

  const { data: initialRoom, error: roomErr } = await admin
    .from("game_rooms")
    .select(ROOM_SELECT)
    .eq("id", session.roomId)
    .maybeSingle();

  if (roomErr) throw new Error(roomErr.message);
  if (!initialRoom || initialRoom.status === "archived") return null;

  let room = initialRoom;
  const nowMs = Date.now();
  const isOverdue =
    room.status === "active" &&
    Boolean(
      (room.deadline_at && new Date(room.deadline_at).getTime() <= nowMs) ||
        (room.phase_deadline_at &&
          new Date(room.phase_deadline_at).getTime() <= nowMs)
    );

  if (isOverdue) {
    await admin.rpc("sync_room_timers_tx", { p_room_code: room.room_code });
    const refetched = await admin
      .from("game_rooms")
      .select(ROOM_SELECT)
      .eq("id", room.id)
      .maybeSingle();
    if (refetched.error) throw new Error(refetched.error.message);
    if (!refetched.data || refetched.data.status === "archived") return null;
    room = refetched.data;
  }

  const [teamsRes, sessionsRes, turnRes, logsRes, permRes, cardsRes] =
    await Promise.all([
      admin
        .from("teams")
        .select("id, team_name")
        .in("id", [room.red_team_id, room.blue_team_id]),
      admin
        .from("participant_sessions")
        .select("role, connection_status, last_seen_at")
        .eq("room_id", room.id)
        .eq("session_status", "active"),
      admin
        .from("game_turns")
        .select(
          "turn_number, side, clue_word, clue_number, guesses_made, bonus_guess_unlocked, bonus_guess_used, phase_deadline_at"
        )
        .eq("room_id", room.id)
        .in("turn_status", ["waiting_clue", "guessing"])
        .maybeSingle(),
      admin
        .from("game_actions")
        .select("id, action_type, public_message, created_at")
        .eq("room_id", room.id)
        .eq("is_public", true)
        .order("created_at", { ascending: false })
        .limit(50),
      admin
        .from("board_permutations")
        .select("card_id, visual_position")
        .eq("room_id", room.id)
        .eq("role_scope", session.role)
        .order("visual_position", { ascending: true }),
      admin
        .from("game_cards")
        .select("id, word, definition, category, revealed, point_delta")
        .eq("room_id", room.id),
    ]);

  if (teamsRes.error) throw new Error(teamsRes.error.message);
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (turnRes.error) throw new Error(turnRes.error.message);
  if (logsRes.error) throw new Error(logsRes.error.message);
  if (permRes.error) throw new Error(permRes.error.message);
  if (cardsRes.error) throw new Error(cardsRes.error.message);

  const teamNames: Record<string, string> = {};
  for (const t of teamsRes.data ?? []) {
    teamNames[t.id as string] = t.team_name as string;
  }

  const redTeamName = teamNames[room.red_team_id] ?? "Red Team";
  const blueTeamName = teamNames[room.blue_team_id] ?? "Blue Team";

  const activeSessionsByRole: Record<
    string,
    { connection_status: string; last_seen_at: string }
  > = {};
  let spectatorCount = 0;

  for (const s of sessionsRes.data ?? []) {
    if (s.role === "spectator") {
      spectatorCount += 1;
    } else {
      activeSessionsByRole[s.role] = {
        connection_status: s.connection_status,
        last_seen_at: s.last_seen_at,
      };
    }
  }

  const roster: RosterSlotDTO[] = RESTRICTED_ROLES.map((role) => {
    const match = activeSessionsByRole[role];
    return {
      role,
      claimed: Boolean(match),
      connected: match
        ? isRecentlyConnected(match.connection_status, match.last_seen_at)
        : false,
      teamName:
        role === "red_spy" || role === "red_op" ? redTeamName : blueTeamName,
    };
  });

  const cardById: Record<string, ServerCardRow> = {};
  for (const c of cardsRes.data ?? []) {
    cardById[c.id as string] = {
      id: c.id as string,
      word: c.word as string,
      definition: c.definition as string,
      category: c.category as CardCategory,
      revealed: Boolean(c.revealed),
      point_delta:
        c.point_delta === null || c.point_delta === undefined
          ? null
          : Number(c.point_delta),
    };
  }

  const perms = permRes.data ?? [];
  if (perms.length !== 25) {
    throw new Error(
      `Invalid board permutation count (${perms.length}) for room ${room.room_code} and role ${session.role}.`
    );
  }

  const orderedCards: ServerCardRow[] = perms.map((p) => {
    const card = cardById[p.card_id as string];
    if (!card) {
      throw new Error("Board permutation references missing game card.");
    }
    return card;
  });

  const logs: ActivityLogDTO[] = (logsRes.data ?? []).map((l) => ({
    id: l.id as string,
    actionType: l.action_type as string,
    message: l.public_message as string,
    createdAt: l.created_at as string,
  }));

  const turn = turnRes.data;

  const base: BaseRoomStateDTO = {
    roomCode: room.room_code as string,
    status: room.status as RoomStatus,
    phase: room.current_phase as GamePhase,
    deckCode: room.selected_deck as DeckCode,
    redTeamName,
    blueTeamName,
    redScore: Number(room.red_score),
    blueScore: Number(room.blue_score),
    redRemaining: Number(room.red_remaining),
    blueRemaining: Number(room.blue_remaining),
    currentTurn: room.current_turn as TeamSide,
    startedAt: room.started_at as string | null,
    deadlineAt: room.deadline_at as string | null,
    phaseDeadlineAt: room.phase_deadline_at as string | null,
    serverNow: new Date().toISOString(),
    completedAt: room.completed_at as string | null,
    winnerSide: room.winner_side as TeamSide | "tie" | null,
    completionReason: room.completion_reason as string | null,
    version: Number(room.version),
    activeTurn: turn
      ? {
          turnNumber: Number(turn.turn_number),
          side: turn.side as TeamSide,
          clueWord: turn.clue_word as string | null,
          clueNumber:
            turn.clue_number === null || turn.clue_number === undefined
              ? null
              : Number(turn.clue_number),
          guessesMade: Number(turn.guesses_made),
          bonusGuessUnlocked: Boolean(turn.bonus_guess_unlocked),
          bonusGuessUsed: Boolean(turn.bonus_guess_used),
          phaseDeadlineAt: turn.phase_deadline_at as string | null,
        }
      : null,
    roster,
    spectatorCount,
    logs,
  };

  return buildRoleGameStateDTO({
    base,
    viewerRole: session.role,
    orderedCards,
  });
}