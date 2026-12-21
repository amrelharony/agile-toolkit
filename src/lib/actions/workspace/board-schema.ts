/**
 * The CRUD schema of a cell board's cards (lib/boards' `BoardCard`): Open
 * Space's sessions and the product tree's leaves, each a card placed in a
 * column (`col`) and, on a board with rows, a row (`row`).
 *
 * Zod lives here, with the CRUD, so the board engine itself stays zod-free.
 * Imported only by CRUD entries in ./index.ts. `boardCardSchema` is the
 * element, so a CRUD can `.extend()` it with its own card fields;
 * `boardCardsSchema` is a list of plain cards. The lane ids follow
 * BOARD_LANE_ID_RE (workspace-types), the sectioned kit's section id shape.
 */

import { z } from "zod";
import { BOARD_LANE_ID_RE, HANDOFF_ROUTE_IDS, TOOL_TEXT_MAX } from "@/lib/stores/workspace-types";

// Mirrors the hand-off link schema of ./index.ts (workspace-types HandoffLink),
// less its `sent` and `seen` notes: only story-map cards' backlog links carry them.
const HandoffLinkSchema = z.object({
  route: z.enum(HANDOFF_ROUTE_IDS),
  targetId: z.string(),
  at: z.string(),
});

/** A board lane's id (a column's or a row's): a lowercase letter, then up to 31 lowercase letters, digits or hyphens. */
export const BoardLaneIdSchema = z
  .string()
  .regex(BOARD_LANE_ID_RE, "a lane id, such as near or room-b");

/**
 * One card: `text` at most `textMax`, `note` at most `noteMax`, its column
 * (null: in the tray), its row on a board with rows, its place in its cell,
 * a ranked board's shift (−2 to 2), the built-in card it is (`ref`), its
 * owner and where it was sent.
 */
export function boardCardSchema(opts: { textMax: number; noteMax: number }) {
  return z.object({
    id: z.string().min(1).max(64),
    text: z.string().max(opts.textMax),
    note: z.string().max(opts.noteMax).optional(),
    col: BoardLaneIdSchema.nullable().describe("Its column's id; null: in the tray."),
    row: BoardLaneIdSchema.nullable()
      .optional()
      .describe("Its row's id, on a board with rows; null: not placed."),
    order: z.number().int().min(0).describe("Its place in its cell, 0 first."),
    shift: z.number().int().min(-2).max(2).optional().describe("A ranked board's shift, −2 to 2."),
    ref: z.string().max(80).optional().describe("The built-in card it is."),
    owner: z
      .string()
      .max(TOOL_TEXT_MAX.short)
      .optional()
      .describe("Who owns it: the roster's spelling when they're on the team."),
    sentTo: z
      .array(HandoffLinkSchema)
      .optional()
      .describe("Where it was sent: one link per route."),
  });
}

/** At most `max` cards, each `boardCardSchema(opts)`, every id once. */
export function boardCardsSchema(opts: { max: number; textMax: number; noteMax: number }) {
  return z
    .array(boardCardSchema(opts))
    .max(opts.max)
    .refine((cards) => new Set(cards.map((c) => c.id)).size === cards.length, {
      message: "each card has its own id",
    });
}
