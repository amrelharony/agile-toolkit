/**
 * Spring integration for the mascot's procedural animation (source springStep).
 */

import { describe, it, expect, vi } from "vitest";
import {
  springStep,
  springSteps,
  springAdvance,
  createProceduralAnim,
  MAX_SPRING_STEP_S,
  MAX_SPRING_STEPS,
  type Spring,
  type ProceduralCtx,
} from "@/components/agent/mascot/engine/procedural-anim";

function spring(over: Partial<Spring> = {}): Spring {
  return { value: 0, velocity: 0, target: 0, stiffness: 100, damping: 20, ...over };
}

describe("springStep", () => {
  it("stays at rest when value === target === 0", () => {
    const s = spring();
    for (let i = 0; i < 120; i++) springStep(s, 1 / 60);
    expect(s.value).toBe(0);
    expect(s.velocity).toBe(0);
  });

  it("converges to the target", () => {
    const s = spring({ target: 1 });
    for (let i = 0; i < 300; i++) springStep(s, 1 / 60);
    expect(s.value).toBeCloseTo(1, 2);
    expect(Math.abs(s.velocity)).toBeLessThan(0.01);
  });

  it("does not blow up (bounded overshoot) for a stiff/underdamped spring", () => {
    const s = spring({ target: 1, stiffness: 200, damping: 14 });
    let maxAbs = 0;
    for (let i = 0; i < 600; i++) {
      springStep(s, 1 / 60);
      maxAbs = Math.max(maxAbs, Math.abs(s.value));
      expect(Number.isFinite(s.value)).toBe(true);
    }
    // Underdamped: overshoots above 1 but stays well bounded, then settles.
    expect(maxAbs).toBeLessThan(2);
    expect(s.value).toBeCloseTo(1, 1);
  });

  it("returns the updated value", () => {
    const s = spring({ target: 1 });
    const r = springStep(s, 1 / 60);
    expect(r).toBe(s.value);
    expect(r).toBeGreaterThan(0);
  });
});

describe("weightShift fidget", () => {
  it("leans to one consistent side instead of jittering each frame", () => {
    // Math.random()=0 → triggerRandomFidget picks FIDGET_TYPES[0] (weightShift)
    // and the lean direction resolves to -1 (0 > 0.5 is false).
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0);
    const pa = createProceduralAnim();
    pa.triggerRandomFidget();

    const ctx: ProceduralCtx = {
      dt: 1 / 60,
      activeReaction: false,
      isTalking: false,
      isOpen: false,
      reducedMotion: false,
      hooks: { requestBlink() {}, emitSparkles() {} },
    };

    let minLean = 0;
    let maxLean = 0;
    // Stay inside the 2.0s fidget window (120 frames) so the measurement isn't
    // polluted by the post-reset spring settle.
    for (let i = 0; i < 110; i++) {
      const out = pa.update(ctx);
      minLean = Math.min(minLean, out.bodyLean);
      maxLean = Math.max(maxLean, out.bodyLean);
    }
    rnd.mockRestore();

    // Built a real lean to the chosen (negative) side…
    expect(minLean).toBeLessThan(-0.0015);
    // …and never swung to the opposite side. With the old per-frame sign
    // re-roll the target averaged to ~0, so the spring never built up a lean
    // and would have stayed near zero in both directions.
    expect(maxLean).toBeLessThan(0.0005);
  });
});

