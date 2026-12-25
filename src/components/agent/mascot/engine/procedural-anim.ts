/**
 * Procedural animation — springs, idle fidgets, and squash-stretch, ported 1:1
 * from the vanilla mascot (Personal Website mascot-assistant.js 3208-3356).
 *
 * The springs rest at 0 (the idle row provides the base motion); every 8-20s an
 * idle fidget nudges a spring (weight shift, head cock, deep breath, small bob,
 * double blink) — but only when idle (no reaction, not talking, panel closed).
 * `update()` returns the per-frame offsets; the caller applies them to the
 * sprite's position + scale (keeping this module free of React).
 *
 * Pure `springStep` and `springAdvance` are unit-tested, including frame gaps
 * long enough to break a single step.
 */

export interface Spring {
  value: number;
  velocity: number;
  target: number;
  stiffness: number;
  damping: number;
}

/**
 * Semi-implicit spring integration (source springStep 3271-3276): one step of
 * `dt` seconds. It is only stable while `k·dt² + 2·c·dt < 4`; callers with a
 * frame gap of unknown length use `springAdvance`, which splits it.
 * A spring that has gone NaN or infinite snaps back to its target at rest.
 */
export function springStep(s: Spring, dt: number): number {
  const force = (s.target - s.value) * s.stiffness - s.velocity * s.damping;
  s.velocity += force * dt;
  s.value += s.velocity * dt;
  if (!Number.isFinite(s.value) || !Number.isFinite(s.velocity)) {
    s.value = s.target;
    s.velocity = 0;
  }
  return s.value;
}

/**
 * The longest single spring step, in seconds. The stiffest spring Amr has, the
 * squash (k 200, c 14), is stable up to about 0.088 s, so this keeps every
 * step well inside every spring's limit. His ~30 fps tick (31-50 ms) is still
 * one step, so his motion at normal frame rates is exactly what it was.
 */
export const MAX_SPRING_STEP_S = 0.05;
/** At most this many steps per frame: a longer gap drops the time past it. */
export const MAX_SPRING_STEPS = 8;

/** How a frame gap splits into equal steps no longer than `MAX_SPRING_STEP_S`. */
export function springSteps(dt: number): { count: number; step: number } {
  if (!(dt > 0)) return { count: 0, step: 0 };
  const total = Math.min(dt, MAX_SPRING_STEP_S * MAX_SPRING_STEPS);
  const count = Math.ceil(total / MAX_SPRING_STEP_S);
  return { count, step: total / count };
}

/** Advance a spring by a whole frame gap of any length without blowing up. */
export function springAdvance(s: Spring, dt: number): number {
  const { count, step } = springSteps(dt);
  for (let i = 0; i < count; i++) springStep(s, step);
  return s.value;
}

export type SquashType = "land" | "jump" | "bounce" | "react";

/** Hooks the fidgets call back into (blink + sparkle bursts). */
export interface ProceduralHooks {
  requestBlink(): void;
  emitSparkles(n: number): void;
}

export interface ProceduralCtx {
  dt: number;
  /** A reaction is currently playing. */
  activeReaction: boolean;
  isTalking: boolean;
  /** His panel is open. */
  isOpen: boolean;
  reducedMotion: boolean;
  hooks: ProceduralHooks;
}

export interface ProceduralOutput {
  /** Sideways offset, in model units. */
  bodyLean: number;
  /** Upward offset (with breathScale), in model units. */
  bobY: number;
  breathScale: number;
  /** Squash-stretch multipliers on baseScale. */
  scaleY: number;
  scaleXZ: number;
}

interface Fidget {
  name: string;
  duration: number;
  _puffed?: boolean;
  /** weightShift's chosen lean direction, picked once per activation. */
  _dir?: number;
  apply(pa: ProceduralState, t01: number, hooks: ProceduralHooks): void;
  reset(pa: ProceduralState): void;
}

interface ProceduralState {
  springs: {
    headTilt: Spring;
    bodyLean: Spring;
    breathScale: Spring;
    bobY: Spring;
  };
}

export interface ProceduralAnim {
  update(ctx: ProceduralCtx): ProceduralOutput;
  triggerSquashStretch(type: SquashType): void;
  triggerAnticipation(cb?: () => void): void;
  triggerRandomFidget(): void;
  /** Set the breath spring target directly (used by the deepBreath quirk). */
  setBreathTarget(v: number): void;
}

function mkSpring(stiffness: number, damping: number): Spring {
  return { value: 0, velocity: 0, target: 0, stiffness, damping };
}

