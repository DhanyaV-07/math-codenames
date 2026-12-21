"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  buildInvalidationPayload,
  getRoomChannelName,
  REALTIME_EVENT_STATE_CHANGED,
  type InvalidationReason,
  type PublicSpectatorEntry,
  type RoomPresencePayload,
  type StateInvalidationPayload,
} from "./channel";

export type RealtimeConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting";

interface UseRoomRealtimeOptions {
  roomId: string | null;
  roomCode: string;
  presence?: RoomPresencePayload | null;
  onInvalidate: (payload: StateInvalidationPayload) => void;
  onReconnect?: () => void;
}

export function useRoomRealtime({
  roomId,
  roomCode,
  presence = null,
  onInvalidate,
  onReconnect,
}: UseRoomRealtimeOptions) {
  const [channelState, setChannelState] = useState<{
    roomId: string | null;
    status: RealtimeConnectionState;
  }>({ roomId: null, status: "connecting" });

  const [presenceRoles, setPresenceRoles] = useState<Set<string>>(
    () => new Set()
  );
  const [presenceSpectators, setPresenceSpectators] = useState<
    PublicSpectatorEntry[]
  >([]);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const isSubscribedRef = useRef(false);
  const wasDisconnectedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onInvalidateRef = useRef(onInvalidate);
  const onReconnectRef = useRef(onReconnect);
  const presenceRef = useRef(presence);
  const roomCodeRef = useRef(roomCode);

  useEffect(() => {
    onInvalidateRef.current = onInvalidate;
  }, [onInvalidate]);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  useEffect(() => {
    presenceRef.current = presence;
  }, [presence]);

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  useEffect(() => {
    if (!roomId) return;

    let active = true;
    isSubscribedRef.current = false;

    const supabase = createSupabaseBrowserClient();
    const channelKey = crypto.randomUUID();
    const channel = supabase.channel(getRoomChannelName(roomId), {
      config: {
        presence: { key: channelKey },
        broadcast: { self: false },
      },
    });
    channelRef.current = channel;

    const syncPresence = () => {
      if (!active) return;
      const state = channel.presenceState<RoomPresencePayload>();
      const roles = new Set<string>();
      const liveSpecs: PublicSpectatorEntry[] = [];

      for (const metas of Object.values(state)) {
        for (const meta of metas) {
          roles.add(meta.role);
          if (meta.role === "spectator") {
            liveSpecs.push({
              displayName: meta.displayName || "Spectator",
              connected: true,
            });
          }
        }
      }

      setPresenceRoles(roles);
      setPresenceSpectators(liveSpecs);
    };

    const scheduleInvalidation = (raw: unknown) => {
      if (!active) return;
      const data = raw as Partial<StateInvalidationPayload> | undefined;
      const normalized = buildInvalidationPayload({
        roomCode: data?.roomCode ?? roomCodeRef.current,
        reason: data?.reason ?? "state_updated",
        version: data?.version,
        emittedAt: data?.emittedAt,
      });

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        if (!active) return;
        onInvalidateRef.current(normalized);
      }, 150);
    };

    channel
      .on("presence", { event: "sync" }, syncPresence)
      .on("presence", { event: "join" }, syncPresence)
      .on("presence", { event: "leave" }, syncPresence)
      .on(
        "broadcast",
        { event: REALTIME_EVENT_STATE_CHANGED },
        (msg: { payload?: unknown }) => scheduleInvalidation(msg.payload)
      )
      .subscribe(async (status) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          isSubscribedRef.current = true;
          setChannelState({ roomId, status: "connected" });

          if (presenceRef.current) {
            await channel.track({
              role: presenceRef.current.role,
              displayName: presenceRef.current.displayName,
              teamName: presenceRef.current.teamName,
              joinedAt: new Date().toISOString(),
            } satisfies RoomPresencePayload);
          }

          if (wasDisconnectedRef.current) {
            wasDisconnectedRef.current = false;
            onReconnectRef.current?.();
          }
        } else if (
          status === "CLOSED" ||
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT"
        ) {
          isSubscribedRef.current = false;
          wasDisconnectedRef.current = true;
          setChannelState({ roomId, status: "reconnecting" });
        }
      });

    return () => {
      active = false;
      isSubscribedRef.current = false;
      channelRef.current = null;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  const connectionState: RealtimeConnectionState =
    roomId && channelState.roomId === roomId
      ? channelState.status
      : "connecting";

  const emitInvalidation = useCallback(
    (reason: InvalidationReason, version?: number) => {
      const channel = channelRef.current;
      if (!channel || !isSubscribedRef.current) return;
      void channel.send({
        type: "broadcast",
        event: REALTIME_EVENT_STATE_CHANGED,
        payload: buildInvalidationPayload({
          roomCode: roomCodeRef.current,
          reason,
          version,
        }),
      });
    },
    []
  );

  return {
    connectionState,
    presenceRoles,
    presenceSpectators,
    emitInvalidation,
  };
}