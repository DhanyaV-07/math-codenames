import { describe, expect, it } from "vitest";
import { ALL_TERMS, DECKS, getDeckTerms } from "@/lib/board/decks";
import type { DeckCode } from "@/types/game";

describe("Math Codenames word decks", () => {
  it("contains exactly 4 decks of 25 terms (100 unique total)", () => {
    expect(DECKS.dual).toHaveLength(25);
    expect(DECKS.analysis).toHaveLength(25);
    expect(DECKS.geometry).toHaveLength(25);
    expect(DECKS.prob).toHaveLength(25);
    expect(ALL_TERMS).toHaveLength(100);

    const normalised = ALL_TERMS.map((t) => t.word.trim().toUpperCase());
    expect(new Set(normalised).size).toBe(100);
  });

  it("ensures every term has a non-empty word and definition", () => {
    for (const term of ALL_TERMS) {
      expect(term.word.trim().length).toBeGreaterThan(0);
      expect(term.def.trim().length).toBeGreaterThan(10);
      expect(typeof term.ambiguous).toBe("boolean");
    }
  });

  it("preserves exact ambiguous counts per deck", () => {
    expect(DECKS.dual.filter((t) => t.ambiguous)).toHaveLength(25);
    expect(DECKS.analysis.filter((t) => t.ambiguous)).toHaveLength(12);
    expect(DECKS.geometry.filter((t) => t.ambiguous)).toHaveLength(9);
    expect(DECKS.prob.filter((t) => t.ambiguous)).toHaveLength(10);
  });

  it("throws on invalid deck codes instead of falling back silently", () => {
    expect(() => getDeckTerms("nonexistent" as DeckCode)).toThrowError(
      /Invalid deck code/
    );
  });
});