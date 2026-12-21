import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  DeckCode,
  GamePhase,
  ParticipantRole,
  RestrictedRole,
  RoomStatus,
  TeamSide,
} from "@/types/game";

const RESTRICTED_ROLES: RestrictedRole[] = [
  "red_spy",
  "blue_spy",
  "red_op",
  "blue_op",
];

export interface HostRoleStatus {
  role: RestrictedRole;
  claimed: boolean;
  connected: boolean;
  sessionId: string | null;
  displayName: string | null;
  lastSeenAt: string | null;
}

export interface HostRoomSummary {
  id: string;
  roomCode: string;
  selectedDeck: DeckCode;
  status: RoomStatus;
  currentTurn: TeamSide;
  currentPhase: GamePhase;
  redTeamName: string;
  blueTeamName: string;
  redScore: number;
  blueScore: number;
  redRemaining: number;
  blueRemaining: number;
  winnerSide: TeamSide | "tie" | null;
  completionReason: string | null;
  startedAt: string | null;
  deadlineAt: string | null;
  phaseDeadlineAt: string | null;
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  roles: HostRoleStatus[];
  spectatorCount: number;
}

export interface LeaderboardRow {
  rank: number;
  teamId: string;
  teamName: string;
  gamesPlayed: number;
  totalScore: number;
  wins: number;
  losses: number;
  ties: number;
  roomCodes: string;
  lastPlayedAt: string;
}

export interface HostDashboardData {
  serverNow: string;
  overview: {
    activeRooms: number;
    waitingRooms: number;
    completedRooms: number;
    archivedRooms: number;
    connectedParticipants: number;
  };
  rooms: HostRoomSummary[];
  leaderboard: LeaderboardRow[];
}

export interface HostRoomDetail extends HostRoomSummary {
  serverNow: string;
  activeTurn: {
    turnNumber: number;
    side: TeamSide;
    clueWord: string | null;
    clueNumber: number | null;
    guessesMade: number;
    bonusGuessUnlocked: boolean;
    bonusGuessUsed: boolean;
    phaseDeadlineAt: string | null;
  } | null;
  spectators: Array<{
    sessionId: string;
    displayName: string;
    connected: boolean;
    joinedAt: string;
  }>;
  logs: Array<{
    id: string;
    actionType: string;
    message: string;
    scoreDelta: number;
    createdAt: string;
  }>;
}

function isRecentlyConnected(connectionStatus: string, lastSeenAt: string): boolean {
  if (connectionStatus !== "connected") return false;
  return Date.now() - new Date(lastSeenAt).getTime() < 60_000;
}

async function syncOverdueActiveRooms(
  rooms: Array<{ room_code: string; status: string; deadline_at: string | null; phase_deadline_at: string | null }>
): Promise<boolean> {
  const nowMs = Date.now();
  const overdue = rooms.filter((r) => {
    if (r.status !== "active") return false;
    const gameDue = r.deadline_at && new Date(r.deadline_at).getTime() <= nowMs;
    const phaseDue =
      r.phase_deadline_at && new Date(r.phase_deadline_at).getTime() <= nowMs;
    return Boolean(gameDue || phaseDue);
  });

  if (overdue.length === 0) return false;

  const admin = createSupabaseAdminClient();
  await Promise.all(
    overdue.map((r) =>
      admin.rpc("sync_room_timers_tx", { p_room_code: r.room_code })
    )
  );
  return true;
}

async function loadTeamNameMap(teamIds: string[]): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(teamIds.filter(Boolean))];
  const map = new Map<string, string>();
  if (uniqueIds.length === 0) return map;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("teams")
    .select("id, team_name")
    .in("id", uniqueIds);

  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    map.set(row.id as string, row.team_name as string);
  }
  return map;
}

function buildRolesSummary(
  sessions: Array<{
    id: string;
    role: string;
    display_name: string;
    connection_status: string;
    last_seen_at: string;
  }>
): { roles: HostRoleStatus[]; spectatorCount: number; connectedCount: number } {
  const byRole = new Map<string, (typeof sessions)[number]>();
  let spectatorCount = 0;
  let connectedCount = 0;

  for (const s of sessions) {
    const connected = isRecentlyConnected(s.connection_status, s.last_seen_at);
    if (connected) connectedCount += 1;
    if (s.role === "spectator") {
      spectatorCount += 1;
    } else {
      byRole.set(s.role, s);
    }
  }

  const roles: HostRoleStatus[] = RESTRICTED_ROLES.map((role) => {
    const match = byRole.get(role);
    return {
      role,
      claimed: Boolean(match),
      connected: match
        ? isRecentlyConnected(match.connection_status, match.last_seen_at)
        : false,
      sessionId: match?.id ?? null,
      displayName: match?.display_name ?? null,
      lastSeenAt: match?.last_seen_at ?? null,
    };
  });

  return { roles, spectatorCount, connectedCount };
}

