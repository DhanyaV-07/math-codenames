"use client";

import { useMemo } from "react";
import { Skull, Trophy } from "lucide-react";
import { formatCompletionReason } from "@/lib/game-engine/rules";
import type { BaseRoomStateDTO } from "@/types/game";

interface GameOverBannerProps {
  state: BaseRoomStateDTO;
}

const CONFETTI_COLORS = [
  "bg-amber-400",
  "bg-emerald-400",
  "bg-sky-400",
  "bg-rose-400",
  "bg-indigo-400",
];

export default function GameOverBanner({ state }: GameOverBannerProps) {
  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        leftPct: ((i * 19 + 7) % 96) + 2,
        delaySec: (i % 6) * 0.14,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      })),
    []
  );

  if (state.status !== "completed" && state.status !== "archived") {
    return null;
  }

  const isAssassin = state.completionReason === "assassin_hit";
  const winnerLabel =
    state.winnerSide === "red"
      ? `${state.redTeamName} Wins!`
      : state.winnerSide === "blue"
        ? `${state.blueTeamName} Wins!`
        : "Match Ended in a Tie!";

  const accentClass = isAssassin
    ? "from-rose-950/95 via-slate-900 to-slate-950 border-rose-500/60"
    : state.winnerSide === "red"
      ? "from-red-950/95 via-slate-900 to-slate-950 border-red-400/60"
      : state.winnerSide === "blue"
        ? "from-blue-950/95 via-slate-900 to-slate-950 border-blue-400/60"
        : "from-emerald-950/90 via-slate-900 to-slate-950 border-emerald-400/60";

  return (
    <section
      role="status"
      aria-live="polite"
      className={`relative overflow-hidden rounded-2xl p-4 sm:p-5 bg-gradient-to-r border-2 shadow-xl flex flex-wrap items-center justify-between gap-4 ${accentClass}`}
    >
      {!isAssassin && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {particles.map((p) => (
            <span
              key={p.id}
              className={`absolute -top-2 w-2 h-2 rounded-sm opacity-75 animate-bounce ${p.color}`}
              style={{
                left: `${p.leftPct}%`,
                animationDelay: `${p.delaySec}s`,
                animationDuration: "1.6s",
              }}
            />
          ))}
        </div>
      )}

      <div className="relative flex items-center gap-3">
        <div
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
            isAssassin
              ? "bg-rose-500/20 text-rose-400 border border-rose-500/40"
              : "bg-amber-500/20 text-amber-300 border border-amber-400/40"
          }`}
        >
          {isAssassin ? (
            <Skull className="w-6 h-6" />
          ) : (
            <Trophy className="w-6 h-6" />
          )}
        </div>
        <div>
          <div className="text-[10px] font-mono-code uppercase tracking-wider text-slate-300">
            Final Result • {formatCompletionReason(state.completionReason)}
          </div>
          <h2 className="font-display font-bold text-xl sm:text-2xl text-white">
            {winnerLabel}
          </h2>
        </div>
      </div>

      <div className="relative flex items-center gap-3 font-mono-code text-sm">
        <div className="px-3 py-1.5 rounded-xl bg-red-950/80 border border-red-500/40 text-center">
          <div className="text-[10px] text-red-300 truncate max-w-[110px]">
            {state.redTeamName}
          </div>
          <div className="font-bold text-lg text-white">{state.redScore}</div>
        </div>
        <span className="text-slate-500 text-xs">vs</span>
        <div className="px-3 py-1.5 rounded-xl bg-blue-950/80 border border-blue-500/40 text-center">
          <div className="text-[10px] text-blue-300 truncate max-w-[110px]">
            {state.blueTeamName}
          </div>
          <div className="font-bold text-lg text-white">{state.blueScore}</div>
        </div>
      </div>
    </section>
  );
}