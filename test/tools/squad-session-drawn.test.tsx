/**
 * The Squad Session Kit's pictures: the strip of the session has a square for every
 * minute of the plan, and an action's slip is stamped once it really is in Retro Actions.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/squad-session",
}));
vi.mock("@/lib/utils/toast", () => ({ toast: Object.assign(vi.fn(), { dismiss: vi.fn() }) }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { SessionPlan } from "@/app/(tools)/squad-session/session-plan";
import { SESSION_STEPS } from "@/app/(tools)/squad-session/session";
import { SquadSessionClient } from "@/app/(tools)/squad-session/squad-session-client";
import { useSquadSessionStore } from "@/app/(tools)/squad-session/store";
import { BOOK_EPISODES } from "@/lib/comics/book-episodes";
import { STEP_ART } from "@/lib/ink/drawings/options/squad-session";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

beforeEach(() => {
  useSquadSessionStore.setState({ actions: [] });
  useWorkspaceStore.setState({ retroBoards: [] });
});
afterEach(cleanup);

const squares = (root: HTMLElement) =>
  Array.from(root.querySelector("[data-session-strip]")!.children, (b) => b.children.length);

describe("the session's strip", () => {
  it("has a square for every minute, fifteen in all", () => {
    const { container } = render(<SessionPlan steps={SESSION_STEPS} />);
    expect(squares(container)).toEqual([3, 8, 4]);
  });

  it("follows the steps' own lengths, and never draws an empty block", () => {
    const steps = [
      { id: "read", label: "Read", seconds: 0 },
      { id: "x", label: "Something else", seconds: 25 * 60 },
    ];
    const { container } = render(<SessionPlan steps={steps} />);
    expect(squares(container)).toEqual([1, 25]);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("has a picture for each step, and says number, name and minutes in words", () => {
    expect(SESSION_STEPS.every((s) => STEP_ART[s.id])).toBe(true);
    render(<SessionPlan steps={SESSION_STEPS} />);
    const [first] = screen.getAllByRole("listitem");
    expect(within(first).getByText("Read the story")).toHaveTextContent("1. Read the story");
    expect(first).toHaveTextContent("3 min");
  });
});

describe("an agreed action's slip", () => {
  it("is stamped only once it is in Retro Actions", async () => {
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <SquadSessionClient episodes={BOOK_EPISODES} ep={1} />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    fireEvent.change(screen.getByRole("textbox", { name: /What will the team do/ }), {
      target: { value: "Say what can wait" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add action" }));
    const send = await screen.findByRole("button", { name: /Send all to Retro Actions/ });
    const slip = () => within(screen.getByRole("list", { name: "Agreed actions" }));
    expect(slip().queryByText("Sent")).toBeNull();
    fireEvent.click(send);
    expect(slip().getByText("Sent")).toHaveClass("ink-stamp");
    // Plain paper while it is edited: the form's buttons are too faint on a dark theme's paint.
    const paper = () => slip().getByRole("listitem");
    expect(paper()).not.toHaveClass("[--note:var(--card)]");
    fireEvent.click(slip().getByRole("button", { name: /^Edit/ }));
    expect(paper()).toHaveClass("[--note:var(--card)]");
  });
});
