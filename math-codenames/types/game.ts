export type DeckCode = "random" | "dual" | "analysis" | "geometry" | "prob";
export type SpecificDeckCode = Exclude<DeckCode, "random">;

export type TeamSide = "red" | "blue";
export type CardCategory = "red" | "blue" | "neutral" | "assassin";

export type ParticipantRole =
  | "red_spy"
  | "blue_spy"
  | "red_op"
  | "blue_op"
  | "spectator";

export type RestrictedRole = Exclude<ParticipantRole, "spectator">;

export type RoomStatus = "waiting" | "active" | "completed" | "archived";
export type GamePhase = "waiting_start" | "waiting_clue" | "guessing" | "completed";
export type TurnStatus = "waiting_clue" | "guessing" | "ended";

export interface MathTermDefinition {
  word: string;
  ambiguous: boolean;
  def: string;
}

/**
 * Public-safe card DTO sent to Operatives, Spectators, and /presentation.
 * Intentionally omits cardId, basePosition, unrevealed category, and unrevealed definition.
 */
export interface PublicCardDTO {
  visualPosition: number;
  word: string;
  revealed: boolean;
  revealedCategory: CardCategory | null;
  definition: string | null;
  pointDelta: number | null;
}

/**
 * Spymaster card DTO sent strictly to an authenticated Spymaster for their own room.
 * Still omits basePosition and unrevealed definition; uses that Spymaster's own permutation.
 */
export interface SpymasterCardDTO {
  visualPosition: number;
  word: string;
  category: CardCategory;
  revealed: boolean;
  definition: string | null;
  pointDelta: number | null;
}

export interface RosterSlotDTO {
  role: RestrictedRole;
  connected: boolean;
  claimed: boolean;
  teamName: string;
}

export interface ActiveTurnDTO {
  turnNumber: number;
  side: TeamSide;
  clueWord: string | null;
  clueNumber: number | null;
  guessesMade: number;
  bonusGuessUnlocked: boolean;
  bonusGuessUsed: boolean;
  phaseDeadlineAt: string | null;
}

export interface ActivityLogDTO {
  id: string;
  actionType: string;
  message: string;
  createdAt: string;
}

export interface BaseRoomStateDTO {
  roomCode: string;
  status: RoomStatus;
  phase: GamePhase;
  deckCode: DeckCode;
  redTeamName: string;
  blueTeamName: string;
  redScore: number;
  blueScore: number;
  redRemaining: number;
  blueRemaining: number;
  currentTurn: TeamSide;
  startedAt: string | null;
  deadlineAt: string | null;
  phaseDeadlineAt: string | null;
  serverNow: string;
  completedAt: string | null;
  winnerSide: TeamSide | "tie" | null;
  completionReason: string | null;
  version: number;
  activeTurn: ActiveTurnDTO | null;
  roster: RosterSlotDTO[];
  spectatorCount: number;
  logs: ActivityLogDTO[];
}

export type RoleGameStateDTO =
  | (BaseRoomStateDTO & {
      viewerRole: "red_op" | "blue_op" | "spectator";
      cards: PublicCardDTO[];
    })
  | (BaseRoomStateDTO & {
      viewerRole: "red_spy" | "blue_spy";
      cards: SpymasterCardDTO[];
    });

export const ROLE_LABELS: Record<ParticipantRole, string> = {
  red_spy: "Red Spymaster",
  blue_spy: "Blue Spymaster",
  red_op: "Red Operative",
  blue_op: "Blue Operative",
  spectator: "Spectator",
};

export const BOARD_DISTRIBUTION = {
  red: 9,
  blue: 8,
  neutral: 7,
  assassin: 1,
  total: 25,
} as const;

export const SCORING_RULES = {
  own: 5,
  neutral: 0,
  opponent: -3,
  assassin: -10,
} as const;

export const TIMER_SECONDS = {
  game: 600,
  spymaster: 30,
  operative: 20,
} as const;