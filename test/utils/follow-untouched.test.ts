import { describe, expect, it } from "vitest";
import { followUntouched } from "@/lib/utils/follow-untouched";

describe("followUntouched", () => {
  const was = { title: "Login", owner: "Sara", tags: ["ux"] as string[] | undefined };

  it("brings the fields nobody typed in up to date and keeps the edited ones", () => {
    const draft = { ...was, title: "Log in" };
    const now = { title: "Sign in", owner: "Omar", tags: ["ux", "api"] };
    expect(followUntouched(draft, was, now)).toEqual({
      title: "Log in",
      owner: "Omar",
      tags: ["ux", "api"],
    });
  });

  it("empties a field that was cleared elsewhere", () => {
    expect(followUntouched(was, was, { ...was, tags: undefined }).tags).toBeUndefined();
  });

  it("gives back the same draft when nothing moved, or only what was edited did", () => {
    const draft = { ...was, title: "Log in" };
    expect(followUntouched(draft, was, { ...was })).toBe(draft);
    expect(followUntouched(draft, was, { ...was, title: "Sign in" })).toBe(draft);
  });
});
