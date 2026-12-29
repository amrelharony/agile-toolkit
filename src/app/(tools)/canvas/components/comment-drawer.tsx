"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Send, CheckCircle2 } from "lucide-react";
import { Balloon } from "@/components/ink/balloon";
import { PersonBadge } from "@/components/ink/person-badge";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCommentThread } from "@/lib/stores/workspace-types";
import { emitSignal } from "@/lib/signals/signal-bus";
import { wbId } from "@/lib/whiteboard/clipboard";
import { shortcutLabel } from "@/lib/whiteboard/keyboard";
import { setThreadResolved } from "../lib/comment-list";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { readCommentDraft, writeCommentDraft } from "../lib/comment-drafts";
import { useCanvasAuthor } from "../lib/canvas-author";
import { BAR_CORNERS, BOARD_PAPER } from "./bar-parts";
import { BoardPersonBadge } from "./board-person-badge";
import { CanvasSheet } from "./canvas-sheet";

/**
 * @mention character class. Uses Unicode property escapes (`\p{L}` =
 * any letter, `\p{N}` = any number) so non-ASCII first names — Müller,
 * 张, José, Ülkü — match the autocomplete and the parser. The previous
 * `[A-Za-z0-9_-]` class silently excluded every international team
 * member whose name didn't transliterate to ASCII.
 *
 * We construct via `new RegExp(..., "u")` rather than a literal `/.../u`
 * because the project's `tsc` target is the implicit default (ES3),
 * which rejects the literal `u` flag (TS1501). The runtime is modern
 * (Next.js / browsers), so the regex still evaluates correctly.
 */
const MENTION_TOKEN_RE = new RegExp("@([\\p{L}\\p{N}_-]{1,40})", "gu");
// {1,40} not {0,40} — a bare `@` with no characters after it would
// otherwise match an empty group and flood the suggestion dropdown
// with every workspace member every time the user types `@`. Requiring
// at least one character makes the suggestions narrow as the user types.
const MENTION_TRAILING_RE = new RegExp("(?:^|\\s)@([\\p{L}\\p{N}_-]{1,40})$", "u");
const MENTION_SPLIT_RE = new RegExp("(.*?)@([\\p{L}\\p{N}_-]*)$", "u");

/**
 * Resolve @mentions in a comment body against the workspace's
 * teamMembers. Returns the unique list of TeamMember ids whose
 * display name matches a `@token`. Tokens are case-insensitive and
 * match against the first word of each member's name (e.g.
 * `@alex` resolves to "Alex Smith").
 */
function resolveMentions(text: string, members: { id: string; name: string }[]): string[] {
  const tokens = Array.from(text.matchAll(MENTION_TOKEN_RE)).map((m) => m[1].toLowerCase());
  if (tokens.length === 0) return [];
  const hits = new Set<string>();
  for (const tok of tokens) {
    for (const m of members) {
      const first = (m.name || "").split(/\s+/)[0]?.toLowerCase() ?? "";
      if (first && first === tok) hits.add(m.id);
    }
  }
  return Array.from(hits);
}

interface Props {
  thread: WhiteboardCommentThread;
  onClose: () => void;
}

/** A reply's writer with no name of their own, as presence shows them. */
const NO_NAME = "Anonymous";

/**
 * When a reply was written, in the reader's own time zone: the time for
 * one from today, the date as well for an older one. (It was the ISO
 * string's UTC hours, so a reply read an hour or more off.)
 */
export function commentTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const time: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  return at.toDateString() === now.toDateString()
    ? at.toLocaleTimeString([], time)
    : at.toLocaleString([], { month: "short", day: "numeric", ...time });
}

