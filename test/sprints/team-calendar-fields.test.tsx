/**
 * The team's calendar in the ceremony form: sprint length, working days and
 * holidays. The working-day maths has read them since it was written, and two
 * pages sent people to the Team charter to set them, but only an agent could:
 * a Christmas sprint was forecast like any other.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";

const toasts = vi.hoisted(
  () => [] as { label: string; opts?: { action?: { label: string; onClick: () => void } } }[]
);
vi.mock("@/lib/utils/toast", () => {
  const push = (label: string, opts?: (typeof toasts)[number]["opts"]) =>
    toasts.push({ label, opts });
  return {
    toast: Object.assign(push, { success: push, undo: push, error: push, dismiss: vi.fn() }),
  };
});

import { CadenceForm } from "@/components/sprints/cadence-form";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DEFAULT_CADENCE, cadenceOf } from "@/lib/sprints/cadence";
import { forecastNextSprint, teamCycleDays } from "@/lib/sprints/next-sprint";
import { useCeremonyCadence } from "@/lib/sprints/use-ceremony-cadence";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CEREMONY_CADENCE_ID, type Sprint } from "@/lib/stores/workspace-types";

/** The form as the pages use it: on the workspace's own cadence. */
function Form() {
  const [cadence, update] = useCeremonyCadence();
  return <CadenceForm cadence={cadence} onChange={update} />;
}
const show = (ui: ReactElement = <Form />) => render(ui, { wrapper: TooltipProvider });
const stored = () =>
  useWorkspaceStore.getState().ceremonyCadences?.find((d) => d.id === CEREMONY_CADENCE_ID);

const holidays = () => screen.getByRole("group", { name: "Team holidays" });
const first = () => within(holidays()).getByLabelText("First day off");
const last = () => within(holidays()).getByLabelText("Last day off");
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const add = (from: string, to = "") => {
  type(first(), from);
  type(last(), to);
  fireEvent.click(within(holidays()).getByRole("button", { name: "Add holiday" }));
};
const listed = () =>
  within(holidays())
    .queryAllByRole("listitem")
    .map((li) => li.textContent);

beforeEach(() => {
  toasts.length = 0;
  window.localStorage.clear();
  useWorkspaceStore.setState({ ceremonyCadences: [], sprints: [] });
});
afterEach(() => {
  useWorkspaceStore.setState({ ceremonyCadences: [], sprints: [] });
});

describe("Sprint length", () => {
  const field = () => screen.getByLabelText("Sprint length") as HTMLSelectElement;

  it("isn't set until the team picks one, two weeks included", () => {
    show();
    expect(field()).toHaveDisplayValue("Not set");
    expect(field()).toHaveAccessibleDescription(
      "Until you pick one, a new sprint is as long as your last ones."
    );

    type(field(), "14");
    expect(stored()).toMatchObject({ sprintLengthDays: 14, sprintLengthSet: true });
    expect(field()).toHaveDisplayValue("2 weeks");

    type(field(), "");
    expect(stored()).toMatchObject({ sprintLengthDays: 14 });
    expect(stored()).not.toHaveProperty("sprintLengthSet");
    expect(field()).toHaveDisplayValue("Not set");
  });

  it("shows a length an agent set, whatever it is", () => {
    show(
      <CadenceForm cadence={{ ...DEFAULT_CADENCE, sprintLengthDays: 10 }} onChange={() => {}} />
    );
    expect(field()).toHaveDisplayValue("10 days");
  });

  it("is what the next sprint follows from then on", () => {
    // Two one-week sprints: without a picked length the team is on a week.
    const week = (id: string, startDate: string, endDate: string): Sprint => ({
      id,
      name: id,
      startDate,
      endDate,
      pointsPlanned: 10,
      pointsCompleted: 10,
      status: "completed",
    });
    const sprints = [week("a", "2026-10-05", "2026-10-09"), week("b", "2026-10-12", "2026-10-16")];
    show();
    const days = () =>
      teamCycleDays(sprints, cadenceOf(useWorkspaceStore.getState()), "2026-10-19");
    expect(days()).toBe(7);
    type(field(), "14");
    expect(days()).toBe(14);
  });
});

