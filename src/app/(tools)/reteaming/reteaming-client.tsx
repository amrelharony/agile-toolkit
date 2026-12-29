"use client";

/**
 * Reteaming: plan and follow a change to who is in which team, from one
 * person joining to a split or a merge. Pick one of five patterns, put the
 * people on the board (their team before and after), work through the
 * checklist (the pattern's lines, your own, or Amr's), then mark it done,
 * apply it to the team map (Team Types) and check in on how the new teams
 * settle.
 *
 * Changes live in the workspace (reteamings), so Amr, the hand-off route
 * and the next steps read the same records. `?reteaming=<id>` opens one
 * (the Decision Log's link back); `?team=<id>` (Team Types' Plan a change)
 * starts one with that map team. Both are read, then dropped.
 *
 * Store writes stamp nothing: each change stamps `updatedAt` here. Example
 * changes carry example ids: Clear example removes them (with Undo), they
 * are never sent or applied, and changes to them aren't logged.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Split } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { useAnnounce } from "@/components/a11y/live-announcer";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { Button } from "@/components/ui/button";
import { useClientToday } from "@/hooks/use-client-today";
import { RETEAMING_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_RETEAMING } from "@/lib/mascot/pictures/reteaming";
import { knownTeamNames } from "@/lib/org/team-names";
import { readOrgTeams } from "@/lib/org/teams";
import {
  RETEAMING_TOO_BIG,
  STATUS_LABELS,
  blankReteaming,
  dayLabel,
  fitsRow,
  newReteamingId,
  normalizeReteaming,
  readReteamings,
} from "@/lib/reteaming/model";
import { patternOf } from "@/lib/reteaming/patterns";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Reteaming } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import { PatternMark } from "./change-picture";
import { reteamingToMarkdown } from "./markdown";
import type { ReteamingHandle, ReteamingWrite } from "./reteaming-handle";
import { ReteamingView } from "./reteaming-view";
import { StartReteaming, type StartDraft, type StartValues } from "./start-form";
import { cantLoad } from "@/lib/utils/cant-load";
import { ListBeside } from "@/components/shared/list-beside";

const TOOL_ID = "reteaming";
const NONE: readonly never[] = [];

const ws = () => useWorkspaceStore.getState();
const fresh = (id: string) => normalizeReteaming((ws().reteamings ?? []).find((r) => r.id === id));
const nowIso = () => new Date().toISOString();
const short = (s: string, max = 40) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/** A file name's part from a title. */
function slugOf(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "change";
}

