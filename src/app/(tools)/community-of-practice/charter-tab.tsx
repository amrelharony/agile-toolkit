"use client";

/**
 * The Charter tab: the community's details (name, kind, status, brief), then
 * Ask Amr to draft the charter (or Draft without AI), what the charter still
 * lacks, one card per section on the sectioned kit's card, and the credit.
 *
 * Drafted lines come in one list (add one, all or none); a section that's
 * full gets none, and a line says how many didn't fit. An accept that adds
 * nothing (no room, or a write refused) keeps its lines offered. Every
 * accept has Undo, and so does every delete.
 */

import { useRef, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { SectionItemsCard } from "@/components/sectioned/section-items-card";
import { BlurInput, BlurTextarea } from "@/components/shared/blur-fields";
import { Label } from "@/components/ui/label";
import type { AiSource } from "@/lib/ai/task-types";
import {
  charterDraftInputFor,
  communityCharterTask,
} from "@/lib/ai/tasks/community-of-practice.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import {
  CHARTER_CREDIT,
  CHARTER_DRAFT_FORMAT,
  CHARTER_FORMAT,
  charterGapLines,
  charterOf,
  charterSection,
} from "@/lib/community/charter";
import { KIND_LABELS, STATUS_LABELS, oneLine, plural } from "@/lib/community/model";
import { COMMUNITY_OF_PRACTICE_ACTIONS } from "@/lib/history/event-actions";
import {
  addDraftLines,
  draftLinesFor,
  removeDraftLines,
  roomLeft,
  type AddedLine,
  type DraftLine,
} from "@/lib/sectioned/model";
import { CHARTER_ART } from "@/lib/ink/drawings/options/community-of-practice";
import { COMMUNITY_CHARTER_AI_LINE } from "@/lib/site/community-disclosure";
import {
  COMMUNITY_BRIEF_MAX,
  COMMUNITY_ITEM_MAX,
  COMMUNITY_KINDS,
  COMMUNITY_STATUSES,
  TOOL_TEXT_MAX,
  type CommunityKind,
  type CommunityStatus,
  type SectionItem,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { nanoid } from "nanoid";
import { undoable } from "@/lib/utils/undoable";
import { SelectField } from "./fields";
import { COMMUNITY_GONE, type CommunityHandle } from "./handle";

const KIND_OPTIONS = COMMUNITY_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }));
const STATUS_OPTIONS = COMMUNITY_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }));

