import { createHmac, randomBytes } from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  DeckCode,
  GamePhase,
  ParticipantRole,
  RoomStatus,
} from "@/types/game";

export const PARTICIPANT_COOKIE_NAME = "mc_participant_session";
export const PARTICIPANT_SESSION_TTL_SECONDS = 60 * 60 * 6; // 6 hours

function getCookieSecret(): string {
  const secret = process.env.PARTICIPANT_COOKIE_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "Missing or too-short PARTICIPANT_COOKIE_SECRET (expected at least 32 characters)."
    );
  }
  return secret;
}

function shouldUseSecureCookie(): boolean {
  return (
    process.env.VERCEL === "1" ||
    (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://")
  );
}

export function mintParticipantToken(): {
  rawToken: string;
  tokenHash: string;
  expiresAtIso: string;
} {
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashParticipantToken(rawToken);
  const expiresAtIso = new Date(
    Date.now() + PARTICIPANT_SESSION_TTL_SECONDS * 1000
  ).toISOString();

  return { rawToken, tokenHash, expiresAtIso };
}

export function hashParticipantToken(rawToken: string): string {
  return createHmac("sha256", getCookieSecret())
    .update(rawToken)
    .digest("hex");
}

export function setParticipantCookie(
  response: NextResponse,
  rawToken: string
): void {
  response.cookies.set(PARTICIPANT_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: shouldUseSecureCookie(),
    maxAge: PARTICIPANT_SESSION_TTL_SECONDS,
  });
}

export function clearParticipantCookie(response: NextResponse): void {
  response.cookies.set(PARTICIPANT_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: shouldUseSecureCookie(),
    maxAge: 0,
  });
}

export interface VerifiedParticipantSession {
  sessionId: string;
  roomId: string;
  roomCode: string;
  roomStatus: RoomStatus;
  roomPhase: GamePhase;
  selectedDeck: DeckCode;
  redTeamName: string;
  blueTeamName: string;
  role: ParticipantRole;
  teamId: string | null;
  teamName: string | null;
  displayName: string;
  expiresAt: string;
}

export async function getActiveParticipantSession(): Promise<VerifiedParticipantSession | null> {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: getActiveParticipantSession() is server-only."
    );
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PARTICIPANT_COOKIE_NAME)?.value;
  if (!rawToken || rawToken.length < 32 || rawToken.length > 128) {
    return null;
  }

  let tokenHash: string;
  try {
    tokenHash = hashParticipantToken(rawToken);
  } catch {
    return null;
  }

  const admin = createSupabaseAdminClient();
  const { data: session, error: sessionErr } = await admin
    .from("participant_sessions")
    .select(
      "id, room_id, team_id, display_name, role, session_status, expires_at"
    )
    .eq("token_hash", tokenHash)
    .eq("session_status", "active")
    .maybeSingle();

  if (sessionErr || !session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) return null;

  const { data: room, error: roomErr } = await admin
    .from("game_rooms")
    .select(
      "id, room_code, status, current_phase, selected_deck, red_team_id, blue_team_id"
    )
    .eq("id", session.room_id)
    .maybeSingle();

  if (roomErr || !room || room.status === "archived") return null;

  const { data: teams, error: teamsErr } = await admin
    .from("teams")
    .select("id, team_name")
    .in("id", [room.red_team_id, room.blue_team_id]);

  if (teamsErr || !teams) return null;

  const teamMap = new Map<string, string>();
  for (const t of teams) {
    teamMap.set(t.id as string, t.team_name as string);
  }

  return {
    sessionId: session.id,
    roomId: room.id,
    roomCode: room.room_code,
    roomStatus: room.status as RoomStatus,
    roomPhase: room.current_phase as GamePhase,
    selectedDeck: room.selected_deck as DeckCode,
    redTeamName: teamMap.get(room.red_team_id) ?? "Red Team",
    blueTeamName: teamMap.get(room.blue_team_id) ?? "Blue Team",
    role: session.role as ParticipantRole,
    teamId: session.team_id,
    teamName: session.team_id ? (teamMap.get(session.team_id) ?? null) : null,
    displayName: session.display_name,
    expiresAt: session.expires_at,
  };
}