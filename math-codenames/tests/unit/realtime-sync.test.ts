import { describe, expect, it } from "vitest";
import {
  formatCountdown,
  getEffectiveDeadline,
  getRemainingSeconds,
  getTimerUrgency,
  shouldAcceptStateVersion,
  shouldTriggerTimerSync,
} from "@/lib/game-engine/timers";
import {
  buildInvalidationPayload,
  getHostChannelName,
  getRoomChannelName,
} from "@/lib/realtime/channel";

describe("Authoritative timer helpers", () => {
  it("chooses the earliest active deadline between overall and phase clocks", () => {
    const tPlus5 = new Date(Date.now() + 5_000).toISOString();
    const tPlus20 = new Date(Date.now() + 20_000).toISOString();

    expect(getEffectiveDeadline(tPlus5, tPlus20, "active")).toEqual({
      iso: tPlus5,
      kind: "overall",
    });
    expect(getEffectiveDeadline(tPlus20, tPlus5, "active")).toEqual({
      iso: tPlus5,
      kind: "phase",
    });
    expect(getEffectiveDeadline(tPlus5, tPlus20, "waiting")).toEqual({
      iso: null,
      kind: null,
    });
  });

  it("formats countdowns and classifies urgency thresholds", () => {
    expect(formatCountdown(600)).toBe("10:00");
    expect(formatCountdown(5)).toBe("00:05");
    expect(formatCountdown(-4)).toBe("00:00");

    expect(getTimerUrgency(61, "overall")).toBe("normal");
    expect(getTimerUrgency(45, "overall")).toBe("warning");
    expect(getTimerUrgency(20, "overall")).toBe("critical");

    expect(getTimerUrgency(15, "phase")).toBe("normal");
    expect(getTimerUrgency(8, "phase")).toBe("warning");
    expect(getTimerUrgency(5, "phase")).toBe("critical");
  });

  it("applies server clock offset, 350ms grace, and 2s retry cooldown", () => {
    const baseNow = 1_700_000_000_000;
    const deadlineIso = new Date(baseNow + 10_000).toISOString();

    expect(getRemainingSeconds(deadlineIso, 0, baseNow)).toBe(10);
    expect(getRemainingSeconds(deadlineIso, 4_000, baseNow)).toBe(6);

    // Before deadline + 350ms grace
    expect(
      shouldTriggerTimerSync({
        deadlineIso,
        clockOffsetMs: 0,
        nowMs: baseNow + 10_200,
        lastAttemptKey: null,
        lastAttemptAtMs: 0,
      }).shouldSync
    ).toBe(false);

    // Past deadline + 350ms grace
    expect(
      shouldTriggerTimerSync({
        deadlineIso,
        clockOffsetMs: 0,
        nowMs: baseNow + 10_400,
        lastAttemptKey: null,
        lastAttemptAtMs: 0,
      }).shouldSync
    ).toBe(true);

    // Cooldown suppresses immediate repeat
    expect(
      shouldTriggerTimerSync({
        deadlineIso,
        clockOffsetMs: 0,
        nowMs: baseNow + 11_000,
        lastAttemptKey: deadlineIso,
        lastAttemptAtMs: baseNow + 10_400,
      }).shouldSync
    ).toBe(false);

    // Retry allowed after 2000ms
    expect(
      shouldTriggerTimerSync({
        deadlineIso,
        clockOffsetMs: 0,
        nowMs: baseNow + 12_500,
        lastAttemptKey: deadlineIso,
        lastAttemptAtMs: baseNow + 10_400,
      }).shouldSync
    ).toBe(true);
  });

  it("rejects out-of-order older room versions while accepting same/newer", () => {
    expect(
      shouldAcceptStateVersion({
        currentRoomCode: "ROOM1",
        currentVersion: 5,
        nextRoomCode: "ROOM1",
        nextVersion: 4,
      })
    ).toBe(false);
    expect(
      shouldAcceptStateVersion({
        currentRoomCode: "ROOM1",
        currentVersion: 5,
        nextRoomCode: "ROOM1",
        nextVersion: 5,
      })
    ).toBe(true);
    expect(
      shouldAcceptStateVersion({
        currentRoomCode: "ROOM1",
        currentVersion: 5,
        nextRoomCode: "ROOM2",
        nextVersion: 1,
      })
    ).toBe(true);
  });
});

describe("Realtime channel isolation & zero-leak payloads", () => {
  it("namespaces channels under codenames: and strips unexpected fields", () => {
    expect(getRoomChannelName("abc-123")).toBe("codenames:room:abc-123");
    expect(getHostChannelName("host-9")).toBe("codenames:host:host-9");

    const dirtyInput = {
      roomCode: " math101 ",
      reason: "guess_submitted" as const,
      version: 7,
      category: "assassin",
      clueWord: "SECRET",
      definition: "leak",
    };

    const payload = buildInvalidationPayload(dirtyInput) as unknown as Record<
      string,
      unknown
    >;

    expect(payload.roomCode).toBe("MATH101");
    expect(payload.reason).toBe("guess_submitted");
    expect(payload.version).toBe(7);
    expect("category" in payload).toBe(false);
    expect("clueWord" in payload).toBe(false);
    expect("definition" in payload).toBe(false);
  });
});