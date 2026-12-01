import type { CsvRow, ParsedCsv } from "./types";

export const MAX_CSV_BYTES = 5 * 1024 * 1024;
export const MAX_CSV_COLUMNS = 200;
export const MAX_CSV_CELL_LENGTH = 20000;

export function parseCsv(
  input: string,
  maxRows = 1000,
): ParsedCsv {
  const text = input.replace(/^\uFEFF/, "");

  if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
    throw new Error("CSV exceeds the 5 MB limit.");
  }

  if (text.includes("\u0000")) {
    throw new Error("CSV contains unsupported null characters.");
  }

  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;

  function finishField() {
    if (field.length > MAX_CSV_CELL_LENGTH) {
      throw new Error("CSV field exceeds the character limit.");
    }

    record.push(field);
    field = "";
    closedQuote = false;

    if (record.length > MAX_CSV_COLUMNS) {
      throw new Error("CSV contains too many columns.");
    }
  }

  function finishRecord() {
    finishField();

    if (record.some((value) => value.trim() !== "")) {
      records.push(record);
    }

    record = [];

    if (records.length > maxRows + 1) {
      throw new Error(`CSV exceeds ${maxRows} data rows.`);
    }
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (
      closedQuote &&
      char !== "," &&
      char !== "\r" &&
      char !== "\n"
    ) {
      throw new Error("Unexpected character after quoted field.");
    }

    if (char === '"') {
      if (field.length > 0) {
        throw new Error("Unexpected quote in CSV field.");
      }

      quoted = true;
    } else if (char === ",") {
      finishField();
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") {
        i++;
      }

      finishRecord();
    } else {
      field += char;
    }
  }

  if (quoted) {
    throw new Error("CSV contains an unclosed quoted field.");
  }

  if (field.length || record.length || closedQuote) {
    finishRecord();
  }

  if (records.length < 2) {
    throw new Error("CSV requires headers and at least one data row.");
  }

  const headers = records[0].map((value) => value.trim());

  if (
    headers.some(
      (header) =>
        !header ||
        header.length > 255 ||
        ["__proto__", "constructor", "prototype"].includes(
          header.toLowerCase(),
        ),
    )
  ) {
    throw new Error("CSV contains an invalid column header.");
  }

  if (
    new Set(headers.map((header) => header.toLowerCase())).size !==
    headers.length
  ) {
    throw new Error("CSV contains duplicate column headers.");
  }

  const rows = records.slice(1).map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(
        `Data row ${index + 1} does not match the header column count.`,
      );
    }

    const row: CsvRow = Object.create(null);

    headers.forEach((header, column) => {
      row[header] = values[column];
    });

    if (
      new TextEncoder().encode(JSON.stringify(row)).length >
      100000
    ) {
      throw new Error(`Data row ${index + 1} is too large.`);
    }

    return row;
  });

  return { headers, rows };
}