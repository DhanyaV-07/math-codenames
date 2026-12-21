"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, KeyRound, ShieldCheck, Users } from "lucide-react";
import type { ParticipantRole } from "@/types/game";

function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

const ROLE_OPTIONS: Array<{
  value: ParticipantRole;
  label: string;
  hint: string;
}> = [
  {
    value: "red_spy",
    label: "Red Spymaster",
    hint: "Sees answer keycard & submits Red clues",
  },
  {
    value: "red_op",
    label: "Red Operative",
    hint: "Public board & confirms Red guesses",
  },
  {
    value: "blue_spy",
    label: "Blue Spymaster",
    hint: "Sees answer keycard & submits Blue clues",
  },
  {
    value: "blue_op",
    label: "Blue Operative",
    hint: "Public board & confirms Blue guesses",
  },
  {
    value: "spectator",
    label: "Spectator",
    hint: "Read-only live board & activity log",
  },
];

export default function ParticipantJoinForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [roomCode, setRoomCode] = useState(() => {
    const prefill = searchParams.get("room");
    return prefill ? normalizeRoomCode(prefill).slice(0, 12) : "";
  });
  const [teamName, setTeamName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<ParticipantRole>("red_op");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsTeam = role !== "spectator";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanCode = normalizeRoomCode(roomCode).trim();
    if (!cleanCode) {
      setError("Enter a valid room code.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/participants/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode: cleanCode,
          teamName: needsTeam ? teamName.trim() : "",
          displayName: displayName.trim(),
          role,
        }),
      });
      const payload = (await res.json()) as {
        roomCode?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(payload.error ?? "Unable to join room.");
        return;
      }
      router.push(`/game/${encodeURIComponent(payload.roomCode ?? cleanCode)}`);
    } catch {
      setError("Network error while joining room.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl bg-slate-900/95 border border-slate-800 p-5 sm:p-6 space-y-4 shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sky-300">
          <KeyRound className="w-5 h-5" />
          <h2 className="font-display font-bold text-lg text-white">
            Join a Match Room
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-mono-code text-emerald-300">
          <ShieldCheck className="w-3.5 h-3.5" />
          Role-locked
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-mono-code uppercase text-slate-400 mb-1">
            Room Code
          </label>
          <input
            type="text"
            required
            maxLength={12}
            value={roomCode}
            onChange={(e) =>
              setRoomCode(normalizeRoomCode(e.target.value).slice(0, 12))
            }
            placeholder="e.g. MATH101"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono-code uppercase text-sm focus:outline-none focus:border-sky-400"
          />
        </div>

        <div>
          <label className="block text-[11px] font-mono-code uppercase text-slate-400 mb-1">
            Your Display Name
          </label>
          <input
            type="text"
            required
            maxLength={40}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Euler-1"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-sky-400"
          />
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-mono-code uppercase text-slate-400 mb-1.5">
          Role Selection
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ROLE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setRole(opt.value)}
              className={`text-left px-3.5 py-2.5 rounded-xl border transition cursor-pointer ${
                role === opt.value
                  ? "bg-indigo-600/25 border-indigo-400 text-white"
                  : "bg-slate-950/90 border-slate-800 text-slate-300 hover:border-slate-700"
              }`}
            >
              <div className="font-display font-bold text-sm">{opt.label}</div>
              <div className="text-[11px] text-slate-400">{opt.hint}</div>
            </button>
          ))}
        </div>
      </div>

      {needsTeam && (
        <div>
          <label className="block text-[11px] font-mono-code uppercase text-slate-400 mb-1">
            Exact Team Name (must match host roster)
          </label>
          <div className="relative">
            <Users className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
            <input
              type="text"
              required={needsTeam}
              maxLength={60}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="Exact Red or Blue team name"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>
      )}

      {error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-display font-bold text-sm cursor-pointer"
      >
        {submitting ? "Joining Room..." : "Enter Room"}
        <ArrowRight className="w-4 h-4" />
      </button>
    </form>
  );
}