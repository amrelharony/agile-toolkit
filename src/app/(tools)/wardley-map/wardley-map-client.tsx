"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { StatCard } from "@/components/shared/stat-card";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";
import { generateWardleyMapPrompts } from "@/lib/ai-prompts/wardley-map";
import { NO_VALUE } from "@/lib/charts/chart-text";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { WARDLEY_ACTIONS } from "@/lib/history/event-actions";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace } from "@/lib/stores/workspace-types";
import { focusSoon } from "@/lib/utils/focus-soon";
import { focusFirstInvalid, parseNumber } from "@/lib/utils/form";
import { itemKey } from "@/lib/utils/put-back-doc";
import { putBackList } from "@/lib/utils/put-back-list";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { toast } from "@/lib/utils/toast";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { isMetric, metricProblem } from "@/lib/metrics/validate";
import { InkArt } from "@/components/ink/ink-art";
import { Ruler } from "@/components/ink/ruler";
import { COMPONENT, LINKED, TAP } from "@/lib/ink/drawings/options/wardley-map";
import { STAGE_ART, evolutionStage } from "./stages";
import { WardleyPlot } from "./wardley-plot";

interface Component {
  id: string;
  name: string;
  /** 0 = Genesis, 1 = Commodity (X axis). */
  evolution: number;
  /** 0 = invisible to user, 1 = highly visible to user (Y axis). */
  visibility: number;
  description?: string;
}

interface Link {
  id: string;
  fromId: string;
  toId: string;
}

interface State {
  components: Component[];
  links: Link[];
}

const DEFAULT_STATE: State = { components: [], links: [] };

const WM_ID = "wardleyMap:current"; // MUST match WM_ID in wardley-map.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// writes round-trip into the UI. Drop-in [state, setState] (structural types).
function useWardleyMap(): [State, (u: State | ((p: State) => State)) => void] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.wardleyMaps ?? []).find((d) => d.id === WM_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertWardleyMap);
  const state: State = doc ? { components: doc.components, links: doc.links } : DEFAULT_STATE;
  const setState = (u: State | ((p: State) => State)) => {
    const cur = (useWorkspaceStore.getState().wardleyMaps ?? []).find((d) => d.id === WM_ID);
    const curState: State = cur ? { components: cur.components, links: cur.links } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: WM_ID, components: next.components, links: next.links });
  };
  return [state, setState];
}

function newId(): string {
  return crypto.randomUUID();
}

/**
 * Why a 0–1 coordinate as typed can't be stored, or null when it can (0 and
 * 1 included): blank asks for a value, anything else outside 0–1 gets the
 * shared rule's message (lib/metrics/validate, as Stacey Matrix's axes).
 * Never a clamp or a 0.5 stand-in: 7 was stored as 1, a blank as 0.5 (in
 * the add form) or 0 (in a component's row), placing it where nobody chose.
 */
function coordinateError(raw: string): string | null {
  const n = parseNumber(raw);
  if (n === undefined) return "Enter a number from 0 to 1.";
  return metricProblem("fraction", n);
}

interface NumDraftInputProps {
  value: number;
  onCommit: (n: number) => void;
  ariaLabel: string;
}

/**
 * 0-1 numeric input with string draft + commit-on-blur. Keeps NaN/partial
 * typing out of state. A blank or out-of-range draft is not committed: it
 * stays, with the reason under the field, until it is fixed (the message
 * follows the typing) or the stored value changes. Only what was typed here is
 * committed: passing through with Tab would round 0.249 to the 0.25 shown, and
 * log a move nobody made.
 */
