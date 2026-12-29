/**
 * The drawn things inside a tool (DNA-SPEC §9, "Inside a tool"). The drawing is
 * decoration: it is hidden from assistive tech and takes no click, and what a
 * part holds (a rank, a step, the digits of a clock) stays plain, findable text.
 */
import { render, screen } from "@testing-library/react";
import { Flag } from "lucide-react";
import { describe, expect, it } from "vitest";
import { ruledNet, ruledRows } from "@/components/charts/ruled-grid";
import { CalendarLeaf, leafOf } from "@/components/ink/calendar-leaf";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { Gauge } from "@/components/ink/gauge";
import { FistOfFive, ThumbSign } from "@/components/ink/hand-sign";
import { HeadingIcon, markToneOf, paintedIn, turnOf } from "@/components/ink/heading-icon";
import { InkCircle, RankMark, StepLink, StepMark, TrailStop } from "@/components/ink/ink-circle";
import { InkSpinner } from "@/components/ink/ink-spinner";
import { Medal } from "@/components/ink/medal";
import { Meter } from "@/components/ink/meter";
import { MiniDial } from "@/components/ink/mini-dial";
import { MoodFace, moodLevel } from "@/components/ink/mood-face";
import { PaperClip } from "@/components/ink/paper-clip";
import { Barrier } from "@/components/ink/barrier";
import { PersonBadge, initialsOf, personPaint } from "@/components/ink/person-badge";
import { PlaceMark } from "@/components/ink/place-mark";
import { CardArt, CardBack, cardLevel, cardPicture } from "@/components/ink/play-card";
import { RuledSheet } from "@/components/ink/ruled-sheet";
import { Ruler } from "@/components/ink/ruler";
import { Stopwatch } from "@/components/ink/stopwatch";
import { Tally } from "@/components/ink/tally";
import { STROKES_MAX, TallyStrokes } from "@/components/ink/tally-strokes";
import { TickBox, type TickState } from "@/components/ink/tick-box";
import { TrafficLight } from "@/components/ink/traffic-light";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { BIG_BETS, QUICK_WINS } from "@/lib/ink/drawings/options/matrix";

const BANDS = [
  { to: 50, color: "var(--danger)" },
  { to: 100, color: "var(--success)" },
];

describe("every drawn part", () => {
  it.each([
    ["HeadingIcon", <HeadingIcon key="a" icon={Flag} seed="Goals" />],
    ["InkCircle", <InkCircle key="b" paint="info" />],
    ["StepLink", <StepLink key="c" done />],
    ["StepMark, done", <StepMark key="d" state="done" />],
    ["PersonBadge", <PersonBadge key="e" name="Priya Shah" />],
    ["MoodFace", <MoodFace key="f" level={4} />],
    ["Medal", <Medal key="g" place={1} />],
    ["Stopwatch", <Stopwatch key="h" left={0.5} />],
    ["MiniDial", <MiniDial key="i" left={0.5} />],
    ["CardArt", <CardArt key="j" value="8" />],
    ["CardBack", <CardBack key="k" />],
    ["InkSpinner", <InkSpinner key="l" />],
    ["FistOfFive", <FistOfFive key="m" fingers={3} />],
    ["ThumbSign", <ThumbSign key="n" thumb="up" />],
    ["TrafficLight", <TrafficLight key="o" lit="amber" />],
    ["TrailStop", <TrailStop key="p" index={1} count={3} state="now" />],
    ["PlaceMark, a medal", <PlaceMark key="q" place={2} />],
    ["PlaceMark, a number", <PlaceMark key="r" place={5} />],
    ["Gauge", <Gauge key="s" value={40} bands={BANDS} />],
    ["Ruler", <Ruler key="t" marks={[{ kind: "flag", at: 80 }]} />],
    ["Meter", <Meter key="u" value={120} flag={90} />],
    ["Tally", <Tally key="v" shape="head" count={2} of={4} />],
    ["CalendarLeaf", <CalendarLeaf key="w" date="2026-12-28" />],
    ["ChoicePicture", <ChoicePicture key="x" drawing={QUICK_WINS} chosen />],
    ["TickBox", <TickBox key="y" state="done" />],
    ["TallyStrokes", <TallyStrokes key="z" count={7} />],
    ["PaperClip", <PaperClip key="aa" />],
    ["RuledSheet", <RuledSheet key="ab" rows={3} columns={6} />],
  ])("%s is hidden from assistive tech and never focusable", (_, part) => {
    const { container } = render(<div>{part}</div>);
    const svgs = Array.from(container.querySelectorAll("svg"));
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) expect(svg.closest("[aria-hidden='true']")).not.toBeNull();
    expect(container.querySelector("[tabindex], button, a")).toBeNull();
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{6}\b/i);
  });
});

