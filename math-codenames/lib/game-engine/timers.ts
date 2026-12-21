import type { RoomStatus } from "@/types/game";

export type TimerKind = "overall" | "phase";
export type TimerUrgency = "normal" | "warning" | "critical";

export interface EffectiveDeadline {
  iso: string | null;
  kind: TimerKind | null;
}

/**
 * Picks whichever active deadline arrives first so a 10:00 match timeout
 * always takes precedence over a longer remaining phase clock.
 */
export function getEffectiveDeadline(
  deadlineAt: string | null,
  phaseDeadlineAt: string | null,
  status: RoomStatus
): EffectiveDeadline {
  if (status !== "active") {
    return { iso: null, kind: null };
  }

  const overallMs = deadlineAt ? new Date(deadlineAt).getTime() : NaN;
  const phaseMs = phaseDeadlineAt ? new Date(phaseDeadlineAt).getTime() : NaN;
  const hasOverall = Number.isFinite(overallMs);
  const hasPhase = Number.isFinite(phaseMs);

  if (hasOverall && hasPhase) {
    return overallMs <= phaseMs
      ? { iso: deadlineAt, kind: "overall" }
      : { iso: phaseDeadlineAt, kind: "phase" };
  }
  if (hasOverall) return { iso: deadlineAt, kind: "overall" };
  if (hasPhase) return { iso: phaseDeadlineAt, kind: "phase" };
  return { iso: null, kind: null };
}

export function getRemainingSeconds(
  deadlineIso: string | null,
  clockOffsetMs: number,
  nowMs: number = Date.now()
): number {
  if (!deadlineIso) return 0;
  const targetMs = new Date(deadlineIso).getTime();
  if (!Number.isFinite(targetMs)) return 0;
  return Math.max(0, Math.ceil((targetMs - (nowMs + clockOffsetMs)) / 1000));
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function getTimerUrgency(
  remainingSeconds: number,
  kind: TimerKind
): TimerUrgency {
  if (kind === "overall") {
    if (remainingSeconds <= 30) return "critical";
    if (remainingSeconds <= 60) return "warning";
    return "normal";
  }

  if (remainingSeconds <= 5) return "critical";
  if (remainingSeconds <= 10) return "warning";
  return "normal";
}

/**
 * Triggers a server timer-sync check 350ms after a deadline reaches zero
 * (giving DB now() breathing room) and allows a retry after 2s if skew persists.
 */
export function shouldTriggerTimerSync(params: {
  deadlineIso: string | null;
  clockOffsetMs: number;
  nowMs?: number;
  lastAttemptKey: string | null;
  lastAttemptAtMs: number;
}): { shouldSync: boolean; key: string | null } {
  const { deadlineIso, clockOffsetMs, lastAttemptKey, lastAttemptAtMs } = params;
  const nowMs = params.nowMs ?? Date.now();

  if (!deadlineIso) return { shouldSync: false, key: null };
  const targetMs = new Date(deadlineIso).getTime();
  if (!Number.isFinite(targetMs)) return { shouldSync: false, key: null };

  const graceMs = 350;
  if (nowMs + clockOffsetMs < targetMs + graceMs) {
    return { shouldSync: false, key: deadlineIso };
  }

  const retryCooldownMs = 2000;
  if (lastAttemptKey === deadlineIso && nowMs - lastAttemptAtMs < retryCooldownMs) {
    return { shouldSync: false, key: deadlineIso };
  }

  return { shouldSync: true, key: deadlineIso };
}

/**
 * Prevents slower, out-of-order HTTP responses from reverting a newer
 * room state version on the client.
 */
export function shouldAcceptStateVersion(params: {
  currentRoomCode: string | null;
  currentVersion: number | null;
  nextRoomCode: string;
  nextVersion: number;
}): boolean {
  if (
    params.currentVersion === null ||
    params.currentRoomCode !== params.nextRoomCode
  ) {
    return true;
  }
  return params.nextVersion >= params.currentVersion;
}