"use client";

/**
 * The board's frames as a list, in the order Present walks them
 * (lib/whiteboard/frame-order): the board's sections to jump to, and its
 * slides to put in order.
 *
 * - A row's picture and name go to the frame; its play button presents from
 *   there.
 * - The order: drag a row by its grip, or focus the grip and press the up or
 *   down arrow (Home and End for the ends). The row's menu moves it too,
 *   which suits a finger. Every move is one undo step, said in words.
 * - The row's menu also renames the frame and opens its speaker notes, which
 *   Present shows only to whoever asks for them.
 *
 * - A frame exports as a picture or a PDF, and all of them as one PDF.
 *
 * A viewer goes to frames, presents and exports; the order and the words
 * are the editors'.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  Download,
  Ellipsis,
  FileImage,
  FileText,
  Frame,
  GripVertical,
  NotebookPen,
  Pencil,
  Play,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { nib } from "@/lib/ink/draft";
import { FRAME_ROUND } from "@/lib/ink/drawings/options/canvas-tools";
import { SonifiedDndContext } from "@/lib/sonification/sonified-dnd-context";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
import { preloadImageExport } from "@/lib/whiteboard/export";
import { moveFrame, orderedFrames } from "@/lib/whiteboard/frame-order";
import type { ExportBoard } from "../hooks/use-board-export";
import { useBoardViewApi, useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { frameMembers } from "../lib/frame-membership";
import { useCanvasStore } from "../use-canvas-store";
import { MenuRow, useAfterMenu } from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";
import { CanvasSheet } from "./canvas-sheet";
import { FrameThumbnail } from "./frame-thumbnail";

const NOTHING: readonly WhiteboardObject[] = [];

/** A small button on a row: 32 px with a mouse, 44 px on touch. */
const ROW_BUTTON =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sub transition-colors hover:bg-surface-deep hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:h-11 pointer-coarse:w-11 data-[state=open]:bg-accent/20 data-[state=open]:text-text";

const FIELD =
  "w-full rounded-md border border-border bg-surface-deep px-2 text-sm text-text focus:border-accent focus:outline-none focus-visible:ring-1 focus-visible:ring-accent";

/** The panel's own status line says where a frame went; dnd-kit's says ids. */
const quiet = () => undefined;
const DRAG_WORDS = {
  announcements: {
    onDragStart: quiet,
    onDragOver: quiet,
    onDragEnd: quiet,
    onDragCancel: quiet,
  },
  screenReaderInstructions: {
    draggable:
      "Press the up or down arrow to move it, Home or End to move it to the top or the bottom. With a mouse or a finger, drag it.",
  },
};

const nameOf = (f: WhiteboardFrame) => f.label?.trim() || "Untitled frame";

