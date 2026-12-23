/**
 * tool.polarity_map.create_polarity writes what the page's Create polarity
 * writes (lib/polarity/model), on both transports: the Polarity row and its
 * left and right PolarityPole rows, both labels required. It used to write
 * only the Polarity row, which the page never drew, while its description
 * said the polarity would appear there (audit T118; "agent and MCP actions
 * skip the UI's rules").
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Polarity, PolarityPole } from "@/lib/stores/workspace-types";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/polarity-map";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";

const create = (params: Record<string, unknown>, path: Path) => {
  const action = registry.get("tool.polarity_map.create_polarity")!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<{
    id: string;
    poleIds: { left: string; right: string };
  }>;
};

const ofKind = <T>(kind: string) =>
  Array.from(rows.entries())
    .filter(([k]) => k.startsWith(`${kind}/`))
    .map(([, v]) => v as T);

const stored = (path: Path) =>
  path === "handler"
    ? {
        polarities: useWorkspaceStore.getState().polarities ?? [],
        poles: useWorkspaceStore.getState().polarityPoles ?? [],
      }
    : {
        polarities: ofKind<Polarity>("workspace:polarity"),
        poles: ofKind<PolarityPole>("workspace:polarityPole"),
      };

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ polarities: [], polarityPoles: [] });
});

describe.each<Path>(["handler", "mcpHandler"])("create_polarity with its poles (%s)", (path) => {
  it("writes the polarity and an empty left and right pole, labels trimmed", async () => {
    const r = await create(
      { title: "Autonomy and standards", leftPole: " Autonomy ", rightPole: "Standards " },
      path
    );
    const { polarities, poles } = stored(path);
    expect(polarities).toEqual([
      {
        id: r.id,
        title: "Autonomy and standards",
        greaterPurpose: undefined,
        deeperFear: undefined,
      },
    ]);
    expect(poles).toEqual([
      {
        id: r.poleIds.left,
        polarityId: r.id,
        side: "left",
        label: "Autonomy",
        upsides: [],
        downsides: [],
      },
      {
        id: r.poleIds.right,
        polarityId: r.id,
        side: "right",
        label: "Standards",
        upsides: [],
        downsides: [],
      },
    ]);
  });

  it("refuses a polarity without both pole labels, as the page does", () => {
    for (const poles of [{}, { leftPole: "Autonomy" }, { leftPole: "Autonomy", rightPole: "  " }]) {
      expect(() => create({ title: "Autonomy and standards", ...poles }, path)).toThrow();
    }
    expect(() => create({ title: "  ", leftPole: "A", rightPole: "B" }, path)).toThrow();
    expect(stored(path).polarities).toEqual([]);
  });
});
