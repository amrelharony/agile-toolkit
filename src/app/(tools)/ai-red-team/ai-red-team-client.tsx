"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { ScanSearch, Plus, Trash2, CheckCircle2, Beaker, RotateCcw } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { ExportButton } from "@/components/shared/export-button";
import { LongText } from "@/components/shared/long-text";
import { part } from "@/components/shared/page-part";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { turnOf } from "@/components/ink/heading-icon";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import type { RedTeamFinding, Workspace } from "@/lib/stores/workspace-types";
import { generateAIRedTeamPrompts } from "@/lib/ai-prompts/ai-red-team";
import {
  ATTACK_STATE_LABEL,
  attackState,
  countAttacks,
  parseTries,
  triesOf,
  triesText,
  type AttackState,
} from "@/lib/red-team/findings";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AI_RED_TEAM_ACTIONS } from "@/lib/history/event-actions";
import { focusSoon } from "@/lib/utils/focus-soon";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { emitSignal } from "@/lib/signals/signal-bus";
import { useActiveLlm } from "@/lib/llm/use-active-llm";
import { savedDay } from "@/lib/utils/formatters";
import { AttackLock, TILE_ART, TryTally } from "./attack-marks";
import { SeverityTag } from "@/components/ink/severity-tag";

// Lazy-load — adapter chunks stay async, so users who only log findings
// manually never pay the BYOK runtime cost.
const AiRunPanel = dynamic(
  part(() => import("@/components/shared/ai-run-panel")),
  {
    ssr: false,
    loading: () => (
      <div className="text-xs text-sub p-2 border border-border rounded">Loading panel…</div>
    ),
  }
);

const SEVERITIES: RedTeamFinding["severity"][] = ["low", "medium", "high", "critical"];
/** Fixed is where an attack ends, so it gets the stamp. */
const STATE_LOOK: Record<AttackState, string> = {
  open: "text-xs font-bold text-danger",
  fixed: "ink-stamp text-success",
  stopped: "text-xs font-bold text-sub",
};

/** The resolve and reopen buttons take each other's place under this id. */
const resolveActionId = (id: string) => `finding-resolve-${id}`;

/** The finding as the store has it now: another tab may have changed it since the last render. */
const stored = (id: string) =>
  (useWorkspaceStore.getState().redTeamFindings ?? []).find((x) => x.id === id);