describe("RuledSheet", () => {
  it("is as many cells wide and high as its table, so its lines fall between them", () => {
    const { container } = render(<RuledSheet rows={3} columns={6} />);
    const sheet = container.querySelector("svg")!;
    expect(sheet.getAttribute("viewBox")).toBe("0 0 600 300");
    expect([sheet.style.width, sheet.style.height]).toEqual(["600%", "300%"]);
    // Five lines down and two across.
    expect(container.querySelector(".ink-tone-sub")!.getAttribute("d")!.match(/M/g)).toHaveLength(
      7
    );
  });
});

describe("MoodFace", () => {
  it("has the pen's lines alone, in the text's colour, where the ground is the mood's", () => {
    const { container } = render(<MoodFace level={5} lines />);
    expect(container.querySelector(".ink-paint, .ink-fill-ink, .ink-tone-ink")).toBeNull();
    expect(container.querySelectorAll(".fill-current").length).toBeGreaterThan(2);
  });
});

describe("CardArt", () => {
  const line = (value: string) =>
    render(<CardArt value={value} />).container.querySelector(".ink-rule");

  it("never strikes its number out: at that height the line is at the sides alone", () => {
    for (const value of ["5", "13", "40"]) {
      const [side, gap, rest] = line(value)!
        .getAttribute("stroke-dasharray")!
        .split(" ")
        .map(Number);
      expect(side + gap + rest).toBe(Number(line(value)!.getAttribute("pathLength")));
      expect(gap).toBeGreaterThan(side * 3);
    }
    for (const value of ["1", "100"])
      expect(line(value)!.hasAttribute("stroke-dasharray")).toBe(false);
  });
});

describe("TickBox", () => {
  it("draws each state differently", () => {
    const drawn = (["open", "done", "carried", "late"] satisfies TickState[]).map(
      (state) => render(<TickBox state={state} />).container.innerHTML
    );
    expect(new Set(drawn).size).toBe(4);
  });
});

describe("TallyStrokes", () => {
  const strokes = (part: JSX.Element) => render(part).container.querySelectorAll("path").length;

  it("draws a stroke for each, and leaves a big number to its digits", () => {
    expect(strokes(<TallyStrokes count={1} />)).toBe(1);
    expect(strokes(<TallyStrokes count={7} />)).toBe(7);
    expect(strokes(<TallyStrokes count={STROKES_MAX} />)).toBe(STROKES_MAX);
    for (const count of [0, -2, 2.5, STROKES_MAX + 1, NaN]) {
      expect(render(<TallyStrokes count={count} />).container.innerHTML).toBe("");
    }
  });

  it("keeps its room while a number is typed", () => {
    const width = (count: number) =>
      render(<TallyStrokes roomy count={count} />)
        .container.querySelector("svg")!
        .getAttribute("width");
    expect(width(0)).toBe(width(12));
    expect(width(300)).toBe(width(12));
  });
});

