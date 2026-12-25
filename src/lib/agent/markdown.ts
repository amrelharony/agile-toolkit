/**
 * Tiny, safe markdown parser for agent chat replies. Covers the subset models
 * actually emit: headings, bullet and numbered lists (one level of nesting,
 * numbering kept), GFM pipe tables, quotes, rules, fenced code (with its
 * language), and inline **bold** / *italic* / `code` / [links](url).
 *
 * Pure (returns plain data, no React) so it's unit-testable; the <Markdown>
 * component maps the output to React elements. Because rendering never uses
 * dangerouslySetInnerHTML, any embedded HTML is shown as literal text (XSS-safe);
 * the only injection vector — a link href — is restricted to http(s)/mailto and
 * the site's own pages ("/retro") here, with anything else degraded to plain
 * text.
 *
 * Streaming: a reply is re-rendered on every chunk, so the text is cut into
 * segments at blank lines outside code fences (never inside a list that the
 * next lines continue), and `parseBlocks` with a cache (`createBlockCache`)
 * keeps each finished segment's blocks. Only the trailing segment, the one
 * still growing, is parsed again. Cutting there never changes the result:
 * every block the parser makes ends at such a blank line, so `parseBlocks`
 * without a cache is the same parse in one go.
 */

/**
 * `value` is the token's plain words, for whatever reads them out or names
 * something with them. `children` is there only when they hold tokens of their
 * own ("**[Retro](/retro)**"): the renderer draws those.
 */
export type InlineToken =
  | { type: "text"; value: string }
  | { type: "bold"; value: string; children?: InlineToken[] }
  | { type: "italic"; value: string; children?: InlineToken[] }
  | { type: "code"; value: string }
  | { type: "link"; value: string; href: string; internal?: true; children?: InlineToken[] };

/** One list item: its own text (first line, then continuation lines) and one level of nested lists. */
export interface ListItem {
  text: string;
  children?: ListBlock[];
}

export type ListBlock =
  | { type: "ul"; items: ListItem[] }
  /** `start` is the first item's own number, so "3. Three" renders as 3. */
  | { type: "ol"; start: number; items: ListItem[] };

/** A column's alignment from the table's separator row (`:--`, `:-:`, `--:`). */
export type TableAlign = "left" | "center" | "right" | null;

export type Block =
  | { type: "p"; text: string }
  | { type: "h"; text: string } // any heading level: the chat shows them all as h3
  | { type: "code"; text: string; lang?: string } // fenced code block
  | ListBlock
  | { type: "table"; head: string[]; align: TableAlign[]; rows: string[][] }
  | { type: "quote"; paragraphs: string[] }
  | { type: "hr" };

const SAFE_HREF = /^(https?:|mailto:)/i;
/**
 * A path on this site ("/retro", "/retro/abc?x=1"): one leading slash, never
 * two ("//evil.com" is another host) and never a slash then a backslash
 * ("/\evil.com", which browsers read as "//evil.com").
 */
const INTERNAL_HREF = /^\/(?![/\\])/;