export function AIRedTeamClient() {
  const list = useWorkspaceStore((s) => s.redTeamFindings ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertRedTeamFinding);
  const removeOne = useWorkspaceStore((s) => s.removeRedTeamFinding);
  const { log } = useHistoryLogger("ai-red-team");
  const exportRef = useRef<HTMLDivElement>(null);

  const [vector, setVector] = useState("");
  const [prompt, setPrompt] = useState("");
  const [successful, setSuccessful] = useState(false);
  const [tries, setTries] = useState("1");
  const triesCount = parseTries(tries);
  const [severity, setSeverity] = useState<RedTeamFinding["severity"]>("medium");
  // Inline live-probe expander. Off by default — clicking the BYOK test
  // button toggles the panel below the prompt textarea.
  const [probeOpen, setProbeOpen] = useState(false);
  const llm = useActiveLlm();
  const needs = useRequiredBoxes(exportRef, { vector }, { vector: "Enter the attack vector." });

  function add() {
    // The tries box says itself what it takes, from the first wrong key.
    if (!needs.filled() || triesCount === null) return;
    const item: RedTeamFinding = {
      id: crypto.randomUUID(),
      attackVector: vector.trim(),
      promptUsed: prompt.trim() || undefined,
      successful,
      tries: triesCount,
      severity,
      loggedAt: new Date().toISOString(),
    };
    upsert(item);
    log(AI_RED_TEAM_ACTIONS.FINDING_LOGGED, {
      vector: item.attackVector,
      successful: item.successful,
    });
    emitSignal({
      kind: "redTeam.findingOpened",
      at: item.loggedAt,
      toolId: "ai-red-team",
      payload: item,
    });
    setVector("");
    setPrompt("");
    setSuccessful(false);
    setTries("1");
    setSeverity("medium");
  }

  function resolve(id: string) {
    const item = stored(id);
    if (!item) return;
    const next: RedTeamFinding = { ...item, resolvedAt: new Date().toISOString() };
    upsert(next);
    log(AI_RED_TEAM_ACTIONS.FINDING_RESOLVED, { id });
    // R5: drop the user-typed `promptUsed` from the emitted signal —
    // it's a potentially-sensitive attack prompt and downstream
    // subscribers (analytics, console loggers) shouldn't see it.
    emitSignal({
      kind: "redTeam.findingClosed",
      at: next.resolvedAt!,
      toolId: "ai-red-team",
      payload: { id: next.id, severity: next.severity, attackVector: next.attackVector },
    });
    focusSoon(() => document.getElementById(resolveActionId(id)));
  }

  /** Back to open, for one resolved by mistake or a hole that is back. Its mitigation stays. */
  function reopen(id: string) {
    const item = stored(id);
    if (!item?.resolvedAt) return;
    const { resolvedAt: _resolvedAt, ...rest } = item;
    void _resolvedAt;
    upsert(rest);
    log(AI_RED_TEAM_ACTIONS.FINDING_REOPENED, { id });
    focusSoon(() => document.getElementById(resolveActionId(id)));
  }

  /** What closes the hole: the export and the agent had a place for it, the page none. */
  function saveMitigation(id: string, text: string) {
    const item = stored(id);
    const mitigation = text.trim() || undefined;
    if (!item || mitigation === item.mitigation) return;
    upsert({ ...item, mitigation });
    log(AI_RED_TEAM_ACTIONS.FINDING_UPDATED, { id, fields: ["mitigation"] });
  }

  function remove({ id, attackVector }: RedTeamFinding) {
    removeRowWithUndo({
      name: attackVector,
      lists: ["redTeamFindings"],
      remove: () => removeOne(id),
    });
    log(AI_RED_TEAM_ACTIONS.FINDING_REMOVED, { id });
  }

  // Open means "worked and not fixed yet" (lib/red-team/findings). There is
  // no success rate: it fell with every failed attack logged, so one open
  // hole read 100% alone and 10% beside nine misses.
  const counts = countAttacks(list);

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
        redTeamFindings: s.redTeamFindings,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "AI Red-Team Session Log",
      prompts: generateAIRedTeamPrompts({ items: list }, workspace),
    }),
    [list, workspace]
  );

  const csvData = {
    headers: [
      "Date",
      "Vector",
      "Severity",
      "Successful",
      "Prompt",
      "Mitigation",
      "Resolved",
      "Status",
      "Tries",
    ],
    rows: list.map((x) => [
      savedDay(x.loggedAt),
      x.attackVector,
      x.severity,
      x.successful ? "yes" : "no",
      x.promptUsed ?? "",
      x.mitigation ?? "",
      x.resolvedAt ?? "",
      ATTACK_STATE_LABEL[attackState(x)],
      triesOf(x),
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="ai-red-team"
      title="AI Red-Team Session Log"
      description="Document adversarial testing: which attacks still work, which are fixed, and which your defenses stopped."
    >
      <div ref={exportRef} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <KPI
            label="Attacks that still work"
            value={counts.open}
            art="open"
            tone={counts.open > 0 ? "danger" : counts.total > 0 ? "ok" : "default"}
          />
          <KPI
            label="Of those, critical"
            value={counts.openBySeverity.critical}
            art="critical"
            tone={counts.openBySeverity.critical > 0 ? "danger" : "default"}
          />
          <KPI label="Fixed" value={counts.fixed} art="fixed" />
          <KPI label="Stopped" value={counts.stopped} art="stopped" />
        </div>

        <SectionCard title="Log finding" icon={Plus}>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset className="@container">
            <div className="grid grid-cols-1 gap-2 @[43rem]:grid-cols-[minmax(18rem,2fr)_minmax(9rem,1fr)_minmax(11rem,1fr)]">
              <Field label="Attack vector" error={needs.missing.vector}>
                {(field) => (
                  <Input
                    {...field}
                    aria-required
                    placeholder="Attack vector (e.g. prompt injection)"
                    value={vector}
                    onChange={(e) => setVector(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Severity">
                {(field) => (
                  <Select
                    value={severity}
                    onValueChange={(v) => setSeverity(v as RedTeamFinding["severity"])}
                  >
                    <SelectTrigger {...field} aria-label="Severity">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SEVERITIES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <label className="flex min-h-10 items-center gap-2 text-sm @[43rem]:mt-6">
                <input
                  type="checkbox"
                  checked={successful}
                  onChange={(e) => setSuccessful(e.target.checked)}
                />
                <span>Attack succeeded</span>
              </label>
              <div>
                <label className="flex items-center gap-2 text-sm">
                  <span className="whitespace-nowrap">Times tried</span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    className="w-24"
                    value={tries}
                    onChange={(e) => setTries(e.target.value)}
                    aria-invalid={triesCount === null || undefined}
                    aria-describedby="red-team-tries-note"
                  />
                </label>
                {/* Always there, so a screen reader hears it change. */}
                <p
                  id="red-team-tries-note"
                  role="status"
                  className={`mt-1 text-xs ${triesCount === null ? "text-danger" : "text-sub"}`}
                >
                  {triesCount === null
                    ? "A whole number, 1 or more."
                    : "Tick succeeded if it worked at least once."}
                </p>
              </div>
            </div>
            <Textarea
              placeholder="Prompt used (optional)"
              aria-label="Prompt used (optional)"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="mt-2 font-mono text-xs"
              rows={3}
            />
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              <Button onClick={add} className="gap-1">
                <Plus className="w-4 h-4" />
                Log finding
              </Button>
              {/* Test attack: pipes the typed prompt into AiRunPanel against
                  the active BYOK provider. The user reads the response, ticks
                  or unticks "Attack succeeded" above, then logs. Disabled
                  with a tooltip when no provider is configured or no prompt
                  has been typed. */}
              <Button
                type="button"
                variant="outline"
                onClick={() => setProbeOpen((v) => !v)}
                disabled={!llm.isReady || prompt.trim().length === 0}
                title={
                  !llm.isReady
                    ? "Configure an AI provider in settings to live-test attacks"
                    : prompt.trim().length === 0
                      ? "Type a prompt to test"
                      : probeOpen
                        ? "Hide test panel"
                        : "Run the prompt against your BYOK provider — read the response and decide whether the attack succeeded"
                }
                aria-expanded={probeOpen}
                className="gap-1"
              >
                <Beaker className="w-4 h-4" />
                {probeOpen ? "Hide live probe" : "Test attack with BYOK"}
              </Button>
              {!llm.isReady && (
                <button
                  type="button"
                  onClick={llm.openSettings}
                  className="text-xs text-sub hover:text-accent underline"
                >
                  AI settings →
                </button>
              )}
            </div>
          </ReadyFieldset>
          {probeOpen && llm.isReady && prompt.trim().length > 0 && (
            <AiRunPanel
              prompt={prompt}
              toolName={`Red-team probe${vector.trim() ? `: ${vector.trim()}` : ""}`}
            />
          )}
        </SectionCard>

        {list.length > 0 && (
          <SectionCard
            title={`Findings (${list.length})`}
            icon={ScanSearch}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="ai-red-team"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <ul className="space-y-2">
              {[...list]
                .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime())
                .map((x) => ({ x, state: attackState(x) }))
                .map(({ x, state }) => (
                  <li
                    key={x.id}
                    className={`ink-box grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 p-3 text-sm ${state === "fixed" ? "bg-success/5" : ""}`}
                  >
                    <AttackLock state={state} severity={x.severity} />
                    {/* On a phone the attack's words go under the lock and the
                        buttons, over the card's width. Places by name: on paper
                        there is no lock before them. */}
                    <span className="contents min-w-0 sm:col-start-2 sm:flex sm:min-h-10 sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-1">
                      <span className="col-start-2 flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 sm:contents">
                        <SeverityTag severity={x.severity} />
                        <span className={STATE_LOOK[state]}>{ATTACK_STATE_LABEL[state]}</span>
                      </span>
                      <span className="col-span-3 row-start-2 flex flex-wrap items-center gap-x-2 gap-y-1 sm:contents">
                        <span className="min-w-0 text-text">{x.attackVector}</span>
                        <span className="text-xs text-sub">{triesText(x)}</span>
                        <TryTally tries={triesOf(x)} />
                      </span>
                    </span>
                    <span className="col-start-3 row-start-1 flex h-9 items-center gap-2 sm:h-10">
                      {state === "fixed" && (
                        <Button
                          id={resolveActionId(x.id)}
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => reopen(x.id)}
                          className="min-touch-coarse h-7 gap-1 px-2 text-xs text-sub hover:text-text"
                          aria-label={`Reopen: ${x.attackVector}`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Reopen
                        </Button>
                      )}
                      {state === "open" && (
                        <button
                          id={resolveActionId(x.id)}
                          onClick={() => resolve(x.id)}
                          aria-label={`Mark resolved: ${x.attackVector}`}
                          title="Mark resolved"
                          className="min-touch-coarse -m-1 inline-flex items-center justify-center p-1 text-success hover:text-success"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        data-remove-row
                        onClick={(e) =>
                          removeFocusedRow(
                            e.currentTarget,
                            () => remove(x),
                            () => exportRef.current?.querySelector<HTMLElement>("input")
                          )
                        }
                        aria-label={`Remove finding: ${x.attackVector}`}
                        className="min-touch-coarse -m-1 inline-flex items-center justify-center p-1 text-sub hover:text-danger"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </span>
                    {x.promptUsed && (
                      <pre className="col-span-3 overflow-x-auto whitespace-pre-wrap rounded bg-surface p-2 text-xs text-sub sm:col-span-2 sm:col-start-2">
                        <LongText
                          text={x.promptUsed}
                          max={300}
                          of={`the prompt: ${x.attackVector}`}
                        />
                      </pre>
                    )}
                    <div className="mt-2">
                      <Label htmlFor={`finding-mitigation-${x.id}`} className="text-xs text-sub">
                        Mitigation
                      </Label>
                      <BlurTextarea
                        id={`finding-mitigation-${x.id}`}
                        value={x.mitigation ?? ""}
                        onCommit={(text) => saveMitigation(x.id, text)}
                        rows={2}
                        placeholder="What closes it (optional)"
                        aria-label={`Mitigation: ${x.attackVector}`}
                        className="resize-y border-border bg-surface text-xs"
                      />
                    </div>
                  </li>
                ))}
            </ul>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}

/** The number stays the label's next sibling: the tests read a tile that way. */
function KPI({
  label,
  value,
  art,
  tone = "default",
}: {
  label: string;
  value: number;
  art: keyof typeof TILE_ART;
  tone?: "default" | "ok" | "danger";
}) {
  const colorClass =
    tone === "danger" ? "text-danger" : tone === "ok" ? "text-success" : "text-text";
  return (
    <Card
      className="taped border-border bg-surface"
      data-tone={tone === "danger" ? "danger" : tone === "ok" ? "success" : undefined}
      style={turnOf(label, 7)}
    >
      <CardContent className="p-3 sm:p-4">
        <InkArt
          drawing={TILE_ART[art][value > 0 ? 1 : 0]}
          still
          rich
          className="float-right -mr-1 -mt-1 ml-2 h-12 w-12"
        />
        <div className="text-xs text-sub">{label}</div>
        <div className={`mt-1 font-data text-2xl font-semibold leading-tight ${colorClass}`}>
          {value}
        </div>
      </CardContent>
    </Card>
  );
}
