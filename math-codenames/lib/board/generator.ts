import { randomInt } from "crypto";
import type { CardCategory, ParticipantRole } from "@/types/game";

export interface DbMathTerm {
  id: string;
  deck_code: string;
  word: string;
  definition: string;
  is_ambiguous: boolean;
}

export interface GeneratedCardPayload {
  term_id: string;
  word: string;
  definition: string;
  category: CardCategory;
  base_position: number;
}

export type RolePermutationsPayload = Record<ParticipantRole, number[]>;

function cryptoShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildDistinctPermutation(existingSignatures: Set<string>): number[] {
  const base = Array.from({ length: 25 }, (_, i) => i);
  for (let attempt = 0; attempt < 25; attempt++) {
    const shuffled = cryptoShuffle(base);
    const sig = shuffled.join(",");
    if (!existingSignatures.has(sig)) {
      existingSignatures.add(sig);
      return shuffled;
    }
  }
  throw new Error("Failed to generate distinct board permutations.");
}

export function generateBoardAndPermutations(terms: DbMathTerm[]): {
  cards: GeneratedCardPayload[];
  permutations: RolePermutationsPayload;
} {
  // Ensure uniqueness by normalized word
  const seenWords = new Set<string>();
  const uniqueTerms: DbMathTerm[] = [];

  for (const term of terms) {
    const norm = term.word.trim().toUpperCase();
    if (!seenWords.has(norm)) {
      seenWords.add(norm);
      uniqueTerms.push({ ...term, word: norm });
    }
  }

  if (uniqueTerms.length < 25) {
    throw new Error(
      `Selected deck contains only ${uniqueTerms.length} unique terms; 25 are required.`
    );
  }

  const selected = cryptoShuffle(uniqueTerms).slice(0, 25);

  // Place Assassin on an ambiguous term whenever the 25-word draw has one
  const ambiguousIndices = selected
    .map((term, idx) => (term.is_ambiguous ? idx : -1))
    .filter((idx) => idx !== -1);

  const assassinIndex =
    ambiguousIndices.length > 0
      ? ambiguousIndices[randomInt(ambiguousIndices.length)]
      : randomInt(25);

  const nonAssassinCategories = cryptoShuffle<CardCategory>([
    ...Array<CardCategory>(9).fill("red"),
    ...Array<CardCategory>(8).fill("blue"),
    ...Array<CardCategory>(7).fill("neutral"),
  ]);

  let cursor = 0;
  const cards: GeneratedCardPayload[] = selected.map((term, basePos) => ({
    term_id: term.id,
    word: term.word,
    definition: term.definition,
    category:
      basePos === assassinIndex ? "assassin" : nonAssassinCategories[cursor++],
    base_position: basePos,
  }));

  const signatures = new Set<string>();
  const permutations: RolePermutationsPayload = {
    red_spy: buildDistinctPermutation(signatures),
    blue_spy: buildDistinctPermutation(signatures),
    red_op: buildDistinctPermutation(signatures),
    blue_op: buildDistinctPermutation(signatures),
    spectator: buildDistinctPermutation(signatures),
  };

  return { cards, permutations };
}