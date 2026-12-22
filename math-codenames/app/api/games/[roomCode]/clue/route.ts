import { NextResponse } from "next/server";
import { getActiveParticipantSession } from "@/lib/auth/participant";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRoleGameStateForParticipant } from "@/lib/game-engine/state";
import { validateClueInput } from "@/lib/game-engine/rules";
import {
  mapRpcError,
  roomCodeParamSchema,
  submitClueSchema,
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

  if (session.role !== "red_spy" && session.role !== "blue_spy") {
    return NextResponse.json(
      { error: "Only the active Spymaster can submit a clue." },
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

  const parsed = submitClueSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid clue submission." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createSupabaseAdminClient();

  // Pre-check remaining count and board words for immediate clear feedback;
  // submit_clue_tx remains the atomic transaction authority.
  const [roomRes, cardsRes] = await Promise.all([
    admin
      .from("game_rooms")
      .select("red_remaining, blue_remaining, status")
      .eq("id", session.roomId)
      .maybeSingle(),
    admin
      .from("game_cards")
      .select("word")
      .eq("room_id", session.roomId),
  ]);

  if (roomRes.data && roomRes.data.status === "active") {
    const teamRemaining =
      session.role === "red_spy"
        ? Number(roomRes.data.red_remaining)
        : Number(roomRes.data.blue_remaining);

    const check = validateClueInput({
      clueWord: parsed.data.clueWord,
      clueNumber: parsed.data.clueNumber,
      boardWords: (cardsRes.data ?? []).map((c) => c.word as string),
      teamRemaining,
    });

    if (!check.valid) {
      return NextResponse.json(
        { error: check.error ?? "Invalid clue." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const { data: rpcResult, error: rpcError } = await admin.rpc(
    "submit_clue_tx",
    {
      p_room_code: parsedCode.data,
      p_participant_id: session.sessionId,
      p_clue_word: parsed.data.clueWord,
      p_clue_number: parsed.data.clueNumber,
      p_idempotency_key: parsed.data.idempotencyKey,
    }
  );

  if (rpcError) {
    if (rpcError.code === "PGRST202") {
      console.error(
        "submit_clue_tx signature mismatch:",
        rpcError.message,
        rpcError.hint ?? ""
      );
      return NextResponse.json(
        {
          error:
            "Server RPC signature mismatch for submit_clue_tx. Check Step 6.0 SQL output.",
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
    reason: "clue_submitted",
    version: state?.version,
  });

  return NextResponse.json(
    { result: rpcResult, state },
    { headers: { "Cache-Control": "no-store" } }
  );
}