export default function FramesPanel({
  objects,
  onExport,
  onClose,
}: {
  objects: readonly WhiteboardObject[];
  onExport: ExportBoard;
  onClose: () => void;
}) {
  const view = useBoardViewApi();
  const edit = useOpenCanvasActions();
  const setTool = useCanvasStore((s) => s.setTool);
  const setPresentationFrameIndex = useCanvasStore((s) => s.setPresentationFrameIndex);
  const frames = useMemo(() => orderedFrames(objects), [objects]);
  const members = useMemo(() => frameMembers(objects), [objects]);
  // Its PDF button and each frame's menu export pictures: the image library
  // starts loading as the panel opens, so their click doesn't wait for it.
  const exportable = frames.length > 0;
  useEffect(() => {
    if (exportable) preloadImageExport();
  }, [exportable]);
  const [open, setOpen] = useState<{ id: string; part: "name" | "notes" } | null>(null);
  const [status, setStatus] = useState("");

  // After a move renders, focus stays on the grip that made it.
  const grips = useRef(new Map<string, HTMLElement>());
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    grips.current.get(refocus.current)?.focus();
    refocus.current = null;
  });

  const move = (from: number, to: number) => {
    const f = frames[from];
    if (!edit || !f) return;
    const at = Math.max(0, Math.min(frames.length - 1, to));
    if (at === from) {
      setStatus(`${nameOf(f)} is already ${from === 0 ? "first" : "last"}.`);
      return;
    }
    edit.patchStyles(moveFrame(frames, from, at));
    refocus.current = f.id;
    setStatus(`${nameOf(f)} is now ${at + 1} of ${frames.length}.`);
  };

  const present = (index: number) => {
    onClose();
    setPresentationFrameIndex(index);
  };

  // A few pixels of travel before a drag starts, so a tap on the grip isn't a drop.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  return (
    <CanvasSheet
      open
      escapeAnywhere
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="half"
      title={
        <>
          <Frame className="h-4 w-4 text-accent" aria-hidden="true" />
          Frames
          <span className="font-mono text-xs text-sub">{frames.length}</span>
        </>
      }
      label="Frames on this board"
      closeLabel="Close frames"
      data-testid="frames-panel"
      bodyClassName="p-2"
      footer={
        frames.length > 0 ? (
          <div className="flex gap-2 p-2">
            <button
              type="button"
              onClick={() => present(0)}
              className="flex h-9 flex-1 items-center justify-center gap-2 rounded-md bg-accent text-sm font-semibold text-bg hover:bg-accent/90 pointer-coarse:h-11"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Present from the start
            </button>
            <button
              type="button"
              onClick={() => onExport("frames")}
              title="One PDF with a page for each frame, in this order"
              className="flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm text-text hover:bg-surface-deep pointer-coarse:h-11"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              PDF
            </button>
          </div>
        ) : undefined
      }
    >
      {frames.length === 0 ? (
        <div className="space-y-3 p-3 text-sm text-sub">
          <InkArt drawing={FRAME_ROUND} still rich className="h-20 w-20" />
          <p>
            No frames yet. Draw one round part of the board and it becomes a section to jump to and
            a slide to present.
          </p>
          {edit && (
            <button
              type="button"
              onClick={() => {
                onClose();
                setTool("frame");
              }}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-text hover:bg-surface-deep pointer-coarse:h-11"
            >
              <Frame className="h-4 w-4" aria-hidden="true" />
              Draw a frame
            </button>
          )}
        </div>
      ) : (
        <SonifiedDndContext
          sensors={sensors}
          accessibility={DRAG_WORDS}
          onDragEnd={({ active, over }) => {
            if (!over || over.id === active.id) return;
            const at = (id: unknown) => frames.findIndex((f) => f.id === id);
            move(at(active.id), at(over.id));
          }}
        >
          <SortableContext items={frames.map((f) => f.id)} strategy={verticalListSortingStrategy}>
            <ol aria-label="Frames, in the order they are presented" className="space-y-1">
              {frames.map((f, i) => (
                <FrameRow
                  key={f.id}
                  frame={f}
                  index={i}
                  count={frames.length}
                  members={members.get(f.id) ?? NOTHING}
                  editable={edit !== null}
                  gripRef={(el) => {
                    if (el) grips.current.set(f.id, el);
                    else grips.current.delete(f.id);
                  }}
                  open={open?.id === f.id ? open.part : null}
                  onOpen={(part) => {
                    setOpen(part ? { id: f.id, part } : null);
                    // The field goes, and focus with it, unless it went
                    // elsewhere first: back to the row.
                    if (!part) {
                      focusSoon(() =>
                        document.activeElement === document.body ? grips.current.get(f.id) : null
                      );
                    }
                  }}
                  onGo={() => view?.fitRect({ x: f.x, y: f.y, w: f.w, h: f.h }, 0.1)}
                  onPresent={() => present(i)}
                  onMove={(to) => move(i, to)}
                  onExport={(format) => onExport(format, { kind: "frame", id: f.id })}
                  onPatch={(patch) => edit?.patchStyles([{ id: f.id, patch }])}
                />
              ))}
            </ol>
          </SortableContext>
        </SonifiedDndContext>
      )}
      <p role="status" className="sr-only">
        {status}
      </p>
    </CanvasSheet>
  );
}

