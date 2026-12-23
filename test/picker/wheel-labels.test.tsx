import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@testing-library/react";
import { PickerWheel } from "@/components/picker/picker-wheel";

/** Each label's angle on screen: its own turn plus the disc's, in (-180, 180]. */
function screenAngles(rotation: number): number[] {
  const { container, unmount } = render(
    <PickerWheel
      names={["Ana", "Ben", "Cleo", "Dev", "Elif", "Farah", "Gus"]}
      weights={[1, 1, 1, 1, 1, 1, 1]}
      rotation={rotation}
      spinning={false}
      label="Wheel with 7 names"
    />
  );
  const angles = Array.from(container.querySelectorAll("text")).map((t) => {
    const m = /rotate\((-?[\d.]+)/.exec(t.getAttribute("transform") ?? "");
    const a = ((((Number(m?.[1]) + rotation) % 360) + 540) % 360) - 180;
    return a;
  });
  unmount();
  return angles;
}

describe("the Picker wheel's names", () => {
  it("read upright where the wheel comes to rest: none turned past a quarter either way", () => {
    for (const rotation of [0, 47, 133, 200, 291, 1800 + 77]) {
      const angles = screenAngles(rotation);
      expect(angles).toHaveLength(7);
      for (const a of angles) expect(Math.abs(a), `rotation ${rotation}`).toBeLessThanOrEqual(90);
    }
  });
});

describe("the Picker wheel's slices", () => {
  it("make the winner the strongest, in the text tones names stay readable on", () => {
    // From the markup: jsdom's style object doesn't know SVG's `fill`.
    const html = renderToStaticMarkup(
      <PickerWheel
        names={["Ana", "Ben", "Cleo"]}
        weights={[1, 1, 1]}
        rotation={0}
        spinning={false}
        winner={1}
        out={[2]}
        label="Wheel with 3 names"
      />
    );
    const slices = Array.from(
      html.matchAll(/class="ink-fill [^"]*" style="fill:var\(--([\w-]+)\);opacity:([\d.]+)"/g)
    );
    expect(slices).toHaveLength(3);
    const [plain, won, out] = slices.map((m) => Number(m[2]));
    expect(won).toBeGreaterThan(plain);
    expect(plain).toBeGreaterThan(out);
    // Names are written over them, so no slice may get near a solid colour.
    expect(won).toBeLessThan(0.5);
    for (const [, token] of slices) expect(token).not.toMatch(/^pigment/);
  });
});
