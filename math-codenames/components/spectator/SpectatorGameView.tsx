"use client";

import { Eye } from "lucide-react";
import GameBoardGrid from "@/components/game/GameBoardGrid";
import GameOverBanner from "@/components/game/GameOverBanner";
import ScoreboardStrip from "@/components/game/ScoreboardStrip";
import type { RoleGameStateDTO } from "@/types/game";

type PublicViewState = Extract<
  RoleGameStateDTO,
  { viewerRole: "red_op" | "blue_op" | "spectator" }
>;

interface SpectatorGameViewProps {
  state: PublicViewState;
  clockOffsetMs: number;
}

export default function SpectatorGameView({
  state,
  clockOffsetMs,
}: SpectatorGameViewProps) {
  return (
    <div className="space-y-3">
      <GameOverBanner state={state} />

      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-200 text-xs sm:text-sm">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 shrink-0 text-sky-400" />
          <span className="font-display font-bold">
            Spectator Mode — Read-Only View
          </span>
        </div>
        <span className="font-mono-code text-[11px] text-slate-400">
          Hidden card identities are never sent to spectators
        </span>
      </div>

      <ScoreboardStrip state={state} clockOffsetMs={clockOffsetMs} />

      <GameBoardGrid
        cards={state.cards}
        isSpymasterView={false}
        interactive={false}
      />
    </div>
  );
}