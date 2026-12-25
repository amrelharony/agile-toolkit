"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
// NOTE: do NOT import @tiptap/extension-link here — StarterKit v3 bundles
// it. Importing separately *and* listing it in `extensions` produced a
// "Duplicate extension names found: ['link']" warning AND caused the
// editor to fail to mount silently. Even the bare import is suspicious
// (some Tiptap builds side-register on import), so we strip it entirely.
// Configure Link via `StarterKit.configure({ link: { ... } })` below.
import { sanitizeRichHtml } from "@/lib/utils/safe-html";
import { plainToRich } from "@/lib/whiteboard/paste-text";
import { isRichHtml } from "@/lib/whiteboard/plain-lines";
import { useMediaQuery } from "@/hooks/use-media-query";
import { isShortcutKey } from "@/lib/whiteboard/keyboard";
import { TOUCH_EDITOR_MIN_FONT_PX, editorFontFit, returnAddsLine } from "../lib/touch-text";
import {
  openLinkField,
  setEditMarks,
  useEditSession,
  type EditSession,
} from "../hooks/use-edit-session";
import { useDraftSource } from "../hooks/use-edit-draft";
import { isBlankText } from "../lib/fresh-edits";
import { wordsDir } from "../lib/rich-html";

/**
 * What a commit hands out. The editor's own text is markup; plain text is
 * the note as it was opened, and cleaning it as markup would take "<div>"
 * out of it and turn "&" into "&amp;".
 */
const cleaned = (raw: string) => (isRichHtml(raw) ? sanitizeRichHtml(raw) : raw);

/**
 * Rich-text inline editor for sticky / text objects. Wraps Tiptap's
 * EditorContent and matches the existing InlineEditor API
 * (initialText + onCommit) so dropping it in is a 1-line swap.
 *
 * Conversion rules:
 *   - Input `initialText` may be either plain text or HTML (it starts
 *     with a tag: isRichHtml). Tiptap reads whatever it is given as
 *     HTML, so plain text goes in escaped, a paragraph to a line
 *     (plainToRich): its line breaks stay, and so do the words of
 *     "Swap <div> for <main>".
 *
 *   - On commit we sanitize the resulting HTML (sanitizeRichHtml)
 *     before calling onCommit (plain text nobody typed in goes back
 *     as it came). The same sanitizer runs on the
 *     render path so even unsanitized realtime patches are safe to
 *     display, but doubling the check keeps locally-typed content
 *     clean before it ever broadcasts.
 *
 * Behaviour we match from the plain-text InlineEditor:
 *   - Auto-focus + select-all on mount
 *   - Enter commits, Shift+Enter inserts a newline; on a touch screen,
 *     whose keyboard has no Shift+Enter, Enter inserts a newline and Done
 *     on the edit bar, or a tap outside, commits (returnAddsLine)
 *   - In a list, Enter adds the next item, and on an empty one ends it
 *   - Mod+K links what's selected (components/format-bar)
 *   - Esc commits (no "cancel" path — discarding the user's typing
 *     without an undo affordance feels hostile)
 *   - Blur commits
 *   - 50_000 char hard cap (Tiptap doesn't natively enforce this;
 *     we count on every transaction and roll back overflows)
 *   - pointer-down + double-click stopPropagation so the canvas
 *     marquee / drag handlers don't fire while typing
 *
 * IME (composition) handling: ProseMirror, which Tiptap is built on,
 * handles `compositionstart` / `compositionend` natively and only
 * commits to the doc on `compositionend`, and passes no key that's part
 * of a composition to handleKeyDown. Ours still checks `isComposing`
 * (and the 229 keyCode some browsers send instead), so a candidate's
 * Enter or Tab never commits or chains.
 *
 * A sticky's editor (`onCommitAndNext`) chains: Tab commits and opens
 * the next sticky to the right, Shift+Tab or Mod+Enter one below (a
 * list's Tab and Shift+Tab still indent it). Esc still only commits, so
 * the keyboard is never trapped. Other editors leave Tab to the board.
 *
 * On a touch screen, text under 16 px is set at 16 px and scaled back down
 * to its own size, as InlineEditor's is (lib/touch-text's editorFontFit),
 * so iOS doesn't zoom the page in as it takes focus.
 */
