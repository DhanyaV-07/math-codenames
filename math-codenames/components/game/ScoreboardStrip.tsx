"use client";

import type { ReactNode } from "react";
import { Clock, Lock } from "lucide-react";
import {
  formatCountdown,
  getRemainingSeconds,
  getTimerUrgency,
} from "@/lib/game-engine/timers";
import type { BaseRoomStateDTO } from "@/types/game";

interface ScoreboardStripProps {
  state: BaseRoomStateDTO;
  clockOffsetMs: number;
  centerControls?: ReactNode;
}

export default function ScoreboardStrip({
  state,
  clockOffsetMs,
  centerControls,
}: ScoreboardStripProps) {
  const activeTeamName =
    state.currentTurn === "red" ? state.redTeamName : state.blueTeamName;

  const isRedActive = state.currentTurn === "red" && state.status === "active";
  const isBlueActive = state.currentTurn === "blue" && state.status === "active";

  const isEnded = state.status === "completed" || state.status === "archived";
  const overallSeconds = state.deadlineAt
    ? getRemainingSeconds(state.deadlineAt, clockOffsetMs)
    : 600;
  const overallClock = isEnded ? "ENDED" : formatCountdown(overallSeconds);
  const overallUrgency =
    state.status === "active" && state.deadlineAt
      ? getTimerUrgency(overallSeconds, "overall")
      : "normal";

  const phaseSeconds =
    state.status === "active" && state.phaseDeadlineAt
      ? getRemainingSeconds(state.phaseDeadlineAt, clockOffsetMs)
      : null;
  const phaseClock =
    phaseSeconds !== null ? formatCountdown(phaseSeconds) : null;
  const phaseUrgency =
    phaseSeconds !== null ? getTimerUrgency(phaseSeconds, "phase") : "normal";

  const overallClass =
    overallUrgency === "critical"
      ? "border-rose-500 bg-rose-950/70 text-rose-300 animate-pulse"
      : overallUrgency === "warning"
        ? "border-amber-400 bg-amber-950/60 text-amber-300"
        : "border-slate-700 bg-slate-950 text-emerald-400";

  const phaseClass =
    phaseUrgency === "critical"
      ? "border-rose-500 bg-rose-950/80 text-rose-300 animate-pulse"
      : phaseUrgency === "warning"
        ? "border-amber-400 bg-amber-950/60 text-amber-300"
        : "border-indigo-500/40 bg-slate-950 text-sky-300";

  const activeTurn = state.activeTurn;
  const clueActive = Boolean(activeTurn?.clueWord && activeTurn?.clueNumber);
  const guessesLeft =
    activeTurn && activeTurn.clueNumber
      ? Math.max(0, activeTurn.clueNumber - activeTurn.guessesMade)
      : 0;

  let statusPill = "Waiting for Host to Start";
  let statusPillClass = "bg-slate-800 border-slate-700 text-slate-300";

  if (isEnded) {
    statusPill = "Final Score";
    statusPillClass = "bg-emerald-500/15 border-emerald-400/50 text-emerald-300";
  } else if (state.phase === "waiting_clue") {
    statusPill = "Waiting for Spymaster Clue";
    statusPillClass = "bg-amber-500/15 border-amber-400/50 text-amber-300";
  } else if (state.phase === "guessing" && activeTurn) {
    if (activeTurn.bonusGuessUnlocked && !activeTurn.bonusGuessUsed) {
      statusPill = "BONUS GUESS (1 left)";
      statusPillClass =
        "bg-amber-500/20 border-amber-400/60 text-amber-300 font-bold";
    } else {
      statusPill = `Guesses: ${activeTurn.guessesMade}/${activeTurn.clueNumber ?? 0} (${guessesLeft} left + bonus)`;
      statusPillClass = "bg-sky-500/15 border-sky-400/40 text-sky-300";
    }
  }

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
      {/* Red Team */}
      <div
        className={`lg:col-span-3 rounded-xl p-3 bg-gradient-to-br from-red-950/95 to-slate-900 border-2 flex items-center justify-between gap-2 transition ${
          isRedActive
            ? "border-red-400 ring-2 ring-red-400/60 shadow-lg shadow-red-500/20"
            : "border-red-500/40"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
            <span className="font-display font-bold text-base sm:text-lg text-white truncate">
              {state.redTeamName}
            </span>
          </div>
          <div className="mt-1 text-xs text-red-200/85 font-mono-code">
            Tiles Left:{" "}
            <strong className="text-white text-sm">{state.redRemaining}</strong>
          </div>
        </div>
        <div className="text-right shrink-0 bg-red-950/90 border border-red-500/40 rounded-lg px-3 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-red-300 font-mono-code">
            PTS
          </div>
          <div className="font-mono-code font-bold text-xl sm:text-2xl text-white leading-none tabular-nums">
            {state.redScore}
          </div>
        </div>
      </div>

      {/* Center Turn, Timer & Clue Strip */}
      <div
        className={`lg:col-span-6 rounded-xl p-3 bg-slate-900/95 border-2 flex flex-col justify-between gap-2 ${
          state.currentTurn === "red"
            ? "border-red-500/50"
            : "border-blue-500/50"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span
              className={`w-3 h-3 rounded-full shrink-0 ${
                isEnded
                  ? "bg-emerald-400"
                  : state.currentTurn === "red"
                    ? "bg-red-500 animate-pulse"
                    : "bg-blue-500 animate-pulse"
              }`}
            />
            <span className="font-display font-bold text-sm sm:text-base uppercase tracking-wide text-white truncate">
              {isEnded
                ? state.winnerSide === "tie"
                  ? "Match Tied"
                  : `${state.winnerSide === "red" ? state.redTeamName : state.blueTeamName} Won`
                : state.status === "waiting"
                  ? "Lobby Ready"
                  : `${activeTeamName}'s Turn`}
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono-code text-xs">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold tabular-nums ${overallClass}`}
            >
              <Clock className="w-3 h-3" />
              {overallClock}
            </span>
            {phaseClock && (
              <span
                className={`px-2 py-0.5 rounded-md border font-bold tabular-nums ${phaseClass}`}
              >
                {state.phase === "waiting_clue" ? "SPY" : "OP"}: {phaseClock}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono-code text-[11px] font-semibold ${statusPillClass}`}
          >
            {state.phase === "waiting_clue" && <Lock className="w-3 h-3" />}
            {statusPill}
          </span>

          {clueActive && activeTurn && (
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-lg bg-indigo-500/20 border border-indigo-400/50">
              <span className="text-[10px] uppercase font-mono-code text-indigo-300">
                Clue:
              </span>
              <span className="font-display font-bold text-sm text-white tracking-wider">
                {activeTurn.clueWord} — {activeTurn.clueNumber}
              </span>
            </div>
          )}
        </div>

        {centerControls}
      </div>

      {/* Blue Team */}
      <div
        className={`lg:col-span-3 rounded-xl p-3 bg-gradient-to-br from-blue-950/95 to-slate-900 border-2 flex items-center justify-between gap-2 transition ${
          isBlueActive
            ? "border-blue-400 ring-2 ring-blue-400/60 shadow-lg shadow-blue-500/20"
            : "border-blue-500/40"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0" />
            <span className="font-display font-bold text-base sm:text-lg text-white truncate">
              {state.blueTeamName}
            </span>
          </div>
          <div className="mt-1 text-xs text-blue-200/85 font-mono-code">
            Tiles Left:{" "}
            <strong className="text-white text-sm">{state.blueRemaining}</strong>
          </div>
        </div>
        <div className="text-right shrink-0 bg-blue-950/90 border border-blue-500/40 rounded-lg px-3 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-blue-300 font-mono-code">
            PTS
          </div>
          <div className="font-mono-code font-bold text-xl sm:text-2xl text-white leading-none tabular-nums">
            {state.blueScore}
          </div>
        </div>
      </div>
    </section>
  );
}