"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Users, Wifi, WifiOff } from "lucide-react";
import { ROLE_LABELS, type ParticipantRole } from "@/types/game";
import type {
  PublicRosterSlot,
  PublicSpectatorEntry,
} from "@/lib/realtime/channel";

interface LiveRosterProps {
  hostConnected: boolean;
  slots: PublicRosterSlot[];
  spectators: PublicSpectatorEntry[];
  viewerRole?: ParticipantRole;
  connectionState: "connecting" | "connected" | "reconnecting";
}

export default function LiveRoster({
  hostConnected,
  slots,
  spectators,
  viewerRole,
  connectionState,
}: LiveRosterProps) {
  const [specsOpen, setSpecsOpen] = useState(false);

  return (
    <section className="rounded-2xl bg-slate-900/95 border border-slate-800 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
          <Users className="w-4 h-4 text-sky-400" />
          Live Room Roster
        </h2>
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-mono-code font-semibold ${
            connectionState === "connected"
              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
              : "bg-amber-500/15 border-amber-500/40 text-amber-300"
          }`}
        >
          {connectionState === "connected" ? (
            <Wifi className="w-3 h-3" />
          ) : (
            <WifiOff className="w-3 h-3" />
          )}
          {connectionState === "connected"
            ? "Realtime Live"
            : connectionState === "reconnecting"
              ? "Reconnecting..."
              : "Connecting..."}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        {/* Host Slot */}
        <div
          className={`rounded-xl px-3 py-2.5 border text-xs ${
            hostConnected
              ? "bg-indigo-500/15 border-indigo-400/50"
              : "bg-slate-950 border-slate-800"
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="font-semibold text-white">Host</span>
            <span
              className={`w-2 h-2 rounded-full ${
                hostConnected ? "bg-emerald-400 animate-pulse" : "bg-slate-600"
              }`}
              title={hostConnected ? "Connected" : "Away / Not on monitor"}
            />
          </div>
          <div className="text-[11px] font-mono-code text-slate-400 mt-1">
            {hostConnected ? "Connected" : "Standby"}
          </div>
        </div>

        {/* 4 Restricted Player Slots */}
        {slots.map((slot) => {
          const isMe = viewerRole === slot.role;
          const isRed = slot.role === "red_spy" || slot.role === "red_op";
          const accent = slot.connected
            ? isRed
              ? "bg-red-500/15 border-red-400/50"
              : "bg-blue-500/15 border-blue-400/50"
            : slot.claimed
              ? "bg-amber-500/10 border-amber-500/40"
              : "bg-slate-950 border-slate-800";

          return (
            <div
              key={slot.role}
              className={`rounded-xl px-3 py-2.5 border text-xs ${accent} ${
                isMe ? "ring-1 ring-sky-400" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-white truncate">
                  {ROLE_LABELS[slot.role]}
                  {isMe ? " (You)" : ""}
                </span>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    slot.connected
                      ? "bg-emerald-400 animate-pulse"
                      : slot.claimed
                        ? "bg-amber-400"
                        : "bg-slate-600"
                  }`}
                />
              </div>
              <div className="text-[11px] font-mono-code text-slate-300 truncate mt-1">
                {slot.connected
                  ? (slot.displayName ?? slot.teamName)
                  : slot.claimed
                    ? `${slot.displayName ?? slot.teamName} (Offline)`
                    : "Open slot"}
              </div>
            </div>
          );
        })}
      </div>

      {/* Expandable Spectators Strip */}
      <div className="pt-2 border-t border-slate-800">
        <button
          type="button"
          onClick={() => setSpecsOpen((v) => !v)}
          className="flex items-center justify-between w-full text-xs text-slate-300 hover:text-white transition cursor-pointer"
        >
          <span className="font-mono-code">
            Spectators (Read-Only):{" "}
            <strong className="text-sky-300">{spectators.length}</strong>
          </span>
          {spectators.length > 0 &&
            (specsOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            ))}
        </button>

        {specsOpen && spectators.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {spectators.map((spec, idx) => (
              <li
                key={`${spec.displayName}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-200"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    spec.connected ? "bg-emerald-400" : "bg-slate-500"
                  }`}
                />
                {spec.displayName}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}