export function CommentDrawer({ thread, onClose }: Props) {
  const upsert = useWorkspaceStore((s) => s.upsertWhiteboardCommentThread);
  const remove = useWorkspaceStore((s) => s.removeWhiteboardCommentThread);
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const teamMembers = useWorkspaceStore((s) => s.teamMembers);
  // Cache member id+name for the @mention resolver — the component
  // doesn't need the full TeamMember object.
  const mentionMembers = useMemo(
    () => teamMembers.map((m) => ({ id: m.id, name: m.name })),
    [teamMembers]
  );
  // Restores what was typed and not sent (lib/comment-drafts).
  const [draft, setDraft] = useState<string>(() => readCommentDraft(thread.id));
  // R11-fix: keyboard navigation for the mention autocomplete (A3 M5).
  // The previous picker was click-only — arrow keys did nothing.
  // Hoisted activeIndex here so the textarea's onKeyDown can step
  // through the same list MentionAutocomplete renders.
  const [mentionActiveIdx, setMentionActiveIdx] = useState(0);
  const mentionFiltered = useMemo(() => {
    const match = draft.match(MENTION_TRAILING_RE);
    if (!match) return [] as { id: string; name: string }[];
    const prefix = match[1].toLowerCase();
    return mentionMembers
      .filter((m) => {
        const first = (m.name || "").split(/\s+/)[0]?.toLowerCase() ?? "";
        return prefix === "" || first.startsWith(prefix);
      })
      .slice(0, 6);
  }, [draft, mentionMembers]);
  // Reset active index when the filtered list changes shape.
  useEffect(() => {
    setMentionActiveIdx(0);
  }, [mentionFiltered.length]);
  // Focus stays in the textarea while the picker is open, so the active
  // option is exposed through aria-activedescendant (WCAG 4.1.2).
  const mentionListId = useId();
  // Two-step inline delete: first click arms the confirm state and
  // restyles the button red ("Confirm"); a second click within
  // 3 s actually removes the thread. Avoids the native `confirm()`
  // dialog, which blocks the JS thread, can be suppressed by browsers
  // after repeated use, and looks jarringly different from the rest of
  // the canvas chrome. The ref tracks the timeout so unmounting mid-arm
  // doesn't fire a stray `setConfirmDelete(false)` on a torn-down
  // component.
  const [confirmDelete, setConfirmDelete] = useState(false);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);
  // The board's presence identity (lib/canvas-author): every reply used
  // to say "You", for everyone who read it.
  const me = useCanvasAuthor();
  const author = me?.name ?? NO_NAME;
  // A new pin's thread: nothing said in it yet, so this is its comment,
  // typed at once. Its field takes focus once the press that dropped the
  // pin is over: that press gives the board focus as it ends, and what was
  // typed went to the board's single-key shortcuts.
  const isNew = thread.comments.length === 0;
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const openedNewRef = useRef(isNew);
  useEffect(() => {
    if (!openedNewRef.current) return;
    const t = window.setTimeout(() => {
      const field = fieldRef.current;
      field?.focus({ preventScroll: true });
      // In a short window the sheet scrolls to its footer (canvas-sheet), and
      // the field was below its edge: on to it, and the buttons that fit.
      const scroll = field?.closest("[data-sheet-scroll]");
      if (scroll && scroll.scrollHeight > scroll.clientHeight) {
        field?.closest("[data-sheet-footer]")?.scrollIntoView?.({ block: "nearest" });
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  const sendReply = () => {
    const text = draft.trim();
    if (!text) return;
    const now = new Date().toISOString();
    const mentions = resolveMentions(text, mentionMembers);
    // R5: read the LIVE thread from the workspace store inside the
    // handler. Previously the captured `thread` prop was used as the
    // base of the upsert — if a peer had added a reply since this
    // drawer mounted, the captured `thread.comments` was stale and
    // the upsert OVERWROTE the entire array, silently dropping the
    // peer's reply (whole-object LWW). Reading live + appending
    // narrows the loss window to the patch-broadcast RTT.
    const live =
      useWorkspaceStore.getState().whiteboardCommentThreads?.find((t) => t.id === thread.id) ??
      thread;
    upsert({
      ...live,
      comments: [
        ...live.comments,
        {
          id: wbId("c"),
          author,
          ...(me ? { authorId: me.id } : {}),
          text,
          at: now,
          ...(mentions.length > 0 ? { mentions } : {}),
        },
      ],
    });
    // Cross-tool signal — declared in SignalKind since Phase 22 but had
    // no emit site. Comments on a board are a meaningful event for
    // analytics / activity feeds, so wire it here. Fires per-reply, not
    // per-thread-creation; downstream consumers can distinguish via
    // payload.commentCount.
    emitSignal({
      kind: "whiteboard.commentAdded",
      at: now,
      toolId: "canvas",
      payload: {
        boardId: thread.boardId,
        threadId: thread.id,
        objectId: thread.objectId ?? null,
        commentCount: thread.comments.length + 1,
      },
    });
    // Per-mention signal so notification consumers can fan out per
    // mentioned user. Emit only if there were mentions; consumers
    // listening to "commentAdded" alone aren't affected.
    if (mentions.length > 0) {
      emitSignal({
        kind: "whiteboard.commentMentioned",
        at: now,
        toolId: "canvas",
        payload: {
          boardId: thread.boardId,
          threadId: thread.id,
          objectId: thread.objectId ?? null,
          mentions,
          author,
          excerpt: text.slice(0, 120),
        },
      });
    }
    setDraft("");
    // Clear the persisted draft now that the message is in the thread.
    writeCommentDraft(thread.id, "");
  };

  const toggleResolved = () => setThreadResolved(thread, !thread.resolved);

  const deleteThread = () => {
    // Two-step delete: first click arms the confirm state and changes
    // the button label. A second click within the 3 s window actually
    // deletes the thread. Avoids the native blocking `confirm()` and
    // keeps the canvas chrome consistent.
    if (!confirmDelete) {
      setConfirmDelete(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmDelete(false), 3000);
      return;
    }
    if (confirmTimerRef.current) {
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    remove(thread.id);
    onClose();
  };

  return (
    // A side panel beside the board on wider screens (it stays usable, so
    // the panel isn't modal); a half sheet over the board on a phone, with
    // the reply field pinned above the keyboard.
    <CanvasSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="half"
      title={
        // They wrap: in a narrow sheet the badge ran under "All comments".
        <span className="flex flex-wrap items-center gap-x-2">
          Thread
          {thread.resolved && <span className="ink-stamp my-0 text-success">resolved</span>}
        </span>
      }
      label={`Comment thread${thread.resolved ? " (resolved)" : ""}`}
      closeLabel="Close thread"
      headerExtra={
        !isNew && (
          <button
            type="button"
            onClick={() => openSheet("commentList")}
            className="min-touch-coarse rounded px-2 py-1 text-xs text-sub hover:bg-surface-deep hover:text-text"
          >
            All comments
          </button>
        )
      }
      // Escape closes it from anywhere but a text field, as it always did
      // (the reply field keeps its own: the drawer stays open), and the
      // board keeps its selection (CanvasSheet).
      escapeAnywhere
      bodyClassName="p-3 space-y-3"
      data-testid="comment-drawer"
      footer={
        <div className="p-3 border-t border-border space-y-2">
          {/* @mention autocomplete dropdown. Triggered when the user's
            caret is right after `@<letters>` AND the prefix matches
            at least one team member. It hangs from the sheet's footer, or
            its foot (CanvasSheet), so nothing here is positioned. */}
          <MentionAutocomplete
            id={mentionListId}
            filtered={mentionFiltered}
            activeIndex={mentionActiveIdx}
            onPick={(name) => {
              // Replace the trailing @prefix with @firstName + space.
              const m = draft.match(MENTION_SPLIT_RE);
              if (!m) return;
              const before = m[1];
              const next = `${before}@${name.split(/\s+/)[0]} `;
              setDraft(next);
              writeCommentDraft(thread.id, next);
            }}
          />
          <textarea
            ref={fieldRef}
            aria-label={isNew ? "Comment" : "Reply"}
            aria-autocomplete="list"
            aria-controls={mentionFiltered.length > 0 ? mentionListId : undefined}
            aria-activedescendant={
              mentionFiltered.length > 0 ? `${mentionListId}-${mentionActiveIdx}` : undefined
            }
            value={draft}
            // R8: IME composition guard — Android/iOS Chinese/Japanese/
            // Korean keyboards fire onChange mid-composition with the
            // half-typed character. Persisting & re-reading the value
            // mid-keystroke causes the IME to drop the candidate menu.
            onChange={(e) => {
              const native = e.nativeEvent as InputEvent;
              if (native && native.isComposing) {
                setDraft(e.target.value);
                return;
              }
              const v = e.target.value;
              setDraft(v);
              writeCommentDraft(thread.id, v);
            }}
            onCompositionEnd={(e) => {
              const v = (e.target as HTMLTextAreaElement).value;
              setDraft(v);
              writeCommentDraft(thread.id, v);
            }}
            onKeyDown={(e) => {
              // R8: skip Cmd-Enter send during IME composition (Enter is
              // supposed to confirm the composed candidate, not submit).
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              // R11-fix: keyboard navigation when the @mention picker
              // is open. ArrowDown/Up steps through filtered members,
              // Enter accepts the active item, Escape closes (textarea
              // keeps focus). The textarea's bare Enter still inserts
              // a newline when the picker is closed.
              if (mentionFiltered.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setMentionActiveIdx((i) => Math.min(mentionFiltered.length - 1, i + 1));
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionActiveIdx((i) => Math.max(0, i - 1));
                  return;
                }
                if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
                  e.preventDefault();
                  const picked = mentionFiltered[mentionActiveIdx];
                  if (picked) {
                    const m = draft.match(MENTION_SPLIT_RE);
                    if (m) {
                      const before = m[1];
                      const next = `${before}@${picked.name.split(/\s+/)[0]} `;
                      setDraft(next);
                      writeCommentDraft(thread.id, next);
                    }
                  }
                  return;
                }
              }
              // Esc in a new comment with nothing typed: never mind it. The
              // pin goes with it (hooks/use-drop-empty-threads).
              if (e.key === "Escape" && isNew && !draft.trim()) {
                e.preventDefault();
                onClose();
                return;
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                sendReply();
              }
            }}
            placeholder={`${isNew ? "Comment" : "Reply"}… (use @name to mention. ${shortcutLabel("Mod+Enter")} to send)`}
            className="w-full h-16 bg-surface-deep border border-border rounded p-2 text-xs text-text resize-none focus:outline-none focus:border-accent"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                sendReply();
                // The button greys out: focus goes on in the field, as with
                // the shortcut. Not a finger's, which would raise the keyboard
                // over what was just said.
                if ((e.nativeEvent as PointerEvent).pointerType !== "touch") {
                  fieldRef.current?.focus();
                }
              }}
              disabled={!draft.trim()}
              className="flex items-center gap-1 px-2 py-1 rounded bg-accent/15 text-accent border border-accent/30 hover:bg-accent/20 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="w-3 h-3" />
              {isNew ? "Comment" : "Reply"}
            </button>
            <button
              type="button"
              onClick={toggleResolved}
              className="flex items-center gap-1 px-2 py-1 rounded text-success hover:bg-success/10 text-xs"
            >
              <CheckCircle2 className="w-3 h-3" />
              {thread.resolved ? "Reopen" : "Resolve"}
            </button>
            <button
              type="button"
              onClick={deleteThread}
              aria-pressed={confirmDelete}
              // One word on the button: with two the row wrapped in a narrow
              // sheet, and the button moved out from under the finger.
              aria-label={confirmDelete ? "Confirm delete" : undefined}
              className={`ml-auto text-xs transition-colors ${
                confirmDelete
                  ? "text-danger bg-danger/15 border border-danger/40 px-2 py-1 rounded font-semibold"
                  : "text-sub hover:text-danger"
              }`}
            >
              {confirmDelete ? "Confirm" : "Delete"}
            </button>
          </div>
        </div>
      }
    >
      {thread.comments.length === 0 && (
        <p className="text-xs text-sub italic">
          Nothing said here yet. Write the first comment below.
        </p>
      )}
      {thread.comments.map((c) => (
        <div key={c.id}>
          <div className="flex items-center gap-2 pl-3">
            <BoardPersonBadge name={c.author} id={c.authorId} />
            <span className="min-w-0 flex-1 text-xs font-semibold text-text">{c.author}</span>
            <time
              dateTime={c.at}
              title={new Date(c.at).toLocaleString()}
              className="shrink-0 text-xs text-sub font-mono"
            >
              {commentTime(c.at)}
            </time>
          </div>
          <Balloon up className="!px-3 !py-2">
            <p className="whitespace-pre-wrap break-words text-sm text-text">{c.text}</p>
          </Balloon>
        </div>
      ))}
    </CanvasSheet>
  );
}

/** Tiny @mention autocomplete. Appears above the textarea when the user
 * has just typed `@<letters>` and there's a matching team member. Click
 * a row OR press Enter / arrow-keys (handled in the textarea) to insert.
 *
 * R11-fix: now controlled by parent (filtered + activeIndex passed in)
 * so keyboard navigation in the textarea stays in sync with what the
 * dropdown shows. Previously the component computed its own filtered
 * list and arrow keys did nothing.
 */
function MentionAutocomplete({
  id,
  filtered,
  activeIndex,
  onPick,
}: {
  id: string;
  filtered: { id: string; name: string }[];
  activeIndex: number;
  onPick: (name: string) => void;
}) {
  if (filtered.length === 0) return null;
  return (
    <div
      id={id}
      role="listbox"
      aria-label="Mention a teammate"
      className={`absolute left-3 right-3 bottom-[120px] z-10 overflow-hidden ${BOARD_PAPER} ${BAR_CORNERS}`}
    >
      {filtered.map((m, i) => {
        const active = i === activeIndex;
        return (
          <button
            key={m.id}
            id={`${id}-${i}`}
            type="button"
            role="option"
            aria-selected={active}
            onClick={() => onPick(m.name)}
            className={`w-full text-left px-2 py-1.5 text-xs text-text hover:bg-surface-deep flex items-center gap-2 ${
              active ? "bg-surface-deep ring-1 ring-accent/40" : ""
            }`}
          >
            <PersonBadge name={m.name || "?"} className="h-7 w-7" />
            <span className="flex-1 truncate">{m.name}</span>
            <span className="min-w-0 max-w-[45%] truncate text-xs text-sub font-mono">
              @{m.name.split(/\s+/)[0]?.toLowerCase()}
            </span>
          </button>
        );
      })}
    </div>
  );
}
