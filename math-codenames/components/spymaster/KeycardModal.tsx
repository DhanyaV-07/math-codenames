"use client";

import { Skull, X } from "lucide-react";
import { getBoardCoord } from "@/lib/board/coords";
import { DECK_NAMES } from "@/lib/board/decks";
import type { DeckCode, SpymasterCardDTO } from "@/types/game";

interface KeycardModalProps {
  open: boolean;
  roomCode: string;
  deckCode: DeckCode;
  cards: readonly SpymasterCardDTO[];
  onClose: () => void;
}

export default function KeycardModal({
  open,
  roomCode,
  deckCode,
  cards,
  onClose,
}: KeycardModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keycard-modal-title"
      onClick={onClose}
    >
      <div
        className="max-w-sm w-full rounded-2xl bg-slate-900 border border-slate-700 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2
              id="keycard-modal-title"
              className="font-display font-bold text-lg text-white"
            >
              Spymaster Keycard
            </h2>
            <p className="text-xs font-mono-code text-sky-400">
              {roomCode} • {DECK_NAMES[deckCode]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keycard"
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-5 gap-2 aspect-square bg-slate-950 p-3 rounded-xl border border-slate-800">
          {cards.map((card) => {
            const coord = getBoardCoord(card.visualPosition);
            const colorClass =
              card.category === "red"
                ? "bg-red-600 text-white"
                : card.category === "blue"
                  ? "bg-blue-600 text-white"
                  : card.category === "assassin"
                    ? "bg-zinc-950 border-2 border-red-500 text-rose-400"
                    : "bg-stone-400 text-slate-900";

            return (
              <div
                key={card.visualPosition}
                title={`${coord}: ${card.word}`}
                className={`rounded-lg flex items-center justify-center font-mono-code text-[10px] font-bold ${colorClass} ${
                  card.revealed ? "opacity-35 ring-2 ring-white/40" : ""
                }`}
              >
                {card.category === "assassin" ? (
                  <Skull className="w-4 h-4" aria-label="Assassin" />
                ) : (
                  coord
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex justify-between text-[11px] font-mono-code text-slate-400">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-red-600 inline-block" /> Red (9)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-blue-600 inline-block" /> Blue (8)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-stone-400 inline-block" /> Neut (7)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-zinc-950 border border-red-500 inline-block" /> Skull
          </span>
        </div>

        <p className="mt-2.5 text-[11px] text-slate-400 text-center">
          Unique shuffled layout — tile coordinates differ from other roles.
        </p>
      </div>
    </div>
  );
}