export async function listHostDashboardData(
  hostId: string
): Promise<HostDashboardData> {
  const admin = createSupabaseAdminClient();

  const { data: initialRoomRows, error: roomsErr } = await admin
    .from("game_rooms")
    .select(
      "id, room_code, red_team_id, blue_team_id, selected_deck, status, current_turn, current_phase, red_score, blue_score, red_remaining, blue_remaining, winner_side, completion_reason, started_at, deadline_at, phase_deadline_at, completed_at, archived_at, created_at"
    )
    .eq("host_id", hostId)
    .order("created_at", { ascending: false });

  if (roomsErr) throw new Error(roomsErr.message);

  let roomRows = initialRoomRows;
  if (await syncOverdueActiveRooms(roomRows ?? [])) {
    const refetched = await admin
      .from("game_rooms")
      .select(
        "id, room_code, red_team_id, blue_team_id, selected_deck, status, current_turn, current_phase, red_score, blue_score, red_remaining, blue_remaining, winner_side, completion_reason, started_at, deadline_at, phase_deadline_at, completed_at, archived_at, created_at"
      )
      .eq("host_id", hostId)
      .order("created_at", { ascending: false });
    if (refetched.error) throw new Error(refetched.error.message);
    roomRows = refetched.data;
  }

  const rows = roomRows ?? [];
  const teamIds = rows.flatMap((r) => [r.red_team_id, r.blue_team_id]);
  const roomIds = rows.map((r) => r.id);

  const [teamMap, sessionsRes, leaderboardRes] = await Promise.all([
    loadTeamNameMap(teamIds),
    roomIds.length > 0
      ? admin
          .from("participant_sessions")
          .select("id, room_id, role, display_name, connection_status, last_seen_at")
          .in("room_id", roomIds)
          .eq("session_status", "active")
      : Promise.resolve({ data: [], error: null }),
    admin
      .from("event_leaderboard")
      .select(
        "rank, team_id, team_name, games_played, total_score, wins, losses, ties, room_codes, last_played_at"
      )
      .order("rank", { ascending: true }),
  ]);

  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (leaderboardRes.error) throw new Error(leaderboardRes.error.message);

  type SessionSummaryRow = { id: string; room_id: string; role: string; display_name: string; connection_status: string; last_seen_at: string };
  const sessionsByRoom = new Map<string, SessionSummaryRow[]>();
  for (const s of (sessionsRes.data ?? []) as SessionSummaryRow[]) {
    const list = sessionsByRoom.get(s.room_id) ?? [];
    list.push(s);
    sessionsByRoom.set(s.room_id, list);
  }

  let connectedParticipants = 0;
  let activeRooms = 0;
  let waitingRooms = 0;
  let completedRooms = 0;
  let archivedRooms = 0;

  const rooms: HostRoomSummary[] = rows.map((r) => {
    if (r.status === "active") activeRooms += 1;
    else if (r.status === "waiting") waitingRooms += 1;
    else if (r.status === "completed") completedRooms += 1;
    else if (r.status === "archived") archivedRooms += 1;

    const { roles, spectatorCount, connectedCount } = buildRolesSummary(
      sessionsByRoom.get(r.id) ?? []
    );
    connectedParticipants += connectedCount;

    return {
      id: r.id,
      roomCode: r.room_code,
      selectedDeck: r.selected_deck as DeckCode,
      status: r.status as RoomStatus,
      currentTurn: r.current_turn as TeamSide,
      currentPhase: r.current_phase as GamePhase,
      redTeamName: teamMap.get(r.red_team_id) ?? "Red Team",
      blueTeamName: teamMap.get(r.blue_team_id) ?? "Blue Team",
      redScore: r.red_score,
      blueScore: r.blue_score,
      redRemaining: r.red_remaining,
      blueRemaining: r.blue_remaining,
      winnerSide: r.winner_side as TeamSide | "tie" | null,
      completionReason: r.completion_reason,
      startedAt: r.started_at,
      deadlineAt: r.deadline_at,
      phaseDeadlineAt: r.phase_deadline_at,
      completedAt: r.completed_at,
      archivedAt: r.archived_at,
      createdAt: r.created_at,
      roles,
      spectatorCount,
    };
  });

  const leaderboard: LeaderboardRow[] = (leaderboardRes.data ?? []).map((row) => ({
    rank: row.rank,
    teamId: row.team_id,
    teamName: row.team_name,
    gamesPlayed: row.games_played,
    totalScore: row.total_score,
    wins: row.wins,
    losses: row.losses,
    ties: row.ties,
    roomCodes: row.room_codes ?? "",
    lastPlayedAt: row.last_played_at,
  }));

  return {
    serverNow: new Date().toISOString(),
    overview: {
      activeRooms,
      waitingRooms,
      completedRooms,
      archivedRooms,
      connectedParticipants,
    },
    rooms,
    leaderboard,
  };
}

