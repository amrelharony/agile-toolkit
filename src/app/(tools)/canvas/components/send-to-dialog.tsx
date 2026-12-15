"use client";

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import Link from "@/components/motion/transition-link";
import { Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScalePicker } from "@/components/shared/scale-picker";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { getHandoffRoute } from "@/lib/handoffs/registry";
import { sendHandoffBatch, type HandoffBatchItem } from "@/lib/handoffs/send";
import { IMPACT_HINT, IMPACT_STEPS, LIKELIHOOD_HINT, LIKELIHOOD_STEPS } from "@/lib/risks/scales";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCard, WhiteboardSticky } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { CANVAS_BOARD_ATTR, claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import { useCanvasSentLinks } from "../hooks/use-canvas-sent-links";
import { BOARD_Z } from "../lib/layers";
import {
  CANVAS_SEND_ROUTES,
  blockedSummary,
  canvasHeldIds,
  canvasSendRoute,
  canvasSentLinks,
  handoffSourceOf,
  isSendable,
  sendBlock,
  sendDoneLabel,
  type CanvasSendRouteId,
} from "../lib/canvas-handoffs";
import { BoardDialogFrame } from "./board-dialog-frame";
import { BoardSurface } from "./board-portal-host";

/** One object as the preview lists it, for the route chosen. */
interface PreviewRow {
  object: WhiteboardSticky | WhiteboardCard;
  title: string;
  owner?: string;
  /** Goes with this send; else why not, and where a sent one went. */
  status: "ready" | "sent" | "blank" | "blocked";
  note?: string;
  href?: string;
}

/**
 * Layers focus may go to while the dialog is open (the site's header,
 * Amr, a picker's popover, a toast's Undo): not pulled back from them.
 */
const FOCUS_LEFT_TO = [
  '[data-chrome="header"]',
  "[data-amr-button]",
  "[data-agent-sheet-root]",
  '[role="menu"]',
  '[role="listbox"]',
  "[data-radix-popper-content-wrapper]",
  "[data-sonner-toaster]",
].join(", ");

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]';

/**
 * A wider screen's dialog focus: in on the chosen route as it opens, kept
 * in (Tab wraps; focus that a closing menu hands back to its trigger or the
 * board comes back, as a Radix menu restores it after the row that opened
 * this has run), and back on the board as it closes, as its menu or the
 * bar's ⋯ may be gone by then. A compact board's sheet has its own.
 */
function useDialogFocus(
  boxRef: RefObject<HTMLDivElement>,
  firstRef: RefObject<HTMLElement>,
  active: boolean
) {
  useEffect(() => {
    if (!active) return;
    const box = boxRef.current;
    if (!box) return;
    let last: HTMLElement | null = null;
    const focusIn = () => (last && box.contains(last) ? last : (firstRef.current ?? box));
    const raf = requestAnimationFrame(() => focusIn().focus({ preventScroll: true }));
    const onFocusIn = (e: FocusEvent) => {
      const to = e.target;
      if (!(to instanceof HTMLElement)) return;
      if (box.contains(to)) {
        last = to;
        return;
      }
      if (to.closest(FOCUS_LEFT_TO)) return;
      focusIn().focus({ preventScroll: true });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
      const at = document.activeElement;
      // On a layer focus may go to (Amr's panel, the header, a toast), Tab
      // moves on through it as ever; only the page under the dialog is
      // kept out.
      if (at instanceof Element && !box.contains(at) && at.closest(FOCUS_LEFT_TO)) return;
      const all = Array.from(box.querySelectorAll<HTMLElement>(TABBABLE)).filter(
        // One stop per radio group: its checked radio (the browser's own),
        // a scale's roving option (tabIndex 0).
        (el) =>
          el.tabIndex >= 0 &&
          !(el instanceof HTMLInputElement && el.type === "radio" && !el.checked)
      );
      if (all.length === 0) return;
      const first = all[0];
      const end = all[all.length - 1];
      if (e.shiftKey ? at === first || !box.contains(at) : at === end || !box.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? end : first).focus();
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("keydown", onKeyDown, true);
      const at = document.activeElement;
      if (!at || at === document.body || box.contains(at)) {
        document
          .querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)
          ?.focus({ preventScroll: true });
      }
    };
  }, [active, boxRef, firstRef]);
}

