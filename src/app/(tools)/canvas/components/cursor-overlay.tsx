"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { Balloon } from "@/components/ink/balloon";
import { Sticker } from "@/components/ink/sticker";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import { rectUnion } from "@/lib/geometry/bbox";
import type { SimplePresence } from "@/lib/realtime/use-presence";
import { IDENTITY_INK } from "@/lib/squads/colors";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { shortName } from "../lib/board-typing";
import { BOARD_Z } from "../lib/layers";

/** A name on a flag in its person's colour, inked on any of them. */
const FLAG: React.CSSProperties = {
  color: IDENTITY_INK,
  fontSize: 12,
  lineHeight: "16px",
  fontWeight: 700,
  padding: "1px 7px 1px 6px",
  border: "1.5px solid var(--text)",
  borderRadius: "2px 9px 7px 8px / 2px 7px 9px 6px",
  whiteSpace: "nowrap",
  width: "fit-content",
};

/** Beside a pointer: the flag's square corner under the pointer's tail. */
const BY_POINTER: React.CSSProperties = { marginLeft: 13, marginTop: 17, position: "relative" };

/** The flag on an outline: above its top left corner. */
const TAG_STYLE: React.CSSProperties = {
  ...FLAG,
  position: "absolute",
  left: -2,
  bottom: "calc(100% + 5px)",
  borderRadius: "7px 8px 9px 2px / 8px 6px 7px 2px",
};

/** A pointer with its tip on 0,0, which is where its person points. */
const POINTER = "M0 0Q8.8 5.4 17.6 13.2Q12.4 13 8.6 13.8Q6.4 16.6 4 20.6Q1.4 10.2 0 0Z";
/** The drawing's box, px, and how far in from its corner the tip is. */
const POINTER_BOX = 27;
const POINTER_IN = 4;

/** Someone's pointer: their colour inside a pen line, a paper edge round it on anything it crosses. */
function Pointer({ color }: { color: string }) {
  return (
    <svg
      viewBox={`${-POINTER_IN} ${-POINTER_IN} ${POINTER_BOX} ${POINTER_BOX}`}
      width={POINTER_BOX}
      height={POINTER_BOX}
      strokeLinejoin="round"
      focusable="false"
      data-remote-pointer=""
      style={{ position: "absolute", left: -POINTER_IN, top: -POINTER_IN, maxWidth: "none" }}
    >
      <path d={POINTER} fill="var(--card)" stroke="var(--card)" strokeWidth={5.5} />
      <path d={POINTER} fill={color} stroke="var(--text)" strokeWidth={1.75} />
    </svg>
  );
}

interface CursorOverlayProps {
  members: readonly SimplePresence[];
  selfId: string;
  camera: Camera;
  objectsById: Map<string, WhiteboardObject>;
}

/**
 * Tick state on a 250 ms interval so chatBubble + reaction TTL fields
 * actually animate out — without this, an expired bubble would linger
 * until the peer broadcast another patch.
 *
 * Only ticks when `active` is true. On an empty board with no remote
 * chat / reactions, the interval is never armed — saves 5 re-renders
 * per second of pure waste.
 */
function useNowTick(intervalMs = 250, active = true): number {
  // R11-fix: initial state is 0, not `Date.now()`. The previous
  // `useState(() => Date.now())` produced a different timestamp on
  // the server (during the SSR render of this client component) and
  // on the client, triggering a hydration mismatch + warning on every
  // canvas page load. The first useEffect tick replaces 0 with the
  // real timestamp; ephemeral TTL checks against `now === 0` resolve
  // as "already-expired", which is safe (expired bubbles/reactions
  // simply don't render, matching the no-bubble case).
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    // Belt-and-suspenders: even though React calls our cleanup when
    // `active` flips, the tick itself re-checks `active` so a stale
    // interval (e.g. from a race between unmount + ref dropping)
    // can't push a setState into an inactive overlay. M21.
    let stopped = false;
    const h = setInterval(() => {
      if (stopped) return;
      setNow(Date.now());
    }, intervalMs);
    return () => {
      stopped = true;
      clearInterval(h);
    };
  }, [intervalMs, active]);
  return now;
}

/**
 * Render remote pointers + remote selection boxes.
 *
 * - Pointer + nameplate at the peer's world cursor (projected to screen).
 * - Per-peer selection outline in their presence color, with their name on
 *   it when they're typing in it or have no pointer (a finger), computed from the
 *   union bbox of their declared selection IDs (filtered to objects we
 *   actually have — peers might select ids we haven't synced yet, in
 *   which case the box just shrinks).
 */