// Order matters: code first so `**` inside a code span isn't treated as bold.
// Underscore italics are gated to word boundaries (CommonMark forbids
// intraword `_emphasis_`) so snake_case ids the model emits in prose — e.g.
// `workspace_sprint_create` (see system-prompt) — aren't split and italicized.
// A star with a space on its inner side is a multiplication sign ("people *
// days * focus"), and so is one after a digit, Arabic ones too ("5*3*2"):
// neither opens italics. Bold may hold single stars ("**a * b**"), and three
// are bold italic. A link's address may hold a balanced pair of brackets
// ("/wiki/Scrum_(software)"); without a balance it ends at the first closing one.
const INLINE_RE =
  /(`[^`]+`)|(\*\*[^*]+?\*\*|\*\*\*[^*]+?\*\*\*|\*\*(?!\s)(?:[^*]|\*(?!\*))+?(?<!\s)\*\*)|((?<![\d\u0660-\u0669])\*(?!\s)[^*\n]+?(?<!\s)\*|(?<![A-Za-z0-9])_[^_\n]+?_(?![A-Za-z0-9]))|(\[[^\]]+\]\((?:(?:[^()\s]|\([^()\s]*\))+|[^)\s]+)\))/;

/** The inside of a bold, an italic or a link's label: its plain words, and its own tokens if it has any. */
function inner(text: string): { value: string; children?: InlineToken[] } {
  const children = tokenizeInline(text);
  const value = children.map((t) => t.value).join("");
  return children.some((t) => t.type !== "text") ? { value, children } : { value };
}

/** Split a line of text into inline tokens (bold/italic/code/link/text). */
export function tokenizeInline(text: string): InlineToken[] {
  const out: InlineToken[] = [];
  let rest = text;
  while (rest.length > 0) {
    const m = INLINE_RE.exec(rest);
    if (!m) {
      out.push({ type: "text", value: rest });
      break;
    }
    if (m.index > 0) out.push({ type: "text", value: rest.slice(0, m.index) });
    const tok = m[0];
    if (tok.startsWith("`")) {
      out.push({ type: "code", value: tok.slice(1, -1) });
    } else if (tok.startsWith("**")) {
      out.push({ type: "bold", ...inner(tok.slice(2, -2)) });
    } else if (tok.startsWith("*") || tok.startsWith("_")) {
      out.push({ type: "italic", ...inner(tok.slice(1, -1)) });
    } else {
      const lm = /^\[([^\]]+)\]\((\S+)\)$/.exec(tok);
      if (lm && INTERNAL_HREF.test(lm[2])) {
        out.push({ type: "link", ...inner(lm[1]), href: lm[2], internal: true });
      } else if (lm && SAFE_HREF.test(lm[2])) {
        out.push({ type: "link", ...inner(lm[1]), href: lm[2] });
      } else {
        out.push({ type: "text", value: tok }); // unsafe / malformed → literal
      }
    }
    rest = rest.slice(m.index + tok.length);
  }
  return out;
}

// ── Line shapes ─────────────────────────────────────────────────────────

