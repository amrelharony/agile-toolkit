"use client";

/**
 * One section of a workshop run (P3.8 a2), on the sectioned kit's card:
 * Enter adds a line, a line is edited in place, and a delete comes with
 * Undo. Under each line, what its section takes: an owner from the team,
 * its marks, and the line it answers (a "How might we" its problem, a step
 * its idea, a step the force it weakens). Beside it, "Send to…" on the
 * routes the section takes, off with its reason on an example run (said
 * once) and on a line still holding a [placeholder].
 *
 * STAR's ratings hold only their four qualities: nobody adds, edits or
 * deletes them, but each is rated. A done run shows its lines read only,
 * and its lines can still be sent on.
 *
 * Every change goes through the panel's `write`, which refuses a row too
 * big to save; the card then shows the reason.
 */

import { useId, useRef, type ReactNode } from "react";
import { SectionItemsCard } from "@/components/sectioned/section-items-card";
import { PersonInPlace } from "@/components/team/person-in-place";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import { lineRoutes, type LsCaptureSectionDef } from "@/lib/liberating-structures/capture";
import {
  RUN_EXAMPLE_NO_SEND,
  STRONG_FROM,
  coveringItems,
  findItem,
  itemsOf,
  newRunItemId,
  oneLine,
  sendProblem,
  shortText,
  withItemPatch,
  withLinesChanged,
  withMarks,
  withSectionItems,
  type AnswersOf,
} from "@/lib/liberating-structures/runs";
import {
  TOOL_TEXT_MAX,
  WORKSHOP_ITEM_MAX,
  type HandoffLink,
  type WorkshopRunItem,
} from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { cutText } from "@/lib/utils/cut-text";
import type { RunHandle } from "./run-handle";
import { RunMarks } from "./run-marks";
import { LS_SEND_ROUTES, RunSendMenu, lineSource } from "./run-send";

const ROUTES: ReadonlySet<string> = new Set(LS_SEND_ROUTES);

