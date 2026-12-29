"use client";

/**
 * One training module: its title, the objectives it serves, its four part
 * cards (one column on a phone, 2×2 from md, four across from lg), a break
 * after it, Move up and Move down, Run this module, and Ask Amr to draft the
 * parts (or Draft without AI). Each part has its minutes (the module runs
 * 240 at most), what happens, "Pick an idea", the tool that helps and its
 * materials. Every field saves when it's left; picking an idea and
 * accepting a drafted part have Undo.
 */

import { useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { ArrowDown, ArrowUp, ExternalLink, Lightbulb, Play, Trash2 } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { InkArt } from "@/components/ink/ink-art";
import { MiniDial } from "@/components/ink/mini-dial";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import {
  draftModuleInputFor,
  trainingDraftModuleTask,
  type DraftModuleOutput,
} from "@/lib/ai/tasks/training-planner.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { getToolById } from "@/lib/constants/tools";
import { TRAINING_PLANNER_ACTIONS } from "@/lib/history/event-actions";
import { TRAINING_MODULE_AI_LINE } from "@/lib/site/training-disclosure";
import {
  TOOL_LIST_MAX,
  TRAINING_MATERIAL_MAX,
  TRAINING_MODULE_MAX_MINUTES,
  type FourC,
  type TrainingModule,
  type TrainingPart,
} from "@/lib/stores/workspace-types";
import { FOUR_C_ART } from "@/lib/ink/drawings/options/training-planner";
import { ideasFor, ideaById } from "@/lib/training/ideas";
import {
  BREAK_MAX,
  MODULE_MINUTES_MIN,
  TRAINING_ACTIVITY_MAX,
  TRAINING_TITLE_MAX,
  countOf,
  draftPartsFor,
  moduleMinutes,
  withDraftedPart,
  withPart,
  type DraftedPart,
} from "@/lib/training/model";
import { FOUR_C_LABEL, FOUR_C_MEANING } from "@/lib/training/parts";
import { undoable } from "@/lib/utils/undoable";
import { latinCommas } from "@/lib/utils/typed-list";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { keptNote } from "@/lib/utils/undo-note";
import { cn } from "@/lib/utils";
import type { PlanHandle, PlanWrite } from "./plan-handle";
import { PART_SHADE } from "./plan-strip";

const knownTool = (id: string) => Boolean(getToolById(id));
const short = (s: string, max = 40) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/**
 * The minutes typed in a box, where a cleared one means none. A slip the
 * browser can't read ("10-") gives "" too: that is no number, not none.
 */
const minutesIn = (el: HTMLInputElement, typed: string) =>
  el.validity?.badInput ? Number.NaN : Number(typed.trim() || "0");

/** Where a part's tool chip goes: the tool's own page (Liberating Structures opens the structure). */
function toolLink(part: TrainingPart): { href: string; name: string } | null {
  const tool = part.tool ? getToolById(part.tool) : undefined;
  if (!tool) return null;
  const href =
    tool.id === "liberating-structures" && part.structure
      ? `${tool.path}?structure=${encodeURIComponent(part.structure)}`
      : tool.path;
  return { href, name: tool.name };
}

export interface ModuleCardProps {
  handle: PlanHandle;
  module: TrainingModule;
  index: number;
  count: number;
  /** Write the module back: the plan as saved, or why nothing was (the card shows it). */
  saveModule: (next: TrainingModule) => PlanWrite;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onRun: () => void;
  /** Why Run this module can't start, if anything (another run is on). */
  runBlocked?: string | null;
}

export function ModuleCard({
  handle,
  module,
  index,
  count,
  saveModule,
  onMove,
  onRemove,
  onRun,
  runBlocked,
}: ModuleCardProps) {
  const { plan } = handle;
  const title = module.title;
  const minutes = moduleMinutes(module);
  const [titleDraft, setTitleDraft] = useTypedDraft(title);
  const [breakDraft, setBreakDraft] = useTypedDraft(String(module.breakAfter ?? 0));
  const [problem, setProblem] = useState<string | null>(null);
  const headingId = `${module.id}-module-heading`;

  /** Save a change to the module; this card says why when it wasn't saved. */
  const save = (next: TrainingModule) => {
    const w = saveModule(next);
    setProblem(w.ok ? null : w.message);
  };
  const commitTitle = () => {
    const next = titleDraft.replace(/\s+/g, " ").trim().slice(0, TRAINING_TITLE_MAX);
    if (!next) {
      setTitleDraft(title);
      return;
    }
    if (next !== title) save({ ...module, title: next });
  };
  const commitBreak = (el: HTMLInputElement) => {
    const n = minutesIn(el, breakDraft);
    if (!Number.isInteger(n) || n < 0 || n > BREAK_MAX) {
      setProblem(`A break is a whole number of minutes, 0 to ${BREAK_MAX}.`);
      setBreakDraft(String(module.breakAfter ?? 0));
      return;
    }
    setProblem(null);
    if (n === (module.breakAfter ?? 0)) return;
    const { breakAfter: _old, ...rest } = module;
    void _old;
    save(n > 0 ? { ...rest, breakAfter: n } : rest);
  };
  const toggleServes = (id: string, on: boolean) => {
    const serves = (module.serves ?? []).filter((s) => s !== id);
    if (on) serves.push(id);
    const { serves: _old, ...rest } = module;
    void _old;
    save(serves.length > 0 ? { ...rest, serves } : rest);
  };
  const changePart = (c: FourC, patch: Partial<Omit<TrainingPart, "c">>): string | null => {
    const next = withPart(module, c, patch);
    if (!next.ok) return next.message;
    // The part's own line says why, so the card's line stays quiet.
    const w = saveModule(next.module);
    return w.ok ? null : w.message;
  };

  /* ── Ask Amr to draft the parts ── */
  const draftAi = useToolAi(trainingDraftModuleTask);
  const askRef = useRef<HTMLDivElement>(null);
  const [drafted, setDrafted] = useState<{ out: DraftModuleOutput; source: AiSource } | null>(null);
  const draft = drafted ? draftPartsFor(module, drafted.out, knownTool) : null;
  /** The module as the store holds it now (null once it's gone). */
  const storedModule = () => handle.read()?.modules.find((m) => m.id === module.id) ?? null;
  /**
   * Use drafted parts, in order, on the module as it's stored now: one
   * write, one Undo and one log for them all. Returns the indexes left out
   * because they'd take the module past 240 minutes (they stay in the list).
   */
  const acceptParts = (parts: readonly DraftedPart[]): number[] => {
    const all = parts.map((_, i) => i);
    const cur = storedModule();
    if (!cur) return all;
    let next = cur;
    const refused: number[] = [];
    const used: FourC[] = [];
    let why: string | null = null;
    parts.forEach((p, i) => {
      const out = withDraftedPart(next, p);
      if (out.ok) {
        next = out.module;
        used.push(p.c);
      } else {
        refused.push(i);
        why = out.message;
      }
    });
    if (used.length === 0) {
      setProblem(why);
      return all;
    }
    const w = saveModule(next);
    if (!w.ok) {
      setProblem(w.message);
      return all;
    }
    const before = new Map(cur.parts.filter((x) => used.includes(x.c)).map((x) => [x.c, x]));
    undoable({
      id:
        used.length === 1
          ? `training-part-${module.id}-${used[0]}`
          : `training-parts-${module.id}-${used.join("-")}`,
      label:
        used.length === 1
          ? `Used the ${FOUR_C_LABEL[used[0]]} suggestion`
          : `Used ${countOf(used.length, "suggestion")} for “${short(cur.title)}”`,
      // Written just above.
      apply: () => {},
      revert: () => {
        const now = storedModule();
        if (!now) return;
        // Only what the suggestion wrote goes back: words typed over it since stay.
        let kept = false;
        const stays = () => {
          kept = true;
        };
        saveModule({
          ...now,
          parts: now.parts.map((x) => {
            const was = before.get(x.c);
            const put = next.parts.find((n) => n.c === x.c);
            return was && put ? putBackDoc(x, was, put, stays) : x;
          }),
        });
        if (kept) keptNote(`“${short(now.title)}”`)();
      },
    });
    setProblem(why);
    handle.log(TRAINING_PLANNER_ACTIONS.PARTS_DRAFTED, {
      moduleId: module.id,
      source: drafted?.source === "ai" ? "ai" : "starter",
      count: used.length,
    });
    return refused;
  };

  return (
    <article
      aria-labelledby={headingId}
      data-module-card={module.id}
      className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3
          id={headingId}
          tabIndex={-1}
          className="min-w-0 flex-1 basis-48 break-words font-display text-base font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {index + 1}. {title} <span className="text-sm font-normal text-sub">({minutes} min)</span>
        </h3>
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Move “${short(title)}” up`}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Move “${short(title)}” down`}
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Delete “${short(title)}”`}
            onClick={onRemove}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]">
        <label className="block min-w-0 space-y-1 text-sm text-text">
          <span className="font-medium">Module title</span>
          <Input
            aria-label={`Module title for “${short(title)}”`}
            value={titleDraft}
            maxLength={TRAINING_TITLE_MAX}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitTitle();
            }}
          />
        </label>
        <label className="block min-w-0 space-y-1 text-sm text-text">
          <span className="font-medium">Break after (minutes)</span>
          <Input
            aria-label={`Break after “${short(title)}” (minutes)`}
            type="number"
            inputMode="numeric"
            min={0}
            max={BREAK_MAX}
            value={breakDraft}
            onChange={(e) => setBreakDraft(e.target.value)}
            onBlur={(e) => commitBreak(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitBreak(e.currentTarget);
            }}
          />
        </label>
      </div>

      {plan.objectives.length > 0 && (
        <fieldset className="min-w-0 space-y-1">
          <legend className="text-sm font-medium text-text">Serves</legend>
          <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
            {plan.objectives.map((o) => (
              <label
                key={o.id}
                className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-text pointer-fine:md:min-h-9"
              >
                <input
                  type="checkbox"
                  aria-label={`${o.text}, served by “${short(title)}”`}
                  checked={(module.serves ?? []).includes(o.id)}
                  onChange={(e) => toggleServes(o.id, e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
                <span className="min-w-0 break-words">{o.text}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="@container">
        <ul className="grid gap-3 @sm:grid-cols-2 @[40rem]:grid-cols-4">
          {module.parts.map((part) => (
            <PartCard
              key={part.c}
              part={part}
              moduleTitle={title}
              moduleId={module.id}
              share={minutes > 0 ? part.minutes / minutes : 0}
              onChange={(patch) => changePart(part.c, patch)}
              onIdea={(ideaId) => {
                const idea = ideaById(ideaId);
                if (!idea) return null;
                const before = part;
                const next = withPart(module, part.c, {
                  activity: `${idea.label}${/[.?!:]$/.test(idea.label) ? " " : ". "}${idea.how}`,
                  minutes: idea.minutes,
                  tool: idea.tool,
                  structure: idea.structure,
                });
                if (!next.ok) return next.message;
                const w = saveModule(next.module);
                if (!w.ok) return w.message;
                undoable({
                  id: `training-idea-${module.id}-${part.c}`,
                  label: `Used “${short(idea.label)}”`,
                  // Written just above.
                  apply: () => {},
                  revert: () => {
                    const cur = handle.read()?.modules.find((m) => m.id === module.id);
                    if (!cur) return;
                    const put = next.module.parts.find((x) => x.c === part.c) ?? before;
                    saveModule({
                      ...cur,
                      parts: cur.parts.map((x) =>
                        x.c === part.c
                          ? putBackDoc(x, before, put, keptNote(`“${short(cur.title)}”`))
                          : x
                      ),
                    });
                  },
                });
                return null;
              }}
            />
          ))}
        </ul>
      </div>

      <p role="status" className={cn("text-sm", problem ? "text-warning" : "sr-only")}>
        {problem}
      </p>

      <div className="flex flex-wrap items-start gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          onClick={onRun}
          disabled={Boolean(runBlocked) || minutes === 0}
          aria-label={`Run this module, “${short(title)}”`}
          aria-describedby={runBlocked ? `${module.id}-run-why` : undefined}
        >
          <Play aria-hidden="true" />
          Run this module
        </Button>
        <div ref={askRef} className="min-w-0 space-y-1">
          <AiButton
            task={trainingDraftModuleTask}
            label="Ask Amr to draft the parts"
            fallbackLabel="Draft without AI"
            variant="outline"
            disabledReason={
              minutes < MODULE_MINUTES_MIN
                ? "Give this module at least 5 minutes first."
                : module.parts.every((p) => p.activity.trim())
                  ? "Every part already says what happens."
                  : null
            }
            input={() => draftModuleInputFor(handle.read() ?? plan, module)}
            onResult={(out, meta) => setDrafted({ out, source: meta.source })}
          />
          {(draftAi.available || draftAi.reason === "loading") && (
            <p className="max-w-prose text-xs text-sub">{TRAINING_MODULE_AI_LINE}</p>
          )}
        </div>
      </div>
      {runBlocked && (
        <p id={`${module.id}-run-why`} className="text-xs text-sub">
          {runBlocked}
        </p>
      )}

      {draft && draft.parts.length > 0 && drafted && (
        <div className="space-y-1">
          <AiSuggestions
            items={draft.parts}
            itemKey={(p) => p.c}
            source={drafted.source}
            title={`Parts for “${short(title)}”`}
            acceptLabel="Use"
            render={(p) => ({
              title: `${FOUR_C_LABEL[p.c]} (${p.minutes} min): ${p.activity}`,
              ...(p.tool && getToolById(p.tool)
                ? { detail: `With ${getToolById(p.tool)?.name}` }
                : {}),
            })}
            onAccept={(p) => acceptParts([p]).length === 0}
            onAcceptAll={(items) => acceptParts(items)}
            onDismiss={() => setDrafted(null)}
            returnFocus={() =>
              askRef.current?.querySelector<HTMLElement>('[data-testid="ai-button"]')
            }
          />
          {draft.note && <p className="text-xs text-sub">{draft.note}</p>}
        </div>
      )}
      {draft && draft.parts.length === 0 && (
        <p className="text-sm text-sub">
          {module.parts.every((p) => p.activity.trim())
            ? "Nothing to suggest: every part already says what happens."
            : "Nothing to suggest this time. Try again, or pick an idea for each empty part."}
        </p>
      )}
    </article>
  );
}

function PartCard({
  part,
  moduleTitle,
  moduleId,
  share,
  onChange,
  onIdea,
}: {
  part: TrainingPart;
  moduleTitle: string;
  moduleId: string;
  /** How much of the module's time it takes, 0 to 1. */
  share: number;
  /** A sentence when the change wasn't saved. */
  onChange: (patch: Partial<Omit<TrainingPart, "c">>) => string | null;
  onIdea: (ideaId: string) => string | null;
}) {
  const label = FOUR_C_LABEL[part.c];
  const where = `${label} in “${short(moduleTitle)}”`;
  const [minutes, setMinutes] = useTypedDraft(String(part.minutes));
  const [activity, setActivity] = useTypedDraft(part.activity);
  const materialsText = (part.materials ?? []).join(", ");
  const [materials, setMaterials] = useTypedDraft(materialsText);
  const [error, setError] = useState<string | null>(null);
  const link = toolLink(part);
  const errorId = `${moduleId}-${part.c}-error`;

  const commitMinutes = (el: HTMLInputElement) => {
    const n = minutesIn(el, minutes);
    if (!Number.isInteger(n) || n < 0 || n > TRAINING_MODULE_MAX_MINUTES) {
      setError(`Minutes are a whole number from 0 to ${TRAINING_MODULE_MAX_MINUTES}.`);
      setMinutes(String(part.minutes));
      return;
    }
    if (n === part.minutes) {
      setError(null);
      return;
    }
    const why = onChange({ minutes: n });
    setError(why);
    if (why) setMinutes(String(part.minutes));
  };
  const commitActivity = () => {
    const next = activity.slice(0, TRAINING_ACTIVITY_MAX);
    if (next === part.activity) return;
    setError(onChange({ activity: next }));
  };
  const commitMaterials = () => {
    const list = latinCommas(materials)
      .split(/[,;\n]/)
      .map((m) => m.replace(/\s+/g, " ").trim().slice(0, TRAINING_MATERIAL_MAX))
      .filter(Boolean)
      .slice(0, TOOL_LIST_MAX.trainingMaterials);
    if (list.join(", ") === materialsText) {
      setMaterials(materialsText);
      return;
    }
    setError(onChange({ materials: list }));
  };

  return (
    <li className="min-w-0 space-y-2 overflow-hidden rounded-md border border-border bg-bg p-3">
      {/* Side by side the four heads are one height, so the fields under them line up. */}
      <div
        className={cn(
          "-mx-3 -mt-3 min-w-0 border-b border-border p-3 @[40rem]:min-h-[7.75rem]",
          PART_SHADE[part.c]
        )}
      >
        <div className="flex items-center gap-2">
          <InkArt drawing={FOUR_C_ART[part.c]} still rich className="h-11 w-11 shrink-0" />
          <p className="min-w-0 text-sm font-semibold text-text">{label}</p>
        </div>
        <p className="mt-1.5 text-xs text-text">{FOUR_C_MEANING[part.c]}</p>
      </div>
      <label className="block space-y-1 text-xs text-sub">
        <span className="flex items-center justify-between gap-2">
          <span>Minutes</span>
          <MiniDial left={share} color="var(--accent)" className="h-6 w-6 shrink-0" />
        </span>
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          max={TRAINING_MODULE_MAX_MINUTES}
          aria-label={`Minutes for ${where}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          onBlur={(e) => commitMinutes(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitMinutes(e.currentTarget);
          }}
        />
      </label>
      <label className="block space-y-1 text-xs text-sub">
        <span>What happens</span>
        <Textarea
          aria-label={`What happens in ${where}`}
          rows={3}
          value={activity}
          maxLength={TRAINING_ACTIVITY_MAX}
          onChange={(e) => setActivity(e.target.value)}
          onBlur={commitActivity}
          placeholder="e.g. pairs share what they know"
        />
      </label>
      {/* A menu, not a select: arrowing through a select's ideas used each one it passed. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-start gap-1"
            aria-label={`Pick an idea for ${where}`}
          >
            <Lightbulb aria-hidden="true" />
            Pick an idea
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          {ideasFor(part.c).map((idea) => (
            <DropdownMenuItem key={idea.id} onSelect={() => setError(onIdea(idea.id))}>
              <span className="min-w-0 break-words">
                {idea.label} ({idea.minutes} min)
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <label className="block space-y-1 text-xs text-sub">
        <span>Materials (a comma between each)</span>
        <Input
          aria-label={`Materials for ${where}`}
          value={materials}
          onChange={(e) => setMaterials(e.target.value)}
          onBlur={commitMaterials}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitMaterials();
          }}
          placeholder="e.g. sticky notes, timer"
          // Four across, the box is a little shorter than the hint.
          className="@[40rem]:placeholder:text-xs"
        />
      </label>
      {link && (
        <Link
          href={link.href}
          prefetch={false}
          aria-label={`Open ${link.name} for ${where}`}
          className="min-touch-coarse inline-flex items-center gap-1 text-xs text-accent hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          Open {link.name}
        </Link>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
