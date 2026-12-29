"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { Bot, Plus, Trash2, Beaker, Sparkles } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { Balloon } from "@/components/ink/balloon";
import { InkArt } from "@/components/ink/ink-art";
import { SectionCard } from "@/components/shared/section-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { LongText } from "@/components/shared/long-text";
import { StatCard } from "@/components/shared/stat-card";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VERDICT_ART } from "@/lib/ink/drawings/options/rlhf-log";
import { unpainted } from "@/lib/ink/unpainted";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RlhfPair, Workspace } from "@/lib/stores/workspace-types";
import { generateRlhfPrompts } from "@/lib/ai-prompts/rlhf-log";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { RLHF_ACTIONS } from "@/lib/history/event-actions";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useLlmUiStore } from "@/lib/stores/llm-ui-store";
import { redactRlhfText, rlhfPiiFields } from "@/lib/rlhf/redact";
import { PROVIDER_META, MODELS_BY_PROVIDER, findModel } from "@/lib/llm/pricing";
import type { ProviderId } from "@/lib/llm/types";
import { cutToFit } from "@/lib/llm/ending";
import { offeredModels } from "@/lib/llm/registry";
import { cutText } from "@/lib/utils/cut-text";
import { savedDay } from "@/lib/utils/formatters";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { SIDE_TONE, SideMark, VerdictBar } from "./verdict";

// Lazy-load — adapter chunks stay async for users who only log
// pairs they generated elsewhere.
const AiRunPanel = dynamic(
  part(() => import("@/components/shared/ai-run-panel")),
  {
    ssr: false,
    loading: () => (
      <div className="text-xs text-sub p-2 border border-border rounded">Loading panel…</div>
    ),
  }
);

/** Pairs listed before "Show all". */
const PAIRS_SHOWN = 30;

// A single (provider, model) pick that the user can switch independently
// for the A side and the B side of a pair.
interface PairPick {
  provider: ProviderId;
  model: string;
}

/** What a reviewer can say, in the menu's order. */
const WINNERS = [
  { value: "A", label: "A wins" },
  { value: "B", label: "B wins" },
  { value: "tie", label: "Tie" },
] as const;

/** Without paint while nothing was won that way. */
const NONE_YET = {
  A: unpainted(VERDICT_ART.A),
  B: unpainted(VERDICT_ART.B),
  tie: unpainted(VERDICT_ART.tie),
};

/** A generated response fills the form up to here: the loose budget of a pasted one. */
const MAX_RESPONSE = 4000;

/** What the form takes of a generated response, and the note about its end. */
function kept({ text, note }: { text: string; note?: string }) {
  const whole = text.trim();
  // Trimmed again, because the note shows only beside this very text, trimmed.
  const cut = cutText(whole, MAX_RESPONSE).trimEnd();
  return { text: cut, note: cut === whole ? note : cutToFit(MAX_RESPONSE, note) };
}