export function TiptapInlineEditor({
  initialText,
  onCommit,
  label = "Edit text",
  background,
  color,
  fontSize,
  fontWeight,
  align,
  padding,
  onCommitAndNext,
  nextNeedsText = false,
  placeholder,
  growsParent = false,
}: {
  initialText: string;
  onCommit: (text: string) => void;
  /** Accessible name for the editable region (it has no visible label). */
  label?: string;
  background?: string;
  color?: string;
  fontSize?: number;
  fontWeight?: number;
  align?: "left" | "center" | "right";
  padding?: number;
  /**
   * A sticky's: commits `text` and opens the next sticky that way (Tab,
   * Shift+Tab, Mod+Enter, the edit bar's Next). True when the edit ended
   * on it; false when nothing happened (the editor stays as it is).
   */
  onCommitAndNext?: (text: string, dir: "right" | "below") => boolean;
  /**
   * A new sticky's: it has no next while it's blank (hooks/use-sticky-chain),
   * so the edit bar's Next is off until something is typed.
   */
  nextNeedsText?: boolean;
  /** Shown, faint, while there's no text. */
  placeholder?: string;
  /**
   * A text box's: its box grows with the text as it's typed, instead of
   * the text scrolling inside it until the edit ends. With a `maxWidth`,
   * wider too, as far as that (lib/text-width).
   */
  growsParent?: boolean | { maxWidth: number };
}) {
  // Track the most recent value so blur reads the latest text even
  // if a fresh keystroke arrives in the same tick as blur.
  const latestRef = useRef(initialText);
  // Whether anything was typed, for the unmount-commit gate. React Strict
  // Mode's simulated unmount happens before any user input, and skips the
  // commit, preventing the parent from clearing editingObjectId and
  // tearing the editor down for good. Not "is the text what it was": typed
  // and taken back, a draft of it may be what the board has.
  const typedRef = useRef(false);
  // The callbacks as last rendered: the editor's key handler is set once,
  // as it mounts, and a commit must never reach a stale one.
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const onCommitAndNextRef = useRef(onCommitAndNext);
  onCommitAndNextRef.current = onCommitAndNext;
  const chains = !!onCommitAndNext;
  // The raw text last handed out. Enter, Esc, Done, Tab and the like
  // commit, then the blur and the unmount that follow would commit the
  // same text again: a second write and a second undo step, and (for a
  // new note that ended empty and was removed) the note back again.
  const sentRef = useRef<string | null>(null);
  const commit = (raw: string) => {
    if (sentRef.current === raw) return;
    sentRef.current = raw;
    onCommitRef.current(cleaned(raw));
  };
  const commitAndNext = (dir: "right" | "below") => {
    const raw = latestRef.current;
    const before = sentRef.current;
    // Marked sent first: the next sticky's editor takes focus (and a
    // touch keyboard's proxy) while this runs, and this one's blur must
    // not commit again.
    sentRef.current = raw;
    const ended = onCommitAndNextRef.current?.(cleaned(raw), dir) ?? false;
    if (!ended) sentRef.current = before;
  };
  // Saved as it's typed too (hooks/use-edit-draft). The editor keeps the
  // text it opened with as its content: a saved draft comes back in as
  // `initialText`, and is what's typed here already.
  const [openedWith] = useState(initialText);
  const readDraft = useCallback(
    () => (typedRef.current ? sanitizeRichHtml(latestRef.current) : null),
    []
  );
  useDraftSource(readDraft);
  const [empty, setEmpty] = useState(() => isBlankText(initialText));
  const canNext = chains && !(nextNeedsText && empty);
  const coarse = useMediaQuery("(pointer: coarse)");
  // The placeholder, with a chain's hint where there's a Tab key to press:
  // type first, as a new sticky left blank has no next. A screen reader
  // hears it too, and how Tab and Esc work in here (Tab doesn't leave).
  const shownPlaceholder =
    placeholder && chains && !coarse ? `${placeholder}, then Tab for next` : placeholder;
  const keysHint =
    chains && !coarse
      ? "Tab adds the next sticky to the right, Shift+Tab one below. Esc finishes."
      : undefined;
  const fit = editorFontFit(fontSize ?? 14, coarse);
  // Drawn at `scale`: the box and its padding and outline that much larger.
  const s = fit.scale;
  // The board's touch input floor (TOUCH_INPUT_FONT_FLOOR) leaves text of
  // 16 px or more at its own size; under it, the floor applies.
  const ownFont = fit.fontSize >= TOUCH_EDITOR_MIN_FONT_PX;

  const editor = useEditor({
    extensions: [
      // StarterKit v3 BUNDLES @tiptap/extension-link, so registering Link
      // separately produces a "Duplicate extension names found: ['link']"
      // warning and causes the editor to fail to mount silently in some
      // builds. Configure Link inline on StarterKit instead.
      StarterKit.configure({
        // Drop horizontal rule + image — out of scope for sticky/text
        // edit and they add UX edges we don't want to support yet.
        horizontalRule: false,
        // A list at the end would drag an empty line after it.
        trailingNode: false,
        link: {
          openOnClick: false,
          autolink: true,
          protocols: ["http", "https", "mailto"],
          HTMLAttributes: {
            rel: "noopener noreferrer",
            target: "_blank",
          },
        },
      }),
    ],
    content: openedWith && !isRichHtml(openedWith) ? plainToRich(openedWith) : openedWith,
    autofocus: "end",
    editorProps: {
      attributes: {
        // Inline padding + sizing applied via wrapper style, but
        // give Tiptap a sensible class so its content sits flush.
        class: "tiptap-canvas-editor wb-rich focus:outline-none",
        // ProseMirror renders a bare contenteditable div; give it a
        // textbox role + name so screen readers announce what is being
        // edited.
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        // A touch keyboard's Return key says what it does here.
        enterkeyhint: coarse ? "enter" : "done",
        ...(ownFont ? { "data-own-font": "" } : {}),
        ...(shownPlaceholder ? { "aria-placeholder": shownPlaceholder } : {}),
        ...(keysHint ? { "aria-description": keysHint } : {}),
      },
      // Bullets, numbers and a quote's bar on the side their words start, as
      // RichContent draws them. Only drawn: the text itself says none of it.
      decorations(state) {
        const sided: Decoration[] = [];
        state.doc.descendants((node, pos) => {
          const list = ["bulletList", "orderedList"].includes(node.type.name);
          if (list || node.type.name === "blockquote") {
            const dir = wordsDir(node.textContent);
            sided.push(Decoration.node(pos, pos + node.nodeSize, { dir }));
          }
          return !list;
        });
        return DecorationSet.create(state.doc, sided);
      },
      // A space typed at a link's end ends it: what follows isn't linked.
      handleTextInput(view, from, to, text) {
        const { link } = view.state.schema.marks;
        const at = view.state.doc.resolve(from);
        if (!link || !/^\s$/.test(text) || !link.isInSet(at.marks())) return false;
        if (at.nodeAfter && link.isInSet(at.nodeAfter.marks)) return false;
        view.dispatch(
          view.state.tr
            .insertText(text, from, to)
            .removeMark(from, from + text.length, link)
            .removeStoredMark(link)
        );
        return true;
      },
      handleKeyDown(view, event) {
        // A key that's part of an IME composition is the IME's.
        if (event.isComposing || event.keyCode === 229) return false;
        // A sticky's chain: Tab to the right, Shift+Tab or Mod+Enter below.
        // Not Tab in a list, which indents it (and Shift+Tab outdents).
        if (onCommitAndNextRef.current && !event.altKey) {
          const mod = event.metaKey || event.ctrlKey;
          if (event.key === "Tab" && !mod && !inListItem(view.state.selection.$from)) {
            event.preventDefault();
            commitAndNext(event.shiftKey ? "below" : "right");
            return true;
          }
          if (event.key === "Enter" && mod && !event.shiftKey) {
            event.preventDefault();
            commitAndNext("below");
            return true;
          }
        }
        // Enter in a list adds its next item, and on an empty one ends the
        // list (Esc, or a click outside, ends the edit).
        if (event.key === "Enter" && !event.shiftKey && inListItem(view.state.selection.$from)) {
          return false;
        }
        // The site's own Mod+K (Search tools) stays out of it.
        if (isShortcutKey(event, "k") && (event.metaKey || event.ctrlKey) && !coarse) {
          event.preventDefault();
          event.stopPropagation();
          openLinkField();
          return true;
        }
        // Enter commits unless Shift is held (Tiptap default: Enter
        // adds a new paragraph). We pre-empt and commit so the
        // canvas convention ("Enter = done") wins, but for a touch
        // screen's Return, which has no Shift to go with it.
        if (event.key === "Enter" && !event.shiftKey && !returnAddsLine(true)) {
          event.preventDefault();
          commit(latestRef.current);
          return true;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          commit(latestRef.current);
          return true;
        }
        return false;
      },
    },
    // What's on at the selection, for the bars' pressed buttons.
    onTransaction({ editor: ed }) {
      const href: unknown = ed.getAttributes("link").href;
      setEditMarks({
        bold: ed.isActive("bold"),
        italic: ed.isActive("italic"),
        strike: ed.isActive("strike"),
        list: ed.isActive("bulletList") ? "bullet" : ed.isActive("orderedList") ? "numbered" : null,
        link: typeof href === "string" && ed.isActive("link") ? href : null,
      });
    },
    onUpdate({ editor: ed }) {
      // 50k char cap. Tiptap doesn't expose maxLength; check on every
      // update and trim by walking back to the last 50k chars of
      // sanitized HTML. Cheap to skip when under the cap.
      const html = ed.getHTML();
      typedRef.current = true;
      if (html.length > 50_000) {
        latestRef.current = html.slice(0, 50_000);
      } else {
        latestRef.current = html;
      }
      // Blank by the test a chain's refusal uses (isBlankText), not Tiptap's
      // isEmpty, for which a typed space is text: Next stays off, and the
      // placeholder up, for exactly as long as Next would do nothing.
      setEmpty(isBlankText(latestRef.current));
    },
    immediatelyRender: false, // SSR-safe; the editor mounts in useEffect
  });

  // The edit bar's and the format bar's buttons (components/
  // edit-accessory-bar, format-bar): each works at the selection, the
  // editor keeping focus.
  // A sticky's Next, below it (the phone's Tab), while it has a next.
  const session = useMemo<EditSession | null>(
    () =>
      editor
        ? {
            rich: {
              toggle: (mark) => {
                editor.chain().focus().toggleMark(mark).run();
              },
              list: (kind) => {
                // The whole text selected, as it opens: from its first letter
                // to its last, or there's no line for a list to take.
                const chain = editor
                  .chain()
                  .focus()
                  .command(({ tr, commands }) => {
                    const { $from, from, to } = tr.selection;
                    return $from.depth > 0 || commands.setTextSelection({ from, to });
                  });
                (kind === "bullet" ? chain.toggleBulletList() : chain.toggleOrderedList()).run();
              },
              link: (href) => {
                const chain = editor.chain().focus();
                if (href === null) chain.extendMarkRange("link").unsetLink().run();
                else if (editor.state.selection.empty && !editor.isActive("link")) {
                  // Nothing selected: the address itself, linked, then a space to type on from.
                  chain
                    .insertContent([
                      {
                        type: "text",
                        text: href.replace(/^mailto:/, ""),
                        marks: [{ type: "link", attrs: { href } }],
                      },
                      { type: "text", text: " " },
                    ])
                    .run();
                } else {
                  // The caret after it: the next letter would replace a selection.
                  chain
                    .extendMarkRange("link")
                    .setLink({ href })
                    .command(({ tr, commands }) => commands.setTextSelection(tr.selection.to))
                    .run();
                }
              },
              focus: () => {
                editor.commands.focus();
              },
              finish: () => commit(latestRef.current),
            },
            ...(canNext ? { next: () => commitAndNext("below") } : {}),
          }
        : null,
    // commit and commitAndNext read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, canNext]
  );
  useEditSession(session);

  // The text's size as drawn, followed as it's typed (growsParent).
  const contentRef = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState({ w: 0, h: 0 });
  const maxWidth = typeof growsParent === "object" ? growsParent.maxWidth : undefined;
  useEffect(() => {
    const el = contentRef.current;
    if (!growsParent || !editor || !el || typeof ResizeObserver === "undefined") return;
    const pad = 2 * (padding ?? 10);
    // offsetHeight is before the editor's own scale. The caret after the
    // last letter needs its pixel of the width.
    const read = () =>
      setContent({ w: el.offsetWidth * s + pad + 2, h: el.offsetHeight * s + pad });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [growsParent, editor, padding, s]);

  // Auto-select on mount. Tiptap's autofocus: "end" gives us focus
  // but doesn't select existing content. Mirror the textarea behaviour
  // where placeholder text ("Sticky note") gets replaced by the
  // first keystroke. Not under a finger, where there are words: a phone's
  // first letter would wipe the note it was meant to add to, so the caret
  // goes to their end.
  useEffect(() => {
    if (!editor) return;
    // Defer one tick so the editor has mounted its DOM.
    const t = window.setTimeout(() => {
      if (coarse && !isBlankText(openedWith)) editor.chain().focus("end").run();
      else editor.chain().focus().selectAll().run();
    }, 0);
    return () => window.clearTimeout(t);
    // As it opens only: not again if a mouse is plugged in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // Final commit on unmount, gated on "the user actually changed the
  // content". Without the gate, React Strict Mode's simulated
  // mount→unmount→remount cycle fires this cleanup immediately on
  // first mount, calling onCommit with the unchanged initial value.
  // The parent's commit handler then calls setEditingObjectId(null),
  // and by the time the strict-mode re-mount happens `editing` is
  // already false — so the editor never appears to the user in dev.
  // typedRef tells both apart:
  //   - Strict-mode dry-run unmount (no input → skip)
  //   - Real unmount with edits (commit normally)
  useEffect(() => {
    return () => {
      if (!typedRef.current) return;
      commit(latestRef.current);
    };
    // commit reads refs only: unmount-only semantics here, not "commit
    // whenever the callback changes".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sanitize on the way out so downstream consumers (workspace
  // store, realtime broadcast) never see unsafe HTML. The render path
  // re-sanitizes defensively, but the realtime broadcast layer would
  // otherwise send raw HTML to peers. Every commit path (Enter,
  // Escape, blur, unmount, a chain's) goes through `commit` or
  // `commitAndNext` above, which sanitize.

  const box = (
    <div
      // Event isolation + blur-commit wrapper; the contenteditable inside
      // is the control.
      role="presentation"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      // A press on the note round its text (under it, most often) is still
      // in it: focus would go to the board and end the edit. Under the text,
      // it puts the caret at the end.
      onMouseDown={(e) => {
        const text = contentRef.current;
        if (!text || (e.target instanceof Node && text.contains(e.target))) return;
        e.preventDefault();
        if (e.clientY > text.getBoundingClientRect().bottom) editor?.commands.focus("end");
      }}
      onBlur={(e) => {
        // Into the format bar, for a link's address: the edit goes on.
        const to = e.relatedTarget;
        if (to instanceof Element && to.closest("[data-edit-companion]")) return;
        commit(latestRef.current);
      }}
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
          : { inset: 0 }),
        background: background ?? "transparent",
        color: color ?? "inherit",
        border: "none",
        outline: `${2 / s}px solid var(--accent)`,
        outlineOffset: -1 / s,
        borderRadius: 6 / s,
        padding: (padding ?? 10) / s,
        boxSizing: "border-box",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
        fontSize: fit.fontSize,
        fontWeight: fontWeight ?? 400,
        textAlign: align ?? "start",
        // One that widens has nothing to scroll: a bar would flash up in the
        // frame between a letter and the box's new width.
        overflow: maxWidth === undefined ? "auto" : "visible",
        cursor: "text",
      }}
    >
      {shownPlaceholder && empty && (
        <span
          aria-hidden="true"
          data-editor-placeholder=""
          style={{
            position: "absolute",
            top: (padding ?? 10) / s,
            left: (padding ?? 10) / s,
            right: (padding ?? 10) / s,
            // Faint, but it's an instruction: the ink at this strength
            // still reads at 4.5:1 on every sticky colour.
            opacity: 0.65,
            pointerEvents: "none",
          }}
        >
          {shownPlaceholder}
        </span>
      )}
      <EditorContent
        editor={editor}
        innerRef={contentRef}
        style={
          maxWidth === undefined ? undefined : { width: "max-content", maxWidth: maxWidth / s }
        }
      />
    </div>
  );
  if (!growsParent) return box;
  return (
    <>
      {/* The editor lies over its parent; this takes the text's height (and
          its width, where it widens) in it, so the parent grows to hold it. */}
      <div
        aria-hidden="true"
        style={{
          height: content.h,
          ...(maxWidth === undefined ? {} : { width: content.w }),
          pointerEvents: "none",
        }}
      />
      {box}
    </>
  );
}

/** Whether a position sits in a list's item (where Tab indents). */
function inListItem($pos: { depth: number; node: (depth: number) => { type: { name: string } } }) {
  for (let d = $pos.depth; d > 0; d--) {
    if ($pos.node(d).type.name === "listItem") return true;
  }
  return false;
}
