import { describe, expect, it } from "vitest";

/**
 * A copy is a new object, made by whoever pastes or duplicates it
 * (lib/whiteboard/clipboard with lib/whiteboard/object-author): it takes
 * their stamp, and never keeps the original's maker or last writer, whose
 * ids would otherwise decide which peers accept its removal later.
 */

import { copyObjects, duplicateObjects, readClipboardObjects } from "@/lib/whiteboard/clipboard";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { stickyFixture } from "./object-fixtures";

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
