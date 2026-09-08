import { DescriptionFormat, IssueSearchOptions, JiraIssue, JiraFieldEntry } from "./types.js";
import { parseTableAt, type MarkdownTable } from "../core/table.js";

// ── Internal ADF node types ─────────────────────────────────────────────────

type AdfMark = { type: string; attrs?: Record<string, unknown> };
type AdfNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: AdfMark[];
  content?: AdfNode[];
};

// ── Plain-text to ADF ───────────────────────────────────────────────────────

export function textToAdf(text: string): unknown {
  return {
    type: "doc",
    version: 1,
    content: text.split("\n\n").map((paragraph) => ({
      type: "paragraph",
      content: [{ type: "text", text: paragraph }],
    })),
  };
}

// ── ADF to plain text ───────────────────────────────────────────────────────

export function adfToText(adf: unknown): string {
  if (!adf || typeof adf !== "object") return "";
  const doc = adf as { content?: Array<{ content?: Array<{ text?: string }> }> };
  if (!doc.content) return "";
  return doc.content
    .map((block) =>
      (block.content ?? []).map((inline) => inline.text ?? "").join(""),
    )
    .join("\n\n");
}

// ── Markdown inline parser ──────────────────────────────────────────────────

function parseInline(text: string): AdfNode[] {
  const nodes: AdfNode[] = [];
  let i = 0;
  let plain = "";

  const flushPlain = () => {
    if (plain) {
      nodes.push({ type: "text", text: plain });
      plain = "";
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // Hard break: backslash before newline
    if (ch === "\\" && text[i + 1] === "\n") {
      flushPlain();
      nodes.push({ type: "hardBreak" });
      i += 2;
      continue;
    }

    // Bold+italic: ***...*** or ___...___
    if (text.startsWith("***", i) || text.startsWith("___", i)) {
      const delim = text.slice(i, i + 3);
      const end = text.indexOf(delim, i + 3);
      if (end !== -1) {
        flushPlain();
        nodes.push({
          type: "text",
          text: text.slice(i + 3, end),
          marks: [{ type: "strong" }, { type: "em" }],
        });
        i = end + 3;
        continue;
      }
    }

    // Bold: **...** or __...__
    if (
      (text.startsWith("**", i) && text[i + 2] !== "*") ||
      (text.startsWith("__", i) && text[i + 2] !== "_")
    ) {
      const delim = text.slice(i, i + 2);
      const end = text.indexOf(delim, i + 2);
      if (end !== -1) {
        flushPlain();
        nodes.push({
          type: "text",
          text: text.slice(i + 2, end),
          marks: [{ type: "strong" }],
        });
        i = end + 2;
        continue;
      }
    }

    // Italic: *...* or _..._
    if (
      (ch === "*" && text[i + 1] !== "*") ||
      (ch === "_" && text[i + 1] !== "_")
    ) {
      const end = text.indexOf(ch, i + 1);
      if (end !== -1) {
        flushPlain();
        nodes.push({
          type: "text",
          text: text.slice(i + 1, end),
          marks: [{ type: "em" }],
        });
        i = end + 1;
        continue;
      }
    }

    // Inline code: `...`
    if (ch === "`") {
      const end = text.indexOf("`", i + 1);
      if (end !== -1) {
        flushPlain();
        nodes.push({
          type: "text",
          text: text.slice(i + 1, end),
          marks: [{ type: "code" }],
        });
        i = end + 1;
        continue;
      }
    }

    // Link: [text](url)
    if (ch === "[") {
      const closeBracket = text.indexOf("]", i + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen !== -1) {
          flushPlain();
          const linkText = text.slice(i + 1, closeBracket);
          const href = text.slice(closeBracket + 2, closeParen);
          nodes.push({
            type: "text",
            text: linkText,
            marks: [{ type: "link", attrs: { href } }],
          });
          i = closeParen + 1;
          continue;
        }
      }
    }

    plain += ch;
    i++;
  }

  flushPlain();
  return nodes;
}

// ── Markdown tables to ADF ──────────────────────────────────────────────────

/**
 * Build an ADF `table` node from a parsed GFM table.
 *
 * ADF has no per-column alignment attribute, so the delimiter row's `:` markers
 * only serve to detect the table here and are otherwise dropped.
 */
function tableToAdf(table: MarkdownTable): AdfNode {
  const cell = (type: string, text: string): AdfNode => ({
    type,
    attrs: {},
    content: [{ type: "paragraph", content: parseInline(text) }],
  });

  return {
    type: "table",
    attrs: { isNumberColumnEnabled: false, layout: "default" },
    content: [
      {
        type: "tableRow",
        content: table.headers.map((h) => cell("tableHeader", h)),
      },
      ...table.rows.map((row) => ({
        type: "tableRow",
        content: row.map((v) => cell("tableCell", v)),
      })),
    ],
  };
}

// ── Markdown to ADF ─────────────────────────────────────────────────────────

