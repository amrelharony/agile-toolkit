import { describe, expect, it } from "vitest";

/**
 * A copy is a new object, made by whoever pastes or duplicates it
 * (lib/whiteboard/clipboard with lib/whiteboard/object-author): it takes
 * their stamp, and never keeps the original's maker or last writer, whose
 * ids would otherwise decide which peers accept its removal later. Nor a
 * sticky's stamped dot-vote count: the room voted on the original.
 */

import { copyObjects, duplicateObjects, readClipboardObjects } from "@/lib/whiteboard/clipboard";
import { asNewObject } from "@/app/(tools)/canvas/lib/create-object";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { stickyFixture } from "./object-fixtures";

const voted = (): WhiteboardObject => ({ ...theirs(), dotVotes: 4 }) as WhiteboardObject;

const theirs = (): WhiteboardObject => ({
  ...stickyFixture({ id: "s1", boardId: "b1", x: 100, y: 100 }),
  createdBy: "ada",
  createdByName: "Ada",
  updatedBy: "grace",
});

describe("a duplicate", () => {
  it("is the duplicater's, with neither the maker nor the last writer of the original", () => {
    const [copy] = duplicateObjects([theirs()], "b1", { id: "me", name: "Me" });
    expect(copy.id).not.toBe("s1");
    expect(copy).toMatchObject({ createdBy: "me", createdByName: "Me", version: 1 });
    expect(copy).not.toHaveProperty("updatedBy");
  });

  it("has no maker of its own with no author (receivers record the sender)", () => {
    const [copy] = duplicateObjects([theirs()], "b1");
    expect(copy).not.toHaveProperty("createdBy");
    expect(copy).not.toHaveProperty("createdByName");
    expect(copy).not.toHaveProperty("updatedBy");
  });
});

describe("a paste", () => {
  it("is the paster's, on another board too", async () => {
    await copyObjects([theirs()]);
    const [copy] = await readClipboardObjects("b2", { author: { id: "me" } });
    expect(copy).toMatchObject({ boardId: "b2", createdBy: "me" });
    expect(copy).not.toHaveProperty("createdByName");
    expect(copy).not.toHaveProperty("updatedBy");
  });

  it("at a point is the paster's as well", async () => {
    await copyObjects([theirs()]);
    const [copy] = await readClipboardObjects("b1", {
      pasteAt: { x: 500, y: 500 },
      author: { id: "me", name: "Me" },
    });
    expect(copy).toMatchObject({ createdBy: "me", createdByName: "Me" });
    expect(copy.x + copy.w / 2).toBe(500);
  });
});

describe("a copy of a voted sticky", () => {
  it("leaves its count on the original: duplicate, paste, or a saved template", async () => {
    const original = voted();
    const [dup] = duplicateObjects([original], "b1", { id: "me" });
    expect(dup).not.toHaveProperty("dotVotes");
    await copyObjects([original]);
    const [pasted] = await readClipboardObjects("b1", { author: { id: "me" } });
    expect(pasted).not.toHaveProperty("dotVotes");
    const fromTemplate = asNewObject(original, {
      id: "t1",
      boardId: "b2",
      z: 1,
      author: { id: "me" },
      now: "2026-12-15T00:00:00.000Z",
    });
    expect(fromTemplate).not.toHaveProperty("dotVotes");
    // The original keeps it, and the copy the rest of the sticky.
    expect(original).toMatchObject({ dotVotes: 4 });
    expect(dup).toMatchObject({ type: "sticky", content: "Hello sticky" });
  });
});