export function ReteamingClient() {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.reteamings) ?? NONE;
  const reteamings = useMemo(() => readReteamings(stored), [stored]);
  const storedTeams = useWorkspaceStore((s) => s.orgTeams) ?? NONE;
  const orgTeams = useMemo(() => readOrgTeams(storedTeams), [storedTeams]);
  const sosEntries = useWorkspaceStore((s) => s.sosEntries);
  const dependencyMaps = useWorkspaceStore((s) => s.dependencyMaps);
  const teamName = useWorkspaceStore((s) => s.teamName);
  const knownTeams = useMemo(
    () => knownTeamNames({ orgTeams, sosEntries, dependencyMaps, teamName }),
    [orgTeams, sosEntries, dependencyMaps, teamName]
  );
  const today = useClientToday();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The start form: open with what it starts from, or closed (null). */
  const [creating, setCreating] = useState<Partial<StartDraft> | null>(null);
  const [startKey, setStartKey] = useState(0);
  const headingRef = useRef<HTMLSpanElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const focus = useRef<"shown" | "start" | null>(null);

  const select = (id: string | null) => {
    focus.current = "shown";
    setSelectedId(id);
  };

  const openFromUrl = useCallback((params: URLSearchParams) => {
    const id = params.get("reteaming");
    if (id) {
      dropSearchParam("reteaming");
      setSelectedId(id);
      setCreating(null);
      focus.current = "shown";
    }
    const team = params.get("team");
    if (team) {
      dropSearchParam("team");
      const onMap = readOrgTeams(ws().orgTeams).find((t) => t.id === team);
      setCreating(onMap ? { teams: [onMap.name] } : {});
      setStartKey((n) => n + 1);
      focus.current = "start";
    }
  }, []);

  const selected = reteamings.find((r) => r.id === selectedId) ?? reteamings[0] ?? null;
  // Pin what shows: with nothing picked the newest change shows, and stays
  // shown when another tab or Amr re-sorts the list.
  if (hydrated && selected && selected.id !== selectedId) setSelectedId(selected.id);
  const example = hasExampleItems(reteamings);

  useEffect(() => {
    const want = focus.current;
    if (!want) return;
    focus.current = null;
    const target =
      want === "start"
        ? startRef.current?.querySelector<HTMLElement>("button, input, textarea")
        : (headingRef.current ??
          startRef.current?.querySelector<HTMLElement>("button, input, textarea"));
    target?.focus();
  });

  const logFor = useCallback(
    (id: string) => (action: string, payload?: Record<string, unknown>) => {
      if (!isExampleId(id)) log(action, payload);
    },
    [log]
  );

  const handleFor = useCallback(
    (r: Reteaming): ReteamingHandle => ({
      reteaming: r,
      example: isExampleId(r.id),
      read: () => fresh(r.id),
      write: (fn): ReteamingWrite => {
        const cur = fresh(r.id);
        if (!cur) return { ok: false, message: "This change isn't here any more." };
        const at = nowIso();
        const changed = fn(cur, at);
        if (!changed || changed === cur) return { ok: false, message: null };
        const next = { ...changed, updatedAt: at };
        if (!fitsRow(next)) return { ok: false, message: RETEAMING_TOO_BIG };
        ws().upsertReteaming(next);
        return { ok: true, reteaming: next };
      },
      log: logFor(r.id),
    }),
    [logFor]
  );

  const create = (values: StartValues) => {
    const r = blankReteaming({
      id: newReteamingId(),
      pattern: values.pattern,
      values,
      now: nowIso(),
    });
    ws().upsertReteaming(r);
    log(RETEAMING_ACTIONS.RETEAMING_CREATED, { pattern: r.pattern });
    setCreating(null);
    select(r.id);
    announce(`Started “${short(r.title)}”, ${patternOf(r.pattern).name}.`);
  };

  const remove = (r: Reteaming) => {
    const at = reteamings.findIndex((x) => x.id === r.id);
    const neighbour = reteamings[at + 1] ?? reteamings[at - 1];
    const saved = (ws().reteamings ?? []).find((x) => x.id === r.id) ?? r;
    undoable({
      label: `Deleted “${short(r.title)}”`,
      id: `reteaming-delete-${r.id}`,
      apply: () => {
        ws().removeReteaming(r.id);
        if (!isExampleId(r.id)) {
          log(RETEAMING_ACTIONS.RETEAMING_REMOVED, { pattern: r.pattern });
        }
      },
      revert: () => {
        if (!(ws().reteamings ?? []).some((x) => x.id === r.id)) ws().upsertReteaming(saved);
        setSelectedId(r.id);
      },
    });
    if (neighbour) select(neighbour.id);
    else {
      setSelectedId(null);
      focus.current = "start";
    }
  };

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    void import("./example").then(({ buildExample }) => {
      for (const r of buildExample(today || new Date().toISOString().slice(0, 10))) {
        ws().upsertReteaming(r);
      }
      setSelectedId(null);
    }, cantLoad("the example"));
  const clearExample = () => {
    let removed: Reteaming[] = [];
    undoable({
      label: "Cleared the example",
      id: "reteaming-clear-example",
      apply: () => {
        removed = (ws().reteamings ?? []).filter((r) => isExampleId(r.id));
        for (const r of removed) ws().removeReteaming(r.id);
      },
      revert: () => {
        const kept = ws().reteamings ?? [];
        for (const r of removed) if (!kept.some((x) => x.id === r.id)) ws().upsertReteaming(r);
      },
    });
    focusAfterClearingExample();
  };

  const markdown = reteamingToMarkdown(selected);

  const startCard = (
    <SectionCard title="Plan a team change" icon={Plus}>
      <div ref={startRef}>
        <StartReteaming
          key={startKey}
          initial={creating ?? undefined}
          knownTeams={knownTeams}
          onStart={create}
          onCancel={reteamings.length > 0 ? () => setCreating(null) : undefined}
        />
      </div>
    </SectionCard>
  );

  return (
    <ToolPageWrapper
      toolId="reteaming"
      title="Reteaming"
      description="A team change planned: who moves, a checklist and how the teams settle."
      nextStep={{ preview: example }}
    >
      <OnSearchParams onChange={openFromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading team changes…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {example && <ExampleNotice onClear={clearExample} />}
          {reteamings.length === 0 ? (
            <>
              <EmptyState
                picture={AMR_RETEAMING}
                icon={Split}
                action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
              >
                No team change planned. Pick a pattern below, or load an example.
              </EmptyState>
              {startCard}
            </>
          ) : (
            <ListBeside>
              <nav aria-label="Team changes" className="min-w-0 space-y-2">
                <ul className="space-y-1.5">
                  {reteamings.map((r) => {
                    const current = selected?.id === r.id;
                    return (
                      <li key={r.id}>
                        <button
                          type="button"
                          aria-current={current ? "true" : undefined}
                          onClick={() => {
                            setCreating(null);
                            select(r.id);
                          }}
                          className={cn(
                            "flex w-full min-w-0 items-start gap-3 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                            current
                              ? "border-2 border-accent bg-accent/10"
                              : "border-border bg-card hover:border-accent/40"
                          )}
                        >
                          <PatternMark r={r} className="h-9 w-9" />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm font-medium text-text">
                              {r.title}
                            </span>
                            <span className="block text-xs text-sub">
                              {[
                                patternOf(r.pattern).name,
                                STATUS_LABELS[r.status],
                                dayLabel(r.date),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {creating === null && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-touch-coarse w-full gap-1.5"
                    onClick={() => {
                      setCreating({});
                      setStartKey((n) => n + 1);
                      focus.current = "start";
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    New change
                  </Button>
                )}
              </nav>
              <div className="min-w-0 space-y-4">
                {creating !== null && startCard}
                {selected && (
                  <section aria-labelledby={`${selected.id}-heading`} className="min-w-0 space-y-3">
                    <h2
                      id={`${selected.id}-heading`}
                      className="flex items-center gap-4 text-lg font-semibold text-text"
                    >
                      <PatternMark r={selected} />
                      <span
                        ref={headingRef}
                        tabIndex={-1}
                        className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {selected.title}
                      </span>
                    </h2>
                    <ReteamingView
                      key={selected.id}
                      handle={handleFor(selected)}
                      all={reteamings}
                      orgTeams={orgTeams}
                      today={today}
                      onRemove={() => remove(selected)}
                    />
                  </section>
                )}
              </div>
            </ListBeside>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <ExportButton
              filename={`reteaming-${slugOf(selected?.title ?? "")}`}
              markdown={markdown}
              clipboardText={markdown}
            />
          </div>
        </div>
      )}
    </ToolPageWrapper>
  );
}
