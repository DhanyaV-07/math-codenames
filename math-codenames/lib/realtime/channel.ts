import type { ParticipantRole, RestrictedRole } from "@/types/game";

export type PresenceRole = ParticipantRole | "host";

export const REALTIME_EVENT_STATE_CHANGED = "state_changed";

export type InvalidationReason =
  | "room_created"
  | "game_started"
  | "clue_submitted"
  | "guess_submitted"
  | "turn_ended"
  | "state_updated"
  | "timer_synced"
  | "game_finished"
  | "room_archived"
  | "roster_changed";

/**
 * Namespaced strictly with `codenames:` so Realtime channels never collide
 * with `math-kbc` inside the shared Supabase project.
 */
export function getRoomChannelName(roomId: string): string {
  return `codenames:room:${roomId}`;
}

export function getHostChannelName(hostId: string): string {
  return `codenames:host:${hostId}`;
}

export interface RoomPresencePayload {
  role: PresenceRole;
  displayName: string;
  teamName: string | null;
  joinedAt: string;
}

export interface PublicRosterSlot {
  role: RestrictedRole;
  claimed: boolean;
  connected: boolean;
  displayName: string | null;
  teamName: string;
}

export interface PublicSpectatorEntry {
  displayName: string;
  connected: boolean;
}

export interface StateInvalidationPayload {
  roomCode: string;
  reason: InvalidationReason;
  version?: number;
  emittedAt: string;
}

/**
 * Explicitly constructs an invalidation-only payload so accidental object
 * spreads can never leak card categories, definitions, clues, or session IDs.
 */
export function buildInvalidationPayload(input: {
  roomCode: string;
  reason: InvalidationReason;
  version?: number;
  emittedAt?: string;
}): StateInvalidationPayload {
  const payload: StateInvalidationPayload = {
    roomCode: input.roomCode.trim().toUpperCase(),
    reason: input.reason,
    emittedAt: input.emittedAt ?? new Date().toISOString(),
  };

  if (typeof input.version === "number" && Number.isFinite(input.version)) {
    payload.version = input.version;
  }

  return payload;
}