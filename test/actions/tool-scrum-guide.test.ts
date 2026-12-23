/**
 * tool.scrum_guide.* (Scrum Guide & Patterns): registration (reads open on a
 * read word, every verb open to a visitor, the log's verbs with an MCP
 * handler); list_state's parts and marks, sent flags only while the Retro
 * card exists, examples counted apart; read_section with its credit first
 * and its sub-parts; search_guide; find_patterns without AI; get_pattern;
 * mark_pattern in the tab and over MCP, a real mark over an example; and
 * every answer's largest size under the visitor cut.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RetroBoard, ScrumPatternLog } from "@/lib/stores/workspace-types";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { GUIDE_CREDIT_FOR_AMR, READ_PART_CHARS, textParts } from "@/lib/actions/tools/scrum-guide";
import { GUIDE_ATTRIBUTION } from "@/lib/scrum-guide/credit";
import { GUIDE_SECTIONS } from "@/lib/scrum-guide/ids";
import { SCRUM_PATTERN_IDS } from "@/lib/scrum-patterns/ids";
import { findPatternLog } from "@/lib/scrum-patterns/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  SCRUM_PATTERN_LOG_ID,
  SCRUM_PATTERN_LOG_KIND,
  TOOL_TEXT_MAX,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

import "@/lib/actions/tools/scrum-guide";

const TOOL = "tool.scrum_guide";
const VERBS = [
  "list_state",
  "read_section",
  "search_guide",
  "find_patterns",
  "get_pattern",
  "mark_pattern",
];
/** Under the visitor cut (6,000), with room. */
const MAX_JSON = 5500;

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const run = <T>(
  verb: string,
  params: Record<string, unknown> = {},
  path: "handler" | "mcpHandler" = "handler"
) => {
  const action = registry.get(`${TOOL}.${verb}`)!;
  const handler = path === "mcpHandler" ? (action.mcpHandler ?? action.handler) : action.handler;
  return handler(action.paramsSchema.parse(params), {
    ...ctx,
    source: path === "mcpHandler" ? "mcp" : "agent",
  }) as Promise<T>;
};

const AT = "2026-11-20T09:00:00.000Z";
const ws = () => useWorkspaceStore.getState();
const browserLog = () => findPatternLog(ws().scrumPatternLogs);
const board = (cardIds: string[]): RetroBoard =>
  ({
    id: "retro:current",
    cards: cardIds.map((id) => ({ id, text: "x", columnKey: "start", votes: 0 })),
  }) as unknown as RetroBoard;

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ scrumPatternLogs: [], retroBoards: [] });
});

describe("registration", () => {
  it("registers every verb, reads first-word reads, and opens them to a visitor", () => {
    for (const verb of VERBS) {
      const action = registry.get(`${TOOL}.${verb}`);
      expect(action, verb).toBeDefined();
      expect(action!.visitor, verb).not.toBe(false);
      expect(action!.category, verb).toBe(verb === "mark_pattern" ? "write" : "read");
    }
    for (const verb of ["list_state", "get_pattern", "mark_pattern"]) {
      expect(registry.get(`${TOOL}.${verb}`)!.mcpHandler, verb).toBeDefined();
    }
  });

  it("asks before a mark with words that say which", () => {
    const label = registry.get(`${TOOL}.mark_pattern`)!.confirmLabel as (p: unknown) => string;
    expect(label({ patternId: "kaizen-pulse", status: "not-now" })).toBe(
      "Mark Kaizen Pulse as not now"
    );
    expect(label({ patternId: "kaizen-pulse", status: "none" })).toBe(
      "Clear the mark on Kaizen Pulse"
    );
  });
});

