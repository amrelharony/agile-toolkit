import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { PlatformMaturityRadar } from "@/app/(tools)/platform-maturity/charts";

/**
 * The Platform maturity radar's labels stay inside the chart. "(not assessed)"
 * is on a line of its own, and at phone width the names wrap: whole, they were
 * cut at both sides ("Internal Develo"). With nothing scored yet the web still
 * draws, so the first visit doesn't show eight names around an empty space.
 */

afterEach(() => vi.restoreAllMocks());

const NAMES = [
  "Golden paths",
  "Internal Developer Platform",
  "Runbook hygiene",
  "Self-service provisioning",
];
const data = (value: number | null) =>
  NAMES.map((name) => ({
    subject: value === null ? `${name} (not assessed)` : name,
    value,
    fullMark: 5,
  }));

const radar = (width: number, value: number | null) => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, width, 360)
  );
  return render(<PlatformMaturityRadar data={data(value)} aim={3} />).container;
};
const lines = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("text[data-axis]")).map((t) =>
    Array.from(t.querySelectorAll("tspan"), (s) => s.textContent)
  );

describe("the Platform maturity radar", () => {
  it("wraps the names on a narrow plot", () => {
    expect(lines(radar(295, 3))).toEqual([
      ["Golden", "paths"],
      ["Internal Developer", "Platform"],
      ["Runbook", "hygiene"],
      ["Self-service", "provisioning"],
    ]);
  });

  it("keeps a name whole on a wide plot, with what isn't assessed under it", () => {
    expect(lines(radar(640, null))).toEqual(NAMES.map((name) => [name, "(not assessed)"]));
  });

  it("draws the web before anything is scored", () => {
    const { firstElementChild } = radar(640, null);
    expect(firstElementChild).toHaveAttribute("data-level-web");
    expect(firstElementChild!.querySelector("[data-aim='3']")).not.toBeNull();
    expect(firstElementChild!.querySelector("[data-series], [data-point]")).toBeNull();
  });
});
