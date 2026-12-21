import { describe, expect, it } from "vitest";
import { buildLeaderboardCsv, sanitizeCsvCell } from "@/lib/export/csv";

describe("Formula-injection-safe CSV export", () => {
  it("prefixes dangerous leading characters with a single quote and escapes quotes", () => {
    expect(sanitizeCsvCell("=cmd|'/C calc'!A0")).toBe(`"'=cmd|'/C calc'!A0"`);
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe(`"'+SUM(A1:A2)"`);
    expect(sanitizeCsvCell("-10")).toBe(`"'-10"`);
    expect(sanitizeCsvCell('@HYPERLINK("evil")')).toBe(`"'@HYPERLINK(""evil"")"`);
    expect(sanitizeCsvCell('Team "Euler"')).toBe(`"Team ""Euler"""`);
  });

  it("formats leaderboard rows cleanly", () => {
    const csv = buildLeaderboardCsv([
      {
        rank: 1,
        teamId: "t1",
        teamName: "=EvilTeam",
        roomCodes: "MATH101",
        gamesPlayed: 1,
        wins: 1,
        losses: 0,
        ties: 0,
        totalScore: 45,
        lastPlayedAt: "",
      },
    ]);
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(`"'=EvilTeam"`);
    expect(lines[1]).toContain(`"45"`);
  });
});