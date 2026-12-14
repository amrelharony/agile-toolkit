import type { Vec2 } from "@/lib/geometry/bbox";

/** The pointer that pressed: which one, and what it is ("mouse" | "touch" | "pen"). */
export interface SweepPointer {
  pointerId: number;
  pointerType: string;
}

/**
 * A drag the board's pointer machine hands to a mode tool, the Eraser
 * (hooks/use-eraser) or the Laser (hooks/use-laser): one pointer's press,
 * its moves and its lift, all in board (world) points. While it holds a
 * pointer, that pointer does nothing else on the board: it never selects,
 * moves or opens what it's over.
 */
export interface SweepGesture {
  /** A press with the tool, at `world`. */
  press(p: SweepPointer, world: Vec2): void;
  /** Whether `pointerId`'s press is the one this gesture is following. */
  holds(pointerId: number): boolean;
  /** Its pointer moved to `world`. */
  move(world: Vec2): void;
  /** Its pointer lifted at `world`: the gesture ends and does what it was for. */
  lift(world: Vec2): void;
  /**
   * Drops the gesture, doing nothing (a pinch, a cancelled touch, its tool
   * put away, the board going).
   */
  cancel(): void;
  /** The pointer type of the gesture on, or null with none. */
  pointerType(): string | null;
}
