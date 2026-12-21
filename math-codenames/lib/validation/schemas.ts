import { z } from "zod";
import type { DeckCode, ParticipantRole } from "@/types/game";

export const ROOM_CODE_REGEX = /^[A-Z0-9]{4,12}$/;
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CLUE_WORD_REGEX = /^[A-Z]{1,24}$/;
export const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9:_-]{8,120}$/;

export const DECK_VALUES = [
  "random",
  "dual",
  "analysis",
  "geometry",
  "prob",
] as const satisfies readonly DeckCode[];

export const PARTICIPANT_ROLE_VALUES = [
  "red_spy",
  "red_op",
  "blue_spy",
  "blue_op",
  "spectator",
] as const satisfies readonly ParticipantRole[];

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizeTeamName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function normalizeClueWord(raw: string): string {
  return raw.trim().toUpperCase();
}

export const hostLoginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .min(3, "Email is required.")
      .max(254, "Email is too long.")
      .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address."),
    password: z
      .string()
      .min(1, "Password is required.")
      .max(200, "Password is too long."),
  })
  .strict();

export const roomCodeParamSchema = z
  .string()
  .transform(normalizeRoomCode)
  .refine(
    (val) => ROOM_CODE_REGEX.test(val),
    "Room code must be 4–12 uppercase letters or digits (no spaces or symbols)."
  );

export const teamNameSchema = z
  .string()
  .transform(normalizeTeamName)
  .refine(
    (val) => val.length >= 2 && val.length <= 32,
    "Team name must be between 2 and 32 characters."
  )
  .refine(
    (val) => !/[\u0000-\u001f\u007f]/.test(val),
    "Team name contains invalid control characters."
  );

export const createRoomSchema = z
  .object({
    roomCode: roomCodeParamSchema,
    redTeamName: teamNameSchema,
    blueTeamName: teamNameSchema,
    selectedDeck: z.enum(DECK_VALUES, {
      message: "Please choose a valid mathematical deck.",
    }),
  })
  .strict()
  .refine(
    (data) =>
      data.redTeamName.toLowerCase() !== data.blueTeamName.toLowerCase(),
    {
      path: ["blueTeamName"],
      message: "Red and Blue teams must have different names.",
    }
  );

export const participantJoinSchema = z
  .object({
    roomCode: roomCodeParamSchema,
    role: z.enum(PARTICIPANT_ROLE_VALUES, {
      message: "Please select a valid role.",
    }),
    teamName: z
      .string()
      .max(64, "Team name is too long.")
      .transform(normalizeTeamName)
      .optional()
      .default(""),
    displayName: z
      .string()
      .max(64, "Display name is too long.")
      .transform(normalizeTeamName)
      .optional()
      .default(""),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.role !== "spectator") {
      if (data.teamName.length < 2 || data.teamName.length > 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["teamName"],
          message: "Enter your exact team name (2–32 characters).",
        });
      }
      if (/[\u0000-\u001f\u007f]/.test(data.teamName)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["teamName"],
          message: "Team name contains invalid control characters.",
        });
      }
    }
    if (data.displayName.length > 40) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["displayName"],
        message: "Display name must be 40 characters or fewer.",
      });
    }
    if (data.displayName && /[\u0000-\u001f\u007f]/.test(data.displayName)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["displayName"],
        message: "Display name contains invalid control characters.",
      });
    }
  });

export const heartbeatSchema = z
  .object({
    status: z.enum(["connected", "disconnected"]).default("connected"),
  })
  .strict();

export const optionalIdempotencySchema = z
  .object({
    idempotencyKey: z
      .string()
      .trim()
      .regex(IDEMPOTENCY_KEY_REGEX, "Invalid idempotency key.")
      .optional(),
  })
  .strict();

export const submitClueSchema = z
  .object({
    clueWord: z
      .string()
      .transform(normalizeClueWord)
      .refine(
        (val) => CLUE_WORD_REGEX.test(val),
        "Clue must be a single alphabetic word (1–24 letters, no spaces, numbers, or symbols)."
      ),
    clueNumber: z
      .number()
      .int("Clue number must be a whole integer.")
      .min(1, "Clue number must be at least 1.")
      .max(9, "Clue number cannot exceed 9."),
    idempotencyKey: z
      .string()
      .trim()
      .regex(IDEMPOTENCY_KEY_REGEX, "Invalid idempotency key."),
  })
  .strict();

export const submitGuessSchema = z
  .object({
    visualPosition: z
      .number()
      .int("Tile coordinate must be an integer.")
      .min(0, "Tile coordinate out of range.")
      .max(24, "Tile coordinate out of range."),
    idempotencyKey: z
      .string()
      .trim()
      .regex(IDEMPOTENCY_KEY_REGEX, "Invalid idempotency key."),
  })
  .strict();

export const endTurnSchema = z
  .object({
    idempotencyKey: z
      .string()
      .trim()
      .regex(IDEMPOTENCY_KEY_REGEX, "Invalid idempotency key."),
  })
  .strict();

