import { describe, expect, it } from "vitest";
import {
  canEndTurn,
  canSubmitClue,
  canSubmitGuess,
  getGuessBudget,
  validateClueInput,
} from "@/lib/game-engine/rules";
import { mapRpcError } from "@/lib/validation/schemas";
import type { RoleGameStateDTO } from "@/types/game";

function makeBase() {
  return {
    roomCode: "GAME06",
    status: "active" as const,
    phase: "waiting_clue" as const,
    deckCode: "dual" as const,
    redTeamName: "Team Euler",
    blueTeamName: "Team Gauss",
    redScore: 0,
    blueScore: 0,
    redRemaining: 9,
    blueRemaining: 8,
    currentTurn: "red" as const,
    startedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 600_000).toISOString(),
    phaseDeadlineAt: new Date(Date.now() + 30_000).toISOString(),
    serverNow: new Date().toISOString(),
    completedAt: null,
    winnerSide: null,
    completionReason: null,
    version: 1,
    activeTurn: {
      turnNumber: 1,
      side: "red" as const,
      clueWord: null,
      clueNumber: null,
      guessesMade: 0,
      bonusGuessUnlocked: false,
      bonusGuessUsed: false,
      phaseDeadlineAt: null,
    },
    roster: [],
    spectatorCount: 0,
    logs: [],
  };
}

describe("Clue validation", () => {
  const board = ["PRIME", "MATRIX", "EULER", "FIELD"];

  it("accepts a single valid alphabetic clue within remaining count", () => {
    const res = validateClueInput({
      clueWord: "  algebra ",
      clueNumber: 2,
      boardWords: board,
      teamRemaining: 9,
    });
    expect(res).toEqual({
      valid: true,
      normalizedWord: "ALGEBRA",
      error: null,
    });
  });

  it("rejects multi-word clues, digits, and board-word matches", () => {
    expect(
      validateClueInput({
        clueWord: "TWO WORDS",
        clueNumber: 1,
        boardWords: board,
        teamRemaining: 9,
      }).valid
    ).toBe(false);

    expect(
      validateClueInput({
        clueWord: "MATH2",
        clueNumber: 1,
        boardWords: board,
        teamRemaining: 9,
      }).valid
    ).toBe(false);

    expect(
      validateClueInput({
        clueWord: "prime",
        clueNumber: 1,
        boardWords: board,
        teamRemaining: 9,
      }).valid
    ).toBe(false);
  });

  it("rejects clue counts below 1 or above remaining tiles", () => {
    expect(
      validateClueInput({
        clueWord: "ALGEBRA",
        clueNumber: 0,
        boardWords: board,
        teamRemaining: 5,
      }).valid
    ).toBe(false);

    expect(
      validateClueInput({
        clueWord: "ALGEBRA",
        clueNumber: 6,
        boardWords: board,
        teamRemaining: 5,
      }).valid
    ).toBe(false);
  });
});

describe("Guess budget & turn/role guards", () => {
  it("tracks regular guesses and bonus guess accurately", () => {
    expect(
      getGuessBudget({
        turnNumber: 1,
        side: "red",
        clueWord: "ALGEBRA",
        clueNumber: 2,
        guessesMade: 1,
        bonusGuessUnlocked: false,
        bonusGuessUsed: false,
        phaseDeadlineAt: null,
      })
    ).toMatchObject({ regularLeft: 1, inBonusPhase: false, canGuessMore: true });

    expect(
      getGuessBudget({
        turnNumber: 1,
        side: "red",
        clueWord: "ALGEBRA",
        clueNumber: 2,
        guessesMade: 2,
        bonusGuessUnlocked: true,
        bonusGuessUsed: false,
        phaseDeadlineAt: null,
      })
    ).toMatchObject({ regularLeft: 0, inBonusPhase: true, canGuessMore: true });

    expect(
      getGuessBudget({
        turnNumber: 1,
        side: "red",
        clueWord: "ALGEBRA",
        clueNumber: 2,
        guessesMade: 3,
        bonusGuessUnlocked: true,
        bonusGuessUsed: true,
        phaseDeadlineAt: null,
      })
    ).toMatchObject({ regularLeft: 0, inBonusPhase: false, canGuessMore: false });
  });

  it("allows only the active team Spymaster to submit clues", () => {
    const redSpy = {
      ...makeBase(),
      viewerRole: "red_spy" as const,
      cards: [],
    } satisfies RoleGameStateDTO;
    const blueSpy = {
      ...makeBase(),
      viewerRole: "blue_spy" as const,
      cards: [],
    } satisfies RoleGameStateDTO;
    const redOp = {
      ...makeBase(),
      viewerRole: "red_op" as const,
      cards: [],
    } satisfies RoleGameStateDTO;

    expect(canSubmitClue(redSpy)).toBe(true);
    expect(canSubmitClue(blueSpy)).toBe(false);
    expect(canSubmitClue(redOp)).toBe(false);
  });

  it("allows End Turn only after at least 1 guess or during bonus phase", () => {
    const baseGuessing = {
      ...makeBase(),
      phase: "guessing" as const,
      viewerRole: "red_op" as const,
      cards: [],
      activeTurn: {
        turnNumber: 1,
        side: "red" as const,
        clueWord: "ALGEBRA",
        clueNumber: 2,
        guessesMade: 0,
        bonusGuessUnlocked: false,
        bonusGuessUsed: false,
        phaseDeadlineAt: null,
      },
    } satisfies RoleGameStateDTO;

    expect(canSubmitGuess(baseGuessing)).toBe(true);
    expect(canEndTurn(baseGuessing)).toBe(false);

    const afterOne = {
      ...baseGuessing,
      activeTurn: { ...baseGuessing.activeTurn, guessesMade: 1 },
    };
    expect(canEndTurn(afterOne)).toBe(true);
  });

  it("maps gameplay RPC errors to expected HTTP status codes", () => {
    expect(mapRpcError("CLUE_MATCHES_BOARD_WORD").status).toBe(400);
    expect(mapRpcError("INVALID_CLUE_NUMBER").status).toBe(400);
    expect(mapRpcError("FORBIDDEN_ROLE").status).toBe(403);
    expect(mapRpcError("CARD_ALREADY_REVEALED").status).toBe(409);
  });
});