"use client";

import { useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { validateClueInput } from "@/lib/game-engine/rules";
import { normalizeClueWord } from "@/lib/validation/schemas";
import type { RoleGameStateDTO, SpymasterCardDTO } from "@/types/game";

interface ClueSubmissionPanelProps {
  roomCode: string;
  turnNumber: number;
  teamName: string;
  teamRemaining: number;
  cards: readonly SpymasterCardDTO[];
  isMyClueTurn: boolean;
  gameStatus: RoleGameStateDTO["status"];
  onStateUpdated: (state: RoleGameStateDTO) => void;
  onRequestRefresh: () => Promise<void>;
}

export default function ClueSubmissionPanel({
  roomCode,
  turnNumber,
  teamName,
  teamRemaining,
  cards,
  isMyClueTurn,
  gameStatus,
  onStateUpdated,
  onRequestRefresh,
}: ClueSubmissionPanelProps) {
  const [clueWord, setClueWord] = useState("");
  const [clueNumber, setClueNumber] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const pendingKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const maxCount = Math.max(1, teamRemaining);
  const clampedCount = Math.min(Math.max(1, clueNumber), maxCount);
  const boardWords = cards.map((c) => c.word);
  const normalizedTyped = normalizeClueWord(clueWord);
  const matchesBoard =
    normalizedTyped.length > 0 &&
    boardWords.some((w) => w.trim().toUpperCase() === normalizedTyped);

  if (gameStatus === "completed" || gameStatus === "archived") {
    return null;
  }

  if (!isMyClueTurn) {
    return (
      <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-4 py-2.5 text-xs text-slate-400 font-mono-code">
        {gameStatus === "waiting"
          ? "Clue submission unlocks once the host starts the match."
          : "Clue panel locked — waiting for your team's next Spymaster turn."}
      </div>
    );
  }

  function getIdempotencyKey(signature: string): string {
    if (pendingKeyRef.current?.signature === signature) {
      return pendingKeyRef.current.key;
    }
    const key = `clue:${roomCode}:${turnNumber}:${crypto.randomUUID()}`;
    pendingKeyRef.current = { signature, key };
    return key;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    setSuccess(null);

    const check = validateClueInput({
      clueWord,
      clueNumber: clampedCount,
      boardWords,
      teamRemaining,
    });

    if (!check.valid) {
      setError(check.error ?? "Invalid clue.");
      return;
    }

    const signature = `${turnNumber}:${check.normalizedWord}:${clampedCount}`;
    const idempotencyKey = getIdempotencyKey(signature);

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/games/${encodeURIComponent(roomCode)}/clue`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clueWord: check.normalizedWord,
            clueNumber: clampedCount,
            idempotencyKey,
          }),
        }
      );

      const payload = (await res.json()) as {
        state?: RoleGameStateDTO;
        error?: string;
      };

      if (!res.ok || !payload.state) {
        setError(payload.error ?? "Could not submit clue.");
        if (res.status === 409) {
          void onRequestRefresh();
        }
        return;
      }

      pendingKeyRef.current = null;
      setClueWord("");
      setClueNumber(1);
      setSuccess(
        `Clue submitted: ${check.normalizedWord} — ${clampedCount}. Passing to Operatives!`
      );
      onStateUpdated(payload.state);
    } catch {
      setError(
        "Network error. Clicking Submit again will safely retry without duplicating."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const countOptions = Array.from({ length: maxCount }, (_, idx) => idx + 1);

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl bg-slate-900/95 border-2 border-amber-400/60 p-3.5 sm:p-4 space-y-3 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-display font-bold text-sm text-amber-200">
          Submit Clue for {teamName}
        </span>
        <span className="text-[11px] font-mono-code text-slate-400">
          1 word (letters only) • 1 to {maxCount}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          required
          maxLength={24}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          value={clueWord}
          onChange={(e) => {
            setClueWord(e.target.value.toUpperCase());
            setError(null);
            setSuccess(null);
          }}
          placeholder="Single clue word (e.g., CALCULUS)"
          className={`flex-1 bg-slate-950 border rounded-xl px-3.5 py-2.5 font-display font-bold tracking-wider uppercase text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
            matchesBoard
              ? "border-rose-500 focus:ring-rose-500"
              : "border-slate-700 focus:ring-amber-400"
          }`}
        />

        <select
          aria-label="Clue count"
          value={clampedCount}
          onChange={(e) => setClueNumber(Number(e.target.value))}
          className="sm:w-24 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 font-mono-code font-bold text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          {countOptions.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>

        <button
          type="submit"
          disabled={submitting || matchesBoard}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-55 text-slate-950 font-display font-bold text-sm shadow transition cursor-pointer"
        >
          <Send className="w-4 h-4" />
          {submitting ? "Sending..." : "Submit Clue"}
        </button>
      </div>

      {matchesBoard && (
        <p className="text-xs text-rose-300 font-medium">
          &ldquo;{normalizedTyped}&rdquo; appears on the board — pick a different word.
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="px-3 py-2 rounded-lg bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs"
        >
          {error}
        </div>
      )}
      {success && (
        <div
          role="status"
          className="px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 text-xs"
        >
          {success}
        </div>
      )}
    </form>
  );
}