"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Archive,
  ArrowLeft,
  Clock,
  Flag,
  Play,
  RefreshCw,
  UserX,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useRoomRealtime } from "@/lib/realtime/useRoomRealtime";
import {
  formatCountdown,
  getEffectiveDeadline,
  getRemainingSeconds,
  getTimerUrgency,
  shouldTriggerTimerSync,
} from "@/lib/game-engine/timers";
import FinishConfirmModal from "./FinishConfirmModal";
import type { HostRoomDetail } from "@/lib/rooms/queries";
import { DECK_NAMES } from "@/lib/board/decks";
import { ROLE_LABELS } from "@/types/game";

export default function HostRoomMonitorClient() {
  const params = useParams<{ roomCode: string }>();
  const roomCode = (params?.roomCode ?? "").toUpperCase();

  const [room, setRoom] = useState<HostRoomDetail | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [finishOpen, setFinishOpen] = useState(false);

  const lastSyncAttemptRef = useRef<{ key: string | null; atMs: number }>({
    key: null,
    atMs: 0,
  });

  const loadRoom = useCallback(async () => {
    if (!roomCode) return;
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
        cache: "no-store",
      });
      const payload = (await res.json()) as {
        room?: HostRoomDetail;
        error?: string;
      };
      if (!res.ok || !payload.room) {
        setError(payload.error ?? "Unable to load room.");
        setRoom(null);
        return;
      }
      setClockOffsetMs(new Date(payload.room.serverNow).getTime() - Date.now());
      setRoom(payload.room);
    } catch {
      setError("Network error while loading room.");
    } finally {
      setLoading(false);
    }
  }, [roomCode]);

  const { connectionState, presenceRoles, emitInvalidation } = useRoomRealtime({
    roomId: room?.id ?? null,
    roomCode,
    presence: {
      role: "host",
      displayName: "Host",
      teamName: null,
      joinedAt: "",
    },
    onInvalidate: () => {
      void loadRoom();
    },
    onReconnect: () => {
      void loadRoom();
    },
  });

  const syncTimers = useCallback(async () => {
    if (!roomCode) return;
    try {
      const res = await fetch(
        `/api/games/${encodeURIComponent(roomCode)}/sync`,
        { method: "POST", cache: "no-store" }
      );
      if (!res.ok) return;
      const payload = (await res.json()) as {
        changed?: boolean;
        room?: HostRoomDetail | null;
      };
      if (payload.room) {
        setClockOffsetMs(
          new Date(payload.room.serverNow).getTime() - Date.now()
        );
        setRoom(payload.room);
        if (payload.changed) {
          emitInvalidation("timer_synced");
        }
      }
    } catch {
      // Retries automatically via cooldown guard
    }
  }, [roomCode, emitInvalidation]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
          cache: "no-store",
        });
        const payload = (await res.json()) as {
          room?: HostRoomDetail;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !payload.room) {
          setError(payload.error ?? "Unable to load room.");
          setRoom(null);
          return;
        }
        setError(null);
        setClockOffsetMs(
          new Date(payload.room.serverNow).getTime() - Date.now()
        );
        setRoom(payload.room);
      } catch {
        if (active) setError("Network error while loading room.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [roomCode]);

  // Display countdown tick + authoritative /sync trigger
  useEffect(() => {
    if (!room || room.status !== "active") return;
    const effective = getEffectiveDeadline(
      room.deadlineAt,
      room.phaseDeadlineAt,
      room.status
    );

    const id = setInterval(() => {
      const nowMs = Date.now();
      setTick((n) => n + 1);

      const decision = shouldTriggerTimerSync({
        deadlineIso: effective.iso,
        clockOffsetMs,
        nowMs,
        lastAttemptKey: lastSyncAttemptRef.current.key,
        lastAttemptAtMs: lastSyncAttemptRef.current.atMs,
      });

      if (decision.shouldSync) {
        lastSyncAttemptRef.current = { key: decision.key, atMs: nowMs };
        void syncTimers();
      }
    }, 1000);

    return () => clearInterval(id);
  }, [room, clockOffsetMs, syncTimers]);

  // Adaptive fallback polling (3s when disconnected, 12s safety poll while visible)
  useEffect(() => {
    if (!room || room.status === "archived" || room.status === "completed") {
      return;
    }
    const intervalMs = connectionState === "connected" ? 12_000 : 3_000;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadRoom();
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [room, connectionState, loadRoom]);

  async function handleStart() {
    setNotice(null);
    const res = await fetch(`/api/games/${encodeURIComponent(roomCode)}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idempotencyKey: `start:${roomCode}:${crypto.randomUUID()}`,
      }),
    });
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(payload.error ?? "Failed to start game.");
      return;
    }
    setNotice("Game started! Authoritative 10:00 clock is now running.");
    emitInvalidation("game_started");
    await loadRoom();
  }

  async function handleArchive() {
    setNotice(null);
    const res = await fetch(
      `/api/games/${encodeURIComponent(roomCode)}/archive`,
      { method: "POST" }
    );
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(payload.error ?? "Failed to archive room.");
      return;
    }
    setNotice("Room archived. Code is now reusable.");
    emitInvalidation("room_archived");
    await loadRoom();
  }

  async function handleRevoke(sessionId: string) {
    setNotice(null);
    const res = await fetch(
      `/api/host/rooms/${encodeURIComponent(roomCode)}/participants/${encodeURIComponent(sessionId)}`,
      { method: "DELETE" }
    );
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(payload.error ?? "Failed to release role slot.");
      return;
    }
    setNotice("Role slot released.");
    emitInvalidation("roster_changed");
    await loadRoom();
  }

  if (loading && !room) {
    return (
      <main className="flex-1 flex items-center justify-center p-6 text-slate-300 font-mono-code text-sm">
        Loading room {roomCode}...
      </main>
    );
  }

  if (error && !room) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center p-6 gap-4 text-center">
        <div className="px-4 py-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-sm max-w-md">
          {error}
        </div>
        <Link
          href="/host"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Host Dashboard
        </Link>
      </main>
    );
  }

  if (!room) return null;

  const isEnded = room.status === "completed" || room.status === "archived";
  const overallSeconds = room.deadlineAt
    ? getRemainingSeconds(room.deadlineAt, clockOffsetMs)
    : 600;
  const overallUrgency =
    room.status === "active" && room.deadlineAt
      ? getTimerUrgency(overallSeconds, "overall")
      : "normal";
  const phaseSeconds =
    room.status === "active" && room.phaseDeadlineAt
      ? getRemainingSeconds(room.phaseDeadlineAt, clockOffsetMs)
      : null;

  return (
    <div className="flex-1 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-950/90 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/host"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              title="Back to Host Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="font-mono-code font-bold text-lg text-sky-300 leading-none">
                ROOM: {room.roomCode}
              </h1>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {DECK_NAMES[room.selectedDeck]} • Status:{" "}
                <span className="uppercase font-mono-code text-white">
                  {room.status}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-mono-code font-semibold ${
                connectionState === "connected"
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-300"
              }`}
            >
              {connectionState === "connected" ? (
                <Wifi className="w-3 h-3" />
              ) : (
                <WifiOff className="w-3 h-3" />
              )}
              {connectionState === "connected" ? "Live" : "Syncing"}
            </span>

            <button
              type="button"
              onClick={() => void loadRoom()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            {room.status === "waiting" && (
              <button
                type="button"
                onClick={handleStart}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Start Game
              </button>
            )}
            {(room.status === "waiting" || room.status === "active") && (
              <button
                type="button"
                onClick={() => setFinishOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-xs font-bold cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                Finish &amp; Save
              </button>
            )}
            {room.status === "completed" && (
              <button
                type="button"
                onClick={handleArchive}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                Archive Room
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5 space-y-5">
        {error && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs">
            {error}
          </div>
        )}
        {notice && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 text-xs">
            {notice}
          </div>
        )}

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4 rounded-2xl p-4 bg-gradient-to-br from-red-950/90 to-slate-900 border border-red-500/40 flex items-center justify-between">
            <div>
              <div className="font-display font-bold text-lg text-white">
                {room.redTeamName}
              </div>
              <div className="text-xs font-mono-code text-red-200 mt-1">
                Tiles Left: {room.redRemaining}
              </div>
            </div>
            <div className="font-mono-code font-bold text-3xl text-white">
              {room.redScore}
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl p-4 bg-slate-900 border border-indigo-500/40 flex flex-col justify-center items-center text-center gap-1">
            <div className="flex items-center gap-2 text-xs font-mono-code text-slate-300 uppercase">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              Overall:{" "}
              <strong
                className={`text-base tabular-nums ${
                  overallUrgency === "critical"
                    ? "text-rose-400 animate-pulse"
                    : overallUrgency === "warning"
                      ? "text-amber-300"
                      : "text-emerald-400"
                }`}
              >
                {isEnded ? "ENDED" : formatCountdown(overallSeconds)}
              </strong>
            </div>
            <div className="text-xs font-mono-code text-sky-300">
              Phase: {room.currentPhase} • Turn: {room.currentTurn.toUpperCase()}
              {phaseSeconds !== null
                ? ` (${formatCountdown(phaseSeconds)})`
                : ""}
            </div>
            {room.activeTurn?.clueWord && (
              <div className="mt-1 px-3 py-1 rounded-lg bg-indigo-500/20 border border-indigo-400/50 text-xs font-display font-bold text-white">
                Clue: {room.activeTurn.clueWord} — {room.activeTurn.clueNumber}{" "}
                <span className="font-mono-code font-normal text-sky-200 ml-1">
                  ({room.activeTurn.guessesMade}/{room.activeTurn.clueNumber}
                  {room.activeTurn.bonusGuessUnlocked ? " + bonus" : ""})
                </span>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 rounded-2xl p-4 bg-gradient-to-br from-blue-950/90 to-slate-900 border border-blue-500/40 flex items-center justify-between">
            <div>
              <div className="font-display font-bold text-lg text-white">
                {room.blueTeamName}
              </div>
              <div className="text-xs font-mono-code text-blue-200 mt-1">
                Tiles Left: {room.blueRemaining}
              </div>
            </div>
            <div className="font-mono-code font-bold text-3xl text-white">
              {room.blueScore}
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl bg-slate-900/95 border border-slate-800 p-4 space-y-3">
            <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-400" />
              Participant Roster
            </h2>
            <div className="space-y-2">
              {room.roles.map((slot) => {
                const liveNow = slot.connected || presenceRoles.has(slot.role);
                return (
                  <div
                    key={slot.role}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {ROLE_LABELS[slot.role]}
                      </div>
                      <div className="text-[11px] font-mono-code text-slate-400">
                        {slot.claimed ? slot.displayName : "Waiting for player"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono-code font-bold ${
                          liveNow
                            ? "bg-emerald-500/20 text-emerald-300"
                            : slot.claimed
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-slate-800 text-slate-500"
                        }`}
                      >
                        {liveNow
                          ? "Connected"
                          : slot.claimed
                            ? "Disconnected"
                            : "Open"}
                      </span>
                      {slot.claimed &&
                        slot.sessionId &&
                        (room.status === "waiting" ||
                          room.status === "active") && (
                          <button
                            type="button"
                            onClick={() => handleRevoke(slot.sessionId!)}
                            title="Release this role slot"
                            className="p-1 rounded bg-rose-950 hover:bg-rose-800 text-rose-300 cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-800 text-xs text-slate-400">
              Spectators connected:{" "}
              <strong className="text-white">{room.spectatorCount}</strong>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-slate-900/95 border border-slate-800 p-4 flex flex-col max-h-[420px]">
            <h2 className="font-display font-bold text-base text-white mb-3">
              Room Activity Log
            </h2>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {room.logs.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-6 text-center">
                  No activity recorded yet.
                </p>
              ) : (
                room.logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
                  >
                    <div className="flex justify-between text-[10px] font-mono-code text-slate-500 mb-0.5">
                      <span>{entry.actionType}</span>
                      <span>
                        {new Date(entry.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <div>{entry.message}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </main>

      <FinishConfirmModal
        open={finishOpen}
        roomCode={room.roomCode}
        redTeamName={room.redTeamName}
        blueTeamName={room.blueTeamName}
        redScore={room.redScore}
        blueScore={room.blueScore}
        onCancel={() => setFinishOpen(false)}
        onConfirmed={async () => {
          setFinishOpen(false);
          setNotice("Game finished and saved idempotently.");
          emitInvalidation("game_finished");
          await loadRoom();
        }}
      />
    </div>
  );
}