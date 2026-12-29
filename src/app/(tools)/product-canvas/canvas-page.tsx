"use client";

/**
 * The whole canvas as one page, small, above its boxes: every format laid out
 * the way its method draws it. A pane is painted once its box holds something
 * and dashed while it is empty; what is written in it shows as pen lines, one a
 * line, never as words. Hidden from readers: the boxes under it say it all.
 */

import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import { boxArt } from "@/lib/ink/drawings/options/product-canvas";
import { unpainted } from "@/lib/ink/unpainted";
import type { InkDrawing } from "@/lib/ink/types";
import { answerOf, formatOf, itemsOf } from "@/lib/product-canvas/model";
import type { ProductCanvas, ProductCanvasFormat } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { Echo, PALE_NOTE } from "./canvas-art";
import { FitPage, type FitHypotheses } from "./fit-page";

/** Handwriting nobody is meant to read, stretched to each line's length. */
const SCRIBBLES = [
  "M0.5 3.4Q4 1.4 8 3.2Q13 5 18 2.8Q24 1.2 31 3.6Q39 5 47 2.6Q56 1.4 64 3.4Q74 5 83 2.8Q92 1.6 99.5 3.2",
  "M0.5 2.8Q6 5 12 3Q18 1.2 25 3.4Q33 5 42 2.6Q50 1.4 59 3.4Q67 4.8 76 2.6Q87 1.4 99.5 3.4",
  "M0.5 3Q9 1.4 16 3.4Q22 4.8 29 2.8Q38 1.2 46 3.2Q55 5 65 3Q73 1.4 81 3.2Q90 4.8 99.5 2.8",
];

