import { describe, expect, it } from "vitest";
import { editedOver } from "@/lib/utils/edited-over";

interface Item {
  id: string;
  text: string;
  owner?: string;
  tags?: string[];
}

describe("editedOver", () => {
  const opened: Item = { id: "a", text: "Book a room", owner: "Mona", tags: ["x"] };

  it("writes what the form changed and keeps what changed since in another tab", () => {
    const now: Item = { id: "a", text: "Book a room", owner: "Omar", tags: ["x"] };
    const edited: Item = { ...opened, text: "Book the big room", tags: ["x"] };
    expect(editedOver(now, opened, edited)).toEqual({
      id: "a",
      text: "Book the big room",
      owner: "Omar",
      tags: ["x"],
    });
  });

  it("takes the form's words for a field changed in both", () => {
    const now: Item = { ...opened, text: "Changed elsewhere" };
    expect(editedOver(now, opened, { ...opened, text: "Changed here" }).text).toBe("Changed here");
  });

  it("removes a field edited to nothing, and only that one", () => {
    const edited: Item = { id: "a", text: "Book a room", tags: ["x"] };
    const out = editedOver({ ...opened, text: "Changed elsewhere" }, opened, edited);
    expect(out).toEqual({ id: "a", text: "Changed elsewhere", tags: ["x"] });
    expect("owner" in out).toBe(false);
  });

  it("changes neither record it was given", () => {
    const now: Item = { ...opened };
    editedOver(now, opened, { ...opened, owner: undefined });
    expect(now).toEqual(opened);
  });
});
