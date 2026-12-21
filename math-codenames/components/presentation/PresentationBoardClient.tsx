"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MonitorPlay, RefreshCw, Trophy, Users } from "lucide-react";
import { DECK_NAMES } from "@/lib/board/decks";
import {
  formatCountdown,
  getRemainingSeconds,
  getTimerUrgency,
} from "@/lib/game-engine/timers";
import type { PresentationSnapshot } from "@/lib/rooms/presentation";

export default function PresentationBoardClient() {
  const searchParams = useSearchParams();
  const spotlightCode = (searchParams.get("room") ?? "").trim().toUpperCase();

  const [snapshot, setSnapshot] = useState<PresentationSnapshot | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSnapshot = useCallback(async () => {
    const qs = spotlightCode ? `?room=${encodeURIComponent(spotlightCode)}` : "";
    const res = await fetch(`/api/presentation${qs}`, { cache: "no-store" });
    const payload = (await res.json()) as PresentationSnapshot & {
      error?: string;
    };
    if (!res.ok) {
      return { ok: false as const, error: payload.error ?? "Failed to load stage display." };
    }
    return { ok: true as const, payload };
  }, [spotlightCode]);

  const loadSnapshot = useCallback(async () => {
    try {
      const result = await fetchSnapshot();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setClockOffsetMs(new Date(result.payload.serverNow).getTime() - Date.now());
      setSnapshot(result.payload);
    } catch {
      setError("Network error updating stage display.");
    } finally {
      setLoading(false);
    }
  }, [fetchSnapshot]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await fetchSnapshot();
        if (!active) return;
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setError(null);
        setClockOffsetMs(
          new Date(result.payload.serverNow).getTime() - Date.now()
        );
        setSnapshot(result.payload);
      } catch {
        if (active) setError("Network error updating stage display.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchSnapshot]);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadSnapshot();
      }
    }, 10_000);
    return () => clearInterval(id);
  }, [loadSnapshot]);

  const rooms = snapshot?.rooms ?? [];
  const leaderboard = snapshot?.leaderboard ?? [];

  return (
    <div className="flex-1 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 flex items-center justify-center font-display font-bold text-xl text-white">
              ∑
            </div>
            <div>
              <h1 className="font-display font-bold text-lg sm:text-xl text-white tracking-tight flex items-center gap-2">
                <MonitorPlay className="w-5 h-5 text-sky-400" />
                MATH CODENAMES • STAGE DISPLAY
              </h1>
              <p className="text-[11px] font-mono-code text-slate-400">
                {spotlightCode
                  ? `Spotlight Room: ${spotlightCode}`
                  : "All Active, Lobby & Completed Rooms"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadSnapshot()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Stage
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-5 py-6 space-y-8">
        {error && (
          <div className="px-4 py-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-sm">
            {error}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="font-display font-bold text-base uppercase tracking-wider text-sky-300">
            Live Arenas ({rooms.length})
          </h2>

          {loading && rooms.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-10 text-center text-slate-400 font-mono-code text-sm">
              Loading stage arenas...
            </div>
          ) : rooms.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-10 text-center text-slate-400 text-sm">
              No rooms are currently open for display.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {rooms.map((room) => {
                const isEnded = room.status === "completed";
                const sec = room.deadlineAt
                  ? getRemainingSeconds(room.deadlineAt, clockOffsetMs)
                  : 600;
                const urgency =
                  room.status === "active" && room.deadlineAt
                    ? getTimerUrgency(sec, "overall")
                    : "normal";

                return (
                  <article
                    key={room.roomCode}
                    className={`rounded-2xl bg-slate-900/95 border-2 p-5 space-y-4 shadow-xl ${
                      room.status === "active"
                        ? "border-indigo-500/60"
                        : isEnded
                          ? "border-emerald-500/40"
                          : "border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-code font-bold text-xl text-sky-300">
                          {room.roomCode}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-code font-bold uppercase bg-slate-800 text-slate-200">
                          {room.status}
                        </span>
                      </div>
                      <span
                        className={`font-mono-code font-bold text-base tabular-nums ${
                          isEnded
                            ? "text-emerald-400"
                            : urgency === "critical"
                              ? "text-rose-400 animate-pulse"
                              : urgency === "warning"
                                ? "text-amber-300"
                                : "text-emerald-400"
                        }`}
                      >
                        {isEnded ? "FINAL" : formatCountdown(sec)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl p-3 bg-red-950/75 border border-red-500/40">
                        <div className="text-[11px] font-mono-code text-red-300 truncate">
                          {room.redTeamName}
                        </div>
                        <div className="font-mono-code font-bold text-3xl text-white mt-0.5">
                          {room.redScore}
                        </div>
                        <div className="text-[10px] font-mono-code text-red-200/80">
                          {room.redRemaining} tiles left
                        </div>
                      </div>
                      <div className="rounded-xl p-3 bg-blue-950/75 border border-blue-500/40">
                        <div className="text-[11px] font-mono-code text-blue-300 truncate">
                          {room.blueTeamName}
                        </div>
                        <div className="font-mono-code font-bold text-3xl text-white mt-0.5">
                          {room.blueScore}
                        </div>
                        <div className="text-[10px] font-mono-code text-blue-200/80">
                          {room.blueRemaining} tiles left
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono-code text-slate-400 border-t border-slate-800 pt-2.5">
                      <span>{DECK_NAMES[room.selectedDeck]}</span>
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <Users className="w-3.5 h-3.5 text-sky-400" />
                        {room.connectedPlayers} live • {room.spectatorCount} spec
                      </span>
                    </div>

                    {room.recentHeadline && (
                      <p className="text-xs text-slate-300 bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 truncate">
                        {room.recentHeadline}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-slate-900/95 border border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h2 className="font-display font-bold text-lg text-white">
              Event Standings
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono-code text-xs uppercase">
                  <th className="py-3 px-5">Rank</th>
                  <th className="py-3 px-5">Team</th>
                  <th className="py-3 px-5 text-center">W / L / T</th>
                  <th className="py-3 px-5 text-right">Total Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {leaderboard.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 text-center text-slate-500 italic"
                    >
                      Completed matches will appear here automatically.
                    </td>
                  </tr>
                ) : (
                  leaderboard.map((row) => (
                    <tr key={row.teamId}>
                      <td
                        className={`py-3.5 px-5 font-mono-code font-bold ${
                          row.rank === 1 ? "text-amber-400" : "text-slate-300"
                        }`}
                      >
                        #{row.rank}
                      </td>
                      <td className="py-3.5 px-5 font-display font-bold text-white">
                        {row.teamName}
                      </td>
                      <td className="py-3.5 px-5 text-center font-mono-code text-slate-300">
                        {row.wins} / {row.losses} / {row.ties}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-code font-bold text-emerald-400 text-base">
                        {row.totalScore}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}