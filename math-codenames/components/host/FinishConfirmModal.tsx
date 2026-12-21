"use client";

import { useState } from "react";
import { AlertTriangle, Flag, X } from "lucide-react";

interface FinishConfirmModalProps {
  open: boolean;
  roomCode: string;
  redTeamName: string;
  blueTeamName: string;
  redScore: number;
  blueScore: number;
  onCancel: () => void;
  onConfirmed: () => void;
}

interface FinishModalBodyProps {
  roomCode: string;
  redTeamName: string;
  blueTeamName: string;
  redScore: number;
  blueScore: number;
  onCancel: () => void;
  onConfirmed: () => void;
}

function FinishModalBody({
  roomCode,
  redTeamName,
  blueTeamName,
  redScore,
  blueScore,
  onCancel,
  onConfirmed,
}: FinishModalBodyProps) {
  const [idempotencyKey] = useState(
    () => `finish:${roomCode}:${crypto.randomUUID()}`
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/games/${encodeURIComponent(roomCode)}/finish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idempotencyKey }),
        }
      );
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(payload.error ?? "Failed to finish and save game.");
        return;
      }
      onConfirmed();
    } catch {
      setError("Network error while saving match result.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="finish-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-amber-500/40 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2 text-amber-300">
            <Flag className="w-5 h-5" />
            <h2
              id="finish-modal-title"
              className="font-display font-bold text-lg text-white"
            >
              Finish &amp; Save Room {roomCode}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl p-3 bg-red-950/60 border border-red-500/30">
              <div className="text-xs font-semibold text-red-200 truncate">
                {redTeamName}
              </div>
              <div className="font-mono-code font-bold text-2xl text-white mt-0.5">
                {redScore}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-blue-950/60 border border-blue-500/30">
              <div className="text-xs font-semibold text-blue-200 truncate">
                {blueTeamName}
              </div>
              <div className="font-mono-code font-bold text-2xl text-white mt-0.5">
                {blueScore}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 p-3 text-xs text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <p>
              This locks the match as <strong>completed</strong> and commits the
              cumulative result to the event leaderboard. Retrying with the same
              key is idempotent.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-950/80 border border-rose-500/50 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Confirm Finish & Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function FinishConfirmModal({
  open,
  roomCode,
  redTeamName,
  blueTeamName,
  redScore,
  blueScore,
  onCancel,
  onConfirmed,
}: FinishConfirmModalProps) {
  if (!open) return null;

  return (
    <FinishModalBody
      key={`${roomCode}:${redScore}:${blueScore}`}
      roomCode={roomCode}
      redTeamName={redTeamName}
      blueTeamName={blueTeamName}
      redScore={redScore}
      blueScore={blueScore}
      onCancel={onCancel}
      onConfirmed={onConfirmed}
    />
  );
}