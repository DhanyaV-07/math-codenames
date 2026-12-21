import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { requireActiveHost } from "@/lib/auth/host";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  mapRpcError,
  optionalIdempotencySchema,
  roomCodeParamSchema,
} from "@/lib/validation/schemas";
import { broadcastRoomChangedByCode } from "@/lib/realtime/broadcast";
export async function POST(
  request: Request,
  context: { params: Promise<{ roomCode: string }> }
) {
  const auth = await requireActiveHost();
  if (auth.response) return auth.response;

  const { roomCode: rawCode } = await context.params;
  const parsedCode = roomCodeParamSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return NextResponse.json(
      { error: parsedCode.error.issues[0]?.message ?? "Invalid room code." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const parsedBody = optionalIdempotencySchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("finish_game_tx", {
    p_host_id: auth.host.userId,
    p_room_code: parsedCode.data,
    p_idempotency_key:
      parsedBody.data.idempotencyKey ?? `finish:${parsedCode.data}:${randomUUID()}`,
  });

  if (error) {
    const mapped = mapRpcError(error.message);
    return NextResponse.json(
      { error: mapped.message },
      { status: mapped.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  await broadcastRoomChangedByCode({
  roomCode: parsedCode.data,
  hostId: auth.host.userId,
  reason: "game_finished",
});

  return NextResponse.json(
    { result: data },
    { headers: { "Cache-Control": "no-store" } }
  );
}