function FrameRow({
  frame,
  index,
  count,
  members,
  editable,
  gripRef,
  open,
  onOpen,
  onGo,
  onPresent,
  onMove,
  onExport,
  onPatch,
}: {
  frame: WhiteboardFrame;
  index: number;
  count: number;
  members: readonly WhiteboardObject[];
  editable: boolean;
  gripRef: (el: HTMLElement | null) => void;
  /** What of it is open for editing. */
  open: "name" | "notes" | null;
  onOpen: (part: "name" | "notes" | null) => void;
  onGo: () => void;
  onPresent: () => void;
  onMove: (to: number) => void;
  onExport: (format: "png" | "pdf") => void;
  onPatch: (patch: Partial<WhiteboardFrame>) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: frame.id, disabled: !editable });
  const name = nameOf(frame);
  const notes = frame.presenterNotes?.trim() ?? "";
  const held = members.length;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "rounded-[8px_6px_9px_5px/6px_9px_5px_8px] border-[1.5px] border-transparent bg-surface p-1 @container hover:border-border",
        isDragging && "relative z-10 border-accent shadow-lg hover:border-accent"
      )}
    >
      <div className="flex items-center gap-1">
        {editable && (
          <button
            type="button"
            ref={(el) => {
              setActivatorNodeRef(el);
              gripRef(el);
            }}
            {...attributes}
            {...listeners}
            aria-label={`Move ${name}, ${index + 1} of ${count}`}
            title="Drag to change the order, or press the up and down arrows"
            onKeyDown={(e) => {
              const to = {
                ArrowUp: index - 1,
                ArrowDown: index + 1,
                Home: 0,
                End: count - 1,
              }[e.key];
              if (to === undefined) return;
              e.preventDefault();
              e.stopPropagation();
              onMove(to);
            }}
            className={cn(ROW_BUTTON, "w-6 cursor-grab touch-none active:cursor-grabbing")}
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {open === "name" ? (
          <NameField
            value={frame.label ?? ""}
            onDone={(label) => {
              if (label !== null && label !== frame.label) onPatch({ label });
              onOpen(null);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={onGo}
            onDoubleClick={editable ? () => onOpen("name") : undefined}
            title={`Go to ${name}`}
            className="relative flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 text-left hover:bg-surface-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {/* In a narrow sheet the name has its room: it had none. */}
            <span className="relative shrink-0 [@container_(max-width:16.99rem)]:hidden">
              <FrameThumbnail frame={frame} members={members} className="h-10 w-16" />
              {index < count - 1 && !isDragging && open !== "notes" && <NextSlide />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-medium text-text">
                {/* On the slide's corner, where there is a slide. */}
                <InkCircle
                  seed={index}
                  className="h-[1.375rem] w-[1.375rem] font-mono [@container_(min-width:17rem)]:absolute [@container_(min-width:17rem)]:-left-1.5 [@container_(min-width:17rem)]:-top-1"
                >
                  {index + 1}
                </InkCircle>
                <span className="min-w-0 truncate">{name}</span>
              </span>
              <span className="flex items-center gap-1.5 text-xs text-sub">
                {held === 0 ? "Empty" : `${held} ${held === 1 ? "object" : "objects"}`}
                {notes && (
                  <>
                    <NotebookPen className="h-3 w-3" aria-hidden="true" />
                    <span className="sr-only">, has speaker notes</span>
                  </>
                )}
              </span>
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onPresent}
          aria-label={`Present from ${name}`}
          title="Present from here"
          className={ROW_BUTTON}
        >
          <Play className="h-4 w-4" aria-hidden="true" />
        </button>
        <RowMenu {...{ name, index, count, notes, editable, onOpen, onMove, onExport }} />
      </div>
      {open === "notes" && (
        <NotesField
          value={frame.presenterNotes ?? ""}
          name={name}
          onDone={(text) => {
            if (text !== null && text !== (frame.presenterNotes ?? "")) {
              onPatch({ presenterNotes: text });
            }
            onOpen(null);
          }}
        />
      )}
    </li>
  );
}

const DOWN = nib("M7 1Q5.8 6 6.6 12.4", 1.7, 4);
const HEAD = nib("M3.2 9.4Q5.2 11 6.6 13.4Q8.4 10.8 10.6 9.2", 1.7, 5);

/** The pen's arrow from a slide to the one after it, in the room between their rows. */
function NextSlide() {
  return (
    <svg
      viewBox="0 0 14 15"
      className="pointer-events-none absolute left-1/2 top-full z-10 mt-1 h-[15px] w-[14px] -translate-x-1/2 fill-sub"
      aria-hidden="true"
      focusable="false"
      data-next-slide=""
    >
      <path d={DOWN} />
      <path d={HEAD} />
    </svg>
  );
}

function RowMenu({
  name,
  index,
  count,
  notes,
  editable,
  onOpen,
  onMove,
  onExport,
}: {
  name: string;
  index: number;
  count: number;
  notes: string;
  editable: boolean;
  onOpen: (part: "name" | "notes") => void;
  onMove: (to: number) => void;
  onExport: (format: "png" | "pdf") => void;
}) {
  const portal = useBoardPortal();
  const { buttonRef, after, onCloseAutoFocus } = useAfterMenu();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          ref={buttonRef}
          type="button"
          aria-label={`More for ${name}`}
          title="More"
          className={ROW_BUTTON}
        >
          <Ellipsis className="h-4 w-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        container={portal ?? undefined}
        className="w-48 border-border bg-surface"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {editable && (
          <>
            <MenuRow icon={Pencil} onSelect={after(() => onOpen("name"))}>
              Rename
            </MenuRow>
            <MenuRow icon={NotebookPen} onSelect={after(() => onOpen("notes"))}>
              {notes ? "Edit speaker notes" : "Add speaker notes"}
            </MenuRow>
            <DropdownMenuSeparator />
            <MenuRow
              icon={ArrowUp}
              disabled={index === 0}
              onSelect={after(() => onMove(index - 1))}
            >
              Move up
            </MenuRow>
            <MenuRow
              icon={ArrowDown}
              disabled={index === count - 1}
              onSelect={after(() => onMove(index + 1))}
            >
              Move down
            </MenuRow>
            <DropdownMenuSeparator />
          </>
        )}
        <MenuRow icon={FileImage} onSelect={after(() => onExport("png"))}>
          Export as PNG
        </MenuRow>
        <MenuRow icon={FileText} onSelect={after(() => onExport("pdf"))}>
          Export as PDF
        </MenuRow>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Enter or leaving the field saves the name; Escape (null) keeps the old
 * one, and so does a name left as it was: someone may have changed it since.
 */
function NameField({ value, onDone }: { value: string; onDone: (name: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const opened = useRef(value);
  const done = useRef(false);
  useEffect(() => ref.current?.select(), []);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name === null || name === opened.current ? null : name.trim());
  };
  return (
    <input
      ref={ref}
      aria-label="Frame name"
      defaultValue={value}
      maxLength={200}
      onBlur={(e) => finish(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") finish(e.currentTarget.value);
        else if (e.key === "Escape") {
          e.preventDefault();
          finish(null);
        }
      }}
      className={cn(FIELD, "h-9 min-w-0 flex-1 pointer-coarse:h-11")}
    />
  );
}

/**
 * Leaving the field, or Ctrl/Cmd+Enter, saves the notes; Escape (null)
 * keeps the old ones, and so do notes left as they were.
 */
function NotesField({
  value,
  name,
  onDone,
}: {
  value: string;
  name: string;
  onDone: (notes: string | null) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const opened = useRef(value);
  const done = useRef(false);
  useEffect(() => ref.current?.focus(), []);
  const finish = (notes: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(notes === opened.current ? null : notes);
  };
  return (
    <div className="px-1 pb-1 pt-1.5">
      <textarea
        ref={ref}
        rows={4}
        aria-label={`Speaker notes for ${name}`}
        placeholder="What to say on this slide. Shown while presenting only when you ask for it."
        defaultValue={value}
        onBlur={(e) => finish(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) finish(e.currentTarget.value);
          else if (e.key === "Escape") {
            e.preventDefault();
            finish(null);
          }
        }}
        className={cn(FIELD, "resize-y py-1.5")}
      />
    </div>
  );
}
