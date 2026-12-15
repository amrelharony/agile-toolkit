import type { Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { rowsToTable } from "@/lib/whiteboard/csv-to-table";
import { gridLayout, TIDY_GAP } from "@/lib/whiteboard/layout";
import { embedKindOf, stickyContent, type PastedText } from "@/lib/whiteboard/paste-text";
import { STICKY_DEFAULT } from "../constants";
import {
  asNewObject,
  CARD_DEFAULT,
  centredRect,
  EMBED_DEFAULT,
  makeCard,
  makeEmbed,
  makeSticky,
  nextInBatch,
  type CreateContext,
} from "./create-object";
import { embedIframeUrl } from "./object-render-utils";
import type { StickyStyle } from "./tool-styles";

/** What a paste of plain text made, and what to say about it. */
export interface PastedObjects {
  objects: WhiteboardObject[];
  /** The Undo toast's words: "Added 12 stickies". */
  label: string;
  /** The activity line: "Pasted 12 stickies". */
  summary: string;
}

/** How many objects `paste` makes: the z range to claim. */
export function pastedCount(paste: PastedText): number {
  if (paste.kind === "none") return 0;
  return paste.kind === "lines" ? paste.lines.length : 1;
}

const EMBED_NAMES: Record<NonNullable<ReturnType<typeof embedKindOf>>, string> = {
  youtube: "YouTube",
  loom: "Loom",
  figma: "Figma",
};

const stickies = (n: number) => `${n} ${n === 1 ? "sticky" : "stickies"}`;

/**
 * The objects a paste of plain text makes (lib/whiteboard/paste-text reads
 * what the text is), centred on `at`, through the one creation path
 * (lib/create-object): stamped with who pastes them (`ctx.author`) and z
 * from `ctx.z` on (claim pastedCount of them first).
 *
 *   - lines: a sticky each, in the remembered sticky style, as a grid of
 *     √n columns rounded up, TIDY_GAP apart (Tidy up's), in their order;
 *   - a table: a table, its first row the header;
 *   - a link: an embed of a YouTube, Loom or Figma link the embed can
 *     show, else a card titled with its site, the link under it.
 */
export function objectsFromPaste(
  paste: PastedText,
  at: Vec2,
  ctx: CreateContext,
  sticky: StickyStyle
): PastedObjects | null {
  switch (paste.kind) {
    case "none":
      return null;
    case "lines": {
      const n = paste.lines.length;
      const cols = Math.ceil(Math.sqrt(n));
      const rows = Math.ceil(n / cols);
      const { w, h } = STICKY_DEFAULT;
      const spots = gridLayout(
        paste.lines.map((_, i) => ({ id: String(i), w, h })),
        {
          cols,
          gap: TIDY_GAP,
          originX: at.x - (cols * w + (cols - 1) * TIDY_GAP) / 2,
          originY: at.y - (rows * h + (rows - 1) * TIDY_GAP) / 2,
        }
      );
      const objects = paste.lines.map((line, i) =>
        makeSticky(
          nextInBatch(ctx, i),
          { ...spots[String(i)], w, h },
          { content: stickyContent(line), style: sticky }
        )
      );
      const cut = paste.dropped > 0 ? `, the first ${n} of ${n + paste.dropped} lines` : "";
      return {
        objects,
        label: `Added ${stickies(n)}${cut}`,
        summary: `Pasted ${stickies(n)}`,
      };
    }
    case "table": {
      const built = rowsToTable(paste.rows, ctx.boardId, { x: 0, y: 0 }, { headerRow: true });
      if (!built) return null;
      const table = asNewObject({ ...built, x: at.x - built.w / 2, y: at.y - built.h / 2 }, ctx);
      const kept = paste.rows.length;
      const cut = paste.dropped > 0 ? `, the first ${kept} of ${kept + paste.dropped} rows` : "";
      return { objects: [table], label: `Added a table${cut}`, summary: "Pasted a table" };
    }
    case "url": {
      const kind = embedKindOf(paste.url);
      if (kind && embedIframeUrl(paste.url, kind)) {
        return {
          objects: [makeEmbed(ctx, centredRect(at, EMBED_DEFAULT), paste.url, kind)],
          label: `Added a ${EMBED_NAMES[kind]} embed`,
          summary: `Pasted a ${EMBED_NAMES[kind]} link`,
        };
      }
      const site = new URL(paste.url).hostname.replace(/^www\./i, "");
      return {
        objects: [
          makeCard(ctx, centredRect(at, CARD_DEFAULT), { title: site, description: paste.url }),
        ],
        label: "Added a link card",
        summary: "Pasted a link",
      };
    }
  }
}
