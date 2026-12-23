"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  Bold,
  Check,
  ExternalLink,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Strikethrough,
  Unlink,
  type LucideIcon,
} from "lucide-react";
import type { Camera } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import {
  ROVING_TOOLBAR_ATTR,
  rovingToolbarKeyDown,
  shortcutLabel,
} from "@/lib/whiteboard/keyboard";
import { closeLinkField, openLinkField, useEditSessionStore } from "../hooks/use-edit-session";
import type { ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BOARD_Z } from "../lib/layers";
import { openWebLink, typedLink } from "../lib/object-link";
import { BAR_EDGE_MARGIN, anchorScreenY, clampBarCenterX, useElementWidth } from "./property-panel";

/** The bar an editor's blur may land in without ending the edit (tiptap-inline-editor). */
export const EDIT_COMPANION_ATTR = "data-edit-companion";

const BUTTON =
  "flex h-7 w-7 shrink-0 items-center justify-center rounded transition-colors disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:w-11";
const ON = "bg-accent/20 text-accent";
const OFF = "text-text/85 hover:bg-surface-deep hover:text-text";

/** Keeps focus in the editor: a press's default would take it. */
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault();

/**
 * Over a sticky or a text box being typed in, at a desk or on a tablet:
 * bold, italic, struck through, a bulleted or numbered list and a link,
 * for what's selected or typed next, each pressed while it's on there. The
 * link's address is typed in the bar itself. A compact board has the edit
 * bar over its keyboard instead (edit-accessory-bar).
 */
export function FormatBar({
  viewportRef,
  object,
  camera,
  size,
  isCoarse,
  chromeInsets,
}: {
  viewportRef: RefObject<HTMLElement | null>;
  /** The object being typed in. */
  object: WhiteboardObject;
  camera: Camera;
  /** The board viewport's size. */
  size: { w: number; h: number };
  isCoarse: boolean;
  chromeInsets: ChromeInsets;
}) {
  const rich = useEditSessionStore((s) => s.session?.rich);
  const marks = useEditSessionStore((s) => s.marks);
  const linking = useEditSessionStore((s) => s.linkField);
  const [barRef, barWidth] = useElementWidth();
  const height = useDrawnHeight(viewportRef, object.id, object.h);
  if (!rich) return null;

  // Over its left end, which stays put as an auto-width text widens.
  const left = (object.x - camera.x) * camera.zoom;
  const { top } = anchorScreenY(
    { x: object.x, y: object.y, w: object.w, h: height },
    camera,
    size.h,
    isCoarse,
    chromeInsets.top
  );
  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label="Text formatting"
      {...{ [ROVING_TOOLBAR_ATTR]: "", [EDIT_COMPANION_ATTR]: "" }}
      data-board-bar=""
      data-canvas-export-ignore="true"
      onKeyDown={rovingToolbarKeyDown}
      // Never the board's press: that would end the edit.
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => {
        // Focus left the bar (the link's address) for neither it nor the
        // editor: the edit ends as it would have from the editor.
        const to = e.relatedTarget;
        if (
          to instanceof Element &&
          to.closest(`[${EDIT_COMPANION_ATTR}], .tiptap-canvas-editor`)
        ) {
          return;
        }
        if (e.target instanceof HTMLInputElement) rich.finish();
      }}
      className="absolute flex w-max -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border bg-surface/95 px-1.5 py-0.5 shadow-lg backdrop-blur-sm compact-board:!hidden"
      style={{
        left: clampBarCenterX(
          left + barWidth / 2,
          barWidth,
          size.w,
          BAR_EDGE_MARGIN,
          chromeInsets.left
        ),
        top,
        zIndex: BOARD_Z.propertyPanel,
      }}
    >
      {linking ? (
        <LinkField
          href={marks.link}
          onLink={(href) => {
            closeLinkField();
            rich.link(href);
          }}
          onCancel={() => {
            closeLinkField();
            rich.focus();
          }}
        />
      ) : (
        <>
          <FormatButton
            label="Bold"
            keys="Mod+b"
            icon={Bold}
            on={marks.bold}
            onPress={() => rich.toggle("bold")}
          />
          <FormatButton
            label="Italic"
            keys="Mod+i"
            icon={Italic}
            on={marks.italic}
            onPress={() => rich.toggle("italic")}
          />
          <FormatButton
            label="Strikethrough"
            keys="Mod+Shift+s"
            icon={Strikethrough}
            on={marks.strike}
            onPress={() => rich.toggle("strike")}
          />
          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-border" />
          <FormatButton
            label="Bulleted list"
            keys="Mod+Shift+8"
            icon={List}
            on={marks.list === "bullet"}
            onPress={() => rich.list("bullet")}
          />
          <FormatButton
            label="Numbered list"
            keys="Mod+Shift+7"
            icon={ListOrdered}
            on={marks.list === "numbered"}
            onPress={() => rich.list("numbered")}
          />
          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-border" />
          <FormatButton
            label="Link"
            keys="Mod+k"
            icon={LinkIcon}
            on={marks.link !== null}
            onPress={openLinkField}
          />
        </>
      )}
    </div>
  );
}

function FormatButton({
  label,
  keys,
  icon: Icon,
  on,
  onPress,
}: {
  label: string;
  /** Its shortcut, as shortcutLabel reads it. */
  keys?: string;
  icon: LucideIcon;
  /** Pressed: undefined for a button that does something once. */
  on?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={keys ? `${label} (${shortcutLabel(keys)})` : label}
      onMouseDown={keepFocus}
      onClick={onPress}
      className={cn(BUTTON, on ? ON : OFF)}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

/** The link's address, typed or pasted: Enter links, Escape goes back to the text. */
function LinkField({
  href,
  onLink,
  onCancel,
}: {
  /** The link at the caret now, or null. */
  href: string | null;
  onLink: (href: string | null) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(href ?? "");
  const [bad, setBad] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  const apply = () => {
    if (draft.trim() === "") {
      onLink(null);
      return;
    }
    const to = typedLink(draft);
    if (to) onLink(to);
    else setBad(true);
  };
  return (
    <>
      <input
        ref={inputRef}
        type="text"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        aria-label="Link address"
        aria-invalid={bad || undefined}
        placeholder="Paste or type a link"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setBad(false);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          // The field's own: the board's Escape would drop the selection.
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Enter") apply();
          else onCancel();
        }}
        className={cn(
          "h-7 w-60 min-w-0 rounded border bg-surface-deep px-2 text-sm text-text focus:outline-none pointer-coarse:h-11",
          bad ? "border-danger" : "border-border focus:border-accent"
        )}
      />
      {bad && (
        <span role="alert" className="px-1 text-xs text-danger">
          Not a web address
        </span>
      )}
      <FormatButton label="Apply link" icon={Check} onPress={apply} />
      {href !== null && (
        <>
          <FormatButton label="Open link" icon={ExternalLink} onPress={() => openWebLink(href)} />
          <FormatButton label="Remove link" icon={Unlink} onPress={() => onLink(null)} />
        </>
      )}
    </>
  );
}

/** The height the object being typed in is drawn at: a text box grows before it's saved. */
function useDrawnHeight(
  viewportRef: RefObject<HTMLElement | null>,
  id: string,
  saved: number
): number {
  const [height, setHeight] = useState(saved);
  useEffect(() => {
    const el = viewportRef.current?.querySelector<HTMLElement>(
      `[data-canvas-object-id="${CSS.escape(id)}"]`
    );
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewportRef, id]);
  return Math.max(height, saved);
}