/**
 * Send to… (canvas round 2 PR 8): where the selection's stickies and cards
 * go (a retro action, a backlog story, an impediment, a decision, a risk),
 * a preview of each with what goes and what doesn't (sent there already,
 * no text, a story or a risk already: sendBlock), a risk's two
 * ratings, and Send. One toast with Undo for the lot (sendHandoffBatch).
 *
 * A dialog below the site header on wider screens, and a half sheet with
 * 44 px rows on a compact board (BoardDialogFrame). Out of the board
 * viewport (BoardSurface), so its keys never reach the board's shortcuts.
 * Owners only: a send writes to the workspace, which a guest's isn't.
 */
export function SendToDialog({
  boardId,
  ids,
  initialRoute = "retro-action",
  onClose,
  onSent,
}: {
  boardId: string;
  /** The objects asked about, as they were when it opened. */
  ids: readonly string[];
  /** The route chosen as it opens: the AI's suggestion, else Retro action. */
  initialRoute?: CanvasSendRouteId;
  onClose: () => void;
  /** How many went, and where, once sent: the board's activity feed. */
  onSent?: (route: CanvasSendRouteId, count: number) => void;
}) {
  const compact = useCompactBoard();
  const uid = useId();
  const [route, setRoute] = useState<CanvasSendRouteId>(initialRoute);
  const [likelihood, setLikelihood] = useState<number | null>(null);
  const [impact, setImpact] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const checkedRef = useRef<HTMLInputElement>(null);
  useDialogFocus(boxRef, checkedRef, !compact);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Escape closes, as the board's other dialogs do; a compact board's
  // sheet takes its own.
  useEffect(() => {
    if (compact) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      if (escapeTakenAbove(e)) return;
      claimPanelEscape(e);
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [compact]);

  const objects = useWorkspaceStore((s) => s.whiteboardObjects);
  const byId = useMemo(() => new Map((objects ?? []).map((o) => [o.id, o])), [objects]);
  const sentLinks = useCanvasSentLinks(boardId);
  // The stories and risks there are, so an object linked to one that's gone
  // isn't held back as one already (sendBlock).
  const stories = useWorkspaceStore((s) => s.stories);
  const risks = useWorkspaceStore((s) => s.risks);
  const held = useMemo(() => canvasHeldIds({ stories, risks }), [stories, risks]);

  const rows = useMemo<PreviewRow[]>(() => {
    const out: PreviewRow[] = [];
    for (const id of ids) {
      const o = byId.get(id);
      if (!o || !isSendable(o)) continue;
      // As it will go: a retro action's text is all of it (handoffSourceOf).
      const src = handoffSourceOf(o, boardId, undefined, route);
      const row = { object: o, title: src.title, owner: src.owner };
      const link = sentLinks.get(id)?.find((l) => l.route === route);
      const block = sendBlock(o, route, byId, held);
      if (!src.title) out.push({ ...row, status: "blank", note: "No text" });
      else if (block) out.push({ ...row, status: "blocked", note: block });
      else if (link) {
        out.push({
          ...row,
          status: "sent",
          note: "Sent",
          href: getHandoffRoute(route).targetHref(link.targetId),
        });
      } else out.push({ ...row, status: "ready" });
    }
    return out;
  }, [ids, byId, boardId, route, sentLinks, held]);

  const ready = rows.filter((r) => r.status === "ready");
  const needsRating = route === "risk" && (likelihood === null || impact === null);
  const canSend = ready.length > 0 && !needsRating;

  const summary = (() => {
    const parts = [`${ready.length} to send`];
    const sent = rows.filter((r) => r.status === "sent").length;
    const blank = rows.filter((r) => r.status === "blank").length;
    if (sent > 0) parts.push(`${sent} sent there already`);
    if (blank > 0) parts.push(`${blank} with no text`);
    // Each reason once, with how many it holds back ("2 already stories").
    const blocked = new Map<string, number>();
    for (const r of rows) {
      if (r.status === "blocked" && r.note) blocked.set(r.note, (blocked.get(r.note) ?? 0) + 1);
    }
    blocked.forEach((n, note) => parts.push(blockedSummary(note, n)));
    return parts.join(" · ");
  })();

  const send = () => {
    if (!canSend) return;
    // Where each went, read from the targets now (lib/canvas-handoffs): a
    // target is its own link, so there's nothing to write on the object.
    const now = canvasSentLinks(useWorkspaceStore.getState(), boardId);
    const rating =
      route === "risk" ? { likelihood: likelihood ?? undefined, impact: impact ?? undefined } : {};
    const items: HandoffBatchItem[] = ready.map((r) => ({
      src: handoffSourceOf(r.object, boardId, rating, route),
      links: { getLinks: () => now.get(r.object.id), setLinks: () => {} },
    }));
    const sent = sendHandoffBatch(route, items, sendDoneLabel(route, items.length));
    if (sent.length > 0) onSent?.(route, sent.length);
    onClose();
  };

  const routeLabel = canvasSendRoute(route).label;
  // A sheet's footer is bare (CanvasSheet): on a compact board it brings its
  // own padding, in line with the body's, and a rule above it, off the
  // screen's edge and Amr's band under it.
  const footer = (
    <div className="flex items-center justify-end gap-2 pt-4 compact-board:border-t compact-board:border-border compact-board:px-4 compact-board:py-3">
      <Button type="button" variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button type="button" variant="toolkit" onClick={send} disabled={!canSend}>
        <Send aria-hidden="true" />
        {ready.length > 0 ? `Send ${ready.length}` : "Send"}
      </Button>
    </div>
  );

  return (
    <BoardSurface>
      <BoardDialogFrame
        label="Send to"
        title="Send to…"
        closeLabel="Close Send to"
        onClose={onClose}
        dialogRef={boxRef}
        compactSize="half"
        footer={footer}
        // At <body> level (BoardSurface): under Amr and the header, not over them.
        layer={BOARD_Z.boardDialog}
        className="relative bg-surface border border-border rounded-xl p-4 sm:p-6 w-[min(32rem,calc(100vw-1.5rem))]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Send to"
          className="compact-board:hidden absolute top-3 right-3 text-sub hover:text-text min-touch-coarse inline-flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>
        <h2 className="compact-board:hidden text-lg font-semibold text-text flex items-center gap-2 mb-4">
          <Send className="w-5 h-5 text-accent" aria-hidden="true" />
          Send to…
        </h2>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm text-sub">Where it goes</legend>
          <div className="grid gap-1.5">
            {CANVAS_SEND_ROUTES.map((r) => (
              <label
                key={r.id}
                data-send-route={r.id}
                className={cn(
                  "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 transition-colors",
                  route === r.id
                    ? "border-accent bg-accent/10"
                    : "border-border hover:border-accent/40"
                )}
              >
                <input
                  ref={route === r.id ? checkedRef : undefined}
                  type="radio"
                  name={`${uid}-route`}
                  value={r.id}
                  checked={route === r.id}
                  onChange={() => setRoute(r.id)}
                  aria-describedby={`${uid}-${r.id}-hint`}
                  className="mt-1 h-4 w-4 shrink-0 accent-accent"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-text">{r.label}</span>
                  <span id={`${uid}-${r.id}-hint`} className="block text-xs text-sub">
                    {r.hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {route === "risk" && (
          <div className="mt-4 grid gap-3">
            <p className="text-xs text-sub">
              One rating for each risk sent; change any in the Risk Register.
            </p>
            <ScalePicker
              label="How likely"
              steps={LIKELIHOOD_STEPS}
              value={likelihood}
              onValueChange={setLikelihood}
              hint={LIKELIHOOD_HINT}
            />
            <ScalePicker
              label="Impact"
              steps={IMPACT_STEPS}
              value={impact}
              onValueChange={setImpact}
              hint={IMPACT_HINT}
            />
          </div>
        )}

        <section aria-labelledby={`${uid}-preview`} className="mt-4">
          <h3
            id={`${uid}-preview`}
            className="mb-1.5 text-xs uppercase tracking-wider text-sub"
          >{`To ${routeLabel}`}</h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {rows.map((r) => (
              <li
                key={r.object.id}
                data-send-status={r.status}
                className="flex min-h-11 items-center gap-2 px-3 py-1.5 text-sm"
              >
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    r.status === "ready" ? "text-text" : "text-sub"
                  )}
                >
                  {r.title || (r.object.type === "card" ? "Card" : "Sticky note")}
                </span>
                {r.owner && <span className="shrink-0 text-xs text-sub">{r.owner}</span>}
                {r.status === "sent" && r.href ? (
                  <Link
                    href={r.href}
                    aria-label={`Sent. Open “${r.title}” in ${routeLabel}`}
                    className="min-touch-coarse inline-flex shrink-0 items-center text-xs text-accent underline-offset-2 hover:underline"
                  >
                    Sent · Open
                  </Link>
                ) : r.note ? (
                  <span className="shrink-0 text-xs text-sub">{r.note}</span>
                ) : null}
              </li>
            ))}
          </ul>
          <p aria-live="polite" className="mt-2 text-sm text-sub">
            {needsRating && ready.length > 0
              ? `${summary} · rate how likely and the impact first`
              : summary}
          </p>
        </section>
      </BoardDialogFrame>
    </BoardSurface>
  );
}
