/**
 * Wardley Map's add form before React hydrates it (audit V3 R01–R03 / S01's
 * early-typing class, as test/tools/early-typing-hydration.test.tsx plays it
 * for the prioritization tools): the form is in the server HTML, and text
 * typed into it then has no React handler behind it, so the next render
 * wrote the empty draft back. Its fields are disabled in the server HTML
 * now and come alive in the render right after hydration.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { fireEvent } from "@testing-library/react";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { WardleyMapClient } from "@/app/(tools)/wardley-map/wardley-map-client";

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  const r = root;
  if (r) act(() => r.unmount());
  container?.remove();
  root = null;
  container = null;
});

/** The add form's fields: name, evolution, visibility, description. */
const addFields = (c: HTMLElement) =>
  ["Component name", "Evolution (0-1)", "Visibility (0-1)", "Description"].map((label) => {
    const el = Array.from(
      c.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")
    ).find(
      (f) =>
        f.getAttribute("aria-label") === label ||
        (f.id && c.querySelector(`label[for="${f.id}"]`)?.textContent === label)
    );
    if (!el) throw new Error(`no field ${label}`);
    return el;
  });

describe("Wardley Map's add form before and after hydration", () => {
  it("takes no typing before the scripts arrive, and keeps what is typed once they have", async () => {
    useWorkspaceStore.setState({ wardleyMaps: [] });
    container = document.createElement("div");
    container.innerHTML = renderToString(<WardleyMapClient />);
    document.body.appendChild(container);
    const fields = addFields(container);
    for (const f of fields) expect(f).toBeDisabled();

    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      root = hydrateRoot(container!, <WardleyMapClient />, { onRecoverableError: () => {} });
    });
    errors.mockRestore();
    for (const f of fields) expect(f).toBeEnabled();

    const name = fields[0] as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Payments" } });
    await act(async () => {
      await Promise.resolve(useWorkspaceStore.persist.rehydrate());
    });
    expect(name.value).toBe("Payments");
  });
});
