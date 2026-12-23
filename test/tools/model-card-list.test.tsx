import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelCard } from "@/lib/stores/workspace-types";

/**
 * Model Card Builder's card list (audit V3 E14, T099): every card shows the
 * training data its downloads carry. The list showed Use, Eval, Limits and
 * License only, so training data could be reviewed nowhere on screen.
 *
 * And two cards under one name (a model's revisions: there is no edit) were
 * told apart nowhere: no date, no id, and one Remove name for both. Each
 * card now shows when it was last saved and the end of its id, and its
 * Remove is named by that id. The CSV, which had no id at all, ends with
 * an ID column.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/signals/signal-bus", () => ({ emitSignal: () => {} }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
/** The completeness prompt the page offers, as last rendered. */
const promptProps = vi.hoisted(() => ({
  current: null as null | { config: { prompts: { prompt: string }[] } },
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: (p: { config: { prompts: { prompt: string }[] } }) => {
    promptProps.current = p;
    return null;
  },
}));
const exportProps = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: Record<string, unknown>) => {
    exportProps.current = p;
    return null;
  },
}));

import { ModelCardClient } from "@/app/(tools)/model-card/model-card-client";

/** Two revisions of one model, saved half a second apart (the audit's pair). */
const atlas = (
  id: string,
  updatedAt: string,
  evaluation: string,
  limitations: string
): ModelCard => ({
  id,
  updatedAt,
  modelName: "Atlas-B",
  intendedUse: "Test routing",
  trainingData: "Generated, demo only",
  evaluation,
  limitations,
  license: "Internal",
});
const A = atlas(
  "62f56714-e450-4e8a-81d8-71f2be9672b7",
  "2026-12-15T14:17:32.751Z",
  "84%",
  "Limited languages"
);
const B = atlas(
  "2234b47b-7160-4b09-9e44-ad75947f6df1",
  "2026-12-15T14:17:33.247Z",
  "85%",
  "Five languages"
);
/** Saved with a name only. */
const BARE: ModelCard = {
  id: "modelCard_Q7xK2mPz",
  modelName: "Cirrus",
  updatedAt: "2026-12-10T08:00:00.000Z",
};

const items = () => screen.getAllByRole("listitem");

beforeEach(() => {
  exportProps.current = null;
  promptProps.current = null;
  useWorkspaceStore.setState({ modelCards: [A, B, BARE] });
});

