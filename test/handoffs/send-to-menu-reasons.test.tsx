/**
 * "Send to…" never greys a route out without saying why (Phase 2 follow-up
 * 6, the Phase 3 base's package R): a route the item can't take yet shows
 * the route's own reason (`HandoffRoute.problem`) under its greyed name. The
 * item keeps its name (aria-labelledby: the label alone), the reason is its
 * description, it stays reachable with the arrow keys, and choosing it sends
 * nothing.
 */

import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadSendToMenuItems,
  SendToMenu,
  SendToMenuItems,
} from "@/components/handoff/send-to-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HandoffLink, HandoffRouteId, HandoffSource } from "@/lib/handoffs/types";

// A send applies at once (no toast): these tests are about the menu.
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { apply: () => void }) => {
    a.apply();
  },
}));

// The items load the first time a menu shows them: load them once, so every
// menu here opens with its items.
beforeAll(async () => {
  await loadSendToMenuItems();
});

beforeEach(() => {
  localStorage.clear();
  useWorkspaceStore.setState({ risks: [], stories: [] });
});

// The Risk route's own reasons (lib/handoffs/targets/risk.ts).
const RATE_BOTH = "Rate how likely it is and its impact before it goes to the Risk Register.";
const RATE_IMPACT = "Rate its impact before it goes to the Risk Register.";
const RATE_LIKELIHOOD = "Rate how likely it is before it goes to the Risk Register.";

const worry = (extra: Partial<HandoffSource> = {}): HandoffSource => ({
  title: "Certification is slow",
  sourceRef: { tool: "premortem", id: "c1" },
  ...extra,
});

/** A page holding the item's links, as a tool's store would. */
function Page({
  item,
  routes = ["risk", "backlog-story"],
  itemLabels,
  onLinks,
}: {
  item: HandoffSource;
  routes?: readonly HandoffRouteId[];
  itemLabels?: Partial<Record<HandoffRouteId, string>>;
  onLinks?: () => void;
}) {
  const [links, setLinks] = useState<HandoffLink[]>([]);
  return (
    <SendToMenu
      routes={routes}
      item={item}
      sentTo={links}
      itemLabels={itemLabels}
      onLinksChange={(update) => {
        onLinks?.();
        setLinks((cur) => update(cur));
      }}
    />
  );
}

const trigger = () => screen.getByRole("button", { name: /^Send to… Certification is slow/ });
const open = () => fireEvent.keyDown(trigger(), { key: "Enter" });
const item = (name: string) => screen.getByRole("menuitem", { name });

