"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";
import { Eye, EyeOff, Star, StarOff } from "lucide-react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CanvasTool } from "../use-canvas-store";
import { BOARD_Z } from "../lib/layers";
import { bringPeersToView, spotlightForPeers } from "../hooks/use-board-presence";
import { BOARD_PANEL_ATTR } from "../hooks/use-tab-navigation";
import {
  setCoFacilitator,
  useBoardOwnerId,
  useFacilitatorIds,
  useIsBoardOwner,
} from "../hooks/use-board-session";
import { useBoardPortal } from "./board-portal-host";

type PeerMember = {
  id: string;
  name: string;
  color: string;
  /** The id their patches carry (and the board session names them by), when it isn't `id`. */
  roomId?: string;
};

/**
 * Who runs the board, as a person's chip or row says it: the owner is its
 * facilitator, a co-facilitator one they named (the board session), each
 * with a star; null for anyone else. Matched by room id, the id the
 * session keeps.
 */
export function facilitatorRole(
  peer: { id: string; roomId?: string },
  ownerId: string | null,
  facilitators: readonly string[]
): "facilitator" | "co-facilitator" | null {
  const roomId = peer.roomId ?? peer.id;
  if (ownerId !== null && roomId === ownerId) return "facilitator";
  return facilitators.includes(roomId) ? "co-facilitator" : null;
}

/** The star on a facilitator's chip, at its top-right. */
const STAR_STYLE: CSSProperties = {
  position: "absolute",
  top: -6,
  right: -4,
  fontSize: 10,
  lineHeight: 1,
  color: "var(--accent)",
  textShadow: "0 0 2px #0b0f17",
};

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The room the presence cluster takes from the stage's right edge, plus a
 * gap, in px: set on the stage (`.board-stage`) while the cluster shows,
 * for the board toolbar (toolbar-top) to keep clear of. Unset otherwise.
 * The board's own stacking context (`isolate` on the viewport) keeps the
 * cluster under the stage's toolbar, so the toolbar has to make the room.
 */
export const PRESENCE_ROOM_VAR = "--board-presence-room";
export const PRESENCE_ROOM_GAP_PX = 8;

/**
 * Marks the presence cluster, for the session timer's pill
 * (session-timer-pill), which steps under it where the two would share
 * the board's top row: the guest board's, which has no toolbar above.
 */
export const PRESENCE_CLUSTER_ATTR = "data-presence-cluster";

function usePresenceRoom(ref: RefObject<HTMLDivElement | null>, shown: boolean) {
  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    const stage = el?.closest<HTMLElement>(".board-stage");
    if (!el || !stage) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      // Hidden by CSS (no box): nothing to keep clear of.
      if (r.width === 0 && r.height === 0) {
        stage.style.removeProperty(PRESENCE_ROOM_VAR);
        return;
      }
      const room = stage.getBoundingClientRect().right - r.left + PRESENCE_ROOM_GAP_PX;
      stage.style.setProperty(PRESENCE_ROOM_VAR, `${Math.max(0, Math.round(room))}px`);
    };
    measure();
    // A peer joining or leaving, or Following, changes its width.
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    ro?.observe(stage);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      stage.style.removeProperty(PRESENCE_ROOM_VAR);
    };
  }, [ref, shown]);
}

/**
 * Top-right cluster of peer chips + Bring-all + Spotlight buttons.
 *
 * Clicking a peer chip toggles "follow user" mode so the local camera
 * tracks their viewport. The local user's own chip is filtered out. The
 * board's facilitators (its owner and the co-facilitators they named,
 * the board session) carry a star, said in the chip's name. For the
 * owner, a chip opens a menu instead: Follow, and Make or Remove
 * co-facilitator.
 *
 * Bring-all broadcasts the local camera's world rect to every peer
 * so they fit-to-rect on receipt. Spotlight broadcasts the current
 * selection bbox (or full viewport if nothing's selected) and
 * triggers an 8s dimmed-surround flash on every peer's screen.
 *
 * `hideOnCompact`: the page has its own presence controls on a compact
 * board (the /canvas top bar and its People sheet), so the chips hide
 * there from the first paint. The guest board leaves it off.
 */
