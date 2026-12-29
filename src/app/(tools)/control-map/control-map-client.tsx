"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { EmptyState } from "@/components/shared/empty-state";
import { useInlineEdit } from "@/components/shared/inline-item-editor";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Pencil, Trash2, ShieldCheck, X, Link as LinkIcon } from "lucide-react";
import { generateControlMapPrompts } from "@/lib/ai-prompts/control-map";
import { evidenceLink } from "@/lib/control-map/evidence-link";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { CONTROL_MAP_ACTIONS } from "@/lib/history/event-actions";
import { hasErrors, requiredErrors, type Validation } from "@/lib/utils/form";
import { putBackList } from "@/lib/utils/put-back-list";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import {
  CONTROL_SHEETS,
  EVIDENCE,
  MISSING_SHEET,
  PAPER_CLIP,
  PROVEN,
  SEAL,
  SEAL_PLACE,
  STATUS_STAMP,
  WALL,
} from "@/lib/ink/drawings/options/control-map";
import { AMR_CONTROL_MAP } from "@/lib/mascot/pictures/control-map";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/utils/toast";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { focusAfterRemoval } from "../sprint-goal/focus";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Workspace,
  ComplianceControl as Control,
  ControlFramework as Framework,
  ControlStatus as Status,
} from "@/lib/stores/workspace-types";

/* ── Types ──────────────────────────────────────────────────────────────── */

interface ControlMapState {
  controls: Control[];
}

const DEFAULT_STATE: ControlMapState = { controls: [] };

const CM_ID = "controlMap:current"; // MUST match CM_ID in control-map.ts.

// Synced workspace singleton (was isolated usePersisted/localStorage), so MCP
// control writes round-trip into the UI. Drop-in [state, setState].
function useControlMap(): [
  ControlMapState,
  (u: ControlMapState | ((p: ControlMapState) => ControlMapState)) => void,
] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.controlMaps ?? []).find((d) => d.id === CM_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertControlMap);
  const state: ControlMapState = doc ? { controls: doc.controls } : DEFAULT_STATE;
  const setState = (u: ControlMapState | ((p: ControlMapState) => ControlMapState)) => {
    const cur = (useWorkspaceStore.getState().controlMaps ?? []).find((d) => d.id === CM_ID);
    const curState: ControlMapState = cur ? { controls: cur.controls } : DEFAULT_STATE;
    const next = typeof u === "function" ? u(curState) : u;
    upsert({ id: CM_ID, controls: next.controls });
  };
  return [state, setState];
}

const FRAMEWORK_OPTIONS: { value: Framework; label: string }[] = [
  { value: "soc2", label: "SOC 2" },
  { value: "iso27001", label: "ISO 27001" },
  { value: "hipaa", label: "HIPAA" },
  { value: "gdpr", label: "GDPR" },
  { value: "custom", label: "Custom" },
];

const FRAMEWORK_LABEL: Record<Framework, string> = Object.fromEntries(
  FRAMEWORK_OPTIONS.map((o) => [o.value, o.label])
) as Record<Framework, string>;

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "not_started", label: "Not Started" },
  { value: "in_progress", label: "In Progress" },
  { value: "implemented", label: "Implemented" },
  { value: "verified", label: "Verified" },
];

/**
 * One line under a done control. Implemented is waiting for audit; Verified
 * has passed it. The status menu sets Verified on its own, so a Verified
 * control says "evidence checked" only when it has evidence attached, and
 * says plainly that it has none otherwise.
 */
function statusNote(
  c: Pick<Control, "status" | "evidenceLinks">
): { text: string; className: string } | null {
  if (c.status === "implemented") {
    return { text: "Implemented & ready for audit review.", className: "text-success" };
  }
  if (c.status !== "verified") return null;
  return c.evidenceLinks.length > 0
    ? { text: "Verified: audited, evidence checked.", className: "text-success" }
    : { text: "Marked verified, no evidence attached.", className: "text-warning" };
}

/* ── Local draft hook ───────────────────────────────────────────────────── */

