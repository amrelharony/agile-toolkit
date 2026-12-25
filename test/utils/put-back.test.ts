import { describe, expect, it } from "vitest";
import { putBack } from "@/lib/utils/put-back";

/** Undo takes back its own change, and nothing done after it. */

interface Item {
  title: string;
  status: string;
  closedOn?: string;
  tags?: string[];
}

const was: Item = { title: "Login", status: "open", tags: ["web"] };
const saved: Item = { title: "Login", status: "closed", closedOn: "2026-12-24", tags: ["web"] };

describe("putBack", () => {
  it("puts back every field the change wrote, and drops the ones it added", () => {
    const back = putBack(saved, was, saved);
    expect(back).toEqual(was);
    expect("closedOn" in back).toBe(false);
  });

  it("keeps what was done since, on the same fields and on others", () => {
    const now: Item = { ...saved, title: "Sign in", closedOn: "2026-12-20", tags: [] };
    expect(putBack(now, was, saved)).toEqual({
      title: "Sign in",
      status: "open",
      closedOn: "2026-12-20",
      tags: [],
    });
  });

  it("leaves a field alone that the save wrote as it already was", () => {
    // An edit form saves every field, also the ones nobody typed in.
    const edited: Item = { ...was, title: "Sign in" };
    const now: Item = { ...edited, status: "closed" };
    expect(putBack(now, was, edited)).toEqual({ ...was, status: "closed" });
  });

  it("knows its own save when the account hands it back with its keys in another order", () => {
    // Amr changed the title meanwhile: the row the pull stores is jsonb's copy.
    type Move = { at: string; to: string };
    const before: { title: string; log: Move[] } = { title: "Login", log: [] };
    const after = { ...before, log: [{ to: "done", at: "2026-12-24" }] };
    const now = { title: "Sign in", log: [{ at: "2026-12-24", to: "done" }] };
    expect(putBack(now, before, after)).toEqual({ title: "Sign in", log: [] });
  });

  it("tells the caller when a field was changed again since, not when it reads as before", () => {
    let kept = 0;
    const heard = (now: Item, keys?: (keyof Item)[]) => {
      kept = 0;
      putBack(now, was, saved, keys, () => kept++);
      return kept;
    };
    expect(heard({ ...saved, closedOn: "2026-12-20", status: "blocked" })).toBe(1);
    expect(heard({ ...saved, closedOn: "2026-12-20" }, ["status"])).toBe(0);
    expect(heard({ ...saved, title: "Sign in" })).toBe(0);
    expect(heard(was)).toBe(0);
  });

  it("looks only at the fields it is given, and hands back the same record when none apply", () => {
    expect(putBack(saved, was, saved, ["closedOn"])).toEqual({ ...was, status: "closed" });
    expect(putBack(saved, was, saved, ["title"])).toBe(saved);
  });
});
