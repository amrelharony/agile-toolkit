import { beforeEach, describe, expect, it } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ExampleMap } from "@/lib/stores/workspace-types";
import {
  blankMap,
  mapSignals,
  suggestedVerdict,
  withExample,
  withRule,
  withVerdict,
} from "@/lib/example-mapping/model";

import "@/lib/actions/tools/example-mapping";

/**
 * Example Mapping (audit V3 T133): "Ready to build" on a map with no rules,
 * or with a rule that has no example, is flagged in what the map says, on
 * the page and in the agent's list, so the verdict gets a second look.
 */

const NOW = "2026-11-23T10:00:00.000Z";
const NO_RULES = "Marked ready to build, but the map has no rules yet: check the verdict.";
const NO_EXAMPLE = "Marked ready to build, but a rule has no example yet: check the verdict.";

const map = (over: Partial<ExampleMap> = {}): ExampleMap => ({
  ...blankMap({ title: "Pay with a saved card" }, "exmap_a", NOW),
  ...over,
});
const texts = (m: ExampleMap) => mapSignals(m).map((s) => s.text);

beforeEach(() => {
  useWorkspaceStore.setState({ exampleMaps: [], stories: [] });
});

describe("Example Mapping: ready with nothing behind it", () => {
  it("flags Ready on a map with no rules", () => {
    const ready = withVerdict(map(), "ready", NOW);
    expect(mapSignals(ready)).toContainEqual({
      id: "ready-unbacked",
      tone: "warn",
      text: NO_RULES,
    });
  });

  it("flags Ready while a rule has no example, and not once each rule has one", () => {
    const oneRule = withRule(map(), "An expired card is refused", "r1", NOW)!;
    expect(texts(withVerdict(oneRule, "ready", NOW))).toContain(NO_EXAMPLE);
    const backed = withExample(oneRule, { ruleId: "r1", text: "Maria's card expired" }, "e1", NOW)!;
    expect(texts(withVerdict(backed, "ready", NOW))).not.toContain(NO_EXAMPLE);
    expect(mapSignals(withVerdict(backed, "ready", NOW)).map((s) => s.id)).not.toContain(
      "ready-unbacked"
    );
    // Other verdicts, and none, aren't flagged; the suggestion is unchanged.
    expect(texts(withVerdict(oneRule, "not-yet", NOW))).not.toContain(NO_EXAMPLE);
    expect(texts(oneRule)).not.toContain(NO_EXAMPLE);
    expect(suggestedVerdict(withVerdict(map(), "ready", NOW))).toBeNull();
  });

  it("says the same in the agent's list", async () => {
    useWorkspaceStore.getState().upsertExampleMap(withVerdict(map(), "ready", NOW));
    const out = (await registry
      .get("tool.example_mapping.list_state")!
      .handler({}, { userId: "test-user", source: "agent", squadProfileIds: [] })) as {
      maps: { signals: string[] }[];
    };
    expect(out.maps[0].signals).toContain(NO_RULES);
  });
});
