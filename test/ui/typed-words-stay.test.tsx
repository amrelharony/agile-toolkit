import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NoteInput } from "@/app/(tools)/adkar/components/note-input";
import { NumberField } from "@/app/(tools)/capacity-planner/number-field";
import { NameField as HealthName } from "@/app/(tools)/health-check/name-field";
import { AmountInput } from "@/app/(tools)/hundred-dollar-test/amount-input";
import { HypothesisCard } from "@/app/(tools)/hypothesis-tracker/hypothesis-card";
import { PersonField, RequiredBlurInput } from "@/app/(tools)/improve/fields";
import { WipLimitInput } from "@/app/(tools)/kanban/wip-limit-input";
import { NameField as StepName, TargetField } from "@/app/(tools)/onboarding-tracker/fields";
import { AgendaItemRow } from "@/app/(tools)/one-on-one/agenda-item";
import { OwnerField } from "@/app/(tools)/premortem/components/cause-parts";
import { NameCell } from "@/app/(tools)/prioritizer/components/name-cell";
import { StoryList } from "@/app/(tools)/sprint-planning/story-list";
import { NumCell } from "@/app/(tools)/sprint-review/components/form-fields";
import { StakeholderRow } from "@/app/(tools)/stakeholder-map/stakeholder-row";
import { FieldInPlace } from "@/app/(tools)/weighted-decision/field-in-place";
import { DayInput } from "@/components/shared/day-input";
import { PastDayInput } from "@/components/shared/past-day-input";
import { SprintHeader } from "@/components/sprints/sprint-header";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * The tools' own boxes that save as they are left (hooks/use-typed-draft):
 * a change from another device while someone types in one leaves their words
 * in the box, and leaving it saves them. A box nobody types in shows the
 * change.
 */

const nothing = () => {};
type Save = (value: unknown) => void;

interface Case {
  label: RegExp;
  /** The box holding `value`; `save` hears what is saved. */
  show: (value: string, save: Save) => ReactElement;
  /** What is stored first, then typed here, then stored from elsewhere. */
  texts?: [string, string, string];
  /** What is saved, where it isn't the text typed. */
  saved?: unknown;
}

const sprint = (goal: string, id = "s1") => ({
  id,
  name: `Sprint ${id}`,
  goal,
  startDate: "2026-11-02",
  endDate: "2026-11-13",
  pointsPlanned: 20,
  status: "active" as const,
});

const sprintHeader = (goal: string, save: Save, id?: string) => (
  <SprintHeader
    sprint={sprint(goal, id)}
    today="2026-11-04"
    detailsOpen
    onDetailsOpenChange={nothing}
    onEdit={save}
    onRequestClose={nothing}
    onReopen={nothing}
  />
);

