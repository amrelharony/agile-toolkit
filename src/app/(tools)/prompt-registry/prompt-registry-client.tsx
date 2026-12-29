"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import {
  GitMerge,
  Plus,
  Trash2,
  CheckCircle2,
  Play,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Meter } from "@/components/ink/meter";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { LongText } from "@/components/shared/long-text";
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
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { removeRowWithUndo } from "@/lib/stores/remove-row";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PromptVersion, Workspace } from "@/lib/stores/workspace-types";
import { generatePromptRegistryPrompts } from "@/lib/ai-prompts/prompt-registry";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { PROMPT_REGISTRY_ACTIONS } from "@/lib/history/event-actions";
import { useActiveLlm } from "@/lib/llm/use-active-llm";
import { toast } from "@/lib/utils/toast";
import { focusPastDisabled } from "@/lib/utils/focus-soon";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { ALL_PROMPTS, DRAFTS, LAUNCHED, RETIRED } from "@/lib/ink/drawings/options/prompt-registry";
import { cn } from "@/lib/utils";
import {
  compareVersionsDesc,
  nameVersionClash,
  nameVersionClashMessage,
  nameVersionCopies,
} from "@/lib/prompt-registry/versions";
import { StatusTrail, VersionTrunk } from "./version-marks";

// Lazy-load the run panel so prompt-registry stays out of the BYOK adapter
// chunk for users who never use the Test feature.
const AiRunPanel = dynamic(
  part(() => import("@/components/shared/ai-run-panel")),
  {
    ssr: false,
    loading: () => <div className="text-xs text-sub p-2">Loading run panel…</div>,
  }
);

const STATUSES: PromptVersion["status"][] = ["draft", "review", "production", "deprecated"];