export function PresenceChips(props: {
  hideOnCompact?: boolean;
  members: readonly PeerMember[];
  selfId: string;
  followUserId: string | null;
  setFollowUserId: (id: string | null) => void;
  camera: Camera;
  size: { w: number; h: number };
  broadcastFocus: (kind: "snap" | "spotlight", rect: Rect) => void;
  selectionBbox: Rect | null;
  selection: readonly string[];
  logActivity: (kind: string, summary: string) => void;
}) {
  const {
    hideOnCompact = false,
    members,
    selfId,
    followUserId,
    setFollowUserId,
    camera,
    size,
    broadcastFocus,
    selectionBbox,
    selection,
    logActivity,
  } = props;

  const clusterRef = useRef<HTMLDivElement>(null);
  usePresenceRoom(clusterRef, members.length > 0);
  const owner = useIsBoardOwner();
  const ownerId = useBoardOwnerId();
  const facilitators = useFacilitatorIds();
  const portal = useBoardPortal();

  if (members.length === 0) return null;

  return (
    <div
      ref={clusterRef}
      className={`absolute top-3 right-3 ${BOARD_Z.presenceChips} flex items-center gap-1 ${hideOnCompact ? "compact-board:hidden" : ""}`}
      data-canvas-export-ignore="true"
      {...{ [PRESENCE_CLUSTER_ATTR]: "" }}
      // Tab goes chip to chip, not round the board's objects.
      {...{ [BOARD_PANEL_ATTR]: "" }}
    >
      {members
        .filter((m) => m.id !== selfId)
        .slice(0, 8)
        .map((m) => {
          const isFollowing = followUserId === m.id;
          const role = facilitatorRole(m, ownerId, facilitators);
          const star = role ? (
            <span aria-hidden="true" style={STAR_STYLE}>
              ★
            </span>
          ) : null;
          const chipStyle: CSSProperties = {
            width: 26,
            height: 26,
            borderRadius: "50%",
            background: m.color,
            color: "#0b0f17",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 11,
            fontWeight: 700,
            border: isFollowing ? "2px solid var(--accent)" : "2px solid #0b0f17",
            marginLeft: -6,
            cursor: "pointer",
            position: "relative",
            boxShadow: isFollowing
              ? "0 0 8px color-mix(in srgb, var(--accent) 60%, transparent)"
              : undefined,
          };
          const who = role ? `${m.name}, ${role}` : m.name;
          if (owner) {
            const roomId = m.roomId ?? m.id;
            const coFacilitator = role === "co-facilitator";
            return (
              <DropdownMenu key={m.id}>
                <DropdownMenuTrigger asChild>
                  <button type="button" title={who} aria-label={who} style={chipStyle}>
                    {m.name.charAt(0).toUpperCase()}
                    {star}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  container={portal ?? undefined}
                  className="min-w-[200px] bg-surface border-border"
                >
                  <DropdownMenuItem
                    onSelect={() => setFollowUserId(isFollowing ? null : m.id)}
                    className="cursor-pointer text-text"
                  >
                    {isFollowing ? (
                      <EyeOff className="text-sub" aria-hidden="true" />
                    ) : (
                      <Eye className="text-sub" aria-hidden="true" />
                    )}
                    {isFollowing ? `Stop following ${m.name}` : `Follow ${m.name}`}
                  </DropdownMenuItem>
                  {/* The owner's own other screen runs the board already. */}
                  {role !== "facilitator" && (
                    <DropdownMenuItem
                      onSelect={() => setCoFacilitator(roomId, !coFacilitator)}
                      className="cursor-pointer text-text"
                    >
                      {coFacilitator ? (
                        <StarOff className="text-sub" aria-hidden="true" />
                      ) : (
                        <Star className="text-sub" aria-hidden="true" />
                      )}
                      {coFacilitator ? "Remove co-facilitator" : "Make co-facilitator"}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            );
          }
          const name = isFollowing ? `Stop following ${who}` : `Follow ${who}`;
          return (
            <button
              key={m.id}
              type="button"
              title={name}
              aria-label={name}
              onClick={() => setFollowUserId(isFollowing ? null : m.id)}
              style={chipStyle}
            >
              {m.name.charAt(0).toUpperCase()}
              {star}
            </button>
          );
        })}
      {followUserId && (
        <button
          type="button"
          onClick={() => setFollowUserId(null)}
          aria-label="Stop following"
          title="Stop following"
          className="ml-1 text-xs uppercase font-mono text-accent hover:text-text px-2 py-1 rounded bg-surface/95 border border-accent"
        >
          following
        </button>
      )}
      <button
        type="button"
        onClick={() => bringPeersToView(camera, size, broadcastFocus, logActivity)}
        aria-label="Bring everyone to my view"
        title="Bring everyone to me"
        className="ml-1 text-xs uppercase font-mono text-sub hover:text-text px-2 py-1 rounded bg-surface/95 border border-border"
      >
        Bring all
      </button>
      <button
        type="button"
        onClick={() =>
          spotlightForPeers(
            camera,
            size,
            selectionBbox,
            selection.length,
            broadcastFocus,
            logActivity
          )
        }
        aria-label="Spotlight"
        title="Spotlight (8s flash on peer screens)"
        className="ml-1 text-xs uppercase font-mono text-sub hover:text-text px-2 py-1 rounded bg-surface/95 border border-border"
      >
        Spotlight
      </button>
    </div>
  );
}

/**
 * Dimmed surround with a cutout over a world rect — fires when a peer
 * spotlights an area. Local camera stays put (so each user keeps their
 * own view) but the highlight tells them where to look.
 *
 * Implementation note: four CSS gradients form the cutout rather than
 * `clip-path`. Simpler than the clip-path on older browsers and avoids
 * the radial-gradient fade that doesn't read as "look exactly here."
 */
export function SpotlightCutout(props: {
  rect: Rect;
  camera: Camera;
  size: { w: number; h: number };
}) {
  const { rect, camera, size } = props;
  if (size.w === 0) return null;
  const sx = (rect.x - camera.x) * camera.zoom;
  const sy = (rect.y - camera.y) * camera.zoom;
  const sw = rect.w * camera.zoom;
  const sh = rect.h * camera.zoom;
  return (
    <div
      aria-hidden="true"
      data-canvas-export-ignore="true"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: BOARD_Z.spotlight,
        background: `
          linear-gradient(to bottom, rgba(0,0,0,0.55) ${sy}px, transparent ${sy}px, transparent ${sy + sh}px, rgba(0,0,0,0.55) ${sy + sh}px),
          linear-gradient(to right, rgba(0,0,0,0.55) ${sx}px, transparent ${sx}px, transparent ${sx + sw}px, rgba(0,0,0,0.55) ${sx + sw}px)
        `,
        backgroundBlendMode: "lighten",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: sx - 2,
          top: sy - 2,
          width: sw + 4,
          height: sh + 4,
          border: "2px solid var(--accent)",
          boxShadow: "0 0 24px color-mix(in srgb, var(--accent) 70%, transparent)",
          borderRadius: 6,
        }}
      />
    </div>
  );
}

