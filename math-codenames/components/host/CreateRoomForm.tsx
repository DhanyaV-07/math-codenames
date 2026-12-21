"use client";

import { useState, type FormEvent } from "react";
import { DECK_NAMES } from "@/lib/board/decks";
import {
  DECK_VALUES,
  ROOM_CODE_REGEX,
  normalizeRoomCode,
  normalizeTeamName,
} from "@/lib/validation/schemas";
import type { DeckCode } from "@/types/game";
import { CheckCircle2, Plus } from "lucide-react";

interface CreateRoomFormProps {
  onCreated: (roomCode: string) => Promise<void> | void;
}

export default function CreateRoomForm({ onCreated }: CreateRoomFormProps) {
  const [roomCode, setRoomCode] = useState("");
  const [redTeamName, setRedTeamName] = useState("");
  const [blueTeamName, setBlueTeamName] = useState("");
  const [selectedDeck, setSelectedDeck] = useState<DeckCode>("random");
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const normCode = normalizeRoomCode(roomCode);
  const normRed = normalizeTeamName(redTeamName);
  const normBlue = normalizeTeamName(blueTeamName);

  function validateLocally(): string | null {
    if (!ROOM_CODE_REGEX.test(normCode)) {
      return "Room code must be 4–12 uppercase letters or digits (no spaces or symbols).";
    }
    if (normRed.length < 2 || normRed.length > 32) {
      return "Red team name must be between 2 and 32 characters.";
    }
    if (normBlue.length < 2 || normBlue.length > 32) {
      return "Blue team name must be between 2 and 32 characters.";
    }
    if (normRed.toLowerCase() === normBlue.toLowerCase()) {
      return "Red and Blue teams must have different names.";
    }
    return null;
  }

  function handleReview(e: FormEvent) {
    e.preventDefault();
    const validationError = validateLocally();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setReviewing(true);
  }

  async function handleConfirmCreate() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode: normCode,
          redTeamName: normRed,
          blueTeamName: normBlue,
          selectedDeck,
        }),
      });

      const payload = (await res.json()) as {
        room?: { room_code: string };
        error?: string;
      };

      if (!res.ok || !payload.room) {
        setError(payload.error ?? "Could not create room.");
        setReviewing(false);
        return;
      }

      setRoomCode("");
      setRedTeamName("");
      setBlueTeamName("");
      setSelectedDeck("random");
      setReviewing(false);
      await onCreated(payload.room.room_code);
    } catch {
      setError("Network error while creating room. Please try again.");
      setReviewing(false);
    } finally {
      setSubmitting(false);
    }
  }

  if (reviewing) {
    return (
      <div className="max-w-xl rounded-2xl bg-slate-900/95 border border-indigo-500/40 p-6 shadow-xl">
        <h2 className="font-display font-bold text-lg text-white mb-1">
          Review Room Details
        </h2>
        <p className="text-xs text-slate-400 mb-5">
          Double-check spelling—team names are globally unique across the event.
        </p>

        <dl className="space-y-3 text-sm mb-6">
          <div className="flex justify-between px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800">
            <dt className="text-slate-400 font-mono-code text-xs uppercase">
              Room Code
            </dt>
            <dd className="font-mono-code font-bold text-sky-300">
              {normCode}
            </dd>
          </div>
          <div className="flex justify-between px-3.5 py-2.5 rounded-xl bg-red-950/40 border border-red-500/30">
            <dt className="text-red-300 font-mono-code text-xs uppercase">
              Red Team (9 tiles)
            </dt>
            <dd className="font-display font-bold text-white">{normRed}</dd>
          </div>
          <div className="flex justify-between px-3.5 py-2.5 rounded-xl bg-blue-950/40 border border-blue-500/30">
            <dt className="text-blue-300 font-mono-code text-xs uppercase">
              Blue Team (8 tiles)
            </dt>
            <dd className="font-display font-bold text-white">{normBlue}</dd>
          </div>
          <div className="flex justify-between px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800">
            <dt className="text-slate-400 font-mono-code text-xs uppercase">
              Deck
            </dt>
            <dd className="text-slate-100 font-medium">
              {DECK_NAMES[selectedDeck]}
            </dd>
          </div>
        </dl>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setReviewing(false)}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Back to Edit
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirmCreate}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? "Creating Room..." : "Confirm & Create Room"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleReview}
      className="max-w-xl rounded-2xl bg-slate-900/95 border border-indigo-500/40 p-6 shadow-xl space-y-4"
    >
      <div>
        <h2 className="font-display font-bold text-lg text-white">
          Create New Game Room
        </h2>
        <p className="text-xs text-slate-400">
          Manually assign a unique room code. The 10-minute timer will only
          start after you click <strong>Start Game</strong>.
        </p>
      </div>

      <div>
        <label
          htmlFor="create-room-code"
          className="block text-[11px] font-mono-code uppercase text-sky-300 mb-1"
        >
          Manual Room Code (4–12 letters/digits) *
        </label>
        <input
          id="create-room-code"
          type="text"
          required
          maxLength={12}
          value={roomCode}
          onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
          placeholder="e.g., MATH101"
          className="w-full bg-slate-950 border border-sky-500/40 rounded-xl px-3.5 py-2.5 font-mono-code font-bold text-sky-300 uppercase tracking-widest placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="create-red-team"
            className="block text-[11px] font-mono-code uppercase text-red-400 mb-1"
          >
            Red Team Name (9 tiles) *
          </label>
          <input
            id="create-red-team"
            type="text"
            required
            maxLength={32}
            value={redTeamName}
            onChange={(e) => setRedTeamName(e.target.value)}
            placeholder="e.g., Team Euler"
            className="w-full bg-slate-950 border border-red-500/40 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>
        <div>
          <label
            htmlFor="create-blue-team"
            className="block text-[11px] font-mono-code uppercase text-blue-400 mb-1"
          >
            Blue Team Name (8 tiles) *
          </label>
          <input
            id="create-blue-team"
            type="text"
            required
            maxLength={32}
            value={blueTeamName}
            onChange={(e) => setBlueTeamName(e.target.value)}
            placeholder="e.g., Team Gauss"
            className="w-full bg-slate-950 border border-blue-500/40 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="create-deck"
          className="block text-[11px] font-mono-code uppercase text-slate-300 mb-1"
        >
          Mathematical Word Deck *
        </label>
        <select
          id="create-deck"
          value={selectedDeck}
          onChange={(e) => setSelectedDeck(e.target.value as DeckCode)}
          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          {DECK_VALUES.map((code) => (
            <option key={code} value={code}>
              {DECK_NAMES[code]}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs font-medium"
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-display font-bold text-sm shadow-lg transition cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        Review Room Details
      </button>
    </form>
  );
}