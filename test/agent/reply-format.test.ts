// @vitest-environment node
/**
 * The shared reply rules teach the model how to write a table the chat can
 * draw: plain Markdown with a header row, a divider row of the same length
 * and one line per row, and no HTML inside it, since a cell's tags show as
 * text (a line break tag is the one the chat forgives). The wording itself is
 * pinned in system-prompt.test.ts; this checks the table syntax rule reaches
 * both the owner's and the visitor's prompt.
 */

import { describe, expect, it } from "vitest";
import { REPLY_FORMAT_RULES } from "@/lib/agent/reply-format";
import { buildSystemPrompt } from "@/lib/agent/system-prompt";
import { buildVisitorSystemPrompt } from "@/lib/visitor-ai/prompt";

const TABLE_SYNTAX =
  "Write a table as plain Markdown: a header row, a divider row with the same number of cells, then one line per row, and no HTML inside it, not even a line break.";

describe("REPLY_FORMAT_RULES: table syntax", () => {
  it("asks for plain Markdown tables with matching rows and no HTML", () => {
    expect(REPLY_FORMAT_RULES).toContain(TABLE_SYNTAX);
  });

  it("keeps it on the table rule's own line, after the size limit", () => {
    const line = REPLY_FORMAT_RULES.split("\n").find((l) => l.includes(TABLE_SYNTAX));
    expect(line).toMatch(/^- When you list several things/);
    expect(line?.indexOf("at most 3 short columns")).toBeLessThan(line!.indexOf(TABLE_SYNTAX));
  });

  it("reaches the owner's prompt and the visitor's", async () => {
    expect(buildSystemPrompt()).toContain(TABLE_SYNTAX);
    const visitor = await buildVisitorSystemPrompt({
      toolId: null,
      query: "",
      now: new Date("2026-11-09T09:00:00Z"),
    });
    expect(visitor).toContain(TABLE_SYNTAX);
  });
});
