import "server-only";

export function escapeMigrationCsvCell(value: unknown): string {
  let text = value === null || value === undefined
    ? ""
    : String(value);

  text = text.replace(/\u0000/g, "");

  if (/^[\s\uFEFF]*[=+\-@]/u.test(text) || /^[\t\r\n]/u.test(text)) {
    text = "'" + text;
  }

  return `"${text.replaceAll('"', '""')}"`;
}

export function buildMigrationCsv(
  headers: string[],
  rows: unknown[][],
): string {
  return [
    headers.map(escapeMigrationCsvCell).join(","),
    ...rows.map((row) =>
      row.map(escapeMigrationCsvCell).join(","),
    ),
  ].join("\r\n") + "\r\n";
}