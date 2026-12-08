/**
 * tool.know_each_other.* action coverage.
 *
 *   1. registration: list_state reads; add_person and set_prompts write
 *      without a confirmation, remove_person always asks; each has an MCP
 *      handler, none is kept from visitors, and set_prompts says what an
 *      open page with unsaved changes does. No action id starts with
 *      workspace.know: people's own words have no CRUD.
 *   2. list_state never returns what anyone wrote (sentinels planted in
 *      answers, map items, facts and words), leaves examples out of the
 *      totals, and counts a sent answer only while its rule is still in the
 *      Working Agreement, in the browser and over MCP.
 *   3. add_person, set_prompts and remove_person in the browser (a live game
 *      holds a person: "in_room"; examples refused) and over MCP (rows and
 *      the settings blob through the stores' own readers); remove_person's
 *      confirm card names the person and the parts that go, never their words;
 *      set_prompts' names the list as its tab heads it and quotes the lines.
 *   4. get_fill_link: a read open to visitors that makes the fill-in link
 *      from the page's settings (or the user's synced ones over MCP), with
 *      the parts and name asked for, says why when there's none, writes
 *      nothing and never carries what anyone wrote.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const blob = vi.hoisted(() => ({ row: null as unknown, writes: [] as unknown[] }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async () => null),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
    serverDeleteEntity: vi.fn(async () => {}),
    serverGetUserStateBlob: vi.fn(async () => blob.row),
    serverPatchUserStateBlob: vi.fn(
      async (_u: string, _k: string, mutate: (cur: unknown) => unknown) => {
        const next = mutate(blob.row);
        if (next === null) return { written: false, reason: "unchanged" };
        blob.row = next;
        blob.writes.push(next);
        return { written: true, payload: next };
      }
    ),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  KNOW_PROFILE_KIND,
  WORKING_AGREEMENT_ID,
  type KnowProfile,
  type TeamMember,
  type WorkingAgreement,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { registerKnowLive } from "@/lib/know-each-other/live";
import { defaultFillAsk, readFillAsk } from "@/lib/know-each-other/pack";
import { KNOW_SETTINGS_INITIAL, KNOW_STORE_KEY } from "@/lib/know-each-other/state";
import { hydrateKnowSettings, knowSettings, useKnowSettings } from "@/lib/know-each-other/store";
import { WA_KIND } from "@/lib/working-agreement/model";

import "@/lib/actions/tools/know-each-other";
import "@/lib/actions/workspace";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.mcpHandler!(params, ctx())) as T;

const AT = "2026-11-20T09:00:00.000Z";
const SENTINEL = "SENTINEL-WRITTEN-9q";

const link = (targetId: string) => ({ route: "agreement-rule" as const, targetId, at: AT });

/** A person whose every part holds the sentinel, with an answer sent as rule r1. */
const maya = (over: Partial<KnowProfile> = {}): KnowProfile => ({
  id: "know_maya",
  name: "Maya",
  memberId: "m1",
  manual: {
    heads: [
      { id: "reach-me", label: "Best ways to reach me" },
      { id: "need", label: "What I need" },
    ],
    answers: {
      "reach-me": [{ id: "a1", text: `${SENTINEL} answer`, sentTo: [link("r1")] }],
      need: [{ id: "a2", text: "Clear goals" }],
    },
  },
  map: {
    heads: [{ id: "fun", label: "What I do for fun" }],
    items: { fun: [{ id: "i1", text: `${SENTINEL} item` }] },
  },
  facts: [
    { id: "f1", text: `${SENTINEL} fact` },
    { id: "f2", text: "Played", playedAt: AT },
  ],
  windows: [{ setId: "with-people", self: ["fair", "funny"] }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const example = (): KnowProfile => ({
  id: exampleId("know-omar"),
  name: "Omar",
  facts: [{ id: exampleId("f"), text: "Example fact" }],
  createdAt: AT,
  updatedAt: AT,
});
const agreement = (ruleIds: string[]): WorkingAgreement =>
  ({
    id: WORKING_AGREEMENT_ID,
    rules: ruleIds.map((id) => ({
      id,
      category: "other",
      text: `Rule ${id}`,
      agreedBy: [],
      consent: [],
    })),
  }) as unknown as WorkingAgreement;
const team: TeamMember[] = [
  { id: "m1", name: "Maya" } as TeamMember,
  { id: "m2", name: "Omar" } as TeamMember,
];

beforeEach(async () => {
  blob.row = null;
  blob.writes = [];
  registerKnowLive(null);
  await hydrateKnowSettings();
  useKnowSettings.setState({ ...KNOW_SETTINGS_INITIAL });
  useWorkspaceStore.setState({ knowProfiles: [], teamMembers: [], workingAgreements: [] });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
  vi.mocked(serverStore.serverDeleteEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.know_each_other: registration", () => {
  it("reads with list_state and writes with three verbs, each with an MCP handler", () => {
    expect(registry.get("tool.know_each_other.list_state")?.category).toBe("read");
    for (const name of ["add_person", "set_prompts", "remove_person"]) {
      const action = registry.get(`tool.know_each_other.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).not.toBe(false);
    }
    expect(registry.get("tool.know_each_other.add_person")?.requiresConfirmation).toBe(false);
    expect(registry.get("tool.know_each_other.set_prompts")?.requiresConfirmation).toBe(false);
    const remove = registry.get("tool.know_each_other.remove_person")!;
    expect(remove.requiresConfirmation).toBe(true);
    expect(remove.confirmLabel).toBe("Remove this person's entries");
    expect(registry.get("tool.know_each_other.set_prompts")?.description).toContain(
      "a page open with a change not yet saved"
    );
  });

  it("has no CRUD for people's own words", () => {
    const ids = registry.list().map((a) => a.id);
    // The workspace CRUDs are registered (Kickoff's is there)…
    expect(ids.some((id) => id.startsWith("workspace.kickoff."))).toBe(true);
    // …and none reads or writes a person's entries here.
    expect(ids.some((id) => id.startsWith("workspace.know"))).toBe(false);
  });
});

describe("tool.know_each_other.list_state", () => {
  type State = {
    people: number;
    withManual: number;
    withMap: number;
    withFacts: number;
    factsToPlay: number;
    windows: number;
    leftTheTeam: { profileId: string; name: string }[];
    notStarted: string[];
    profiles: {
      id: string;
      example: boolean;
      onTeam: boolean;
      manual: { answered: number; of: number };
      map: { branches: number; items: number };
      facts: { count: number; inGame: number };
      johari: { set: string; ownWords: number; people: number | null }[];
      sentToAgreement: number;
    }[];
  };

  it("gives names and counts only, never what anyone wrote, with examples out of the totals", async () => {
    useWorkspaceStore.setState({
      knowProfiles: [maya(), example()],
      teamMembers: team,
      workingAgreements: [agreement(["r1"])],
    });
    const state = await run<State>("tool.know_each_other.list_state");
    expect(JSON.stringify(state)).not.toContain(SENTINEL);
    expect(JSON.stringify(state)).not.toContain("Example fact");
    expect(JSON.stringify(state)).not.toContain("Clear goals");
    expect(state).toMatchObject({
      people: 1,
      withManual: 1,
      withMap: 1,
      withFacts: 1,
      factsToPlay: 1,
      windows: 1,
      leftTheTeam: [],
      notStarted: ["Omar"],
    });
    expect(state.profiles).toHaveLength(2);
    expect(state.profiles[0]).toMatchObject({
      id: "know_maya",
      example: false,
      onTeam: true,
      manual: { answered: 2, of: 8 },
      map: { branches: 1, items: 1 },
      facts: { count: 2, inGame: 1 },
      johari: [{ set: "with-people", ownWords: 2, people: null }],
      sentToAgreement: 1,
    });
    expect(state.profiles[1]).toMatchObject({ example: true });
  });

  it("stops counting a sent answer once its rule is deleted", async () => {
    useWorkspaceStore.setState({ knowProfiles: [maya()], workingAgreements: [agreement(["r2"])] });
    const state = await run<State>("tool.know_each_other.list_state");
    expect(state.profiles[0].sentToAgreement).toBe(0);
  });

  it("reads the user's rows and settings over MCP, through the same readers", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === KNOW_PROFILE_KIND
        ? ([maya({ name: "Sam", memberId: "m9" }), { id: "bad" }] as never)
        : (team as never)
    );
    vi.mocked(serverStore.serverGetEntity).mockImplementation(async (_u, kind) =>
      kind === WA_KIND ? (agreement([]) as never) : null
    );
    blob.row = { manualPrompts: [{ id: "a", label: "Only one", text: "Q?" }] };
    const state = await runMcp<State & { prompts: { manual: unknown[] } }>(
      "tool.know_each_other.list_state"
    );
    expect(JSON.stringify(state)).not.toContain(SENTINEL);
    expect(state.people).toBe(1);
    // Sam's member id is gone from the Team page, and nobody there has his name.
    expect(state.leftTheTeam).toEqual([{ profileId: "know_maya", name: "Sam" }]);
    expect(state.prompts.manual).toEqual([{ id: "a", label: "Only one", text: "Q?" }]);
    expect(state.profiles[0].sentToAgreement).toBe(0);
    expect(state.profiles[0].manual).toEqual({ answered: 0, of: 1 });
  });
});

describe("tool.know_each_other.add_person", () => {
  it("adds a person with the Team page's spelling, and refuses a name taken or a full list", async () => {
    useWorkspaceStore.setState({ teamMembers: team });
    const r = await run<{ created: boolean; profileId: string; onTeam: boolean }>(
      "tool.know_each_other.add_person",
      { name: "  omar " }
    );
    expect(r).toMatchObject({ created: true, onTeam: true });
    const row = ws().knowProfiles!.find((p) => p.id === r.profileId)!;
    expect(row).toMatchObject({ name: "Omar", memberId: "m2" });
    expect(row.createdAt).toBe(row.updatedAt);
    expect(await run("tool.know_each_other.add_person", { name: "OMAR" })).toEqual({
      created: false,
      reason: "exists",
    });
    useWorkspaceStore.setState({
      knowProfiles: Array.from({ length: 50 }, (_, i) => maya({ id: `k${i}`, name: `P${i}` })),
    });
    expect(await run("tool.know_each_other.add_person", { name: "Ravi" })).toEqual({
      created: false,
      reason: "full",
    });
    expect(await run("tool.know_each_other.add_person", { name: "Bad‮name" })).toEqual({
      created: false,
      reason: "invalid_name",
    });
  });

  it("writes the row over MCP", async () => {
    const r = await runMcp<{ created: boolean }>("tool.know_each_other.add_person", {
      name: "Lena",
    });
    expect(r).toMatchObject({ created: true, onTeam: false });
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      KNOW_PROFILE_KIND,
      expect.objectContaining({ name: "Lena" })
    );
  });
});

describe("tool.know_each_other.set_prompts", () => {
  it("adds prompts, skipping a label the list has, and refuses a full list", async () => {
    // Six of the eight starter branches, so two more fit.
    useKnowSettings.setState({ mapBranches: KNOW_SETTINGS_INITIAL.mapBranches.slice(0, 6) });
    const r = await run("tool.know_each_other.set_prompts", {
      part: "map",
      items: [
        { label: "What I do for fun", text: "Again" },
        { label: "Music", text: "What do you listen to?" },
        { label: "Books", text: "What are you reading?" },
        { label: "Films", text: "What did you last watch?" },
      ],
    });
    expect(r).toEqual({ set: true, count: 8, skipped: 2 });
    const branches = knowSettings().mapBranches;
    expect(branches.slice(-2).map((b) => b.label)).toEqual(["Music", "Books"]);
    expect(branches.at(-1)!.id).toMatch(/^k[0-9a-z]{8}$/);
    expect(
      await run("tool.know_each_other.set_prompts", {
        part: "map",
        items: [{ label: "More", text: "Another?" }],
      })
    ).toEqual({ set: false, reason: "full" });
  });

  it("replaces a list, and says when nothing is new", async () => {
    expect(
      await run("tool.know_each_other.set_prompts", {
        part: "facts",
        items: [{ label: "One", text: "A fact?" }],
        replace: true,
      })
    ).toEqual({ set: true, count: 1, skipped: 0 });
    expect(knowSettings().factPrompts.map((p) => p.label)).toEqual(["One"]);
    expect(
      await run("tool.know_each_other.set_prompts", {
        part: "facts",
        items: [{ label: "one", text: "Other?" }],
      })
    ).toEqual({ set: false, reason: "nothing_new" });
  });

  it("names the list and quotes the lines it adds or replaces on the confirm card", async () => {
    const action = registry.get("tool.know_each_other.set_prompts")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useKnowSettings.setState({ mapBranches: KNOW_SETTINGS_INITIAL.mapBranches.slice(0, 6) });
    // The list as its tab heads it; a line the list has, or past its cap, skipped.
    expect(
      await detail({
        part: "map",
        items: [
          { label: "What I do for fun", text: "Again" },
          { label: "Music", text: "What do you listen to?" },
          { label: "Books", text: "What are you reading?" },
          { label: "Films", text: "What did you last watch?" },
        ],
      })
    ).toBe("Personal map branches: “Music”, “Books” · 2 branches skipped");
    expect(
      await detail({
        part: "manual",
        items: [
          { label: "Focus", text: "When?" },
          { label: "Energy", text: "What gives you energy?" },
          { label: "Pace", text: "How fast?" },
        ],
      })
    ).toBe("User manual prompts: “Focus”, “Energy” · 1 prompt skipped");
    // A replace names what goes.
    expect(
      await detail({ part: "facts", items: [{ label: "One", text: "A fact?" }], replace: true })
    ).toBe("Fact prompts: “One” · In place of: “Surprise us”, “Hidden skill” and 8 more");
    // set_prompts would refuse: the card falls back to its own reading.
    expect(
      await detail({ part: "facts", items: [{ label: "surprise US", text: "Other?" }] })
    ).toBeNull();
    useKnowSettings.setState({ mapBranches: KNOW_SETTINGS_INITIAL.mapBranches });
    expect(await detail({ part: "map", items: [{ label: "More", text: "Another?" }] })).toBeNull();
  });

  it("patches the user's settings blob over MCP through its normaliser", async () => {
    blob.row = { manualPrompts: [], factsAsked: 3, junk: 1 };
    const r = await runMcp("tool.know_each_other.set_prompts", {
      part: "manual",
      items: [{ label: "Focus", text: "When?" }],
    });
    expect(r).toEqual({ set: true, count: 1, skipped: 0 });
    expect(serverStore.serverPatchUserStateBlob).toHaveBeenCalledWith(
      "test-user",
      KNOW_STORE_KEY,
      expect.any(Function)
    );
    const written = blob.writes[0] as Record<string, unknown>;
    expect(written).not.toHaveProperty("junk");
    expect(written.factsAsked).toBe(3);
    expect((written.manualPrompts as { label: string }[]).map((p) => p.label)).toEqual(["Focus"]);
    expect(Object.keys(written).sort()).toEqual(
      ["factPrompts", "factsAsked", "linkParts", "manualPrompts", "mapBranches", "wordSetId"].sort()
    );
  });
});

describe("tool.know_each_other.remove_person", () => {
  it("removes a person, refusing an example, someone not here and someone in a live game", async () => {
    useWorkspaceStore.setState({ knowProfiles: [maya(), example()] });
    expect(
      await run("tool.know_each_other.remove_person", { profileId: exampleId("know-omar") })
    ).toEqual({ removed: false, reason: "example" });
    expect(await run("tool.know_each_other.remove_person", { profileId: "nope" })).toEqual({
      removed: false,
      reason: "not_found",
    });
    registerKnowLive({ kind: "game", profileIds: ["know_maya"] });
    expect(await run("tool.know_each_other.remove_person", { profileId: "know_maya" })).toEqual({
      removed: false,
      reason: "in_room",
    });
    registerKnowLive(null);
    expect(await run("tool.know_each_other.remove_person", { profileId: "know_maya" })).toEqual({
      removed: true,
      name: "Maya",
    });
    expect(ws().knowProfiles!.map((p) => p.id)).toEqual([exampleId("know-omar")]);
  });

  it("names the person on the confirm card and what of theirs goes, never what they wrote", async () => {
    const action = registry.get("tool.know_each_other.remove_person")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({
      knowProfiles: [
        maya(),
        maya({ id: "know_sam", name: "Sam", map: undefined, windows: undefined }),
        maya({
          id: "know_ana",
          name: "Ana",
          manual: undefined,
          map: undefined,
          windows: undefined,
        }),
        { id: "know_bo", name: "Bo", createdAt: AT, updatedAt: AT },
        example(),
      ],
    });
    // The parts in the page's removal note's words, where the card said nothing.
    const card = await detail({ profileId: "know_maya" });
    expect(card).toBe("Person: “Maya” · Removes their manual, map, game facts and Johari words");
    expect(card).not.toContain(SENTINEL);
    expect(await detail({ profileId: "know_sam" })).toBe(
      "Person: “Sam” · Removes their manual and game facts"
    );
    expect(await detail({ profileId: "know_ana" })).toBe(
      "Person: “Ana” · Removes their game facts"
    );
    expect(await detail({ profileId: "know_bo" })).toBe("Person: “Bo” · Nothing filled in yet");
    // remove_person would refuse: the card falls back to its own reading.
    expect(await detail({ profileId: exampleId("know-omar") })).toBeNull();
    expect(await detail({ profileId: "nope" })).toBeNull();
    registerKnowLive({ kind: "game", profileIds: ["know_maya"] });
    expect(await detail({ profileId: "know_maya" })).toBeNull();
  });

  it("deletes the row over MCP, where no tab can hold a game", async () => {
    registerKnowLive({ kind: "game", profileIds: ["know_maya"] });
    vi.mocked(serverStore.serverListEntities).mockResolvedValue([maya()] as never);
    expect(await runMcp("tool.know_each_other.remove_person", { profileId: "know_maya" })).toEqual({
      removed: true,
      name: "Maya",
    });
    expect(serverStore.serverDeleteEntity).toHaveBeenCalledWith(
      "test-user",
      KNOW_PROFILE_KIND,
      "know_maya"
    );
  });
});

describe("tool.know_each_other.get_fill_link", () => {
  type Link = { ok: true; path: string; chars: number } | { ok: false; reason: string };
  const askOf = (r: Link) => {
    if (!r.ok) throw new Error(r.reason);
    return readFillAsk(r.path.split("#ask=")[1]);
  };
  /** A list at its caps, with ids as the page makes them. */
  const full = (n: number, prefix: string) =>
    Array.from({ length: n }, (_, i) => ({
      id: `k${prefix}${String(i).padStart(7, "0")}`,
      label: `${prefix}${i} ${"x".repeat(36)}`,
      text: `${prefix}${i} ${"q".repeat(155)}`,
    }));

  it("reads, with an MCP handler, open to visitors", () => {
    const action = registry.get("tool.know_each_other.get_fill_link");
    expect(action?.category).toBe("read");
    expect(action?.mcpHandler).toBeTypeOf("function");
    expect(action?.visitor).not.toBe(false);
    expect(action?.requiresConfirmation).toBeFalsy();
  });

  it("makes the link from the page's settings, with the parts and name asked for", async () => {
    const r = await run<Link>("tool.know_each_other.get_fill_link");
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.path).toMatch(/^\/know-each-other\/fill#ask=[A-Za-z0-9_-]+$/);
    expect(r.chars).toBe(r.path.length);
    expect(askOf(r)).toEqual(defaultFillAsk());
    const named = await run<Link>("tool.know_each_other.get_fill_link", {
      parts: ["manual", "words"],
      host: "Priya",
    });
    expect(askOf(named)).toMatchObject({ host: "Priya", parts: ["manual", "words"], facts: 0 });
  });

  it("says why there's no link: nothing to ask, or too long", async () => {
    useKnowSettings.setState({ ...KNOW_SETTINGS_INITIAL, linkParts: [] });
    expect(await run("tool.know_each_other.get_fill_link")).toEqual({
      ok: false,
      reason: "nothing_to_ask",
    });
    useKnowSettings.setState({
      ...KNOW_SETTINGS_INITIAL,
      manualPrompts: full(10, "m"),
      mapBranches: full(8, "b"),
      factPrompts: full(10, "f"),
      factsAsked: 3,
    });
    expect(await run("tool.know_each_other.get_fill_link", { host: "x".repeat(80) })).toEqual({
      ok: false,
      reason: "too_long",
    });
    expect(
      await run<Link>("tool.know_each_other.get_fill_link", { parts: ["manual"] })
    ).toMatchObject({ ok: true });
  });

  it("reads the user's synced settings over MCP and writes nothing", async () => {
    blob.row = {
      ...KNOW_SETTINGS_INITIAL,
      manualPrompts: [{ id: "kmine0000", label: "Mine", text: "Q?" }],
      linkParts: ["manual"],
    };
    const r = await runMcp<Link>("tool.know_each_other.get_fill_link");
    expect(askOf(r)).toMatchObject({
      parts: ["manual"],
      manual: [{ id: "kmine0000", label: "Mine", text: "Q?" }],
    });
    expect(serverStore.serverGetUserStateBlob).toHaveBeenCalledWith("test-user", KNOW_STORE_KEY);
    expect(blob.writes).toEqual([]);
    expect(serverStore.serverUpsertEntity).not.toHaveBeenCalled();
  });

  it("never carries what anyone wrote", async () => {
    useWorkspaceStore.setState({ knowProfiles: [maya()] });
    const r = await run<Link>("tool.know_each_other.get_fill_link");
    expect(JSON.stringify(askOf(r))).not.toContain(SENTINEL);
    expect(JSON.stringify(r)).not.toContain(SENTINEL);
  });
});
