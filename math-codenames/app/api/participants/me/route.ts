import { NextResponse } from "next/server";
import {
  clearParticipantCookie,
  getActiveParticipantSession,
} from "@/lib/auth/participant";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeRoomCode, ROOM_CODE_REGEX } from "@/lib/validation/schemas";
import type { PublicRosterSlot, PublicSpectatorEntry } from "@/lib/realtime/channel";
import type { RestrictedRole } from "@/types/game";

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

export async function GET(request: Request) {
  const session = await getActiveParticipantSession();

  if (!session) {
    const res = NextResponse.json(
      { authenticated: false, session: null },
      { headers: { "Cache-Control": "no-store" } }
    );
    clearParticipantCookie(res);
    return res;
  }

  const url = new URL(request.url);
  const requestedRaw = url.searchParams.get("roomCode");

  if (requestedRaw !== null) {
    const requestedCode = normalizeRoomCode(requestedRaw);
    if (!ROOM_CODE_REGEX.test(requestedCode)) {
      return NextResponse.json(
        {
          authenticated: true,
          authorizedForRoom: false,
          sessionRoomCode: session.roomCode,
          error: "Invalid room code.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (session.roomCode !== requestedCode) {
      return NextResponse.json(
        {
          authenticated: true,
          authorizedForRoom: false,
          sessionRoomCode: session.roomCode,
          error: `Access denied. Your session is assigned to room ${session.roomCode}, not ${requestedCode}.`,
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const admin = createSupabaseAdminClient();
  const { data: sessionRows, error } = await admin
    .from("participant_sessions")
    .select("role, display_name, connection_status, last_seen_at")
    .eq("room_id", session.roomId)
    .eq("session_status", "active")
    .order("joined_at", { ascending: true });

  if (error) {
    console.error("GET /api/participants/me roster query failed:", error);
    return NextResponse.json(
      { error: "Failed to load room participation state." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const byRole = new Map<
    string,
    {
      role: string;
      display_name: string;
      connection_status: string;
      last_seen_at: string;
    }
  >();
  const spectators: PublicSpectatorEntry[] = [];

  for (const row of sessionRows ?? []) {
    if (row.role === "spectator") {
      spectators.push({
        displayName: row.display_name,
        connected: isRecentlyConnected(row.connection_status, row.last_seen_at),
      });
    } else {
      byRole.set(row.role, row);
    }
  }

  const roster: PublicRosterSlot[] = RESTRICTED_ROLES.map((role) => {
    const match = byRole.get(role);
    const teamName =
      role === "red_spy" || role === "red_op"
        ? session.redTeamName
        : session.blueTeamName;

    return {
      role,
      claimed: Boolean(match),
      connected: match
        ? isRecentlyConnected(match.connection_status, match.last_seen_at)
        : false,
      displayName: match?.display_name ?? null,
      teamName,
    };
  });

  return NextResponse.json(
    {
      authenticated: true,
      authorizedForRoom: true,
      session: {
        roomChannelId: session.roomId,
        roomCode: session.roomCode,
        roomStatus: session.roomStatus,
        roomPhase: session.roomPhase,
        selectedDeck: session.selectedDeck,
        redTeamName: session.redTeamName,
        blueTeamName: session.blueTeamName,
        role: session.role,
        teamName: session.teamName,
        displayName: session.displayName,
        expiresAt: session.expiresAt,
      },
      roster,
      spectators,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}