/**
 * A note the page keeps at the board's bottom-centre (the guest board's
 * "Realtime is not configured" alert) sets this custom property on an
 * element around the board to the room it takes from the board's bottom
 * edge. The connector banner, bottom-centre too, keeps above it: the note
 * is out of the board viewport, so it would paint over the banner. So do
 * a compact board's empty-board hint and touch tips (EMPTY_HINT_COMPACT,
 * TOUCH_TIPS_COMPACT), which stand over its bottom row, as the note does.
 */
export const BOARD_BOTTOM_NOTE_VAR = "--board-bottom-note";

/**
 * Where the connector banner sits: bottom-centre, above a page's note
 * there (BOARD_BOTTOM_NOTE_VAR). It used to be top-centre, which is the
 * board toolbar's place: the board viewport is its own stacking context
 * now (lib/layers.ts), so the toolbar, out on the stage, would paint over
 * it. On a touch screen it takes the empty-board hint's place, above the
 * zoom controls on the left (EMPTY_HINT_TOUCH_PLACE), and wraps rather
 * than run off the board.
 */
export const CONNECTOR_BANNER_PLACE =
  "bottom-[calc(0.75rem+var(--board-bottom-note,0px))] left-1/2 -translate-x-1/2 pointer-coarse:bottom-[4.75rem] pointer-coarse:left-[4.5rem] pointer-coarse:right-3 pointer-coarse:translate-x-0";

/**
 * Just above a one-line status slot in its place, with a mouse: the slot's
 * button (min-h-11) and border over its 0.75rem, and a 0.5rem gap. A dot
 * vote's line keeps the slot while the connector is armed (lib/pick-status).
 */
export const CONNECTOR_BANNER_ABOVE_SLOT =
  "bottom-[calc(4rem+2px+var(--board-bottom-note,0px))] left-1/2 -translate-x-1/2";

/**
 * Tiny instructional banner when the connector tool is active
 * (CONNECTOR_BANNER_PLACE). Two states: pre-source-click and
 * post-source-click. Hidden outside connector tool. pointer-events: none
 * so it never steals clicks from the canvas underneath. A compact board,
 * and any touch screen (it says click and Esc, and has no button), shows
 * it in its status slot instead, with Cancel (board-status-slot). Over a
 * status that keeps the slot with it (`aboveSlot`, a dot vote's), it
 * stands just above it (CONNECTOR_BANNER_ABOVE_SLOT).
 */