/** A list item line: indent, marker ("-", "*", "+", "1." or "1)"), then its text. */
const LIST_RE = /^([ \t]*)(?:[-*+]|(\d{1,9})[.)])[ \t]+(.*)$/;
const HEADING_RE = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
/** Three or more of one of -, * or _, with nothing else but spaces. */
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE_RE = /^ {0,3}>/;
/** One cell of a table's separator row. */
const SEP_CELL_RE = /^:?-+:?$/;
/** A fence's language, kept only when it looks like one ("ts", "c++", "objective-c"). */
const LANG_RE = /^[A-Za-z0-9_+#.-]{1,24}$/;

const isBlank = (line: string) => line.trim() === "";

/** Leading whitespace width, a tab counting to the next multiple of 4. */
function indentOf(line: string): number {
  let w = 0;
  for (const ch of line) {
    if (ch === " ") w += 1;
    else if (ch === "\t") w += 4 - (w % 4);
    else break;
  }
  return w;
}

interface Marker {
  indent: number;
  ordered: boolean;
  num: number;
  text: string;
}

function listMarker(line: string): Marker | null {
  const m = LIST_RE.exec(line);
  if (!m) return null;
  return {
    indent: indentOf(m[1]),
    ordered: m[2] !== undefined,
    num: m[2] !== undefined ? parseInt(m[2], 10) : 0,
    text: m[3],
  };
}

interface Fence {
  indent: number;
  char: string;
  len: number;
  lang?: string;
}

/**
 * The fence a line opens: ``` or ~~~ (3 or more), with an optional language.
 * At any indent, since models indent a step's code under its list item (the
 * chat has no indented code blocks, so nothing else claims the indent).
 */
function openFence(line: string): Fence | null {
  const m = /^([ \t]*)(`{3,}|~{3,})(.*)$/.exec(line);
  if (!m) return null;
  const info = m[3].trim();
  if (m[2][0] === "`" && info.includes("`")) return null; // CommonMark: not a fence
  const word = info.split(/\s+/)[0] ?? "";
  return {
    indent: indentOf(m[1]),
    char: m[2][0],
    len: m[2].length,
    lang: LANG_RE.test(word) ? word : undefined,
  };
}

function closesFence(line: string, fence: Fence): boolean {
  const t = line.trim();
  let n = 0;
  while (n < t.length && t[n] === fence.char) n++;
  return n >= fence.len && t.slice(n).trim() === "";
}

/** `line` without up to `cols` columns of its leading whitespace. */
function dedent(line: string, cols: number): string {
  let w = 0;
  let k = 0;
  while (k < line.length && w < cols && (line[k] === " " || line[k] === "\t")) {
    w += line[k] === "\t" ? 4 - (w % 4) : 1;
    k++;
  }
  return line.slice(k);
}

/** A table row's cells: split on unescaped pipes, outside `code`, edge pipes dropped. */
function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\" && s[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (ch === "`" && s.indexOf("`", i + 1) !== -1) {
      const end = s.indexOf("`", i + 1);
      cur += s.slice(i, end + 1).replace(/\\\|/g, "|");
      i = end;
    } else if (ch === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

interface TableHead {
  head: string[];
  align: TableAlign[];
  /**
   * Blank header cells dropped past the separator's count ("| A | B | |"
   * over "|---|---|"): columns the rows may still fill, which the table
   * keeps once a row has words in one (parseSegment).
   */
  spare: number;
}

/**
 * The header and column alignments of a table that lines `i` and `i + 1`
 * open, or null when they don't open one: a header row with a pipe, then a
 * separator row with a pipe whose cells are all dashes (an optional colon at
 * either end).
 *
 * Models miscount cells, so the two rows need not match. Trailing empty
 * separator cells are dropped, and so is a last cell that is only a colon
 * (a cell still being written, ":" before ":--"). Trailing empty header
 * cells beyond the separator's count ("| A | B | |" over "|---|---|") are
 * dropped too, but counted as `spare`, so a row that fills one keeps it.
 * A longer separator says how many columns there are: the header gets blank
 * cells up to its count (drawn with words for a screen reader), so no row
 * loses a cell the model wrote; each column is aligned by its separator
 * cell. A shorter separator leaves the header's cells as the columns,
 * aligned by default where it has no cell.
 *
 * Three cases are trusted only once a line follows the separator in the
 * same block, because while a reply streams the separator is still being
 * written and the table must not show and then turn back into text or
 * change its columns: a separator shorter than its header, a header with
 * spare blank cells past it (the separator may still grow to cover them),
 * and a header with a pipe inside a cell. The blank
 * line after a block is never part of a segment, so it doesn't count as
 * that line: the answer stays the same however the reply is cut.
 */
function tableHead(lines: string[], i: number): TableHead | null {
  const headLine = lines[i];
  const sepLine = lines[i + 1];
  if (sepLine === undefined || !headLine.includes("|") || !sepLine.includes("|")) return null;
  const sep = splitRow(sepLine);
  while (sep.length > 0 && sep[sep.length - 1] === "") sep.pop();
  if (sep.length > 0 && sep[sep.length - 1] === ":") sep.pop();
  if (sep.length === 0 || !sep.every((c) => SEP_CELL_RE.test(c))) return null;
  const head = splitRow(headLine);
  let spare = 0;
  while (head.length > sep.length && head[head.length - 1] === "") {
    head.pop();
    spare++;
  }
  const lineAfter = () => {
    const after = lines[i + 2];
    return after !== undefined && !isBlank(after);
  };
  // A header cell with a pipe in it is most likely cells a stray backtick
  // ran together ("it`s | B | `C`"). Short of its separator, as a table it
  // would hide the columns after it, so it stays text, as it always has.
  // Not short yet, it waits for the separator to be done, as it may still
  // grow past the header.
  if (head.some((c) => c.includes("|"))) {
    if (head.length < sep.length || !lineAfter()) return null;
  }
  while (head.length < sep.length) head.push("");
  if ((sep.length < head.length || spare > 0) && !lineAfter()) return null;
  return { head, align: head.map((_, j) => alignOf(sep[j] ?? "")), spare };
}

function isTableStart(lines: string[], i: number): boolean {
  return tableHead(lines, i) !== null;
}

/**
 * A cell that opens with an amount once its stars, ticks and spaces are
 * gone: a digit in any script, after an optional sign, currency, bracket or
 * "about" mark ("3", "**8**", "-2.5%", "$12", "(5)", "~3", "5 points",
 * "15 minutes", "5/8", "٥"). Words come first in a header cell, so a cell
 * like this is data. (Built from a string: the TypeScript target takes no
 * "u" flag in a literal, as in chat-view's LETTER.)
 */
const AMOUNT_CELL_RE = new RegExp("^[(~≈±+\\-−<>≤≥$€£¥]*\\p{Nd}", "u");

/**
 * Inside a table, whether line `i` opens a new one, so two tables with no
 * blank line between them stay two. Rows can look like a header and a
 * separator, so each of these keeps the rows in the table they are in:
 *
 * - The separator line isn't done yet: no line follows it in the block. A
 *   row still being written ("| --- | -2 points |" at "| --- | -") can read
 *   as a separator, and the table it would start must not show and then go
 *   again. As in tableHead, the blank line after a block doesn't count.
 * - The would-be header fits the table it is in (no more cells than
 *   `room`, the table's widest row) and has a cell that opens with an
 *   amount, so it is data: models put a separator line above a totals row
 *   ("| Search | 5 points |" over "|---|---|" over "| **Total** | **8
 *   points** |"), and may miscount that separator's cells. A would-be header
 *   wider than the table is a new table's, whatever it holds, so none of its
 *   columns is cut.
 * - The would-be separator is written with spaces and has only one or two
 *   dashes in each cell ("| - | - |", "| -- | -- |"), the usual way to say
 *   "nothing here". The same short dashes written tight ("|-|-|") are a
 *   separator, as models write those too.
 */
function startsNextTable(lines: string[], i: number, room: number): boolean {
  const after = lines[i + 2];
  if (after === undefined || isBlank(after) || !isTableStart(lines, i)) return false;
  const sepLine = lines[i + 1].trim();
  const nothingHere =
    /\s/.test(sepLine) && splitRow(sepLine).every((c) => c === "" || /^-{1,2}$/.test(c));
  if (nothingHere) return false;
  const cells = splitRow(lines[i]);
  while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
  if (cells.length > room) return true;
  const isAmount = (cell: string) => AMOUNT_CELL_RE.test(cell.replace(/[*_`\s]/g, ""));
  return !cells.some(isAmount);
}

/** Whether a line under a table is a list item, which ends the table, rather than a row. */
function endsTableAsListItem(line: string): boolean {
  const mk = listMarker(line);
  return mk !== null && !mk.text.startsWith("|");
}

function alignOf(cell: string): TableAlign {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return null;
}

/** A line that starts a block of its own, so it ends a paragraph, a list or a table. */
function startsBlock(lines: string[], i: number): boolean {
  const line = lines[i];
  return (
    openFence(line) !== null ||
    HR_RE.test(line) ||
    HEADING_RE.test(line) ||
    QUOTE_RE.test(line) ||
    isTableStart(lines, i)
  );
}

/**
 * After a blank line, whether `line` carries on a list whose items sit at
 * `base`: a sibling item of the same kind, a nested item, or a continuation
 * line indented under an item. A rule or a fence never does.
 */
function continuesList(line: string, base: number, ordered: boolean): boolean {
  if (openFence(line) || HR_RE.test(line)) return false;
  const mk = listMarker(line);
  if (mk) return mk.indent >= base + 2 || mk.ordered === ordered;
  return indentOf(line) >= base + 2;
}

function nextNonBlank(lines: string[], from: number): number {
  for (let j = from; j < lines.length; j++) if (!isBlank(lines[j])) return j;
  return -1;
}

const normalize = (src: string) => src.replace(/\r\n?/g, "\n");

// ── Segments ────────────────────────────────────────────────────────────

/**
 * Cut a reply at blank lines that end every block: outside code fences, and
 * not where the next line could carry on a list. The list check errs on the
 * side of keeping lines together (its base is the least indent of any item
 * since the list began, and any item continues it), so it never splits a
 * list the parser would continue; keeping too much together only costs
 * caching.
 */
export function splitSegments(src: string): string[] {
  const lines = normalize(src).split("\n");
  const segments: string[] = [];
  let buf: string[] = [];
  let fence: Fence | null = null;
  let listBase: number | null = null;
  const flush = () => {
    if (buf.length) segments.push(buf.join("\n"));
    buf = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      buf.push(line);
      if (closesFence(line, fence)) fence = null;
      continue;
    }
    const opened = openFence(line);
    if (opened) {
      fence = opened;
      listBase = null;
      buf.push(line);
      continue;
    }
    if (isBlank(line)) {
      if (listBase !== null) {
        const j = nextNonBlank(lines, i + 1);
        const next = j === -1 ? "" : lines[j];
        if (
          j !== -1 &&
          !openFence(next) &&
          !HR_RE.test(next) &&
          (listMarker(next) !== null || indentOf(next) >= listBase + 2)
        ) {
          buf.push(line);
          continue;
        }
      }
      flush();
      listBase = null;
      continue;
    }
    const mk = listMarker(line);
    if (mk) listBase = listBase === null ? mk.indent : Math.min(listBase, mk.indent);
    else if (listBase !== null && indentOf(line) < listBase + 2) listBase = null;
    buf.push(line);
  }
  flush();
  return segments;
}

// ── Blocks ──────────────────────────────────────────────────────────────

/**
 * A list from line `start`, which is an item. Items of the same kind
 * at the first item's indent are siblings, even across blank lines (a loose
 * list); a change of kind there starts a new list. Items indented 2 or more
 * spaces further are one nested level (deeper ones join it). Other lines
 * indented that far continue the item above. Anything else ends the list.
 */
function parseList(lines: string[], start: number): { block: ListBlock; next: number } {
  const first = listMarker(lines[start]) as Marker;
  const base = first.indent;
  const items: ListItem[] = [];
  let item: ListItem | null = null;
  let nested: { block: ListBlock; indent: number; item: ListItem | null } | null = null;
  let gap = false; // a blank line came before this one, inside the list
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      const j = nextNonBlank(lines, i);
      if (j === -1 || !continuesList(lines[j], base, first.ordered)) break;
      gap = true;
      i = j;
      continue;
    }
    if (i !== start && startsBlock(lines, i)) break;
    const mk = listMarker(line);
    if (mk && mk.indent < base + 2) {
      if (mk.ordered !== first.ordered) break;
      item = { text: mk.text };
      items.push(item);
      nested = null;
    } else if (mk && item) {
      if (!nested || (nested.block.type === "ol") !== mk.ordered) {
        const block: ListBlock = mk.ordered
          ? { type: "ol", start: mk.num, items: [] }
          : { type: "ul", items: [] };
        nested = { block, indent: mk.indent, item: null };
        (item.children ??= []).push(block);
      }
      nested.item = { text: mk.text };
      nested.block.items.push(nested.item);
    } else if (item && indentOf(line) >= base + 2) {
      const target = nested?.item && indentOf(line) >= nested.indent + 2 ? nested.item : item;
      target.text += (gap ? "\n\n" : "\n") + line.trim();
    } else {
      break;
    }
    gap = false;
    i++;
  }
  const block: ListBlock = first.ordered
    ? { type: "ol", start: first.num, items }
    : { type: "ul", items };
  return { block, next: i };
}

/**
 * Parse one segment (or any text, uncut and uncached) into blocks, before
 * numberLists. Exported so a test can check that cutting a reply into
 * segments never changes what it parses to.
 */
export function parseSegment(src: string): Block[] {
  const lines = normalize(src).split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (isBlank(line)) {
      i++;
      continue;
    }

    const fence = openFence(line);
    if (fence) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !closesFence(lines[i], fence)) {
        // Drop up to the fence's own indent from each line (CommonMark).
        buf.push(dedent(lines[i], fence.indent));
        i++;
      }
      i++; // consume closing fence (if present)
      blocks.push(
        fence.lang
          ? { type: "code", text: buf.join("\n"), lang: fence.lang }
          : { type: "code", text: buf.join("\n") }
      );
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    const h = HEADING_RE.exec(line);
    if (h) {
      blocks.push({ type: "h", text: h[1] });
      i++;
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const paragraphs: string[] = [];
      let para: string[] = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) {
        // Nested quotes ("> > x") flatten into this one.
        const inner = lines[i].replace(/^(?: {0,3}> ?)+/, "");
        if (isBlank(inner)) {
          if (para.length) paragraphs.push(para.join("\n"));
          para = [];
        } else {
          para.push(inner.trim());
        }
        i++;
      }
      if (para.length) paragraphs.push(para.join("\n"));
      if (paragraphs.length) blocks.push({ type: "quote", paragraphs });
      continue;
    }

    const table = tableHead(lines, i);
    if (table) {
      const { spare } = table;
      let { head, align } = table;
      // The widest a row may run: the header's cells and its spare blank ones.
      const room = head.length + spare;
      let rows: string[][] = [];
      i += 2;
      // A row needs a pipe. A list item ends the table even with one (GFM),
      // and so does the next table's header. A "marker" whose text opens
      // with a pipe is a cell ("- | Daily", a lone dash for "nothing here"
      // in a table with no edge pipes), since no list item starts that way.
      while (
        i < lines.length &&
        !isBlank(lines[i]) &&
        lines[i].includes("|") &&
        !openFence(lines[i]) &&
        !HEADING_RE.test(lines[i]) &&
        !QUOTE_RE.test(lines[i]) &&
        !endsTableAsListItem(lines[i]) &&
        !startsNextTable(lines, i, room)
      ) {
        // A long row loses its extras past the header's spare cells (GFM).
        rows.push(splitRow(lines[i]).slice(0, room));
        i++;
      }
      // A spare blank header cell stays a column when some row fills it,
      // so no words a row wrote are cut; then every row is padded to the
      // header with empty cells.
      let width = head.length;
      for (const row of rows) {
        for (let j = row.length - 1; j >= width; j--) {
          if (row[j] !== "") {
            width = j + 1;
            break;
          }
        }
      }
      if (width > head.length) {
        head = [...head, ...Array<string>(width - head.length).fill("")];
        align = [...align, ...Array<TableAlign>(width - align.length).fill(null)];
      }
      rows = rows.map((row) => {
        const cells = row.slice(0, width);
        while (cells.length < width) cells.push("");
        return cells;
      });
      blocks.push({ type: "table", head, align, rows });
      continue;
    }

    if (listMarker(line)) {
      const { block, next } = parseList(lines, i);
      blocks.push(block);
      i = next;
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      !isBlank(lines[i]) &&
      !listMarker(lines[i]) &&
      !startsBlock(lines, i)
    ) {
      para.push(lines[i]);
      i++;
    }
    if (para.length === 0) {
      // Defensive: a line no rule above took. Show it as text, never loop.
      para.push(lines[i]);
      i++;
    }
    blocks.push({ type: "p", text: para.join("\n") });
  }
  return blocks;
}

/**
 * Numbering across a reply. A numbered list already starts at its first
 * item's own number ("2. Then" after a paragraph renders as 2). When a
 * model numbers every step "1." and puts text between the steps, each step
 * is a one-item list that starts at the same number as the one before:
 * that one carries on the count (1, 2, 3, not 1, 1, 1). Only paragraphs,
 * code, quotes and tables may sit between them. Changed lists are new
 * objects; the parsed ones are never mutated, since the parser's cache shares
 * them.
 */
export function numberLists(blocks: Block[]): Block[] {
  let prev: { written: number; start: number; count: number } | null = null;
  return blocks.map((b) => {
    if (b.type === "ol") {
      const carry = prev !== null && prev.count === 1 && b.start === prev.written;
      const start = carry && prev ? prev.start + 1 : b.start;
      prev = { written: b.start, start, count: b.items.length };
      return start === b.start ? b : { ...b, start };
    }
    if (b.type !== "p" && b.type !== "code" && b.type !== "quote" && b.type !== "table") {
      prev = null;
    }
    return b;
  });
}

/**
 * The blocks of each segment from the last parse, so a streaming reply
 * re-parses only the segment still growing. Each parse keeps only the
 * segments it saw, so the cache never outgrows one reply.
 */
export interface BlockCache {
  segments: Map<string, Block[]>;
}

export function createBlockCache(): BlockCache {
  return { segments: new Map() };
}

/**
 * Parse text into block-level markdown structures. With a cache, a segment
 * parsed last time is reused rather than parsed again; the result is the
 * same either way.
 */
export function parseBlocks(src: string, cache?: BlockCache): Block[] {
  if (!cache) return numberLists(splitSegments(src).flatMap(parseSegment));
  const seen = new Map<string, Block[]>();
  const blocks: Block[] = [];
  for (const segment of splitSegments(src)) {
    const parsed = seen.get(segment) ?? cache.segments.get(segment) ?? parseSegment(segment);
    seen.set(segment, parsed);
    blocks.push(...parsed);
  }
  cache.segments = seen;
  return numberLists(blocks);
}

/** A parser with its own cache: `parseBlocks` for one streaming reply. */
export function createBlockParser(): (src: string) => Block[] {
  const cache = createBlockCache();
  return (src) => parseBlocks(src, cache);
}

// ── Direction ───────────────────────────────────────────────────────────

/** Letters of right-to-left scripts: Hebrew, Arabic, Syriac, Thaana, NKo and their presentation forms. */
const RTL_LETTER = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
/** Letters of the common left-to-right scripts: Latin, Greek, Cyrillic. */
const LTR_LETTER = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;

/**
 * The direction of the first strong letter, as `dir="auto"` would find it,
 * or undefined when there is none. The renderer gives a table this, because
 * `dir="auto"` on the table would skip its cells (they carry their own).
 */
export function textDirection(text: string): "rtl" | "ltr" | undefined {
  for (const ch of text) {
    if (RTL_LETTER.test(ch)) return "rtl";
    if (LTR_LETTER.test(ch)) return "ltr";
  }
  return undefined;
}
