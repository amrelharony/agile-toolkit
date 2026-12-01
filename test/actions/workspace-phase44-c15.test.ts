/**
 * The workspace.sm_growth_step CRUD counts only real open steps toward a
 * growth plan's cap (TOOL_LIST_MAX.growthOpenSteps), as Scrum Master
 * Growth's page and Amr's add_step and set_step do: example steps are never
 * counted (common-p3, "State and data"). Otherwise an agent's write through
 * the CRUD would be refused where the page allows it. On both transports.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async () => []),
    serverGetEntity: vi.fn(async () => null),
    serverUpsertEntity: vi.fn(async () => {}),
    serverDeleteEntity: vi.fn(async () => {}),
  };
});

import { makeContext } from "@/lib/actions/context";
import { registry } from "@/lib/actions/registry";
import * as serverStore from "@/lib/actions/server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { TOOL_LIST_MAX, type SmGrowthStep } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { SM_GROWTH_STEP } from "../stores/phase44-fixtures";
import "@/lib/actions/workspace";

const T = "workspace.sm_growth_step";
const NOW = "2026-12-01T08:00:00.000Z";
const FULL = /Finish or drop a step first\. Nothing was saved\./;

const upsertEntity = vi.mocked(serverStore.serverUpsertEntity);
const listEntities = vi.mocked(serverStore.serverListEntities);

const step = (id: string, status: SmGrowthStep["status"] = "todo"): SmGrowthStep => ({
  ...SM_GROWTH_STEP,
  id,
  status,
  doneAt: undefined,
});

/** `n` real open steps, to do and doing in turn. */
const real = (n: number) =>
  Array.from({ length: n }, (_, i) => step(`gstep_${i}`, i % 2 ? "doing" : "todo"));

/** Three open example steps, as Load an example leaves them. */
const examples = [1, 2, 3].map((i) => step(exampleId(`smg-step-${i}`), i % 2 ? "todo" : "doing"));

/** Run `create` the way both transports do: params validated first. */
async function create(entity: unknown, mcp: boolean) {
  const a = registry.get(`${T}.create`)!;
  const parsed = a.paramsSchema.safeParse({ entity });
  if (!parsed.success) throw new Error(`rejected: ${parsed.error.message}`);
  return mcp
    ? a.mcpHandler!(parsed.data, makeContext("u", "mcp"))
    : a.handler(parsed.data, makeContext("u", "agent"));
}

/** Store `rows` where each transport reads them. */
function seed(rows: SmGrowthStep[]) {
  useWorkspaceStore.setState({ smGrowthSteps: rows });
  listEntities.mockResolvedValue(rows as never[]);
}

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
  upsertEntity.mockClear();
  listEntities.mockReset();
  listEntities.mockResolvedValue([]);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("workspace.sm_growth_step leaves example steps out of the open count", () => {
  it.each([false, true])(
    "refuses a 31st real open step beside 3 example ones (over MCP: %s)",
    async (mcp) => {
      seed([...real(TOOL_LIST_MAX.growthOpenSteps), ...examples]);
      await expect(create({ ...step("new"), id: undefined }, mcp)).rejects.toThrow(FULL);
      expect(upsertEntity).not.toHaveBeenCalled();
    }
  );

  it.each([false, true])(
    "takes a 30th real open step beside 3 example ones (over MCP: %s)",
    async (mcp) => {
      seed([...real(TOOL_LIST_MAX.growthOpenSteps - 1), ...examples]);
      const out = (await create({ ...step("new"), id: undefined }, mcp)) as { id: string };
      expect(out.id).toMatch(/^gstep_/);
      if (mcp) expect(upsertEntity).toHaveBeenCalledTimes(1);
      else
        expect(useWorkspaceStore.getState().smGrowthSteps).toHaveLength(
          TOOL_LIST_MAX.growthOpenSteps - 1 + examples.length + 1
        );
    }
  );
});
