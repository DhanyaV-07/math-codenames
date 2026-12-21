"use client";

import { CheckCircle2, SkipForward, X } from "lucide-react";
import { getBoardCoord } from "@/lib/board/coords";
import type { GuessBudget } from "@/lib/game-engine/rules";
import type { PublicCardDTO } from "@/types/game";

interface GuessConfirmBarProps {
  selectedCard: PublicCardDTO | null;
  budget: GuessBudget | null;
  canEndTurn: boolean;
  submitting: boolean;
  error: string | null;
  feedback: { tone: "win" | "neutral" | "opp" | "assassin"; text: string } | null;
  onConfirmGuess: () => void;
  onCancelSelect: () => void;
  onEndTurn: () => void;
}

export default function GuessConfirmBar({
  selectedCard,
  budget,
  canEndTurn,
  submitting,
  error,
  feedback,
  onConfirmGuess,
  onCancelSelect,
  onEndTurn,
}: GuessConfirmBarProps) {
  const feedbackClass =
    feedback?.tone === "win"
      ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-200"
      : feedback?.tone === "assassin"
        ? "bg-rose-950/90 border-rose-500 text-rose-100 font-bold"
        : feedback?.tone === "opp"
          ? "bg-amber-950/80 border-amber-500/50 text-amber-200"
          : "bg-slate-900 border-slate-600 text-slate-200";

  return (
    <div className="space-y-2">
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm ${feedbackClass}`}
        >
          {feedback.text}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="px-3.5 py-2 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs"
        >
          {error}
        </div>
      )}

      {budget && (
        <div
          className={`rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 border-2 flex flex-wrap items-center justify-between gap-2.5 ${
            budget.inBonusPhase
              ? "bg-amber-950/40 border-amber-400/70"
              : selectedCard
                ? "bg-emerald-950/45 border-emerald-400/70"
                : "bg-slate-900/95 border-slate-700"
          }`}
        >
          <div className="text-xs sm:text-sm text-slate-200">
            {selectedCard ? (
              <span>
                Selected:{" "}
                <strong className="font-mono-code text-sky-300">
                  {getBoardCoord(selectedCard.visualPosition)}
                </strong>{" "}
                —{" "}
                <strong className="font-display text-white tracking-wide">
                  {selectedCard.word}
                </strong>
                {budget.inBonusPhase && (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono-code text-[10px] font-bold">
                    BONUS
                  </span>
                )}
              </span>
            ) : budget.inBonusPhase ? (
              <span className="text-amber-200 font-medium">
                Bonus guess unlocked! Select 1 extra tile or skip to end your turn.
              </span>
            ) : (
              <span>
                Tap any unrevealed ivory tile to select it, then confirm your guess.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedCard && (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onCancelSelect}
                  className="flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onConfirmGuess}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-display font-bold shadow cursor-pointer disabled:opacity-55"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? "Revealing..." : `Confirm: ${selectedCard.word}`}
                </button>
              </>
            )}

            <button
              type="button"
              disabled={!canEndTurn || submitting}
              onClick={onEndTurn}
              title={
                canEndTurn
                  ? "End your turn and pass to the opposing team"
                  : "Make at least 1 guess before ending your turn"
              }
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <SkipForward className="w-3.5 h-3.5" />
              {budget.inBonusPhase ? "Skip Bonus" : "End Turn"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}