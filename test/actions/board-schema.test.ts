/**
 * The CRUD schema of a cell board's cards (src/lib/actions/workspace/
 * board-schema.ts): the element a CRUD extends with its own card fields
 * (Open Space's sessions, the product tree's leaves), and a list of plain
 * cards. Lane ids have the sectioned kit's section id shape.
 */

import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  BoardLaneIdSchema,
  boardCardSchema,
  boardCardsSchema,
} from "@/lib/actions/workspace/board-schema";
import { SECTION_KEY_PATTERN } from "@/lib/actions/workspace/sectioned-schema";
import { SECTION_ID_PATTERN } from "@/lib/sectioned/model";
import { BOARD_LANE_ID_RE, TOOL_TEXT_MAX, type BoardCard } from "@/lib/stores/workspace-types";

const AT = "2026-11-30T09:00:00.000Z";

const CARD: BoardCard = {
  id: "card_1",
  text: "Pay by bank transfer",
  note: "Asked for by three shops.",
  col: "near",
  row: "payments",
  order: 2,
  shift: -1,
  ref: "starter-2",
  owner: "Bo",
  sentTo: [{ route: "backlog-story", targetId: "story_7", at: AT }],
};

const card = boardCardSchema({ textMax: 40, noteMax: 60 });
const ok = (v: unknown) => expect(card.safeParse(v).success, JSON.stringify(v)).toBe(true);
const bad = (v: unknown) => expect(card.safeParse(v).success, JSON.stringify(v)).toBe(false);

describe("a board card's schema", () => {
  it("keeps every field of a card", () => {
    const parsed = card.safeParse(CARD);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual(CARD);
  });

  it("takes lane ids of the sectioned kit's shape", () => {
    expect(BOARD_LANE_ID_RE.source).toBe(SECTION_ID_PATTERN.source);
    expect(BOARD_LANE_ID_RE.source).toBe(SECTION_KEY_PATTERN.source);
    expect(BoardLaneIdSchema.safeParse("room-b").success).toBe(true);
    for (const id of ["Room B", "1st", "", `a${"b".repeat(32)}`, "room_b"]) {
      expect(BoardLaneIdSchema.safeParse(id).success, id).toBe(false);
    }
    bad({ ...CARD, col: "Near" });
    bad({ ...CARD, row: "Pay ments" });
  });

  it("puts a card in the tray with a null column, and off every row with a null row", () => {
    ok({ id: "c", text: "T", col: null, order: 0 });
    ok({ id: "c", text: "T", col: null, row: null, order: 0 });
    bad({ id: "c", text: "T", order: 0 });
  });

  it("holds its caps: text and note as asked, a whole order from 0, a shift of −2 to 2", () => {
    ok({ ...CARD, text: "x".repeat(40), note: "x".repeat(60) });
    bad({ ...CARD, text: "x".repeat(41) });
    bad({ ...CARD, note: "x".repeat(61) });
    bad({ ...CARD, order: -1 });
    bad({ ...CARD, order: 1.5 });
    ok({ ...CARD, shift: 2 });
    bad({ ...CARD, shift: 3 });
    bad({ ...CARD, shift: -3 });
    bad({ ...CARD, shift: 0.5 });
    bad({ ...CARD, ref: "x".repeat(81) });
    bad({ ...CARD, owner: "x".repeat(TOOL_TEXT_MAX.short + 1) });
    bad({ ...CARD, id: "" });
    bad({ ...CARD, sentTo: [{ route: "nowhere", targetId: "x", at: AT }] });
  });

  it("extends with a tool's own card fields, keeping the card's", () => {
    const session = card.extend({ interest: z.number().int().min(0).max(999).optional() });
    const parsed = session.safeParse({ ...CARD, interest: 12 });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({ ...CARD, interest: 12 });
    expect(session.safeParse({ ...CARD, interest: 1000 }).success).toBe(false);
    expect(session.safeParse({ ...CARD, shift: 3, interest: 1 }).success).toBe(false);
  });
});

describe("a list of board cards", () => {
  const cards = boardCardsSchema({ max: 3, textMax: 40, noteMax: 60 });
  const at = (i: number): BoardCard => ({ ...CARD, id: `card_${i}`, order: i });

  it("takes at most `max` cards, each with its own id", () => {
    expect(cards.safeParse([at(1), at(2), at(3)]).success).toBe(true);
    expect(cards.safeParse([at(1), at(2), at(3), at(4)]).success).toBe(false);
    expect(cards.safeParse([at(1), { ...at(2), id: "card_1" }]).success).toBe(false);
    expect(cards.safeParse([]).success).toBe(true);
  });
});
