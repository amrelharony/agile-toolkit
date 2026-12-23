/**
 * tool.rlhf_log.record_comparison redacts PII the way the page's Log pair
 * does (lib/rlhf/redact), on both transports: from the prompt, both
 * responses, the reviewer and the reason, on by default. It used to store
 * all of them as given while the page redacted by default (audit E03 /
 * T097, the redaction half; "agent and MCP actions skip the UI's rules").
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RlhfPair } from "@/lib/stores/workspace-types";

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

import "@/lib/actions/tools/rlhf-log";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";

const record = (params: Record<string, unknown>, path: Path) => {
  const action = registry.get("tool.rlhf_log.record_comparison")!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<Record<string, unknown>>;
};

const stored = (path: Path): RlhfPair[] =>
  path === "handler"
    ? (useWorkspaceStore.getState().rlhfPairs ?? [])
    : (Array.from(rows.values()) as RlhfPair[]);

const withPii = {
  prompt: "Email ana@example.com about the refund",
  responseA: "Call +44 20 7946 0958 today",
  responseB: "No contact details here",
  winner: "A",
  reviewer: "sam@example.com",
  reason: "A leaked key sk-ant-abcdefghijklmnopqrstuvwxyz",
};

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ rlhfPairs: [] });
});

describe.each<Path>(["handler", "mcpHandler"])("record_comparison redaction (%s)", (path) => {
  it("redacts the prompt, responses, reviewer and reason by default, naming them", async () => {
    const r = await record(withPii, path);
    expect(r).toEqual({
      added: true,
      id: r.id,
      redacted: ["prompt", "responseA", "reviewer", "reason"],
    });
    expect(stored(path)).toMatchObject([
      {
        prompt: "Email [redacted:email] about the refund",
        responseA: "Call [redacted:phone] today",
        responseB: "No contact details here",
        reviewer: "[redacted:email]",
        reason: "A leaked key [redacted:anthropic-key]",
      },
    ]);
  });

  it("keeps the text as given with redact: false, and warns which fields hold PII", async () => {
    const r = await record({ ...withPii, redact: false }, path);
    expect(r).toEqual({
      added: true,
      id: r.id,
      redacted: [],
      warning:
        "PII detected in this entry (prompt, responseA, reviewer, reason): stored and exported as-is.",
    });
    expect(stored(path)[0]).toMatchObject({ reviewer: "sam@example.com", reason: withPii.reason });
  });
});
