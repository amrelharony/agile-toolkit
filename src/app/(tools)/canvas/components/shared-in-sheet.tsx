"use client";

/**
 * What another app shared to Canvas (lib/whiteboard/shared-in), shown
 * before it goes on the board: the photos and the words, the board they
 * would go on, and Add. Any site can send a share, so nothing is added
 * without that tap, and "Not now" lets it go.
 */

import { useEffect, useMemo, useState } from "react";
import { Share2 } from "lucide-react";
import { openedByShare, takeShared, type SharedIn } from "@/lib/whiteboard/shared-in";
import { useBoardManagement } from "../hooks/use-board-management";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { sayBoardNote } from "../lib/board-note";
import { CanvasSheet } from "./canvas-sheet";

/** The most photos shown; the rest are counted. */
const SHOWN = 6;

export function SharedInSheet({ ready }: { ready: boolean }) {
  const edit = useOpenCanvasActions();
  const { board } = useBoardManagement();
  const [shared, setShared] = useState<SharedIn | null>(null);

  useEffect(() => {
    if (!ready || !openedByShare()) return;
    void takeShared().then((got) => {
      if (got) setShared(got);
      else sayBoardNote("Nothing arrived. Try sharing it again.");
    });
  }, [ready]);

  const pictures = useMemo(
    () => (shared?.photos ?? []).slice(0, SHOWN).map((f) => URL.createObjectURL(f)),
    [shared]
  );
  useEffect(() => () => pictures.forEach((url) => URL.revokeObjectURL(url)), [pictures]);

  if (!shared) return null;
  const { photos, notes } = shared;
  const more = photos.length - pictures.length;
  const add = () => {
    if (!edit) return;
    setShared(null);
    // The notes go in the middle of the view, and the photos, a moment
    // later, clear of them.
    if (notes.length > 0) edit.addStickies(notes.join("\n"));
    if (photos.length > 0) setTimeout(() => edit.importImages?.(photos), 0);
  };
  return (
    <CanvasSheet
      open
      onOpenChange={(open) => {
        if (!open) setShared(null);
      }}
      size="half"
      title={
        <>
          <Share2 className="h-4 w-4 text-accent" aria-hidden="true" />
          Shared with Canvas
        </>
      }
      closeLabel="Close, and let it go"
      data-testid="shared-in-sheet"
      bodyClassName="space-y-3 p-3"
      footer={
        <div className="flex gap-2 border-t border-border p-2">
          <button
            type="button"
            onClick={() => setShared(null)}
            className="inline-flex h-11 items-center rounded-md border border-border px-4 text-sm text-text hover:bg-surface-deep"
          >
            Not now
          </button>
          <button
            type="button"
            onClick={add}
            disabled={!edit}
            className="inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-md bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90 disabled:opacity-40"
          >
            <span className="truncate">Add to {board?.name ?? "this board"}</span>
          </button>
        </div>
      }
    >
      {pictures.length > 0 && (
        <ul
          aria-label={photos.length === 1 ? "1 photo" : `${photos.length} photos`}
          className="grid grid-cols-3 gap-2"
        >
          {pictures.map((url, i) => (
            <li key={url} className="aspect-square overflow-hidden rounded-md bg-surface-deep">
              {/* eslint-disable-next-line @next/next/no-img-element -- a file on this device, not the image optimiser's */}
              <img src={url} alt={photos[i].name} className="h-full w-full object-cover" />
            </li>
          ))}
        </ul>
      )}
      {more > 0 && <p className="text-sm text-sub">and {more} more</p>}
      {notes.length > 0 && (
        <ul
          aria-label={notes.length === 1 ? "1 note" : `${notes.length} notes`}
          className="space-y-1.5"
        >
          {notes.map((note, i) => (
            <li
              key={i}
              className="line-clamp-4 break-words rounded-md border border-border px-3 py-2 text-sm text-text"
            >
              {note}
            </li>
          ))}
        </ul>
      )}
    </CanvasSheet>
  );
}
