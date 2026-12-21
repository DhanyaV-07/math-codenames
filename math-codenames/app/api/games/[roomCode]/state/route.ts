import { NextResponse } from "next/server";
import { getActiveParticipantSession } from "@/lib/auth/participant";
import { getRoleGameStateForParticipant } from "@/lib/game-engine/state";
import { roomCodeParamSchema } from "@/lib/validation/schemas";

export async function GET(
  _request: Request,
  context: { params: Promise<{ roomCode: string }> }
) {
  const session = await getActiveParticipantSession();
  if (!session) {
    return NextResponse.json(
      { error: "Participant session required. Join this room from the entry page." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { roomCode: rawCode } = await context.params;
  const parsedCode = roomCodeParamSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return NextResponse.json(
      { error: parsedCode.error.issues[0]?.message ?? "Invalid room code." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (session.roomCode !== parsedCode.data) {
    return NextResponse.json(
      {
        error: `Access denied. Your session is assigned to room ${session.roomCode}, not ${parsedCode.data}.`,
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const state = await getRoleGameStateForParticipant(session);
    if (!state) {
      return NextResponse.json(
        { error: "Game room is no longer available." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { state },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/games/[roomCode]/state failed:", err);
    return NextResponse.json(
      { error: "Failed to load room game state." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}