function useDraftField(
  value: string,
  commit: (next: string) => void,
  inputRef?: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>
) {
  const [draft, setDraft] = useState(value);
  const lastRef = useRef(value);
  useEffect(() => {
    // Skip the sync if the user is currently editing this field — otherwise a
    // parent re-render arriving mid-typing would wipe the in-progress draft
    // and bounce the cursor.
    if (
      inputRef?.current &&
      typeof document !== "undefined" &&
      document.activeElement === inputRef.current
    ) {
      return;
    }
    if (value === lastRef.current) return;
    setDraft(value);
    lastRef.current = value;
  }, [value, inputRef]);
  const onBlur = () => {
    if (draft !== lastRef.current) {
      lastRef.current = draft;
      commit(draft);
    } else if (value !== draft) {
      // Changed in another tab while this box had the focus, and not typed in.
      lastRef.current = value;
      setDraft(value);
    }
  };
  return { draft, setDraft, onBlur };
}

/** A stored link, checked again (an agent can write the document whole): one that can't be opened is text. */
function StoredLink({ url }: { url: string }) {
  const href = evidenceLink(url);
  if (!href) return <span className="text-sub truncate flex-1 min-w-0">{url}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent hover:underline truncate flex-1 min-w-0"
    >
      {url}
    </a>
  );
}

/* ── What a control is: its ID, framework and title ─────────────────────── */

/** What to say under an empty box, in the add form and in the row's. */
const NEEDED = { controlId: "Enter the control ID.", title: "Enter a title." };

type ControlBasics = Pick<Control, "controlId" | "framework" | "title">;

function validateBasics(d: ControlBasics): Validation<ControlBasics, keyof typeof NEEDED> {
  const { framework, ...typed } = d;
  const errors = requiredErrors(typed, NEEDED);
  return hasErrors(errors)
    ? { ok: false, errors }
    : { ok: true, values: { controlId: d.controlId.trim(), framework, title: d.title.trim() } };
}

