"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Grid3X3,
  LogOut,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import { soundEngine } from "@/lib/audio/soundEngine";
import {
  type PublicRosterSlot,
  type PublicSpectatorEntry,
  type StateInvalidationPayload,
} from "@/lib/realtime/channel";
import { useRoomRealtime } from "@/lib/realtime/useRoomRealtime";
import {
  getEffectiveDeadline,
  shouldAcceptStateVersion,
  shouldTriggerTimerSync,
} from "@/lib/game-engine/timers";
import LiveRoster from "@/components/shared/LiveRoster";
import ActivityLogDrawer from "@/components/game/ActivityLogDrawer";
import SpymasterGameView from "@/components/spymaster/SpymasterGameView";
import OperativeGameView, {
  type OperativeViewState,
} from "@/components/participant/OperativeGameView";
import SpectatorGameView from "@/components/spectator/SpectatorGameView";
import { DECK_NAMES } from "@/lib/board/decks";
import {
  ROLE_LABELS,
  type DeckCode,
  type GamePhase,
  type ParticipantRole,
  type RestrictedRole,
  type RoleGameStateDTO,
  type RoomStatus,
} from "@/types/game";

interface SessionInfo {
  roomChannelId: string;
  roomCode: string;
  roomStatus: RoomStatus;
  roomPhase: GamePhase;
  selectedDeck: DeckCode;
  redTeamName: string;
  blueTeamName: string;
  role: ParticipantRole;
  teamName: string | null;
  displayName: string;
  expiresAt: string;
}

interface MeResponse {
  authenticated: boolean;
  authorizedForRoom?: boolean;
  sessionRoomCode?: string;
  session?: SessionInfo | null;
  roster?: PublicRosterSlot[];
  spectators?: PublicSpectatorEntry[];
  error?: string;
}

