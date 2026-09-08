/**
 * Shared parser for GFM pipe tables.
 *
 * Produces a format-neutral view of a table block so the Confluence storage
 * and Jira ADF converters can render it into their own markup.
 */

export type ColumnAlign = "" | "left" | "center" | "right";

export type MarkdownTable = {
  /** Header cell text, still holding raw inline Markdown. */
  headers: string[];
  /** Per-column alignment from the delimiter row; "" when unaligned. */
  aligns: ColumnAlign[];
  /** Body rows, padded and truncated to the header width. */
  rows: string[][];
  /** Index of the first line after the table. */
  end: number;
};

/** A delimiter cell in the header separator, e.g. `---`, `:--`, `-:`, `:-:`. */
const DELIMITER_CELL = /^:?-+:?$/;

/** Matches a pipe that is not backslash-escaped. */
const UNESCAPED_PIPE = /(?<!\\)\|/;

/** Split a row on unescaped pipes, dropping the optional outer pipes. */
function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (/(?<!\\)\|$/.test(s)) s = s.slice(0, -1);
  return s
    .split(new RegExp(UNESCAPED_PIPE.source, "g"))
    .map((cell) => cell.replace(/\\\|/g, "|").trim());
}

function alignOf(delimiter: string): ColumnAlign {
  const left = delimiter.startsWith(":");
  const right = delimiter.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return "";
}

/**
 * Parse the table starting at `lines[start]`, or return undefined when that
 * line does not begin one.
 *
 * A table is a header row followed by an all-dashes delimiter row of matching
 * width. Both rows must contain a pipe, which keeps `text` over `---` (a setext
 * heading or horizontal rule) from being mistaken for a single-column table.
 */
export function parseTableAt(
  lines: string[],
  start: number,
): MarkdownTable | undefined {
  const header = lines[start];
  const delimiter = lines[start + 1];
  if (
    header === undefined ||
    delimiter === undefined ||
    !UNESCAPED_PIPE.test(header) ||
    !UNESCAPED_PIPE.test(delimiter)
  ) {
    return undefined;
  }

  const headers = splitRow(header);
  const delimiters = splitRow(delimiter);
  if (
    delimiters.length !== headers.length ||
    !delimiters.every((cell) => DELIMITER_CELL.test(cell))
  ) {
    return undefined;
  }

  // Body rows run until a blank line or a line without a pipe.
  const rows: string[][] = [];
  let end = start + 2;
  while (
    end < lines.length &&
    lines[end].trim() !== "" &&
    UNESCAPED_PIPE.test(lines[end])
  ) {
    const row = splitRow(lines[end]);
    rows.push(headers.map((_, column) => row[column] ?? ""));
    end++;
  }

  return { headers, aligns: delimiters.map(alignOf), rows, end };
}
