import { NextResponse } from "next/server";
import { requireActiveHost } from "@/lib/auth/host";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { mapRpcError, roomCodeParamSchema } from "@/lib/validation/schemas";
import { broadcastRoomChangedByCode } from "@/lib/realtime/broadcast";
export async function POST(
  _request: Request,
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

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("archive_room_tx", {
    p_host_id: auth.host.userId,
    p_room_code: parsedCode.data,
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
  reason: "room_archived",
});

  return NextResponse.json(
    { result: data },
    { headers: { "Cache-Control": "no-store" } }
  );
}