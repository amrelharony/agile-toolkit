/**
 * The agenda list's small text (audit V3 D05, S09). Each row's length and
 * segment count were dimmed with `opacity-70`: text-sub at 70% on the comic
 * card composited to 3.69:1, and a picked row's text-accent on its tint to
 * 3.48:1 (4.12:1 at night), under the 4.5:1 that 12 px text needs. The theme
 * gate (test/design/theme-contrast.test.ts) checks the token pairs, which
 * pass, not opacity laid over them, so it couldn't see this.
 *
 * Here: nothing between a row's button and its text dims it, so the text
 * shows the token colour that gate holds to 4.5:1, resting and picked.
 */
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { AgendaPicker } from "@/app/(tools)/ceremony-timer/agenda-picker";
import { allAgendas } from "@/app/(tools)/ceremony-timer/agenda";

/** The opacity the element's own and its ancestors' classes give it, up to `top`. */
function opacityWithin(el: Element, top: Element): number {
  let alpha = 1;
  for (let at: Element | null = el; at; at = at.parentElement) {
    for (const c of (at.getAttribute("class") ?? "").split(/\s+/)) {
      // Unprefixed only: hover:/group-hover: fade-ins aren't the resting look.
      const m = c.match(/^opacity-(\d+)$/);
      if (m) alpha *= Number(m[1]) / 100;
    }
    if (at === top) break;
  }
  return alpha;
}

describe("the agenda list's lengths and segment counts", () => {
  it.each([
    ["resting", null],
    ["picked", "planning"],
  ] as const)("show at full strength on a %s row", (_state, selected) => {
    const agendas = allAgendas(null, 14);
    render(<AgendaPicker agendas={agendas} selected={selected} onPick={() => {}} />);
    const rows = within(screen.getByRole("list", { name: "Agendas" })).getAllByRole("button");
    expect(rows).toHaveLength(agendas.length);
    let small = 0;
    for (const row of rows) {
      for (const span of Array.from(row.querySelectorAll("span"))) {
        if (!span.className.split(/\s+/).includes("text-xs")) continue;
        small += 1;
        expect(opacityWithin(span, row), `"${span.textContent}"`).toBe(1);
      }
    }
    // Every row's length, and the segment count of each one with more than one.
    expect(small).toBe(agendas.length + agendas.filter((a) => a.segments.length > 1).length);
  });
});
