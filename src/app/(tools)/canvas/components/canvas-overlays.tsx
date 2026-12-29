"use client";

import type { CSSProperties } from "react";
import { Eye, EyeOff, Star, StarOff } from "lucide-react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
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
import { BOARD_PAPER, PILL_CORNERS } from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";
import { KeyCap } from "./key-cap";
import { PresenceBadge } from "./presence-badge";

/** A word to press beside the chips, on a slip of the board's paper. */
const SLIP =
  "ml-1 rounded-[7px_5px_8px_4px/5px_8px_4px_7px] border bg-surface px-2 py-1 text-xs font-medium hover:bg-surface-deep hover:text-text";

/** A person's chip, px: 26 across, each a little over the one before it. */
const CHIP_STYLE: CSSProperties = { width: 26, height: 26, marginLeft: -6 };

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

/**
 * Marks the presence cluster, for the session timer's pill
 * (session-timer-pill), which steps under it where the two would share
 * the board's top row: the guest board's, which has no toolbar above.
 */
export const PRESENCE_CLUSTER_ATTR = "data-presence-cluster";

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
 */
export function PresenceChips(props: {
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

  const owner = useIsBoardOwner();
  const ownerId = useBoardOwnerId();
  const facilitators = useFacilitatorIds();
  const portal = useBoardPortal();

  if (members.length === 0) return null;

  return (
    <div
      className={`absolute top-3 right-3 ${BOARD_Z.presenceChips} flex items-center gap-1`}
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
          const badge = (
            <PresenceBadge
              name={m.name}
              color={m.color}
              star={role !== null}
              followed={isFollowing}
              className="h-full w-full"
            />
          );
          const who = role ? `${m.name}, ${role}` : m.name;
          if (owner) {
            const roomId = m.roomId ?? m.id;
            const coFacilitator = role === "co-facilitator";
            return (
              <DropdownMenu key={m.id}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    title={who}
                    aria-label={who}
                    className="relative rounded-full"
                    style={CHIP_STYLE}
                  >
                    {badge}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  container={portal ?? undefined}
                  className="min-w-[200px] bg-surface border-border"
                >
                  <DropdownMenuItem
                    onSelect={() => setFollowUserId(isFollowing ? null : m.id)}
                    className="cursor-pointer text-text [overflow-wrap:anywhere]"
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
              className="relative rounded-full"
              style={CHIP_STYLE}
            >
              {badge}
            </button>
          );
        })}
      {followUserId && (
        <button
          type="button"
          onClick={() => setFollowUserId(null)}
          aria-label="Stop following"
          title="Stop following"
          className={`${SLIP} border-accent text-accent`}
        >
          following
        </button>
      )}
      <button
        type="button"
        onClick={() => bringPeersToView(camera, size, broadcastFocus, logActivity)}
        aria-label="Bring everyone to my view"
        title="Bring everyone to me"
        className={`${SLIP} border-border text-sub`}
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
        className={`${SLIP} border-border text-sub`}
      >
        Spotlight
      </button>
    </div>
  );
}

/** The four corners of a viewfinder round a box of `w` by `h`: how far each arm runs, px. */
const corners = (w: number, h: number) => {
  const x = Math.min(26, w / 3);
  const y = Math.min(26, h / 3);
  return (
    `M0 ${y}V0H${x}M${w - x} 0H${w}V${y}` + `M${w} ${h - y}V${h}H${w - x}M${x} ${h}H0V${h - y}`
  );
};

