"use client";

/**
 * Renders the safe markdown subset (see lib/agent/markdown) as React elements —
 * never dangerouslySetInnerHTML, so it's XSS-safe by construction.
 *
 * - Tables sit in a region that scrolls sideways and takes focus, so a
 *   keyboard can scroll it; cells are `font-data` with quiet `border-rule`
 *   lines (DNA-SPEC section 4). Each region is named for its own columns, and
 *   numbered when an earlier table in the reply has those columns too, so two
 *   tables in one reply are not two landmarks with one name. A blank header
 *   cell says so to a screen reader rather than being an empty th.
 * - In a table cell, and only there, a line break tag ("<br>", which models
 *   write to stack items in one cell, or the slip "</br>") breaks the line.
 *   The text is split at the tag, never parsed, so every other tag still
 *   shows as text.
 * - Headings at any level are h3: the panel's own title is the h2.
 * - Text blocks carry `dir="auto"`, so an Arabic reply reads right to left.
 *   A list carries it on the ul/ol rather than on each li, so the logical
 *   `ps-5` padding and the markers follow the list's direction: an li with
 *   its own direction would hang its marker outside the list's padding, and
 *   `dir="auto"` on the list would skip every li that had one. A table takes
 *   its header's direction (column order) and each cell its own.
 * - Code keeps its fence's language as `data-lang` and a small label; code
 *   fences and inline code chips are always left to right.
 * - An external link has an icon and "(opens in a new tab)" for screen readers.
 * - Each block renders through a memo, and the parser keeps finished blocks
 *   (parseBlocks with a cache), so while a reply streams only its last block
 *   re-renders.
 * - `lead` letters a reply's opening sentence (DNA-SPEC section 5) inside its
 *   first paragraph, in Shantell at a rem size, as strip-parts' AmrBalloon
 *   letters its own: lib/agent/chat-view decides it (findLead), by character
 *   position, so once given it never moves as the reply streams on. Inline
 *   code in it stays `font-data`. It is drawn in the paragraph rather than
 *   cut off the source, because the words after it, parsed alone, could read
 *   as a list or a heading.
 * - ChatLink is the link to the site's own pages that every Amr chat surface
 *   uses: it closes the phone's sheet on its way.
 */

