import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DeckCode, GamePhase, RoomStatus, TeamSide } from "@/types/game";
import type { LeaderboardRow } from "./queries";

export interface PresentationRoomCard {
  roomCode: string;
  status: RoomStatus;
  phase: GamePhase;
  selectedDeck: DeckCode;
  redTeamName: string;
  blueTeamName: string;
  redScore: number;
  blueScore: number;
  redRemaining: number;
  blueRemaining: number;
  currentTurn: TeamSide;
  deadlineAt: string | null;
  phaseDeadlineAt: string | null;
  winnerSide: TeamSide | "tie" | null;
  completionReason: string | null;
  connectedPlayers: number;
  spectatorCount: number;
  recentHeadline: string | null;
}

export interface PresentationSnapshot {
  serverNow: string;
  rooms: PresentationRoomCard[];
  leaderboard: LeaderboardRow[];
}

export async function getPresentationSnapshot(
  filterRoomCode?: string | null
): Promise<PresentationSnapshot> {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: getPresentationSnapshot() is server-only."
    );
  }

  const admin = createSupabaseAdminClient();

  let roomsQuery = admin
    .from("game_rooms")
    .select(
      "id, room_code, red_team_id, blue_team_id, selected_deck, status, current_turn, current_phase, red_score, blue_score, red_remaining, blue_remaining, deadline_at, phase_deadline_at, winner_side, completion_reason, completed_at, created_at"
    )
    .in("status", ["waiting", "active", "completed"])
    .order("created_at", { ascending: false })
    .limit(24);

  if (filterRoomCode) {
    roomsQuery = roomsQuery.eq("room_code", filterRoomCode);
  }

  const [roomsRes, allCompletedRes] = await Promise.all([
    roomsQuery,
    admin
      .from("game_rooms")
      .select("red_team_id, blue_team_id, red_score, blue_score, winner_side")
      .eq("status", "completed"),
  ]);

  if (roomsRes.error) throw new Error(roomsRes.error.message);
  if (allCompletedRes.error) throw new Error(allCompletedRes.error.message);

  const roomRows = roomsRes.data ?? [];
  const roomIds = roomRows.map((r) => r.id as string);

  const teamIds = new Set<string>();
  for (const r of roomRows) {
    teamIds.add(r.red_team_id as string);
    teamIds.add(r.blue_team_id as string);
  }
  for (const r of allCompletedRes.data ?? []) {
    teamIds.add(r.red_team_id as string);
    teamIds.add(r.blue_team_id as string);
  }

  const teamNames = new Map<string, string>();
  if (teamIds.size > 0) {
    const { data: teamRows, error: teamErr } = await admin
      .from("teams")
      .select("id, team_name")
      .in("id", [...teamIds]);
    if (teamErr) throw new Error(teamErr.message);
    for (const t of teamRows ?? []) {
      teamNames.set(t.id as string, t.team_name as string);
    }
  }

  const countsByRoom = new Map<
    string,
    { players: number; spectators: number }
  >();
  const headlineByRoom = new Map<string, string>();

  if (roomIds.length > 0) {
    const [sessionsRes, actionsRes] = await Promise.all([
      admin
        .from("participant_sessions")
        .select("room_id, role, connection_status, last_seen_at")
        .in("room_id", roomIds)
        .eq("session_status", "active"),
      admin
        .from("game_actions")
        .select("room_id, public_message, created_at")
        .in("room_id", roomIds)
        .eq("is_public", true)
        .order("created_at", { ascending: false })
        .limit(roomIds.length * 3),
    ]);

    if (sessionsRes.error) throw new Error(sessionsRes.error.message);
    if (actionsRes.error) throw new Error(actionsRes.error.message);

    const cutoffMs = Date.now() - 60_000;
    for (const s of sessionsRes.data ?? []) {
      const rid = s.room_id as string;
      const entry = countsByRoom.get(rid) ?? { players: 0, spectators: 0 };
      const live =
        s.connection_status === "connected" &&
        new Date(s.last_seen_at as string).getTime() >= cutoffMs;
      if (!live) continue;
      if (s.role === "spectator") {
        entry.spectators += 1;
      } else {
        entry.players += 1;
      }
      countsByRoom.set(rid, entry);
    }

    for (const a of actionsRes.data ?? []) {
      const rid = a.room_id as string;
      if (!headlineByRoom.has(rid)) {
        headlineByRoom.set(rid, a.public_message as string);
      }
    }
  }

  const rooms: PresentationRoomCard[] = roomRows.map((r) => {
    const rid = r.id as string;
    const counts = countsByRoom.get(rid) ?? { players: 0, spectators: 0 };
    return {
      roomCode: r.room_code as string,
      status: r.status as RoomStatus,
      phase: r.current_phase as GamePhase,
      selectedDeck: r.selected_deck as DeckCode,
      redTeamName: teamNames.get(r.red_team_id as string) ?? "Red Team",
      blueTeamName: teamNames.get(r.blue_team_id as string) ?? "Blue Team",
      redScore: Number(r.red_score),
      blueScore: Number(r.blue_score),
      redRemaining: Number(r.red_remaining),
      blueRemaining: Number(r.blue_remaining),
      currentTurn: r.current_turn as TeamSide,
      deadlineAt: (r.deadline_at as string | null) ?? null,
      phaseDeadlineAt: (r.phase_deadline_at as string | null) ?? null,
      winnerSide: (r.winner_side as TeamSide | "tie" | null) ?? null,
      completionReason: (r.completion_reason as string | null) ?? null,
      connectedPlayers: counts.players,
      spectatorCount: counts.spectators,
      recentHeadline: headlineByRoom.get(rid) ?? null,
    };
  });

  // Aggregate event-wide leaderboard from completed rooms only
  const stats = new Map<
    string,
    {
      teamId: string;
      teamName: string;
      totalScore: number;
      wins: number;
      losses: number;
      ties: number;
      gamesPlayed: number;
    }
  >();

  const ensureTeam = (teamId: string) => {
    let entry = stats.get(teamId);
    if (!entry) {
      entry = {
        teamId,
        teamName: teamNames.get(teamId) ?? "Team",
        totalScore: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        gamesPlayed: 0,
      };
      stats.set(teamId, entry);
    }
    return entry;
  };

  for (const r of allCompletedRes.data ?? []) {
    const redId = r.red_team_id as string;
    const blueId = r.blue_team_id as string;
    const redEntry = ensureTeam(redId);
    const blueEntry = ensureTeam(blueId);

    redEntry.totalScore += Number(r.red_score);
    blueEntry.totalScore += Number(r.blue_score);
    redEntry.gamesPlayed += 1;
    blueEntry.gamesPlayed += 1;

    if (r.winner_side === "red") {
      redEntry.wins += 1;
      blueEntry.losses += 1;
    } else if (r.winner_side === "blue") {
      blueEntry.wins += 1;
      redEntry.losses += 1;
    } else if (r.winner_side === "tie") {
      redEntry.ties += 1;
      blueEntry.ties += 1;
    }
  }

  const leaderboard: LeaderboardRow[] = [...stats.values()]
    .sort(
      (a, b) =>
        b.totalScore - a.totalScore ||
        b.wins - a.wins ||
        a.teamName.localeCompare(b.teamName)
    )
    .map((entry, idx) => ({
      rank: idx + 1,
      teamId: entry.teamId,
      teamName: entry.teamName,
      totalScore: entry.totalScore,
      wins: entry.wins,
      losses: entry.losses,
      ties: entry.ties,
      gamesPlayed: entry.gamesPlayed,
      roomCodes: "",
      lastPlayedAt: "",
    }));

  return {
    serverNow: new Date().toISOString(),
    rooms,
    leaderboard,
  };
}