/** Matches <Input>: 44 px / 16 px on touch, 36 px / 14 px for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full max-w-sm rounded-md border border-input bg-background px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** Which line a line answers: a pick from the section it covers. */
function CoversPick({
  handle,
  def,
  item,
}: {
  handle: RunHandle;
  def: LsCaptureSectionDef;
  item: WorkshopRunItem;
}) {
  const id = useId();
  const covered = def.covers ?? "";
  const options = itemsOf(handle.run, covered).filter((i) => oneLine(i.text));
  const label = def.coversLabel ?? "Answers";
  const words = shortText(item.text, 60) || "this line";
  const current = options.find((o) => o.id === item.covers);
  if (handle.done) {
    return current ? (
      <p className="text-xs text-sub">
        {label}: {shortText(current.text, 80)}
      </p>
    ) : null;
  }
  if (options.length === 0) return null;
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="text-xs text-sub">
        {label}
      </label>
      <select
        id={id}
        className={SELECT_CLASS}
        aria-label={`${label}: the line “${words}” answers`}
        value={current ? current.id : ""}
        onChange={(e) => {
          const to = e.target.value;
          handle.write((cur, now) =>
            withItemPatch(
              cur,
              item.id,
              (i) => {
                const { covers: _was, ...rest } = i;
                void _was;
                return to ? { ...rest, covers: to } : rest;
              },
              now
            )
          );
        }}
      >
        <option value="">None picked</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {shortText(o.text, 60)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function RunSection({
  handle,
  def,
  actions,
  children,
  itemLabel,
  className,
}: {
  handle: RunHandle;
  def: LsCaptureSectionDef;
  /** Beside the title: the section's room buttons. */
  actions?: ReactNode;
  /** Under the lines: the section's own extras (the reframe, a batch send). */
  children?: ReactNode;
  /** Just before a line's words: its mark on the run's map. */
  itemLabel?: (item: WorkshopRunItem) => ReactNode;
  className?: string;
}) {
  const { run, write, log, example, done, structureName } = handle;
  const items = itemsOf(run, def.id);
  const routed = Boolean(def.routes?.length || def.colourRoutes);
  // A route's reason in the open menu can read its target (a full Hypothesis
  // Tracker, a rule the Working Agreement already has): follow it.
  useWorkspaceStore((s) => (routed ? s.hypothesisTrackers : null));
  useWorkspaceStore((s) => (routed ? s.workingAgreements : null));

  const onChange = (next: WorkshopRunItem[]): string | void => {
    const w = write((cur, now) => withSectionItems(cur, def.id, next, now));
    if (!w.ok) return w.message ?? undefined;
  };
  /** What answered each line deleted here, for its Undo. */
  const answers = useRef<AnswersOf>(new Map());
  const update = (fn: (items: readonly WorkshopRunItem[]) => WorkshopRunItem[]): string | void => {
    const w = write((cur, now) => withLinesChanged(cur, def.id, fn, answers.current, now));
    if (!w.ok) return w.message ?? undefined;
  };
  const setLinks =
    (item: WorkshopRunItem) =>
    (change: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      let before: readonly HandoffLink[] = [];
      const w = write((cur, now) =>
        withItemPatch(
          cur,
          item.id,
          (i) => {
            before = i.sentTo ?? [];
            const sentTo = change(i.sentTo);
            const { sentTo: _old, ...rest } = i;
            void _old;
            return sentTo.length > 0 ? { ...rest, sentTo } : rest;
          },
          now,
          // Where a line went isn't a change to its words.
          { stamp: false }
        )
      );
      if (!w.ok) return;
      const after = findItem(w.run, item.id)?.item.sentTo ?? [];
      for (const link of after) {
        const was = before.find((l) => l.route === link.route);
        if (!was || was.targetId !== link.targetId) {
          log(LIBERATING_STRUCTURES_ACTIONS.ITEM_SENT, {
            structureId: run.structureId,
            section: def.id,
            route: link.route,
          });
        }
      }
    };

  const renderExtras = (item: WorkshopRunItem) => {
    const parts: ReactNode[] = [];
    if (def.owner) {
      parts.push(
        done ? (
          item.owner ? (
            <p key="owner" className="text-xs text-sub">
              Owner: {item.owner}
            </p>
          ) : null
        ) : (
          <PersonInPlace
            key="owner"
            label="Owner"
            name={item.owner ?? ""}
            offerAddToRoster={!example}
            maxLength={TOOL_TEXT_MAX.short}
            onSave={(name) => {
              const owner = cutText(oneLine(name), TOOL_TEXT_MAX.short);
              write((cur, now) =>
                withItemPatch(
                  cur,
                  item.id,
                  (i) => {
                    const { owner: _o, ...rest } = i;
                    void _o;
                    return owner ? { ...rest, owner } : rest;
                  },
                  now
                )
              );
            }}
          />
        )
      );
    }
    parts.push(
      <RunMarks
        key="marks"
        def={def}
        item={item}
        disabled={done}
        onMark={(patch) =>
          write((cur, now) => withMarks(cur, [{ itemId: item.id, ...patch }], now).run)
        }
      />
    );
    if (def.covers) parts.push(<CoversPick key="covers" handle={handle} def={def} item={item} />);
    // A strong force holding the change back that no step weakens yet.
    if (
      def.id === "hold" &&
      run.structureId === "ws-force-field" &&
      (item.strength ?? 0) >= STRONG_FROM &&
      coveringItems(run, def.id, item.id).length === 0
    ) {
      parts.push(
        <p key="uncovered" className="text-xs font-medium text-warning" data-uncovered>
          Nothing we&apos;ll do weakens this yet.
        </p>
      );
    }
    if (!example && routed) {
      const reason = sendProblem(run, item);
      if (reason && item.text.trim()) {
        parts.push(
          <p key="why" className="text-xs text-sub" data-send-blocked>
            {reason}
          </p>
        );
      }
    }
    const shown = parts.filter(Boolean);
    return shown.length > 0 ? <div className="space-y-2">{shown}</div> : null;
  };

  const renderActions = (item: WorkshopRunItem) => {
    const routes = lineRoutes(def, item).filter((r) => ROUTES.has(r));
    if (routes.length === 0) return null;
    return (
      <RunSendMenu
        routes={routes}
        source={lineSource(run, def, item, structureName)}
        sentTo={item.sentTo}
        getLinks={() => {
          const cur = handle.read();
          return cur ? findItem(cur, item.id)?.item.sentTo : undefined;
        }}
        onLinksChange={setLinks(item)}
        // The example's reason shows once, under the section; a line's own beside it.
        disabled={example || sendProblem(run, item) !== null}
      />
    );
  };

  return (
    <SectionItemsCard<WorkshopRunItem>
      def={def}
      items={items}
      itemMax={WORKSHOP_ITEM_MAX}
      onChange={onChange}
      update={update}
      makeItem={(text) => ({ id: newRunItemId(), text })}
      renderExtras={renderExtras}
      renderActions={renderActions}
      itemLabel={itemLabel}
      disabled={done || Boolean(def.fixed)}
      actions={actions}
      className={className}
    >
      {example && routed && items.length > 0 && (
        // Once for the section: why every line's Send to… is off.
        <p className="text-xs text-sub" data-send-blocked>
          {RUN_EXAMPLE_NO_SEND}
        </p>
      )}
      {children}
    </SectionItemsCard>
  );
}
