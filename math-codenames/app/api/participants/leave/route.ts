import { NextResponse } from "next/server";
import {
  clearParticipantCookie,
  getActiveParticipantSession,
} from "@/lib/auth/participant";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { broadcastRoomChanged } from "@/lib/realtime/broadcast";
export async function POST() {
  const session = await getActiveParticipantSession();

  if (session) {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.rpc("leave_room_tx", {
      p_participant_id: session.sessionId,
    });
    await broadcastRoomChanged({
  roomId: session.roomId,
  roomCode: session.roomCode,
  reason: "roster_changed",
});
    if (error) {
      console.error("leave_room_tx error:", error);
    }
  }

  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
  clearParticipantCookie(response);
  return response;
}