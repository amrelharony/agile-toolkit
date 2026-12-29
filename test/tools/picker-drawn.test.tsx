/**
 * The Picker's pictures say what the pick says: as many dice as were rolled, each
 * showing what it came to; the coin's and the thumb's side; a peg at every edge
 * between two names; and a slip ticked for everyone who has had a turn.
 */

import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { NameCard } from "@/components/picker/name-card";
import { PickerWheel, nameFit, sliceTone } from "@/components/picker/picker-wheel";
import { AnswerPicture, rollOf } from "@/app/(tools)/picker/pictures";
import { RoundSlips } from "@/app/(tools)/picker/wheel-panel";
import { DICE, DIE_FACE, roleArt } from "@/lib/ink/drawings/options/picker";
import { THEME_ART } from "@/lib/ink/drawings/options/picker-themes";
import { DEFAULT_ROLES } from "@/lib/picker/model";
import { DICE_SIDES, diceLabel, diceResultText, rollDice } from "@/lib/picker/randomizers";
import { NAME_THEMES } from "@/lib/picker/themes";

it("separates adjacent wheel slices including the closing seam for every roster size", () => {
  for (let n = 2; n <= 200; n++) {
    const colors = Array.from({ length: n }, (_, i) => sliceTone(i, n));
    expect(
      colors.every((tone, i) => tone !== colors[(i + 1) % n]),
      "wheel of " + n
    ).toBe(true);
  }
});

const answer = (kind: "dice" | "coin" | "yes-no", result: string, detail = "") =>
  render(<AnswerPicture pick={{ kind, result, detail }} />).container;

describe("the dice", () => {
  it("are read back from the roll's own words, whatever was rolled", () => {
    for (const sides of DICE_SIDES)
      for (const count of [1, 2, 6]) {
        const roll = rollDice(count, sides);
        expect(rollOf({ result: diceResultText(roll), detail: diceLabel(count, sides) })).toEqual({
          sides,
          rolls: roll.rolls,
        });
      }
  });

  it("aren't drawn for words that are no roll", () => {
    expect(rollOf({ result: "", detail: "1d6" })).toBeNull();
    expect(rollOf({ result: "7", detail: "1d6" })).toBeNull();
    expect(rollOf({ result: "3", detail: "1d7" })).toBeNull();
    expect(rollOf({ result: "Heads", detail: "Coin flip" })).toBeNull();
  });

  it("show their dots, one for each point", () => {
    const box = answer("dice", "1 + 2 + 3 + 4 + 5 + 6 = 21", "6d6");
    const dots = Array.from(box.querySelectorAll("[data-die]")).map(
      (d) => d.querySelectorAll("circle").length
    );
    expect(dots).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("show their number on every other kind, without saying it twice", () => {
    const box = answer("dice", "17", "1d20");
    expect(box.querySelector("[data-n]")).toHaveAttribute("data-n", "17");
    expect(box).toHaveTextContent("");
  });

  it("each have their solid, with a face for the number", () => {
    for (const s of DICE_SIDES) expect(DICE[s] && DIE_FACE[s], `d${s}`).toBeTruthy();
  });
});

describe("a name on the wheel", () => {
  // Where its letters begin and end, out from the middle.
  const span = (text: string, size: number) => {
    const fit = nameFit(text, size);
    const half = (Array.from(text).length * 0.62 * fit.size) / 2;
    return [fit.r - half, fit.r + half];
  };

  it("keeps its size while it is short", () => {
    expect(nameFit("Amina", 9).size).toBe(9);
    expect(nameFit("", 9).size).toBe(9);
  });

  it("ends short of the hub and of the flapper, however long it is", () => {
    for (const text of ["Bo", "Bartholomew", "Maximiliana Fe", "x".repeat(40)])
      for (const size of [4, 7, 11]) {
        const [from, to] = span(text, size);
        expect(from, `${text} at ${size}`).toBeGreaterThanOrEqual(14.99);
        expect(to, `${text} at ${size}`).toBeLessThanOrEqual(80.01);
      }
  });
});

it("turns the coin and the thumb the way they came up", () => {
  expect(answer("coin", "Heads").querySelector("[data-ink]")).toHaveAttribute(
    "data-ink",
    "coin-heads"
  );
  expect(answer("coin", "Tails").querySelector("[data-ink]")).toHaveAttribute(
    "data-ink",
    "coin-tails"
  );
  expect(answer("yes-no", "Yes").querySelector("[data-hand]")).toHaveAttribute("data-hand", "up");
  expect(answer("yes-no", "No").querySelector("[data-hand]")).toHaveAttribute("data-hand", "down");
});

it("puts a peg at every edge between two names", () => {
  const { container } = render(
    <PickerWheel
      names={["Ana", "Ben", "Cleo"]}
      weights={[1, 2, 1]}
      rotation={0}
      spinning={false}
      label="Wheel with 3 names"
    />
  );
  const angles = Array.from(container.querySelectorAll("[data-peg]")).map((p) => {
    const [x, y] = [Number(p.getAttribute("cx")) - 100, 100 - Number(p.getAttribute("cy"))];
    return Math.round((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
  });
  expect(angles).toEqual([0, 90, 270]);
});

describe("the slips of a round", () => {
  const slips = (had: number, of: number) => {
    const { container, unmount } = render(<RoundSlips had={had} of={of} />);
    const tally = container.querySelector("[data-tally]")?.getAttribute("data-tally") ?? null;
    const fill = container.querySelector<HTMLElement>(".meter-fill")?.style.width ?? null;
    unmount();
    return tally ?? fill;
  };

  it("are ticked one by one, and become a meter past twenty names", () => {
    expect(slips(0, 7)).toBe("0/7");
    expect(slips(3, 7)).toBe("3/7");
    expect(slips(7, 7)).toBe("7/7");
    expect(slips(20, 20)).toBe("20/20");
    expect(slips(15, 60)).toBe("25%");
  });
});

it("keeps the name's place before it lands and paints it once it has", () => {
  const { container, rerender } = render(<NameCard tone={null}>…</NameCard>);
  const card = container.firstElementChild!;
  expect(card).not.toHaveAttribute("data-landed");
  rerender(<NameCard tone="plum">Ana</NameCard>);
  expect(card).toHaveAttribute("data-landed");
  expect(card).toHaveStyle({ "--note": "var(--pigment-plum)" });
});

it("has a drawing for every theme and a role's own for each role a team starts with", () => {
  expect(NAME_THEMES.filter((t) => !THEME_ART[t.id])).toEqual([]);
  const own = DEFAULT_ROLES.map((r) => roleArt(r.id).name);
  expect(new Set([...own, roleArt("role-added-later").name]).size).toBe(4);
});
