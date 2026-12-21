import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  buildInvalidationPayload,
  getHostChannelName,
  getRoomChannelName,
  REALTIME_EVENT_STATE_CHANGED,
  type InvalidationReason,
} from "./channel";

interface BroadcastRoomParams {
  roomId: string;
  roomCode: string;
  reason: InvalidationReason;
  hostId?: string | null;
  version?: number;
}

export async function broadcastRoomChanged(
  params: BroadcastRoomParams
): Promise<boolean> {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: broadcastRoomChanged() is server-only."
    );
  }

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!rawUrl || !serviceKey) {
    return false;
  }

  let resolvedHostId = params.hostId ?? null;
  if (!resolvedHostId) {
    try {
      const admin = createSupabaseAdminClient();
      const { data } = await admin
        .from("game_rooms")
        .select("host_id")
        .eq("id", params.roomId)
        .maybeSingle();
      resolvedHostId = (data?.host_id as string | undefined) ?? null;
    } catch {
      resolvedHostId = null;
    }
  }

  const payload = buildInvalidationPayload({
    roomCode: params.roomCode,
    reason: params.reason,
    version: params.version,
  });

  const messages: Array<{
    topic: string;
    event: string;
    payload: typeof payload;
  }> = [
    {
      topic: getRoomChannelName(params.roomId),
      event: REALTIME_EVENT_STATE_CHANGED,
      payload,
    },
  ];

  if (resolvedHostId) {
    messages.push({
      topic: getHostChannelName(resolvedHostId),
      event: REALTIME_EVENT_STATE_CHANGED,
      payload,
    });
  }

  const endpoint = `${rawUrl.replace(/\/+$/, "")}/realtime/v1/api/broadcast`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({ messages }),
      signal: AbortSignal.timeout(2000),
    });

    if (!res.ok) {
      console.warn(
        `Realtime broadcast HTTP ${res.status} for ${payload.roomCode} (${payload.reason}).`
      );
      return false;
    }

    return true;
  } catch (err) {
    console.warn(
      `Realtime broadcast skipped for ${payload.roomCode} (${payload.reason}):`,
      err instanceof Error ? err.message : "unknown error"
    );
    return false;
  }
}

export async function broadcastRoomChangedByCode(params: {
  roomCode: string;
  reason: InvalidationReason;
  hostId?: string | null;
  version?: number;
}): Promise<boolean> {
  try {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("game_rooms")
      .select("id, host_id, version")
      .eq("room_code", params.roomCode.trim().toUpperCase())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!data) return false;

    return await broadcastRoomChanged({
      roomId: data.id as string,
      hostId: params.hostId ?? (data.host_id as string),
      roomCode: params.roomCode,
      reason: params.reason,
      version: params.version ?? Number(data.version),
    });
  } catch {
    return false;
  }
}