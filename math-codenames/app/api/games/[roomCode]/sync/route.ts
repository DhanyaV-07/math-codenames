import { NextResponse } from "next/server";
import { getActiveParticipantSession } from "@/lib/auth/participant";
import { getAuthenticatedHost } from "@/lib/auth/host";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRoleGameStateForParticipant } from "@/lib/game-engine/state";
import { getHostRoomDetail } from "@/lib/rooms/queries";
import { broadcastRoomChanged } from "@/lib/realtime/broadcast";
import { roomCodeParamSchema } from "@/lib/validation/schemas";

export async function POST(
  _request: Request,
  context: { params: Promise<{ roomCode: string }> }
) {
  const { roomCode: rawCode } = await context.params;
  const parsedCode = roomCodeParamSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return NextResponse.json(
      { error: parsedCode.error.issues[0]?.message ?? "Invalid room code." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  const roomCode = parsedCode.data;

  const participant = await getActiveParticipantSession();
  const hostResult = participant ? null : await getAuthenticatedHost();
  const activeHost = hostResult?.status === "ok" ? hostResult.host : null;

  if (!participant && !activeHost) {
    return NextResponse.json(
      { error: "Authentication required to sync room timers." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (participant && participant.roomCode !== roomCode) {
    return NextResponse.json(
      { error: "Access denied for this room." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createSupabaseAdminClient();
  const roomQuery = admin
    .from("game_rooms")
    .select(
      "id, host_id, status, version, current_phase, current_turn, deadline_at, phase_deadline_at"
    );

  const { data: room, error: roomErr } = participant
    ? await roomQuery.eq("id", participant.roomId).maybeSingle()
    : await roomQuery
        .eq("room_code", roomCode)
        .eq("host_id", activeHost!.userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

  if (roomErr) {
    return NextResponse.json(
      { error: "Failed to check room clock state." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!room || room.status === "archived") {
    return NextResponse.json(
      { error: "Room not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  let changed = false;
  let latestVersion = Number(room.version);

  const nowMs = Date.now();
  const overdue =
    room.status === "active" &&
    ((room.deadline_at && new Date(room.deadline_at).getTime() <= nowMs) ||
      (room.phase_deadline_at &&
        new Date(room.phase_deadline_at).getTime() <= nowMs));

  if (overdue) {
    await admin.rpc("sync_room_timers_tx", { p_room_code: roomCode });

    const { data: after } = await admin
      .from("game_rooms")
      .select("status, version, current_phase, current_turn")
      .eq("id", room.id)
      .maybeSingle();

    if (after) {
      latestVersion = Number(after.version);
      changed =
        Number(after.version) !== Number(room.version) ||
        after.status !== room.status ||
        after.current_phase !== room.current_phase ||
        after.current_turn !== room.current_turn;
    }

    if (changed) {
      await broadcastRoomChanged({
        roomId: room.id as string,
        hostId: room.host_id as string,
        roomCode,
        reason: "timer_synced",
        version: latestVersion,
      });
    }
  }

  if (participant) {
    const state = await getRoleGameStateForParticipant(participant);
    if (!state) {
      return NextResponse.json(
        { error: "Game room is no longer available." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { changed, state },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const hostRoom = await getHostRoomDetail(activeHost!.userId, roomCode);
  return NextResponse.json(
    { changed, room: hostRoom },
    { headers: { "Cache-Control": "no-store" } }
  );
}