export function createProceduralAnim(): ProceduralAnim {
  const state: ProceduralState = {
    springs: {
      headTilt: mkSpring(120, 14),
      bodyLean: mkSpring(80, 12),
      breathScale: mkSpring(40, 8),
      bobY: mkSpring(100, 13),
    },
  };

  const fidget = {
    timer: 0,
    interval: 8 + Math.random() * 12,
    active: null as Fidget | null,
    elapsed: 0,
  };

  // Squash/stretch multipliers, resting at 1.
  const squash = {
    y: { ...mkSpring(200, 14), value: 1, target: 1 },
    xz: { ...mkSpring(200, 14), value: 1, target: 1 },
  };

  const FIDGET_TYPES: Fidget[] = [
    {
      name: "weightShift",
      duration: 2.0,
      _dir: undefined,
      apply(pa, t01) {
        // Pick the lean direction once when the fidget begins; the source
        // re-rolled the sign every frame, so the lean jittered instead of
        // settling to one side.
        if (this._dir === undefined) this._dir = Math.random() > 0.5 ? 1 : -1;
        const curve = Math.sin(t01 * Math.PI);
        pa.springs.bodyLean.target = curve * 0.006 * this._dir;
      },
      reset(pa) {
        pa.springs.bodyLean.target = 0;
        this._dir = undefined;
      },
    },
    {
      name: "headCock",
      duration: 1.5,
      apply(pa, t01) {
        pa.springs.headTilt.target = Math.sin(t01 * Math.PI) * 0.03;
      },
      reset(pa) {
        pa.springs.headTilt.target = 0;
      },
    },
    {
      name: "breathDeep",
      duration: 3.0,
      _puffed: false,
      apply(pa, t01, hooks) {
        pa.springs.breathScale.target = Math.sin(t01 * Math.PI) * 0.025;
        if (t01 > 0.45 && t01 < 0.55 && !this._puffed) {
          this._puffed = true;
          hooks.emitSparkles(2);
        }
      },
      reset(pa) {
        pa.springs.breathScale.target = 0;
        this._puffed = false;
      },
    },
    {
      name: "smallBob",
      duration: 1.2,
      apply(pa, t01) {
        pa.springs.bobY.target = Math.sin(t01 * Math.PI * 2) * (1 - t01) * 0.012;
      },
      reset(pa) {
        pa.springs.bobY.target = 0;
      },
    },
    {
      name: "doubleBlink",
      duration: 0.8,
      apply(_pa, _t01, hooks) {
        hooks.requestBlink();
      },
      reset() {},
    },
  ];

  function update(ctx: ProceduralCtx): ProceduralOutput {
    const { dt, hooks } = ctx;
    const sp = state.springs;

    if (ctx.reducedMotion) {
      return { bodyLean: 0, bobY: 0, breathScale: 0, scaleY: 1, scaleXZ: 1 };
    }

    // Every spring, in steps short enough to stay stable however long the
    // frame took (the squash used to grow x1.64 a frame at 0.1 s).
    const { count, step } = springSteps(dt);
    for (let i = 0; i < count; i++) {
      springStep(sp.headTilt, step);
      springStep(sp.bodyLean, step);
      springStep(sp.breathScale, step);
      springStep(sp.bobY, step);
      springStep(squash.y, step);
      springStep(squash.xz, step);
    }

    // Fidget state machine — only fire when truly idle.
    if (!fidget.active) {
      fidget.timer += dt;
      if (fidget.timer >= fidget.interval && !ctx.activeReaction && !ctx.isTalking && !ctx.isOpen) {
        fidget.active = FIDGET_TYPES[Math.floor(Math.random() * FIDGET_TYPES.length)];
        fidget.elapsed = 0;
        fidget.timer = 0;
        fidget.interval = 8 + Math.random() * 12;
      }
    } else {
      fidget.elapsed += dt;
      const t01 = Math.min(1, fidget.elapsed / fidget.active.duration);
      if (t01 >= 1) {
        fidget.active.reset(state);
        fidget.active = null;
      } else {
        fidget.active.apply(state, t01, hooks);
      }
    }

    return {
      bodyLean: sp.bodyLean.value,
      bobY: sp.bobY.value,
      breathScale: sp.breathScale.value,
      scaleY: squash.y.value,
      scaleXZ: squash.xz.value,
    };
  }

  function triggerSquashStretch(type: SquashType): void {
    switch (type) {
      case "land":
        squash.y.target = 0.985;
        squash.xz.target = 1.008;
        break;
      case "jump":
        squash.y.target = 1.1;
        squash.xz.target = 0.93;
        break;
      case "bounce":
        squash.y.target = 0.94;
        squash.xz.target = 1.03;
        break;
      case "react":
        squash.y.target = 1.04;
        squash.xz.target = 0.98;
        break;
    }
    setTimeout(() => {
      squash.y.target = 1.0;
      squash.xz.target = 1.0;
    }, 150);
  }

  function triggerAnticipation(cb?: () => void): void {
    state.springs.bobY.target = -0.01;
    setTimeout(() => {
      cb?.();
      state.springs.bobY.target = 0.02;
      setTimeout(() => {
        state.springs.bobY.target = 0;
      }, 300);
    }, 150);
  }

  function triggerRandomFidget(): void {
    if (fidget.active) return;
    fidget.active = FIDGET_TYPES[Math.floor(Math.random() * FIDGET_TYPES.length)];
    fidget.elapsed = 0;
  }

  function setBreathTarget(v: number): void {
    state.springs.breathScale.target = v;
  }

  return {
    update,
    triggerSquashStretch,
    triggerAnticipation,
    triggerRandomFidget,
    setBreathTarget,
  };
}