function Scribble({ width, seed, dotted }: { width: number; seed: number; dotted?: boolean }) {
  return (
    <svg
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      className="block h-1.5 shrink-0 overflow-visible"
      style={{ width: `${width}%` }}
      focusable="false"
    >
      <path
        className={cn("ink-rule", dotted ? "ink-tone-sub" : "ink-tone-ink")}
        d={dotted ? "M0.5 3H99.5" : SCRIBBLES[seed % SCRIBBLES.length]}
        strokeWidth={dotted ? 1.4 : 1.6}
        strokeDasharray={dotted ? "0.1 4.5" : undefined}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Printed as it stands: a browser leaves plain backgrounds off the paper. */
const DOT = "h-1 w-1 shrink-0 rounded-full bg-text print:[print-color-adjust:exact]";

/** How much of its row a line this long takes. */
const reach = (text: string) => Math.max(28, Math.min(100, Math.round(text.trim().length * 1.7)));

/** What a box holds, as pen lines: one for each line of a list, a paragraph run over a few. */
function Written({
  texts,
  prose,
  most,
}: {
  texts: readonly string[];
  prose: boolean;
  most: number;
}) {
  if (texts.length === 0) return null;
  if (prose) {
    const long = texts.join(" ").length;
    const rows = Math.max(1, Math.min(most, Math.ceil(long / 48)));
    return (
      <span className="block space-y-1.5" data-written={texts.length}>
        {Array.from({ length: rows }, (_, i) => (
          <Scribble
            key={i}
            seed={i + long}
            width={i < rows - 1 ? 100 : reach("x".repeat(Math.min(48, long - 48 * (rows - 1))))}
          />
        ))}
      </span>
    );
  }
  const shown = texts.length > most ? most - 1 : texts.length;
  return (
    <span className="block space-y-1.5" data-written={texts.length}>
      {texts.slice(0, shown).map((t, i) => (
        <span key={i} className="flex items-center gap-1">
          <span className={DOT} />
          <span className="min-w-0 flex-1">
            <Scribble seed={i + t.length} width={reach(t)} />
          </span>
        </span>
      ))}
      {shown < texts.length && (
        <span className="flex gap-1 pl-2">
          {[0, 1, 2].map((d) => (
            <span key={d} className={DOT} />
          ))}
        </span>
      )}
    </span>
  );
}

function PanePicture({ drawing, there }: { drawing: InkDrawing; there: boolean }) {
  return (
    <InkArt
      drawing={there ? drawing : unpainted(drawing)}
      still
      prints
      className={cn("h-7 w-7 shrink-0", !there && "opacity-60")}
    />
  );
}

interface Pane {
  /** The boxes it stands for: one, or a group that shares a pane. */
  boxes: readonly string[];
  /** Its place in the page's twelve columns, each class written out. */
  place: string;
  art?: string;
  /** How many lines fit. Default 3. */
  most?: number;
}

const THIRD = "col-span-4";
const PAGES: Partial<Record<ProductCanvasFormat, readonly Pane[]>> = {
  "vision-board": [
    { boxes: ["vision"], place: "col-span-12" },
    { boxes: ["who"], place: "col-span-3", most: 5 },
    { boxes: ["needs"], place: "col-span-3", most: 5 },
    { boxes: ["product"], place: "col-span-3", most: 5 },
    { boxes: ["gains"], place: "col-span-3", most: 5 },
    {
      boxes: [
        "pitch-name",
        "pitch-who",
        "pitch-need",
        "pitch-benefit",
        "pitch-today",
        "pitch-difference",
      ],
      place: "col-span-9",
      art: "our-quote",
    },
    { boxes: ["questions"], place: "col-span-3" },
  ],
  "lean-ux": [
    { boxes: ["problem"], place: THIRD },
    { boxes: ["solutions"], place: "col-span-4 row-span-2", most: 7 },
    { boxes: ["outcomes"], place: THIRD },
    { boxes: ["users"], place: THIRD },
    { boxes: ["benefits"], place: THIRD },
    { boxes: ["hypotheses"], place: THIRD },
    { boxes: ["learn-first"], place: THIRD },
    { boxes: ["smallest-test"], place: THIRD },
    { boxes: ["questions"], place: "col-span-12" },
  ],
  idea: [
    { boxes: ["problem"], place: "col-span-6" },
    { boxes: ["idea"], place: "col-span-6" },
    { boxes: ["who"], place: THIRD },
    { boxes: ["today"], place: THIRD },
    { boxes: ["gain"], place: THIRD },
    { boxes: ["signal"], place: THIRD },
    { boxes: ["why-us"], place: THIRD },
    { boxes: ["cost"], place: THIRD },
    { boxes: ["questions"], place: "col-span-12" },
  ],
  "business-case": [
    { boxes: ["epic"], place: "col-span-12" },
    { boxes: ["expect"], place: THIRD },
    { boxes: ["signs"], place: THIRD },
    { boxes: ["outcomes"], place: THIRD },
    { boxes: ["must-be-true"], place: THIRD },
    { boxes: ["in-scope"], place: THIRD },
    { boxes: ["out-of-scope"], place: THIRD },
    { boxes: ["mvp"], place: THIRD },
    { boxes: ["mvp-cost"], place: THIRD },
    { boxes: ["full-cost"], place: THIRD },
    { boxes: ["risks"], place: THIRD },
    { boxes: ["options"], place: THIRD },
    { boxes: ["questions"], place: THIRD },
  ],
  "shape-up": [
    { boxes: ["problem"], place: THIRD },
    { boxes: ["appetite"], place: "col-span-3" },
    { boxes: ["solution"], place: "col-span-5" },
    { boxes: ["rabbit-holes"], place: THIRD },
    { boxes: ["no-gos"], place: THIRD },
    { boxes: ["scopes"], place: THIRD, most: 5 },
    { boxes: ["questions"], place: "col-span-12" },
  ],
};

const FAQ_PANES: readonly Pane[] = [
  { boxes: ["customer-faq"], place: THIRD, most: 4 },
  { boxes: ["internal-faq"], place: THIRD, most: 4 },
  { boxes: ["questions"], place: THIRD, most: 4 },
];

const textsOf = (canvas: ProductCanvas, box: string) =>
  itemsOf(canvas, box)
    .map((i) => i.text)
    .filter((t) => t.trim());

function PaneBox({ canvas, pane }: { canvas: ProductCanvas; pane: Pane }) {
  const defs = formatOf(canvas).sections;
  const [first] = pane.boxes;
  const weeks = first === "appetite" ? (canvas.appetiteWeeks ?? 0) : null;
  const held = pane.boxes.map((b) => textsOf(canvas, b));
  const there = weeks !== null ? weeks > 0 : held.some((h) => h.length > 0);
  const art = weeks === null ? boxArt(canvas.format, pane.art ?? first) : undefined;
  let inside: ReactNode;
  if (weeks !== null) {
    // A coin a week: the time the pitch may cost.
    inside = <Tally shape="coin" tone="warning" count={weeks} of={weeks || 3} limit={12} />;
  } else if (pane.boxes.length > 1) {
    inside = (
      <span className="grid grid-cols-3 gap-x-3 gap-y-2.5">
        {held.map((h, i) => (
          <Scribble
            key={pane.boxes[i]}
            seed={i}
            width={h.length ? reach(h.join(" ")) : 90}
            dotted={h.length === 0}
          />
        ))}
      </span>
    );
  } else {
    const kind = defs.find((d) => d.id === first)?.kind;
    inside = <Written texts={held[0]} prose={kind !== "list"} most={pane.most ?? 3} />;
  }
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1.5 p-2 @md:flex-row @md:gap-2.5",
        there ? "ink-note" : "rounded-md border-[1.5px] border-dashed border-sub",
        pane.place
      )}
      data-pane={pane.art ? "pitch" : first}
      data-filled={there ? "" : undefined}
    >
      {art && <PanePicture drawing={art} there={there} />}
      <div className={cn("min-w-0 flex-1", weeks === null && "@md:pt-1.5")}>{inside}</div>
    </div>
  );
}