describe("Model Card Builder list", () => {
  it("shows each card's training data with its other sections", () => {
    render(<ModelCardClient />);
    const [first, second, bare] = items();
    for (const li of [first, second]) {
      const lines = within(li)
        .getAllByText(/^(Use|Training data|Eval|Limits|License):$/)
        .map((label) => label.parentElement?.textContent);
      expect(lines).toEqual([
        "Use: Test routing",
        "Training data: Generated, demo only",
        expect.stringMatching(/^Eval: 8[45]%$/),
        expect.stringMatching(/^Limits: /),
        "License: Internal",
      ]);
    }
    // A card with no training data has no empty line for it.
    expect(within(bare).queryByText("Training data:")).toBeNull();
  });

  it("shows when each card was last saved, in local time to the minute, and its ID", () => {
    render(<ModelCardClient />);
    const local = (iso: string) =>
      new Date(iso).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    const meta = items().map((li) => {
      const time = li.querySelector("time");
      return [
        time?.getAttribute("datetime"),
        time?.textContent,
        li.querySelector("p")?.textContent,
      ];
    });
    expect(meta).toEqual([
      [A.updatedAt, local(A.updatedAt), `Updated ${local(A.updatedAt)} · ID be9672b7`],
      [B.updatedAt, local(B.updatedAt), `Updated ${local(B.updatedAt)} · ID 947f6df1`],
      // An agent's id: the 8 characters after "modelCard_".
      [BARE.updatedAt, local(BARE.updatedAt), `Updated ${local(BARE.updatedAt)} · ID Q7xK2mPz`],
    ]);
  });

  it("names each card's Remove by its model and ID, so two same-name cards differ", () => {
    render(<ModelCardClient />);
    expect(
      screen
        .getAllByRole("button", { name: /^Remove model card/ })
        .map((b) => b.getAttribute("aria-label"))
    ).toEqual([
      "Remove model card Atlas-B, ID be9672b7",
      "Remove model card Atlas-B, ID 947f6df1",
      "Remove model card Cirrus, ID Q7xK2mPz",
    ]);
  });

  it("shows a whole id when another card's id ends the same way", () => {
    // Ids an agent chose itself can share their last 8 characters.
    const gpt: ModelCard = { id: "gpt4-card-current", modelName: "GPT-4", updatedAt: A.updatedAt };
    const llama: ModelCard = {
      id: "llama-card-current",
      modelName: "Llama",
      updatedAt: B.updatedAt,
    };
    useWorkspaceStore.setState({ modelCards: [gpt, llama, BARE] });
    render(<ModelCardClient />);
    expect(
      screen
        .getAllByRole("button", { name: /^Remove model card/ })
        .map((b) => b.getAttribute("aria-label"))
    ).toEqual([
      "Remove model card GPT-4, ID gpt4-card-current",
      "Remove model card Llama, ID llama-card-current",
      "Remove model card Cirrus, ID Q7xK2mPz",
    ]);
    expect(within(items()[0]).getByText("gpt4-card-current")).toBeInTheDocument();
  });

  it("heads each card in the completeness prompt by the model and ID its Remove names", () => {
    // Both same-name cards were headed "### Atlas-B", so the review could
    // not say which revision it meant.
    render(<ModelCardClient />);
    const asHeading = (label: string | null) =>
      label?.replace(/^Remove model card (.*), ID (.*)$/, "### $1 (ID $2)");
    const removes = screen
      .getAllByRole("button", { name: /^Remove model card/ })
      .map((b) => asHeading(b.getAttribute("aria-label")));
    expect(removes).toEqual([
      "### Atlas-B (ID be9672b7)",
      "### Atlas-B (ID 947f6df1)",
      "### Cirrus (ID Q7xK2mPz)",
    ]);
    const prompt = promptProps.current?.config.prompts[0]?.prompt ?? "";
    expect(prompt.match(/^### .*$/gm)).toEqual(removes);
  });

  it("shows no date for a card saved without one, and a date that does not parse as stored", () => {
    // Stored before the agent's create and update stamped the date, a card
    // may have none, or any text.
    const undated = { id: "modelCard_N0date00", modelName: "Orion" } as ModelCard;
    const odd: ModelCard = { id: "modelCard_0ddDate0", modelName: "Vega", updatedAt: "last week" };
    useWorkspaceStore.setState({ modelCards: [undated, odd] });
    render(<ModelCardClient />);
    const [first, second] = items();
    expect(first.querySelector("time")).toBeNull();
    expect(first.querySelector("p")?.textContent).toBe("ID N0date00");
    expect(second.querySelector("p")?.textContent).toBe("Updated last week · ID 0ddDate0");
  });

  it("ends the CSV with each card's whole id, the same one the JSON carries", () => {
    render(<ModelCardClient />);
    const csv = exportProps.current?.csvData as { headers: string[]; rows: string[][] };
    // The earlier columns keep their places.
    expect(csv.headers).toEqual([
      "Model",
      "Intended use",
      "Training data",
      "Evaluation",
      "Limitations",
      "License",
      "Updated",
      "ID",
    ]);
    expect(csv.rows.map((r) => [r[0], r[3], r[7]])).toEqual([
      ["Atlas-B", "84%", A.id],
      ["Atlas-B", "85%", B.id],
      ["Cirrus", "", BARE.id],
    ]);
    const json = exportProps.current?.jsonData as ModelCard[];
    expect(json.map((c) => c.id)).toEqual(csv.rows.map((r) => r[7]));
  });
});
