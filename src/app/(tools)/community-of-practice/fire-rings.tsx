"use client";

/**
 * The members sitting round the community's fire: core closest, then the
 * regulars, then those who drop in. One badge a member; a ring that is full
 * ends in how many more there are. Decorative: the line above counts them and
 * the list below names each one.
 */

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { PersonBadge } from "@/components/ink/person-badge";
import { useBoxWidth } from "@/hooks/use-box-width";
import { ROLE_LABELS } from "@/lib/community/model";
import type { Point } from "@/lib/ink/draft";
import { FIRE_ART } from "@/lib/ink/drawings/options/community-of-practice";
import { disc, ring } from "@/lib/ink/pen";
import {
  COMMUNITY_MEMBER_ROLES,
  type CommunityMember,
  type CommunityStatus,
} from "@/lib/stores/workspace-types";

/** Rings seen from above and a little to the side; their height never changes, so nothing moves. */
const TALL = [52, 90, 128] as const;
const MIDDLE = 146;
const HEIGHT = 288;
/** From one badge to the next on a ring, and the room its name takes at the front. */
const STEP = 37;
const NAME = 56;

/** How far the rings reach to the sides on a picture `wide` px across. */
export function ringWidths(wide: number): [number, number, number] {
  const outer = wide / 2 - 20;
  const inner = Math.max(60, outer * 0.42);
  return [inner, (inner + outer) / 2, outer];
}

/** Points along an oval from its front round to its front again, and how far each is along it. */
function walk(rx: number, ry: number) {
  const steps = 180;
  const at: { point: Point; far: number }[] = [];
  let far = 0;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 + (i / steps) * Math.PI * 2;
    const point: Point = [Math.cos(a) * rx, Math.sin(a) * ry];
    const was = at[i - 1]?.point ?? point;
    far += Math.hypot(point[0] - was[0], point[1] - was[1]);
    at.push({ point, far });
  }
  return { at, round: far };
}

/** How many badges a ring has room for. */
export const ringRoom = (rx: number, ry: number) =>
  Math.max(1, Math.floor((walk(rx, ry).round - NAME * 2) / STEP));

/** `count` places the same way apart on an oval round 0,0, clear of its name at the front. */
export function ringPlaces(rx: number, ry: number, count: number): Point[] {
  const { at, round } = walk(rx, ry);
  const free = round - NAME * 2;
  return Array.from({ length: count }, (_, i) => {
    const want = NAME + (free * (i + 0.5)) / count;
    const next = Math.max(
      1,
      at.findIndex((p) => p.far >= want)
    );
    const [from, to] = [at[next - 1], at[next]];
    const part = (want - from.far) / (to.far - from.far);
    return [
      from.point[0] + (to.point[0] - from.point[0]) * part,
      from.point[1] + (to.point[1] - from.point[1]) * part,
    ];
  });
}

export function FireRings({
  members,
  status,
}: {
  members: readonly CommunityMember[];
  status: CommunityStatus;
}) {
  const [ref, room] = useBoxWidth<HTMLDivElement>();
  const wide = Math.min(room || 480, 520);
  const rings = useMemo(() => {
    const widths = ringWidths(wide);
    return COMMUNITY_MEMBER_ROLES.map((role, i) => {
      const here = members.filter((m) => m.role === role);
      const full = ringRoom(widths[i], TALL[i]);
      const shown = here.length > full ? here.slice(0, full - 1) : here;
      const more = here.length - shown.length;
      return {
        role,
        rx: widths[i],
        ry: TALL[i],
        line: ring(wide / 2, MIDDLE, widths[i], TALL[i], -2.2 + i, 0.12),
        ground: disc(wide / 2, MIDDLE, widths[i], TALL[i]),
        count: here.length,
        shown,
        more,
        places: ringPlaces(widths[i], TALL[i], shown.length + (more > 0 ? 1 : 0)),
      };
    });
  }, [members, wide]);
  return (
    <div ref={ref} aria-hidden="true" data-fire-rings="" className="pointer-events-none">
      <div className="relative mx-auto" style={{ width: wide, height: HEIGHT }}>
        <svg
          viewBox={`0 0 ${wide} ${HEIGHT}`}
          className="absolute inset-0 h-full w-full overflow-visible"
          focusable="false"
        >
          {/* The light of the fire reaches the closest most. */}
          <path
            className="ink-paint ink-fill-warning"
            d={rings[1].ground}
            style={{ opacity: 0.12 }}
          />
          <path
            className="ink-paint ink-fill-warning"
            d={rings[0].ground}
            style={{ opacity: 0.28 }}
          />
          {rings.map((r) => (
            <path
              key={r.role}
              className="ink-rule ink-tone-sub"
              d={r.line}
              strokeWidth={1.6}
              strokeDasharray={r.count === 0 ? "3 5" : undefined}
            />
          ))}
        </svg>
        <span
          className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ top: MIDDLE - 4 }}
        >
          <InkArt drawing={FIRE_ART[status]} still rich prints className="h-14 w-14" />
        </span>
        {rings.map((r) => (
          <div key={r.role} data-ring={r.role}>
            <span
              className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-sm bg-card px-1.5 text-xs text-sub"
              style={{ top: MIDDLE + r.ry }}
            >
              {ROLE_LABELS[r.role]}{" "}
              <span className="font-data font-semibold text-text">{r.count}</span>
            </span>
            {r.places.map(([x, y], i) => (
              <span
                key={r.shown[i]?.id ?? "more"}
                className="absolute flex -translate-x-1/2 -translate-y-1/2"
                style={{ left: wide / 2 + x, top: MIDDLE + y }}
              >
                {i < r.shown.length ? (
                  <PersonBadge name={r.shown[i].name} className="h-8 w-8" />
                ) : (
                  <InkCircle className="h-8 w-8">+{r.more}</InkCircle>
                )}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