/** A column of the front page: its picture, its lines, or dotted ones where there is nothing yet. */
function Column({ canvas, box }: { canvas: ProductCanvas; box: string }) {
  const texts = textsOf(canvas, box);
  const art = boxArt("pr-faq", box);
  return (
    <div
      className="min-w-0 space-y-1.5"
      data-pane={box}
      data-filled={texts.length ? "" : undefined}
    >
      {art && <PanePicture drawing={art} there={texts.length > 0} />}
      {texts.length > 0 ? (
        <Written texts={texts} prose most={5} />
      ) : (
        <>
          <Scribble seed={0} width={100} dotted />
          <Scribble seed={0} width={70} dotted />
        </>
      )}
    </div>
  );
}

/** The press release as the front page it would make. */
function FrontPage({ canvas }: { canvas: ProductCanvas }) {
  const [headline, subheading, date] = ["headline", "subheading", "launch-date"].map((b) =>
    answerOf(canvas, b)
  );
  return (
    <div className="ink-box space-y-3 p-3 @md:p-4">
      <div className="flex items-center gap-3">
        <span className="h-1 flex-1 border-y border-text" />
        {date && <Echo text={date} className="font-data text-xs text-sub" />}
        <span className="h-1 flex-1 border-y border-text" />
      </div>
      <div className="mx-auto max-w-xl space-y-1 text-center">
        {headline ? (
          <Echo
            text={headline}
            className="line-clamp-3 break-words font-display text-xl font-bold leading-snug text-text"
          />
        ) : (
          <div className="flex justify-center py-2">
            <Scribble seed={0} width={70} dotted />
          </div>
        )}
        {subheading && (
          <Echo text={subheading} className="line-clamp-2 break-words text-sm text-sub" />
        )}
      </div>
      <div className="grid grid-cols-3 gap-4 border-t border-text pt-3">
        {["summary", "problem", "solution"].map((b) => (
          <Column key={b} canvas={canvas} box={b} />
        ))}
      </div>
      <div className="grid grid-cols-4 gap-4 border-t border-border pt-3">
        {["our-quote", "how-to-start", "customer-quote", "call-to-action"].map((b) => (
          <Column key={b} canvas={canvas} box={b} />
        ))}
      </div>
    </div>
  );
}

export function CanvasPage({
  canvas,
  hypotheses,
}: {
  canvas: ProductCanvas;
  hypotheses?: FitHypotheses;
}) {
  const panes = canvas.format === "pr-faq" ? FAQ_PANES : PAGES[canvas.format];
  return (
    <div
      className="pointer-events-none space-y-2 @container"
      aria-hidden="true"
      data-canvas-page={canvas.format}
      style={PALE_NOTE}
    >
      {canvas.format === "pr-faq" && <FrontPage canvas={canvas} />}
      {canvas.format === "value-proposition" && <FitPage canvas={canvas} hypotheses={hypotheses} />}
      {panes && (
        <div className="grid auto-rows-[minmax(3.25rem,auto)] grid-cols-12 gap-2">
          {panes.map((p) => (
            <PaneBox key={p.boxes[0]} canvas={canvas} pane={p} />
          ))}
        </div>
      )}
    </div>
  );
}
