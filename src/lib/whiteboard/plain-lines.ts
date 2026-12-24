/**
 * A note's text as the lines it shows, for an export that can't carry rich
 * text: a paragraph, a heading or a line break starts a line, a list's item
 * keeps its bullet or number, tags go and entities read as characters.
 * Plain text is its own lines. The result is text, never HTML.
 */

/** Whether a note's text is the editor's markup: it starts with a tag. Anything else is plain text. */
export function isRichHtml(content: string): boolean {
  return typeof content === "string" && /^\s*<[a-z]/i.test(content);
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  apos: "'",
  nbsp: " ",
  "#160": " ",
};

const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#39|apos|nbsp|#160);/gi, (_, e: string) => {
    return ENTITIES[e.toLowerCase()];
  });

const LINE_TAGS = new Set(["p", "div", "h1", "h2", "h3", "li", "blockquote", "pre"]);

export function plainLines(content: string): string[] {
  if (!content) return [];
  if (!isRichHtml(content)) return content.split("\n");
  const lines: string[] = [];
  const lists: { ordered: boolean; count: number }[] = [];
  // Whether the last line is still to be written on (a new item's marker is
  // on it, and its own paragraph goes beside it).
  let open = false;
  const newLine = (start = "") => {
    lines.push(start);
    open = true;
  };
  for (const [, close, name, text] of Array.from(
    content.matchAll(/<(\/?)([a-z][a-z0-9]*)[^>]*>|([^<]+)/gi)
  )) {
    if (text !== undefined) {
      if (lines.length === 0) newLine();
      lines[lines.length - 1] += decode(text);
      open = false;
      continue;
    }
    const tag = name.toLowerCase();
    if (tag === "br") newLine();
    else if (tag === "ul" || tag === "ol") {
      if (close) lists.pop();
      else lists.push({ ordered: tag === "ol", count: 0 });
    } else if (tag === "li" && !close) {
      const list = lists[lists.length - 1];
      if (list) list.count += 1;
      const indent = "   ".repeat(Math.max(0, lists.length - 1));
      newLine(`${indent}${list?.ordered ? `${list.count}. ` : "• "}`);
    } else if (LINE_TAGS.has(tag)) {
      if (close) open = false;
      else if (!open) newLine();
    }
  }
  return lines;
}
