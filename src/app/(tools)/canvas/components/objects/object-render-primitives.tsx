"use client";

/**
 * Shared leaf components used by the object-renderer's per-type render branches:
 *
 *  - RichContent  — sanitized read-only rich-text (dangerouslySetInnerHTML).
 *  - InlineEditor — the textarea overlay for sticky / text / shape edit modes.
 *  - LockBadge    — the corner lock indicator on locked objects.
 *  - FramePresenterNotesAffordance — the speaker-notes pill on selected frames.
 *
 * Extracted from object-renderer.tsx so each per-type object component
 * (sticky/shape/frame/…) can import them directly.
 */

import React, {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { StickyNote } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { useDraftSource } from "../../hooks/use-edit-draft";
import { TOUCH_EDITOR_MIN_FONT_PX, editorFontFit, returnAddsLine } from "../../lib/touch-text";
import { cn } from "@/lib/utils";
import { CANVAS_BOARD_ATTR, modKeyName } from "@/lib/whiteboard/keyboard";
import { cleanRichHtml, wordsDir } from "../../lib/rich-html";
import { isMacContextClick } from "../../lib/secondary-click";
import { PAPER_TAG, SHEET_SHADOW } from "./drawn-parts";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Render a rich-text content string for read-only display. Sanitizes
 * defensively — even if the local editor produced clean HTML, peer
 * patches over realtime might carry unsanitized strings, and this is
 * the only barrier between them and `dangerouslySetInnerHTML`.
 *
 * Returns an empty fragment when the HTML is effectively empty so
 * the caller can fall back to placeholder text.
 *
 * Memoised, and the sanitised string is cached per source string
 * (lib/rich-html): DOMPurify ran twice on every render of every note.
 */
export const RichContent = memo(function RichContent({
  html,
  className,
  style,
}: {
  html: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const clean = cleanRichHtml(html);
  const ref = useRef<HTMLDivElement | null>(null);
  // A list's bullets and a quote's bar go on the side its own words start
  // (an Arabic one's, the right): only an element's direction moves them.
  // All of a list goes by its first words, a list within it too.
  useIsomorphicLayoutEffect(() => {
    const root = ref.current;
    root?.querySelectorAll<HTMLElement>("ul, ol, blockquote").forEach((el) => {
      const list = el.parentElement?.closest("ul, ol");
      if (!list || !root.contains(list)) el.dir = wordsDir(el.textContent ?? "");
    });
  }, [clean]);
  if (!clean) return null;
  return (
    // The links' own presses: the keyboard's way to one is the menu's Open
    // link (lib/object-link).
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={ref}
      className={cn("wb-rich", className)}
      style={style}
      onPointerDown={linkPress}
      onPointerOver={linkHint}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
});

const linkAt = (e: React.PointerEvent) =>
  e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;

/**
 * Ctrl+click (⌘ on a Mac) opens a link in a note. A plain press selects or
 * drags the note, as anywhere else on it, and never opens anything.
 */
function linkPress(e: React.PointerEvent) {
  if (e.button !== 0 || !(e.metaKey || e.ctrlKey) || isMacContextClick(e)) return;
  // Kept from the board, which would capture the pointer and its click.
  if (linkAt(e)) e.stopPropagation();
}

/** Says so, over the link. */
function linkHint(e: React.PointerEvent) {
  const link = linkAt(e);
  if (link && !link.title) link.title = `${modKeyName()}+click to open ${link.href}`;
}

/**
 * Inline textarea overlay used by sticky / text / shape edit modes. Auto-
 * focuses on mount and selects the existing content so a quick type
 * replaces it (matches Miro / Figma UX).
 *
 * On a touch screen, text under 16 px is set at 16 px and scaled back down
 * to its own size (lib/touch-text's editorFontFit): iOS reads the field's
 * computed size, and doesn't zoom the page in, while what shows is the
 * object's text as it was.
 *
 * Return finishes the edit, and Shift+Return adds a line; text that runs
 * to several lines (`multiline`, a shape's) takes Return as a new line on
 * a touch screen instead, whose keyboard has no Shift+Return to reach
 * (lib/touch-text's returnAddsLine). A title is one line everywhere.
 */
export function InlineEditor({
  initialText,
  onCommit,
  label = "Edit text",
  multiline = false,
  background,
  color,
  fontSize,
  fontWeight,
  align,
  padding,
  middle = false,
  maxLength = 50_000,
  onCommitAndNext,
}: {
  initialText: string;
  onCommit: (text: string) => void;
  /**
   * A shape's: commits `text` and opens a connected shape that way (Tab to
   * the right, Shift+Tab or Mod+Enter below). False when nothing happened
   * (the editor stays as it is).
   */
  onCommitAndNext?: (text: string, dir: "right" | "below") => boolean;
  /** Accessible name — the overlay has no visible label. */
  label?: string;
  /** Text of several lines (a shape's), not a title: see above. */
  multiline?: boolean;
  background?: string;
  color?: string;
  fontSize?: number;
  fontWeight?: number;
  align?: "left" | "center" | "right";
  padding?: number;
  /**
   * Its text stands in the middle of the box, as a shape's does when it
   * isn't edited: it would jump to the top as the editor opens.
   */
  middle?: boolean;
  /** The validator's cap for the field it saves to: a note's text unless a shorter field says. */
  maxLength?: number;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  // Track the committed value via ref so blur can read the latest text
  // even if a fresh keystroke arrives in the same tick as blur.
  const valueRef = useRef(initialText);
  const endedRef = useRef(false);
  // Saved as it's typed too (hooks/use-edit-draft).
  const typedRef = useRef(false);
  useDraftSource(useCallback(() => (typedRef.current ? valueRef.current : null), []));
  const coarse = useMediaQuery("(pointer: coarse)");
  const fit = editorFontFit(fontSize ?? 14, coarse);
  // Drawn at `scale`, so the box, its padding and its outline are that
  // much larger to land where the unscaled ones would.
  const s = fit.scale;
  const pad = (padding ?? 10) / s;
  // A textarea always starts at its top, so its top padding takes up half
  // of what its lines leave.
  const centre = useCallback(() => {
    const ta = ref.current;
    if (!ta || !middle) return;
    const { height } = ta.style;
    ta.style.paddingTop = `${pad}px`;
    ta.style.height = "0px";
    const lines = ta.scrollHeight;
    ta.style.height = height;
    ta.style.paddingTop = `${pad + Math.max(0, (ta.clientHeight - lines) / 2)}px`;
  }, [middle, pad]);
  useIsomorphicLayoutEffect(centre);
  useEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.focus();
    // Select all so the next keystroke replaces placeholder content
    // ("Sticky note" / "Text"). Empty existing content is a no-op. Not a
    // shape's words under a finger: its first letter would wipe them.
    ta.setSelectionRange(multiline && coarse ? ta.value.length : 0, ta.value.length);
    // As it opens only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <textarea
      dir="auto"
      ref={ref}
      aria-label={label}
      aria-description={
        onCommitAndNext && !coarse
          ? "Tab adds a connected shape to the right, Shift+Tab one below. Esc finishes."
          : undefined
      }
      // A touch keyboard's Return key says what it does here.
      enterKeyHint={multiline && coarse ? "enter" : "done"}
      // R10: maxLength matches the validator cap so a 10MB paste can't
      // sneak past inline edit, only to be silently rejected by
      // isValidObject on the next persist round-trip (losing the
      // user's note entirely). A widget's title field caps shorter
      // (MAX_TITLE_LEN): a peer's validator refuses the whole patch.
      maxLength={maxLength}
      defaultValue={initialText}
      // R8: skip writing the ref while an IME composition is in flight.
      // Android Chrome / iOS Safari fire `onChange` with INTERMEDIATE
      // composed glyph state (half-typed Hangul/Pinyin/Japanese chars).
      // Persisting mid-composition causes Backspace to delete the
      // wrong glyph and the IME to drop the candidate menu.
      onChange={(e) => {
        centre();
        const native = e.nativeEvent as InputEvent;
        if (native && native.isComposing) return;
        valueRef.current = e.target.value;
        typedRef.current = true;
      }}
      onCompositionEnd={(e) => {
        valueRef.current = (e.target as HTMLTextAreaElement).value;
        typedRef.current = true;
      }}
      onBlur={() => {
        if (!endedRef.current) onCommit(valueRef.current);
      }}
      onKeyDown={(e) => {
        // R8: skip Enter-commits during IME composition — Enter is
        // supposed to CONFIRM the composed candidate, not submit.
        // `isComposing` works modern; `keyCode === 229` is the older
        // Safari/Edge signal.
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        // Enter (without Shift) commits; Shift+Enter inserts a newline,
        // as Enter does in multi-line text on a touch screen.
        // Esc also commits — discarding what the user typed feels
        // hostile and there's no undo from inside the textarea.
        const mod = e.metaKey || e.ctrlKey;
        const next =
          e.altKey || !onCommitAndNext
            ? null
            : e.key === "Tab" && !mod
              ? e.shiftKey
                ? "below"
                : "right"
              : e.key === "Enter" && mod && !e.shiftKey
                ? "below"
                : null;
        if (next) {
          e.preventDefault();
          // Its own blur, as the next one's editor takes focus, commits nothing more.
          endedRef.current = true;
          endedRef.current = onCommitAndNext?.(valueRef.current, next) ?? false;
        } else if (e.key === "Enter" && !e.shiftKey && !returnAddsLine(multiline)) {
          e.preventDefault();
          onCommit(valueRef.current);
        } else if (e.key === "Escape") {
          e.preventDefault();
          onCommit(valueRef.current);
        }
        // Stop bubble so canvas-level shortcuts (V, N, R, …) don't fire
        // while the user is typing letters that happen to be tool keys.
        e.stopPropagation();
      }}
      // Block pointer-down bubbling so clicking inside the textarea
      // doesn't kick off a canvas marquee or restart the drag handler
      // on the underlying div.
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      // Text at 16px or more can't trigger iOS focus zoom, so it opts out of
      // the touch-screen 16px guard in globals.css and keeps its own size
      // (a large shape's 60px label). Smaller text stays guarded, except
      // on a touch screen, where it's set at 16px itself (see above).
      data-own-font={
        (fontSize !== undefined && fontSize >= TOUCH_EDITOR_MIN_FONT_PX) || s < 1 ? "" : undefined
      }
      // The textarea fills the parent. `resize: none` so users don't
      // accidentally resize the textarea separately from the object's
      // resize handles.
      style={{
        position: "absolute",
        ...(s < 1
          ? {
              left: 0,
              top: 0,
              width: `${100 / s}%`,
              height: `${100 / s}%`,
              transform: `scale(${s})`,
              transformOrigin: "0 0",
            }
          : { inset: 0, width: "100%", height: "100%" }),
        background: background ?? "transparent",
        color: color ?? "inherit",
        border: "none",
        outline: `${2 / s}px solid var(--accent)`,
        outlineOffset: -1 / s,
        borderRadius: 6 / s,
        padding: pad,
        ...(middle ? { lineHeight: 1.2 } : {}),
        boxSizing: "border-box",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
        fontSize: fit.fontSize,
        fontWeight: fontWeight ?? 400,
        textAlign: align ?? "start",
        whiteSpace: "pre-wrap",
        wordWrap: "break-word",
        resize: "none",
        cursor: "text",
      }}
    />
  );
}

/** A brass padlock, for a tag 16 px square. */
function Padlock() {
  return (
    <svg
      viewBox="0 0 13.5 13.5"
      style={{ display: "block", width: "100%", height: "100%" }}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3.2 6.3L10.4 6.1L10.2 11L3.5 11.1Z" fill="var(--pigment-warning)" />
      <path
        d="M4.8 6V4.4Q4.9 2.4 6.8 2.4Q8.7 2.4 8.8 4.4V6M3.2 6.3L10.4 6.1L10.2 11L3.5 11.1Z"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Tiny lock badge in the top-right corner of locked objects. Without
 * this users have no signal that an object is locked except for the
 * "move" cursor mysteriously failing.
 */
export function LockBadge({ z }: { z: number }) {
  return (
    <div
      // role="img" so the name is exposed — aria-label on a bare div is
      // ignored by assistive tech.
      role="img"
      aria-label="Locked"
      style={{
        ...PAPER_TAG,
        position: "absolute",
        top: 4,
        right: 4,
        width: 16,
        height: 16,
        boxSizing: "border-box",
        zIndex: z + 1,
        pointerEvents: "none",
      }}
    >
      <Padlock />
    </div>
  );
}

/**
 * Small "Notes" pill anchored to a selected frame's bottom-right
 * corner. Click expands an inline textarea where the user can edit
 * presenter notes; Enter / blur commits to `frame.presenterNotes`.
 *
 * The popover sits OUTSIDE the frame border (bottom-right offset by
 * 4-6 px) so it doesn't visually clip frame content. pointerEvents
 * stop bubbling so clicking the pill doesn't trigger a frame drag.
 *
 * Visibility: a small dot indicator on the pill turns cyan when
 * notes are present, helping users see at a glance which frames
 * have speaker notes attached.
 */
export function FramePresenterNotesAffordance({
  notes,
  onCommit,
}: {
  notes: string;
  onCommit: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  // Notes changed from upstream (peer edit, undo) show, but not over words being typed.
  const [draft, setDraft] = useTypedDraft(notes);
  const fieldId = useId();
  // A press on the board deselects the frame, and the field goes with this
  // pill before any blur: what was typed is saved as it does.
  const unsavedRef = useRef<(() => void) | null>(null);
  unsavedRef.current = open && draft !== notes ? () => onCommit(draft) : null;
  useEffect(() => () => unsavedRef.current?.(), []);
  const save = () => {
    unsavedRef.current?.();
    unsavedRef.current = null;
    setOpen(false);
  };
  const pillRef = useRef<HTMLButtonElement | null>(null);
  // The pill goes with the selection (Esc once more, Delete): the board gets
  // the focus it had, or its keys would do nothing.
  useIsomorphicLayoutEffect(() => {
    const pill = pillRef.current;
    return () => {
      if (!pill || document.activeElement !== pill) return;
      document.querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)?.focus({ preventScroll: true });
    };
  }, []);
  /** Esc, or the pill pressed again: focus goes back to the pill, on the board. */
  const close = () => {
    save();
    pillRef.current?.focus();
  };
  const hasNotes = notes.trim().length > 0;
  return (
    <>
      <button
        ref={pillRef}
        type="button"
        aria-label={hasNotes ? "Edit speaker notes" : "Add speaker notes"}
        title={hasNotes ? "Edit speaker notes" : "Add speaker notes"}
        onPointerDown={(e) => e.stopPropagation()}
        // Pressed to close: the field's blur would close it first, and the
        // click open it again.
        onMouseDown={(e) => {
          if (open) e.preventDefault();
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (open) close();
          else setOpen(true);
        }}
        style={{
          position: "absolute",
          bottom: 6,
          right: 6,
          ...PAPER_TAG,
          height: 22,
          padding: "0 7px",
          border: `1.25px solid ${hasNotes ? "var(--accent)" : "var(--border)"}`,
          color: hasNotes ? "var(--accent)" : "var(--sub)",
          fontSize: 12,
          fontWeight: 600,
          lineHeight: 1,
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          cursor: "pointer",
          zIndex: 2,
        }}
      >
        <StickyNote width={11} height={11} aria-hidden="true" />
        Notes
      </button>
      {open && (
        <div
          // Event isolation only (keeps the frame from dragging); the
          // labelled textarea inside is the control.
          role="presentation"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            bottom: 32,
            right: 6,
            width: 280,
            maxHeight: 200,
            zIndex: 3,
            background: "var(--card)",
            border: "1.5px solid var(--accent)",
            borderRadius: "9px 6px 10px 7px / 7px 10px 6px 9px",
            padding: 8,
            boxShadow: SHEET_SHADOW,
          }}
        >
          <label
            htmlFor={`${fieldId}-notes`}
            style={{
              display: "block",
              fontSize: 12,
              fontWeight: 600,
              lineHeight: "16px",
              color: "var(--text)",
              marginBottom: 4,
            }}
          >
            Speaker notes
          </label>
          <textarea
            id={`${fieldId}-notes`}
            dir="auto"
            aria-describedby={`${fieldId}-hint`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") {
                e.preventDefault();
                close();
              }
            }}
            autoFocus
            maxLength={4000}
            placeholder="What to say when this slide is up…"
            style={{
              display: "block",
              width: "100%",
              height: 120,
              boxSizing: "border-box",
              background: "var(--bg)",
              border: "1px solid var(--input)",
              borderRadius: 4,
              color: "var(--text)",
              fontFamily: "ui-sans-serif, system-ui, sans-serif",
              fontSize: 12,
              padding: 6,
              resize: "none",
              outline: "none",
              lineHeight: 1.4,
            }}
          />
          <div
            id={`${fieldId}-hint`}
            style={{
              fontSize: 12,
              lineHeight: "16px",
              color: "var(--sub)",
              marginTop: 4,
            }}
          >
            Esc / click-out to save · shown in presentation mode
          </div>
        </div>
      )}
    </>
  );
}
