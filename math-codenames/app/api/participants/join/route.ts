import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getActiveParticipantSession,
  mintParticipantToken,
  setParticipantCookie,
} from "@/lib/auth/participant";
import { mapRpcError, participantJoinSchema } from "@/lib/validation/schemas";
import { broadcastRoomChangedByCode } from "@/lib/realtime/broadcast";
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = participantJoinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid join request.",
        fieldErrors: parsed.error.issues.map((issue) => ({
          field: String(issue.path[0] ?? ""),
          message: issue.message,
        })),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const existing = await getActiveParticipantSession();
  const admin = createSupabaseAdminClient();

  if (existing) {
    if (existing.roomStatus === "waiting" || existing.roomStatus === "active") {
      return NextResponse.json(
        {
          error: `You already have an active session in room ${existing.roomCode}. Rejoin or leave that room before joining another.`,
          existingRoomCode: existing.roomCode,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Old room is already completed; cleanly release old session row before joining next room
    await admin.rpc("leave_room_tx", { p_participant_id: existing.sessionId });
  }

  let minted: ReturnType<typeof mintParticipantToken>;
  try {
    minted = mintParticipantToken();
  } catch (err) {
    console.error("Token minting failed:", err);
    return NextResponse.json(
      { error: "Server session configuration error." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { roomCode, teamName, role, displayName } = parsed.data;
  const effectiveTeamName = role === "spectator" ? "" : teamName;
  const effectiveDisplay =
    displayName || (role === "spectator" ? "Spectator" : teamName);

  const { data, error } = await admin.rpc("join_room_tx", {
    p_room_code: roomCode,
    p_team_name: effectiveTeamName,
    p_role: role,
    p_display_name: effectiveDisplay,
    p_token_hash: minted.tokenHash,
    p_expires_at: minted.expiresAtIso,
  });

  if (error) {
    const mapped = mapRpcError(error.message);
    return NextResponse.json(
      { error: mapped.message },
      { status: mapped.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const payload = data as {
    room_code: string;
    role: string;
    team_name: string | null;
    display_name: string;
  };
  await broadcastRoomChangedByCode({
  roomCode: payload.room_code,
  reason: "roster_changed",
});
  const response = NextResponse.json(
    {
      joined: {
        roomCode: payload.room_code,
        role: payload.role,
        teamName: payload.team_name,
        displayName: payload.display_name,
      },
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );

  setParticipantCookie(response, minted.rawToken);
  return response;
}