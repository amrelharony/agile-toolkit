/**
 * "Send to…" draws its trigger without the hand-off registry: the menu's
 * items (the registry, every target and the sender) load the first time a
 * menu shows them, and the menu says it is loading until they are in. Once
 * loaded, every menu opens with its items at once. An off trigger's reason
 * (`disabledReason`) needs none of them.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { loadSendToMenuItems, SendToMenu } from "@/components/handoff/send-to-menu";
import type { HandoffLink, HandoffSource } from "@/lib/handoffs/types";

const item: HandoffSource = {
  title: "Fix the flaky deploy",
  sourceRef: { tool: "retro", id: "c1" },
};

const renderMenu = (sentTo: HandoffLink[] = []) =>
  render(
    <SendToMenu routes={["backlog-story"]} item={item} sentTo={sentTo} onLinksChange={() => {}} />
  );
const open = () =>
  fireEvent.keyDown(screen.getByRole("button", { name: "Send to… Fix the flaky deploy" }), {
    key: "Enter",
  });

describe("Send to… loads its items with the menu", () => {
  // First in the file: nothing has loaded the items yet.
  it("says why an off trigger is off without loading the items", () => {
    render(
      <SendToMenu
        routes={["backlog-story"]}
        item={item}
        sentTo={[]}
        onLinksChange={() => {}}
        disabledReason="Example rounds can't be sent."
      />
    );
    const trigger = screen.getByRole("button", { name: "Send to… Fix the flaky deploy" });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveAccessibleDescription("Example rounds can't be sent.");
  });

  // Still nothing loaded: the off trigger above drew its reason by itself.
  it("says it is loading, then shows the items as they arrive", async () => {
    renderMenu();
    open();
    const loading = screen.getByRole("menuitem", { name: "Loading…" });
    expect(loading).toHaveAttribute("aria-disabled", "true");
    // The load the menu began itself, however long this machine takes over it.
    await vi.dynamicImportSettled();
    expect(await screen.findByRole("menuitem", { name: "Backlog story" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Loading…" })).toBeNull();
  }, 60_000);

  it("opens with its items at once once they have loaded", async () => {
    await loadSendToMenuItems();
    renderMenu();
    open();
    expect(screen.getByRole("menuitem", { name: "Backlog story" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Loading…" })).toBeNull();
  });
});