function CursorOverlayImpl({ members, selfId, camera, objectsById }: CursorOverlayProps) {
  const remotes = useMemo(() => members.filter((m) => m.id !== selfId), [members, selfId]);
  // Only tick while at least one remote peer has a chatBubble or
  // reaction with a non-expired TTL — otherwise the 200ms re-render
  // is pure waste on idle/solo sessions.
  const hasEphemeral = useMemo(() => remotes.some((m) => m.chatBubble || m.reaction), [remotes]);
  const now = useNowTick(200, hasEphemeral);

  return (
    <>
      {remotes.map((m) => {
        const items: React.ReactNode[] = [];

        // Emoji reactions — render even when the peer's cursor has
        // moved past the spawn point. Float up over 6s; opacity fades
        // in the last 2s.
        if (m.reaction && m.reaction.expiresAt > now) {
          const r = m.reaction;
          const rx = (r.x - camera.x) * camera.zoom;
          const ry = (r.y - camera.y) * camera.zoom;
          // Lifetime ratio (0 just emitted → 1 about to expire).
          const lifeMs = 6000;
          const remaining = Math.max(0, r.expiresAt - now);
          const elapsed = lifeMs - remaining;
          const t = Math.min(1, elapsed / lifeMs);
          const float = -40 * t;
          const opacity = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
          items.push(
            <div
              key={`react-${m.id}-${r.expiresAt}`}
              aria-hidden="true"
              style={{
                position: "absolute",
                left: rx,
                top: ry + float,
                transform: "translate(-50%, -50%)",
                pointerEvents: "none",
                zIndex: BOARD_Z.reactions,
                opacity,
              }}
            >
              <Sticker emoji={r.emoji} className="block h-9 w-9 text-3xl leading-9" />
            </div>
          );
        }

        // Selection outline rendered first so the cursor sits on top. What
        // they're typing in comes before what they have selected.
        const holds = m.editing ? [m.editing] : (m.selection ?? []);
        if (holds.length > 0) {
          let bbox: Rect | null = null;
          for (const id of holds) {
            const o = objectsById.get(id);
            if (!o) continue;
            const r = { x: o.x, y: o.y, w: o.w, h: o.h };
            bbox = bbox ? rectUnion(bbox, r) : r;
          }
          if (bbox) {
            const x = (bbox.x - camera.x) * camera.zoom;
            const y = (bbox.y - camera.y) * camera.zoom;
            const w = bbox.w * camera.zoom;
            const h = bbox.h * camera.zoom;
            items.push(
              <div
                key={`sel-${m.id}`}
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: x - 1,
                  top: y - 1,
                  width: w + 2,
                  height: h + 2,
                  outline: `2px solid ${m.color}`,
                  // A pen line outside their colour, which alone is faint on light paper.
                  boxShadow: "0 0 0 3px var(--text)",
                  pointerEvents: "none",
                  zIndex: BOARD_Z.remoteSelection,
                  borderRadius: 6,
                }}
              >
                {/* Whose it is. A mouse's pointer says it already, unless
                    they're typing; a finger has none. */}
                {(m.editing || !m.cursor) && (
                  <div data-remote-tag="" style={{ ...TAG_STYLE, background: m.color }}>
                    {m.editing ? `${shortName(m.name)} is typing` : shortName(m.name)}
                  </div>
                )}
              </div>
            );
          }
        }

        if (m.cursor) {
          const cx = (m.cursor.x - camera.x) * camera.zoom;
          const cy = (m.cursor.y - camera.y) * camera.zoom;
          const showBubble = m.chatBubble && m.chatBubble.expiresAt > now;
          items.push(
            <div
              key={`cur-${m.id}`}
              aria-hidden="true"
              style={{
                position: "absolute",
                left: cx,
                top: cy,
                pointerEvents: "none",
                zIndex: BOARD_Z.remoteCursor,
                transition: "left 60ms linear, top 60ms linear",
              }}
            >
              <Pointer color={m.color} />
              <div data-remote-name="" style={{ ...FLAG, ...BY_POINTER, background: m.color }}>
                {m.name}
              </div>
              {showBubble && m.chatBubble && (
                // Under their name, its tail up to it, so the two read as one.
                // The words break and the box stops at 15rem whatever is sent
                // (the sanitizer already caps at 200 chars).
                <div style={{ "--note": m.color } as React.CSSProperties} className="ml-1.5">
                  <Balloon
                    up
                    className="w-fit max-w-[15rem] whitespace-pre-wrap break-words !px-2.5 !py-1.5 text-sm leading-snug text-text"
                  >
                    {m.chatBubble.text}
                  </Balloon>
                </div>
              )}
            </div>
          );
        }

        return <div key={m.id}>{items}</div>;
      })}
    </>
  );
}

export const CursorOverlay = memo(CursorOverlayImpl);
