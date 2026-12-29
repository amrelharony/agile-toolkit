/** The drawn rewards: what each picture says must be what the numbers beside it say. */
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { achievements } from "@/lib/gamification/achievements";
import type { LeaderboardRow } from "@/lib/gamification/supabase-sync";
import { ACTIVITY_ART } from "@/lib/ink/drawings/options/notify";
import { BadgeMedal } from "@/components/gamification/badge-medal";
import { CATEGORY_EMBLEMS, EMBLEMS } from "@/components/gamification/badge-emblems";
import { ChallengeFlag, flagDrop } from "@/components/gamification/challenge-flag";
import { LeaderboardRows } from "@/components/gamification/leaderboard-rows";
import { LevelRosette, LevelSeal } from "@/components/gamification/level-rosette";

const TOP = 6;
const FOOT = 27.4;

describe("a challenge's flag", () => {
  it("hangs as far up its pole as the work has got", () => {
    expect(flagDrop(0, 5)).toBe(FOOT);
    expect(flagDrop(1, 2)).toBeCloseTo((TOP + FOOT) / 2, 1);
    expect(flagDrop(5, 5)).toBe(TOP);
  });

  it("stays on the pole past the goal, under nothing, and without a goal", () => {
    expect(flagDrop(12, 5)).toBe(TOP);
    expect(flagDrop(-3, 5)).toBe(FOOT);
    expect(flagDrop(0, 0)).toBe(TOP);
  });

  it("is at the top with a tick on it only once it is done", () => {
    const flag = (progress: number, done: boolean) => {
      const { container, unmount } = render(
        <ChallengeFlag progress={progress} goal={4} done={done} />
      );
      const svg = container.querySelector("svg")!;
      const seen = {
        at: svg.getAttribute("data-flag"),
        paint: svg.querySelector(".ink-fill-success, .ink-fill-warning")?.getAttribute("class"),
        lines: svg.querySelectorAll("g path.ink-fill-ink").length,
      };
      unmount();
      return seen;
    };
    expect(flag(0, false)).toEqual({ at: String(FOOT), paint: undefined, lines: 1 });
    expect(flag(2, false).paint).toContain("ink-fill-warning");
    expect(flag(4, true)).toMatchObject({ at: "up", lines: 2 });
    expect(flag(4, true).paint).toContain("ink-fill-success");
  });
});

describe("a badge's medal", () => {
  it("has a picture of its own for every badge, and none for a badge that is gone", () => {
    const ids = achievements.map((a) => a.id);
    expect(ids.filter((id) => !EMBLEMS[id])).toEqual([]);
    expect(Object.keys(EMBLEMS).filter((id) => !ids.includes(id))).toEqual([]);
  });

  it("is painted once earned, and an empty dashed place before", () => {
    const { container, rerender } = render(<BadgeMedal achievement={achievements[0]} unlocked />);
    expect(container.querySelector("[data-badge=earned] .ink-paint")).not.toBeNull();
    expect(container.querySelector("[stroke-dasharray]")).toBeNull();
    rerender(<BadgeMedal achievement={achievements[0]} unlocked={false} />);
    expect(container.querySelector("[data-badge=empty] .ink-paint")).toBeNull();
    expect(container.querySelector("[stroke-dasharray]")).not.toBeNull();
  });

  it("gives nothing of a secret one away but a keyhole", () => {
    const secret = achievements.find((a) => a.hidden)!;
    const { container } = render(<BadgeMedal achievement={secret} unlocked={false} secret />);
    const drawn = Array.from(container.querySelectorAll("g path"), (p) => p.getAttribute("d"));
    const { body = [], line } = CATEGORY_EMBLEMS.secret;
    expect(drawn).toEqual([...body, ...(line ? [line] : [])]);
  });
});

describe("a level", () => {
  it("is the number on its rosette, crowned only after a prestige", () => {
    const { container, rerender } = render(<LevelRosette level={8} />);
    expect(container.querySelector("text")?.textContent).toBe("8");
    expect(container.querySelector("[data-crown]")).toBeNull();
    rerender(<LevelRosette level={20} crowned />);
    expect(container.querySelector("text")?.textContent).toBe("20");
    expect(container.querySelector("[data-crown]")).not.toBeNull();
  });

  it("stays readable text on the bar's seal, which grows for two figures", () => {
    const { container, rerender } = render(<LevelSeal level={8} />);
    const seal = () => container.firstElementChild as HTMLElement;
    expect(seal()).toHaveTextContent(/^L8$/);
    const narrow = parseFloat(seal().style.width);
    rerender(<LevelSeal level={14} />);
    expect(seal()).toHaveTextContent(/^L14$/);
    expect(parseFloat(seal().style.width)).toBeGreaterThan(narrow);
  });
});

describe("Activity's pictures", () => {
  it("differ from kind to kind", () => {
    const kinds = Object.keys(ACTIVITY_ART);
    expect(new Set(kinds.map((k) => ACTIVITY_ART[k].name)).size).toBe(kinds.length);
  });

  it("end with the tick on the two the moment chip writes in by hand", () => {
    for (const kind of ["achievement", "challenge"]) {
      const last = ACTIVITY_ART[kind].strokes.at(-1)!;
      expect(last.fill, kind).toBeUndefined();
      expect(last.d, kind).toMatch(/^M[\d. ]+L[\d. ]+L[\d. ]+$/);
    }
  });
});

describe("the leaderboard's rows", () => {
  const row = (i: number, over: Partial<LeaderboardRow> = {}): LeaderboardRow => ({
    visitor_id: `visitor-${i}`,
    display_name: `Person ${i}`,
    level: 5,
    xp: 1000 - i,
    prestige: 0,
    lifetime_xp: 1000,
    achievements_count: 1,
    longest_streak: 1,
    updated_at: "",
    ...over,
  });

  it("say every place in words, fifty of them, and crown only a prestige", () => {
    render(
      <LeaderboardRows
        rows={Array.from({ length: 50 }, (_, i) =>
          row(i, i === 1 ? { prestige: 2 } : i === 2 ? { display_name: null } : {})
        )}
      />
    );
    const rows = screen.getAllByTestId("leaderboard-row");
    expect(rows).toHaveLength(50);
    rows.forEach((r, i) => expect(within(r).getByText(`#${i + 1}`)).toBeInTheDocument());
    expect(rows.map((r) => r.querySelectorAll("[data-crown]").length).indexOf(1)).toBe(1);
    expect(rows[0].querySelector("[data-crown]")).toBeNull();
    expect(rows[2]).toHaveTextContent("Anonymous visito");
    // Nobody's initials on the one without a name.
    expect(within(rows[2]).getByText("?")).toBeInTheDocument();
    expect(within(rows[3]).queryByText("?")).toBeNull();
  });
});
