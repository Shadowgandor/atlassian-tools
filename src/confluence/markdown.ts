/**
 * Lightweight Markdown → Confluence storage format converter.
 *
 * Handles the most common patterns. For full fidelity, consider
 * adding a proper parser (e.g. marked/remark) later.
 */
import { parseTableAt, type ColumnAlign } from "../core/table.js";

// ── Fenced code blocks ──────────────────────────────────────────────────────

/**
 * Marker for an extracted code block. NUL cannot survive in the source (it is
 * stripped up front), so a placeholder can never be spoofed by page content.
 */
const CODE_PLACEHOLDER = "\u0000code:";

/**
 * Replace fenced code blocks with placeholders, returning the rendered macros.
 *
 * Extracting them up front is what keeps every later pass — tables, headings,
 * lists, inline styles — from treating code as Markdown.
 */
function extractCodeBlocks(md: string): { text: string; blocks: string[] } {
  const blocks: string[] = [];
  const text = md.replace(
    /```(\w+)?\n([\s\S]*?)```/g,
    (_match, lang: string | undefined, code: string) => {
      const langAttr = lang
        ? `<ac:parameter ac:name="language">${lang}</ac:parameter>`
        : "";
      blocks.push(
        `<ac:structured-macro ac:name="code">` +
          `${langAttr}<ac:plain-text-body><![CDATA[${code.trimEnd()}]]></ac:plain-text-body>` +
          `</ac:structured-macro>`,
      );
      return `${CODE_PLACEHOLDER}${blocks.length - 1}\u0000`;
    },
  );
  return { text, blocks };
}

function restoreCodeBlocks(html: string, blocks: string[]): string {
  return html.replace(
    // eslint-disable-next-line no-control-regex -- NUL is the placeholder marker
    /\u0000code:(\d+)\u0000/g,
    (_match, index: string) => blocks[Number(index)],
  );
}

// ── Tables ───────────────────────────────────────────────────────────────────

/** Inline style for a column alignment, or "" when unaligned. */
function alignStyle(align: ColumnAlign): string {
  return align ? ` style="text-align: ${align};"` : "";
}

/**
 * Convert GFM pipe tables to storage-format `<table>` blocks.
 *
 * Runs before inline processing so cell contents still hold raw Markdown —
 * the bold/code/link passes then apply to them like any other text.
 */
function convertTables(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const table = parseTableAt(lines, i);
    if (!table) {
      out.push(lines[i]);
      continue;
    }

    const styles = table.aligns.map(alignStyle);
    const cell = (tag: string, text: string, column: number) =>
      `<${tag}${styles[column]}>${text}</${tag}>`;

    out.push("<table>");
    out.push("<tbody>");
    out.push(
      `<tr>${table.headers.map((h, c) => cell("th", h, c)).join("")}</tr>`,
    );
    for (const row of table.rows) {
      out.push(`<tr>${row.map((v, c) => cell("td", v, c)).join("")}</tr>`);
    }
    out.push("</tbody>");
    out.push("</table>");

    i = table.end - 1;
  }

  return out.join("\n");
}

export function markdownToStorage(md: string): string {
  // Strip NUL so page content cannot forge a code-block placeholder.
  // eslint-disable-next-line no-control-regex -- stripping NUL is the point
  const { text, blocks } = extractCodeBlocks(md.replace(/\u0000/g, ""));
  let html = text;

  // Tables — before headings so cell text is never seen as a block marker
  html = convertTables(html);

  // Headings
  html = html.replace(/^######\s+(.+)$/gm, "<h6>$1</h6>");
  html = html.replace(/^#####\s+(.+)$/gm, "<h5>$1</h5>");
  html = html.replace(/^####\s+(.+)$/gm, "<h4>$1</h4>");
  html = html.replace(/^###\s+(.+)$/gm, "<h3>$1</h3>");
  html = html.replace(/^##\s+(.+)$/gm, "<h2>$1</h2>");
  html = html.replace(/^#\s+(.+)$/gm, "<h1>$1</h1>");

  // Bold & italic
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");

  // Inline code
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");

  // Links
  html = html.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2">$1</a>',
  );

  // Unordered list items (simple, non-nested)
  html = html.replace(
    /^(?:- |\* )(.+)$/gm,
    "<li>$1</li>",
  );
  // Wrap consecutive <li> in <ul>
  html = html.replace(
    /(<li>.*<\/li>\n?)+/g,
    (match) => `<ul>\n${match}</ul>\n`,
  );

  // Paragraphs: wrap remaining plain lines
  const lines = html.split("\n");
  const result: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      trimmed === "" ||
      trimmed.startsWith("<h") ||
      trimmed.startsWith("<ul") ||
      trimmed.startsWith("</ul") ||
      trimmed.startsWith("<li") ||
      trimmed.startsWith(CODE_PLACEHOLDER) ||
      trimmed.startsWith("<ac:") ||
      trimmed.startsWith("</ac:") ||
      trimmed.startsWith("<p>") ||
      trimmed.startsWith("<table") ||
      trimmed.startsWith("</table") ||
      trimmed.startsWith("<tbody") ||
      trimmed.startsWith("</tbody") ||
      trimmed.startsWith("<tr")
    ) {
      result.push(line);
    } else {
      result.push(`<p>${trimmed}</p>`);
    }
  }

  return restoreCodeBlocks(
    result
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    blocks,
  );
}

/**
 * Read content from a file path or treat as inline content.
 * If the string ends in .md, read the file and convert.
 * If it ends in .html or .xml, read the file as-is (assume storage format).
 * Otherwise treat it as inline markdown and convert.
 */
export async function resolveBody(input: string): Promise<string> {
  const { readFile } = await import("node:fs/promises");

  if (input.endsWith(".md")) {
    const content = await readFile(input, "utf-8");
    return markdownToStorage(content);
  }

  if (input.endsWith(".html") || input.endsWith(".xml")) {
    return readFile(input, "utf-8");
  }

  // Inline content — if it looks like HTML, pass through; otherwise convert
  if (input.trimStart().startsWith("<")) {
    return input;
  }
  return markdownToStorage(input);
}
