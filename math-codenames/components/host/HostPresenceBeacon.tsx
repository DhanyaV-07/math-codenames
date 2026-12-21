"use client";

import { useEffect } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  getRoomChannelName,
  type RoomPresencePayload,
} from "@/lib/realtime/channel";

export default function HostPresenceBeacon({ roomId }: { roomId: string }) {
  useEffect(() => {
    if (!roomId) return;
    let active = true;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase.channel(getRoomChannelName(roomId), {
      config: { presence: { key: `host-${crypto.randomUUID()}` } },
    });

    channel.subscribe(async (status) => {
      if (!active || status !== "SUBSCRIBED") return;
      await channel.track({
        role: "host",
        displayName: "Host",
        teamName: null,
        joinedAt: new Date().toISOString(),
      } satisfies RoomPresencePayload);
    });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  return null;
}