export default function GameRoomGateClient() {
  const params = useParams<{ roomCode: string }>();
  const router = useRouter();
  const requestedCode = (params?.roomCode ?? "").toUpperCase();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirectRoom, setRedirectRoom] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [gameState, setGameState] = useState<RoleGameStateDTO | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [, setTick] = useState(0);

  const [dbRoster, setDbRoster] = useState<PublicRosterSlot[]>([]);
  const [dbSpectators, setDbSpectators] = useState<PublicSpectatorEntry[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [keycardOpen, setKeycardOpen] = useState(false);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());

  const latestRoomRef = useRef<string | null>(null);
  const latestVersionRef = useRef<number | null>(null);
  const lastSyncAttemptRef = useRef<{ key: string | null; atMs: number }>({
    key: null,
    atMs: 0,
  });
  const prevSummaryRef = useRef<{
    status: string;
    clue: string | null;
    logsLen: number;
  } | null>(null);

  const applyGameState = useCallback((nextState: RoleGameStateDTO) => {
    const allowed = shouldAcceptStateVersion({
      currentRoomCode: latestRoomRef.current,
      currentVersion: latestVersionRef.current,
      nextRoomCode: nextState.roomCode,
      nextVersion: nextState.version,
    });
    if (!allowed) return;

    latestRoomRef.current = nextState.roomCode;
    latestVersionRef.current = nextState.version;
    setClockOffsetMs(new Date(nextState.serverNow).getTime() - Date.now());
    setGameState(nextState);
  }, []);

  const loadGameState = useCallback(async () => {
    if (!requestedCode) return;
    const res = await fetch(
      `/api/games/${encodeURIComponent(requestedCode)}/state`,
      { cache: "no-store" }
    );
    const payload = (await res.json()) as {
      state?: RoleGameStateDTO;
      error?: string;
    };
    if (!res.ok || !payload.state) {
      if (res.status === 401 || res.status === 403) {
        setError(payload.error ?? "Access denied for this room.");
        setSession(null);
        setGameState(null);
      }
      return;
    }
    applyGameState(payload.state);
  }, [requestedCode, applyGameState]);

  const loadSession = useCallback(async () => {
    if (!requestedCode) return;
    try {
      const res = await fetch(
        `/api/participants/me?roomCode=${encodeURIComponent(requestedCode)}`,
        { cache: "no-store" }
      );
      const payload = (await res.json()) as MeResponse;

      if (!payload.authenticated || !payload.session) {
        if (payload.sessionRoomCode) {
          setRedirectRoom(payload.sessionRoomCode);
        }
        setError(
          payload.error ??
            "Join this room from the participant entry page first."
        );
        setSession(null);
        setGameState(null);
        return;
      }

      if (payload.authorizedForRoom === false) {
        setRedirectRoom(payload.sessionRoomCode ?? null);
        setError(payload.error ?? "Access denied for this room.");
        setSession(null);
        setGameState(null);
        return;
      }

      setError(null);
      setRedirectRoom(null);
      setSession(payload.session);
      setDbRoster(payload.roster ?? []);
      setDbSpectators(payload.spectators ?? []);
      await loadGameState();
    } catch {
      setError("Network error verifying your room session.");
    } finally {
      setLoading(false);
    }
  }, [requestedCode, loadGameState]);

  const handleRealtimeInvalidate = useCallback(
    (payload: StateInvalidationPayload) => {
      if (payload.reason === "roster_changed") {
        void loadSession();
      } else {
        void loadGameState();
      }
    },
    [loadSession, loadGameState]
  );

  const {
    connectionState,
    presenceRoles,
    presenceSpectators,
    emitInvalidation,
  } = useRoomRealtime({
    roomId: session?.roomChannelId ?? null,
    roomCode: requestedCode,
    presence: session
      ? {
          role: session.role,
          displayName: session.displayName,
          teamName: session.teamName,
          joinedAt: "",
        }
      : null,
    onInvalidate: handleRealtimeInvalidate,
    onReconnect: loadSession,
  });

  const handleStateUpdated = useCallback(
    (nextState: RoleGameStateDTO) => {
      applyGameState(nextState);
      emitInvalidation("state_updated", nextState.version);
    },
    [applyGameState, emitInvalidation]
  );

  const syncTimers = useCallback(async () => {
    if (!requestedCode) return;
    try {
      const res = await fetch(
        `/api/games/${encodeURIComponent(requestedCode)}/sync`,
        { method: "POST", cache: "no-store" }
      );
      if (!res.ok) return;
      const payload = (await res.json()) as {
        changed?: boolean;
        state?: RoleGameStateDTO;
      };
      if (payload.state) {
        applyGameState(payload.state);
        if (payload.changed) {
          emitInvalidation("timer_synced", payload.state.version);
        }
      }
    } catch {
      // Transient failure; retry guard will attempt again shortly
    }
  }, [requestedCode, applyGameState, emitInvalidation]);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!requestedCode) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await fetch(
          `/api/participants/me?roomCode=${encodeURIComponent(requestedCode)}`,
          { cache: "no-store" }
        );
        const payload = (await res.json()) as MeResponse;
        if (!active) return;

        if (!payload.authenticated || !payload.session) {
          if (payload.sessionRoomCode) {
            setRedirectRoom(payload.sessionRoomCode);
          }
          setError(
            payload.error ??
              "Join this room from the participant entry page first."
          );
          setSession(null);
          setGameState(null);
          return;
        }

        if (payload.authorizedForRoom === false) {
          setRedirectRoom(payload.sessionRoomCode ?? null);
          setError(payload.error ?? "Access denied for this room.");
          setSession(null);
          setGameState(null);
          return;
        }

        setError(null);
        setRedirectRoom(null);
        setSession(payload.session);
        setDbRoster(payload.roster ?? []);
        setDbSpectators(payload.spectators ?? []);

        const stateRes = await fetch(
          `/api/games/${encodeURIComponent(requestedCode)}/state`,
          { cache: "no-store" }
        );
        const statePayload = (await stateRes.json()) as {
          state?: RoleGameStateDTO;
          error?: string;
        };
        if (!active) return;
        if (stateRes.ok && statePayload.state) {
          applyGameState(statePayload.state);
        } else if (stateRes.status === 401 || stateRes.status === 403) {
          setError(statePayload.error ?? "Access denied for this room.");
          setSession(null);
          setGameState(null);
        }
      } catch {
        if (active) setError("Network error verifying your room session.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [requestedCode, applyGameState]);

  // Play Web Audio SFX on state transitions (clue, reveal, timeout, game over)
  useEffect(() => {
    if (!gameState) return;
    const clueKey = gameState.activeTurn?.clueWord
      ? `${gameState.activeTurn.turnNumber}:${gameState.activeTurn.clueWord}`
      : null;
    const prev = prevSummaryRef.current;
    prevSummaryRef.current = {
      status: gameState.status,
      clue: clueKey,
      logsLen: gameState.logs.length,
    };
    if (!prev) return;

    if (prev.status !== "completed" && gameState.status === "completed") {
      soundEngine.play(
        gameState.completionReason === "assassin_hit" ? "assassin" : "victory"
      );
      return;
    }
    if (clueKey && clueKey !== prev.clue) {
      soundEngine.play("clue");
      return;
    }
    if (gameState.logs.length > prev.logsLen) {
      const latest = gameState.logs[0] as
        | { actionType?: string; message?: string; public_message?: string }
        | undefined;
      if (latest?.actionType === "assassin_hit") {
        soundEngine.play("assassin");
      } else if (
        latest?.actionType === "spymaster_timeout" ||
        latest?.actionType === "operative_timeout" ||
        latest?.actionType === "game_timeout"
      ) {
        soundEngine.play("timeout");
      } else if (
        latest?.public_message?.includes("+5") ||
        latest?.message?.includes("+5")
      ) {
        soundEngine.play("reveal_own");
      } else if (latest?.message?.includes("-3")) {
        soundEngine.play("reveal_opp");
      } else {
        soundEngine.play("reveal_neutral");
      }
    }
  }, [gameState]);

  // Display countdown tick + authoritative /sync when earliest deadline hits 00:00
  useEffect(() => {
    if (!gameState || gameState.status !== "active") return;

    const effective = getEffectiveDeadline(
      gameState.deadlineAt,
      gameState.phaseDeadlineAt,
      gameState.status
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
  }, [gameState, clockOffsetMs, syncTimers]);

  // Adaptive fallback polling (3s when WebSocket drops; 12s safety sync while connected)
  useEffect(() => {
    if (!session) return;
    const isTerminal =
      gameState?.status === "completed" || gameState?.status === "archived";
    if (isTerminal) return;

    const intervalMs = connectionState === "connected" ? 12_000 : 3_000;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadSession();
      }
    }, intervalMs);

    return () => clearInterval(id);
  }, [session, gameState?.status, connectionState, loadSession]);

  // Authoritative DB heartbeat + disconnect beacon
  useEffect(() => {
    if (!session) return;

    const sendHeartbeat = (status: "connected" | "disconnected") => {
      void fetch("/api/participants/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      }).catch(() => {});
    };

    sendHeartbeat("connected");
    const intervalId = setInterval(() => sendHeartbeat("connected"), 20_000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        sendHeartbeat("connected");
        void loadSession();
      }
    };

    const handleOnline = () => {
      sendHeartbeat("connected");
      void loadSession();
    };

    const handlePageHide = () => {
      const blob = new Blob([JSON.stringify({ status: "disconnected" })], {
        type: "application/json",
      });
      navigator.sendBeacon("/api/participants/heartbeat", blob);
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [session, loadSession]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await loadSession();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleLeave() {
    setLeaving(true);
    try {
      await fetch("/api/participants/leave", { method: "POST" });
      emitInvalidation("roster_changed");
      router.push("/");
    } finally {
      setLeaving(false);
    }
  }

  if (loading) {
    return (
      <main className="flex-1 flex items-center justify-center p-6 text-slate-300 font-mono-code text-sm">
        Verifying room session and loading board...
      </main>
    );
  }

  if (error || !session || !gameState) {
    return (
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-slate-900/95 border border-rose-500/40 p-6 text-center space-y-4 shadow-2xl">
          <div className="mx-auto w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-300">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display font-bold text-xl text-white">
            Room Access Blocked
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {error ?? "You do not have an active session for this room."}
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
            {redirectRoom && (
              <Link
                href={`/game/${encodeURIComponent(redirectRoom)}`}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                Go to Room {redirectRoom}
              </Link>
            )}
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Join Page
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const mergedSlots: PublicRosterSlot[] = dbRoster.map((slot) => ({
    ...slot,
    connected:
      presenceRoles.has(slot.role as RestrictedRole) ||
      (slot.role === session.role && connectionState === "connected"),
  }));

  const mergedSpectators: PublicSpectatorEntry[] =
    presenceSpectators.length > 0 ? presenceSpectators : dbSpectators;

  const isSpymaster =
    gameState.viewerRole === "red_spy" || gameState.viewerRole === "blue_spy";
  const isRed =
    gameState.viewerRole === "red_spy" || gameState.viewerRole === "red_op";
  const isBlue =
    gameState.viewerRole === "blue_spy" || gameState.viewerRole === "blue_op";

  function renderRoleView(state: RoleGameStateDTO) {
    switch (state.viewerRole) {
      case "red_spy":
      case "blue_spy":
        return (
          <SpymasterGameView
            state={state}
            clockOffsetMs={clockOffsetMs}
            keycardOpen={keycardOpen}
            onCloseKeycard={() => setKeycardOpen(false)}
            onStateUpdated={handleStateUpdated}
            onRequestRefresh={loadGameState}
          />
        );
      case "spectator":
        return (
          <SpectatorGameView state={state} clockOffsetMs={clockOffsetMs} />
        );
      case "red_op":
      case "blue_op": {
        const operativeState: OperativeViewState = {
          ...state,
          viewerRole: state.viewerRole,
          cards: state.cards,
        };
        return (
          <OperativeGameView
            state={operativeState}
            clockOffsetMs={clockOffsetMs}
            onStateUpdated={handleStateUpdated}
            onRequestRefresh={loadGameState}
          />
        );
      }
    }
  }

  return (
    <div className="flex-1 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 flex items-center justify-center font-display font-bold text-lg text-white">
              ∑
            </div>
            <div>
              <h1 className="font-mono-code font-bold text-sm sm:text-base text-sky-300 leading-none">
                ROOM: {gameState.roomCode}
              </h1>
              <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5">
                {DECK_NAMES[gameState.deckCode]} •{" "}
                <span className="uppercase font-mono-code text-white">
                  {gameState.status}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                isRed
                  ? "bg-red-500/20 border-red-400/50 text-red-100"
                  : isBlue
                    ? "bg-blue-500/20 border-blue-400/50 text-blue-100"
                    : "bg-slate-800 border-slate-600 text-slate-200"
              }`}
            >
              {ROLE_LABELS[gameState.viewerRole]}
              {session.teamName ? ` • ${session.teamName}` : ""}
            </span>

            {isSpymaster && (
              <button
                type="button"
                onClick={() => setKeycardOpen(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 text-xs font-semibold cursor-pointer"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                Keycard
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const next = !muted;
                soundEngine.setMuted(next);
                setMuted(next);
              }}
              aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
              title={muted ? "Unmute sound effects" : "Mute sound effects"}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-sky-300" />
              )}
            </button>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={() => setLogOpen((v) => !v)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <ScrollText className="w-3.5 h-3.5" />
              Log
              <span className="px-1.5 rounded-full bg-sky-500/20 text-sky-300 font-mono-code text-[10px]">
                {gameState.logs.length}
              </span>
            </button>

            <button
              type="button"
              disabled={leaving}
              onClick={handleLeave}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-900 border border-slate-700 hover:border-rose-500/50 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              {leaving ? "..." : "Leave"}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {connectionState === "reconnecting" && (
          <div
            role="status"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-950/75 border border-amber-500/50 text-amber-200 text-xs font-medium"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            Realtime interrupted — keeping your board synced automatically until
            the connection recovers.
          </div>
        )}

        {renderRoleView(gameState)}

        <footer className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-400 font-mono-code pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <strong className="text-emerald-400">+5</strong> Own Tile
            </span>
            <span>
              <strong className="text-slate-300">0</strong> Neutral (Ends Turn)
            </span>
            <span>
              <strong className="text-amber-400">-3</strong> Opponent (Ends Turn)
            </span>
            <span>
              <strong className="text-rose-500">-10</strong> Assassin (Match Ends)
            </span>
          </div>
          <div>Deck: {DECK_NAMES[gameState.deckCode]}</div>
        </footer>

        <LiveRoster
          hostConnected={presenceRoles.has("host")}
          slots={mergedSlots}
          spectators={mergedSpectators}
          viewerRole={gameState.viewerRole}
          connectionState={connectionState}
        />
      </main>

      <ActivityLogDrawer
        open={logOpen}
        logs={gameState.logs}
        onClose={() => setLogOpen(false)}
      />
    </div>
  );
}