/** The community's name, kind, status and brief, each saved as it changes. */
function Details({ handle }: { handle: CommunityHandle }) {
  const { community: c, write, log } = handle;
  const [problem, setProblem] = useState<string | null>(null);
  const save = (patch: (cur: typeof c) => typeof c | null) => {
    const w = write((cur, now) => {
      const next = patch(cur);
      return next ? { ...next, updatedAt: now } : null;
    });
    if (!w.ok) {
      setProblem(w.message);
      return;
    }
    setProblem(null);
    log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
  };
  return (
    <div className="space-y-3 @container">
      <div className="grid gap-3 @lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor={`${c.id}-name`} className="text-sm text-text">
            Name
          </Label>
          <BlurInput
            id={`${c.id}-name`}
            value={c.name}
            maxLength={TOOL_TEXT_MAX.short}
            onCommit={(v) => {
              const name = oneLine(v);
              if (!name) {
                setProblem("A community needs a name.");
                return;
              }
              save((cur) => (cur.name === name ? null : { ...cur, name }));
            }}
          />
        </div>
        <SelectField<CommunityKind>
          label="Kind"
          value={c.kind}
          options={KIND_OPTIONS}
          onChange={(kind) => save((cur) => (cur.kind === kind ? null : { ...cur, kind }))}
        />
        <SelectField<CommunityStatus>
          label="Status"
          value={c.status}
          options={STATUS_OPTIONS}
          onChange={(status) => save((cur) => (cur.status === status ? null : { ...cur, status }))}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={`${c.id}-brief`} className="text-sm text-text">
          Brief
        </Label>
        <BlurTextarea
          id={`${c.id}-brief`}
          rows={2}
          value={c.brief ?? ""}
          maxLength={COMMUNITY_BRIEF_MAX}
          onCommit={(v) => {
            const brief = cutText(v.trim(), COMMUNITY_BRIEF_MAX);
            save((cur) => {
              if ((cur.brief ?? "") === brief) return null;
              const { brief: _old, ...rest } = cur;
              void _old;
              return brief ? { ...rest, brief } : rest;
            });
          }}
        />
      </div>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}

/** Whether a draft has anywhere to go: a section with room. */
function draftRoom(sections: Record<string, SectionItem[]>): boolean {
  return CHARTER_DRAFT_FORMAT.sections.some((d) => roomLeft(d, sections[d.id]) > 0);
}

/** Ask Amr to draft the charter, or Draft without AI; accept one, all or none, with Undo. */
function DraftPanel({ handle }: { handle: CommunityHandle }) {
  const { community: c, read, write, log } = handle;
  const ai = useToolAi(communityCharterTask);
  const [offer, setOffer] = useState<{
    lines: DraftLine[];
    dropped: number;
    source: AiSource;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const buttonWrap = useRef<HTMLDivElement>(null);
  const sections = charterOf(c);

  /**
   * Add the picked lines in one write, with Undo. Returns the indexes of
   * the picked lines that stay offered: all of them when nothing was added
   * (no room, the community gone or too big to save), so a refused line is
   * never lost.
   */
  const accept = (picked: readonly DraftLine[]): number[] => {
    if (!offer || picked.length === 0) return [];
    const all = picked.map((_, i) => i);
    const cur = read();
    if (!cur) {
      setNote(COMMUNITY_GONE);
      return all;
    }
    const result = addDraftLines<SectionItem>(
      charterOf(cur),
      picked,
      () => nanoid(8),
      CHARTER_DRAFT_FORMAT
    );
    const didntFit = result.skipped > 0 ? `${plural(result.skipped, "line")} didn't fit.` : null;
    const added: AddedLine[] = result.added;
    if (added.length === 0) {
      setNote(didntFit);
      return didntFit ? all : [];
    }
    const w = write((row, at) => ({ ...row, sections: result.sections, updatedAt: at }));
    if (!w.ok) {
      setNote(w.message);
      return all;
    }
    setNote(didntFit);
    log(COMMUNITY_OF_PRACTICE_ACTIONS.CHARTER_DRAFTED, {
      source: offer.source === "ai" ? "ai" : "starter",
      count: added.length,
    });
    // Already written: the toast offers Undo of exactly these lines.
    undoable({
      label: `Added ${plural(added.length, "drafted line")}`,
      kind: "success",
      id: "cop-charter-draft",
      apply: () => {},
      revert: () => {
        write((row, at) => ({
          ...row,
          sections: removeDraftLines(charterOf(row), added),
          updatedAt: at,
        }));
      },
    });
    return [];
  };

  return (
    <div className="space-y-3">
      {/* Amr's own line, only while Ask Amr will send (W172 says what goes). */}
      {(ai.available || ai.reason === "loading") && (
        <p className="text-sm text-sub">
          Amr suggests lines from the community&apos;s name, kind and brief, and what the charter
          already says. Nothing is added until you accept it.
        </p>
      )}
      <div ref={buttonWrap} className="space-y-2">
        <AiButton
          task={communityCharterTask}
          label="Ask Amr to draft the charter"
          fallbackLabel="Draft without AI"
          disabledReason={draftRoom(sections) ? null : "Every section is full."}
          input={() => charterDraftInputFor(read() ?? c)}
          onResult={(data, meta) => {
            const cur = read() ?? c;
            const { lines, dropped } = draftLinesFor(
              CHARTER_DRAFT_FORMAT,
              charterOf(cur),
              data.items.map((i) => ({
                sectionId: i.section,
                text: cutText(oneLine(i.text), COMMUNITY_ITEM_MAX),
              }))
            );
            setNote(null);
            setOffer({ lines, dropped, source: meta.source });
          }}
        />
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{COMMUNITY_CHARTER_AI_LINE}</p>
        )}
      </div>
      {offer && offer.lines.length === 0 && (
        <p role="status" className="text-sm text-sub">
          Nothing new to add: the charter already holds these lines, or has no room.
        </p>
      )}
      {offer && offer.dropped > 0 && (
        <p className="text-sm text-sub">
          {plural(offer.dropped, "drafted line")} didn&apos;t fit the charter and{" "}
          {offer.dropped === 1 ? "was" : "were"} left out.
        </p>
      )}
      {offer && offer.lines.length > 0 && (
        <AiSuggestions<DraftLine>
          items={offer.lines}
          source={offer.source}
          title="Amr's draft"
          render={(line) => ({
            title: line.text,
            detail: charterSection(line.sectionId)?.label ?? line.sectionId,
          })}
          itemKey={(line) => `${line.sectionId}\u0000${line.text}`}
          onAccept={(line) => accept([line]).length === 0}
          onAcceptAll={(lines) => accept(lines)}
          onDismiss={() => setOffer(null)}
          returnFocus={() => buttonWrap.current?.querySelector<HTMLButtonElement>("button") ?? null}
        />
      )}
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}

export function CharterTab({ handle }: { handle: CommunityHandle }) {
  const { community: c, write, log } = handle;
  const sections = charterOf(c);
  const gaps = charterGapLines(sections);

  const writeSection = (sectionId: string, next: SectionItem[]): string | void => {
    const w = write((cur, now) => ({
      ...cur,
      sections: { ...charterOf(cur), [sectionId]: next },
      updatedAt: now,
    }));
    if (!w.ok) return w.message ?? undefined;
    log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
  };

  return (
    <div className="space-y-4 @container">
      <Details handle={handle} />
      <DraftPanel handle={handle} />
      {gaps.length > 0 && (
        <div className="rounded-md border border-border bg-card p-3">
          <h3 className="text-sm font-semibold text-text">Still to write</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-sub">
            {gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 @[40rem]:grid-cols-2">
        {CHARTER_FORMAT.sections.map((def) => (
          <SectionItemsCard<SectionItem>
            key={`${c.id}:${def.id}`}
            def={def}
            art={CHARTER_ART[def.id]}
            items={sections[def.id]}
            itemMax={COMMUNITY_ITEM_MAX}
            onChange={(next) => writeSection(def.id, next)}
            update={(fn) => {
              const w = write((cur, now) => {
                const all = charterOf(cur);
                return {
                  ...cur,
                  sections: { ...all, [def.id]: fn(all[def.id] ?? []) },
                  updatedAt: now,
                };
              });
              if (!w.ok) return w.message ?? undefined;
              log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
            }}
            className="min-w-0"
          />
        ))}
      </div>
      <SectionCreditLine credit={CHARTER_CREDIT} />
    </div>
  );
}
