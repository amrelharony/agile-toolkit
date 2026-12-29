import { Fragment, type ReactNode } from "react";
import { InkTick } from "@/components/ink/ink-tick";

/**
 * Renders the Markdown the tools export (lib per tool: `markdown.ts`) as
 * React elements — never as HTML, so a snapshot link can't inject markup.
 *
 * Supports what those exports emit: `#`–`###` headings, paragraphs, `-`/`*`
 * and `1.` lists (nested by two spaces), `- [ ]` / `- [x]` checklists, GFM
 * tables (with `<br>` inside cells), `>` quotes, `---` rules, ``` code
 * fences, and inline **bold**, *italic*, ~~crossed out~~, `code` and
 * [links](https://…) to http(s) or relative URLs. A mark a tool escaped (`\_`, see ESCAPING_TOOLS)
 * is that character. Anything else is shown as text.
 */

type Block =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "paragraph"; text: string }
  | { type: "quote"; text: string }
  | { type: "rule" }
  | { type: "code"; text: string }
  | { type: "list"; ordered: boolean; items: ListItem[] }
  | { type: "table"; header: string[]; rows: string[][] };

interface ListItem {
  text: string;
  checked?: boolean;
  children: ListItem[];
}

const LIST_RE = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
const CHECK_RE = /^\[( |x|X)\]\s+(.*)$/;
/** Opens a code fence: three backticks or more, then at most its language. */
const FENCE_RE = /^ {0,3}(`{3,})[^`]*$/;

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && s[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (s[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

const isSeparator = (line: string) =>
  /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

export function parseMarkdown(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      blocks.push({ type: "heading", level: h[1].length as 1 | 2 | 3, text: h[2].trim() });
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }
    const fence = FENCE_RE.exec(line);
    if (fence) {
      // Only a run as long as the opening one closes it, or the end of the
      // text: a tool opens with a longer one when the lines hold backticks.
      const closes = (l: string) =>
        /^ {0,3}`{3,}\s*$/.test(l) && l.trim().length >= fence[1].length;
      const code: string[] = [];
      i++;
      while (i < lines.length && !closes(lines[i])) code.push(lines[i++]);
      i++;
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    if (line.trim().startsWith("|") && i + 1 < lines.length && isSeparator(lines[i + 1])) {
      const header = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", header, rows });
      continue;
    }
    if (line.startsWith(">")) {
      const parts: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        parts.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ type: "quote", text: parts.join(" ") });
      continue;
    }
    const lm = LIST_RE.exec(line);
    if (lm) {
      const ordered = /\d+\./.test(lm[2]);
      const root: ListItem[] = [];
      const stack: { indent: number; items: ListItem[] }[] = [
        { indent: lm[1].length, items: root },
      ];
      while (i < lines.length) {
        const m = LIST_RE.exec(lines[i]);
        if (!m) {
          // A wrapped continuation line belongs to the previous item.
          if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && stack[stack.length - 1].items.length) {
            const items = stack[stack.length - 1].items;
            items[items.length - 1].text += ` ${lines[i].trim()}`;
            i++;
            continue;
          }
          break;
        }
        const indent = m[1].length;
        while (stack.length > 1 && indent < stack[stack.length - 1].indent) stack.pop();
        const top = stack[stack.length - 1];
        const check = CHECK_RE.exec(m[3]);
        const item: ListItem = {
          text: check ? check[2] : m[3],
          checked: check ? check[1].toLowerCase() === "x" : undefined,
          children: [],
        };
        if (indent > top.indent && top.items.length) {
          const parent = top.items[top.items.length - 1];
          parent.children.push(item);
          stack.push({ indent, items: parent.children });
        } else {
          top.items.push(item);
        }
        i++;
      }
      blocks.push({ type: "list", ordered, items: root });
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3})\s/.test(lines[i]) &&
      !LIST_RE.test(lines[i]) &&
      !lines[i].startsWith(">") &&
      !FENCE_RE.test(lines[i]) &&
      !(lines[i].trim().startsWith("|") && i + 1 < lines.length && isSeparator(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "paragraph", text: para.join(" ") });
  }
  return blocks;
}

function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^https?:\/\//i.test(h)) return h;
  if (h.startsWith("/") && !h.startsWith("//")) return h;
  return null;
}

/*
 * The inline marks. The exports write people's text as it was typed, so a mark
 * inside a word is the word's own: user_id, checkout_v2_rollout, 2*3. Only one
 * at a word's edge opens or closes bold or italics, and what is between may
 * hold others ("_(owner: team_id)_"). Nor does one open them in a path or a
 * pattern: right after a slash ("src/*.ts"), or, for italics, right before a
 * character that ends something ("(*)", "*.ts", "_.map").
 *
 * Built with the constructor, like the canvas mention regexes: the Unicode
 * flag needs a newer compile target than ours. The length keeps a link full
 * of opening marks from holding up the page.
 */
const WORD = String.raw`\p{L}\p{M}\p{N}_*`;
const inlineRe = (escaped: boolean) => {
  const emphasis = (mark: string, notFirst: string) =>
    String.raw`(?<![${WORD}/])${mark}(?!${notFirst}|${mark})(.{1,2000}?)(?<![\s${
      escaped ? String.raw`\\` : ""
    }])${mark}(?![${WORD}])`;
  return new RegExp(
    [
      // The backslash a tool put before a mark is dropped. Every tool puts one
      // before a "|".
      escaped ? String.raw`\\([\\\x60*_[\]#<>|-])` : String.raw`\\(\|)`,
      "`([^`]+)`",
      String.raw`\[((?:\\.|[^\]\\]){1,2000})\]\(([^)\s]+)\)`,
      String.raw`<br\s*\/?>`,
      emphasis(String.raw`\*\*`, String.raw`\s`),
      emphasis(String.raw`\*`, String.raw`[\s),.;:/\]}]`),
      emphasis("_", String.raw`[\s),.;:/\]}]`),
      emphasis("~~", String.raw`\s`),
    ].join("|"),
    "gu"
  );
};
const TYPED_RE = inlineRe(false);
const ESCAPED_RE = inlineRe(true);

/**
 * The tools whose exports put a backslash before each mark in people's text
 * (`order\_id`). The others write the text as typed, so a backslash there is
 * one somebody typed (\\server\share) and stays.
 */
export const ESCAPING_TOOLS: ReadonlySet<string> = new Set([
  "audience-wall",
  "card-decks",
  "hiring-kit",
  "quiz",
  "sm-notebook",
  "team-time",
]);

/** Inline formatting: **bold**, *italic*, ~~crossed out~~, `code`, [text](url), <br>. */
export function renderInline(text: string, keyPrefix = "i", escaped = false): ReactNode[] {
  const out: ReactNode[] = [];
  // Its own copy: the inside of a mark is read by this function too.
  const re = new RegExp(escaped ? ESCAPED_RE : TYPED_RE);
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyPrefix}-${n++}`;
    if (m[1] !== undefined) out.push(m[1]);
    else if (m[2] !== undefined)
      out.push(
        <code key={key} className="rounded bg-surface px-1 font-mono text-xs">
          {m[2]}
        </code>
      );
    else if (m[3] !== undefined) {
      const href = safeHref(m[4]);
      out.push(
        href ? (
          <a
            key={key}
            href={href}
            className="text-accent underline-offset-2 hover:underline"
            rel="noopener noreferrer"
          >
            {renderInline(m[3], key, escaped)}
          </a>
        ) : (
          <Fragment key={key}>{renderInline(m[3], key, escaped)}</Fragment>
        )
      );
    } else if (m[0].startsWith("<br")) out.push(<br key={key} />);
    else if (m[5] !== undefined)
      out.push(<strong key={key}>{renderInline(m[5], key, escaped)}</strong>);
    else if (m[8] !== undefined) out.push(<del key={key}>{renderInline(m[8], key, escaped)}</del>);
    else out.push(<em key={key}>{renderInline(m[6] ?? m[7], key, escaped)}</em>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function List({
  items,
  ordered,
  depth,
  escaped,
}: {
  items: ListItem[];
  ordered: boolean;
  depth: number;
  escaped: boolean;
}) {
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag
      className={`${ordered ? "list-decimal" : "list-disc"} space-y-1 pl-5 ${depth ? "mt-1" : ""}`}
    >
      {items.map((it, idx) => (
        <li
          key={idx}
          className={
            it.checked !== undefined ? "list-none -ml-5 flex items-start gap-2" : undefined
          }
        >
          {it.checked !== undefined && (
            <span
              aria-hidden="true"
              className="relative mt-[0.2rem] h-4 w-4 shrink-0 rounded-[3px_4px_3px_5px] border-[1.5px] border-text/70 bg-card"
            >
              {it.checked && (
                <InkTick still prints className="absolute -right-1.5 -top-1.5 h-5 w-5" />
              )}
            </span>
          )}
          {/* min-w-0: in a checklist row this span is a flex item, which
              otherwise refuses to shrink below a long URL's width. */}
          <span className="min-w-0">
            {it.checked !== undefined && (
              <span className="sr-only">{it.checked ? "Done: " : "To do: "}</span>
            )}
            {renderInline(it.text, `li${depth}-${idx}`, escaped)}
            {it.children.length > 0 && (
              <List items={it.children} ordered={false} depth={depth + 1} escaped={escaped} />
            )}
          </span>
        </li>
      ))}
    </Tag>
  );
}

/** `escaped`: the Markdown is from one of ESCAPING_TOOLS. */
export function MarkdownView({
  markdown,
  escaped = false,
}: {
  markdown: string;
  escaped?: boolean;
}) {
  const blocks = parseMarkdown(markdown);
  // break-words: a long unbroken token (a Docs/Drive ID, a hash, a bare URL)
  // in a shared board wraps instead of widening the page on a phone, the way
  // the tools' own card text does. Tables reset it below and keep scrolling.
  return (
    <div className="min-w-0 space-y-4 break-words text-sm leading-relaxed text-text">
      {blocks.map((b, idx) => {
        switch (b.type) {
          case "heading": {
            const cls =
              b.level === 1
                ? "font-display text-xl font-bold"
                : b.level === 2
                  ? "font-display text-base font-semibold pt-2"
                  : "text-sm font-semibold";
            const H = (b.level === 1 ? "h2" : b.level === 2 ? "h3" : "h4") as "h2" | "h3" | "h4";
            return (
              <H key={idx} className={cls}>
                {renderInline(b.text, `h${idx}`, escaped)}
              </H>
            );
          }
          case "paragraph":
            return <p key={idx}>{renderInline(b.text, `p${idx}`, escaped)}</p>;
          case "quote":
            return (
              <blockquote key={idx} className="border-l-2 border-accent/50 pl-3 text-sub">
                {renderInline(b.text, `q${idx}`, escaped)}
              </blockquote>
            );
          case "code":
            return (
              <pre key={idx} className="whitespace-pre-wrap rounded-lg bg-surface p-3 text-xs">
                <code className="font-mono">{b.text}</code>
              </pre>
            );
          case "rule":
            return <hr key={idx} className="border-border" />;
          case "list":
            return (
              <List key={idx} items={b.items} ordered={b.ordered} depth={0} escaped={escaped} />
            );
          case "table":
            return (
              <div
                key={idx}
                className="overflow-x-auto break-normal rounded-lg border border-border"
              >
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface text-xs text-sub">
                    <tr>
                      {b.header.map((c, ci) => (
                        <th key={ci} scope="col" className="px-3 py-2 font-semibold">
                          {renderInline(c, `th${idx}-${ci}`, escaped)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, ri) => (
                      <tr key={ri} className="border-t border-border align-top">
                        {row.map((c, ci) => (
                          <td key={ci} className="px-3 py-2">
                            {renderInline(c, `td${idx}-${ri}-${ci}`, escaped)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