/**
 * Dimmed surround with a cutout over a world rect — fires when a peer
 * spotlights an area. Local camera stays put (so each user keeps their
 * own view) but the highlight tells them where to look: the board goes
 * one flat shade darker but for the box, which has a viewfinder's four
 * corners set round it.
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
    <svg
      aria-hidden="true"
      focusable="false"
      data-canvas-export-ignore="true"
      data-spotlight=""
      width={size.w}
      height={size.h}
      style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: BOARD_Z.spotlight }}
    >
      <path
        d={`M0 0H${size.w}V${size.h}H0ZM${sx} ${sy}V${sy + sh}H${sx + sw}V${sy}Z`}
        fillRule="evenodd"
        fill="var(--ink-shade)"
        fillOpacity={0.62}
      />
      <g transform={`translate(${sx} ${sy})`} fill="none" stroke="var(--accent)">
        <rect width={sw} height={sh} rx={4} strokeWidth={2} />
        <path
          d={corners(sw + 12, sh + 12)}
          transform="translate(-6 -6)"
          strokeWidth={5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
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
 * bottom bar (EMPTY_HINT_TOUCH_PLACE), and wraps rather than run off the
 * board.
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
      <div
        className={`w-max max-w-full px-3 py-1.5 font-mono text-xs text-accent ${PILL_CORNERS} ${BOARD_PAPER}`}
      >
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
 * Where the hint sits on a touch screen: above the bottom bar (12 + 54 =
 * 66 px), and right of the tool rail. A compact board (every
 * board under `sm`) places it over its own bottom row instead.
 */
export const EMPTY_HINT_TOUCH_PLACE =
  "pointer-coarse:bottom-[4.75rem] pointer-coarse:left-[4.5rem] pointer-coarse:right-3 pointer-coarse:translate-x-0 pointer-coarse:text-left";

/**
 * On a compact board, with no rail or zoom bars: centred over its bottom
 * row (the dock and the status slot, whose room the stage publishes as
 * --board-chrome-bottom), no wider than the row (its box,
 * --board-row-left / -right); and above a page's note there
 * (BOARD_BOTTOM_NOTE_VAR). Important: the touch and width placements above
 * set the same properties.
 */
export const EMPTY_HINT_COMPACT =
  "compact-board:!bottom-[calc(var(--board-chrome-bottom,0px)+var(--board-bottom-note,0px)+0.5rem)] compact-board:!left-[var(--board-row-left,0.5rem)] compact-board:!right-[var(--board-row-right,0.5rem)] compact-board:!translate-x-0 compact-board:!text-center";

/** The board's own paper behind the hint's words, line by line: the squares stop short of them. */
const HINT_PAPER = "box-decoration-clone rounded bg-bg px-1.5 py-0.5";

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
      className={`absolute bottom-[calc(0.75rem+var(--board-bottom-note,0px))] left-1/2 -translate-x-1/2 pointer-events-none text-xs text-sub font-mono text-center ${EMPTY_HINT_TOUCH_PLACE} ${EMPTY_HINT_COMPACT}`}
      data-canvas-export-ignore="true"
    >
      <span className={`pointer-coarse:hidden ${HINT_PAPER}`}>
        Hold <KeyCap>Space</KeyCap> + drag to pan · wheel or pinch to zoom
      </span>
      <span className={`hidden pointer-coarse:inline ${HINT_PAPER}`}>{TOUCH_NAV_HINT}</span>
    </div>
  );
}

/** One loose turn of the pen, and four short marks outside it that a fingertip can't cover. */
const HOLD_RING =
  nib(ring(28, 28, 25.4, 25, -2.2, 0.5), 3.4, 4) +
  nib("M28.2 -3.4L27.8 -10.4M59.4 28.2L66.4 27.8M27.8 59.4L28.2 66.4M-3.4 27.8L-10.4 28.2", 3, 6);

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
      className="pointer-events-none absolute -ml-7 -mt-7 h-14 w-14 motion-safe:animate-in motion-safe:zoom-in-50"
      style={{ left: props.at.x, top: props.at.y, zIndex: BOARD_Z.holdRing }}
    >
      <svg viewBox="0 0 56 56" className="h-full w-full overflow-visible" focusable="false">
        <circle cx={28} cy={28} r={25} fill="var(--accent)" fillOpacity={0.12} />
        <path d={HOLD_RING} fill="var(--accent)" />
      </svg>
    </div>
  );
}
