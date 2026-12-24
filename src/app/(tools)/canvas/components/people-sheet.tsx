"use client";

import { Eye, EyeOff, Focus, Star, StarOff, Users } from "lucide-react";
import { firstChars } from "@/lib/utils/first-chars";
import { useOpenBoardPresence } from "../hooks/use-board-presence";
import {
  setCoFacilitator,
  useBoardOwnerId,
  useFacilitatorIds,
  useIsBoardOwner,
} from "../hooks/use-board-session";
import { facilitatorRole } from "./canvas-overlays";
import { CanvasSheet } from "./canvas-sheet";

/**
 * A compact board's People sheet, from the top bar's presence stack: who
 * else is on the board, each with Follow (their view becomes yours, until
 * you stop), and Bring everyone here and Spotlight for the lot. The
 * presence chips' controls, at 44 px (they hide on a compact board). The
 * board's facilitators carry a star; the owner makes or removes a
 * co-facilitator from their row (the board session), with words on the
 * button (a finger never sees a title). On a narrow phone a row's
 * buttons go under its name rather than squeeze it out.
 */
export function PeopleSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const presence = useOpenBoardPresence();
  const peers = presence?.snapshot.peers ?? [];
  const following = presence?.snapshot.followUserId ?? null;
  const owner = useIsBoardOwner();
  const ownerId = useBoardOwnerId();
  const facilitators = useFacilitatorIds();
  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="half"
      title={
        <>
          <Users className="w-4 h-4 text-accent" aria-hidden="true" />
          People
          <span className="text-xs font-mono text-sub">{peers.length}</span>
        </>
      }
      label="People on this board"
      closeLabel="Close people"
      data-testid="people-sheet"
      bodyClassName="p-2"
      footer={
        presence && peers.length > 0 ? (
          <div className="grid grid-cols-2 gap-2 p-2">
            <button
              type="button"
              onClick={() => {
                presence.actions.bringAllHere();
                onClose();
              }}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border text-sm text-text hover:bg-surface-deep"
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              Bring everyone here
            </button>
            <button
              type="button"
              onClick={() => {
                presence.actions.spotlight();
                onClose();
              }}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border text-sm text-text hover:bg-surface-deep"
            >
              <Focus className="w-4 h-4" aria-hidden="true" />
              Spotlight
            </button>
          </div>
        ) : undefined
      }
    >
      {peers.length === 0 ? (
        <p className="px-3 py-4 text-sm text-sub">Nobody else is on this board right now.</p>
      ) : (
        <ul className="space-y-1" aria-label="On this board">
          {peers.map((p) => {
            const on = following === p.id;
            const role = facilitatorRole(p, ownerId, facilitators);
            const coFacilitator = role === "co-facilitator";
            return (
              <li key={p.id} className="flex min-h-11 flex-wrap items-center gap-x-3 px-2">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-bg"
                  style={{ background: p.color }}
                >
                  {firstChars(p.name).toUpperCase()}
                </span>
                <span className="flex min-w-[5rem] flex-1 items-center gap-1.5 text-sm text-text">
                  <span className="truncate">{p.name}</span>
                  {role && (
                    <span
                      role="img"
                      aria-label={role}
                      title={role}
                      className="shrink-0 text-accent"
                    >
                      ★
                    </span>
                  )}
                </span>
                <span className="ml-auto flex shrink-0 items-center">
                  {/* The owner's own other screen is the board's facilitator
                    already. Its words are in its name (WCAG 2.5.3). */}
                  {owner && role !== "facilitator" && (
                    <button
                      type="button"
                      aria-label={
                        coFacilitator
                          ? `Remove co-facilitator: ${p.name}`
                          : `Make co-facilitator: ${p.name}`
                      }
                      onClick={() => setCoFacilitator(p.roomId ?? p.id, !coFacilitator)}
                      className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium ${
                        coFacilitator
                          ? "text-accent hover:bg-accent/10"
                          : "text-sub hover:bg-surface-deep hover:text-text"
                      }`}
                    >
                      {coFacilitator ? (
                        <StarOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Star className="w-4 h-4" aria-hidden="true" />
                      )}
                      {coFacilitator ? "Remove" : "Make co-facilitator"}
                    </button>
                  )}
                  {/* An action button, named for what it does next (its
                    visible Follow or Stop is in the name), like the
                    presence chips': no aria-pressed, which would say
                    "Stop following Sam, pressed". */}
                  <button
                    type="button"
                    aria-label={on ? `Stop following ${p.name}` : `Follow ${p.name}`}
                    onClick={() => {
                      presence?.actions.follow(on ? null : p.id);
                      if (!on) onClose();
                    }}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
                      on
                        ? "bg-accent/10 text-accent"
                        : "text-sub hover:bg-surface-deep hover:text-text"
                    }`}
                  >
                    {on ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                    {on ? "Stop" : "Follow"}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </CanvasSheet>
  );
}
