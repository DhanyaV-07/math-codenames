"use client";

import { useRef, useState } from "react";
import { Lock, Target } from "lucide-react";
import GameBoardGrid from "@/components/game/GameBoardGrid";
import GameOverBanner from "@/components/game/GameOverBanner";
import ScoreboardStrip from "@/components/game/ScoreboardStrip";
import {
  canEndTurn,
  canSubmitGuess,
  getGuessBudget,
} from "@/lib/game-engine/rules";
import GuessConfirmBar from "./GuessConfirmBar";
import type {
  BaseRoomStateDTO,
  PublicCardDTO,
  RoleGameStateDTO,
} from "@/types/game";

export interface OperativeViewState extends BaseRoomStateDTO {
  viewerRole: "red_op" | "blue_op";
  cards: PublicCardDTO[];
}

interface OperativeGameViewProps {
  state: OperativeViewState;
  clockOffsetMs: number;
  onStateUpdated: (state: RoleGameStateDTO) => void;
  onRequestRefresh: () => Promise<void>;
}

type FeedbackState = {
  tone: "win" | "neutral" | "opp" | "assassin";
  text: string;
} | null;

function describeGuessOutcome(
  word: string,
  result: { score_delta?: number; duplicate?: boolean } | undefined
): FeedbackState {
  if (result?.duplicate) {
    return {
      tone: "neutral",
      text: "Request already processed — no duplicate scoring.",
    };
  }
  const delta = result?.score_delta;
  if (delta === 5) {
    return { tone: "win", text: `${word}: +5 PTS — Correct team tile!` };
  }
  if (delta === 0) {
    return {
      tone: "neutral",
      text: `${word}: 0 PTS — Neutral tile. Turn passed to opponent.`,
    };
  }
  if (delta === -3) {
    return {
      tone: "opp",
      text: `${word}: -3 PTS — Opponent's tile! Turn passed.`,
    };
  }
  if (delta === -10) {
    return {
      tone: "assassin",
      text: `${word}: -10 PTS — ASSASSIN HIT! Match ended.`,
    };
  }
  return { tone: "neutral", text: `Revealed ${word}.` };
}

export default function OperativeGameView({
  state,
  clockOffsetMs,
  onStateUpdated,
  onRequestRefresh,
}: OperativeGameViewProps) {
  const [selection, setSelection] = useState<{
    turnKey: string;
    pos: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const pendingKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const mySide = state.viewerRole === "red_op" ? "red" : "blue";
  const myTeamName =
    mySide === "red" ? state.redTeamName : state.blueTeamName;
  const isMyGuessTurn = canSubmitGuess(state as RoleGameStateDTO);
  const allowEndTurn = canEndTurn(state as RoleGameStateDTO);
  const budget = isMyGuessTurn ? getGuessBudget(state.activeTurn) : null;
  const turnNumber = state.activeTurn?.turnNumber ?? 0;
  const turnKey = `${state.status}:${state.currentTurn}:${state.phase}:${turnNumber}`;

  const activePos =
    isMyGuessTurn && selection && selection.turnKey === turnKey
      ? selection.pos
      : null;

  const selectedCard: PublicCardDTO | null =
    activePos !== null
      ? (state.cards.find(
          (c) => c.visualPosition === activePos && !c.revealed
        ) ?? null)
      : null;

  function getIdempotencyKey(signature: string): string {
    if (pendingKeyRef.current?.signature === signature) {
      return pendingKeyRef.current.key;
    }
    const key = `action:${state.roomCode}:${turnNumber}:${crypto.randomUUID()}`;
    pendingKeyRef.current = { signature, key };
    return key;
  }

  async function handleConfirmGuess() {
    if (!selectedCard || submitting || !isMyGuessTurn) return;
    setError(null);
    setFeedback(null);

    const pos = selectedCard.visualPosition;
    const word = selectedCard.word;
    const idempotencyKey = getIdempotencyKey(`guess:${turnNumber}:${pos}`);

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/games/${encodeURIComponent(state.roomCode)}/guess`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visualPosition: pos, idempotencyKey }),
        }
      );

      const payload = (await res.json()) as {
        result?: { score_delta?: number; duplicate?: boolean };
        state?: RoleGameStateDTO;
        error?: string;
      };

      if (!res.ok || !payload.state) {
        setError(payload.error ?? "Unable to submit guess.");
        if (res.status === 409) {
          void onRequestRefresh();
        }
        return;
      }

      pendingKeyRef.current = null;
      setSelection(null);
      setFeedback(describeGuessOutcome(word, payload.result));
      onStateUpdated(payload.state);
    } catch {
      setError(
        "Network error. Retrying Confirm will not double-score this tile."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEndTurn() {
    if (submitting || !allowEndTurn) return;
    setError(null);
    setFeedback(null);

    const idempotencyKey = getIdempotencyKey(`end-turn:${turnNumber}`);

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/games/${encodeURIComponent(state.roomCode)}/end-turn`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idempotencyKey }),
        }
      );

      const payload = (await res.json()) as {
        state?: RoleGameStateDTO;
        error?: string;
      };

      if (!res.ok || !payload.state) {
        setError(payload.error ?? "Unable to end turn.");
        if (res.status === 409) {
          void onRequestRefresh();
        }
        return;
      }

      pendingKeyRef.current = null;
      setSelection(null);
      setFeedback({
        tone: "neutral",
        text: "Turn ended voluntarily — passed to opposing team.",
      });
      onStateUpdated(payload.state);
    } catch {
      setError("Network error while ending turn. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <GameOverBanner state={state} />

      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl border text-xs sm:text-sm ${
          isMyGuessTurn
            ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-100"
            : "bg-slate-900/90 border-slate-700 text-slate-200"
        }`}
      >
        <div className="flex items-center gap-2">
          {isMyGuessTurn ? (
            <Target className="w-4 h-4 shrink-0 text-emerald-300" />
          ) : (
            <Lock className="w-4 h-4 shrink-0 text-amber-300" />
          )}
          <span className="font-display font-bold">
            {state.status === "completed"
              ? `Match Over — Operative View (${myTeamName})`
              : state.status === "waiting"
                ? `Operative View (${myTeamName}) — Waiting for Host to start`
                : isMyGuessTurn
                  ? `Your turn to guess (${myTeamName})`
                  : `Operative View (${myTeamName}) — Board locked until your clue turn`}
          </span>
        </div>
        <span className="font-mono-code text-[11px] text-slate-400">
          Public shuffled layout
        </span>
      </div>

      <ScoreboardStrip state={state} clockOffsetMs={clockOffsetMs} />

      <GuessConfirmBar
        selectedCard={selectedCard}
        budget={budget}
        canEndTurn={allowEndTurn}
        submitting={submitting}
        error={error}
        feedback={feedback}
        onConfirmGuess={handleConfirmGuess}
        onCancelSelect={() => setSelection(null)}
        onEndTurn={handleEndTurn}
      />

      <GameBoardGrid
        cards={state.cards}
        isSpymasterView={false}
        interactive={isMyGuessTurn && !submitting}
        selectedVisualPosition={selectedCard?.visualPosition ?? null}
        onSelectTile={(pos) => {
          setError(null);
          setSelection((prev) =>
            prev && prev.turnKey === turnKey && prev.pos === pos
              ? null
              : { turnKey, pos }
          );
        }}
      />
    </div>
  );
}