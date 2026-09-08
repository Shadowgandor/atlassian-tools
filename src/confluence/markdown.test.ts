import { describe, it, expect } from "vitest";
import { markdownToStorage, resolveBody } from "./markdown.js";
import { writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("markdownToStorage", () => {
  it("converts headings", () => {
    expect(markdownToStorage("# Title")).toBe("<h1>Title</h1>");
    expect(markdownToStorage("## Sub")).toBe("<h2>Sub</h2>");
    expect(markdownToStorage("### H3")).toBe("<h3>H3</h3>");
    expect(markdownToStorage("###### H6")).toBe("<h6>H6</h6>");
  });

  it("does not convert non-heading hash lines", () => {
    const result = markdownToStorage("#nospace");
    expect(result).not.toContain("<h1>");
  });

  it("converts bold", () => {
    expect(markdownToStorage("**bold**")).toBe("<p><strong>bold</strong></p>");
  });

  it("converts italic", () => {
    expect(markdownToStorage("*italic*")).toBe("<p><em>italic</em></p>");
  });

  it("converts bold+italic", () => {
    expect(markdownToStorage("***both***")).toBe(
      "<p><strong><em>both</em></strong></p>",
    );
  });

  it("converts inline code", () => {
    expect(markdownToStorage("`code`")).toBe("<p><code>code</code></p>");
  });

  it("converts links", () => {
    expect(markdownToStorage("[text](https://example.com)")).toBe(
      '<p><a href="https://example.com">text</a></p>',
    );
  });

  it("converts unordered lists", () => {
    const md = "- one\n- two\n- three";
    const result = markdownToStorage(md);
    expect(result).toContain("<ul>");
    expect(result).toContain("<li>one</li>");
    expect(result).toContain("<li>two</li>");
    expect(result).toContain("<li>three</li>");
    expect(result).toContain("</ul>");
  });

  it("converts fenced code blocks with language", () => {
    const md = "```typescript\nconst x = 1;\n```";
    const result = markdownToStorage(md);
    expect(result).toContain('<ac:structured-macro ac:name="code">');
    expect(result).toContain('<ac:parameter ac:name="language">typescript</ac:parameter>');
    expect(result).toContain("const x = 1;");
  });

  it("converts fenced code blocks without language", () => {
    const md = "```\nplain code\n```";
    const result = markdownToStorage(md);
    expect(result).toContain('<ac:structured-macro ac:name="code">');
    expect(result).not.toContain("ac:parameter");
    expect(result).toContain("plain code");
  });

  it("leaves markdown inside fenced code blocks untouched", () => {
    const md = [
      "```markdown",
      "# Not a heading",
      "- not a list item",
      "**not bold** and *not em*",
      "[not a link](http://x)",
      "```",
    ].join("\n");
    const result = markdownToStorage(md);
    expect(result).toContain("# Not a heading");
    expect(result).toContain("- not a list item");
    expect(result).toContain("**not bold** and *not em*");
    expect(result).toContain("[not a link](http://x)");
    expect(result).not.toContain("<h1>");
    expect(result).not.toContain("<li>");
    expect(result).not.toContain("<strong>");
    expect(result).not.toContain("<a href");
  });

  it("leaves a table inside a fenced code block untouched", () => {
    const md = "```\n| A | B |\n| --- | --- |\n| 1 | 2 |\n```";
    const result = markdownToStorage(md);
    expect(result).toBe(
      '<ac:structured-macro ac:name="code"><ac:plain-text-body>' +
        "<![CDATA[| A | B |\n| --- | --- |\n| 1 | 2 |]]>" +
        "</ac:plain-text-body></ac:structured-macro>",
    );
  });

  it("does not wrap code block lines in paragraphs", () => {
    const result = markdownToStorage("```\nline one\nline two\n```");
    expect(result).not.toContain("<p>");
    expect(result).toContain("line one\nline two");
  });

  it("converts markdown around a code block normally", () => {
    const md = "# Title\n\n```\n# not a heading\n```\n\nAfter **bold**.";
    const result = markdownToStorage(md);
    expect(result).toContain("<h1>Title</h1>");
    expect(result).toContain("# not a heading");
    expect(result).toContain("<p>After <strong>bold</strong>.</p>");
  });

  it("handles multiple code blocks with text between them", () => {
    const result = markdownToStorage("```\na\n```\n\nmid\n\n```js\nb\n```");
    expect(result).toContain("<![CDATA[a]]>");
    expect(result).toContain("<![CDATA[b]]>");
    expect(result).toContain('<ac:parameter ac:name="language">js</ac:parameter>');
    expect(result).toContain("<p>mid</p>");
  });

  it("ignores NUL in the source so placeholders cannot be forged", () => {
    const result = markdownToStorage("\u0000code:0\u0000\n\n```\nreal\n```");
    expect(result).toContain("<![CDATA[real]]>");
    expect(result).toContain("<p>code:0</p>");
  });

  it("wraps plain text in paragraphs", () => {
    expect(markdownToStorage("Hello world")).toBe("<p>Hello world</p>");
  });

  it("handles mixed content", () => {
    const md = "# Title\n\nSome **bold** text.\n\n- item";
    const result = markdownToStorage(md);
    expect(result).toContain("<h1>Title</h1>");
    expect(result).toContain("<strong>bold</strong>");
    expect(result).toContain("<li>item</li>");
  });

  it("converts tables", () => {
    const md = "| Name | Role |\n| --- | --- |\n| Ada | Engineer |";
    const result = markdownToStorage(md);
    expect(result).toBe(
      "<table>\n<tbody>\n" +
        "<tr><th>Name</th><th>Role</th></tr>\n" +
        "<tr><td>Ada</td><td>Engineer</td></tr>\n" +
        "</tbody>\n</table>",
    );
  });

  it("applies column alignment from the delimiter row", () => {
    const md = "| L | C | R |\n|:--|:-:|--:|\n| a | b | c |";
    const result = markdownToStorage(md);
    expect(result).toContain('<th style="text-align: left;">L</th>');
    expect(result).toContain('<th style="text-align: center;">C</th>');
    expect(result).toContain('<th style="text-align: right;">R</th>');
    expect(result).toContain('<td style="text-align: center;">b</td>');
  });

  it("leaves unaligned columns unstyled", () => {
    const result = markdownToStorage("| A |\n| --- |\n| 1 |");
    expect(result).toContain("<th>A</th>");
    expect(result).not.toContain("style=");
  });

  it("converts inline markdown inside table cells", () => {
    const md = "| Item | Note |\n| --- | --- |\n| **bold** | `code` |";
    const result = markdownToStorage(md);
    expect(result).toContain("<td><strong>bold</strong></td>");
    expect(result).toContain("<td><code>code</code></td>");
  });

  it("does not wrap table rows in paragraphs", () => {
    const result = markdownToStorage("| A |\n| --- |\n| 1 |");
    expect(result).not.toContain("<p>");
  });

  it("handles tables without outer pipes", () => {
    const result = markdownToStorage("A | B\n--- | ---\n1 | 2");
    expect(result).toContain("<tr><th>A</th><th>B</th></tr>");
    expect(result).toContain("<tr><td>1</td><td>2</td></tr>");
  });

  it("pads short rows and truncates long ones to the header width", () => {
    const md = "| A | B |\n| --- | --- |\n| 1 |\n| 1 | 2 | 3 |";
    const result = markdownToStorage(md);
    expect(result).toContain("<tr><td>1</td><td></td></tr>");
    expect(result).toContain("<tr><td>1</td><td>2</td></tr>");
    expect(result).not.toContain("<td>3</td>");
  });

  it("keeps escaped pipes inside cells", () => {
    const result = markdownToStorage("| A | B |\n| --- | --- |\n| a \\| b | c |");
    expect(result).toContain("<td>a | b</td>");
  });

  it("ends the table at a blank line", () => {
    const md = "| A |\n| --- |\n| 1 |\n\nAfter";
    const result = markdownToStorage(md);
    expect(result).toContain("</table>");
    expect(result).toContain("<p>After</p>");
    expect(result.indexOf("</table>")).toBeLessThan(result.indexOf("<p>After"));
  });

  it("does not treat a setext heading or rule as a table", () => {
    expect(markdownToStorage("Title\n---")).not.toContain("<table>");
  });

  it("does not treat a pipe-free line as a table", () => {
    expect(markdownToStorage("a | b\nnot a delimiter")).not.toContain("<table>");
  });

  it("converts a table surrounded by other blocks", () => {
    const md = "# Title\n\n| A |\n| --- |\n| 1 |\n\n- item";
    const result = markdownToStorage(md);
    expect(result).toContain("<h1>Title</h1>");
    expect(result).toContain("<tr><th>A</th></tr>");
    expect(result).toContain("<li>item</li>");
  });

  it("collapses excessive newlines", () => {
    const md = "A\n\n\n\n\nB";
    const result = markdownToStorage(md);
    expect(result).not.toMatch(/\n{3,}/);
  });
});

describe("resolveBody", () => {
  it("passes through HTML content", async () => {
    const result = await resolveBody("<p>Hello</p>");
    expect(result).toBe("<p>Hello</p>");
  });

  it("converts inline markdown", async () => {
    const result = await resolveBody("**bold** text");
    expect(result).toContain("<strong>bold</strong>");
  });

  it("reads and converts .md files", async () => {
    const path = join(tmpdir(), `test-${Date.now()}.md`);
    await writeFile(path, "# Test\n\nHello");
    try {
      const result = await resolveBody(path);
      expect(result).toContain("<h1>Test</h1>");
      expect(result).toContain("<p>Hello</p>");
    } finally {
      await unlink(path);
    }
  });

  it("reads .html files as-is", async () => {
    const path = join(tmpdir(), `test-${Date.now()}.html`);
    await writeFile(path, "<div>Raw HTML</div>");
    try {
      const result = await resolveBody(path);
      expect(result).toBe("<div>Raw HTML</div>");
    } finally {
      await unlink(path);
    }
  });
});
