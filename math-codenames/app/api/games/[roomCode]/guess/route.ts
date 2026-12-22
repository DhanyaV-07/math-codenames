import { NextResponse } from "next/server";
import { getActiveParticipantSession } from "@/lib/auth/participant";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRoleGameStateForParticipant } from "@/lib/game-engine/state";
import {
  mapRpcError,
  roomCodeParamSchema,
  submitGuessSchema,
} from "@/lib/validation/schemas";
import { broadcastRoomChanged } from "@/lib/realtime/broadcast";

export async function POST(
  request: Request,
  context: { params: Promise<{ roomCode: string }> }
) {
  const session = await getActiveParticipantSession();
  if (!session) {
    return NextResponse.json(
      { error: "Participant session required." },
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
      { error: "Access denied for this room." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (session.role !== "red_op" && session.role !== "blue_op") {
    return NextResponse.json(
      { error: "Only the active Operative can submit a guess." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = submitGuessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid guess payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: rpcResult, error: rpcError } = await admin.rpc(
    "submit_guess_tx",
    {
      p_room_code: parsedCode.data,
      p_participant_id: session.sessionId,
      p_visual_position: parsed.data.visualPosition,
      p_idempotency_key: parsed.data.idempotencyKey,
    }
  );

  if (rpcError) {
    if (rpcError.code === "PGRST202") {
      console.error(
        "submit_guess_tx signature mismatch:",
        rpcError.message,
        rpcError.hint ?? ""
      );
      return NextResponse.json(
        {
          error:
            "Server RPC signature mismatch for submit_guess_tx. Check Step 6.0 SQL output.",
        },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }
    const mapped = mapRpcError(rpcError.message);
    return NextResponse.json(
      { error: mapped.message },
      { status: mapped.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const state = await getRoleGameStateForParticipant(session);
  await broadcastRoomChanged({
    roomId: session.roomId,
    roomCode: parsedCode.data,
    reason: "guess_submitted",
    version: state?.version,
  });

  return NextResponse.json(
    { result: rpcResult, state },
    { headers: { "Cache-Control": "no-store" } }
  );
}