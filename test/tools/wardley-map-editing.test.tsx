import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WardleyMap } from "@/lib/stores/workspace-types";

/**
 * Wardley Map's lists: a coordinate box only saves what was typed in it, so
 * Tab through a row neither rounds a value nor logs a move; removing a
 * component (with its links) or a link offers Undo, which keeps what was
 * done since; a pair already linked is said to be; and the keyboard stays
 * beside the row that went, or at the box for the next one.
 */

const hist = vi.hoisted(() => ({ log: vi.fn() }));
const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: hist.log }),
}));
// Radix Select needs a real browser: a plain select with the same names stands in.
vi.mock("@/components/ui/select", async () => {
  const { createContext, forwardRef, useContext } = await import("react");
  const Ctx = createContext<{ value?: string; onValueChange?: (v: string) => void }>({});
  return {
    Select: (props: {
      value?: string;
      onValueChange?: (v: string) => void;
      children: ReactNode;
    }) => <Ctx.Provider value={props}>{props.children}</Ctx.Provider>,
    SelectTrigger: forwardRef<HTMLInputElement, { "aria-label"?: string }>(
      function SelectTrigger(props, ref) {
        const { value, onValueChange } = useContext(Ctx);
        return (
          <input
            ref={ref}
            aria-label={props["aria-label"]}
            value={value ?? ""}
            onChange={(e) => onValueChange?.(e.target.value)}
          />
        );
      }
    ),
    SelectValue: () => null,
    SelectContent: () => null,
    SelectItem: () => null,
  };
});

import { WardleyMapClient } from "@/app/(tools)/wardley-map/wardley-map-client";

const WM_ID = "wardleyMap:current";
const at = (id: string, name: string, evolution: number, visibility = 0.5) => ({
  id,
  name,
  evolution,
  visibility,
});
const map = () =>
  (useWorkspaceStore.getState().wardleyMaps ?? []).find((d) => d.id === WM_ID) as WardleyMap;
const ids = (list: readonly { id: string }[]) => list.map((x) => x.id);
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const press = (name: string | RegExp) => {
  const button = screen.getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
};
const pick = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  hist.log.mockReset();
  toastSpy.mockReset();
  toastSpy.error.mockReset();
  useWorkspaceStore.setState({
    wardleyMaps: [
      {
        id: WM_ID,
        components: [at("a", "App", 0.249), at("b", "Billing", 0.6), at("c", "Cloud", 0.9)],
        links: [
          { id: "ab", fromId: "a", toId: "b" },
          { id: "bc", fromId: "b", toId: "c" },
        ],
      },
    ],
  });
});

describe("a component's coordinate boxes", () => {
  it("save and log nothing when nothing was typed in them", () => {
    render(<WardleyMapClient />);
    const box = screen.getByLabelText<HTMLInputElement>("Evolution for App");
    expect(box.value).toBe("0.25");
    fireEvent.focus(box);
    fireEvent.blur(box);
    expect(map().components[0].evolution).toBe(0.249);
    fireEvent.change(box, { target: { value: "0.4" } });
    fireEvent.blur(box);
    expect(map().components[0].evolution).toBe(0.4);
    fireEvent.focus(box);
    fireEvent.blur(box);
    expect(hist.log).toHaveBeenCalledTimes(1);
  });
});

describe("the average evolution", () => {
  it("has no number while the map is empty", () => {
    const average = () =>
      screen.getByText("Avg evolution").parentElement?.nextElementSibling?.textContent;
    const { unmount } = render(<WardleyMapClient />);
    expect(average()).toBe("0.58");
    unmount();
    useWorkspaceStore.setState({ wardleyMaps: [] });
    render(<WardleyMapClient />);
    expect(average()).toBe("—");
  });
});

describe("removing, with Undo", () => {
  it("puts a component and its links back, keeping what was done since", () => {
    render(<WardleyMapClient />);
    press("Remove Billing");
    expect(ids(map().components)).toEqual(["a", "c"]);
    expect(map().links).toEqual([]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Removed “Billing” and its 2 links");
    const box = screen.getByLabelText("Evolution for Cloud");
    fireEvent.change(box, { target: { value: "0.8" } });
    fireEvent.blur(box);
    undoLast();
    expect(ids(map().components)).toEqual(["a", "b", "c"]);
    expect(map().components[2].evolution).toBe(0.8);
    expect(ids(map().links)).toEqual(["ab", "bc"]);
  });

  it("puts a link back", () => {
    render(<WardleyMapClient />);
    press("Remove link App to Billing");
    expect(ids(map().links)).toEqual(["bc"]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Removed the link “App” → “Billing”");
    undoLast();
    expect(ids(map().links)).toEqual(["ab", "bc"]);
  });

  it("drops a removed component from the link being made", () => {
    render(<WardleyMapClient />);
    pick("From component", "c");
    press("Remove Cloud");
    pick("To component", "a");
    expect(screen.getByRole("button", { name: "Link" })).toBeDisabled();
  });
});

describe("links", () => {
  it("say so when the two are already linked", () => {
    render(<WardleyMapClient />);
    pick("From component", "a");
    pick("To component", "b");
    press("Link");
    expect(map().links).toHaveLength(2);
    expect(toastSpy.error).toHaveBeenCalledWith("“App” is already linked to “Billing”.");
  });
});

describe("keeping your place", () => {
  const focusOn = (find: () => HTMLElement) => waitFor(() => expect(find()).toHaveFocus());

  it("goes to the box for the next component, and the next link", async () => {
    render(<WardleyMapClient />);
    fireEvent.change(screen.getByLabelText("Component name"), { target: { value: "Data" } });
    press("Add component");
    await focusOn(() => screen.getByLabelText("Component name"));
    pick("From component", "a");
    pick("To component", "c");
    press("Link");
    await focusOn(() => screen.getByLabelText("From component"));
  });

  it("stays beside a removed row, and goes to the box to add one when none is left", async () => {
    render(<WardleyMapClient />);
    press("Remove link App to Billing");
    await focusOn(() => screen.getByRole("button", { name: "Remove link Billing to Cloud" }));
    press("Remove link Billing to Cloud");
    await focusOn(() => screen.getByLabelText("From component"));
    press("Remove App");
    await focusOn(() => screen.getByRole("button", { name: "Remove Billing" }));
    press("Remove Billing");
    await focusOn(() => screen.getByRole("button", { name: "Remove Cloud" }));
    press("Remove Cloud");
    await focusOn(() => screen.getByLabelText("Component name"));
  });
});
