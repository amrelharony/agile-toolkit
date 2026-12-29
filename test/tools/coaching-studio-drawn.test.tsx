/** Coaching Studio's drawings: every place, length and count in them is the data's own. */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ScaleLadder, rungAt } from "@/app/(tools)/coaching-studio/scale-ladder";
import { SignedSheet, scrawl } from "@/app/(tools)/coaching-studio/signed-sheet";
import { StanceCompare, ruleEnd } from "@/app/(tools)/coaching-studio/stance-compare";
import { StanceForm } from "@/app/(tools)/coaching-studio/stance-form";
import { StanceReadings } from "@/app/(tools)/coaching-studio/stance-readings";
import { StepPath, namesTakeTurns, stopsAlong } from "@/app/(tools)/coaching-studio/step-path";
import { TalkLines } from "@/app/(tools)/coaching-studio/talk-parts";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AGREEMENT_FORMAT } from "@/lib/coaching/agreement";
import { COACH_FORMATS, COACH_FORMAT_LIST } from "@/lib/coaching/models";
import { SCENES } from "@/lib/coaching/scenes";
import { STANCES } from "@/lib/coaching/stances";
import { STEP_ART } from "@/lib/ink/drawings/options/coaching-studio";
import { AGREEMENT_SECTION_ART } from "@/lib/ink/drawings/options/coaching-studio-agreement";
import { SCENE_ART } from "@/lib/ink/drawings/options/coaching-studio-practice";
import { STANCE_ART } from "@/lib/ink/drawings/options/coaching-studio-stances";
import type {
  CoachingAgreementParty,
  CoachingSession,
  StanceReading,
} from "@/lib/stores/workspace-types";

const AT = "2026-12-01T09:00:00.000Z";

const session = (sections: CoachingSession["sections"]): CoachingSession => ({
  id: "s1",
  model: "grow",
  title: "A talk",
  self: true,
  date: "2026-12-01",
  sections,
  status: "open",
  createdAt: AT,
  updatedAt: AT,
});

const reading = (source: "self" | "team", points: Record<string, number>): StanceReading =>
  ({ id: source, date: "2026-12-01", source, points, createdAt: AT }) as StanceReading;

describe("a picture for everything there is", () => {
  it("has one for each step, scene, stance and section", () => {
    for (const f of COACH_FORMAT_LIST) {
      for (const s of f.sections)
        expect(STEP_ART[`${f.id}-${s.id}`], `${f.id} ${s.id}`).toBeTruthy();
    }
    for (const s of SCENES) expect(SCENE_ART[s.id], s.id).toBeTruthy();
    for (const s of STANCES) expect(STANCE_ART[s.id], s.id).toBeTruthy();
    for (const s of AGREEMENT_FORMAT.sections) {
      expect(AGREEMENT_SECTION_ART[s.id], s.id).toBeTruthy();
    }
  });
});

describe("the steps' road", () => {
  it("puts the stops the same way apart, in their order", () => {
    const xs = stopsAlong(6, 300).map(([x]) => x);
    expect(xs).toEqual([25, 75, 125, 175, 225, 275]);
  });

  it("puts the names on two lines where the longest won't fit from stop to stop", () => {
    const names = (id: keyof typeof COACH_FORMATS) =>
      COACH_FORMATS[id].sections.map((s) => s.label);
    // A phone, then a page.
    expect([326, 592].map((wide) => namesTakeTurns(names("grow"), wide))).toEqual([false, false]);
    expect([326, 592].map((wide) => namesTakeTurns(names("oskar"), wide))).toEqual([true, false]);
    expect([326, 592].map((wide) => namesTakeTurns(names("clean"), wide))).toEqual([true, false]);
  });

  it("paints the steps that hold a line, and says nothing twice to a screen reader", () => {
    const { container } = render(
      <StepPath
        session={session({ reality: [{ id: "a", text: "It runs long" }] })}
        format={COACH_FORMATS.grow}
      />
    );
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    const stops = Array.from(container.querySelectorAll("[data-stop]"));
    expect(stops.map((s) => s.textContent)).toEqual(
      COACH_FORMATS.grow.sections.map((s) => s.label)
    );
    expect(stops.map((s) => s.getAttribute("data-stop"))).toEqual([
      "empty",
      "held",
      "empty",
      "empty",
    ]);
    // High contrast has no paint: the size says it as well.
    const size = (stop: Element) => stop.querySelector("svg")?.getAttribute("class") ?? "";
    expect(size(stops[1])).toContain("h-11");
    expect(size(stops[0])).toContain("h-8");
  });
});

describe("the ladder from 0 to 10", () => {
  it("has eleven rungs the same way apart, the last the highest", () => {
    const at = Array.from({ length: 11 }, (_, n) => rungAt(n, 328));
    for (let n = 1; n < 11; n++) {
      expect(at[n][0] - at[n - 1][0]).toBeCloseTo(30, 5);
      expect(at[n][1]).toBeLessThan(at[n - 1][1]);
    }
  });

  it("paints only the way between two different numbers, whichever is higher", () => {
    const painted = (now?: number, wanted?: number) => {
      const { container, unmount } = render(<ScaleLadder now={now} wanted={wanted} />);
      const d = container.querySelector("svg path[style*='opacity']")?.getAttribute("d") ?? null;
      const bold = Array.from(container.querySelectorAll("span.font-bold")).map(
        (e) => e.textContent
      );
      unmount();
      return { d, bold };
    };
    const up = painted(4, 7);
    expect(up.d).not.toBeNull();
    expect(up.bold).toEqual(["4", "7"]);
    expect(painted(7, 4).d).toBe(up.d);
    expect(painted(5, 5)).toEqual({ d: null, bold: ["5"] });
    expect(painted(0, undefined)).toEqual({ d: null, bold: ["0"] });
    expect(painted()).toEqual({ d: null, bold: [] });
  });
});

