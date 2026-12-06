/**
 * tool.quick_vote.* (tools plan P1.4): Amr reads Quick Vote as the page
 * does (the round being set up, the formats, the saved results, totals
 * only) and sets up a round the host then runs. start_round is closed to
 * visitors (an open live room asks it next) and refuses over MCP; the reads
 * come from the user's synced row there.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const blobs = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetUserStateBlob: vi.fn(async (_u: string, key: string) => blobs.get(key) ?? null),
  };
});

import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/quick-vote";
import { hydrateQuickVote, useQuickVote, QUICK_VOTE_STORE_KEY } from "@/lib/quick-vote/store";
import { QUICK_VOTE_INITIAL } from "@/lib/quick-vote/state";
import { draftFromPreset } from "@/lib/quick-vote/draft";
import { presetById } from "@/lib/quick-vote/presets";
import { setQuickVoteRoom } from "@/lib/quick-vote/live-room";
import { buildExample } from "@/app/(tools)/quick-vote/example";

const ctx = (source: "agent" | "mcp" = "agent") => ({
  userId: "u1",
  source,
  squadProfileIds: [] as string[],
});

const run = async (name: string, params: Record<string, unknown> = {}, mcp = false) => {
  const action = registry.get(`tool.quick_vote.${name}`);
  if (!action) throw new Error(`no action ${name}`);
  const parsed = action.paramsSchema.parse(params);
  return (mcp ? action.mcpHandler!(parsed, ctx("mcp")) : action.handler(parsed, ctx())) as Promise<
    Record<string, unknown>
  >;
};

const example = buildExample(new Date("2026-11-12T12:00:00Z"));
// The example's rows, as the page would have stored them (example ids are only a prefix).
const results = example.results.map((r, i) => ({ ...r, id: `qvr-${i}` }));

beforeEach(async () => {
  blobs.clear();
  await hydrateQuickVote();
  useQuickVote.setState({ ...QUICK_VOTE_INITIAL });
});

describe("registration", () => {
  it("registers the four verbs with their categories, start_round closed to visitors", () => {
    expect(registry.get("tool.quick_vote.list_state")?.category).toBe("read");
    expect(registry.get("tool.quick_vote.list_presets")?.category).toBe("read");
    expect(registry.get("tool.quick_vote.list_results")?.category).toBe("read");
    const start = registry.get("tool.quick_vote.start_round");
    expect(start?.category).toBe("write");
    expect(start?.visitor).toBe(false);
    for (const name of ["list_state", "list_presets", "start_round", "list_results"]) {
      expect(registry.get(`tool.quick_vote.${name}`)?.mcpHandler, name).toBeTypeOf("function");
    }
  });
});

describe("list_presets", () => {
  it("lists every format with its kind, answers and threshold, plus the host's own", async () => {
    useQuickVote.setState({
      customPresets: example.customPresets.map((c) => ({ ...c, id: "mine" })),
    });
    const out = (await run("list_presets")) as {
      formats: {
        id: string;
        kind: string;
        answers: string[];
        showsFrom: number;
        yourOwn: string | null;
      }[];
      yourFormats: { id: string; name: string; format: string }[];
      feelings: { core: string }[];
    };
    expect(out.formats).toHaveLength(18);
    expect(out.formats.find((f) => f.id === "roman")).toMatchObject({
      kind: "choice",
      answers: ["Thumbs up", "Sideways", "Thumbs down"],
      showsFrom: 3,
      yourOwn: null,
    });
    expect(out.formats.find((f) => f.id === "esvp")?.showsFrom).toBe(5);
    expect(out.formats.find((f) => f.id === "poll")?.yourOwn).toBe("options");
    expect(out.yourFormats).toEqual([
      { id: "mine", name: "Sprint Review ROTI", format: "roti", question: expect.any(String) },
    ]);
    expect(out.feelings.map((f) => f.core)).toContain("Glad");
  });
});

describe("start_round", () => {
  it("sets up a poll on the page, checked like the form", async () => {
    const out = await run("start_round", {
      format: "poll",
      question: "Where should we hold the retro?",
      options: ["Meeting room", "Cafe", "Online"],
    });
    expect(out).toEqual({
      started: true,
      format: "poll",
      kind: "choice",
      question: "Where should we hold the retro?",
      answers: ["Meeting room", "Cafe", "Online"],
      showsFrom: 3,
      liveRoom: null,
    });
    expect(useQuickVote.getState().draft).toMatchObject({
      presetId: "poll",
      question: "Where should we hold the retro?",
      optionsText: "Meeting room\nCafe\nOnline",
    });
  });

  it("starts a format with its own answers, and the feelings wheel's second step", async () => {
    expect(await run("start_round", { format: "fist-of-five" })).toMatchObject({
      started: true,
      kind: "scale",
      answers: presetById("fist-of-five")!.points!.map((p) => p.label),
    });
    const feel = await run("start_round", { format: "feelings", feeling: "worried" });
    expect(feel).toMatchObject({
      started: true,
      question: "You picked worried: which word fits best?",
    });
    expect((feel.answers as string[])[0]).toBe("Nervous");
  });

  it("starts the host's saved format by its id", async () => {
    useQuickVote.setState({ customPresets: [{ ...example.customPresets[0], id: "mine" }] });
    const out = await run("start_round", { format: "mine" });
    expect(out).toMatchObject({ started: true, format: "roti" });
    expect(useQuickVote.getState().draft).toMatchObject({ presetId: "roti", customId: "mine" });
  });

  it("refuses what the form would: no format, misplaced fields, too few options", async () => {
    expect(await run("start_round", { format: "nope" })).toEqual({
      started: false,
      reason: "No format “nope”. list_presets gives the ids.",
    });
    expect(await run("start_round", { format: "roman", options: ["A", "B"] })).toEqual({
      started: false,
      reason: "Roman vote has its own answers; options don't apply.",
    });
    expect(await run("start_round", { format: "poll", options: ["Only one"] })).toEqual({
      started: false,
      reason: "The round isn't complete.",
      missing: ["Give at least 2 options, one per line."],
    });
    expect(await run("start_round", { format: "guess-number", min: 10, max: 5 })).toMatchObject({
      started: false,
      missing: ["The highest answer needs to be above the lowest."],
    });
    expect(useQuickVote.getState().draft).toBeNull();
  });

  it("says what the page's own open room does with the round: asks it next, or keeps its last", async () => {
    setQuickVoteRoom({ minN: 3 });
    try {
      expect(await run("start_round", { format: "roman" })).toMatchObject({
        started: true,
        liveRoom: "The live room open on the page asks it on its next round.",
      });
      const esvp = await run("start_round", { format: "esvp" });
      expect(esvp).toMatchObject({ started: true, showsFrom: 5 });
      expect(esvp.liveRoom).toMatch(/shows results from 3 answers and this round needs 5/);
      setQuickVoteRoom({ minN: 5 });
      expect((await run("start_round", { format: "safety-check" })).liveRoom).toMatch(
        /asks it on its next round/
      );
    } finally {
      setQuickVoteRoom(null);
    }
  });

  it("refuses over MCP: rounds are set up where the page and its room are", async () => {
    const out = await run("start_round", { format: "roti" }, true);
    expect(out.started).toBe(false);
    expect(out.reason).toMatch(/in the browser/);
  });

  it("sets up a 2×2 with its two questions, answers and items", async () => {
    const out = await run("start_round", {
      format: "xy",
      question: "Where do these sit?",
      axes: { across: "How much would it help?", up: "How hard is it?" },
      points: ["Low", "Medium", "High"],
      items: ["Search filters", "Dark mode"],
    });
    expect(out).toEqual({
      started: true,
      format: "xy",
      kind: "pair",
      question: "Where do these sit?",
      answers: ["Low", "Medium", "High"],
      items: ["Search filters", "Dark mode"],
      axes: { across: "How much would it help?", up: "How hard is it?" },
      showsFrom: 3,
      liveRoom: null,
    });
    expect(useQuickVote.getState().draft).toMatchObject({
      presetId: "xy",
      acrossText: "How much would it help?",
      upText: "How hard is it?",
      pointsText: "Low\nMedium\nHigh",
      itemsText: "Search filters\nDark mode",
    });
  });

  it("sets up a pin on one of the drawings, never the host's own picture", async () => {
    const out = await run("start_round", {
      format: "pin",
      items: ["Where are we now?", "Where do we want to be?"],
      picture: "mountain",
    });
    expect(out).toMatchObject({
      started: true,
      kind: "pair",
      answers: [],
      items: ["Where are we now?", "Where do we want to be?"],
      picture: "Mountain",
    });
    expect(useQuickVote.getState().draft).toMatchObject({ presetId: "pin", backdrop: "mountain" });
    const action = registry.get("tool.quick_vote.start_round")!;
    expect(action.paramsSchema.safeParse({ format: "pin", picture: "own" }).success).toBe(false);
    expect(action.description).toContain("your own picture can only be picked on the page");
  });

  it("says an open room waits for the host's own picture when a saved format pins on it", async () => {
    useQuickVote.setState({
      customPresets: [
        {
          id: "qvf-own",
          name: "Our map",
          createdAt: "2026-11-30T10:00:00.000Z",
          draft: { ...draftFromPreset(presetById("pin")!), backdrop: "own", customId: "qvf-own" },
        },
      ],
    });
    setQuickVoteRoom({ minN: 3 });
    try {
      const out = await run("start_round", { format: "qvf-own" });
      expect(out).toMatchObject({ started: true, format: "pin", picture: "Your own picture" });
      expect(out.liveRoom).toBe(
        "The live room open on the page keeps its last round until the host chooses their own picture on the page, then asks this one on its next round."
      );
      // A drawing picked instead runs as soon as the room asks.
      expect((await run("start_round", { format: "qvf-own", picture: "road" })).liveRoom).toBe(
        "The live room open on the page asks it on its next round."
      );
    } finally {
      setQuickVoteRoom(null);
    }
  });

  it("refuses grid fields on other formats, and a grid that wouldn't run", async () => {
    expect(await run("start_round", { format: "poll", picture: "road" })).toEqual({
      started: false,
      reason: "picture is for pin on a picture (pin) only.",
    });
    expect(await run("start_round", { format: "pin", axes: { across: "A?", up: "B?" } })).toEqual({
      started: false,
      reason: "axes and points are for the 2×2 and XY plot (xy) only.",
    });
    expect(await run("start_round", { format: "roti", items: ["One"] })).toEqual({
      started: false,
      reason: "items are for the 2×2 and XY plot (xy) and pin on a picture (pin) only.",
    });
    expect(await run("start_round", { format: "xy", items: ["One", "one"] })).toMatchObject({
      started: false,
      missing: ["“one” is in the list twice."],
    });
    expect(
      await run("start_round", { format: "pin", items: ["a", "b", "c", "d", "e"] })
    ).toMatchObject({ started: false, missing: ["A round asks at most 4 questions: you have 5."] });
    expect(useQuickVote.getState().draft).toBeNull();
  });
});

describe("the grid formats in the lists", () => {
  it("lists the 2×2 and the pin with what start_round can set", async () => {
    const out = (await run("list_presets")) as { formats: Record<string, unknown>[] };
    expect(out.formats.find((f) => f.id === "xy")).toMatchObject({
      kind: "pair",
      yourOwn: "axes",
      answers: ["Low", "High"],
      items: ["First item", "Second item", "Third item"],
      mostItems: 12,
      axes: {
        across: "How much value would it bring?",
        up: "How much effort would it take?",
      },
      holdUpCards: false,
    });
    expect(out.formats.find((f) => f.id === "pin")).toMatchObject({
      kind: "pair",
      yourOwn: "picture",
      answers: [],
      mostItems: 4,
      pictures: ["grid", "target", "road", "mountain", "weather", "sea"],
    });
  });

  it("says what a pin set up on the page is, and sums up a saved grid round", async () => {
    useQuickVote.setState({
      draft: { ...draftFromPreset(presetById("pin")!), backdrop: "own" },
      results: [
        {
          id: "qvr-grid",
          presetId: "xy",
          savedAt: "2026-11-30T10:05:00.000Z",
          result: {
            kind: "pair",
            roundId: "round_1",
            tool: "quick-vote",
            sheetId: "qv:xy",
            title: "Where does each item sit?",
            prompts: { first: "Value?", second: "Effort?" },
            answers: ["Low", "High"],
            closedAt: "2026-11-30T10:00:00.000Z",
            minN: 3,
            ballots: 6,
            source: "live",
            items: [{ id: "i1", text: "Search filters", responses: 6, joint: [0, 1, 4, 1] }],
          },
        },
      ],
    });
    const state = (await run("list_state")) as {
      settingUp: Record<string, unknown>;
      latest: Record<string, unknown>;
    };
    expect(state.settingUp).toMatchObject({
      format: "pin",
      ready: true,
      items: ["Where are we now?"],
      picture: "Your own picture",
    });
    expect(state.latest).toMatchObject({
      kind: "pair",
      summary: "6 people answered. Most put “Search filters” at High across and Low up (4 of 6).",
    });
  });
});

describe("list_state and list_results", () => {
  it("says what is set up and what is missing", async () => {
    useQuickVote.setState({ draft: { ...draftFromPreset(presetById("poll")!), optionsText: "A" } });
    const out = (await run("list_state")) as {
      settingUp: Record<string, unknown>;
      results: number;
    };
    expect(out.settingUp).toMatchObject({
      format: "poll",
      kind: "choice",
      ready: false,
      missing: ["Give at least 2 options, one per line."],
    });
    expect(out.results).toBe(0);
  });

  it("lists saved rounds newest first in one line each, totals only", async () => {
    useQuickVote.setState({ results });
    const out = (await run("list_results", { limit: 2 })) as {
      total: number;
      results: Record<string, unknown>[];
    };
    expect(out.total).toBe(4);
    expect(out.results).toHaveLength(2);
    expect(out.results[0]).toMatchObject({
      format: "fist-of-five",
      kind: "scale",
      people: 6,
      how: "live room",
      summary: "6 people answered. Average 3.8 of 5; most said 4: I like it (3).",
      sentTo: [],
    });
    expect(out.results[1]).toMatchObject({ format: "guess-number", realAnswer: 11 });
    // Nothing per person ever: no ballots, names or member ids.
    expect(JSON.stringify(out)).not.toMatch(/ballot|member|identity/i);
  });

  it("reads the user's synced row over MCP", async () => {
    blobs.set(QUICK_VOTE_STORE_KEY, {
      results,
      customPresets: [],
      draft: { presetId: "roti", question: "Worth it?" },
    });
    const state = (await run("list_state", {}, true)) as {
      results: number;
      latest: { format: string };
      settingUp: { format: string; ready: boolean };
    };
    expect(state.results).toBe(4);
    expect(state.latest.format).toBe("fist-of-five");
    expect(state.settingUp).toMatchObject({ format: "roti", ready: true });
    const listed = (await run("list_results", {}, true)) as { total: number };
    expect(listed.total).toBe(4);
  });
});