function NumDraftInput({ value, onCommit, ariaLabel }: NumDraftInputProps) {
  const [draft, setDraft] = useState(value.toFixed(2));
  const [refused, setRefused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const typedRef = useRef(false);
  const lastCommittedRef = useRef(value);
  const errorId = useId();
  useEffect(() => {
    // Don't clobber the user's in-progress typing. If the field is focused,
    // we trust the local draft until blur. Also skip syncing when the
    // upstream value already matches what we last committed.
    if (typeof document !== "undefined" && document.activeElement === inputRef.current) {
      return;
    }
    if (value === lastCommittedRef.current) return;
    setDraft(value.toFixed(2));
    setRefused(false);
    typedRef.current = false;
    lastCommittedRef.current = value;
  }, [value]);
  const error = refused ? coordinateError(draft) : null;
  return (
    <div className="flex flex-col">
      <Input
        ref={inputRef}
        type="number"
        min={0}
        max={1}
        step={0.05}
        value={draft}
        onChange={(e) => {
          typedRef.current = true;
          setDraft(e.target.value);
        }}
        onBlur={() => {
          if (!typedRef.current) {
            lastCommittedRef.current = value;
            setDraft(value.toFixed(2));
            return;
          }
          const next = parseNumber(draft);
          if (!isMetric("fraction", next)) {
            setRefused(true);
            return;
          }
          setRefused(false);
          typedRef.current = false;
          lastCommittedRef.current = next;
          if (next !== value) onCommit(next);
          setDraft(next.toFixed(2));
        }}
        className="h-8 w-20 bg-bg border-border text-xs font-data"
        aria-label={ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <p id={errorId} className="mt-1 max-w-[10rem] text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function WardleyMapClient() {
  const [state, setState] = useWardleyMap();
  const [draft, setDraft] = useState({
    name: "",
    evolution: "0.50",
    visibility: "0.50",
    description: "",
  });
  const [linkDraft, setLinkDraft] = useState({ fromId: "", toId: "" });
  const { log } = useHistoryLogger("wardley-map");
  // Failed Add attempts: from the first one, each coordinate shows why it
  // can't be stored, the messages follow the typing, and the first such
  // field has focus.
  const addFormRef = useRef<HTMLDivElement>(null);
  const linkFromRef = useRef<HTMLButtonElement>(null);
  const nameBox = () => addFormRef.current?.querySelector("input");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(addFormRef.current);
  }, [attempt]);
  const errors =
    attempt > 0
      ? {
          evolution: coordinateError(draft.evolution),
          visibility: coordinateError(draft.visibility),
        }
      : { evolution: null, visibility: null };
  const errorId = useId();

  const addComponent = () => {
    const name = draft.name.trim();
    if (!name) return;
    // 0 is a value (Genesis, pure infrastructure), never a blank. Nothing is
    // added or logged while a coordinate is blank or outside 0–1, and what
    // was typed stays to be fixed.
    const evolution = parseNumber(draft.evolution);
    const visibility = parseNumber(draft.visibility);
    if (!isMetric("fraction", evolution) || !isMetric("fraction", visibility)) {
      setAttempt((n) => n + 1);
      return;
    }
    const description = draft.description.trim() || undefined;
    const c: Component = {
      id: newId(),
      name,
      evolution,
      visibility,
      description,
    };
    setState((s) => ({ ...s, components: [...s.components, c] }));
    log(WARDLEY_ACTIONS.COMPONENT_ADDED, {
      componentId: c.id,
      name: c.name,
      evolution: c.evolution,
      visibility: c.visibility,
      description,
    });
    setDraft({
      name: "",
      evolution: "0.50",
      visibility: "0.50",
      description: "",
    });
    setAttempt(0);
    // The button is off until the next name is typed: go to the box for it.
    focusSoon(nameBox);
  };

  const removeComponent = (id: string) => {
    const c = state.components.find((x) => x.id === id);
    const linked = validLinks.filter((l) => l.fromId === id || l.toId === id).length;
    let was = DEFAULT_STATE;
    let left = DEFAULT_STATE;
    undoable({
      label: `Removed “${c?.name ?? ""}”${
        linked > 0 ? ` and its ${linked === 1 ? "link" : `${linked} links`}` : ""
      }`,
      apply: () =>
        setState((s) => {
          was = s;
          left = {
            components: s.components.filter((x) => x.id !== id),
            // Drop any links that reference the deleted component.
            links: s.links.filter((l) => l.fromId !== id && l.toId !== id),
          };
          return left;
        }),
      revert: () =>
        setState((s) => ({
          components: putBackList(s.components, was.components, left.components, itemKey),
          links: putBackList(s.links, was.links, left.links, itemKey),
        })),
    });
    // A link being made with it can't be: it would join nothing.
    setLinkDraft((d) => ({
      fromId: d.fromId === id ? "" : d.fromId,
      toId: d.toId === id ? "" : d.toId,
    }));
    log(WARDLEY_ACTIONS.COMPONENT_REMOVED, {
      componentId: id,
      name: c?.name,
    });
  };

  const moveComponent = (id: string, patch: { evolution?: number; visibility?: number }) => {
    setState((s) => ({
      ...s,
      components: s.components.map((c) =>
        c.id === id
          ? {
              ...c,
              evolution: patch.evolution ?? c.evolution,
              visibility: patch.visibility ?? c.visibility,
            }
          : c
      ),
    }));
    log(WARDLEY_ACTIONS.COMPONENT_MOVED, {
      componentId: id,
      ...patch,
    });
  };

  const addLink = () => {
    const { fromId, toId } = linkDraft;
    if (!fromId || !toId || fromId === toId) return;
    if (state.links.some((l) => l.fromId === fromId && l.toId === toId)) {
      toast.error(
        `“${componentById(fromId)?.name ?? ""}” is already linked to “${componentById(toId)?.name ?? ""}”.`
      );
      return;
    }
    const l: Link = { id: newId(), fromId, toId };
    setState((s) => ({ ...s, links: [...s.links, l] }));
    log(WARDLEY_ACTIONS.LINK_ADDED, {
      linkId: l.id,
      fromId,
      toId,
    });
    setLinkDraft({ fromId: "", toId: "" });
    focusSoon(() => linkFromRef.current);
  };

  const removeLink = (id: string) => {
    const l = state.links.find((x) => x.id === id);
    const nameOf = (end: string | undefined) => (end && componentById(end)?.name) ?? "";
    removeWithUndo<Link>({
      label: `Removed the link “${nameOf(l?.fromId)}” → “${nameOf(l?.toId)}”`,
      update: (fn) => setState((s) => ({ ...s, links: fn(s.links) })),
      match: (x) => x.id === id,
    });
    log(WARDLEY_ACTIONS.LINK_REMOVED, { linkId: id });
  };

  const validLinks = useMemo(() => {
    const ids = new Set(state.components.map((c) => c.id));
    return state.links.filter((l) => ids.has(l.fromId) && ids.has(l.toId));
  }, [state.components, state.links]);

  const stats = useMemo(() => {
    const commodity = state.components.filter((c) => c.evolution >= 0.75).length;
    const avgEvo =
      state.components.length === 0
        ? 0
        : state.components.reduce((s, c) => s + c.evolution, 0) / state.components.length;
    return {
      total: state.components.length,
      commodity,
      avgEvo,
      links: validLinks.length,
    };
  }, [state.components, validLinks]);

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Wardley Map Canvas",
      prompts: generateWardleyMapPrompts(
        {
          components: state.components,
          links: validLinks,
        },
        workspace
      ),
    }),
    [state.components, validLinks, workspace]
  );

  const componentById = (id: string) => state.components.find((c) => c.id === id);

  // Where the form's numbers would put the next component; none while either
  // is blank or outside 0–1.
  const [nextEvolution, nextVisibility] = [draft.evolution, draft.visibility].map(parseNumber);
  const next =
    isMetric("fraction", nextEvolution) && isMetric("fraction", nextVisibility)
      ? { evolution: nextEvolution, visibility: nextVisibility }
      : null;

  return (
    <ToolPageWrapper
      toolId="wardley-map"
      title="Wardley Map Canvas"
      description="Plot components on visibility × evolution. Add links to draw the value chain. Use numeric inputs to position; quadrant guides show Genesis → Custom → Product → Commodity."
      category="Workshops & Facilitation"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="wardley-map"
          csvData={{
            headers: [
              "Type",
              "Name / From",
              "To",
              "Evolution",
              "Visibility",
              "Stage",
              "Description",
            ],
            rows: [
              ...state.components.map(
                (c) =>
                  [
                    "component",
                    c.name,
                    "",
                    c.evolution.toFixed(2),
                    c.visibility.toFixed(2),
                    evolutionStage(c.evolution),
                    c.description ?? "",
                  ] as (string | number)[]
              ),
              ...validLinks.map(
                (l) =>
                  [
                    "link",
                    componentById(l.fromId)?.name ?? l.fromId,
                    componentById(l.toId)?.name ?? l.toId,
                    "",
                    "",
                    "",
                    "",
                  ] as (string | number)[]
              ),
            ],
          }}
          jsonData={state}
        />
      </ActionRow>

      <KpiGrid cols={4} gap="lg">
        <StatCard
          variant="compact"
          art={COMPONENT}
          label="Components"
          value={stats.total}
          valueClassName="text-accent"
        />
        <StatCard variant="compact" art={LINKED} label="Links" value={stats.links} />
        <StatCard
          variant="compact"
          art={TAP}
          label="Commodity"
          value={stats.commodity}
          hint="evolution ≥ 0.75"
        />
        <StatCard
          variant="compact"
          label="Avg evolution"
          value={
            <>
              {stats.total === 0 ? NO_VALUE : stats.avgEvo.toFixed(2)}
              {/* The four stages as equal lengths, and where the average stands. */}
              <Ruler
                min={0}
                max={1}
                ticks={4}
                marks={
                  stats.total > 0 && Number.isFinite(stats.avgEvo)
                    ? [{ kind: "flag", at: stats.avgEvo }]
                    : []
                }
                className="mt-0.5 px-1"
              />
            </>
          }
        />
      </KpiGrid>

      {/* Canvas + add */}
      <div className="@container">
        <div className="grid grid-cols-1 items-start gap-4 mb-6 @[52rem]:grid-cols-[minmax(0,1fr)_18rem]">
          <Card className="bg-surface border-border print:break-inside-avoid">
            <CardContent className="p-3 sm:p-4">
              <WardleyPlot components={state.components} links={validLinks} next={next} />
            </CardContent>
          </Card>

          {/* Add-component form */}
          <Card className="bg-surface border-border">
            <CardContent ref={addFormRef} className="p-4 space-y-2">
              <div className="text-sm font-semibold text-text">Add component</div>
              {/* Disabled until hydration: values typed earlier would be lost. */}
              <ReadyFieldset className="space-y-2">
                <Input
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && addComponent()}
                  placeholder="Component name"
                  className="bg-bg border-border"
                  aria-label="Component name"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="wardley-evolution"
                      className="text-xs uppercase tracking-wider text-sub"
                    >
                      Evolution (0-1)
                    </label>
                    <Input
                      id="wardley-evolution"
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={draft.evolution}
                      onChange={(e) => setDraft((d) => ({ ...d, evolution: e.target.value }))}
                      className="bg-bg border-border font-data"
                      aria-invalid={errors.evolution ? true : undefined}
                      aria-describedby={errors.evolution ? `${errorId}-evolution` : undefined}
                    />
                    {errors.evolution && (
                      <p
                        id={`${errorId}-evolution`}
                        className="mt-1 text-xs text-danger"
                        role="alert"
                      >
                        {errors.evolution}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="wardley-visibility"
                      className="text-xs uppercase tracking-wider text-sub"
                    >
                      Visibility (0-1)
                    </label>
                    <Input
                      id="wardley-visibility"
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={draft.visibility}
                      onChange={(e) => setDraft((d) => ({ ...d, visibility: e.target.value }))}
                      className="bg-bg border-border font-data"
                      aria-invalid={errors.visibility ? true : undefined}
                      aria-describedby={errors.visibility ? `${errorId}-visibility` : undefined}
                    />
                    {errors.visibility && (
                      <p
                        id={`${errorId}-visibility`}
                        className="mt-1 text-xs text-danger"
                        role="alert"
                      >
                        {errors.visibility}
                      </p>
                    )}
                  </div>
                </div>
                <Textarea
                  value={draft.description}
                  onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                  placeholder="Description (optional)..."
                  rows={2}
                  className="bg-bg border-border resize-none text-xs"
                  aria-label="Description"
                />
                <Button
                  onClick={addComponent}
                  disabled={!draft.name.trim()}
                  className="gap-2 bg-accent text-bg hover:bg-accent/90 disabled:opacity-50 w-full"
                >
                  <Plus className="w-4 h-4" />
                  Add component
                </Button>
              </ReadyFieldset>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Component list — edit position numerically */}
      {state.components.length > 0 && (
        <Card className="bg-surface border-border mb-6">
          <CardContent className="p-4">
            <div className="text-sm font-semibold text-text mb-2">Components</div>
            <ul className="space-y-2">
              {state.components.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center gap-2 rounded border border-border bg-bg p-2"
                >
                  <InkArt
                    drawing={STAGE_ART[evolutionStage(c.evolution)]}
                    still
                    className="h-9 w-9 shrink-0"
                  />
                  <div className="flex-1 min-w-[140px]">
                    <div className="text-sm text-text">{c.name}</div>
                    <div className="text-xs text-sub uppercase tracking-wider">
                      {evolutionStage(c.evolution)}
                    </div>
                    {c.description && (
                      <div className="text-xs text-sub mt-0.5 break-words">{c.description}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs uppercase tracking-wider text-sub">evo</span>
                    <NumDraftInput
                      value={c.evolution}
                      onCommit={(n) => moveComponent(c.id, { evolution: n })}
                      ariaLabel={`Evolution for ${c.name}`}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs uppercase tracking-wider text-sub">vis</span>
                    <NumDraftInput
                      value={c.visibility}
                      onCommit={(n) => moveComponent(c.id, { visibility: n })}
                      ariaLabel={`Visibility for ${c.name}`}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    data-remove-row
                    onClick={(e) =>
                      removeFocusedRow(e.currentTarget, () => removeComponent(c.id), nameBox)
                    }
                    className="text-sub hover:text-danger md:h-7 md:w-7 p-0 flex-shrink-0"
                    aria-label={`Remove ${c.name}`}
                  >
                    <Trash2 className="w-4 h-4 md:w-3.5 md:h-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Add link */}
      {state.components.length >= 2 && (
        <Card className="bg-surface border-border mb-6">
          <CardContent className="p-4 space-y-2">
            <div className="text-sm font-semibold text-text">Add link</div>
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
              <Select
                value={linkDraft.fromId || undefined}
                onValueChange={(v) => setLinkDraft((p) => ({ ...p, fromId: v }))}
              >
                <SelectTrigger
                  ref={linkFromRef}
                  className="bg-bg border-border"
                  aria-label="From component"
                >
                  <SelectValue placeholder="From..." />
                </SelectTrigger>
                <SelectContent>
                  {state.components.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={linkDraft.toId || undefined}
                onValueChange={(v) => setLinkDraft((p) => ({ ...p, toId: v }))}
              >
                <SelectTrigger className="bg-bg border-border" aria-label="To component">
                  <SelectValue placeholder="To..." />
                </SelectTrigger>
                <SelectContent>
                  {state.components.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                onClick={addLink}
                disabled={
                  !linkDraft.fromId || !linkDraft.toId || linkDraft.fromId === linkDraft.toId
                }
                className="gap-2 bg-accent text-bg hover:bg-accent/90 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                Link
              </Button>
            </div>
            {validLinks.length > 0 && (
              <ul className="space-y-1 pt-2">
                {validLinks.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 text-xs text-text">
                    <span className="min-w-0">
                      {componentById(l.fromId)?.name} → {componentById(l.toId)?.name}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-remove-row
                      onClick={(e) =>
                        removeFocusedRow(
                          e.currentTarget,
                          () => removeLink(l.id),
                          () => linkFromRef.current
                        )
                      }
                      className="text-sub hover:text-danger md:h-6 md:w-6 p-0 ml-auto flex-shrink-0"
                      aria-label={`Remove link ${componentById(l.fromId)?.name ?? ""} to ${
                        componentById(l.toId)?.name ?? ""
                      }`}
                    >
                      <Trash2 className="w-4 h-4 md:w-3 md:h-3" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </ToolPageWrapper>
  );
}
