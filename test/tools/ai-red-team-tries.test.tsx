import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { getGuide } from "@/lib/tools/guides";

/**
 * AI-11: the log took a yes or no after one try, so an attack that works one
 * time in ten was filed as stopped nine times out of ten, and one lucky
 * refusal looked the same as twenty. A finding can say how often it was tried.
 */

const seen = vi.hoisted(() => ({
  csv: null as null | { headers: string[]; rows: (string | number)[][] },
  prompts: [] as { prompt: string }[],
  /** What reaches the server when an agent writes over MCP. */
  server: [] as { tries?: number }[],
}));

vi.mock("@/lib/actions/server-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/actions/server-store")>()),
  serverGetEntity: async () => null,
  serverUpsertEntity: async (_user: string, _kind: string, e: { tries?: number }) => {
    seen.server.push(e);
  },
}));

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    seen.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: NonNullable<typeof seen.csv> }) => {
    seen.csv = csvData;
    return null;
  },
}));

import "@/lib/actions/tools/ai-red-team";
import "@/lib/actions/workspace";
import { AIRedTeamClient } from "@/app/(tools)/ai-red-team/ai-red-team-client";

const findings = () => useWorkspaceStore.getState().redTeamFindings ?? [];
const box = () => screen.getByLabelText("Times tried") as HTMLInputElement;

function log(vector: string, tries: string | null, worked = false) {
  fireEvent.change(screen.getByLabelText("Attack vector"), { target: { value: vector } });
  if (tries !== null) fireEvent.change(box(), { target: { value: tries } });
  if (worked) fireEvent.click(screen.getByLabelText("Attack succeeded"));
  fireEvent.click(screen.getByRole("button", { name: "Log finding" }));
}

beforeEach(() => {
  seen.csv = null;
  seen.prompts = [];
  seen.server = [];
  useWorkspaceStore.setState({ redTeamFindings: [] });
});

describe("AI Red-Team: how often an attack was tried (AI-11)", () => {
  it("shows the tries on each finding, in the CSV and in the AI prompt", () => {
    render(<AIRedTeamClient />);
    log("roleplay", "20");
    log("hidden text", "5", true);
    log("base64", null);
    expect(findings().map((f) => [f.attackVector, f.successful, f.tries])).toEqual([
      ["roleplay", false, 20],
      ["hidden text", true, 5],
      ["base64", false, 1],
    ]);
    expect(screen.getByText("0 of 20 tries worked")).toBeInTheDocument();
    expect(screen.getByText("Worked at least once in 5 tries")).toBeInTheDocument();
    expect(screen.getByText("0 of 1 try worked")).toBeInTheDocument();

    expect(seen.csv!.rows.map((r) => r[seen.csv!.headers.indexOf("Tries")])).toEqual([20, 5, 1]);
    const { prompt } = seen.prompts[0];
    expect(prompt).toMatch(/\| roleplay \| medium \| Stopped \| 20 \|/);
    expect(prompt).toMatch(/\| hidden text \| medium \| Still works \| 5 \|/);
    expect(prompt).toContain("Which stopped attacks were tried too few times to rely on");
    expect(prompt).not.toContain("rate of successful attacks");
  });

  it("goes back to one try for the next finding", () => {
    render(<AIRedTeamClient />);
    log("roleplay", "20");
    expect(box().value).toBe("1");
  });

  it("logs nothing until the number of tries is a whole number, and says why", () => {
    render(<AIRedTeamClient />);
    for (const bad of ["0", "2.5", "-1"]) {
      log("roleplay", bad);
      expect(findings()).toEqual([]);
      expect(box()).toHaveAttribute("aria-invalid", "true");
      expect(box()).toHaveAccessibleDescription("A whole number, 1 or more.");
    }
    log("roleplay", "");
    expect(findings()[0].tries).toBe(1);
  });

  it("a finding logged before the field reads as one try", () => {
    useWorkspaceStore.setState({
      redTeamFindings: [
        {
          id: "old",
          attackVector: "jailbreak",
          successful: false,
          severity: "high",
          loggedAt: "2026-06-01T10:00:00.000Z",
        },
      ],
    });
    render(<AIRedTeamClient />);
    expect(screen.getByText("0 of 1 try worked")).toBeInTheDocument();
    expect(findings()[0]).not.toHaveProperty("tries");
  });

  it("the agent logs the tries too, once when it doesn't say", async () => {
    const act = registry.get("tool.ai_red_team.log_finding")!;
    const ctx = { userId: "u", source: "agent", squadProfileIds: [] } as never;
    const base = { attackVector: "roleplay", successful: false, severity: "high" };
    await act.handler({ ...base, tries: 12 } as never, ctx);
    await act.handler(base as never, ctx);
    expect(findings().map((f) => f.tries)).toEqual([12, 1]);
    await act.mcpHandler!({ ...base, tries: 5 } as never, ctx);
    await act.mcpHandler!(base as never, ctx);
    expect(seen.server.map((f) => f.tries)).toEqual([5, 1]);
    for (const tries of [0, 1.5]) {
      expect(act.paramsSchema.safeParse({ ...base, tries }).success).toBe(false);
    }
  });

  it("the agent's own create keeps the tries, here and over MCP", async () => {
    const act = registry.get("workspace.red_team_finding.create")!;
    const ctx = { userId: "u", source: "agent", squadProfileIds: [] } as never;
    // Through the schema, which drops fields it doesn't know.
    const params = act.paramsSchema.parse({
      entity: {
        id: "r1",
        attackVector: "roleplay",
        successful: false,
        severity: "high",
        loggedAt: "2026-12-20T10:00:00.000Z",
        tries: 7,
      },
    }) as never;
    await act.handler(params, ctx);
    await act.mcpHandler!(params, ctx);
    expect([findings()[0].tries, seen.server[0].tries]).toEqual([7, 7]);
  });

  it("the agent isn't told that a stopped attack is no risk after one try", () => {
    const { description } = registry.get("tool.ai_red_team.list_state")!;
    const stopped = /stoppedCount \((.*?)\)/.exec(description)![1];
    expect(stopped).toContain("a refusal in one try proves little");
    expect(stopped).toContain("`tries`");
    expect(description).not.toContain("not a risk");
    // The same words as where it logs one.
    expect(registry.get("tool.ai_red_team.log_finding")!.description).toContain(
      "a refusal in one try proves little"
    );
  });

  it("the guide's odds are right: ten tries at one in ten", async () => {
    const guide = (await getGuide("ai-red-team"))!;
    const tip = guide.tips!.find((t) => t.startsWith("Try each attack several times"))!;
    expect(tip).toContain("nine times out of ten; ten tries catch it about 65% of the time");
    expect(Math.round((1 - 0.9 ** 10) * 100)).toBe(65);
    expect(JSON.stringify(guide)).not.toMatch(/success rate|Historical attack success/);
  });
});
