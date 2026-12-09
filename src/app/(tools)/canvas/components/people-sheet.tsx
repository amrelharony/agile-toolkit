"use client";

import { Eye, EyeOff, Focus, Users } from "lucide-react";
import { useOpenBoardPresence } from "../hooks/use-board-presence";
import { CanvasSheet } from "./canvas-sheet";

/**
 * A compact board's People sheet, from the top bar's presence stack: who
 * else is on the board, each with Follow (their view becomes yours, until
 * you stop), and Bring everyone here and Spotlight for the lot. The
 * presence chips' controls, at 44 px (they hide on a compact board).
 */
export function PeopleSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const presence = useOpenBoardPresence();
  const peers = presence?.snapshot.peers ?? [];
  const following = presence?.snapshot.followUserId ?? null;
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
            return (
              <li key={p.id} className="flex min-h-11 items-center gap-3 px-2">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-bg"
                  style={{ background: p.color }}
                >
                  {p.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-text">{p.name}</span>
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
              </li>
            );
          })}
        </ul>
      )}
    </CanvasSheet>
  );
}