describe("list_state", () => {
  it("names the Guide's 8 parts with its credit, and nothing marked yet", async () => {
    const s = await run<{
      guide: { title: string; parts: { id: string }[]; credit: string };
      patterns: { total: number; using: unknown[] };
      examples: number;
    }>("list_state");
    expect(s.guide.title).toBe("The 2020 Scrum Guide™");
    expect(s.guide.parts.map((p) => p.id)).toEqual([
      "purpose",
      "definition",
      "theory",
      "values",
      "team",
      "events",
      "artifacts",
      "end-note",
    ]);
    expect(s.guide.credit).toBe(GUIDE_ATTRIBUTION.short);
    expect(s.patterns).toMatchObject({ total: 31, using: [] });
    expect(s.examples).toBe(0);
  });

  it("lists marks by status, counts examples apart, and says sent only while the card exists", async () => {
    useWorkspaceStore.setState({
      scrumPatternLogs: [
        {
          id: SCRUM_PATTERN_LOG_ID,
          createdAt: AT,
          updatedAt: AT,
          marks: [
            {
              id: "m1",
              patternId: "yesterdays-weather",
              status: "using",
              since: "2026-09-01",
              note: "Kept",
              sentTo: [{ route: "retro-action", targetId: "c1", at: AT }],
              updatedAt: AT,
            },
            {
              id: "m2",
              patternId: "kaizen-pulse",
              status: "trying",
              since: "2026-11-01",
              sentTo: [{ route: "retro-action", targetId: "gone", at: AT }],
              updatedAt: AT,
            },
            {
              id: "m3",
              patternId: "vision",
              status: "not-now",
              since: "2026-11-01",
              updatedAt: AT,
            },
            {
              id: exampleId("x"),
              patternId: "whack-the-mole",
              status: "using",
              since: "2026-11-01",
              updatedAt: AT,
            },
          ],
        },
      ],
      retroBoards: [board(["c1"])],
    });
    const s = await run<{
      patterns: {
        using: { patternId: string; name: string; hasNote: boolean; sentToRetro: boolean }[];
        trying: { patternId: string; sentToRetro: boolean; reviewedAt: string | null }[];
        notNow: string[];
      };
      examples: number;
    }>("list_state");
    expect(s.patterns.using).toEqual([
      {
        patternId: "yesterdays-weather",
        name: "Yesterday's Weather",
        since: "2026-09-01",
        hasNote: true,
        sentToRetro: true,
      },
    ]);
    expect(s.patterns.trying[0]).toMatchObject({
      patternId: "kaizen-pulse",
      sentToRetro: false,
      reviewedAt: null,
    });
    expect(s.patterns.notNow).toEqual(["vision"]);
    expect(s.examples).toBe(1);
  });
});

describe("read_section", () => {
  it("gives the part with its credit first, its heading and its sub-parts", async () => {
    const r = await run<Record<string, unknown>>("read_section", { sectionId: "theory" });
    expect(Object.keys(r).slice(0, 2)).toEqual(["found", "credit"]);
    expect(r).toMatchObject({
      found: true,
      credit: GUIDE_CREDIT_FOR_AMR,
      id: "theory",
      title: "Scrum Theory",
      level: 2,
      part: 1,
      parts: 1,
    });
    expect(r.children).toEqual([
      { id: "transparency", title: "Transparency" },
      { id: "inspection", title: "Inspection" },
      { id: "adaptation", title: "Adaptation" },
    ]);
    expect(String(r.text).length).toBeGreaterThan(100);
    expect(GUIDE_CREDIT_FOR_AMR.licence).toBe("CC BY-SA 4.0");
  });

  it("refuses an unknown part as not found", async () => {
    expect(await run("read_section", { sectionId: "nope" })).toEqual({ found: false });
  });

  it("pieces a long text on its lines", () => {
    const text = Array.from({ length: 30 }, (_, i) => `${i} ${"w".repeat(300)}`).join("\n");
    const parts = textParts(text);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(READ_PART_CHARS);
    expect(parts.join("\n")).toBe(text);
    expect(textParts("x".repeat(READ_PART_CHARS * 2 + 5))).toHaveLength(3);
  });
});

