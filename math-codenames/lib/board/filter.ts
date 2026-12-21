import type {
  BaseRoomStateDTO,
  CardCategory,
  ParticipantRole,
  PublicCardDTO,
  RoleGameStateDTO,
  SpymasterCardDTO,
} from "@/types/game";

export interface ServerCardRow {
  id: string;
  word: string;
  definition: string;
  category: CardCategory;
  revealed: boolean;
  point_delta: number | null;
}

export function isSpymasterRole(
  role: ParticipantRole
): role is "red_spy" | "blue_spy" {
  return role === "red_spy" || role === "blue_spy";
}

/**
 * Explicitly constructs a public-safe card object.
 * Unrevealed categories, definitions, point deltas, DB IDs, and base positions are never emitted.
 */
export function toPublicCardDTO(
  card: ServerCardRow,
  visualPosition: number
): PublicCardDTO {
  return {
    visualPosition,
    word: card.word,
    revealed: card.revealed,
    revealedCategory: card.revealed ? card.category : null,
    definition: card.revealed ? card.definition : null,
    pointDelta: card.revealed ? card.point_delta : null,
  };
}

/**
 * Explicitly constructs a Spymaster-scoped card object.
 * Exposes category in this Spymaster's own permutation, keeps definitions hidden until revealed,
 * and omits DB IDs and base positions.
 */
export function toSpymasterCardDTO(
  card: ServerCardRow,
  visualPosition: number
): SpymasterCardDTO {
  return {
    visualPosition,
    word: card.word,
    category: card.category,
    revealed: card.revealed,
    definition: card.revealed ? card.definition : null,
    pointDelta: card.revealed ? card.point_delta : null,
  };
}

export function buildRoleGameStateDTO(params: {
  base: BaseRoomStateDTO;
  viewerRole: ParticipantRole;
  orderedCards: readonly ServerCardRow[];
}): RoleGameStateDTO {
  const { base, viewerRole, orderedCards } = params;

  if (isSpymasterRole(viewerRole)) {
    return {
      ...base,
      viewerRole,
      cards: orderedCards.map((card, visualPosition) =>
        toSpymasterCardDTO(card, visualPosition)
      ),
    };
  }

  return {
    ...base,
    viewerRole,
    cards: orderedCards.map((card, visualPosition) =>
      toPublicCardDTO(card, visualPosition)
    ),
  };
}