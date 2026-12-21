"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  getHostChannelName,
  REALTIME_EVENT_STATE_CHANGED,
} from "@/lib/realtime/channel";
import { buildLeaderboardCsv } from "@/lib/export/csv";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Archive,
  Download,
  ExternalLink,
  Flag,
  LayoutGrid,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Trophy,
  Users,
} from "lucide-react";
import HostLoginForm from "./HostLoginForm";
import CreateRoomForm from "./CreateRoomForm";
import FinishConfirmModal from "./FinishConfirmModal";
import type { HostDashboardData, HostRoomSummary } from "@/lib/rooms/queries";
import { DECK_NAMES } from "@/lib/board/decks";

type TabKey = "overview" | "create" | "leaderboard";

interface HostProfile {
  userId: string;
  email: string;
  displayName: string;
}

const ROLE_SHORT: Record<string, string> = {
  red_spy: "R-Spy",
  blue_spy: "B-Spy",
  red_op: "R-Op",
  blue_op: "B-Op",
};

function formatCountdown(deadlineIso: string | null, offsetMs: number): string {
  if (!deadlineIso) return "10:00";
  const remainingSec = Math.max(
    0,
    Math.ceil((new Date(deadlineIso).getTime() - (Date.now() + offsetMs)) / 1000)
  );
  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function HostDashboardClient() {
  const [authChecked, setAuthChecked] = useState(false);
  const [host, setHost] = useState<HostProfile | null>(null);
  const [data, setData] = useState<HostDashboardData | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [, setTick] = useState(0);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );
  const [finishTarget, setFinishTarget] = useState<HostRoomSummary | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/rooms", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setHost(null);
        setData(null);
        return;
      }
      const payload = (await res.json()) as HostDashboardData & {
        error?: string;
      };
      if (!res.ok) {
        setBanner({ kind: "err", text: payload.error ?? "Failed to refresh." });
        return;
      }
      setClockOffsetMs(new Date(payload.serverNow).getTime() - Date.now());
      setData(payload);
    } catch {
      setBanner({ kind: "err", text: "Network error loading dashboard." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/host/auth/me", { cache: "no-store" });
        const payload = (await res.json()) as {
          authenticated: boolean;
          host: HostProfile | null;
        };
        if (payload.authenticated && payload.host) {
          setHost(payload.host);
          await loadDashboard();
        }
      } finally {
        setAuthChecked(true);
      }
    })();
  }, [loadDashboard]);

  // Display tick derived solely from server timestamps
  useEffect(() => {
    if (!data?.rooms.some((r) => r.status === "active")) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [data]);

  // Subscribe to host-scoped invalidation pings across all managed rooms
  useEffect(() => {
    if (!host?.userId) return;
    let active = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase.channel(getHostChannelName(host.userId));

    channel
      .on("broadcast", { event: REALTIME_EVENT_STATE_CHANGED }, () => {
        if (!active) return;
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          if (active) void loadDashboard();
        }, 200);
      })
      .subscribe();

    return () => {
      active = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      void supabase.removeChannel(channel);
    };
  }, [host?.userId, loadDashboard]);

  // Safety refresh for active/waiting rooms while the dashboard tab is visible
  useEffect(() => {
    if (!host) return;
    const hasOpenRooms = Boolean(
      data?.rooms.some((r) => r.status === "active" || r.status === "waiting")
    );
    if (!hasOpenRooms) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadDashboard();
      }
    }, 15_000);
    return () => clearInterval(id);
  }, [host, data?.rooms, loadDashboard]);

  async function handleLogout() {
    await fetch("/api/host/auth/logout", { method: "POST" });
    setHost(null);
    setData(null);
    setBanner(null);
  }

  async function handleStartGame(roomCode: string) {
    setBanner(null);
    const res = await fetch(`/api/games/${encodeURIComponent(roomCode)}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idempotencyKey: `start:${roomCode}:${crypto.randomUUID()}` }),
    });
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({ kind: "err", text: payload.error ?? "Failed to start game." });
      return;
    }
    setBanner({
      kind: "ok",
      text: `Room ${roomCode} started! Authoritative 10:00 timer is running.`,
    });
    await loadDashboard();
  }

  async function handleArchiveRoom(roomCode: string) {
    setBanner(null);
    const res = await fetch(`/api/games/${encodeURIComponent(roomCode)}/archive`, {
      method: "POST",
    });
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({ kind: "err", text: payload.error ?? "Failed to archive room." });
      return;
    }
    setBanner({
      kind: "ok",
      text: `Room ${roomCode} archived. That room code is now free to reuse.`,
    });
    await loadDashboard();
  }

  function handleExportLeaderboardCsv() {
    if (!data?.leaderboard.length) return;
    const csv = buildLeaderboardCsv(data.leaderboard);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `math-codenames-leaderboard-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  if (!authChecked) {
    return (
      <main className="flex-1 flex items-center justify-center p-6 text-slate-300 font-mono-code text-sm">
        Checking host session...
      </main>
    );
  }

  if (!host) {
    return (
      <HostLoginForm
        onSuccess={async (profile) => {
          setHost(profile);
          await loadDashboard();
        }}
      />
    );
  }

  const overview = data?.overview ?? {
    activeRooms: 0,
    waitingRooms: 0,
    completedRooms: 0,
    archivedRooms: 0,
    connectedParticipants: 0,
  };

  return (
    <div className="flex-1 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 flex items-center justify-center font-display font-bold text-lg text-white">
              ∑
            </div>
            <div>
              <h1 className="font-display font-bold text-base sm:text-lg text-white leading-none">
                Math Codenames — Host Console
              </h1>
              <p className="text-[11px] font-mono-code text-sky-300 mt-0.5">
                Signed in as {host.displayName} ({host.email})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadDashboard}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5 space-y-5">
        {/* KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-900/90 border border-indigo-500/30 p-4">
            <div className="text-[11px] font-mono-code uppercase text-indigo-300">
              Active / Live Rooms
            </div>
            <div className="font-mono-code font-bold text-2xl text-white mt-1">
              {overview.activeRooms}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {overview.waitingRooms} waiting to start
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-emerald-500/30 p-4">
            <div className="text-[11px] font-mono-code uppercase text-emerald-300">
              Completed Rooms
            </div>
            <div className="font-mono-code font-bold text-2xl text-white mt-1">
              {overview.completedRooms}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {overview.archivedRooms} archived
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-sky-500/30 p-4">
            <div className="text-[11px] font-mono-code uppercase text-sky-300">
              Connected Players
            </div>
            <div className="font-mono-code font-bold text-2xl text-white mt-1">
              {overview.connectedParticipants}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Active sessions
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-amber-500/30 p-4">
            <div className="text-[11px] font-mono-code uppercase text-amber-300">
              Leaderboard Teams
            </div>
            <div className="font-mono-code font-bold text-2xl text-white mt-1">
              {data?.leaderboard.length ?? 0}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Saved event results
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === "overview"
                ? "bg-indigo-600 text-white"
                : "bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            Rooms &amp; Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("create")}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === "create"
                ? "bg-emerald-600 text-white"
                : "bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Plus className="w-4 h-4" />
            Create Room
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("leaderboard")}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === "leaderboard"
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Trophy className="w-4 h-4" />
            Event Leaderboard
          </button>
        </div>

        {banner && (
          <div
            role="status"
            className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium ${
              banner.kind === "ok"
                ? "bg-emerald-950/70 border-emerald-500/40 text-emerald-200"
                : "bg-rose-950/80 border-rose-500/50 text-rose-200"
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* TAB: Rooms & Overview */}
        {activeTab === "overview" && (
          <section className="space-y-3">
            {!data || data.rooms.length === 0 ? (
              <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-10 text-center">
                <p className="font-display font-bold text-lg text-white mb-1">
                  No rooms created yet
                </p>
                <p className="text-xs text-slate-400 mb-4">
                  Click <strong>Create Room</strong> to set up your first Math
                  Codenames session.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("create")}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Create Room
                </button>
              </div>
            ) : (
              data.rooms.map((room) => (
                <article
                  key={room.id}
                  className="rounded-2xl bg-slate-900/95 border border-slate-800 hover:border-indigo-500/40 p-4 sm:p-5 transition"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2 min-w-[260px] flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-code font-bold text-lg text-sky-300 tracking-wider">
                          {room.roomCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono-code font-bold uppercase border ${
                            room.status === "active"
                              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                              : room.status === "waiting"
                                ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                                : room.status === "completed"
                                  ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/40"
                                  : "bg-slate-800 text-slate-400 border-slate-700"
                          }`}
                        >
                          {room.status}
                        </span>
                        <span className="text-[11px] font-mono-code text-slate-400">
                          {DECK_NAMES[room.selectedDeck]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <span className="px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/30 text-red-100 font-display font-bold">
                          {room.redTeamName}{" "}
                          <span className="font-mono-code text-white ml-1">
                            ({room.redScore})
                          </span>
                        </span>
                        <span className="text-slate-500 font-mono-code text-xs">
                          vs
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-blue-950/60 border border-blue-500/30 text-blue-100 font-display font-bold">
                          {room.blueTeamName}{" "}
                          <span className="font-mono-code text-white ml-1">
                            ({room.blueScore})
                          </span>
                        </span>
                        <span className="text-xs font-mono-code text-slate-300">
                          Clock:{" "}
                          <strong className="text-emerald-400">
                            {room.status === "completed" || room.status === "archived"
                              ? "Ended"
                              : formatCountdown(room.deadlineAt, clockOffsetMs)}
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-code">
                        {room.roles.map((slot) => (
                          <span
                            key={slot.role}
                            className={`px-2 py-0.5 rounded border ${
                              slot.connected
                                ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-200 font-bold"
                                : slot.claimed
                                  ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                  : "bg-slate-950 border-slate-700 text-slate-500"
                            }`}
                          >
                            {ROLE_SHORT[slot.role]}:{" "}
                            {slot.connected
                              ? "Live"
                              : slot.claimed
                                ? "Offline"
                                : "Open"}
                          </span>
                        ))}
                        <span className="px-2 py-0.5 rounded border bg-slate-950 border-slate-700 text-slate-300 inline-flex items-center gap-1">
                          <Users className="w-3 h-3" /> {room.spectatorCount} spec
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {room.status === "waiting" && (
                        <button
                          type="button"
                          onClick={() => handleStartGame(room.roomCode)}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Start Game
                        </button>
                      )}
                      <Link
                        href={`/host/rooms/${encodeURIComponent(room.roomCode)}`}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Monitor
                      </Link>
                      {(room.status === "waiting" || room.status === "active") && (
                        <button
                          type="button"
                          onClick={() => setFinishTarget(room)}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-xs font-bold cursor-pointer"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          Finish &amp; Save
                        </button>
                      )}
                      {room.status === "completed" && (
                        <button
                          type="button"
                          onClick={() => handleArchiveRoom(room.roomCode)}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          Archive
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))
            )}
          </section>
        )}

        {/* TAB: Create Room */}
        {activeTab === "create" && (
          <CreateRoomForm
            onCreated={async (code) => {
              setBanner({
                kind: "ok",
                text: `Room ${code} created! Share the code and exact team names with participants.`,
              });
              setActiveTab("overview");
              await loadDashboard();
            }}
          />
        )}

        {/* TAB: Event Leaderboard */}
        {activeTab === "leaderboard" && (
          <section className="rounded-2xl bg-slate-900/95 border border-slate-800 overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-lg text-white">
                  Event-Wide Cumulative Leaderboard
                </h2>
                <p className="text-xs text-slate-400">
                  Formula-injection-safe CSV export for event records.
                </p>
              </div>
              <button
                type="button"
                disabled={!data?.leaderboard.length}
                onClick={handleExportLeaderboardCsv}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono-code text-[11px] uppercase">
                  <th className="py-3 px-4">Rank</th>
                  <th className="py-3 px-4">Team</th>
                  <th className="py-3 px-4">Rooms</th>
                  <th className="py-3 px-4 text-center">W / L / T</th>
                  <th className="py-3 px-4 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {!data || data.leaderboard.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-slate-500 italic"
                    >
                      No completed rooms saved yet.
                    </td>
                  </tr>
                ) : (
                  data.leaderboard.map((row) => (
                    <tr key={row.teamId} className="hover:bg-slate-800/40">
                      <td
                        className={`py-3 px-4 font-mono-code font-bold ${
                          row.rank === 1 ? "text-amber-400" : "text-slate-300"
                        }`}
                      >
                        #{row.rank}
                      </td>
                      <td className="py-3 px-4 font-display font-bold text-white">
                        {row.teamName}
                      </td>
                      <td className="py-3 px-4 font-mono-code text-xs text-sky-300">
                        {row.roomCodes}
                      </td>
                      <td className="py-3 px-4 text-center font-mono-code text-slate-300">
                        {row.wins} / {row.losses} / {row.ties}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-code font-bold text-emerald-400">
                        {row.totalScore}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        )}
      </main>

      <FinishConfirmModal
        open={Boolean(finishTarget)}
        roomCode={finishTarget?.roomCode ?? ""}
        redTeamName={finishTarget?.redTeamName ?? ""}
        blueTeamName={finishTarget?.blueTeamName ?? ""}
        redScore={finishTarget?.redScore ?? 0}
        blueScore={finishTarget?.blueScore ?? 0}
        onCancel={() => setFinishTarget(null)}
        onConfirmed={async () => {
          const code = finishTarget?.roomCode;
          setFinishTarget(null);
          setBanner({
            kind: "ok",
            text: `Room ${code} finished and saved to the event leaderboard.`,
          });
          await loadDashboard();
        }}
      />
    </div>
  );
}