export function mapRpcError(errorMessage: string | undefined): {
  status: number;
  message: string;
} {
  const msg = errorMessage ?? "";

  if (msg.includes("FORBIDDEN_HOST")) {
    return {
      status: 403,
      message: "You are not authorized to perform this host action.",
    };
  }
  if (msg.includes("FORBIDDEN_ROLE") || msg.includes("NOT_YOUR_TURN")) {
    return {
      status: 403,
      message: "It is not your role's turn to perform this action.",
    };
  }
  if (msg.includes("ROOM_CODE_TAKEN")) {
    return {
      status: 409,
      message:
        "That room code is already assigned to an existing room. Pick another code or archive the completed room first.",
    };
  }
  if (msg.includes("RED_TEAM_NAME_TAKEN")) {
    return {
      status: 409,
      message:
        "The Red team name is already registered in the event (comparison is case-insensitive).",
    };
  }
  if (msg.includes("BLUE_TEAM_NAME_TAKEN")) {
    return {
      status: 409,
      message:
        "The Blue team name is already registered in the event (comparison is case-insensitive).",
    };
  }
  if (msg.includes("DUPLICATE_TEAM_NAME_IN_ROOM")) {
    return {
      status: 400,
      message: "Red and Blue teams must have different names.",
    };
  }
  if (msg.includes("INVALID_ROOM_CODE")) {
    return {
      status: 400,
      message: "Room code must be 4–12 letters or digits (no spaces or symbols).",
    };
  }
  if (msg.includes("INVALID_TEAM_NAME")) {
    return {
      status: 400,
      message: "Team names must be between 2 and 32 characters.",
    };
  }
  if (msg.includes("INVALID_DECK")) {
    return { status: 400, message: "Selected deck is invalid." };
  }
  if (msg.includes("ROOM_NOT_FOUND")) {
    return { status: 404, message: "Room not found." };
  }
  if (msg.includes("ROOM_NOT_AVAILABLE")) {
    return {
      status: 404,
      message:
        "Room is not available for joining. Verify the room code with your host (completed or closed rooms cannot be joined).",
    };
  }
  if (msg.includes("INVALID_ROLE")) {
    return { status: 400, message: "Selected role is invalid." };
  }
  if (msg.includes("TEAM_NAME_REQUIRED")) {
    return {
      status: 400,
      message: "Please enter your exact team name for this role.",
    };
  }
  if (msg.includes("TEAM_MISMATCH")) {
    return {
      status: 403,
      message:
        "That team name does not match the selected side in this room. Check your spelling and chosen role.",
    };
  }
  if (msg.includes("ROLE_ALREADY_TAKEN")) {
    return {
      status: 409,
      message:
        "That role is already occupied in this room. Ask your host to release the slot if a player disconnected permanently.",
    };
  }
  if (msg.includes("GAME_ALREADY_STARTED")) {
    return { status: 409, message: "This game has already been started." };
  }
  if (msg.includes("GAME_NOT_ACTIVE") || msg.includes("GAME_ALREADY_COMPLETED")) {
    return { status: 409, message: "This game is not currently active." };
  }
  if (msg.includes("INVALID_PHASE") || msg.includes("NO_ACTIVE_TURN")) {
    return {
      status: 409,
      message:
        "The turn phase has already changed. Board state has been refreshed.",
    };
  }
  if (msg.includes("INVALID_CLUE_WORD")) {
    return {
      status: 400,
      message:
        "Clue must be a single alphabetic word with no spaces, digits, or symbols.",
    };
  }
  if (msg.includes("INVALID_CLUE_NUMBER")) {
    return {
      status: 400,
      message:
        "Clue number must be an integer between 1 and your team's remaining tiles.",
    };
  }
  if (msg.includes("CLUE_MATCHES_BOARD_WORD")) {
    return {
      status: 400,
      message:
        "Your clue cannot match any word currently on the 5×5 board.",
    };
  }
  if (msg.includes("CARD_ALREADY_REVEALED")) {
    return {
      status: 409,
      message: "That tile has already been revealed.",
    };
  }
  if (
    msg.includes("INVALID_VISUAL_POSITION") ||
    msg.includes("INVALID_POSITION")
  ) {
    return { status: 400, message: "Selected tile coordinate is invalid." };
  }
  if (
    msg.includes("GUESS_LIMIT_REACHED") ||
    msg.includes("BONUS_GUESS_NOT_AVAILABLE")
  ) {
    return {
      status: 409,
      message: "No guesses remain for this turn.",
    };
  }
  if (msg.includes("ROOM_NOT_COMPLETED")) {
    return { status: 409, message: "Only completed rooms can be archived." };
  }
  if (msg.includes("SESSION_NOT_FOUND")) {
    return {
      status: 404,
      message: "Active participant session not found.",
    };
  }

  return {
    status: 500,
    message: "Unable to complete request. Please try again.",
  };
}