describe("what the parts hold", () => {
  it("keeps a rank and a step as text", () => {
    render(
      <>
        <RankMark rank={12} />
        <StepMark state="now">2</StepMark>
        <StepMark state="next">3</StepMark>
      </>
    );
    for (const text of ["12", "2", "3"]) expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("hides a mark that is only decoration, number and all", () => {
    const { container } = render(
      <>
        <RankMark rank={3} decorative />
        <StepMark state="now" decorative>
          2
        </StepMark>
        <TrailStop index={3} count={5} state="next" />
        <PlaceMark place={7} />
      </>
    );
    for (const text of ["3", "2", "4", "7"])
      expect(screen.getByText(text).closest("[aria-hidden='true']")).not.toBeNull();
    expect(container.querySelectorAll("li, [role]")).toHaveLength(0);
  });

  it("stands the caller's digits on the dial, whatever share is left", () => {
    const { rerender } = render(<Stopwatch left={2}>06:12</Stopwatch>);
    expect(screen.getByText("06:12")).toBeInTheDocument();
    rerender(<Stopwatch left={-1}>00:00</Stopwatch>);
    expect(screen.getByText("00:00")).toBeInTheDocument();
  });

  it("stripes as many of the barrier's fields as it is bad, so no theme needs the paint", () => {
    const strokes = [0, 1, 2, 3, 4].map((level) => {
      const { container, unmount } = render(<Barrier level={level} />);
      const n = container.querySelectorAll("path").length;
      unmount();
      return n;
    });
    const steps = strokes.slice(1).map((n, i) => n - strokes[i]);
    expect(steps[0]).toBeGreaterThan(0);
    expect(new Set(steps).size).toBe(1);
  });

  it("names a person by the first letters of the first and last word", () => {
    expect(initialsOf("Priya Shah")).toBe("PS");
    expect(initialsOf("  maria  del carmen ")).toBe("MC");
    expect(initialsOf("Cher")).toBe("C");
    expect(initialsOf("😀 Team")).toBe("😀T");
    expect(initialsOf("Marco, Support lead")).toBe("M");
    expect(initialsOf("Priya Shah (PM)")).toBe("PS");
    expect(initialsOf("(PM)")).toBe("(");
    expect(personPaint("Marco, Support lead")).toBe(personPaint("Marco"));
    expect(initialsOf(" ")).toBe("?");
  });

  it("gives a name one paint, never a colour that means a state", () => {
    for (const name of ["Ana", "Ben", "Chen", "Dee", "Eli", "Femi", "Grace", "Hugo", "Ines"]) {
      expect(personPaint(name)).toBe(personPaint(` ${name.toUpperCase()} `));
      expect(["success", "warning", "danger"]).not.toContain(personPaint(name));
    }
  });
});

describe("paint", () => {
  it("sets the tool's pigment for everything inside, and nothing without a tone", () => {
    expect(paintedIn("plum")).toEqual({ "--tool-pigment": "var(--pigment-plum)" });
    expect(paintedIn(undefined)).toBeUndefined();
  });

  it("takes a state from the icon's own colour class, not from a longer name", () => {
    expect(markToneOf("h-4 w-4 text-warning")).toBe("warning");
    expect(markToneOf("text-destructive")).toBe("danger");
    expect(markToneOf("text-warning-foreground")).toBeUndefined();
    expect(markToneOf("hover:text-danger")).toBeUndefined();
    expect(markToneOf(undefined)).toBeUndefined();
  });

  it("turns a dab by its words, the same way each time", () => {
    expect(turnOf("Goals")).toEqual(turnOf("Goals"));
    expect(turnOf("Goals")).not.toEqual(turnOf("Risks"));
  });
});

describe("scales as pictures", () => {
  it("reads a mood out of any scale", () => {
    expect([1, 2, 3, 4, 5].map((v) => moodLevel(v, 5))).toEqual([1, 2, 3, 4, 5]);
    expect(moodLevel(10, 10)).toBe(5);
    expect(moodLevel(0, 10, 0)).toBe(1);
    expect(moodLevel(99, 5)).toBe(5);
    expect(moodLevel(1, 1)).toBe(5);
  });

  it("pictures a card by what is on it, and fills a bigger number higher", () => {
    expect(["13", "XL", "☕", "∞", "?", "Must have"].map(cardPicture)).toEqual([
      "level",
      "shirt",
      "mug",
      "loop",
      "wonder",
      "plain",
    ]);
    const levels = ["0", "½", "1", "2", "3", "5", "8", "13", "20", "40", "100"].map(cardLevel);
    expect(levels[0]).toBe(0);
    expect(levels[levels.length - 1]).toBe(1);
    expect([...levels].sort((a, b) => a! - b!)).toEqual(levels);
    expect(cardLevel("Pass")).toBeNull();
  });
});

describe("measures", () => {
  it("puts a gauge's needle at the value's share of its scale, and leaves it out with no value", () => {
    const at = (value: number | null, min = 0, max = 100) => {
      const { container } = render(<Gauge value={value} min={min} max={max} bands={BANDS} />);
      return container.querySelector("[data-gauge]")!.getAttribute("data-gauge");
    };
    expect(at(40)).toBe("40");
    expect(at(3, 1, 5)).toBe("50");
    expect(at(140)).toBe("100");
    expect(at(-5)).toBe("0");
    expect(at(null)).toBe("empty");
  });

  it("stands a ruler's marks at their true places, kept on the ruler", () => {
    const { container } = render(
      <Ruler
        min={1}
        max={5}
        ticks={4}
        marks={[
          { kind: "range", from: 4, to: 2 },
          { kind: "now", at: 3 },
          { kind: "before", at: 9 },
        ]}
      />
    );
    const styles = Array.from(container.querySelectorAll<HTMLElement>("span[style]")).map(
      (el) => el.style
    );
    expect(styles[0].left).toBe("25%");
    expect(styles[0].width).toBe("calc(50%)");
    expect(styles.slice(1).map((s) => s.left)).toEqual(["50%", "100%"]);
  });

  it("never fills a tube past its end, and says so with a spill", () => {
    const width = (value: number, max?: number) => {
      const { container } = render(<Meter value={value} max={max} />);
      return [
        container.querySelector<HTMLElement>(".meter-fill")!.style.width,
        container.querySelector("[data-over]") !== null,
      ];
    };
    expect(width(25)).toEqual(["25%", false]);
    expect(width(30, 20)).toEqual(["100%", true]);
    expect(width(5, 0)).toEqual(["0%", false]);
  });

  it("draws as many as there are, the rest as empty places, up to its limit", () => {
    const tally = (count: number, of?: number, limit?: number) => {
      const { container } = render(<Tally shape="card" count={count} of={of} limit={limit} />);
      const el = container.querySelector("[data-tally]")!;
      return [
        el.getAttribute("data-tally"),
        el.querySelectorAll("svg:not([data-more])").length,
        el.querySelectorAll("[data-more]").length,
      ];
    };
    expect(tally(2, 5)).toEqual(["2/5", 5, 0]);
    expect(tally(3)).toEqual(["3/3", 3, 0]);
    // Cut short, and it says so.
    expect(tally(40, 60, 10)).toEqual(["10/10", 10, 1]);
    expect(tally(-1, 2)).toEqual(["0/2", 2, 0]);
    const { container } = render(<Tally shape="card" count={40} limit={10} more={false} />);
    expect(container.querySelector("[data-more]")).toBeNull();
  });

  it("reads a plain date as that day, whatever the time zone", () => {
    expect(leafOf("2026-12-28")).toEqual({ month: "Dec", day: "28" });
    expect(leafOf("2027-01-01")).toEqual({ month: "Jan", day: "1" });
    expect(leafOf("soon")).toBeNull();
    const { container } = render(<CalendarLeaf date="soon" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("rules a chart's grid from value to value, across only unless a point has two", () => {
    const { container } = render(
      <svg>{ruledRows.horizontal({ x1: 40, y1: 24.5, x2: 600, y2: 24.5, index: 2 })}</svg>
    );
    const d = container.querySelector("path")!.getAttribute("d")!;
    expect(d).toMatch(/^M40 24\.5C.* 600 24\.5$/);
    expect(ruledRows.vertical).toBe(false);
    expect(ruledNet.vertical).toBe(ruledNet.horizontal);
  });
});

describe("a drawing slot changes nothing that is read", () => {
  it("keeps a choice's name, its description and its state", () => {
    render(
      <ToggleGroup
        label="Kind of work"
        value="big"
        onValueChange={() => {}}
        showDescriptions
        options={[
          { value: "quick", label: "Quick win", description: "Little work", art: QUICK_WINS },
          { value: "big", label: "Big bet", description: "Much work", art: BIG_BETS },
        ]}
      />
    );
    const quick = screen.getByRole("radio", { name: "Quick win" });
    const big = screen.getByRole("radio", { name: "Big bet" });
    expect(quick).toHaveAccessibleDescription("Little work");
    expect(big).toBeChecked();
    expect(big.querySelector("[data-chosen]")).not.toBeNull();
    expect(quick.querySelector("[data-chosen]")).toBeNull();
    // Printed for a finger, which can't hover the title.
    expect(screen.getByText("Little work")).toHaveAttribute("aria-hidden", "true");
  });

  it("takes the icon's place on a figure and a section, and leaves their words alone", () => {
    render(
      <>
        <StatCard label="Open" value="4" hint="2 overdue" icon={Flag} art={BIG_BETS} />
        <SectionCard title="Purpose" icon={Flag} art={QUICK_WINS}>
          Why the team exists
        </SectionCard>
      </>
    );
    expect(screen.getByRole("heading", { name: "Purpose" })).toBeInTheDocument();
    for (const text of ["Open", "4", "2 overdue"]) expect(screen.getByText(text)).toBeVisible();
    expect(document.querySelectorAll(".lucide-flag, .tone-mark")).toHaveLength(0);
    expect(document.querySelectorAll("svg:not([aria-hidden='true'])")).toHaveLength(0);
  });
});
