"use client";

import { Eye } from "lucide-react";
import GameBoardGrid from "@/components/game/GameBoardGrid";
import GameOverBanner from "@/components/game/GameOverBanner";
import ScoreboardStrip from "@/components/game/ScoreboardStrip";
import { canSubmitClue } from "@/lib/game-engine/rules";
import ClueSubmissionPanel from "./ClueSubmissionPanel";
import KeycardModal from "./KeycardModal";
import type { RoleGameStateDTO } from "@/types/game";

type SpymasterState = Extract<
  RoleGameStateDTO,
  { viewerRole: "red_spy" | "blue_spy" }
>;

interface SpymasterGameViewProps {
  state: SpymasterState;
  clockOffsetMs: number;
  keycardOpen: boolean;
  onCloseKeycard: () => void;
  onStateUpdated: (state: RoleGameStateDTO) => void;
  onRequestRefresh: () => Promise<void>;
}

export default function SpymasterGameView({
  state,
  clockOffsetMs,
  keycardOpen,
  onCloseKeycard,
  onStateUpdated,
  onRequestRefresh,
}: SpymasterGameViewProps) {
  const mySide = state.viewerRole === "red_spy" ? "red" : "blue";
  const myTeamName =
    mySide === "red" ? state.redTeamName : state.blueTeamName;
  const myRemaining =
    mySide === "red" ? state.redRemaining : state.blueRemaining;
  const isMyClueTurn = canSubmitClue(state);

  return (
    <div className="space-y-3">
      <GameOverBanner state={state} />

      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl border text-xs sm:text-sm ${
          isMyClueTurn
            ? "bg-amber-500/20 border-amber-400/70 text-amber-100"
            : "bg-indigo-500/15 border-indigo-400/40 text-indigo-100"
        }`}
      >
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 shrink-0" />
          <span className="font-display font-bold">
            {state.status === "completed"
              ? `Match Over — Spymaster View (${myTeamName})`
              : isMyClueTurn
                ? `Your turn to give a clue for ${myTeamName}`
                : `Spymaster View (${myTeamName}) — Secret Keycard Active`}
          </span>
        </div>
        <span className="font-mono-code text-[11px] px-2 py-0.5 rounded-md bg-slate-900/80 border border-slate-700 text-slate-200">
          Your Tiles Left: <strong>{myRemaining}</strong>
        </span>
      </div>

      <ScoreboardStrip state={state} clockOffsetMs={clockOffsetMs} />

      <ClueSubmissionPanel
        roomCode={state.roomCode}
        turnNumber={state.activeTurn?.turnNumber ?? 0}
        teamName={myTeamName}
        teamRemaining={myRemaining}
        cards={state.cards}
        isMyClueTurn={isMyClueTurn}
        gameStatus={state.status}
        onStateUpdated={onStateUpdated}
        onRequestRefresh={onRequestRefresh}
      />

      <GameBoardGrid
        cards={state.cards}
        isSpymasterView={true}
        interactive={false}
      />

      <KeycardModal
        open={keycardOpen}
        roomCode={state.roomCode}
        deckCode={state.deckCode}
        cards={state.cards}
        onClose={onCloseKeycard}
      />
    </div>
  );
}