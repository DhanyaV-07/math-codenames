"use client";

import { X } from "lucide-react";

interface DefinitionModalProps {
  word: string | null;
  definition: string | null;
  onClose: () => void;
}

export default function DefinitionModal({
  word,
  definition,
  onClose,
}: DefinitionModalProps) {
  if (!word || !definition) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="def-modal-title"
      onClick={onClose}
    >
      <div
        className="max-w-md w-full rounded-2xl bg-slate-900 border border-sky-500/40 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] uppercase font-mono-code text-sky-400 tracking-wider">
            Math Term Definition
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close definition"
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <h3
          id="def-modal-title"
          className="font-display font-bold text-2xl text-white mb-2"
        >
          {word}
        </h3>
        <p className="text-sm text-slate-300 leading-relaxed">{definition}</p>
      </div>
    </div>
  );
}