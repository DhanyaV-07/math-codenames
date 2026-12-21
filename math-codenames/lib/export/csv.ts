import type { LeaderboardRow } from "@/lib/rooms/queries";

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel/Sheets) before quoting.
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = FORMULA_PREFIX_REGEX.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildLeaderboardCsv(rows: readonly LeaderboardRow[]): string {
  const headers = [
    "Rank",
    "Team",
    "Rooms",
    "Games Played",
    "Wins",
    "Losses",
    "Ties",
    "Total Score",
  ];

  const lines: string[] = [headers.map((h) => sanitizeCsvCell(h)).join(",")];

  for (const row of rows) {
    lines.push(
      [
        sanitizeCsvCell(row.rank),
        sanitizeCsvCell(row.teamName),
        sanitizeCsvCell(row.roomCodes),
        sanitizeCsvCell(row.gamesPlayed),
        sanitizeCsvCell(row.wins),
        sanitizeCsvCell(row.losses),
        sanitizeCsvCell(row.ties),
        sanitizeCsvCell(row.totalScore),
      ].join(",")
    );
  }

  return lines.join("\r\n");
}