export function ConnectorBanner(props: {
  tool: CanvasTool;
  pendingConnectorFromId: string | null;
  aboveSlot?: boolean;
}) {
  const { tool, pendingConnectorFromId, aboveSlot = false } = props;
  if (tool !== "connector") return null;
  return (
    <div
      data-testid="connector-banner"
      className={`absolute ${aboveSlot ? CONNECTOR_BANNER_ABOVE_SLOT : CONNECTOR_BANNER_PLACE} ${BOARD_Z.connectorBanner} pointer-events-none pointer-coarse:hidden compact-board:hidden`}
    >
      <div className="w-max max-w-full bg-card border border-accent text-accent text-xs px-3 py-1.5 rounded-2xl font-mono backdrop-blur-sm">
        {pendingConnectorFromId
          ? "Now click the target object · Esc to cancel"
          : "Click the source object, then click the target"}
      </div>
    </div>
  );
}

/** How a touch screen moves around the board (the touch model: one
 * finger pans bare board, a hold opens the board menu). */
export const TOUCH_NAV_HINT = "Drag to pan · pinch to zoom · long-press for more";

/**
 * Where the hint sits on a touch screen: just above the zoom controls,
 * which move to the bottom-left there (ZOOM_CONTROLS_TOUCH_LEFT), and
 * left-aligned with them so it clears the tool rail and Amr's corner.
 * The touch row (Undo / Redo, Focus board) sits beside the zoom bar
 * (12 + 54 = 66 px), so the hint starts at 76 px. A compact board (every
 * board under `sm`) places it over its own bottom row instead.
 */
export const EMPTY_HINT_TOUCH_PLACE =
  "pointer-coarse:bottom-[4.75rem] pointer-coarse:left-[4.5rem] pointer-coarse:right-3 pointer-coarse:translate-x-0 pointer-coarse:text-left";

/**
 * On a compact board, with no rail or zoom bars: centred over its bottom
 * row (the dock, the utility pill and the status slot, whose room the
 * stage publishes as --board-chrome-bottom), no wider than the row (its
 * box, --board-row-left / -right), so it keeps out of Amr's corner when
 * the row is one low line; and above a page's note there
 * (BOARD_BOTTOM_NOTE_VAR). Important: the touch and width placements above
 * set the same properties.
 */
export const EMPTY_HINT_COMPACT =
  "compact-board:!bottom-[calc(var(--board-chrome-bottom,0px)+var(--board-bottom-note,0px)+0.5rem)] compact-board:!left-[var(--board-row-left,0.5rem)] compact-board:!right-[var(--board-row-right,0.5rem)] compact-board:!translate-x-0 compact-board:!text-center";

/**
 * Bottom-edge hint for empty boards. The centred CTA card ("Start
 * your board" with Templates / Import buttons) lives in
 * canvas-client.tsx — this hint sits at the bottom edge so it doesn't
 * fight that CTA visually and stays useful the moment the user picks
 * a tool to dismiss the CTA.
 *
 * Keys and a wheel mean nothing on a touch screen, so there it gives
 * the touch gestures instead, and moves up off the zoom bar, which it
 * used to sit under (the bar's translucent fill garbled both).
 */
export function EmptyCanvasHint(props: { objectCount: number }) {
  if (props.objectCount !== 0) return null;
  return (
    <div
      className={`absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-none text-xs text-sub font-mono text-center ${EMPTY_HINT_TOUCH_PLACE} ${EMPTY_HINT_COMPACT}`}
      data-canvas-export-ignore="true"
    >
      <span className="pointer-coarse:hidden">
        Hold <kbd className="px-1 bg-surface/70 border border-border rounded text-xs">Space</kbd> +
        drag to pan · wheel or pinch to zoom
      </span>
      <span className="hidden pointer-coarse:inline">{TOUCH_NAV_HINT}</span>
    </div>
  );
}

/**
 * The ring under a finger held on bare board: the long-press took, and
 * lifting there opens the board menu (moving on draws a marquee). At
 * the point in viewport px. It grows in only when motion is allowed.
 * Centred by its margins, not a transform: the grow-in's keyframes set
 * `transform`, which would drop a translate while they run and slide
 * the ring in from beside the finger.
 */
export function HoldRing(props: { at: { x: number; y: number } | null }) {
  if (!props.at) return null;
  return (
    <div
      aria-hidden="true"
      data-canvas-export-ignore="true"
      data-testid="board-hold-ring"
      className="pointer-events-none absolute -ml-7 -mt-7 h-14 w-14 rounded-full border-2 border-accent bg-accent/10 motion-safe:animate-in motion-safe:zoom-in-50"
      style={{ left: props.at.x, top: props.at.y, zIndex: BOARD_Z.holdRing }}
    />
  );
}