export function markdownToAdf(markdown: string): unknown {
  const lines = markdown.split("\n");
  const content: AdfNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^```(\w*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "plain";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      content.push({
        type: "codeBlock",
        attrs: { language: lang },
        content: [{ type: "text", text: codeLines.join("\n") }],
      });
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      content.push({
        type: "heading",
        attrs: { level: headingMatch[1].length },
        content: parseInline(headingMatch[2]),
      });
      i++;
      continue;
    }

    // Table — before the horizontal rule so a `|---|` delimiter is not a rule
    const table = parseTableAt(lines, i);
    if (table) {
      content.push(tableToAdf(table));
      i = table.end;
      continue;
    }

    // Horizontal rule (--- *** ___ with 3+ repeated chars)
    if (/^(---+|\*\*\*+|___+)\s*$/.test(line)) {
      content.push({ type: "rule" });
      i++;
      continue;
    }

    // Bullet list
    if (/^[-*+]\s/.test(line)) {
      const listItems: AdfNode[] = [];
      while (i < lines.length && /^[-*+]\s/.test(lines[i])) {
        const text = lines[i].replace(/^[-*+]\s+/, "");
        listItems.push({
          type: "listItem",
          content: [{ type: "paragraph", content: parseInline(text) }],
        });
        i++;
      }
      content.push({ type: "bulletList", content: listItems });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s/.test(line)) {
      const listItems: AdfNode[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        const text = lines[i].replace(/^\d+\.\s+/, "");
        listItems.push({
          type: "listItem",
          content: [{ type: "paragraph", content: parseInline(text) }],
        });
        i++;
      }
      content.push({ type: "orderedList", content: listItems });
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        quoteLines.push(lines[i].slice(2));
        i++;
      }
      content.push({
        type: "blockquote",
        content: [{ type: "paragraph", content: parseInline(quoteLines.join(" ")) }],
      });
      continue;
    }

    // Paragraph: collect until blank line or next block-level element
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^#{1,6}\s/.test(lines[i]) &&
      !/^[-*+]\s/.test(lines[i]) &&
      !/^\d+\.\s/.test(lines[i]) &&
      !lines[i].startsWith("```") &&
      !lines[i].startsWith("> ") &&
      !/^(---+|\*\*\*+|___+)\s*$/.test(lines[i]) &&
      !parseTableAt(lines, i)
    ) {
      paraLines.push(lines[i]);
      i++;
    }

    if (paraLines.length > 0) {
      content.push({
        type: "paragraph",
        content: parseInline(paraLines.join(" ")),
      });
    }
  }

  return { type: "doc", version: 1, content };
}

// ── ADF validation ──────────────────────────────────────────────────────────

export function validateAdf(adf: unknown): { valid: boolean; error?: string } {
  if (!adf || typeof adf !== "object" || Array.isArray(adf)) {
    return { valid: false, error: "ADF must be a non-null object" };
  }
  const doc = adf as Record<string, unknown>;
  if (doc.type !== "doc") {
    return { valid: false, error: `Root node type must be "doc", got "${doc.type}"` };
  }
  if (doc.version !== 1) {
    return { valid: false, error: `ADF version must be 1, got ${JSON.stringify(doc.version)}` };
  }
  if (!Array.isArray(doc.content)) {
    return { valid: false, error: "ADF content must be an array of block nodes" };
  }
  return { valid: true };
}

// ── Field value formatting ──────────────────────────────────────────────────

function isAdfDoc(value: unknown): value is { type: "doc"; content?: unknown[] } {
  return !!value && typeof value === "object" && (value as { type?: unknown }).type === "doc";
}

export function isFieldEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (isAdfDoc(value)) return adfToText(value).trim() === "";
  if (typeof value === "object") return Object.keys(value as object).length === 0;
  return false;
}

export function formatFieldValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (isAdfDoc(value)) return adfToText(value);
  if (Array.isArray(value)) {
    return value.map((item) => formatFieldValue(item)).join(", ");
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.displayName === "string") return obj.displayName;
    if (typeof obj.name === "string") return obj.name;
    if (typeof obj.value === "string") return obj.value;
    return JSON.stringify(value);
  }
  return String(value);
}

export function previewFieldValue(value: unknown, maxLength = 120): string {
  const oneLine = formatFieldValue(value).replace(/\s+/g, " ").trim();
  return oneLine.length > maxLength ? `${oneLine.slice(0, maxLength)}…` : oneLine;
}

export function formatIssueDetail(
  issue: JiraIssue,
  otherFields: JiraFieldEntry[],
  baseUrl: string,
  full: boolean,
): string {
  const desc = adfToText(issue.fields.description);
  const lines = [
    `Key: ${issue.key}`,
    `Summary: ${issue.fields.summary}`,
    `Type: ${issue.fields.issuetype.name}`,
    `Status: ${issue.fields.status.name}`,
    `Priority: ${issue.fields.priority?.name ?? "—"}`,
    `Assignee: ${issue.fields.assignee?.displayName ?? "Unassigned"}`,
    `Reporter: ${issue.fields.reporter?.displayName ?? "—"}`,
    `Labels: ${issue.fields.labels?.join(", ") || "—"}`,
    `Created: ${issue.fields.created}`,
    `Updated: ${issue.fields.updated}`,
    `URL: ${baseUrl}/browse/${issue.key}`,
    "",
    "--- Description ---",
    desc || "(empty)",
  ];
  if (otherFields.length > 0) {
    lines.push("", "--- Other fields ---");
    for (const f of otherFields) {
      const value = full ? formatFieldValue(f.value) : previewFieldValue(f.value);
      lines.push(`${f.id} (${f.name}): ${value || "(empty)"}`);
    }
  }
  return lines.join("\n");
}

// ── Description format dispatcher ──────────────────────────────────────────

export function descriptionToAdf(text: string, format: DescriptionFormat = "plain"): unknown {
  if (format === "adf") return JSON.parse(text);
  if (format === "markdown") return markdownToAdf(text);
  return textToAdf(text);
}

// ── JQL builder ─────────────────────────────────────────────────────────────

export function buildJql(options: IssueSearchOptions): string {
  if (options.jql) return options.jql;

  const clauses: string[] = [];
  if (options.project) clauses.push(`project = "${options.project}"`);
  if (options.status) clauses.push(`status = "${options.status}"`);
  if (options.assignee) clauses.push(`assignee = "${options.assignee}"`);
  if (options.type) clauses.push(`issuetype = "${options.type}"`);

  return clauses.join(" AND ");
}
