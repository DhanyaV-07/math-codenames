import { describe, expect, it } from "vitest";
import { DECKS } from "@/lib/board/decks";
import {
  generateBoardAndPermutations,
  type DbMathTerm,
} from "@/lib/board/generator";
import {
  buildRoleGameStateDTO,
  type ServerCardRow,
} from "@/lib/board/filter";
import type { BaseRoomStateDTO, ParticipantRole } from "@/types/game";

function makeDbTerms(
  deckCode: "dual" | "analysis" | "geometry" | "prob",
  forceNonAmbiguous = false
): DbMathTerm[] {
  return DECKS[deckCode].map((t, idx) => ({
    id: `term-${deckCode}-${idx}`,
    deck_code: deckCode,
    word: t.word,
    definition: t.def,
    is_ambiguous: forceNonAmbiguous ? false : t.ambiguous,
  }));
}

function makeBaseState(): BaseRoomStateDTO {
  return {
    roomCode: "SEC101",
    status: "active",
    phase: "waiting_clue",
    deckCode: "geometry",
    redTeamName: "Team Euler",
    blueTeamName: "Team Gauss",
    redScore: 0,
    blueScore: 0,
    redRemaining: 9,
    blueRemaining: 8,
    currentTurn: "red",
    startedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 600_000).toISOString(),
    phaseDeadlineAt: new Date(Date.now() + 30_000).toISOString(),
    serverNow: new Date().toISOString(),
    completedAt: null,
    winnerSide: null,
    completionReason: null,
    version: 1,
    activeTurn: null,
    roster: [],
    spectatorCount: 0,
    logs: [],
  };
}

describe("Server board generation", () => {
  it("creates 25 unique cards with exact 9/8/7/1 distribution and ambiguous assassin", () => {
    const terms = makeDbTerms("geometry");
    const ambiguousWords = new Set(
      terms.filter((t) => t.is_ambiguous).map((t) => t.word)
    );

    const { cards, permutations } = generateBoardAndPermutations(terms);

    expect(cards).toHaveLength(25);
    expect(new Set(cards.map((c) => c.word)).size).toBe(25);
    expect(cards.filter((c) => c.category === "red")).toHaveLength(9);
    expect(cards.filter((c) => c.category === "blue")).toHaveLength(8);
    expect(cards.filter((c) => c.category === "neutral")).toHaveLength(7);
    expect(cards.filter((c) => c.category === "assassin")).toHaveLength(1);

    const assassin = cards.find((c) => c.category === "assassin");
    expect(assassin).toBeDefined();
    expect(ambiguousWords.has(assassin!.word)).toBe(true);

    const roles: ParticipantRole[] = [
      "red_spy",
      "blue_spy",
      "red_op",
      "blue_op",
      "spectator",
    ];
    const signatures = new Set<string>();

    for (const role of roles) {
      const perm = permutations[role];
      expect(perm).toHaveLength(25);
      expect(new Set(perm).size).toBe(25);
      expect(Math.min(...perm)).toBe(0);
      expect(Math.max(...perm)).toBe(24);
      signatures.add(perm.join(","));
    }

    // Every role gets its own distinct board permutation
    expect(signatures.size).toBe(5);
  });

  it("falls back cleanly when a deck contains zero ambiguous terms", () => {
    const { cards } = generateBoardAndPermutations(makeDbTerms("geometry", true));
    expect(cards.filter((c) => c.category === "assassin")).toHaveLength(1);
  });
});

describe("Role-segregated DTO security", () => {
  it("never exposes hidden categories, definitions, or IDs to Operatives or Spectators", () => {
    const { cards, permutations } = generateBoardAndPermutations(
      makeDbTerms("dual")
    );
    const serverRows: ServerCardRow[] = cards.map((c, idx) => ({
      id: `uuid-${idx}`,
      word: c.word,
      definition: c.definition,
      category: c.category,
      revealed: idx === 0,
      point_delta: idx === 0 ? 5 : null,
    }));

    const base = makeBaseState();

    for (const role of ["red_op", "blue_op", "spectator"] as const) {
      const ordered = permutations[role].map((basePos) => serverRows[basePos]);
      const dto = buildRoleGameStateDTO({
        base,
        viewerRole: role,
        orderedCards: ordered,
      });

      expect(dto.viewerRole).toBe(role);
      if (dto.viewerRole === "red_spy") {
        throw new Error("Expected public DTO, got red_spy.");
      }
      if (dto.viewerRole === "blue_spy") {
        throw new Error("Expected public DTO, got blue_spy.");
      }

      expect(dto.cards).toHaveLength(25);
      dto.cards.forEach((card, idx) => {
        const raw = card as unknown as Record<string, unknown>;
        expect(card.visualPosition).toBe(idx);
        expect("category" in raw).toBe(false);
        expect("id" in raw).toBe(false);
        expect("cardId" in raw).toBe(false);
        expect("basePosition" in raw).toBe(false);

        if (!("revealedCategory" in card)) {
          throw new Error("Expected PublicCardDTO with revealedCategory field.");
        }

        if (!card.revealed) {
          expect(card.revealedCategory).toBeNull();
          expect(card.definition).toBeNull();
          expect(card.pointDelta).toBeNull();
        } else {
          expect(card.revealedCategory).not.toBeNull();
          expect(card.definition).not.toBeNull();
        }
      });
    }
  });

  it("exposes category to Spymasters while hiding IDs, basePosition, and unrevealed definitions", () => {
    const { cards, permutations } = generateBoardAndPermutations(
      makeDbTerms("analysis")
    );
    const serverRows: ServerCardRow[] = cards.map((c, idx) => ({
      id: `uuid-${idx}`,
      word: c.word,
      definition: c.definition,
      category: c.category,
      revealed: idx === 2,
      point_delta: idx === 2 ? -3 : null,
    }));

    const base = makeBaseState();
    const redOrdered = permutations.red_spy.map((p) => serverRows[p]);
    const blueOrdered = permutations.blue_spy.map((p) => serverRows[p]);

    const redDto = buildRoleGameStateDTO({
      base,
      viewerRole: "red_spy",
      orderedCards: redOrdered,
    });
    const blueDto = buildRoleGameStateDTO({
      base,
      viewerRole: "blue_spy",
      orderedCards: blueOrdered,
    });

    expect(redDto.cards.map((c) => c.word).join(",")).not.toBe(
      blueDto.cards.map((c) => c.word).join(",")
    );

    for (const card of redDto.cards) {
      const raw = card as unknown as Record<string, unknown>;
      expect(typeof raw.category).toBe("string");
      expect("id" in raw).toBe(false);
      expect("cardId" in raw).toBe(false);
      expect("basePosition" in raw).toBe(false);
      if (!card.revealed) {
        expect(card.definition).toBeNull();
      } else {
        expect(card.definition).not.toBeNull();
        expect(card.pointDelta).toBe(-3);
      }
    }
  });
});