describe("search_guide and find_patterns", () => {
  it("finds the Sprint Goal's part first", async () => {
    const r = await run<{ matches: { sectionId: string; snippet: string }[]; total: number }>(
      "search_guide",
      { query: "Sprint Goal" }
    );
    // The snippets are the Guide's words: its credit comes first, as in read_section.
    expect(Object.keys(r)).toEqual(["credit", "matches", "total"]);
    expect(r).toMatchObject({ credit: GUIDE_CREDIT_FOR_AMR });
    expect(r.matches[0].sectionId).toBe("sprint-goal");
    expect(r.matches.length).toBe(8);
    // How many match in all, not how many are listed (as the page says it).
    expect(r.total).toBeGreaterThan(r.matches.length);
    for (const m of r.matches) expect(m.snippet.length).toBeLessThanOrEqual(200);
  });

  it("finds patterns for a problem without AI, and nothing for words that match none", async () => {
    const r = await run<{ matches: { patternId: string; url: string; tools: string[] }[] }>(
      "find_patterns",
      { problem: "We plan more than we finish" }
    );
    expect(r.matches[0]).toMatchObject({ patternId: "yesterdays-weather" });
    expect(r.matches[0].url).toMatch(/^https:\/\/scrumbook\.org\//);
    expect(await run("find_patterns", { problem: "zzz qqq" })).toEqual({ matches: [] });
  });
});

describe("get_pattern and mark_pattern", () => {
  it("gives a pattern with no mark, and refuses an unknown one", async () => {
    const r = await run<Record<string, unknown>>("get_pattern", { patternId: "kaizen-pulse" });
    expect(r).toMatchObject({ found: true, name: "Kaizen Pulse", mark: null });
    expect((r.symptoms as string[]).length).toBeGreaterThan(0);
    expect(await run("get_pattern", { patternId: "nope" })).toEqual({ found: false });
  });

  it("marks, notes and clears a pattern in the tab", async () => {
    expect(
      await run("mark_pattern", { patternId: "kaizen-pulse", status: "trying", note: "Two weeks" })
    ).toEqual({ set: true, status: "trying", changed: true });
    expect(browserLog()!.marks[0]).toMatchObject({
      patternId: "kaizen-pulse",
      status: "trying",
      note: "Two weeks",
    });
    expect(await run("mark_pattern", { patternId: "kaizen-pulse", status: "trying" })).toEqual({
      set: true,
      status: "trying",
      changed: false,
    });
    const got = await run<{ mark: { status: string; note: string; example: boolean } }>(
      "get_pattern",
      { patternId: "kaizen-pulse" }
    );
    expect(got.mark).toMatchObject({ status: "trying", note: "Two weeks", example: false });
    await run("mark_pattern", { patternId: "kaizen-pulse", status: "none" });
    expect(browserLog()!.marks).toEqual([]);
  });

  it("replaces an example mark with a real one", async () => {
    useWorkspaceStore.setState({
      scrumPatternLogs: [
        {
          id: SCRUM_PATTERN_LOG_ID,
          createdAt: AT,
          updatedAt: AT,
          marks: [
            {
              id: exampleId("kp"),
              patternId: "kaizen-pulse",
              status: "trying",
              since: "2026-10-01",
              updatedAt: AT,
            },
          ],
        },
      ],
    });
    await run("mark_pattern", { patternId: "kaizen-pulse", status: "trying" });
    const marks = browserLog()!.marks;
    expect(marks).toHaveLength(1);
    expect(marks[0].id.startsWith("smark_")).toBe(true);
  });

  it("refuses an unknown pattern", async () => {
    expect(await run("mark_pattern", { patternId: "nope", status: "using" })).toEqual({
      set: false,
      reason: "unknown_pattern",
    });
  });

  it("writes the user's row over MCP, never the browser store", async () => {
    await run("mark_pattern", { patternId: "vision", status: "using" }, "mcpHandler");
    const row = rows.get(`${SCRUM_PATTERN_LOG_KIND}/${SCRUM_PATTERN_LOG_ID}`) as ScrumPatternLog;
    expect(row.marks).toEqual([expect.objectContaining({ patternId: "vision", status: "using" })]);
    expect(ws().scrumPatternLogs ?? []).toEqual([]);
    const s = await run<{ patterns: { using: { patternId: string }[] } }>(
      "list_state",
      {},
      "mcpHandler"
    );
    expect(s.patterns.using.map((u) => u.patternId)).toEqual(["vision"]);
  });
});

describe("answer sizes", () => {
  it("keeps every verb's largest answer under the visitor cut", async () => {
    // Every pattern marked, each with the longest note and a live retro link.
    useWorkspaceStore.setState({
      scrumPatternLogs: [
        {
          id: SCRUM_PATTERN_LOG_ID,
          createdAt: AT,
          updatedAt: AT,
          marks: SCRUM_PATTERN_IDS.map((patternId, i) => ({
            id: `m${i}`,
            patternId,
            status: (["using", "trying", "not-now"] as const)[i % 3],
            since: "2026-11-01",
            reviewedAt: "2026-11-20",
            note: "語".repeat(TOOL_TEXT_MAX.capture),
            sentTo: [{ route: "retro-action" as const, targetId: `c${i}`, at: AT }],
            updatedAt: AT,
          })),
        },
      ],
      retroBoards: [board(SCRUM_PATTERN_IDS.map((_, i) => `c${i}`))],
    });
    const sizes: [string, unknown][] = [["list_state", await run("list_state")]];
    for (const s of GUIDE_SECTIONS) {
      sizes.push([`read_section ${s.id}`, await run("read_section", { sectionId: s.id })]);
    }
    sizes.push(["search_guide", await run("search_guide", { query: "Scrum Team Sprint" })]);
    sizes.push([
      "find_patterns",
      await run("find_patterns", { problem: "We plan more than we finish and work waits" }),
    ]);
    for (const patternId of SCRUM_PATTERN_IDS) {
      sizes.push([`get_pattern ${patternId}`, await run("get_pattern", { patternId })]);
    }
    for (const [label, value] of sizes) {
      expect(JSON.stringify(value).length, label).toBeLessThanOrEqual(MAX_JSON);
    }
  });
});