/** Edited in place of the row's first line, with the boxes of "New control". */
function BasicsEditor({
  c,
  onSave,
  onCancel,
}: {
  c: Control;
  onSave: (next: ControlBasics) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<ControlBasics, ControlBasics, keyof typeof NEEDED>({
    initial: () => ({ controlId: c.controlId, framework: c.framework, title: c.title }),
    validate: validateBasics,
    onSave,
    resetOnSave: false,
  });
  const { draft, update, errors, formRef } = form;
  useEffect(() => {
    formRef.current?.querySelector("input")?.focus();
  }, [formRef]);
  return (
    <div role="group" aria-label={`Edit ${c.controlId}`}>
      <ItemForm form={form} submitLabel="Save" onCancel={onCancel}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="Control ID" error={errors.controlId} required>
            {(props) => (
              <Input
                {...props}
                value={draft.controlId}
                onChange={(e) => update({ controlId: e.target.value })}
                className="bg-bg border-border font-data"
              />
            )}
          </Field>
          <Field label="Framework">
            {(props) => (
              <Select
                value={draft.framework}
                onValueChange={(v) => update({ framework: v as Framework })}
              >
                <SelectTrigger {...props} className="bg-bg border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FRAMEWORK_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Title" error={errors.title} required className="sm:col-span-2">
            {(props) => (
              <Input
                {...props}
                value={draft.title}
                onChange={(e) => update({ title: e.target.value })}
                className="bg-bg border-border"
              />
            )}
          </Field>
        </div>
      </ItemForm>
    </div>
  );
}

/* ── Per-control row ────────────────────────────────────────────────────── */

/** Fields to write, or what to write given the control as it is by then. */
type ControlPatch = Partial<Control> | ((c: Control) => Partial<Control>);

function ControlRow({
  c,
  update,
  logUpdate,
  logEvidence,
  remove,
}: {
  c: Control;
  update: (id: string, patch: ControlPatch) => void;
  logUpdate: (id: string, fields: string[]) => void;
  logEvidence: (id: string, url: string) => void;
  remove: (id: string) => void;
}) {
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const ownerRef = useRef<HTMLInputElement>(null);
  const description = useDraftField(
    c.description ?? "",
    (next) => {
      const trimmed = next.trim();
      update(c.id, { description: trimmed.length ? trimmed : undefined });
      logUpdate(c.id, ["description"]);
    },
    descriptionRef
  );
  const owner = useDraftField(
    c.owner ?? "",
    (next) => {
      const trimmed = next.trim();
      update(c.id, { owner: trimmed.length ? trimmed : undefined });
      logUpdate(c.id, ["owner"]);
    },
    ownerRef
  );
  const [newLink, setNewLink] = useState("");
  const newLinkRef = useRef<HTMLInputElement>(null);

  const addEvidence = () => {
    const safe = evidenceLink(newLink.trim());
    if (!safe) {
      toast.error("Evidence URL must be http(s) and well-formed");
      return;
    }
    update(c.id, (now) => ({ evidenceLinks: [...now.evidenceLinks, safe] }));
    logEvidence(c.id, safe);
    setNewLink("");
  };

  const removeEvidence = (idx: number) => {
    const was = c.evidenceLinks;
    const left = was.filter((_, i) => i !== idx);
    undoable({
      label: `Removed an evidence link from ${c.controlId}`,
      apply: () => update(c.id, { evidenceLinks: left }),
      // Back at its place; a link added since stays.
      revert: () =>
        update(c.id, (now) => ({
          evidenceLinks: putBackList(now.evidenceLinks, was, left, (url) => url),
        })),
    });
    logUpdate(c.id, ["evidenceLinks"]);
  };

  const note = statusNote(c);

  const edit = useInlineEdit();
  const saveBasics = (next: ControlBasics) => {
    edit.stop({ refocus: true });
    // Only what was changed: the rest may have been changed elsewhere since.
    const fields = (["controlId", "framework", "title"] as const).filter((k) => next[k] !== c[k]);
    if (fields.length === 0) return;
    update(c.id, Object.fromEntries(fields.map((k) => [k, next[k]])));
    logUpdate(c.id, fields);
  };

  return (
    <Card className="ink-box relative">
      {/* A sheet from a ring binder. */}
      <PunchedHole className="top-[22%]" />
      <PunchedHole className="bottom-[22%]" />
      <CardContent className="space-y-2 p-3 sm:pl-10">
        {edit.editing ? (
          <BasicsEditor c={c} onSave={saveBasics} onCancel={() => edit.stop({ refocus: true })} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-data text-xs">
              {FRAMEWORK_LABEL[c.framework]}
            </Badge>
            <span className="min-w-0 font-data text-text text-sm">{c.controlId}</span>
            <span className="text-text font-medium text-sm flex-1 basis-40 min-w-0 [overflow-wrap:anywhere]">
              {c.title}
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <InkArt
                drawing={STATUS_STAMP[c.status] ?? STATUS_STAMP.not_started}
                still
                className="h-10 w-10 shrink-0"
              />
              <Select
                value={c.status}
                onValueChange={(v) => {
                  update(c.id, { status: v as Status });
                  logUpdate(c.id, ["status"]);
                }}
              >
                <SelectTrigger
                  className="h-8 w-36 bg-bg border-border text-xs capitalize"
                  aria-label={`Status for ${c.controlId}`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              ref={edit.triggerRef}
              variant="ghost"
              size="sm"
              onClick={edit.start}
              className="text-sub hover:text-text min-touch-coarse"
              aria-label={`Edit ${c.controlId}`}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              data-remove-control
              onClick={() => remove(c.id)}
              className="text-sub hover:text-danger"
              aria-label={`Remove ${c.controlId}`}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-2">
          <Input
            ref={ownerRef}
            value={owner.draft}
            onChange={(e) => owner.setDraft(e.target.value)}
            onBlur={owner.onBlur}
            placeholder="Owner..."
            className="bg-bg border-border text-xs"
            aria-label={`Owner for ${c.controlId}`}
          />
          <Textarea
            ref={descriptionRef}
            rows={2}
            value={description.draft}
            onChange={(e) => description.setDraft(e.target.value)}
            onBlur={description.onBlur}
            placeholder="Description (optional)..."
            className="bg-bg border-border text-xs"
            aria-label={`Description for ${c.controlId}`}
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1 text-xs text-sub">
            <LinkIcon className="w-3 h-3" aria-hidden="true" /> Evidence ({c.evidenceLinks.length})
          </div>
          {c.evidenceLinks.length > 0 && (
            <div className="relative pb-1 pt-1.5">
              <InkArt
                drawing={PAPER_CLIP}
                still
                className="pointer-events-none absolute left-0 top-0 z-10 h-10 w-10"
              />
              <ul>
                {c.evidenceLinks.map((url, i) => (
                  <li
                    key={`${c.id}-evidence-${i}`}
                    className="-mt-px flex min-h-9 items-center gap-2 rounded-sm border border-border bg-surface py-0.5 pl-10 pr-1 text-xs odd:mr-1 even:ml-1 print:pl-3"
                  >
                    <StoredLink url={url} />
                    <Button
                      variant="ghost"
                      size="sm"
                      data-remove-row
                      onClick={(e) =>
                        removeFocusedRow(
                          e.currentTarget,
                          () => removeEvidence(i),
                          () => newLinkRef.current
                        )
                      }
                      className="h-6 w-6 p-0 text-sub hover:text-danger"
                      aria-label="Remove evidence link"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex gap-1.5">
            <Input
              ref={newLinkRef}
              value={newLink}
              onChange={(e) => setNewLink(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addEvidence();
                }
              }}
              placeholder="https://wiki/runbook..."
              className="min-w-0 bg-bg border-border text-xs h-8"
              aria-label={`New evidence link for ${c.controlId}`}
            />
            <Button
              size="sm"
              onClick={addEvidence}
              className="h-8 shrink-0 px-2 bg-accent text-bg hover:bg-accent/90"
              aria-label={`Add evidence link to ${c.controlId}`}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
        {note && (
          <div className={cn("flex items-center gap-1.5 text-xs", note.className)}>
            {c.status === "verified" && c.evidenceLinks.length === 0 && (
              <InkArt drawing={MISSING_SHEET} still className="h-7 w-7 shrink-0" />
            )}
            {note.text}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PunchedHole({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute left-3 hidden h-3.5 w-3.5 rounded-full border-[1.5px] border-text bg-bg sm:block",
        className
      )}
    />
  );
}

/**
 * So that one framework or five fill the card's width in rows that match. By the
 * card's own width: with the site's menu open a tablet has room for two or three.
 */
const SHEETS_ACROSS = [
  "",
  "@sm:max-w-xs",
  "@sm:grid-cols-2",
  "@xl:grid-cols-3",
  "@sm:grid-cols-2 @3xl:grid-cols-4",
  "@sm:grid-cols-2 @xl:grid-cols-3 @4xl:grid-cols-5",
];

/* ── Main client ────────────────────────────────────────────────────────── */

export function ControlMapClient() {
  const [state, setState] = useControlMap();
  const { log } = useHistoryLogger("control-map");

  // Add-form draft state.
  const [controlId, setControlId] = useState("");
  const [framework, setFramework] = useState<Framework>("soc2");
  const [title, setTitle] = useState("");
  const [owner, setOwner] = useState("");
  const [status, setStatus] = useState<Status>("not_started");
  const [description, setDescription] = useState("");

  const formRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const needs = useRequiredBoxes(formRef, { controlId, title }, NEEDED);

  const addControl = () => {
    if (!needs.filled()) return;
    const control: Control = {
      id: crypto.randomUUID(),
      controlId: controlId.trim(),
      framework,
      title: title.trim(),
      owner: owner.trim() || undefined,
      status,
      evidenceLinks: [],
      description: description.trim() || undefined,
    };
    setState((s) => ({ controls: [control, ...s.controls] }));
    log(CONTROL_MAP_ACTIONS.CONTROL_ADDED, {
      controlDbId: control.id,
      controlId: control.controlId,
      framework: control.framework,
      title: control.title,
      description: control.description,
    });
    setControlId("");
    setTitle("");
    setOwner("");
    setDescription("");
    setStatus("not_started");
  };

  const update = (id: string, patch: ControlPatch) => {
    setState((s) => ({
      controls: s.controls.map((c) =>
        c.id === id ? { ...c, ...(typeof patch === "function" ? patch(c) : patch) } : c
      ),
    }));
  };
  const logUpdate = (id: string, fields: string[]) => {
    log(CONTROL_MAP_ACTIONS.CONTROL_UPDATED, { controlDbId: id, fields });
  };
  const logEvidence = (id: string, url: string) => {
    log(CONTROL_MAP_ACTIONS.EVIDENCE_ADDED, { controlDbId: id, url });
  };
  const remove = (id: string) => {
    const c = state.controls.find((x) => x.id === id);
    removeWithUndo<Control>({
      label: `Removed ${c?.controlId ?? "the control"}`,
      update: (fn) => setState((s) => ({ controls: fn(s.controls) })),
      match: (x) => x.id === id,
    });
    log(CONTROL_MAP_ACTIONS.CONTROL_REMOVED, {
      controlDbId: id,
      controlId: c?.controlId,
      framework: c?.framework,
    });
  };

  /* ── Aggregations ───────────────────────────────────────────────────── */

  // By framework, then by control ID as the standard numbers them: CC6.2
  // before CC6.10. The list, the CSV and the prompts all read in this order.
  const sorted = useMemo(
    () =>
      [...state.controls].sort(
        (a, b) =>
          a.framework.localeCompare(b.framework) ||
          a.controlId.localeCompare(b.controlId, undefined, { numeric: true })
      ),
    [state.controls]
  );

  const totalControls = state.controls.length;

  const verifiedCount = useMemo(
    () => state.controls.filter((c) => c.status === "verified").length,
    [state.controls]
  );
  const pctVerified = totalControls === 0 ? 0 : (verifiedCount / totalControls) * 100;
  // Verified is a menu pick, not a check: this counts the Verified controls
  // that also have evidence attached, so a bare Verified shows on the
  // "Verified with evidence" tile. Open gaps still counts only Not started
  // and In progress.
  const verifiedWithEvidence = useMemo(
    () =>
      state.controls.filter((c) => c.status === "verified" && c.evidenceLinks.length > 0).length,
    [state.controls]
  );

  const evidenceCount = useMemo(
    () => state.controls.reduce((acc, c) => acc + c.evidenceLinks.length, 0),
    [state.controls]
  );

  const byFramework = useMemo(() => {
    const map = new Map<Framework, { total: number; implemented: number }>();
    for (const c of state.controls) {
      const cell = map.get(c.framework) ?? { total: 0, implemented: 0 };
      cell.total++;
      if (c.status === "implemented" || c.status === "verified") cell.implemented++;
      map.set(c.framework, cell);
    }
    // Sort entries in canonical FRAMEWORK_OPTIONS order so the dashboard
    // always displays SOC 2 → ISO 27001 → HIPAA → GDPR → Custom regardless of
    // which framework was added first.
    const order = new Map<Framework, number>(FRAMEWORK_OPTIONS.map((o, i) => [o.value, i]));
    return Array.from(map.entries())
      .map(([fw, v]) => ({ framework: fw, ...v }))
      .sort((a, b) => (order.get(a.framework) ?? 0) - (order.get(b.framework) ?? 0));
  }, [state.controls]);

  const gapsCount = useMemo(
    () =>
      state.controls.filter((c) => c.status === "not_started" || c.status === "in_progress").length,
    [state.controls]
  );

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
      toolName: "Compliance Control Map",
      prompts: generateControlMapPrompts(
        {
          controls: sorted.map((c) => ({
            controlId: c.controlId,
            framework: FRAMEWORK_LABEL[c.framework],
            title: c.title,
            status: c.status,
            owner: c.owner,
            evidenceCount: c.evidenceLinks.length,
            description: c.description,
          })),
          totalControls,
          pctVerified,
          byFramework: byFramework.map((b) => ({
            framework: FRAMEWORK_LABEL[b.framework],
            total: b.total,
            implemented: b.implemented,
          })),
        },
        workspace
      ),
    }),
    [sorted, totalControls, pctVerified, byFramework, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="control-map"
      title="Compliance Control Map"
      description="Map team controls to SOC 2 / ISO 27001 / HIPAA / GDPR with evidence links and per-framework completion."
      category="Security & Compliance"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="control-map"
          csvData={{
            headers: [
              "Control ID",
              "Framework",
              "Title",
              "Status",
              "Owner",
              "Evidence Count",
              "Evidence URLs",
              "Description",
            ],
            rows: sorted.map((c) => [
              c.controlId,
              FRAMEWORK_LABEL[c.framework],
              c.title,
              c.status,
              c.owner ?? "",
              c.evidenceLinks.length,
              c.evidenceLinks.join(" | "),
              c.description ?? "",
            ]),
          }}
          jsonData={state}
        />
      </ActionRow>

      {/* Two to a row beside an open menu: three leave no room for the drawings. */}
      <KpiGrid cols={[2, 2, 3, 5]}>
        <StatCard
          variant="compact"
          art={CONTROL_SHEETS}
          label="Total controls"
          value={totalControls}
          valueClassName="text-accent"
        />
        <StatCard
          variant="compact"
          art={STATUS_STAMP[verifiedCount > 0 ? "verified" : "not_started"]}
          label="% verified"
          value={`${pctVerified.toFixed(0)}%`}
          tone={pctVerified >= 80 ? "success" : pctVerified >= 50 ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          art={PROVEN[verifiedWithEvidence > 0 ? 1 : 0]}
          label="Verified with evidence"
          value={verifiedWithEvidence}
          hint={`of ${verifiedCount} verified`}
          tone={verifiedWithEvidence < verifiedCount ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          art={WALL[gapsCount > 0 ? "gap" : totalControls > 0 ? "whole" : "none"]}
          label="Open gaps"
          value={gapsCount}
          tone={gapsCount > 0 ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          art={evidenceCount > 0 ? EVIDENCE : MISSING_SHEET}
          label="Evidence items"
          value={evidenceCount}
        />
      </KpiGrid>

      {byFramework.length > 0 && (
        <SectionCard
          title="Compliance dashboard"
          icon={ShieldCheck}
          className="mb-6 bg-surface border-border"
        >
          <div className="@container">
            <div className={cn("grid gap-3", SHEETS_ACROSS[byFramework.length])}>
              {byFramework.map((f) => {
                const pct = Math.min(100, (f.implemented / Math.max(1, f.total)) * 100);
                return (
                  <div key={f.framework} className="ink-box relative p-4">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-1.5 rounded border border-border"
                    />
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="block text-sm font-semibold text-text">
                          {FRAMEWORK_LABEL[f.framework]}
                        </span>
                        <span className="block font-data text-xs text-sub">
                          {f.implemented} / {f.total}{" "}
                          <span className="text-accent">({pct.toFixed(0)}%)</span>
                        </span>
                      </div>
                      <InkArt
                        drawing={f.implemented === f.total ? SEAL : SEAL_PLACE}
                        still
                        rich
                        className="-mr-1 -mt-1 h-14 w-14 shrink-0"
                      />
                    </div>
                    <Progress
                      value={pct}
                      aria-label={`${FRAMEWORK_LABEL[f.framework]} controls implemented`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </SectionCard>
      )}

      <SectionCard title="New control" icon={ShieldCheck} className="mb-6 bg-surface border-border">
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <div ref={formRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label htmlFor="cm-control-id" className="text-xs text-sub">
                Control ID
              </Label>
              <Input
                id="cm-control-id"
                value={controlId}
                onChange={(e) => setControlId(e.target.value)}
                placeholder="CC6.1, A.9.4.2..."
                className="bg-bg border-border font-data"
                aria-invalid={needs.missing.controlId ? true : undefined}
                aria-describedby={needs.missing.controlId ? "cm-control-id-error" : undefined}
              />
              {needs.missing.controlId && (
                <p id="cm-control-id-error" role="alert" className="text-xs text-danger">
                  {needs.missing.controlId}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="cm-framework" className="text-xs text-sub">
                Framework
              </Label>
              <Select value={framework} onValueChange={(v) => setFramework(v as Framework)}>
                <SelectTrigger id="cm-framework" className="bg-bg border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FRAMEWORK_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="cm-title" className="text-xs text-sub">
                Title
              </Label>
              <Input
                id="cm-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Logical access removal on termination"
                className="bg-bg border-border"
                aria-invalid={needs.missing.title ? true : undefined}
                aria-describedby={needs.missing.title ? "cm-title-error" : undefined}
              />
              {needs.missing.title && (
                <p id="cm-title-error" role="alert" className="text-xs text-danger">
                  {needs.missing.title}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="cm-owner" className="text-xs text-sub">
                Owner (optional)
              </Label>
              <Input
                id="cm-owner"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="Security team, IT-ops..."
                className="bg-bg border-border"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cm-status" className="text-xs text-sub">
                Initial status
              </Label>
              <Select value={status} onValueChange={(v) => setStatus(v as Status)}>
                <SelectTrigger id="cm-status" className="bg-bg border-border capitalize">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="cm-description" className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id="cm-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What the control does, who it protects..."
                className="bg-bg border-border text-sm"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <Button onClick={addControl} className="gap-2 bg-accent text-bg hover:bg-accent/90">
                <Plus className="w-4 h-4" />
                Add control
              </Button>
            </div>
          </div>
        </ReadyFieldset>
      </SectionCard>

      <div ref={listRef} className="space-y-2">
        {sorted.map((c, at) => (
          <ControlRow
            key={c.id}
            c={c}
            update={update}
            logUpdate={logUpdate}
            logEvidence={logEvidence}
            remove={(id) => {
              remove(id);
              focusAfterRemoval(listRef, "[data-remove-control]", at, () =>
                document.getElementById("cm-control-id")
              );
            }}
          />
        ))}
        {state.controls.length === 0 && (
          <EmptyState picture={AMR_CONTROL_MAP} icon={ShieldCheck}>
            No controls yet. Add a control above to begin mapping coverage.
          </EmptyState>
        )}
      </div>
    </ToolPageWrapper>
  );
}