describe("The team works on", () => {
  const days = () => screen.getAllByRole("group", { name: "The team works on" }).at(-1)!;

  it("saves the week, and keeps at least one day", () => {
    show();
    const box = (name: string) => within(days()).getByRole("checkbox", { name });
    expect(within(days()).getAllByRole("checkbox", { checked: true })).toHaveLength(5);
    fireEvent.click(box("Fri"));
    expect(stored()?.workingDays).toEqual([1, 2, 3, 4]);
    for (const day of ["Mon", "Tue", "Wed", "Thu"]) fireEvent.click(box(day));
    expect(stored()?.workingDays).toEqual([4]);
    expect(box("Thu")).toBeChecked();
    // The Daily Scrum was on every working day, so it moved along.
    expect(stored()?.dailyWeekdays).toEqual([4]);
  });

  it("leaves a Daily Scrum on days of its own where it is", () => {
    show();
    const daily = screen.getAllByRole("group", { name: "Daily Scrum on" }).at(-1)!;
    for (const day of ["Tue", "Thu"]) {
      fireEvent.click(within(daily).getByRole("checkbox", { name: day }));
    }
    expect(stored()?.dailyWeekdays).toEqual([1, 3, 5]);
    fireEvent.click(within(days()).getByRole("checkbox", { name: "Sun" }));
    expect(stored()).toMatchObject({
      workingDays: [0, 1, 2, 3, 4, 5],
      dailyWeekdays: [1, 3, 5],
    });
  });
});

describe("a ceremony on a day the team is off", () => {
  it("keeps its day, and the form says there is none then", () => {
    useWorkspaceStore.setState({
      ceremonyCadences: [
        {
          id: CEREMONY_CADENCE_ID,
          ...DEFAULT_CADENCE,
          workingDays: [0, 1, 2, 3, 4],
          dailyWeekdays: [1, 3, 5],
          refinement: { weekday: 5, time: "11:00" },
        },
      ],
    });
    show();
    const daily = screen.getAllByRole("group", { name: "Daily Scrum on" }).at(-1)!;
    expect(daily).toHaveAccessibleDescription("None on Fri: the team is off.");
    const refinement = screen.getByLabelText("Refinement day");
    expect(refinement).toHaveValue("5");
    expect(refinement).toHaveAccessibleDescription("None on Fri: the team is off.");
    // On days the team works there is nothing to say.
    fireEvent.change(refinement, { target: { value: "3" } });
    expect(refinement).toHaveAccessibleDescription("Weekly, during the sprint");
    fireEvent.click(within(daily).getByRole("checkbox", { name: "Fri" }));
    expect(daily).not.toHaveAccessibleDescription();
  });
});