const boxes: Record<string, Case> = {
  "Improve: a title": {
    label: /^Title$/,
    show: (value, save) => (
      <>
        <label htmlFor="title">Title</label>
        <RequiredBlurInput id="title" value={value} onCommit={save} onBlank={nothing} />
      </>
    ),
  },
  "Improve: a person": {
    label: /^Owner/,
    show: (value, save) => (
      <PersonField label="Owner" value={value} onCommit={save} offerAddToRoster={false} />
    ),
  },
  "Health Check: a round's name": {
    label: /^Name$/,
    show: (value, save) => (
      <HealthName name={value} label="Name" maxLength={80} onRename={(v) => (save(v), null)} />
    ),
  },
  "Onboarding Tracker: a step": {
    label: /^Step$/,
    show: (value, save) => <StepName label="Step" value={value} onCommit={save} />,
  },
  "Weighted Decision: a field": {
    label: /^Question$/,
    show: (value, save) => <FieldInPlace label="Question" value={value} onSave={save} />,
  },
  "Stakeholder Map: a name": {
    label: /^Name of /,
    show: (value, save) => (
      <StakeholderRow
        stakeholder={{
          id: "a",
          name: value,
          interest: null,
          authority: null,
          currentSentiment: null,
          desiredSentiment: null,
        }}
        today="2026-11-04"
        onPatch={save}
        onPlace={nothing}
        onRemove={nothing}
      />
    ),
    saved: { name: "Typed here" },
  },
  "1:1 Tracker: an action's owner": {
    label: /^Owner of /,
    show: (value, save) => (
      <AgendaItemRow
        item={{ id: "a", text: "Send the notes", status: "action_required", owner: value }}
        today="2026-11-04"
        offerAddToRoster={false}
        onStatus={nothing}
        onPatch={save}
        onDelete={nothing}
      />
    ),
    saved: { owner: "Typed here" },
  },
  "Premortem: a cause's owner": {
    label: /^Owner of /,
    show: (value, save) => (
      <OwnerField
        cause={{ id: "c", text: "Late parts", createdAt: "2026-11-02T09:00:00Z", owner: value }}
        onChange={save}
      />
    ),
  },
  "ADKAR: a note": {
    label: /^Note$/,
    show: (value, save) => <NoteInput label="Note" value={value} max={200} onCommit={save} />,
  },
  "Prioritizer: an item's name": {
    label: /^Name of /,
    show: (value, save) => <NameCell name={value} onRename={save} onDescribe={nothing} />,
  },
  "Hypothesis Tracker: a measured result": {
    label: /^Measured result/,
    show: (value, save) => (
      <HypothesisCard
        hypothesis={{
          id: "h",
          believe: "Fewer steps",
          willDo: "Take two out",
          toLearn: "Whether more finish",
          successMetric: "Sign-ups finished",
          status: "running",
          raisedAt: "2026-11-02",
          target: { direction: "increase", value: 10 },
          actual: Number(value),
        }}
        today="2026-11-04"
        onSave={(_h, values) => save(values.actual)}
        onRemove={nothing}
      />
    ),
    texts: ["1", "12", "3"],
    saved: 12,
  },
  "Sprint Planning: a story's points": {
    label: /^Points for /,
    show: (value, save) => (
      <StoryList
        stories={[{ id: "a", title: "Refunds", status: "todo", points: Number(value) }]}
        checked
        onToggle={nothing}
        onPoints={(_story, points) => save(points)}
        onRename={nothing}
        label="Stories"
        listKey="in"
      />
    ),
    texts: ["1", "12", "3"],
    saved: 12,
  },
  "The sprint's goal": {
    label: /^Sprint goal$/,
    show: (value, save) => sprintHeader(value, save),
    saved: { goal: "Typed here" },
  },
  "Capacity Planner: a number": {
    label: /^Days off$/,
    show: (value, save) => (
      <NumberField
        label="Days off"
        value={Number(value)}
        onCommit={save}
        rule={{ name: "days off", min: 0, max: 90 }}
      />
    ),
    texts: ["1", "12", "3"],
    saved: 12,
  },
  "Kanban: a WIP limit": {
    label: /^WIP limit for Doing$/,
    show: (value, save) => <WipLimitInput colLabel="Doing" value={Number(value)} onCommit={save} />,
    texts: ["1", "12", "3"],
    saved: 12,
  },
  "Hundred Dollar Test: an amount": {
    label: /^Dollars$/,
    show: (value, save) => (
      <AmountInput label="Dollars" value={Number(value)} onCommit={(n) => (save(n), n)} />
    ),
    texts: ["1", "12", "3"],
    saved: 12,
  },
  "Onboarding Tracker: a target": {
    label: /^Target$/,
    show: (value, save) => <TargetField label="Target" value={Number(value)} onCommit={save} />,
    texts: ["1", "12", "3"],
    saved: 12,
  },
  "Sprint Review: a number": {
    label: /^Done$/,
    show: (value, save) => <NumCell ariaLabel="Done" value={Number(value)} onCommit={save} />,
    texts: ["1", "12", "3"],
    saved: 12,
  },
  "A day saved as it is left": {
    label: /^Day$/,
    show: (value, save) => (
      <DayInput label="Day" value={value} onCommit={save} validate={() => null} />
    ),
    texts: ["2026-11-02", "2026-11-05", "2026-11-09"],
  },
};

const show = (box: ReactElement) => <TooltipProvider>{box}</TooltipProvider>;
const box = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label);

function type(label: RegExp, text: string) {
  act(() => box(label).focus());
  fireEvent.change(box(label), { target: { value: text } });
}

describe.each(Object.entries(boxes))("%s", (_name, c) => {
  const [first, typed, elsewhere] = c.texts ?? ["First", "Typed here", "Written elsewhere"];

  it("keeps what is being typed when another device saves it, and saves it when left", () => {
    const save = vi.fn();
    const { rerender } = render(show(c.show(first, save)));
    type(c.label, typed);
    rerender(show(c.show(elsewhere, save)));
    expect(box(c.label).value).toBe(typed);
    act(() => box(c.label).blur());
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("saved" in c ? c.saved : typed);
  });

  it("shows another device's change where nobody types", () => {
    const save = vi.fn();
    const { rerender } = render(show(c.show(first, save)));
    rerender(show(c.show(elsewhere, save)));
    expect(box(c.label).value).toBe(elsewhere);
    act(() => box(c.label).focus());
    act(() => box(c.label).blur());
    // What was there before is never written back.
    for (const [value] of save.mock.calls) expect(String(value)).toBe(elsewhere);
  });
});

it("a day half typed stays when another device saves the day", () => {
  const day = (value: string) => (
    <PastDayInput label="Day" value={value} max="2026-11-20" onCommit={nothing} />
  );
  const { rerender } = render(day("2026-11-02"));
  // A year on its way: shown, and not saved yet.
  type(/^Day$/, "0202-11-02");
  rerender(day("2026-11-09"));
  expect(box(/^Day$/).value).toBe("0202-11-02");
  act(() => box(/^Day$/).blur());
  expect(box(/^Day$/).value).toBe("2026-11-09");
});

it("words typed for one sprint never go to the sprint that takes its place", () => {
  const save = vi.fn();
  const goal = /^Sprint goal$/;
  const { rerender } = render(sprintHeader("First", save));
  type(goal, "Typed here");
  rerender(sprintHeader("Another goal", save, "s2"));
  expect(box(goal).value).toBe("Another goal");
  act(() => box(goal).blur());
  expect(save).not.toHaveBeenCalled();
});
