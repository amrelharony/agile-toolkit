/**
 * The hat order on a phone (audit V3 D05, S08/T114). Each hat row was one
 * flex line that couldn't wrap: a number, a swatch, a `truncate` name and
 * three 44 px buttons. The fieldset grew to its widest row (a fieldset's
 * default min-inline-size is its content), so below about 385 px the list ran
 * past the card and the page scrolled sideways; held to the card, the name
 * had about 21 px at 320 px and every hat read as one letter.
 *
 * jsdom lays nothing out, so this checks the classes the layout rests on, as
 * they apply at a given width (Tailwind is mobile-first: an unprefixed class
 * holds until a breakpoint prefix that the width reaches overrides it).
 */
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SessionForm } from "@/app/(tools)/six-hats/session-form";
import type { SixHatsSession } from "@/lib/stores/workspace-types";

const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const;
type Bp = keyof typeof BREAKPOINTS;

/** The width-only classes of `el` that hold at `width` px (pointer variants left out). */
function classesAt(el: Element, width: number): string[] {
  const out = new Map<string, string>();
  const all = (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
  const ranked = all
    .map((c) => {
      const parts = c.split(":");
      if (parts.length === 1) return { c, rank: 0 };
      if (parts.length === 2 && parts[0] in BREAKPOINTS) {
        const min = BREAKPOINTS[parts[0] as Bp];
        return width >= min ? { c: parts[1], rank: min } : null;
      }
      return null;
    })
    .filter((x): x is { c: string; rank: number } => x !== null)
    .sort((a, b) => a.rank - b.rank);
  // A later (wider) class of the same family replaces an earlier one.
  for (const { c } of ranked) out.set(family(c), c);
  return Array.from(out.values());
}

/** The property a utility sets, as far as these rows use them. */
function family(c: string): string {
  if (/^basis-/.test(c)) return "basis";
  if (/^flex-(wrap|nowrap)$/.test(c)) return "flex-wrap";
  return c;
}

function renderForm(session?: SixHatsSession) {
  render(
    <TooltipProvider>
      <SessionForm session={session} onSave={() => {}} />
    </TooltipProvider>
  );
  const list = screen.getByRole("list", { name: "Order of the hats" });
  return { list, fieldset: list.closest("fieldset")!, rows: within(list).getAllByRole("listitem") };
}

/** A row's two parts: the hat (number, swatch, name) and its three buttons. */
function partsOf(row: HTMLElement) {
  const up = within(row).getByRole("button", { name: /earlier$/ });
  const controls = up.parentElement!;
  const name = row.firstElementChild as HTMLElement;
  const label = within(name).getByText(/·/).parentElement!;
  return { name, controls, label };
}

describe("the hat order on a narrow screen", () => {
  it("lets the fieldset shrink to the card instead of growing to its widest row", () => {
    const { fieldset } = renderForm();
    expect(classesAt(fieldset, 320)).toContain("min-w-0");
  });

  it.each([320, 390])(
    "at %i px puts the hat on its own line and its buttons on the next, right-aligned",
    (width) => {
      const { rows } = renderForm();
      expect(rows).toHaveLength(7);
      for (const row of rows) {
        expect(classesAt(row, width)).toContain("flex-wrap");
        const { name, controls } = partsOf(row);
        // Two parts, in that order: nothing else on the row's lines.
        expect(Array.from(row.children)).toEqual([name, controls]);
        // The hat fills the first line, so the buttons wrap under it...
        expect(classesAt(name, width)).toEqual(
          expect.arrayContaining(["flex-1", "basis-full", "min-w-0"])
        );
        // ...where they keep together at the right.
        expect(classesAt(controls, width)).toEqual(expect.arrayContaining(["ml-auto", "flex"]));
        expect(within(controls).getAllByRole("button")).toHaveLength(3);
      }
    }
  );

  it("keeps the 320 px button line inside the row: three 44 px buttons and two gaps", () => {
    // At 320 px the list is 244 px wide (12 px page padding, the card's 2 px
    // border and 24 px padding a side); the row's padding and 1.5 px borders
    // leave 225 px.
    const ROW_AT_320 = 244 - 2 * 8 - 2 * 1.5;
    const { rows } = renderForm();
    const { controls } = partsOf(rows[0]);
    const buttons = within(controls).getAllByRole("button");
    for (const b of buttons) expect(b.className).toContain("min-w-[44px]");
    expect(classesAt(controls, 320)).toContain("gap-2");
    expect(buttons.length * 44 + (buttons.length - 1) * 8).toBeLessThanOrEqual(ROW_AT_320);
  });

  it("wraps a long name instead of cutting it to a letter", () => {
    const { rows } = renderForm();
    for (const row of rows) {
      const { label } = partsOf(row);
      const cls = classesAt(label, 320);
      expect(cls).toEqual(expect.arrayContaining(["min-w-0", "flex-1", "break-words"]));
      expect(cls).not.toContain("truncate");
      expect(cls).not.toContain("whitespace-nowrap");
    }
  });

  it("from sm shares one line again: the hat takes the room the buttons leave", () => {
    const { rows } = renderForm();
    const { name } = partsOf(rows[0]);
    expect(classesAt(name, 640)).toContain("basis-0");
    expect(classesAt(name, 640)).not.toContain("basis-full");
  });

  it("keeps 'being worn' beside the hat it marks, off the button line", () => {
    const { rows } = renderForm({
      id: "s1",
      topic: "Adopt trunk-based development?",
      order: ["blue", "white", "green", "yellow", "black", "red", "blue"],
      roundMinutes: 5,
      startedAt: "2026-10-20T09:00:00.000Z",
      currentRound: 2,
    });
    const worn = within(rows[2]).getByText("being worn");
    const { name, controls } = partsOf(rows[2]);
    expect(name).toContainElement(worn);
    expect(controls).not.toContainElement(worn);
    expect(Array.from(rows[2].children)).toEqual([name, controls]);
  });
});