describe("Team holidays", () => {
  it("adds a stretch as the working days in it, listed as one break", () => {
    show();
    add("2026-12-24", "2027-01-01");
    expect(stored()?.holidays).toEqual([
      "2026-12-24",
      "2026-12-25",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
    expect(listed()).toEqual(["24 Dec 2026 – 1 Jan 2027 · 7 working days"]);
    // Ready for the next one.
    expect(first()).toHaveValue("");
    expect(last()).toHaveValue("");
    expect(document.activeElement).toBe(first());

    // One day, by Enter.
    type(first(), "2027-05-03");
    fireEvent.keyDown(first(), { key: "Enter" });
    expect(listed()).toEqual([
      "24 Dec 2026 – 1 Jan 2027 · 7 working days",
      "3 May 2027 · 1 working day",
    ]);
  });

  it("takes them out of the next sprint's forecast", () => {
    // Four finished two-week sprints of about 30, the last to Sunday 20 December.
    const sprints = [28, 32, 30, 30].map((points, i): Sprint => {
      const at = (n: number) =>
        new Date(Date.UTC(2026, 9, 26) + n * 86_400_000).toISOString().slice(0, 10);
      return {
        id: `s${i}`,
        name: `Sprint ${i + 1}`,
        startDate: at(i * 14),
        endDate: at(i * 14 + 13),
        pointsPlanned: 30,
        pointsCompleted: points,
        status: "completed",
      };
    });
    useWorkspaceStore.setState({ sprints });
    const next = () =>
      Math.round(
        forecastNextSprint(sprints, cadenceOf(useWorkspaceStore.getState()), "2026-12-20")!.points
      );
    show();
    expect(next()).toBe(31);
    add("2026-12-24", "2027-01-01");
    expect(next()).toBe(9);
  });

  it("says why a day can't be added, and adds nothing", () => {
    show();
    const refused = (from: string, to: string, why: string) => {
      add(from, to);
      expect(within(holidays()).getByRole("alert")).toHaveTextContent(why);
      expect(stored()?.holidays ?? []).toEqual([]);
    };
    refused("", "", "Pick the first day off.");
    expect(document.activeElement).toBe(first());
    refused("2026-12-26", "2026-12-27", "The team doesn't work those days anyway.");
    refused("2026-12-26", "", "The team doesn't work that day anyway.");
    refused("2026-12-24", "2026-12-23", "The last day off comes after the first.");
    refused("2026-12-24", "2027-12-26", "That is more than 60 days: check the year.");
    // The message goes as soon as the dates change.
    type(last(), "2026-12-24");
    expect(within(holidays()).queryByRole("alert")).toBeNull();
    add("2026-12-24");
    expect(stored()?.holidays).toEqual(["2026-12-24"]);
    add("2026-12-24");
    expect(within(holidays()).getByRole("alert")).toHaveTextContent(
      "That day is on the list already."
    );
    // A longer stretch over it adds the rest.
    add("2026-12-23", "2026-12-25");
    expect(stored()?.holidays).toEqual(["2026-12-23", "2026-12-24", "2026-12-25"]);
  });

  it("removes a whole break, with Undo, and keeps the keyboard in the list", async () => {
    show();
    add("2026-12-24", "2027-01-01");
    add("2027-05-03");
    const remove = (name: string) =>
      fireEvent.click(within(holidays()).getByRole("button", { name }));
    remove("Remove 24 Dec 2026 – 1 Jan 2027");
    expect(stored()?.holidays).toEqual(["2027-05-03"]);
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName("Remove 3 May 2027"));
    expect(toasts.at(-1)!.label).toBe("Removed 24 Dec 2026 – 1 Jan 2027 from the holidays");
    act(() => toasts.at(-1)!.opts!.action!.onClick());
    expect(stored()?.holidays).toHaveLength(8);

    remove("Remove 24 Dec 2026 – 1 Jan 2027");
    remove("Remove 3 May 2027");
    expect(stored()).not.toHaveProperty("holidays");
    expect(within(holidays()).queryByRole("list")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(first()));
  });

  it("Undo puts back the break removed and nothing else: days added or removed since stay so", () => {
    show();
    add("2026-12-24");
    add("2027-05-03");
    const remove = (name: string) =>
      fireEvent.click(within(holidays()).getByRole("button", { name }));
    remove("Remove 24 Dec 2026");
    const undo = toasts.at(-1)!.opts!.action!.onClick;
    add("2027-06-01");
    remove("Remove 3 May 2027");
    act(() => undo());
    expect(stored()?.holidays).toEqual(["2026-12-24", "2027-06-01"]);
    // Pressed again, or put back by hand first, it isn't there twice.
    act(() => undo());
    expect(stored()?.holidays).toEqual(["2026-12-24", "2027-06-01"]);
  });

  it("names a day off that falls on a weekend as one", () => {
    show(
      <CadenceForm cadence={{ ...DEFAULT_CADENCE, holidays: ["2027-12-25"] }} onChange={() => {}} />
    );
    expect(listed()).toEqual(["25 Dec 2027 · a day off anyway"]);
  });
});
