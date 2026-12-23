import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { registry } from "@/lib/actions/registry";
import type { WardleyComponent } from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/wardley-map";

/**
 * Wardley Map's coordinates keep the shared 0–1 rule (lib/metrics/validate,
 * as Stacey Matrix's axes do): a value outside 0–1 or a cleared field is an
 * error under its field, never a clamp to 0/1 or a 0.5 stand-in, in the
 * add form and in a component's inline evolution and visibility. Nothing is
 * stored or logged until it is right, and what was typed stays. 0 and 1 are
 * values. The agent's add_component refuses the same values with the same
 * message.
 */

const hist = vi.hoisted(() => ({ log: vi.fn() }));

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: hist.log }),
}));

import { WardleyMapClient } from "@/app/(tools)/wardley-map/wardley-map-client";

const WM_ID = "wardleyMap:current";
const components = (): WardleyComponent[] =>
  (useWorkspaceStore.getState().wardleyMaps ?? []).find((d) => d.id === WM_ID)?.components ?? [];
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const EVOLUTION = "Evolution (0-1)";
const VISIBILITY = "Visibility (0-1)";

function add(name: string, evolution: string, visibility: string) {
  fireEvent.change(field("Component name"), { target: { value: name } });
  fireEvent.change(field(EVOLUTION), { target: { value: evolution } });
  fireEvent.change(field(VISIBILITY), { target: { value: visibility } });
  fireEvent.click(screen.getByRole("button", { name: /Add component/ }));
}