export async function getHostRoomDetail(
  hostId: string,
  roomCode: string
): Promise<HostRoomDetail | null> {
  const admin = createSupabaseAdminClient();

  const { data: initialRoom, error } = await admin
    .from("game_rooms")
    .select(
      "id, room_code, host_id, red_team_id, blue_team_id, selected_deck, status, current_turn, current_phase, red_score, blue_score, red_remaining, blue_remaining, winner_side, completion_reason, started_at, deadline_at, phase_deadline_at, completed_at, archived_at, created_at"
    )
    .eq("room_code", roomCode)
    .eq("host_id", hostId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!initialRoom) return null;

  let room = initialRoom;
  if (await syncOverdueActiveRooms([room])) {
    const refetched = await admin
      .from("game_rooms")
      .select(
        "id, room_code, host_id, red_team_id, blue_team_id, selected_deck, status, current_turn, current_phase, red_score, blue_score, red_remaining, blue_remaining, winner_side, completion_reason, started_at, deadline_at, phase_deadline_at, completed_at, archived_at, created_at"
      )
      .eq("id", room.id)
      .single();
    if (refetched.error) throw new Error(refetched.error.message);
    room = refetched.data;
  }

  const [teamMap, sessionsRes, turnRes, logsRes] = await Promise.all([
    loadTeamNameMap([room.red_team_id, room.blue_team_id]),
    admin
      .from("participant_sessions")
      .select(
        "id, role, display_name, connection_status, last_seen_at, joined_at"
      )
      .eq("room_id", room.id)
      .eq("session_status", "active")
      .order("joined_at", { ascending: true }),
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
      .select("id, action_type, public_message, score_delta, created_at")
      .eq("room_id", room.id)
      .eq("is_public", true)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (turnRes.error) throw new Error(turnRes.error.message);
  if (logsRes.error) throw new Error(logsRes.error.message);

  const sessions = sessionsRes.data ?? [];
  const { roles, spectatorCount } = buildRolesSummary(sessions);

  const spectators = sessions
    .filter((s) => (s.role as ParticipantRole) === "spectator")
    .map((s) => ({
      sessionId: s.id,
      displayName: s.display_name,
      connected: isRecentlyConnected(s.connection_status, s.last_seen_at),
      joinedAt: s.joined_at,
    }));

  const turn = turnRes.data;

  return {
    serverNow: new Date().toISOString(),
    id: room.id,
    roomCode: room.room_code,
    selectedDeck: room.selected_deck as DeckCode,
    status: room.status as RoomStatus,
    currentTurn: room.current_turn as TeamSide,
    currentPhase: room.current_phase as GamePhase,
    redTeamName: teamMap.get(room.red_team_id) ?? "Red Team",
    blueTeamName: teamMap.get(room.blue_team_id) ?? "Blue Team",
    redScore: room.red_score,
    blueScore: room.blue_score,
    redRemaining: room.red_remaining,
    blueRemaining: room.blue_remaining,
    winnerSide: room.winner_side as TeamSide | "tie" | null,
    completionReason: room.completion_reason,
    startedAt: room.started_at,
    deadlineAt: room.deadline_at,
    phaseDeadlineAt: room.phase_deadline_at,
    completedAt: room.completed_at,
    archivedAt: room.archived_at,
    createdAt: room.created_at,
    roles,
    spectatorCount,
    spectators,
    activeTurn: turn
      ? {
          turnNumber: turn.turn_number,
          side: turn.side as TeamSide,
          clueWord: turn.clue_word,
          clueNumber: turn.clue_number,
          guessesMade: turn.guesses_made,
          bonusGuessUnlocked: turn.bonus_guess_unlocked,
          bonusGuessUsed: turn.bonus_guess_used,
          phaseDeadlineAt: turn.phase_deadline_at,
        }
      : null,
    logs: (logsRes.data ?? []).map((l) => ({
      id: l.id,
      actionType: l.action_type,
      message: l.public_message,
      scoreDelta: l.score_delta,
      createdAt: l.created_at,
    })),
  };
}
