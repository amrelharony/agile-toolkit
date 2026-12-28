/**
 * The kudos helpers ask for a line of JSON, but the suggested models think
 * first and that counts toward the limit. Each call leaves room for both.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.hoisted(() => vi.fn(async () => ({ inputTokens: 1, outputTokens: 1 })));
vi.mock("@/lib/llm/registry", () => ({ getAdapter: async () => ({ call }) }));
vi.mock("@/lib/stores/llm-store", () => ({
  getActiveConfig: () => ({ provider: "openai", apiKey: "not-a-key", model: "gpt-6-luna" }),
  useLlmStore: {},
}));

import { detectDuplicate } from "@/lib/kudos/llm/dedup";
import { computeFairness } from "@/lib/kudos/llm/fairness";
import { analyseSentiment } from "@/lib/kudos/llm/sentiment";
import { suggestRecipients } from "@/lib/kudos/llm/suggest-recipient";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Kudos } from "@/lib/stores/workspace-types";

beforeEach(() => {
  call.mockClear();
  useWorkspaceStore.setState({ tokenSpend: [] });
});

describe("kudos calls leave room to think", () => {
  it.each([
    [
      "sentiment",
      () => analyseSentiment({ message: "Thanks!", theme: "teamwork" as never }),
      4_200,
    ],
    [
      "duplicates",
      () =>
        detectDuplicate({
          candidate: { id: "b", message: "Thanks!" } as Kudos,
          recent: [{ id: "a", message: "Thank you!" } as Kudos],
        }),
      4_200,
    ],
    [
      "fairness",
      () =>
        computeFairness({
          squadProfiles: [{ id: "p1", displayName: "P" }],
          recentKudos: [],
          recentSignals: [],
        }),
      4_600,
    ],
    [
      "recipients",
      () =>
        suggestRecipients({
          squadProfiles: [{ id: "p1", displayName: "P" }],
          recentHistoryEvents: [],
        }),
      4_500,
    ],
  ])("%s", async (_name, ask, limit) => {
    await ask();
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith(expect.anything(), expect.anything(), limit);
    // The Token-Cost Tracker's notice and guide say so: change them when this does.
    expect(useWorkspaceStore.getState().tokenSpend).toEqual([]);
  });
});