describe("the sheet people sign", () => {
  const party = (role: string, name: string, agreed: boolean): CoachingAgreementParty =>
    ({ role, name, ...(agreed ? { agreedAt: AT } : {}) }) as CoachingAgreementParty;

  it("has a scrawl for each who agreed, and a seal once all have", () => {
    const seen = (parties: CoachingAgreementParty[]) => {
      const { container, unmount } = render(<SignedSheet parties={parties} />);
      const out = {
        lines: Array.from(container.querySelectorAll("[data-signed]")).map((e) =>
          e.getAttribute("data-signed")
        ),
        scrawls: container.querySelectorAll("[data-signed] .ink-tone-accent2").length,
        art: container.querySelectorAll("[data-sheet] > svg").length,
      };
      unmount();
      return out;
    };
    expect(seen([party("coach", "Me", true), party("coachee", "Noor", false)])).toEqual({
      lines: ["yes", "no"],
      scrawls: 1,
      art: 1,
    });
    // The writing on the sheet, and the seal.
    expect(seen([party("coach", "Me", true), party("coachee", "Noor", true)])).toEqual({
      lines: ["yes", "yes"],
      scrawls: 2,
      art: 2,
    });
    expect(seen([])).toEqual({ lines: [], scrawls: 0, art: 0 });
  });

  it("keeps the seal's place before it is there, so the last tick moves nothing", () => {
    const box = (last: boolean) => {
      const { container, unmount } = render(
        <SignedSheet parties={[party("coach", "Me", true), party("coachee", "Noor", last)]} />
      );
      const sheet = container.querySelector("[data-sheet]");
      const out = [sheet?.className, sheet?.querySelector(":scope > span")?.className];
      unmount();
      return out;
    };
    expect(box(true)).toEqual(box(false));
  });

  it("gives a person the same scrawl every time, and another person another", () => {
    expect(scrawl("Noor")).toBe(scrawl("noor"));
    expect(scrawl("Noor")).not.toBe(scrawl("Me"));
  });
});

describe("the stances", () => {
  it("counts the points left as coins", () => {
    const { container } = render(<StanceForm onLog={vi.fn()} />);
    expect(container.querySelector("[data-purse] [data-tally]")?.getAttribute("data-tally")).toBe(
      "20/20"
    );
  });

  it("ends the rules at the next whole ten over the largest share", () => {
    expect(ruleEnd([5, 20, 15])).toBe(20);
    expect(ruleEnd([21])).toBe(30);
    expect(ruleEnd([])).toBe(10);
    expect(ruleEnd([100])).toBe(100);
  });

  it("stands both marks at their share of the rule", () => {
    const { container } = render(
      <StanceCompare
        readings={[
          reading("self", { coach: 10, mentor: 10 }),
          { ...reading("team", { coach: 5, mentor: 15 }), answers: 5 },
        ]}
      />
    );
    const rule = (at: number) => container.querySelectorAll("[data-rule]")[at];
    const coach = STANCES.findIndex((s) => s.id === "coach");
    expect(rule(coach).getAttribute("data-rule")).toBe("50 25");
    const marks = Array.from(rule(coach).querySelectorAll<HTMLElement>("span[style*='left']"));
    // The painted piece between the two (25 to 50 on a rule of 80), then you, then the team.
    expect(marks.map((m) => m.style.left)).toEqual(["31.25%", "62.5%", "31.25%"]);
    expect(marks[0].style.width).toBe("31.25%");
  });
});

describe("a reading in the list", () => {
  it("sets the stances easy to slip into apart from the others, each as long as its share", () => {
    const { container } = render(
      <TooltipProvider>
        <StanceReadings
          readings={[
            reading("self", { "note-taker": 5, coach: 10, mentor: 5 }),
            { ...reading("team", {}), answers: 0 },
          ]}
          onDelete={vi.fn()}
          buttonRef={vi.fn()}
        />
      </TooltipProvider>
    );
    const strips = container.querySelectorAll("[data-strip]");
    expect(strips).toHaveLength(1);
    const flex = (e: Element) => (e as HTMLElement).style.flexGrow;
    const bands = Array.from(strips[0].children);
    expect(bands.map(flex)).toEqual(["15", "5"]);
    expect(bands.map((b) => Array.from(b.children).map(flex))).toEqual([["10", "5"], ["5"]]);
  });
});

describe("a talk's lines", () => {
  it("point to who says them, and never put a speaker's tail on Amr's", () => {
    const { container } = render(
      <TalkLines
        label="The talk"
        lines={[
          { key: "0", who: "Amr", text: "What do you want?", mine: false },
          { key: "1", who: "You", text: "A shorter one.", mine: true },
          { key: "2", who: "Our Product Owner", text: "Fine.", mine: false, from: "person" },
        ]}
      />
    );
    const tails = Array.from(container.querySelectorAll(".ink-balloon")).map((b) =>
      b.getAttribute("data-tail")
    );
    expect(tails).toEqual([null, "right", "left"]);
    // The badge leaves out the "our".
    expect(container.querySelectorAll("li")[2].textContent).toContain("PO");
  });
});