/** The message under a field, by its aria-describedby. */
function messageFor(label: string): string | null {
  const id = field(label).getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

function expectNothingAdded() {
  expect(components()).toEqual([]);
  expect(hist.log).not.toHaveBeenCalled();
}

beforeEach(() => {
  useWorkspaceStore.setState({ wardleyMaps: [] });
  hist.log.mockReset();
});

describe("Wardley Map add form: a coordinate outside 0–1 is an error, never a clamp", () => {
  it("refuses 7 / 3 instead of storing 1.00 / 1.00, and keeps what was typed", () => {
    render(<WardleyMapClient />);
    add("Payments", "7", "3");
    expectNothingAdded();
    expect(messageFor(EVOLUTION)).toBe("Use a number from 0 to 1.");
    expect(messageFor(VISIBILITY)).toBe("Use a number from 0 to 1.");
    expect(field(EVOLUTION)).toHaveAttribute("aria-invalid", "true");
    expect(field("Component name").value).toBe("Payments");
    expect(field(EVOLUTION).value).toBe("7");
    expect(field(VISIBILITY).value).toBe("3");
    expect(document.activeElement).toBe(field(EVOLUTION));
  });

  it("names only the coordinate that is wrong, and the message follows the typing", () => {
    render(<WardleyMapClient />);
    add("Search", "0.4", "-0.5");
    expectNothingAdded();
    expect(messageFor(EVOLUTION)).toBeNull();
    expect(field(EVOLUTION)).not.toHaveAttribute("aria-invalid");
    expect(messageFor(VISIBILITY)).toBe("Use a number from 0 to 1.");
    expect(document.activeElement).toBe(field(VISIBILITY));

    fireEvent.change(field(VISIBILITY), { target: { value: "1.5" } });
    expect(messageFor(VISIBILITY)).toBe("Use a number from 0 to 1.");
    fireEvent.change(field(VISIBILITY), { target: { value: "0.6" } });
    expect(messageFor(VISIBILITY)).toBeNull();
  });

  it("asks for a cleared coordinate instead of adding it at 0.5", () => {
    render(<WardleyMapClient />);
    add("Hosting", "", "0.2");
    expectNothingAdded();
    expect(messageFor(EVOLUTION)).toBe("Enter a number from 0 to 1.");
    expect(field(EVOLUTION).value).toBe("");
  });

  it("leaves a cleared field blank when it loses focus, rather than filling in 0.50", () => {
    render(<WardleyMapClient />);
    fireEvent.change(field(EVOLUTION), { target: { value: "" } });
    fireEvent.blur(field(EVOLUTION));
    fireEvent.change(field(VISIBILITY), { target: { value: "4" } });
    fireEvent.blur(field(VISIBILITY));
    expect(field(EVOLUTION).value).toBe("");
    expect(field(VISIBILITY).value).toBe("4");
  });

  it("adds once fixed, clears the message and resets the form", () => {
    render(<WardleyMapClient />);
    add("Payments", "7", "0.8");
    fireEvent.change(field(EVOLUTION), { target: { value: "0.7" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add component/ }));
    expect(components()).toHaveLength(1);
    expect(components()[0]).toMatchObject({ name: "Payments", evolution: 0.7, visibility: 0.8 });
    expect(hist.log).toHaveBeenCalledTimes(1);
    expect(field(EVOLUTION).value).toBe("0.50");
  });

  it("adds 0 / 0 and 1 / 1 as typed, and the prefilled 0.50 / 0.50", () => {
    render(<WardleyMapClient />);
    add("Power", "0", "0");
    add("Customer", "1", "1");
    fireEvent.change(field("Component name"), { target: { value: "Middle" } });
    fireEvent.click(screen.getByRole("button", { name: /Add component/ }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(components().map((c) => [c.name, c.evolution, c.visibility])).toEqual([
      ["Power", 0, 0],
      ["Customer", 1, 1],
      ["Middle", 0.5, 0.5],
    ]);
  });
});

describe("Wardley Map inline coordinates: an error under the field, never a clamp", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({
      wardleyMaps: [
        {
          id: WM_ID,
          components: [{ id: "c1", name: "User", evolution: 0.2, visibility: 0.9 }],
          links: [],
        },
      ],
    });
  });

  const INLINE_EVO = "Evolution for User";
  const INLINE_VIS = "Visibility for User";

  function edit(label: string, value: string) {
    const input = field(label);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  }

  it("keeps the stored value when 1.5 is typed, and says why", () => {
    render(<WardleyMapClient />);
    edit(INLINE_EVO, "1.5");
    expect(components()[0]).toMatchObject({ evolution: 0.2, visibility: 0.9 });
    expect(hist.log).not.toHaveBeenCalled();
    expect(field(INLINE_EVO).value).toBe("1.5");
    expect(field(INLINE_EVO)).toHaveAttribute("aria-invalid", "true");
    expect(messageFor(INLINE_EVO)).toBe("Use a number from 0 to 1.");
  });

  it("keeps the stored value when the field is cleared, instead of moving it to 0", () => {
    render(<WardleyMapClient />);
    edit(INLINE_VIS, "");
    expect(components()[0]).toMatchObject({ evolution: 0.2, visibility: 0.9 });
    expect(messageFor(INLINE_VIS)).toBe("Enter a number from 0 to 1.");
  });

  it("moves the component once fixed, and takes 0 and 1 as values", () => {
    render(<WardleyMapClient />);
    edit(INLINE_EVO, "-0.2");
    expect(messageFor(INLINE_EVO)).toBe("Use a number from 0 to 1.");
    edit(INLINE_EVO, "0");
    expect(messageFor(INLINE_EVO)).toBeNull();
    expect(field(INLINE_EVO)).not.toHaveAttribute("aria-invalid");
    edit(INLINE_VIS, "1");
    expect(components()[0]).toMatchObject({ evolution: 0, visibility: 1 });
    expect(hist.log).toHaveBeenCalledTimes(2);
  });
});

describe("tool.wardley_map.add_component: the page's rule", () => {
  const addComponent = registry.get("tool.wardley_map.add_component")!;
  const issues = (p: unknown) => {
    const r = addComponent.paramsSchema.safeParse(p);
    return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  };

  it("refuses a coordinate outside 0–1 with the page's message", () => {
    expect(issues({ name: "Payments", evolution: 7, visibility: 0.5 })).toEqual([
      "evolution: Use a number from 0 to 1.",
    ]);
    expect(issues({ name: "Payments", evolution: 0.5, visibility: -0.1 })).toEqual([
      "visibility: Use a number from 0 to 1.",
    ]);
  });

  it("takes 0 and 1 as values", () => {
    expect(issues({ name: "Power", evolution: 0, visibility: 0 })).toEqual([]);
    expect(issues({ name: "Customer", evolution: 1, visibility: 1 })).toEqual([]);
  });
});
