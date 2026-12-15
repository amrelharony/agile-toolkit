/**
 * The laser pointer's trail (Canvas round 2, PR 12): what the Laser draws
 * where it points, in its pointer's presence colour, for everyone on the
 * board, guests included.
 *
 * The trail is never an object. Its own pointer's points come from that
 * pointer's moves (hooks/use-laser); a teammate's ride on their presence
 * cursor while it carries `laser: true` (about 16 a second), so it costs
 * no realtime events of its own. Each point lives LASER_TTL_MS and fades
 * as it ages; with reduced motion nothing fades: the points show whole,
 * and the trail goes at once when the pointing stops.
 *
 * Pure: times are the caller's clock (performance.now()), points are board
 * (world) px, and a trail is never changed in place.
 */

/** How long a point of the trail lasts, ms. */
export const LASER_TTL_MS = 1500;
/** The most points a trail keeps (about 1.5 s of a 120 Hz pointer). */
export const LASER_MAX_POINTS = 240;

export interface LaserPoint {
  x: number;
  y: number;
  /** When it was drawn (the caller's clock, ms). */
  t: number;
  /**
   * It starts a new run: the pointer pressed again while the last run was
   * still fading, so no line joins the two.
   */
  gap?: true;
}

export interface LaserTrail {
  /** The pointer's presence colour. */
  color: string;
  points: readonly LaserPoint[];
  /** Still pointing: its pointer is down (or its presence says laser). */
  live: boolean;
}

/** The points of `points` still showing at `now`. */
const fresh = (points: readonly LaserPoint[], now: number) =>
  points.filter((p) => now - p.t < LASER_TTL_MS);

/**
 * `trail` (or a new one) with the pointer at (x, y) at `now`: a point added
 * where it has moved, and the trail live. The same trail back when nothing
 * changed (a presence update that didn't move this pointer). Pointing again
 * after it stopped starts a new run, apart from what's still fading.
 */
export function laserPoint(
  trail: LaserTrail | undefined,
  color: string,
  x: number,
  y: number,
  now: number
): LaserTrail {
  const last = trail?.points[trail.points.length - 1];
  if (trail && trail.live && trail.color === color && last && last.x === x && last.y === y) {
    return trail;
  }
  const kept = fresh(trail?.points ?? [], now);
  const again = !!trail && !trail.live && kept.length > 0;
  const point: LaserPoint = again ? { x, y, t: now, gap: true } : { x, y, t: now };
  const points = [...kept.slice(Math.max(0, kept.length - LASER_MAX_POINTS + 1)), point];
  return { color, points, live: true };
}

/** `trail` with its pointing over: it fades from here (or goes, with reduced motion). */
export function laserEnd(trail: LaserTrail): LaserTrail {
  return trail.live ? { ...trail, live: false } : trail;
}

/**
 * What's left of `trail` at `now`, or null when nothing shows: every
 * point has aged out, or (`reduced`, reduced motion) its pointing is over.
 */
export function laserTrailAt(trail: LaserTrail, now: number, reduced: boolean): LaserTrail | null {
  if (reduced && !trail.live) return null;
  const points = fresh(trail.points, now);
  if (points.length === 0) return null;
  return points.length === trail.points.length ? trail : { ...trail, points };
}

/** A stretch of the trail, from one point to the next, and how strongly it shows (0-1). */
export interface LaserSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  opacity: number;
}

/**
 * The trail's stretches at `now`, oldest first, each as strong as its newer
 * end is young: 1 just drawn, fading to 0 at LASER_TTL_MS. With reduced
 * motion each shows whole until it goes. A run of one point is a dot (a
 * stretch of no length).
 */
export function laserSegments(trail: LaserTrail, now: number, reduced: boolean): LaserSegment[] {
  const shown = laserTrailAt(trail, now, reduced);
  if (!shown) return [];
  const pts = shown.points;
  const strength = (p: LaserPoint) =>
    reduced ? 1 : Math.max(0, Math.min(1, 1 - (now - p.t) / LASER_TTL_MS));
  const out: LaserSegment[] = [];
  for (let i = 0; i < pts.length; i++) {
    const b = pts[i];
    // Joined to the point before it, unless a run starts here.
    if (i > 0 && !b.gap) {
      const a = pts[i - 1];
      out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, opacity: strength(b) });
      continue;
    }
    // A run's first point: a dot, when the run is that point alone.
    const next = pts[i + 1];
    if (!next || next.gap) out.push({ x1: b.x, y1: b.y, x2: b.x, y2: b.y, opacity: strength(b) });
  }
  return out;
}
