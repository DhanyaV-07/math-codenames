import { NextResponse } from "next/server";
import { requireActiveHost } from "@/lib/auth/host";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  mapRpcError,
  roomCodeParamSchema,
  UUID_REGEX,
} from "@/lib/validation/schemas";
import { broadcastRoomChangedByCode } from "@/lib/realtime/broadcast";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ roomCode: string; sessionId: string }> }
) {
  const auth = await requireActiveHost();
  if (auth.response) return auth.response;

  const { roomCode: rawCode, sessionId } = await context.params;
  const parsedCode = roomCodeParamSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return NextResponse.json(
      { error: "Invalid room code." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!UUID_REGEX.test(sessionId)) {
    return NextResponse.json(
      { error: "Invalid participant session ID." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("revoke_participant_tx", {
    p_host_id: auth.host.userId,
    p_room_code: parsedCode.data,
    p_session_id: sessionId,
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
  reason: "roster_changed",
});

  return NextResponse.json(
    { result: data },
    { headers: { "Cache-Control": "no-store" } }
  );
}