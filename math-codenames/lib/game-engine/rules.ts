import type { RoleGameStateDTO, TeamSide } from "@/types/game";
import { CLUE_WORD_REGEX, normalizeClueWord } from "@/lib/validation/schemas";

export interface ClueValidationResult {
  valid: boolean;
  normalizedWord: string;
  error: string | null;
}

export interface GuessBudget {
  clueNumber: number;
  guessesMade: number;
  regularLeft: number;
  bonusUnlocked: boolean;
  bonusUsed: boolean;
  inBonusPhase: boolean;
  canGuessMore: boolean;
}

export function getRoleTeamSide(
  role: RoleGameStateDTO["viewerRole"]
): TeamSide | null {
  if (role === "red_spy" || role === "red_op") return "red";
  if (role === "blue_spy" || role === "blue_op") return "blue";
  return null;
}

export function validateClueInput(params: {
  clueWord: string;
  clueNumber: number;
  boardWords: readonly string[];
  teamRemaining: number;
}): ClueValidationResult {
  const normalizedWord = normalizeClueWord(params.clueWord);

  if (!normalizedWord || !CLUE_WORD_REGEX.test(normalizedWord)) {
    return {
      valid: false,
      normalizedWord,
      error:
        "Clue must be a single alphabetic word (1–24 letters, no spaces, numbers, or symbols).",
    };
  }

  const normalizedBoard = new Set(
    params.boardWords.map((w) => w.trim().toUpperCase())
  );
  if (normalizedBoard.has(normalizedWord)) {
    return {
      valid: false,
      normalizedWord,
      error: `"${normalizedWord}" is on the 5×5 board. Choose a different clue word.`,
    };
  }

  const maxAllowed = Math.max(1, params.teamRemaining);
  if (
    !Number.isInteger(params.clueNumber) ||
    params.clueNumber < 1 ||
    params.clueNumber > params.teamRemaining
  ) {
    return {
      valid: false,
      normalizedWord,
      error: `Clue number must be a whole integer between 1 and ${maxAllowed}.`,
    };
  }

  return { valid: true, normalizedWord, error: null };
}

export function getGuessBudget(
  activeTurn: RoleGameStateDTO["activeTurn"]
): GuessBudget | null {
  if (!activeTurn || !activeTurn.clueNumber || activeTurn.clueNumber < 1) {
    return null;
  }

  const clueNumber = activeTurn.clueNumber;
  const guessesMade = activeTurn.guessesMade;
  const regularLeft = Math.max(0, clueNumber - guessesMade);
  const bonusUnlocked = activeTurn.bonusGuessUnlocked;
  const bonusUsed = activeTurn.bonusGuessUsed;
  const inBonusPhase = regularLeft === 0 && bonusUnlocked && !bonusUsed;
  const canGuessMore = regularLeft > 0 || inBonusPhase;

  return {
    clueNumber,
    guessesMade,
    regularLeft,
    bonusUnlocked,
    bonusUsed,
    inBonusPhase,
    canGuessMore,
  };
}

export function canSubmitClue(state: RoleGameStateDTO): boolean {
  if (state.viewerRole !== "red_spy" && state.viewerRole !== "blue_spy") {
    return false;
  }
  const side = getRoleTeamSide(state.viewerRole);
  return (
    state.status === "active" &&
    state.phase === "waiting_clue" &&
    state.currentTurn === side
  );
}

export function canSubmitGuess(state: RoleGameStateDTO): boolean {
  if (state.viewerRole !== "red_op" && state.viewerRole !== "blue_op") {
    return false;
  }
  const side = getRoleTeamSide(state.viewerRole);
  if (
    state.status !== "active" ||
    state.phase !== "guessing" ||
    state.currentTurn !== side
  ) {
    return false;
  }
  const budget = getGuessBudget(state.activeTurn);
  return budget ? budget.canGuessMore : false;
}

export function canEndTurn(state: RoleGameStateDTO): boolean {
  if (!canSubmitGuess(state) || !state.activeTurn) return false;
  return state.activeTurn.guessesMade >= 1 || state.activeTurn.bonusGuessUnlocked;
}

export function formatCompletionReason(reason: string | null): string {
  switch (reason) {
    case "assassin_hit":
      return "Assassin tile revealed";
    case "all_tiles_revealed":
    case "all_red_revealed":
    case "all_blue_revealed":
      return "All team tiles revealed";
    case "timeout":
    case "game_timeout":
      return "10-minute match clock expired";
    case "host_finished":
    case "manual_finish":
      return "Ended & saved by host";
    default:
      return reason ? reason.replace(/_/g, " ") : "Match concluded";
  }
}