"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Info, Skull } from "lucide-react";
import { getBoardCoord } from "@/lib/board/coords";
import type {
  CardCategory,
  PublicCardDTO,
  SpymasterCardDTO,
} from "@/types/game";
import DefinitionModal from "./DefinitionModal";

interface GameBoardGridProps {
  cards: readonly (PublicCardDTO | SpymasterCardDTO)[];
  isSpymasterView: boolean;
  interactive?: boolean;
  selectedVisualPosition?: number | null;
  onSelectTile?: (visualPosition: number) => void;
}

function getFrontClass(category: CardCategory | null, isSpymaster: boolean): string {
  if (!isSpymaster || !category) {
    return "ivory-card border border-slate-300/80";
  }
  switch (category) {
    case "red":
      return "spy-red";
    case "blue":
      return "spy-blue";
    case "neutral":
      return "spy-neutral";
    case "assassin":
      return "spy-assassin";
  }
}

function getBackClass(category: CardCategory | null): string {
  switch (category) {
    case "red":
      return "revealed-red";
    case "blue":
      return "revealed-blue";
    case "assassin":
      return "revealed-assassin";
    default:
      return "revealed-neutral";
  }
}

export default function GameBoardGrid({
  cards,
  isSpymasterView,
  interactive = false,
  selectedVisualPosition = null,
  onSelectTile,
}: GameBoardGridProps) {
  const [defModal, setDefModal] = useState<{
    word: string;
    definition: string;
  } | null>(null);

  return (
    <>
      <div
        className="grid grid-cols-5 gap-1.5 sm:gap-2.5 md:gap-3 w-full"
        role="grid"
        aria-label="5 by 5 Math Codenames board"
      >
        {cards.map((card) => {
          const coord = getBoardCoord(card.visualPosition);
          const spyCategory: CardCategory | null =
            isSpymasterView && "category" in card ? card.category : null;
          const revealedCategory: CardCategory | null =
            "revealedCategory" in card
              ? card.revealedCategory
              : card.revealed && "category" in card
                ? card.category
                : null;

          const canSelect =
            interactive && !card.revealed && typeof onSelectTile === "function";
          const isSelected =
            canSelect && selectedVisualPosition === card.visualPosition;

          const frontClass = getFrontClass(spyCategory, isSpymasterView);
          const backClass = getBackClass(revealedCategory);
          const deltaLabel =
            card.pointDelta === null || card.pointDelta === undefined
              ? null
              : card.pointDelta > 0
                ? `+${card.pointDelta}`
                : `${card.pointDelta}`;

          return (
            <div
              key={card.visualPosition}
              className="h-[72px] sm:h-24 md:h-28 lg:h-[114px] select-none"
              style={{ perspective: "1000px" }}
              role="gridcell"
            >
              <motion.div
                className="relative w-full h-full"
                style={{ transformStyle: "preserve-3d" }}
                animate={{ rotateY: card.revealed ? 180 : 0 }}
                transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
              >
                {/* Unrevealed Front Face */}
                <button
                  type="button"
                  disabled={!canSelect}
                  onClick={() => {
                    if (canSelect && onSelectTile) {
                      onSelectTile(card.visualPosition);
                    }
                  }}
                  aria-pressed={canSelect ? isSelected : undefined}
                  aria-label={`${coord} ${card.word}${
                    spyCategory ? `, ${spyCategory}` : ""
                  }`}
                  className={`absolute inset-0 rounded-lg sm:rounded-xl flex flex-col items-center justify-center p-1 sm:p-2 text-center transition ${frontClass} ${
                    isSelected ? "tile-selected scale-[1.02]" : ""
                  } ${
                    canSelect
                      ? "cursor-pointer hover:-translate-y-0.5 active:translate-y-0"
                      : "cursor-default"
                  }`}
                  style={{
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                  }}
                >
                  <span className="absolute top-0.5 left-1 sm:top-1 sm:left-1.5 text-[8px] sm:text-[10px] font-mono-code font-bold opacity-55">
                    {coord}
                  </span>
                  {isSpymasterView && spyCategory === "assassin" && (
                    <Skull
                      className="absolute top-0.5 right-1 sm:top-1 sm:right-1.5 w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-400"
                      aria-hidden="true"
                    />
                  )}
                  <span className="font-display font-bold text-[9px] sm:text-xs md:text-sm lg:text-[15px] tracking-wide leading-tight break-words w-full px-0.5">
                    {card.word}
                  </span>
                </button>

                {/* Revealed Back Face */}
                <div
                  className={`absolute inset-0 rounded-lg sm:rounded-xl flex flex-col items-center justify-center p-1 sm:p-2 text-center ${backClass}`}
                  style={{
                    transform: "rotateY(180deg)",
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                  }}
                >
                  <span className="absolute top-0.5 left-1 sm:top-1 sm:left-1.5 text-[8px] sm:text-[10px] font-mono-code font-bold opacity-75">
                    {coord}
                  </span>
                  {deltaLabel && (
                    <span className="absolute top-0.5 right-6 sm:top-1 sm:right-7 text-[8px] sm:text-[10px] font-mono-code font-bold px-1 rounded bg-black/35 text-white">
                      {deltaLabel}
                    </span>
                  )}
                  {revealedCategory === "assassin" && (
                    <Skull
                      className="w-4 h-4 sm:w-6 sm:h-6 text-rose-400 mb-0.5"
                      aria-hidden="true"
                    />
                  )}
                  <span className="font-display font-bold text-[9px] sm:text-xs md:text-sm tracking-wide leading-tight break-words w-full px-0.5 opacity-95">
                    {card.word}
                  </span>
                  {card.revealed && card.definition && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDefModal({
                          word: card.word,
                          definition: card.definition as string,
                        });
                      }}
                      title={`View definition of ${card.word}`}
                      aria-label={`View definition of ${card.word}`}
                      className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1 w-5 h-5 rounded-full bg-black/35 hover:bg-black/60 text-white flex items-center justify-center transition cursor-pointer"
                    >
                      <Info className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </motion.div>
            </div>
          );
        })}
      </div>

      <DefinitionModal
        word={defModal?.word ?? null}
        definition={defModal?.definition ?? null}
        onClose={() => setDefModal(null)}
      />
    </>
  );
}