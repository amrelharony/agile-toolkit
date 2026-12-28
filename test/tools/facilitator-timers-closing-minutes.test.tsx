import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";

/**
 * Audit V3 T124: a drafted agenda filled the whole meeting, though the
 * Parking Lot's guide advises keeping its last minutes for the parked points.
 * A switch keeps the last 5 minutes for them: the suggestion plans the rest
 * and ends on a Parking lot segment.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/facilitator-timers",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/utils/toast", () => ({ toast: Object.assign(vi.fn(), { dismiss: vi.fn() }) }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { AgendaPlanner } from "@/app/(tools)/facilitator-timers/agenda-planner";
import { CLOSING_MINUTES, fallbackAgenda, withClosing } from "@/lib/facilitator-timers/agenda";

const total = (segments: { minutes: number }[]) => segments.reduce((s, x) => s + x.minutes, 0);

describe("keeping the last minutes for the parking lot", () => {
  it("plans the rest and ends on a 5-minute Parking lot", () => {
    expect(CLOSING_MINUTES).toBe(5);
    const rest = fallbackAgenda({ goal: "Sprint review demo", minutes: 55 }).segments;
    const out = withClosing(rest, 60);
    expect(out.slice(0, -1)).toEqual(rest);
    expect(out[out.length - 1]).toMatchObject({ label: "Parking lot", minutes: 5 });
    expect(total(out)).toBe(60);
  });

  it("puts the Parking lot before a closing segment, not after it", () => {
    const retro = withClosing(
      fallbackAgenda({ goal: "Our sprint retrospective", minutes: 55 }).segments,
      60
    );
    expect(retro.slice(-2).map((s) => s.label)).toEqual(["Parking lot", "Close"]);
    expect(total(retro)).toBe(60);
    const own = withClosing(
      [
        { label: "Topics", minutes: 40, hint: "" },
        { label: "Check-out", minutes: 5, hint: "" },
      ],
      50
    );
    expect(own.map((s) => s.label)).toEqual(["Topics", "Parking lot", "Check-out"]);
    expect(total(own)).toBe(50);
  });

  it("puts the Parking lot before Ask Amr's next steps, but after a review's What's next", () => {
    const ending = (last: string) =>
      withClosing(
        [
          { label: "Check-in", minutes: 5, hint: "" },
          { label: "Options", minutes: 30, hint: "" },
          { label: last, minutes: 10, hint: "" },
        ],
        50
      ).map((s) => s.label);
    expect(ending("Agree next steps")).toEqual([
      "Check-in",
      "Options",
      "Parking lot",
      "Agree next steps",
    ]);
    expect(ending("Next step")).toEqual(["Check-in", "Options", "Parking lot", "Next step"]);
    expect(ending("What's next")).toEqual(["Check-in", "Options", "What's next", "Parking lot"]);
  });

  it("says so under Minutes when the box holds something it can't read", () => {
    const onRequest = vi.fn();
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <AgendaPlanner
            agenda={{ goal: "Our sprint retrospective", minutes: 60, segments: [] }}
            takenNames={[]}
            namedCount={0}
            saved={null}
            onRequest={onRequest}
            onAccept={vi.fn(() => 1)}
            onRemove={vi.fn()}
            onMove={vi.fn()}
            onClear={vi.fn()}
            onUndoClear={vi.fn()}
            onSave={vi.fn()}
          />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    const box = screen.getByRole("spinbutton", { name: /^Minutes/ });
    // The browser gives "" for "5-", as for an emptied box: only its validity tells.
    const typed = (value: string, badInput: boolean) => {
      Object.defineProperty(box, "validity", { value: { badInput }, configurable: true });
      fireEvent.input(box, { target: { value } });
    };
    typed("", true);
    fireEvent.blur(box);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number from 5 to 480.");
    expect(box).toHaveAttribute("aria-invalid", "true");
    // The saved minutes stay.
    expect(onRequest).not.toHaveBeenCalled();
    typed("45", false);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // Emptied, it is only asked for by the button.
    typed("", false);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers the switch and suggests the closing segment", () => {
    const onAccept = vi.fn(() => 1);
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <AgendaPlanner
            agenda={{ goal: "", minutes: null, segments: [] }}
            takenNames={[]}
            namedCount={0}
            saved={null}
            onRequest={vi.fn()}
            onAccept={onAccept}
            onRemove={vi.fn()}
            onMove={vi.fn()}
            onClear={vi.fn()}
            onUndoClear={vi.fn()}
            onSave={vi.fn()}
          />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    fireEvent.change(screen.getByRole("textbox", { name: /^What is the meeting for/ }), {
      target: { value: "Our sprint retrospective" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: /^Minutes/ }), {
      target: { value: "60" },
    });
    const keep = screen.getByRole("switch", { name: "Keep the last 5 minutes for parked points" });
    expect(keep).toHaveAttribute("aria-checked", "false");
    // The hint says where withClosing puts it: not always last (a Close stays last).
    expect(keep).toHaveAccessibleDescription(
      "Suggestions get a Parking lot segment at the end, or just before a closing segment, for meetings of 10 minutes or more."
    );
    fireEvent.click(keep);
    fireEvent.click(screen.getByRole("button", { name: "Suggest from a template" }));
    expect(screen.getByRole("button", { name: "Add: Parking lot · 5 min" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Add all/ }));
    const added = (onAccept.mock.calls[0] as unknown as [{ label: string; minutes: number }[]])[0];
    // The retro still ends on its Close, with the parked points just before it.
    expect(added.slice(-2)).toMatchObject([
      { label: "Parking lot", minutes: 5 },
      { label: "Close" },
    ]);
    expect(total(added)).toBe(60);
  });
});
