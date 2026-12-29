import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActiveIncidentCard } from "@/app/(tools)/incident-commander/components/active-incident-card";
import {
  StatusTrail,
  UrgentMonth,
  WeekLine,
} from "@/app/(tools)/incident-commander/components/incident-art";
import { dialOf } from "@/app/(tools)/incident-commander/components/incident-watch";
import { statusEntryText, statusOfEntry } from "@/app/(tools)/incident-commander/helpers";
import type { Incident } from "@/app/(tools)/incident-commander/types";

/** What Incident Commander draws from an incident: the watch, the trail, the thread. */

const MIN = 60_000;
const NOW = Date.parse("2026-06-20T12:00:00.000Z");
const ago = (minutes: number) => new Date(NOW - minutes * MIN).toISOString();

const incident = (over: Partial<Incident> = {}): Incident => ({
  id: "i1",
  title: "Checkout down",
  severity: "sev2",
  status: "active",
  openedAt: ago(98),
  timeline: [],
  ...over,
});

describe("the watch", () => {
  it.each([
    ["just started", 0, { share: 0, laps: 0 }],
    ["half an hour", 30 * MIN, { share: 0.5, laps: 0 }],
    ["an hour to the minute", 60 * MIN, { share: 0, laps: 1 }],
    ["an hour and a half", 90 * MIN, { share: 0.5, laps: 1 }],
    ["two days and a quarter", (2 * 24 * 60 + 15) * MIN, { share: 0.25, laps: 48 }],
  ])("turns once an hour: %s", (_, elapsed, seen) => {
    expect(dialOf(elapsed, [])).toMatchObject(seen);
  });

  it("stands at twelve for a start that can't be read or is still to come", () => {
    const still = { share: 0, laps: 0, beads: [] };
    expect(dialOf(Number.NaN, [Number.NaN, 5 * MIN])).toEqual(still);
    expect(dialOf(-5 * MIN, [0])).toEqual(still);
  });

  it("puts a bead at each minute of the last hour an update was logged in", () => {
    // 70 minutes in: the update at minute 4 is off the dial, 12 and 65 are on it.
    expect(dialOf(70 * MIN, [4 * MIN, 12 * MIN, 12.5 * MIN, 65 * MIN]).beads).toEqual([12, 5]);
    // One logged before the start, or after what the watch shows, isn't.
    expect(dialOf(20 * MIN, [-MIN, 21 * MIN]).beads).toEqual([]);
  });
});

describe("the status trail", () => {
  const trail = (over: Partial<Incident>) => {
    const { container, unmount } = render(<StatusTrail incident={incident(over)} now={NOW} />);
    const seen = {
      hidden: container.firstElementChild?.getAttribute("aria-hidden"),
      done: container.querySelectorAll('[data-link="done"]').length,
      times: container.textContent!.match(/\d{1,2}:\d{2}/g)?.length ?? 0,
    };
    unmount();
    return seen;
  };

  it.each([
    ["active", {}, 1],
    ["mitigated", { mitigatedAt: ago(20) }, 2],
    ["resolved", { mitigatedAt: ago(20), resolvedAt: ago(5) }, 3],
  ] as const)("writes the time of each stop reached: %s", (status, times, reached) => {
    expect(trail({ status, ...times })).toMatchObject({ hidden: "true", times: reached });
  });

  it("leaves out the time of a stop that was skipped or can't be read", () => {
    expect(trail({ status: "resolved", resolvedAt: ago(5) }).times).toBe(2);
    expect(trail({ status: "mitigated", openedAt: "garbage", mitigatedAt: ago(5) }).times).toBe(1);
  });
});

describe("the timeline's thread", () => {
  const entry = (id: string, minutes: number, text: string) => ({
    id,
    ts: ago(minutes),
    author: "Ana Lund",
    text,
  });
  const nothing = vi.fn();

  it("is dashed where nobody wrote for more than half an hour, and ends at the last entry", () => {
    const { container } = render(
      <ActiveIncidentCard
        incident={incident({
          timeline: [
            entry("a", 90, "Paged"),
            entry("b", 60, "Found it"),
            entry("c", 29, statusEntryText("mitigated")),
            entry("d", 5, "Watching"),
          ],
        })}
        now={NOW}
        onSetSeverity={nothing}
        onMarkStatus={nothing}
        onAssignRole={nothing}
        onSetStart={nothing}
        onRemove={nothing}
        onAddTimelineEntry={nothing}
      />
    );
    const threads = Array.from(container.querySelectorAll("li"), (li) => {
      const line = li.querySelector(".border-l-2");
      return line ? line.classList.contains("border-dashed") : null;
    });
    expect(threads).toEqual([false, true, false, null]);
  });

  it("knows the notes a status change writes, and no others", () => {
    for (const status of ["active", "mitigated", "resolved"] as const) {
      expect(statusOfEntry(statusEntryText(status))).toBe(status);
    }
    expect(statusOfEntry("Status set to mitigated. Watching it.")).toBeNull();
  });
});

describe("the 30 days of urgent incidents", () => {
  const at = (days: number, severity: Incident["severity"]) => ({
    openedAt: new Date(NOW - days * 24 * 60 * MIN).toISOString(),
    severity,
  });
  const ticks = (list: ReturnType<typeof at>[]) => {
    const { container, unmount } = render(<UrgentMonth incidents={list} now={NOW} />);
    const svg = container.querySelector("svg")!;
    const seen = [svg.dataset.urgentTicks, svg.querySelectorAll("path")[1]?.getAttribute("d")];
    unmount();
    return seen;
  };

  it("puts a tick on its own day, taller for the worst", () => {
    expect(ticks([])).toEqual(["0", undefined]);
    expect(ticks([at(30, "sev1"), at(15, "sev2"), at(0, "sev1")])).toEqual([
      "3",
      "M2 18.6V4M45 18.6V11M88 18.6V4",
    ]);
  });

  it("leaves out the lower levels, older ones and a date that can't be read", () => {
    const bad = { openedAt: "garbage", severity: "sev1" as const };
    expect(ticks([at(3, "sev3"), at(3, "sev4"), at(31, "sev1"), bad])[0]).toBe("0");
  });
});

describe("the weeks' line", () => {
  it("needs two weeks, and lies flat when nothing happened", () => {
    expect(render(<WeekLine weeks={[3]} />).container.innerHTML).toBe("");
    const { container } = render(<WeekLine weeks={[0, 0, 0]} />);
    const ys = container
      .querySelector("path")!
      .getAttribute("d")!
      .match(/[\d.]+/g)!;
    expect(ys.filter((_, i) => i % 2 === 1).every((y) => y === "16")).toBe(true);
  });
});
