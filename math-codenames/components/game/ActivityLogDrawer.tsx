"use client";

import { X } from "lucide-react";
import type { ActivityLogDTO } from "@/types/game";

interface ActivityLogDrawerProps {
  open: boolean;
  logs: ActivityLogDTO[];
  onClose: () => void;
}

function getEntryStyle(actionType: string): string {
  if (actionType === "assassin_hit") {
    return "border-rose-500 bg-rose-950/70 text-rose-100 font-semibold";
  }
  if (actionType === "clue_submitted") {
    return "border-indigo-500/40 bg-indigo-950/40 text-indigo-100";
  }
  if (actionType === "team_won" || actionType === "game_finished_by_host") {
    return "border-emerald-500/40 bg-emerald-950/40 text-emerald-100";
  }
  if (
    actionType === "spymaster_timeout" ||
    actionType === "operative_timeout" ||
    actionType === "game_timeout"
  ) {
    return "border-amber-500/40 bg-amber-950/40 text-amber-100";
  }
  return "border-slate-700 bg-slate-900/80 text-slate-300";
}

export default function ActivityLogDrawer({
  open,
  logs,
  onClose,
}: ActivityLogDrawerProps) {
  return (
    <aside
      aria-label="Live Match Log"
      className={`fixed top-0 right-0 h-full w-80 max-w-[90vw] bg-slate-950/95 backdrop-blur-lg border-l border-slate-800 shadow-2xl z-40 transform transition-transform duration-300 flex flex-col ${
        open ? "translate-x-0" : "translate-x-full pointer-events-none"
      }`}
    >
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        <h2 className="font-display font-bold text-base text-white">
          Live Match Log
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close match log"
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
        {logs.length === 0 ? (
          <p className="text-slate-500 italic text-center py-6">
            No moves recorded yet.
          </p>
        ) : (
          logs.map((entry) => (
            <div
              key={entry.id}
              className={`p-2.5 rounded-lg border ${getEntryStyle(entry.actionType)}`}
            >
              <div className="flex justify-between text-[10px] font-mono-code opacity-65 mb-0.5">
                <span>{entry.actionType}</span>
                <span>{new Date(entry.createdAt).toLocaleTimeString()}</span>
              </div>
              <div>{entry.message}</div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}