describe("a route the item can't take yet says why", () => {
  it("shows the route's reason under the greyed item, which keeps its name", () => {
    render(<Page item={worry()} />);
    open();
    const risk = item("Risk");
    expect(risk).toHaveAttribute("aria-disabled", "true");
    expect(risk).toHaveAccessibleDescription(RATE_BOTH);
    expect(within(risk).getByText(RATE_BOTH)).toBeVisible();
    // A route with nothing in the way is as it was: no reason, no grey.
    const story = item("Backlog story");
    expect(story).not.toHaveAttribute("aria-disabled");
    expect(story).not.toHaveAccessibleDescription();
    expect(story).toHaveTextContent(/^Backlog story$/);
  });

  it("shows whichever reason the route gives", () => {
    const { unmount } = render(<Page item={worry({ likelihood: 4 })} />);
    open();
    expect(item("Risk")).toHaveAccessibleDescription(RATE_IMPACT);
    unmount();
    render(<Page item={worry({ impact: 2 })} />);
    open();
    expect(item("Risk")).toHaveAccessibleDescription(RATE_LIKELIHOOD);
  });

  it("names the item by the page's own label, never by the reason", () => {
    render(<Page item={worry()} itemLabels={{ risk: "Risk Register" }} />);
    open();
    const risk = item("Risk Register");
    expect(risk).toHaveAccessibleName("Risk Register");
    expect(risk).toHaveAccessibleDescription(RATE_BOTH);
    expect(screen.queryByRole("menuitem", { name: /Rate how likely/ })).toBeNull();
  });

  it("sends nothing when the greyed item is chosen, and stays open on the reason", () => {
    const onLinks = vi.fn();
    render(<Page item={worry()} onLinks={onLinks} />);
    open();
    fireEvent.click(item("Risk"));
    fireEvent.keyDown(item("Risk"), { key: "Enter" });
    expect(onLinks).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().risks).toEqual([]);
    expect(item("Risk")).toHaveAccessibleDescription(RATE_BOTH);
  });

  it("can be reached with the arrow keys, so a screen reader reads the reason", async () => {
    render(<Page item={worry()} />);
    open();
    // Opened from the keyboard, the menu starts on its first item: the greyed one.
    await waitFor(() => expect(item("Risk")).toHaveFocus());
    // The menu moves focus on the next tick.
    fireEvent.keyDown(item("Risk"), { key: "ArrowDown" });
    await waitFor(() => expect(item("Backlog story")).toHaveFocus());
    fireEvent.keyDown(item("Backlog story"), { key: "ArrowUp" });
    await waitFor(() => expect(item("Risk")).toHaveFocus());
  });

  it("drops the reason once the item can take the route, which then sends", () => {
    const onLinks = vi.fn();
    const { rerender } = render(<Page item={worry()} onLinks={onLinks} />);
    open();
    expect(item("Risk")).toHaveAttribute("aria-disabled", "true");
    rerender(<Page item={worry({ likelihood: 4, impact: 5 })} onLinks={onLinks} />);
    const risk = item("Risk");
    expect(risk).not.toHaveAttribute("aria-disabled");
    expect(risk).not.toHaveAccessibleDescription();
    expect(screen.queryByText(RATE_BOTH)).toBeNull();
    fireEvent.click(risk);
    expect(onLinks).toHaveBeenCalledTimes(1);
    expect(useWorkspaceStore.getState().risks).toHaveLength(1);
  });

  it("keeps Sent · Open for a route already taken, whatever the item says now", () => {
    const { rerender } = render(<Page item={worry({ likelihood: 4, impact: 5 })} />);
    open();
    fireEvent.click(item("Risk"));
    // The ratings are cleared after the send: the risk is still there to open.
    rerender(<Page item={worry()} />);
    open();
    const sent = screen.getByRole("menuitem", { name: /^Risk/ });
    expect(sent).toHaveTextContent("Sent · Open");
    expect(sent).toHaveAttribute("href", "/risk-register");
    expect(screen.queryByText(RATE_BOTH)).toBeNull();
  });

  it("gives each item its own reason when one menu holds several items' routes", () => {
    // Kickoff's menu: one SendToMenuItems per line, in one menu.
    render(
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger>Send</DropdownMenuTrigger>
        <DropdownMenuContent>
          <SendToMenuItems
            routes={["risk"]}
            item={worry({ likelihood: 4 })}
            sentTo={[]}
            onLinksChange={() => {}}
            itemLabels={{ risk: "First worry" }}
          />
          <SendToMenuItems
            routes={["risk"]}
            item={worry({ impact: 2 })}
            sentTo={[]}
            onLinksChange={() => {}}
            itemLabels={{ risk: "Second worry" }}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    );
    const first = item("First worry");
    const second = item("Second worry");
    expect(first).toHaveAccessibleDescription(RATE_IMPACT);
    expect(second).toHaveAccessibleDescription(RATE_LIKELIHOOD);
    const ids = [first, second].flatMap((el) => [
      el.getAttribute("aria-labelledby"),
      el.getAttribute("aria-describedby"),
    ]);
    expect(new Set(ids).size).toBe(4);
  });

  it("greys every route for a blank title without asking the routes why", () => {
    render(
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger>Send</DropdownMenuTrigger>
        <DropdownMenuContent>
          <SendToMenuItems
            routes={["risk", "backlog-story"]}
            item={worry({ title: "  " })}
            sentTo={[]}
            onLinksChange={() => {}}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    );
    for (const name of ["Risk", "Backlog story"]) {
      expect(item(name)).toHaveAttribute("aria-disabled", "true");
      expect(item(name)).not.toHaveAccessibleDescription();
    }
    expect(screen.queryByText(RATE_BOTH)).toBeNull();
  });
});