describe("squash-stretch through slow frames", () => {
  const frame = (dt: number): ProceduralCtx => ({
    dt,
    activeReaction: true,
    isTalking: false,
    isOpen: false,
    reducedMotion: false,
    hooks: { requestBlink() {}, emitSparkles() {} },
  });

  // A busy main thread on a cheap phone, or a throttled tab, hands the tick
  // 100 ms or more per frame. The tick clamps at 0.1 s, but anything that
  // calls update() directly may pass more. Each gap must stay steady: the
  // squash spring (k 200, c 14) used to grow x1.64 a frame at 0.1 s and drew
  // him at scale(-1.5e7, 3.0e7) within a second or two.
  it.each([0.1, 0.25])("stays in 0.5..1.5 and settles back to 1 with %ss frames", (dt) => {
    vi.useFakeTimers();
    try {
      for (const type of ["land", "jump", "bounce", "react"] as const) {
        const pa = createProceduralAnim();
        pa.triggerSquashStretch(type);
        let out = pa.update(frame(dt));
        for (let i = 0; i < 60; i++) {
          // The squash lets go after 150 ms of wall clock, as in the browser.
          vi.advanceTimersByTime(dt * 1000);
          out = pa.update(frame(dt));
          for (const v of [out.scaleY, out.scaleXZ]) {
            expect(Number.isFinite(v)).toBe(true);
            expect(v).toBeGreaterThan(0.5);
            expect(v).toBeLessThan(1.5);
          }
        }
        expect(out.scaleY).toBeCloseTo(1, 3);
        expect(out.scaleXZ).toBeCloseTo(1, 3);
      }
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("springAdvance", () => {
  it("keeps a normal ~30 fps tick as one step, exactly as before", () => {
    for (const dt of [1 / 32, 1 / 30, 1 / 25, MAX_SPRING_STEP_S]) {
      expect(springSteps(dt)).toEqual({ count: 1, step: dt });
      const a = spring({ target: 1, stiffness: 200, damping: 14 });
      const b = { ...a };
      for (let i = 0; i < 20; i++) {
        springAdvance(a, dt);
        springStep(b, dt);
      }
      expect(a).toEqual(b);
    }
  });

  it("splits a slow frame into equal steps no longer than the limit", () => {
    expect(springSteps(0.1)).toEqual({ count: 2, step: 0.05 });
    const { count, step } = springSteps(0.25);
    expect(count).toBe(5);
    expect(step).toBeCloseTo(0.05, 10);
    // A long stall (a background tab) simulates at most the cap.
    expect(springSteps(30)).toEqual({ count: MAX_SPRING_STEPS, step: MAX_SPRING_STEP_S });
  });

  it("takes no step for a zero, negative or broken gap", () => {
    for (const dt of [0, -0.1, Number.NaN]) expect(springSteps(dt).count).toBe(0);
    const s = spring({ value: 0.5, target: 1 });
    springAdvance(s, Number.NaN);
    expect(s.value).toBe(0.5);
  });

  // Every spring Amr has: procedural-anim's squash, headTilt, bodyLean, bobY,
  // breathScale, then mascot-sprite's swing, lean and skid. At 0.1 s in one
  // step the squash grew x1.64 a frame and headTilt never decayed.
  it.each([
    [200, 14],
    [120, 14],
    [80, 12],
    [100, 13],
    [40, 8],
    [90, 7],
    [60, 9],
    [40, 10],
  ])("settles k=%i c=%i through any run of slow frames", (stiffness, damping) => {
    for (const dt of [0.1, 0.25, 1, 10]) {
      const s = spring({ value: 1, target: 0, stiffness, damping });
      for (let i = 0; i < 100; i++) {
        springAdvance(s, dt);
        expect(Math.abs(s.value)).toBeLessThanOrEqual(1);
      }
      expect(s.value).toBeCloseTo(0, 4);
    }
  });
});

describe("springStep's guard", () => {
  it("snaps a spring that has gone NaN or infinite back to its target at rest", () => {
    const inf = spring({ value: 1, velocity: Infinity, target: 0.25 });
    expect(springStep(inf, 1 / 30)).toBe(0.25);
    expect(inf.velocity).toBe(0);
    const nan = spring({ value: Number.NaN, target: 1 });
    expect(springStep(nan, 1 / 30)).toBe(1);
    expect(nan.velocity).toBe(0);
  });
});