import { Fragment } from "react";
import Link from "@/components/motion/transition-link";
import { parseBlocks, tokenizeInline } from "@/lib/agent/markdown";
import { memo, useMemo, useState, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import {
  createBlockCache,
  textDirection,
  type Block,
  type InlineToken,
  type ListBlock,
  type ListItem,
  type TableAlign,
} from "@/lib/agent/markdown";
import { useAmrPanel } from "./mascot/panel-context";

/**
 * A line break tag as models write one in a cell: <br>, <br/> or <br />, or
 * the slip </br>, in any case.
 */
const BR_TAG = /<\/?br\s*\/?>/i;

/** Text with a break drawn at each line break tag. Split as text, never parsed as HTML. */
function withBreaks(text: string): ReactNode {
  const parts = text.split(BR_TAG);
  if (parts.length === 1) return text;
  return parts.map((part, k) => (
    <Fragment key={k}>
      {k > 0 ? <br /> : null}
      {part}
    </Fragment>
  ));
}

/**
 * A link to one of the site's own pages, in the same tab. No prefetch: the
 * model writes these paths (and tool results or pasted text can steer it), so
 * nothing is fetched until a click. Beside a floating panel the chat stays
 * open across the navigation; the phone's sheet covers the page, so there it
 * closes on its way (Amr's panel context), and while the sheet's Back marker
 * is the newest history entry the page replaces it.
 *
 * Exported for every link to the site's own pages inside an Amr chat surface
 * (a reply's links here, a step's or a note's), so each one closes the sheet
 * the same way.
 */
export function ChatLink({ href, children }: { href: string; children: ReactNode }) {
  const panel = useAmrPanel();
  const sheet = panel.layout === "sheet";
  return (
    <Link
      href={href}
      prefetch={false}
      replace={sheet && panel.replaceOnNavigate}
      onClick={sheet ? panel.onNavigate : undefined}
      className="text-accent underline underline-offset-2"
    >
      {children}
    </Link>
  );
}

/**
 * A line of inline markdown. With `breaks` (a table cell), line break tags in
 * its words, link labels included, break the line; a code chip keeps its
 * tags as text, since it shows what to type.
 */
function Inline({ text, breaks = false }: { text: string; breaks?: boolean }) {
  return <InlineTokens tokens={tokenizeInline(text)} breaks={breaks} />;
}

function InlineTokens({ tokens, breaks }: { tokens: InlineToken[]; breaks: boolean }) {
  const words = (value: string) => (breaks ? withBreaks(value) : value);
  /** What a bold, an italic or a link shows: the tokens inside it, or its plain words. */
  const inside = (t: { value: string; children?: InlineToken[] }) =>
    t.children ? <InlineTokens tokens={t.children} breaks={breaks} /> : words(t.value);
  return (
    <>
      {tokens.map((t, i) => {
        switch (t.type) {
          case "bold":
            return <strong key={i}>{inside(t)}</strong>;
          case "italic":
            return <em key={i}>{inside(t)}</em>;
          case "code":
            // On the reply's card a chip needs its own ground and line to show.
            // Its own direction isolates it, so in a right-to-left reply
            // `.env` stays `.env` and the text around it keeps its order.
            return (
              <code
                key={i}
                dir="ltr"
                className="rounded border border-rule bg-surface-deep px-1 py-0.5 font-data text-[0.85em]"
              >
                {t.value}
              </code>
            );
          case "link":
            // The site's own pages open here, in the same tab (ChatLink);
            // anything else opens a new tab.
            if (t.internal) {
              return (
                <ChatLink key={i} href={t.href}>
                  {inside(t)}
                </ChatLink>
              );
            }
            // A mail link hands off to the mail app: no new tab to announce.
            if (/^mailto:/i.test(t.href)) {
              return (
                <a key={i} href={t.href} className="text-accent underline underline-offset-2">
                  {inside(t)}
                </a>
              );
            }
            return (
              <a
                key={i}
                href={t.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent underline underline-offset-2"
              >
                {/* A no-break space keeps the icon with the last word and
                    spaces the hidden words from the link's own. */}
                {inside(t)}
                {" "}
                <ExternalLink aria-hidden="true" className="inline-block h-3 w-3 align-baseline" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            );
          default:
            return <Fragment key={i}>{words(t.value)}</Fragment>;
        }
      })}
    </>
  );
}

function ItemView({ item }: { item: ListItem }) {
  return (
    <li className="whitespace-pre-wrap break-words">
      <Inline text={item.text} />
      {item.children?.map((list, k) => (
        <ListView key={k} list={list} nested />
      ))}
    </li>
  );
}

function ListView({ list, nested = false }: { list: ListBlock; nested?: boolean }) {
  const items = list.items.map((item, j) => <ItemView key={j} item={item} />);
  const space = nested ? "mt-0.5 space-y-0.5 ps-5" : "space-y-0.5 ps-5";
  if (list.type === "ol") {
    return (
      <ol dir="auto" start={list.start} className={`list-decimal ${space}`}>
        {items}
      </ol>
    );
  }
  return (
    <ul dir="auto" className={`${nested ? "list-[circle]" : "list-disc"} ${space}`}>
      {items}
    </ul>
  );
}

const ALIGN: Record<NonNullable<TableAlign>, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

/** A header cell's plain words: no stars, ticks or link brackets, and a space for a line break tag. */
function cellWords(cell: string): string {
  return tokenizeInline(cell)
    .map((t) => (t.type === "code" ? t.value : t.value.split(BR_TAG).join(" ")))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The name of a table's scrolling region: "Table: Tool, Use, scrolls
 * sideways", from its header's words, so each table is a landmark of its
 * own. Blank header cells are left out, and a header with no words at all
 * gets the plain name, "Table, scrolls sideways". With `ordinal`, the table's
 * place in the reply goes after "Table" ("Table 3: Pros, Cons, ...").
 */
function tableRegionLabel(head: string[], ordinal?: number): string {
  const words = head.map(cellWords).filter(Boolean);
  const table = ordinal === undefined ? "Table" : `Table ${ordinal}`;
  return words.length
    ? `${table}: ${words.join(", ")}, scrolls sideways`
    : `${table}, scrolls sideways`;
}

/**
 * Each block's region name when it is a table, undefined otherwise. A table
 * whose columns an earlier table in the reply already named (a "Pros | Cons"
 * table for each of two options) is numbered by its place among the reply's
 * tables, so the two names differ. A name depends only on the tables before
 * it, so the first keeps its plain name and no name changes when a later
 * table streams in.
 */
function tableLabels(blocks: Block[]): (string | undefined)[] {
  const seen = new Set<string>();
  let count = 0;
  return blocks.map((block) => {
    if (block.type !== "table") return undefined;
    count++;
    const label = tableRegionLabel(block.head);
    if (seen.has(label)) return tableRegionLabel(block.head, count);
    seen.add(label);
    return label;
  });
}

function TableView({ block, label }: { block: Extract<Block, { type: "table" }>; label?: string }) {
  const align = (j: number) => {
    const a = block.align[j];
    return a ? ALIGN[a] : "text-start";
  };
  return (
    <div
      role="region"
      aria-label={label ?? tableRegionLabel(block.head)}
      tabIndex={0}
      className="overflow-x-auto overscroll-x-contain"
    >
      <table
        dir={textDirection(block.head.join(" "))}
        className="min-w-full border-collapse font-data text-xs"
      >
        <thead>
          <tr>
            {block.head.map((cell, j) => (
              <th
                key={j}
                scope="col"
                dir="auto"
                className={`border border-rule bg-surface-deep px-2 py-1 align-top font-semibold ${align(j)}`}
              >
                {cell ? <Inline text={cell} breaks /> : <span className="sr-only">(blank)</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, k) => (
            <tr key={k}>
              {row.map((cell, j) => (
                <td
                  key={j}
                  dir="auto"
                  className={`border border-rule px-2 py-1 align-top ${align(j)}`}
                >
                  <Inline text={cell} breaks />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CodeView({ block }: { block: Extract<Block, { type: "code" }> }) {
  return (
    <div className="rounded-md border border-border bg-card">
      {block.lang ? (
        // The region's name says the language; this is the label for the eye.
        <div
          aria-hidden="true"
          className="border-b border-rule px-2 py-0.5 font-data text-xs text-sub"
        >
          {block.lang}
        </div>
      ) : null}
      <pre
        data-lang={block.lang}
        dir="ltr"
        role="region"
        aria-label={block.lang ? `Code, ${block.lang}, scrolls sideways` : "Code, scrolls sideways"}
        tabIndex={0}
        className="overflow-x-auto overscroll-x-contain p-2 text-xs"
      >
        <code className="font-data">{block.text}</code>
      </pre>
    </div>
  );
}

/**
 * A paragraph's text parted after the reply's lead: [the lead, the rest], or
 * null when the paragraph doesn't open with it once its leading spaces are
 * dropped (none given, or a lead for some other text).
 */
function cutLead(text: string, lead: string | null | undefined): [string, string] | null {
  if (!lead) return null;
  const at = text.length - text.replace(/^\s+/, "").length;
  return text.startsWith(lead, at) ? [lead, text.slice(at + lead.length)] : null;
}

/** A paragraph. With a lead, it opens lettered; the rest keeps its own spaces, so none is added. */
function ParagraphView({ text, lead }: { text: string; lead?: string | null }) {
  const cut = cutLead(text, lead);
  return (
    <p dir="auto" className="whitespace-pre-wrap break-words">
      {cut ? (
        <>
          {/* The face AmrBalloon gives its lead (comic/strip-parts.tsx). */}
          <span className="font-display text-[0.9375rem]" data-balloon-lead="">
            <Inline text={cut[0]} />
          </span>
          <Inline text={cut[1]} />
        </>
      ) : (
        <Inline text={text} />
      )}
    </p>
  );
}

const BlockView = memo(function BlockView({
  block,
  lead,
  label,
}: {
  block: Block;
  /** The reply's lead, given to its first block only: lettered when that block is a paragraph opening with it. */
  lead?: string | null;
  /** A table's region name (tableLabels), a string so the memo still skips an unchanged table. */
  label?: string;
}) {
  switch (block.type) {
    case "code":
      return <CodeView block={block} />;
    case "h":
      return (
        <h3 dir="auto" className="break-words text-sm font-semibold">
          <Inline text={block.text} />
        </h3>
      );
    case "ul":
    case "ol":
      return <ListView list={block} />;
    case "table":
      return <TableView block={block} label={label} />;
    case "quote":
      return (
        <blockquote dir="auto" className="space-y-1 border-s-2 border-rule ps-3 text-sub">
          {block.paragraphs.map((text, j) => (
            <p key={j} className="whitespace-pre-wrap break-words">
              <Inline text={text} />
            </p>
          ))}
        </blockquote>
      );
    case "hr":
      return <hr className="border-rule" />;
    default:
      return <ParagraphView text={block.text} lead={lead} />;
  }
});

export function Markdown({
  source,
  lead,
}: {
  source: string;
  /**
   * The reply's lettered lead as markdown source (lib/agent/chat-view
   * findLead): drawn in Shantell at the start of the first paragraph, which
   * must open with it. Left out, or null, nothing is lettered.
   */
  lead?: string | null;
}) {
  // One cache per reply: it keeps the finished blocks, so each streamed
  // chunk parses only the last one, and the memo skips the rest.
  const [cache] = useState(createBlockCache);
  const blocks = useMemo(() => parseBlocks(source, cache), [cache, source]);
  const labels = useMemo(() => tableLabels(blocks), [blocks]);
  return (
    <div className="space-y-2">
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} lead={i === 0 ? lead : undefined} label={labels[i]} />
      ))}
    </div>
  );
}