export function PromptRegistryClient() {
  const list = useWorkspaceStore((s) => s.prompts ?? []);
  const upsert = useWorkspaceStore((s) => s.upsertPrompt);
  const removeOne = useWorkspaceStore((s) => s.removePrompt);
  const { log } = useHistoryLogger("prompt-registry");
  const exportRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState("");
  const [version, setVersion] = useState("1.0.0");
  const [body, setBody] = useState("");
  const [author, setAuthor] = useState("");
  const [changeNote, setChangeNote] = useState("");
  // Save draft refuses a name@version that is already saved (the same rule
  // the agent's workspace.prompt.create keeps). After a refused save the
  // message stays live: bumping the version clears it.
  const [saveAttempted, setSaveAttempted] = useState(false);
  const draftVersion = version.trim() || "1.0.0";
  const clash = saveAttempted
    ? nameVersionClash(list, { name: name.trim(), version: draftVersion })
    : undefined;
  // Which prompt version (by id) currently has its inline test panel expanded.
  // null = none expanded. Only one panel open at a time keeps the list scannable
  // and avoids the surprise of three streaming panels firing in parallel from
  // a single tool page.
  const [testingId, setTestingId] = useState<string | null>(null);

  const llm = useActiveLlm();

  const needs = useRequiredBoxes(
    exportRef,
    { name, body },
    { name: "Enter the prompt's name.", body: "Enter the prompt's body." }
  );

  function add() {
    if (!needs.filled()) return;
    if (nameVersionClash(list, { name: name.trim(), version: draftVersion })) {
      setSaveAttempted(true);
      return;
    }
    const item: PromptVersion = {
      id: crypto.randomUUID(),
      name: name.trim(),
      version: draftVersion,
      body: body.trim(),
      status: "draft",
      author: author.trim() || undefined,
      changeNote: changeNote.trim() || undefined,
    };
    upsert(item);
    log(PROMPT_REGISTRY_ACTIONS.PROMPT_DRAFTED, { name: item.name, version: item.version });
    // BUG-RD3-prompt-registry-2: don't reset the version field to
    // "1.0.0" after every save. The typical workflow is iterative
    // bumping (1.0.0 → 1.0.1 → 1.0.2), and clobbering the field back
    // to "1.0.0" forced the user to retype the version every time or
    // accidentally re-draft the same version. Keep `version` visible
    // so the user can bump from where they were.
    setName("");
    setBody("");
    setChangeNote("");
    setAuthor("");
    setSaveAttempted(false);
  }

  /**
   * Put `p` in production and deprecate whichever other version of the same
   * prompt was there, so a prompt has one production version at a time.
   * Publishing used to leave the old version in production too. Same rule
   * as the agent's `tool.prompt_registry.promote_to_production`.
   */
  function promote(p: PromptVersion, publishedAt: string | undefined) {
    const retired = list.filter(
      (x) => x.name === p.name && x.status === "production" && x.id !== p.id
    );
    for (const r of retired) {
      upsert({ ...r, status: "deprecated" });
      log(PROMPT_REGISTRY_ACTIONS.PROMPT_DEPRECATED, { name: r.name, version: r.version });
    }
    upsert({ ...p, status: "production", publishedAt });
    if (retired.length > 0) {
      toast(`${p.name}@${p.version} is now in production`, {
        description: `${retired.map((r) => `${r.name}@${r.version}`).join(", ")} moved to deprecated.`,
      });
    }
  }

  function publish(p: PromptVersion) {
    promote(p, new Date().toISOString());
    log(PROMPT_REGISTRY_ACTIONS.PROMPT_PUBLISHED, { name: p.name, version: p.version });
    // BUG-T6-prompt-registry-1: do NOT emitSignal here — signal-bridge
    // watches workspace store and fires `prompt.versionPublished` on
    // status transitions to "production". Direct emit + bridge emit =
    // double-fire to every subscriber.
  }

  function setStatus(p: PromptVersion, s: PromptVersion["status"]) {
    // BUG-T6-prompt-registry-2: if user moves status to "production"
    // via the dropdown (instead of the Publish button), also stamp
    // publishedAt so downstream consumers and CSV exports match.
    if (s === "production") {
      if (p.status !== "production") promote(p, p.publishedAt ?? new Date().toISOString());
      return;
    }
    upsert({ ...p, status: s });
    if (s === "deprecated") log(PROMPT_REGISTRY_ACTIONS.PROMPT_DEPRECATED, { name: p.name });
  }

  function remove({ id, name, version }: PromptVersion) {
    removeRowWithUndo({
      name: `${name}@${version}`,
      lists: ["prompts"],
      remove: () => removeOne(id),
    });
    log(PROMPT_REGISTRY_ACTIONS.PROMPT_REMOVED, { id });
  }

  // Versions sharing a name@version (audit E18/T087): saved before Save
  // draft refused that, or saved offline on two devices and then synced.
  // Kept, flagged, and their controls named apart.
  const copies = useMemo(() => nameVersionCopies(list), [list]);

  const inProd = list.filter((p) => p.status === "production");
  const drafts = list.filter((p) => p.status === "draft" || p.status === "review");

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
        prompts: s.prompts,
        llmEvals: s.llmEvals,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Prompt Registry",
      prompts: generatePromptRegistryPrompts({ items: list }, workspace),
    }),
    [list, workspace]
  );

  // Id joins a row to the JSON export and tells two copies of one
  // name@version apart; the change note says why the version exists (audit
  // E18/T087: neither was in the CSV).
  const csvData = {
    headers: [
      "Id",
      "Name",
      "Version",
      "Status",
      "Eval",
      "Author",
      "Published",
      "Change note",
      "Body",
    ],
    rows: list.map((p) => [
      p.id,
      p.name,
      p.version,
      p.status,
      p.evalScore ?? "",
      p.author ?? "",
      p.publishedAt ?? "",
      p.changeNote ?? "",
      // Whole: a cut prompt reads as complete and is missing its last rules.
      p.body,
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="prompt-registry"
      title="Prompt Registry"
      description="Versioned prompt catalog with draft → review → production → deprecated lifecycle and per-version notes."
    >
      <div ref={exportRef} className="space-y-6">
        <div className="@container">
          <div className="grid grid-cols-2 @[48rem]:grid-cols-4 gap-3">
            <StatCard variant="compact" label="Total" value={list.length} art={ALL_PROMPTS} />
            <StatCard
              variant="compact"
              label="In production"
              value={inProd.length}
              art={LAUNCHED}
              tone={inProd.length > 0 ? "success" : "default"}
            />
            <StatCard variant="compact" label="Drafts/Review" value={drafts.length} art={DRAFTS} />
            <StatCard
              variant="compact"
              label="Deprecated"
              value={list.filter((p) => p.status === "deprecated").length}
              art={RETIRED}
            />
          </div>
        </div>

        <SectionCard
          title="Draft new prompt version"
          icon={Plus}
          gateUntilHydrated
          contentClassName="@container"
        >
          <div className="grid grid-cols-1 gap-2 @[28rem]:grid-cols-3">
            <Field label="Prompt name" hideLabel error={needs.missing.name}>
              {(field) => (
                <Input
                  {...field}
                  aria-required
                  placeholder="Prompt name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
            <Input
              placeholder="Version (e.g. 1.4.0)"
              aria-label="Version"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              aria-invalid={clash ? true : undefined}
              aria-describedby={clash ? "prompt-version-clash" : undefined}
            />
            <Input
              placeholder="Author (optional)"
              aria-label="Author (optional)"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
            />
          </div>
          <Field label="Prompt body" hideLabel error={needs.missing.body} className="mt-2">
            {(field) => (
              <Textarea
                {...field}
                aria-required
                placeholder="Prompt body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="font-mono text-xs"
                rows={6}
              />
            )}
          </Field>
          <Input
            placeholder="Change note (what changed vs previous?)"
            aria-label="Change note"
            value={changeNote}
            onChange={(e) => setChangeNote(e.target.value)}
            className="mt-2"
          />
          {clash && (
            <p id="prompt-version-clash" role="alert" className="mt-2 text-xs text-danger">
              {nameVersionClashMessage(clash)}
            </p>
          )}
          <Button onClick={add} className="mt-3 gap-1">
            <Plus className="w-4 h-4" />
            Save draft
          </Button>
        </SectionCard>

        {list.length > 0 && (
          <SectionCard
            title={`Versions (${list.length})`}
            icon={GitMerge}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="prompt-registry"
                  csvData={csvData}
                  jsonData={list}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <p className="mb-2 text-xs text-sub">
              A prompt has one version in production. Publishing a version moves the one it replaces
              to deprecated.
            </p>
            {copies.size > 0 && (
              <p className="mb-2 text-xs text-warning">
                {copies.size} versions share their name@version with another. They are marked as
                copies below and nothing was removed: keep one of each and remove the rest, or save
                a body again under a new version.
              </p>
            )}
            <ul>
              {[...list]
                .sort(
                  (a, b) =>
                    a.name.localeCompare(b.name) || compareVersionsDesc(a.version, b.version)
                )
                .map((p, i, sorted) => {
                  // The versions of one prompt hang from one trunk, the newest on top.
                  const newest = sorted[i - 1]?.name !== p.name;
                  const oldest = sorted[i + 1]?.name !== p.name;
                  const isTesting = testingId === p.id;
                  // A copy's controls say which copy they act on, so two
                  // cards' Status/Publish/Remove aren't named alike.
                  const copy = copies.get(p.id);
                  const label = copy
                    ? `${p.name}@${p.version}, copy ${copy.copy} of ${copy.of}`
                    : `${p.name}@${p.version}`;
                  return (
                    <li
                      key={p.id}
                      className={cn("relative pl-7 md:pl-9", i > 0 && (newest ? "pt-6" : "pt-3"))}
                    >
                      <VersionTrunk
                        status={p.status}
                        newest={newest}
                        oldest={oldest}
                        first={i === 0}
                      />
                      <div
                        className={cn(
                          "p-3",
                          p.status === "deprecated"
                            ? "rounded-lg border-[1.75px] border-border bg-card"
                            : "ink-box"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                          <span className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span className="min-w-0 font-mono text-sm text-text">
                              {p.name}@{p.version}
                            </span>
                            {copy && (
                              <span className="text-xs px-1.5 py-0.5 rounded border border-warning/40 bg-warning/10 text-warning">
                                copy {copy.copy} of {copy.of}
                              </span>
                            )}
                            <StatusTrail status={p.status} />
                            {Number.isFinite(p.evalScore) && (
                              <span className="inline-flex items-center gap-1.5 text-xs text-sub">
                                eval: {(p.evalScore! * 100).toFixed(0)}%
                                <Meter small value={p.evalScore! * 100} className="w-16" />
                              </span>
                            )}
                          </span>
                          <span className="flex flex-wrap items-center gap-2">
                            {/* Test button — only meaningful when a BYOK provider is
                          configured. We keep the button visible (but disabled
                          with a tooltip) when off so the affordance is
                          discoverable; clicking it does nothing without a
                          provider, but the tooltip points the user at AI
                          settings. */}
                            <button
                              onClick={() => setTestingId(isTesting ? null : p.id)}
                              disabled={!llm.isReady}
                              className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-border text-sub hover:text-accent hover:border-accent/40 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-sub disabled:hover:border-border"
                              title={
                                llm.isReady
                                  ? isTesting
                                    ? "Hide test panel"
                                    : "Run this prompt with your BYOK provider"
                                  : "Configure an AI provider in settings to test prompts inline"
                              }
                              aria-label={isTesting ? "Hide test panel" : "Test prompt"}
                              aria-expanded={isTesting}
                            >
                              {isTesting ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                              <Play className="w-3 h-3" />
                              Test
                            </button>
                            <Select
                              value={p.status}
                              onValueChange={(v) => setStatus(p, v as PromptVersion["status"])}
                            >
                              <SelectTrigger
                                className="h-7 text-xs w-32"
                                aria-label={`Status for ${label}`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {STATUSES.map((s) => (
                                  <SelectItem key={s} value={s}>
                                    {s}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {p.status !== "production" && (
                              <button
                                onClick={(e) => {
                                  focusPastDisabled(e.currentTarget);
                                  publish(p);
                                }}
                                className="text-success hover:text-success min-touch-coarse inline-flex items-center justify-center"
                                aria-label={`Publish ${label}`}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              data-remove-row
                              onClick={(e) =>
                                removeFocusedRow(
                                  e.currentTarget,
                                  () => remove(p),
                                  () => exportRef.current?.querySelector<HTMLElement>("input")
                                )
                              }
                              className="text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center"
                              aria-label={`Remove ${label}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </span>
                        </div>
                        {p.changeNote && (
                          <p className="text-xs text-sub italic mb-1">{p.changeNote}</p>
                        )}
                        <pre className="text-xs text-sub bg-surface rounded p-2 overflow-x-auto whitespace-pre-wrap">
                          <LongText text={p.body} max={400} of={`the body of ${label}`} />
                        </pre>
                        {/* Inline test panel — uses the user's active BYOK provider
                      to run the *full* prompt body (we don't truncate the
                      preview's 400-char clip; the panel sees the real text).
                      Lazy-loaded via next/dynamic so the adapter chunk only
                      lands when at least one panel is open. */}
                        {isTesting && llm.isReady && (
                          <AiRunPanel
                            prompt={p.body}
                            toolName={`Prompt Registry: ${p.name}@${p.version}`}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
            </ul>
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}