export function RlhfLogClient() {
  const list = useWorkspaceStore((s) => s.rlhfPairs ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertRlhfPair);
  const removeOne = useWorkspaceStore((s) => s.removeRlhfPair);
  const { log } = useHistoryLogger("rlhf-log");
  const exportRef = useRef<HTMLDivElement>(null);

  const [prompt, setPrompt] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  // No winner until the reviewer picks one: an untouched form used to log
  // an "A wins" nobody chose, even for identical responses (audit E03/T097).
  const [winner, setWinner] = useState<RlhfPair["winner"] | null>(null);
  // What a pair can't be logged without: each says so after a Log pair without it.
  const needs = useRequiredBoxes(
    exportRef,
    { prompt, a, b, winner },
    {
      prompt: "Enter the prompt.",
      a: "Enter response A.",
      b: "Enter response B.",
      winner: "Choose the winner.",
    }
  );
  const promptRef = useRef<HTMLDivElement>(null);
  const [allPairs, setAllPairs] = useState(false);
  const [reviewer, setReviewer] = useState("");
  const [reason, setReason] = useState("");
  // BUG-T7-rlhf-log-1: opt-in PII redaction. When true, emails, common
  // API key prefixes, phone numbers and credit-card-shaped digits are
  // stripped from the prompt, responses, reviewer and reason BEFORE
  // persist + export, the same fields the agent's record_comparison
  // redacts (lib/rlhf/redact).
  const [redact, setRedact] = useState(true);

  // --- BYOK pair generator state ---
  // The configured providers (each with a saved key + a default model) drive
  // the picker. We enumerate `provider:model` combo strings as the Select
  // value so the existing Select primitive's flat-string model fits cleanly.
  const llmProviders = useLlmStore(useShallow((s) => s.providers));
  const openLlmSettings = useLlmUiStore((s) => s.openSettings);
  const configured = useMemo(() => {
    return (
      Object.entries(llmProviders) as [ProviderId, { apiKey: string; model: string } | undefined][]
    )
      .filter(([, cfg]) => !!cfg && cfg.apiKey.length > 0)
      .map(([id, cfg]) => ({ id, model: cfg!.model, apiKey: cfg!.apiKey }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }, [llmProviders]);
  // Default picks: A uses the first configured provider with its saved
  // model; B uses the second if available, else the same provider's second
  // listed model, else the same model (degenerate case, user can switch).
  const initialPicks = useMemo<{ a: PairPick | null; b: PairPick | null }>(() => {
    if (configured.length === 0) return { a: null, b: null };
    const a: PairPick = { provider: configured[0].id, model: configured[0].model };
    let b: PairPick;
    if (configured.length >= 2) {
      b = { provider: configured[1].id, model: configured[1].model };
    } else {
      const models = MODELS_BY_PROVIDER[a.provider];
      const altModel = models.find((m) => m.id !== a.model)?.id ?? a.model;
      b = { provider: a.provider, model: altModel };
    }
    return { a, b };
  }, [configured]);
  const [pickA, setPickA] = useState<PairPick | null>(initialPicks.a);
  const [pickB, setPickB] = useState<PairPick | null>(initialPicks.b);
  // Re-default when the configured set changes. The prior implementation
  // ran setState calls inside the render body guarded by a useRef sentinel
  // — React tolerates this for "derived state" but it forces an extra
  // render pass and any logic upstream that depends on referential
  // stability of state ends up seeing two values in one tick. Moved into
  // a useEffect keyed on the comma-joined provider list; the seed and the
  // drop-stale paths both run there.
  const configuredKey = configured.map((p) => p.id).join(",");
  useEffect(() => {
    if (pickA && !configured.some((p) => p.id === pickA.provider)) setPickA(initialPicks.a);
    if (pickB && !configured.some((p) => p.id === pickB.provider)) setPickB(initialPicks.b);
    if (!pickA && initialPicks.a) setPickA(initialPicks.a);
    if (!pickB && initialPicks.b) setPickB(initialPicks.b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configuredKey]);
  const [pairPrompt, setPairPrompt] = useState("");
  // Why a generated response isn't whole. A cut-off answer loses a comparison
  // it might have won, so the form below says it under the text, for as long as
  // that text is the generated one.
  const [noteA, setNoteA] = useState<{ text: string; note?: string }>({ text: "" });
  const [noteB, setNoteB] = useState<{ text: string; note?: string }>({ text: "" });
  const endNotes = [
    { side: "A", note: noteA.text === a.trim() ? noteA.note : undefined },
    { side: "B", note: noteB.text === b.trim() ? noteB.note : undefined },
  ].filter((n) => n.note);
  // Monotonic counter — bumping it fires both panels in lockstep via
  // AiRunPanel's runTrigger prop.
  const [runCounter, setRunCounter] = useState(0);

  // onResult handlers — autofill the existing A/B textareas with the
  // streamed output, as much of it as `kept` lets through.
  //
  // Stable identities via useCallback so the panels don't see fresh
  // closures every render (their onResult ref pattern handles staleness,
  // but stability is essentially free here and avoids triggering any
  // future logic that might key off identity).
  const handleResultA = useCallback((r: { text: string; note?: string }) => {
    const response = kept(r);
    setA(response.text);
    setNoteA(response);
  }, []);
  const handleResultB = useCallback((r: { text: string; note?: string }) => {
    const response = kept(r);
    setB(response.text);
    setNoteB(response);
  }, []);

  // Looking up the apiKey for a given pick — needed because PairPick only
  // tracks (provider, model); the key lives in llm-store.
  const apiKeyFor = (pId: ProviderId): string | null => llmProviders[pId]?.apiKey ?? null;

  function runPair() {
    if (!pairPrompt.trim()) return;
    if (!pickA || !pickB) return;
    if (!apiKeyFor(pickA.provider) || !apiKeyFor(pickB.provider)) return;
    // Carry the pair prompt into the existing form's `prompt` field so
    // the user doesn't have to re-paste it before logging.
    setPrompt(pairPrompt);
    setRunCounter((c) => c + 1);
  }

  const canRunPair =
    pairPrompt.trim().length > 0 &&
    pickA !== null &&
    pickB !== null &&
    apiKeyFor(pickA.provider) !== null &&
    apiKeyFor(pickB.provider) !== null;

  function add() {
    if (!needs.filled() || winner === null) return;
    const entered = {
      prompt: prompt.trim(),
      responseA: a.trim(),
      responseB: b.trim(),
      reviewer: reviewer.trim() || undefined,
      reason: reason.trim() || undefined,
    };
    const item: RlhfPair = {
      id: crypto.randomUUID(),
      ...(redact ? redactRlhfText(entered).text : entered),
      winner,
      loggedAt: new Date().toISOString(),
    };
    upsert(item);
    log(RLHF_ACTIONS.PAIR_LOGGED, { winner });
    setPrompt("");
    setA("");
    setB("");
    setNoteA({ text: "" });
    setNoteB({ text: "" });
    setReason("");
    setReviewer("");
    // The next pair starts with no winner too.
    setWinner(null);
  }
  // Identical responses have no better one; say so before a win is logged.
  const sameResponses =
    a.trim() !== "" && a.trim().replace(/\s+/g, " ") === b.trim().replace(/\s+/g, " ");
  // Inline indicator so the user knows redaction would change something.
  const pendingPii =
    rlhfPiiFields({ prompt, responseA: a, responseB: b, reviewer, reason }).length > 0;

  function remove({ id, prompt }: RlhfPair) {
    removeRowWithUndo({
      name: prompt,
      lists: ["rlhfPairs"],
      remove: () => removeOne(id),
    });
    log(RLHF_ACTIONS.PAIR_REMOVED, { id });
  }

  const winA = list.filter((x) => x.winner === "A").length;
  const winB = list.filter((x) => x.winner === "B").length;
  const ties = list.filter((x) => x.winner === "tie").length;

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
        rlhfPairs: s.rlhfPairs,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "RLHF Feedback Log",
      prompts: generateRlhfPrompts({ items: list }, workspace),
    }),
    [list, workspace]
  );

  const csvData = {
    headers: ["Date", "Prompt", "A", "B", "Winner", "Reviewer", "Reason"],
    // BUG-T7-rlhf-log-2: export full prompt/response text. The prior
    // `.slice(0, 100)` silently truncated training-dataset rows to
    // first 100 chars with no marker — the CSV was useless for fine-
    // tuning. The shared exportToCSV helper handles quoting/escaping.
    rows: list.map((x) => [
      savedDay(x.loggedAt),
      x.prompt,
      x.responseA,
      x.responseB,
      x.winner,
      x.reviewer ?? "",
      x.reason ?? "",
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="rlhf-log"
      title="RLHF Feedback Log"
      description="Pairwise comparisons used as a dataset for RLHF or DPO training: prompt, A, B, winner, reviewer, reason."
    >
      <div ref={exportRef} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard
            variant="compact"
            label="A wins"
            value={winA}
            art={(winA ? VERDICT_ART : NONE_YET).A}
          />
          <StatCard
            variant="compact"
            label="B wins"
            value={winB}
            art={(winB ? VERDICT_ART : NONE_YET).B}
          />
          <StatCard
            variant="compact"
            label="Ties"
            value={ties}
            art={(ties ? VERDICT_ART : NONE_YET).tie}
          />
        </div>
        <VerdictBar counts={{ A: winA, B: winB, tie: ties }} />

        {/* BYOK pair generator — use two different (provider, model) combos
            to produce side-A and side-B candidates from a single prompt,
            then autofill the existing log form below. The headline RLHF
            collection workflow. */}
        <SectionCard title="Generate pair (BYOK)" icon={Beaker}>
          <p className="text-xs text-sub mb-3">
            Pick two (provider, model) combos and run the same prompt through both. Responses
            autofill the A and B textareas below — you only need to set the winner + reason.
          </p>
          {configured.length === 0 ? (
            <div className="flex flex-col items-start gap-2 p-3 border border-dashed border-border rounded text-sub text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-accent" />
                No BYOK providers configured yet.
              </span>
              <Button size="sm" variant="outline" onClick={openLlmSettings} className="gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Open AI settings
              </Button>
            </div>
          ) : (
            <>
              <Textarea
                value={pairPrompt}
                onChange={(e) => setPairPrompt(e.target.value)}
                placeholder="Shared prompt fed to both A and B…"
                aria-label="Shared prompt for A and B"
                rows={3}
                className="font-mono text-xs"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
                <PairPicker label="A" pick={pickA} onPick={setPickA} configured={configured} />
                <PairPicker label="B" pick={pickB} onPick={setPickB} configured={configured} />
              </div>
              <div className="mt-3 flex items-center gap-3 flex-wrap">
                <Button
                  size="sm"
                  onClick={runPair}
                  disabled={!canRunPair}
                  className="gap-1.5 bg-accent text-bg hover:bg-accent/90 font-semibold disabled:opacity-50"
                >
                  <Beaker className="w-4 h-4" />
                  Generate A &amp; B
                </Button>
                <span className="text-xs text-sub">
                  {canRunPair
                    ? "Both panels stream in parallel; responses autofill below."
                    : pairPrompt.trim().length === 0
                      ? "Add a prompt above."
                      : "Pick provider + model for each side."}
                </span>
              </div>
              {/* Two side-by-side panels. The providerOverride pins each to
                  its picked combo; runTrigger fires both in lockstep on
                  "Generate A & B"; onResult autofills the existing A/B
                  textareas in the log form below. */}
              {pickA && pickB && pairPrompt.trim().length > 0 && (
                <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-accent font-mono mb-1">
                      Side A · {PROVIDER_META[pickA.provider].name} ·{" "}
                      {findModel(pickA.provider, pickA.model)?.label ?? pickA.model}
                    </div>
                    <AiRunPanel
                      prompt={pairPrompt}
                      compact
                      runTrigger={runCounter}
                      providerOverride={{
                        provider: pickA.provider,
                        model: pickA.model,
                        apiKey: apiKeyFor(pickA.provider) ?? "",
                      }}
                      toolName="RLHF pair: A"
                      onResult={handleResultA}
                    />
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wider text-accent-magenta font-mono mb-1">
                      Side B · {PROVIDER_META[pickB.provider].name} ·{" "}
                      {findModel(pickB.provider, pickB.model)?.label ?? pickB.model}
                    </div>
                    <AiRunPanel
                      prompt={pairPrompt}
                      compact
                      runTrigger={runCounter}
                      providerOverride={{
                        provider: pickB.provider,
                        model: pickB.model,
                        apiKey: apiKeyFor(pickB.provider) ?? "",
                      }}
                      toolName="RLHF pair: B"
                      onResult={handleResultB}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </SectionCard>

        <SectionCard title="Log pairwise comparison" icon={Plus} gateUntilHydrated>
          <div ref={promptRef}>
            <Field label="Prompt" hideLabel error={needs.missing.prompt}>
              {(field) => (
                <Textarea
                  {...field}
                  aria-required
                  placeholder="Prompt"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="font-mono text-xs"
                  rows={2}
                />
              )}
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
            <div className="min-w-0">
              <SideMark side="A" winner={winner} decorative />
              <Field label="Response A" hideLabel error={needs.missing.a}>
                {(field) => (
                  <Textarea
                    {...field}
                    aria-required
                    placeholder="Response A"
                    value={a}
                    onChange={(e) => setA(e.target.value)}
                    rows={4}
                  />
                )}
              </Field>
            </div>
            <div className="min-w-0">
              <SideMark side="B" winner={winner} decorative />
              <Field label="Response B" hideLabel error={needs.missing.b}>
                {(field) => (
                  <Textarea
                    {...field}
                    aria-required
                    placeholder="Response B"
                    value={b}
                    onChange={(e) => setB(e.target.value)}
                    rows={4}
                  />
                )}
              </Field>
            </div>
          </div>
          {endNotes.map((n) => (
            <p key={n.side} className="mt-1 text-xs text-text">
              Response {n.side}: {n.note}
            </p>
          ))}
          <div className="mt-2 @container">
            <div className="grid grid-cols-1 gap-2 @lg:grid-cols-3">
              <div className="min-w-0">
                {/* "" shows the placeholder: no winner is chosen yet. */}
                <Select
                  value={winner ?? ""}
                  onValueChange={(v) => setWinner(v as RlhfPair["winner"])}
                >
                  <SelectTrigger
                    aria-label="Winner"
                    className="text-base pointer-fine:md:text-sm"
                    aria-invalid={needs.missing.winner ? true : undefined}
                    aria-describedby={needs.missing.winner ? "rlhf-winner-error" : undefined}
                  >
                    <SelectValue placeholder="Choose the winner" />
                  </SelectTrigger>
                  <SelectContent>
                    {WINNERS.map((w) => (
                      <SelectItem key={w.value} value={w.value}>
                        <span className="flex items-center gap-2">
                          <InkArt
                            drawing={VERDICT_ART[w.value]}
                            still
                            className="h-7 w-7 shrink-0"
                          />
                          {w.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {needs.missing.winner && (
                  <p id="rlhf-winner-error" className="mt-1 text-xs text-danger" role="alert">
                    {needs.missing.winner}
                  </p>
                )}
                {sameResponses && (
                  <p className="mt-1 text-xs text-sub">A and B are the same text; Tie fits.</p>
                )}
              </div>
              <Input
                placeholder="Reviewer (optional)"
                aria-label="Reviewer (optional)"
                value={reviewer}
                onChange={(e) => setReviewer(e.target.value)}
              />
              <Input
                placeholder="Reason (optional)"
                aria-label="Reason (optional)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between flex-wrap gap-2">
            <label className="text-xs text-sub flex items-center gap-2">
              <input
                type="checkbox"
                checked={redact}
                onChange={(e) => setRedact(e.target.checked)}
              />
              Redact emails / API keys / phone numbers before saving + exporting
            </label>
            {pendingPii && redact && (
              <span className="text-xs text-warning">PII detected — will be redacted on save.</span>
            )}
            {pendingPii && !redact && (
              <span className="text-xs text-danger">
                PII detected in this entry — will be stored and exported as-is.
              </span>
            )}
          </div>
          <Button onClick={add} className="mt-2 gap-1">
            <Plus className="w-4 h-4" />
            Log pair
          </Button>
        </SectionCard>

        {list.length > 0 && (
          <SectionCard
            title={`Pairs (${list.length})`}
            icon={Bot}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="rlhf-log"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            {/* An older pair logged wrong still counts, so it can be found and removed too. */}
            {list.length > PAIRS_SHOWN && (
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="text-xs text-sub">
                  {allPairs
                    ? `Showing all ${list.length} pairs.`
                    : `Showing the latest ${PAIRS_SHOWN} of ${list.length} pairs. The win counts and the export include them all.`}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  aria-expanded={allPairs}
                  onClick={() => setAllPairs((v) => !v)}
                >
                  {allPairs ? `Show the latest ${PAIRS_SHOWN}` : `Show all ${list.length}`}
                </Button>
              </div>
            )}
            <ul className="space-y-3">
              {[...list]
                .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime())
                .slice(0, allPairs ? undefined : PAIRS_SHOWN)
                .map((x) => (
                  <li key={x.id} className="ink-box @container p-3 text-sm">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="min-w-0 text-xs text-sub font-mono">
                        {savedDay(x.loggedAt)} · {x.reviewer ?? "—"}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="ink-stamp capitalize text-text">
                          {x.winner}
                          {x.winner !== "tie" && (
                            <span className="normal-case" aria-hidden="true">
                              {" "}
                              wins
                            </span>
                          )}
                        </span>
                        <button
                          data-remove-row
                          onClick={(e) =>
                            removeFocusedRow(
                              e.currentTarget,
                              () => remove(x),
                              () => promptRef.current?.querySelector<HTMLElement>("textarea")
                            )
                          }
                          aria-label="Remove pair"
                          className="min-touch-coarse -m-1 p-1 text-sub hover:text-danger print:hidden"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </span>
                    </div>
                    <p className="ink-note mb-3 px-3 py-2 text-xs text-text">
                      Prompt: <LongText text={x.prompt} max={200} of="the prompt" />
                    </p>
                    <div className="grid grid-cols-1 items-start gap-x-4 gap-y-2 text-xs @lg:grid-cols-2">
                      <Answer side="A" winner={x.winner} text={x.responseA} />
                      <Answer side="B" winner={x.winner} text={x.responseB} />
                    </div>
                    {x.reason && <p className="text-xs text-sub mt-2 italic">Reason: {x.reason}</p>}
                  </li>
                ))}
            </ul>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}

/** One answer in a balloon under its speaker, A facing B; the better one's is painted. */
function Answer({
  side,
  winner,
  text,
}: {
  side: "A" | "B";
  winner: RlhfPair["winner"];
  text: string;
}) {
  return (
    <div className="min-w-0">
      <SideMark side={side} winner={winner} facing className={side === "A" ? "ml-3.5" : "mr-3.5"} />
      <Balloon
        up
        tail={side === "A" ? "left" : "right"}
        tone={winner === side ? SIDE_TONE[side] : undefined}
        className="text-sub"
      >
        <LongText text={text} max={200} of={`response ${side}`} />
      </Balloon>
    </div>
  );
}

/**
 * Combined (provider, model) picker. Uses a flat "providerId:modelId"
 * combo string as the Select's value so the existing Select primitive
 * (which is string-keyed) works cleanly with the structured pick.
 *
 * Lists every model from every CONFIGURED provider grouped under that
 * provider's display name. Models from non-configured providers are
 * hidden — even if the user picked one we couldn't supply a key.
 */
function PairPicker({
  label,
  pick,
  onPick,
  configured,
}: {
  label: string;
  pick: PairPick | null;
  onPick: (p: PairPick) => void;
  configured: { id: ProviderId; model: string; apiKey: string }[];
}) {
  const value = pick ? `${pick.provider}:${pick.model}` : "";
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wider text-sub font-mono">Side {label}</span>
      <Select
        value={value}
        onValueChange={(v) => {
          const [prov, ...modelParts] = v.split(":");
          const model = modelParts.join(":"); // model ids may contain `:` (none today, but cheap to be safe)
          if (!prov || !model) return;
          onPick({ provider: prov as ProviderId, model });
        }}
      >
        <SelectTrigger aria-label={`Side ${label} provider and model`}>
          <SelectValue placeholder="Pick provider + model" />
        </SelectTrigger>
        <SelectContent>
          {configured.map((p) =>
            // Group header + that provider's models. Radix Select doesn't
            // have a built-in group component in our wrapper, so we use a
            // disabled header row trick: a non-selectable label that just
            // labels the cluster.
            pickable(p.id, p.model).map((m) => (
              <SelectItem key={`${p.id}:${m.id}`} value={`${p.id}:${m.id}`}>
                <span className="font-mono text-xs text-accent uppercase tracking-wider mr-1">
                  {PROVIDER_META[p.id].name}
                </span>
                {m.label}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
    </label>
  );
}

/**
 * A provider's offered models, plus the saved one when it isn't among them
 * (typed by hand, or shut down since): it's picked by default, and without a
 * row of its own the picker would look empty.
 */
function pickable(provider: ProviderId, saved: string): { id: string; label: string }[] {
  const offered = offeredModels(provider).map(({ id, label }) => ({ id, label }));
  if (!saved || offered.some((m) => m.id === saved)) return offered;
  return [...offered, { id: saved, label: findModel(provider, saved)?.label ?? saved }];
}
