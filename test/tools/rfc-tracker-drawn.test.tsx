import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { RfcTrail, stopsOf } from "@/app/(tools)/rfc-tracker/rfc-trail";
import { RfcTrackerClient } from "@/app/(tools)/rfc-tracker/rfc-tracker-client";
import { TooltipProvider } from "@/components/ui/tooltip";

/** The RFC's trail: where it stands and its days, never more than was noted down. */

const OPENED = "2026-03-02";
const trail = (props: Partial<Parameters<typeof RfcTrail>[0]>) => {
  const { container } = render(
    <RfcTrail status="draft" openedAt={OPENED} ageDays={12} {...props} />
  );
  return container.querySelector<HTMLElement>("[data-trail]")!;
};

describe("stopsOf", () => {
  const read = (rfc: Parameters<typeof stopsOf>[0]) =>
    stopsOf(rfc).map((s) => [s.label, s.state, s.note]);

  it("marks what is passed, where it stands, and what is ahead", () => {
    expect(read({ status: "draft", openedAt: OPENED })).toEqual([
      ["Draft", "now", OPENED],
      ["In review", "next", undefined],
      ["Decided", "next", undefined],
    ]);
    expect(read({ status: "decided", openedAt: OPENED, decidedAt: "2026-03-20" })).toEqual([
      ["Draft", "done", OPENED],
      ["In review", "done", undefined],
      ["Decided", "now", "2026-03-20"],
    ]);
  });

  it("keeps the earlier day of one that is open again, as a day that was", () => {
    const again = trail({ status: "in_review", decidedAt: "2026-03-20" });
    expect(again).toHaveTextContent("was 2026-03-20");
    expect(trail({ status: "decided", decidedAt: "2026-03-20" })).not.toHaveTextContent("was");
  });

  it("claims no review for one that was withdrawn", () => {
    expect(read({ status: "withdrawn", openedAt: OPENED })).toEqual([
      ["Draft", "done", OPENED],
      ["Withdrawn", "now", undefined],
    ]);
  });
});

describe("RfcTrail", () => {
  it("is for the eye alone", () => {
    expect(trail({})).toHaveAttribute("aria-hidden", "true");
  });

  it("writes the day on the stretch ahead while it is open, and stamps it at its end", () => {
    const open = trail({ status: "in_review" });
    expect(open).toHaveTextContent("day 12");
    expect(open.querySelector(".ink-stamp")).toBeNull();
    for (const [status, stamp] of [
      ["decided", "Decided"],
      ["withdrawn", "Withdrawn"],
    ] as const) {
      const ended = trail({ status });
      expect(ended).not.toHaveTextContent("day 12");
      expect(ended.querySelector(".ink-stamp")).toHaveTextContent(stamp);
    }
  });
});

describe("the page", () => {
  it("keeps its words beside the faces and balloons", async () => {
    window.localStorage.setItem(
      "agile-toolkit:rfc-tracker",
      JSON.stringify([
        {
          id: "a",
          title: "One flag service",
          author: "Priya",
          status: "in_review",
          openedAt: OPENED,
          reviewers: ["Tom Okafor"],
          comments: [{ id: "c", author: "Ines", ts: "2026-03-04T10:00:00.000Z", text: "Why now?" }],
        },
      ])
    );
    render(
      <TooltipProvider>
        <RfcTrackerClient />
      </TooltipProvider>
    );
    const remove = await screen.findByRole("button", { name: "Remove Tom Okafor" });
    expect(within(remove.parentElement!).getByText("Tom Okafor")).toBeInTheDocument();
    expect(screen.getByText("Ines")).toBeInTheDocument();
    expect(screen.getByText("Why now?").closest(".ink-balloon")).not.toBeNull();
    expect(screen.queryByText("None yet")).toBeNull();
  });
});
