import { beforeEach, describe, expect, it } from "vitest";
import {
  EMPTY_FILL_DRAFT,
  FILL_DRAFT_KEY,
  claimFillDraft,
  fillProblems,
  hasFillDraft,
  hydrateFillDraft,
  makeFillReply,
  normalizeFillDraft,
  setFillDraft,
  useFillDraft,
  type FillDraft,
} from "@/lib/know-each-other/fill-draft";
import { defaultFillAsk, readReplyCode, type FillAsk } from "@/lib/know-each-other/pack";
import { KNOW_MAX } from "@/lib/stores/workspace-types";

/**
 * The fill-in page's draft: its rules (a name, each field within its cap
 * and refused over it, never cut; facts without "[brackets]"; at least one
 * thing filled in), the reply it makes, and the store that keeps one draft
 * per link in this tab's sessionStorage only.
 */

const ASK: FillAsk = { ...defaultFillAsk(), host: "Priya" };
const draft = (over: Partial<FillDraft> = {}): FillDraft => ({ ...EMPTY_FILL_DRAFT, ...over });

describe("the draft's rules", () => {
  it("asks for a name, and for at least one thing filled in", () => {
    expect(fillProblems(ASK, draft()).errors).toEqual({
      name: "Enter your name, so Priya knows whose answers these are.",
      entries: "Fill in at least one thing before you make your reply.",
    });
    expect(
      fillProblems({ ...ASK, host: null }, draft({ name: "x".repeat(KNOW_MAX.name + 1) })).errors
        .name
    ).toBe("Keep your name to 80 characters.");
  });

  it("refuses a field over its cap, or a fact with [brackets], and never cuts it", () => {
    const { errors } = fillProblems(
      ASK,
      draft({
        name: "Maya",
        manual: { "reach-me": "x".repeat(KNOW_MAX.answer + 1) },
        map: {
          fun: Array.from({ length: 7 }, (_, i) => `Thing ${i}`).join("\n"),
          joys: "x".repeat(KNOW_MAX.mapItem + 1),
        },
        facts: ["My [secret] fact", "y".repeat(KNOW_MAX.fact + 1)],
      })
    );
    expect(errors).toEqual({
      "manual:reach-me": "Keep this answer to 280 characters.",
      "map:fun": "Put up to 6 things on a branch.",
      "map:joys": "Keep each thing to 60 characters.",
      "fact:0": "Take out the [brackets].",
      "fact:1": "Keep each fact to 120 characters.",
    });
  });

  it("reads lines and text as one line each, hidden characters stripped, blanks dropped", () => {
    const { errors, reply } = fillProblems(
      ASK,
      draft({
        name: "  Ma‮ya ",
        manual: { "reach-me": " Chat\n first ", feedback: "   " },
        map: { fun: "Hiking\n\n  Baking  \n" },
        facts: ["", "I sail"],
        words: ["fair", "fair", "not-a-word", "honest"],
      })
    );
    expect(errors).toEqual({});
    expect(reply).toEqual({
      name: "Maya",
      manual: [{ headId: "reach-me", label: "Best ways to reach me", text: "Chat first" }],
      map: [{ headId: "fun", label: "What I do for fun", items: ["Hiking", "Baking"] }],
      facts: ["I sail"],
      words: { setId: "with-people", picks: ["fair", "honest"] },
    });
  });

  it("asks only the parts the link asks for", () => {
    const ask: FillAsk = { ...ASK, parts: ["facts"], manual: [], map: [], facts: 1 };
    const { reply } = fillProblems(
      ask,
      draft({ name: "Maya", manual: { "reach-me": "x" }, facts: ["One", "Two"], words: ["fair"] })
    );
    expect(reply).toEqual({ name: "Maya", facts: ["One"] });
  });

  it("makes the reply's code under the id given", () => {
    const made = makeFillReply(ASK, draft({ name: "Maya", facts: ["I sail"] }), "abcd1234");
    if (!made.ok) throw new Error("not made");
    expect(made.codes).toHaveLength(1);
    expect(readReplyCode(made.codes[0])).toEqual({
      id: "abcd1234",
      total: 1,
      reply: made.reply,
    });
    expect(makeFillReply(ASK, draft(), "abcd1234")).toMatchObject({ ok: false });
  });
});

describe("the draft as stored", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    useFillDraft.setState({ packKey: null, draft: { ...EMPTY_FILL_DRAFT } });
  });

  it("rebuilds whatever was stored", () => {
    expect(normalizeFillDraft(null)).toEqual(EMPTY_FILL_DRAFT);
    expect(
      normalizeFillDraft({
        name: 4,
        manual: { a: "x", b: 2 },
        map: "nope",
        facts: ["a", 3, "b", "c", "d"],
        words: ["fair", "fair", 1, "a", "b", "c", "d"],
      })
    ).toEqual({
      name: "",
      manual: { a: "x" },
      map: {},
      facts: ["a", "", "b"],
      words: ["fair", "a", "b", "c"],
    });
    expect(hasFillDraft(EMPTY_FILL_DRAFT)).toBe(false);
    expect(hasFillDraft(draft({ words: ["fair"] }))).toBe(true);
  });

  it("keeps one draft per link, in this tab's sessionStorage only", async () => {
    await hydrateFillDraft();
    claimFillDraft(1);
    setFillDraft(1, (d) => ({ ...d, name: "Maya" }));
    expect(useFillDraft.getState()).toMatchObject({ packKey: 1, draft: { name: "Maya" } });
    expect(sessionStorage.getItem(FILL_DRAFT_KEY)).toContain("Maya");
    expect(localStorage.length).toBe(0);
    // The same link keeps it; another link starts afresh.
    claimFillDraft(1);
    expect(useFillDraft.getState().draft.name).toBe("Maya");
    claimFillDraft(2);
    expect(useFillDraft.getState()).toMatchObject({ packKey: 2, draft: { name: "" } });
  });

  it("reads a stored draft back clean", async () => {
    sessionStorage.setItem(
      FILL_DRAFT_KEY,
      JSON.stringify({ state: { packKey: 7, draft: { name: "Lee", facts: [1] } }, version: 0 })
    );
    await useFillDraft.persist.rehydrate();
    expect(useFillDraft.getState()).toEqual(
      expect.objectContaining({
        packKey: 7,
        draft: { ...EMPTY_FILL_DRAFT, name: "Lee", facts: [""] },
      })
    );
  });
});
