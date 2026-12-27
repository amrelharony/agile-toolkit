import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Vector Store Inventory: Add saved a blank or 0 dimension as 0, so an
 * unknown dimension looked like a real one, and the agent's add_collection
 * refused the same record (audit T098). Add now takes the agent's rule
 * (lib/vector-store/dim): a whole number above 0.
 */

const toasts = vi.hoisted(() => ({ errors: [] as string[] }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    success: () => {},
    info: () => {},
    warning: () => {},
    message: () => {},
    dismiss: () => {},
    error: (m: string) => toasts.errors.push(m),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { VectorStoreInventoryClient } from "@/app/(tools)/vector-store-inventory/vector-store-inventory-client";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const stored = () => useWorkspaceStore.getState().vectorCollections ?? [];

function add(dim: string, docs = "120") {
  fireEvent.change(screen.getByLabelText("Collection name"), { target: { value: "faq" } });
  fireEvent.change(screen.getByLabelText("Embedding model"), {
    target: { value: "text-embedding-3-small" },
  });
  fireEvent.change(screen.getByLabelText("Dimension"), { target: { value: dim } });
  fireEvent.change(screen.getByLabelText("Doc count"), { target: { value: docs } });
  fireEvent.click(screen.getByRole("button", { name: "Add collection" }));
}

beforeEach(() => {
  toasts.errors = [];
  useWorkspaceStore.setState({ vectorCollections: [] });
});

describe("Vector Store Inventory: the dimension is a whole number above 0", () => {
  it("refuses a blank or 0 dimension, saying why, and keeps what was typed", () => {
    render(<VectorStoreInventoryClient />);
    add("");
    expect(toasts.errors).toEqual([
      "Dimension is required: the embedding's vector size (e.g. 1536).",
    ]);
    add("0");
    expect(toasts.errors[1]).toBe('Dimension must be a whole number above 0 (got "0").');
    expect(stored()).toEqual([]);
    expect(screen.getByLabelText("Collection name")).toHaveValue("faq");
  });

  it("saves a positive dimension, and a blank doc count as 0", () => {
    render(<VectorStoreInventoryClient />);
    add("1536", "");
    expect(toasts.errors).toEqual([]);
    expect(stored()).toMatchObject([{ name: "faq", dim: 1536, docCount: 0 }]);
  });

  it("doesn't save a doc count the browser can't read as 0", () => {
    render(<VectorStoreInventoryClient />);
    const box = screen.getByLabelText("Doc count");
    // A browser reports "5-" in a number box as "" with validity.badInput.
    Object.defineProperty(box, "validity", { configurable: true, value: { badInput: true } });
    add("1536", "");
    expect(toasts.errors).toEqual(["Doc count: enter a number, or clear it."]);
    expect(stored()).toEqual([]);
    expect(box).toHaveFocus();
  });
});
