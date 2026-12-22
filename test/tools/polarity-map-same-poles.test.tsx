import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Audit V3 T118 (the part #308 left): Polarity Map took one label for both
 * poles ("Autonomy" and "autonomy"), making two same-named cards that the
 * side, colour and CSV still told apart. A polarity is a tension between two
 * things, so the page's Create polarity and the agent's create_polarity now
 * both refuse the same label (trimmed, any case), through one rule
 * (missingPolarityFields / samePoleLabels in lib/polarity/model).
 */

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
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { PolarityMapClient } from "@/app/(tools)/polarity-map/polarity-map-client";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { missingPolarityFields } from "@/lib/polarity/model";
import "@/lib/actions/tools/polarity-map";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const action = () => registry.get("tool.polarity_map.create_polarity")!;

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ polarities: [], polarityPoles: [] });
});

describe("the same label for both poles (T118)", () => {
  it("is what the shared rule says is wrong, trimmed and in any case", () => {
    expect(
      missingPolarityFields({ title: "Autonomy", leftPole: "Autonomy", rightPole: "  autonomy " })
    ).toEqual(["a right pole label that differs from the left one"]);
    expect(
      missingPolarityFields({ title: "Autonomy", leftPole: "Autonomy", rightPole: "Alignment" })
    ).toEqual([]);
  });

  it("is refused by the page's Create polarity, which says why", () => {
    render(<PolarityMapClient />);
    fireEvent.change(screen.getByLabelText("Polarity title"), {
      target: { value: "Autonomy and standards" },
    });
    fireEvent.change(screen.getByLabelText("Left pole label"), { target: { value: "Autonomy" } });
    fireEvent.change(screen.getByLabelText("Right pole label"), { target: { value: "AUTONOMY " } });
    fireEvent.click(screen.getByRole("button", { name: /Create polarity/ }));

    expect(useWorkspaceStore.getState().polarities ?? []).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a right pole label that differs from the left one to create the polarity."
    );
    // The right pole is the field marked wrong, as a blank one is.
    const right = screen.getByLabelText("Right pole label");
    expect(right).toHaveAttribute("aria-invalid", "true");
    expect(right).toHaveAttribute("aria-describedby", screen.getByRole("alert").id);
    expect(screen.getByLabelText("Left pole label")).not.toHaveAttribute("aria-invalid");

    // A different label creates it, as before.
    fireEvent.change(screen.getByLabelText("Right pole label"), {
      target: { value: "Standards" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create polarity/ }));
    expect(useWorkspaceStore.getState().polarities ?? []).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is refused by create_polarity, on both paths, with a message on rightPole", () => {
    const params = {
      title: "Autonomy and standards",
      leftPole: "Autonomy",
      rightPole: " autonomy",
    };
    const parsed = action().paramsSchema.safeParse(params);
    expect(parsed.success).toBe(false);
    const issue = parsed.success ? undefined : parsed.error.issues[0];
    expect(issue?.path).toEqual(["rightPole"]);
    expect(issue?.message).toMatch(/differ from leftPole/);

    for (const path of ["handler", "mcpHandler"] as const) {
      expect(() => action()[path]!(action().paramsSchema.parse(params), ctx)).toThrow();
    }
    expect(useWorkspaceStore.getState().polarities ?? []).toEqual([]);
    expect(rows.size).toBe(0);
  });

  it("(control) two different labels still create the polarity and its poles", async () => {
    const params = {
      title: "Autonomy and standards",
      leftPole: "Autonomy",
      rightPole: "Standards",
    };
    await action().handler(action().paramsSchema.parse(params), ctx);
    await action().mcpHandler!(action().paramsSchema.parse(params), ctx);
    expect(useWorkspaceStore.getState().polarityPoles ?? []).toHaveLength(2);
    expect(rows.size).toBe(3);
  });
});
