"use client";

/**
 * One training plan: its details (Edit plan, Delete plan), the outline, its
 * modules, the timeline, What to check, the ROTI, the sessions logged, its
 * open questions, Add to calendar and the 4Cs credit.
 */

import { Fragment, useRef, useState, type Ref } from "react";
import {
  AlertTriangle,
  CalendarPlus,
  ClipboardList,
  HelpCircle,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  Vote,
} from "lucide-react";
import { SourceLink } from "@/components/handoff/source-link";
import { SectionCard } from "@/components/shared/section-card";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TRAINING_PLANNER_ACTIONS } from "@/lib/history/event-actions";
import {
  TOOL_LIST_MAX,
  TRAINING_MODULE_MAX_MINUTES,
  type TrainingModule,
} from "@/lib/stores/workspace-types";
import {
  DEFAULT_MODULE_MINUTES,
  MODULES_FULL,
  MODULE_MINUTES_MIN,
  TRAINING_TITLE_MAX,
  blankModule,
  calendarProblem,
  dayLabel,
  draftOf,
  durationWords,
  movedModule,
  newTrainingItemId,
  slugOf,
  withDetails,
} from "@/lib/training/model";
import { TRAINING_CREDIT } from "@/lib/training/parts";
import { undoable } from "@/lib/utils/undoable";
import { Between } from "./between";
import { ModuleCard } from "./module-card";
import { OutlinePanel } from "./outline";
import { PlanForm } from "./plan-form";
import type { PlanHandle, PlanWrite } from "./plan-handle";
import { Timeline, WhatToCheck } from "./plan-checks";
import { Questions } from "./questions";
import { Sessions } from "./sessions";
import { cantLoad } from "@/lib/utils/cant-load";

/** The page's ROTI panel, which "Ask the room for a ROTI" opens. */
export const ROTI_PANEL_ID = "training-roti-panel";

const short = (s: string, max = 40) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

export interface PlanViewProps {
  handle: PlanHandle;
  communities: readonly { id: string; name: string }[];
  today: string;
  onRemove: () => void;
  /** Open (or close) the page's ROTI panel on this plan, or go to the one a live room holds open. */
  onAskRoti: () => void;
  /** Its button, which closing the panel goes back to. */
  rotiRef: Ref<HTMLButtonElement>;
  rotiOpen: boolean;
  onRun: (module: TrainingModule) => void;
  /** Why a module can't be run now (another run is on), if anything. */
  runBlocked: string | null;
  /** A session Save round just made, to open for editing. */
  openSessionId: string | null;
  onSessionOpened: () => void;
}

export function PlanView({
  handle,
  communities,
  today,
  onRemove,
  onAskRoti,
  rotiRef,
  rotiOpen,
  onRun,
  runBlocked,
  openSessionId,
  onSessionOpened,
}: PlanViewProps) {
  const { plan } = handle;
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newMinutes, setNewMinutes] = useState(String(DEFAULT_MODULE_MINUTES));
  const [addError, setAddError] = useState<string | null>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const community = communities.find((c) => c.id === plan.communityId);
  const full = plan.modules.length >= TOOL_LIST_MAX.trainingModules;
  const calendarWhy = calendarProblem(plan);

  /** Write a module back. The module's card says why when it wasn't saved, so nothing shows here. */
  const saveModule = (next: TrainingModule): PlanWrite => {
    const w = handle.write((p, now) =>
      p.modules.some((m) => m.id === next.id)
        ? { ...p, modules: p.modules.map((m) => (m.id === next.id ? next : m)), updatedAt: now }
        : null
    );
    if (w.ok) handle.log(TRAINING_PLANNER_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    return w;
  };

  const addModule = () => {
    const title = newTitle.replace(/\s+/g, " ").trim();
    const minutes = Number(newMinutes.trim());
    if (!title) {
      setAddError("Give the module a title.");
      addRef.current?.focus();
      return;
    }
    if (
      !Number.isInteger(minutes) ||
      minutes < MODULE_MINUTES_MIN ||
      minutes > TRAINING_MODULE_MAX_MINUTES
    ) {
      setAddError(
        `A module runs ${MODULE_MINUTES_MIN} to ${TRAINING_MODULE_MAX_MINUTES} minutes. Split a longer one in two.`
      );
      return;
    }
    const made = blankModule(newTrainingItemId(), title, minutes);
    const w = handle.write((p, now) =>
      p.modules.length >= TOOL_LIST_MAX.trainingModules
        ? null
        : { ...p, modules: [...p.modules, made], updatedAt: now }
    );
    if (!w.ok) {
      setAddError(w.message ?? MODULES_FULL);
      return;
    }
    handle.log(TRAINING_PLANNER_ACTIONS.MODULE_ADDED, { planId: plan.id, moduleId: made.id });
    handle.announce(`Added “${short(made.title)}”, ${minutes} minutes.`);
    setNewTitle("");
    setNewMinutes(String(DEFAULT_MODULE_MINUTES));
    setAddError(null);
    addRef.current?.focus();
  };

  const removeModule = (m: TrainingModule) => {
    const at = plan.modules.findIndex((x) => x.id === m.id);
    const ran = new Set(
      (plan.deliveries ?? []).filter((d) => (d.moduleIds ?? []).includes(m.id)).map((d) => d.id)
    );
    undoable({
      id: `training-module-${m.id}`,
      label: `Deleted “${short(m.title)}”`,
      apply: () => {
        // A session's modules name only the plan's own, so the deleted one goes from them too.
        handle.write((p, now) => ({
          ...p,
          modules: p.modules.filter((x) => x.id !== m.id),
          ...(p.deliveries
            ? {
                deliveries: p.deliveries.map((d) => {
                  if (!(d.moduleIds ?? []).includes(m.id)) return d;
                  const moduleIds = (d.moduleIds ?? []).filter((id) => id !== m.id);
                  const { moduleIds: _old, ...rest } = d;
                  void _old;
                  return moduleIds.length > 0 ? { ...rest, moduleIds } : rest;
                }),
              }
            : {}),
          updatedAt: now,
        }));
        handle.log(TRAINING_PLANNER_ACTIONS.MODULE_REMOVED, { planId: plan.id, moduleId: m.id });
      },
      revert: () => {
        handle.write((p, now) => {
          if (p.modules.some((x) => x.id === m.id)) return null;
          const modules = [...p.modules];
          modules.splice(Math.min(at, modules.length), 0, m);
          return {
            ...p,
            modules,
            ...(p.deliveries
              ? {
                  deliveries: p.deliveries.map((d) =>
                    ran.has(d.id) ? { ...d, moduleIds: [...(d.moduleIds ?? []), m.id] } : d
                  ),
                }
              : {}),
            updatedAt: now,
          };
        });
      },
    });
    setTimeout(() => {
      const cards = document.querySelectorAll<HTMLElement>("[data-module-card] h3");
      (cards[Math.min(at, cards.length - 1)] ?? addRef.current)?.focus();
    }, 0);
  };

  const move = (m: TrainingModule, dir: -1 | 1) => {
    const w = handle.write((p, now) => {
      const next = movedModule(p, m.id, dir);
      return next === p ? null : { ...next, updatedAt: now };
    });
    if (!w.ok) return;
    handle.log(TRAINING_PLANNER_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    const to = w.plan.modules.findIndex((x) => x.id === m.id);
    handle.announce(`Moved “${short(m.title)}” to place ${to + 1} of ${w.plan.modules.length}.`);
    // Keep focus on the same control, or the other one once it reaches an end.
    setTimeout(() => {
      const label = `Move “${short(m.title)}” ${dir < 0 ? "up" : "down"}`;
      const other = `Move “${short(m.title)}” ${dir < 0 ? "down" : "up"}`;
      const find = (name: string) =>
        Array.from(document.querySelectorAll<HTMLButtonElement>("button[aria-label]")).find(
          (b) => b.getAttribute("aria-label") === name
        );
      const here = find(label);
      (here && !here.disabled ? here : find(other))?.focus();
    }, 0);
  };

  const addToCalendar = async () => {
    if (calendarWhy) return;
    const code = await Promise.all([
      import("@/lib/training/calendar"),
      import("@/lib/sprints/ics"),
      import("@/lib/utils/export"),
    ]).catch(cantLoad("the calendar file"));
    if (!code) return;
    const [{ trainingCalendarEntry }, { icsFile }, { exportToICS }] = code;
    const entry = trainingCalendarEntry(
      plan,
      typeof window === "undefined" ? "" : window.location.origin
    );
    if (!entry) return;
    exportToICS(icsFile([entry], new Date()), `training-${slugOf(plan.title)}`);
  };

  const facts = [
    plan.audience ? `For ${plan.audience}` : "",
    plan.minutes !== undefined ? `${durationWords(plan.minutes)} to use` : "",
    plan.date
      ? `Next session ${dayLabel(plan.date)}${plan.startTime ? ` at ${plan.startTime}` : ""}`
      : "",
    community ? `For ${community.name}` : "",
  ].filter(Boolean);

  return (
    <div className="min-w-0 space-y-4">
      <SectionCard
        title="The plan"
        icon={ClipboardList}
        actions={
          <div className="flex flex-wrap items-center gap-1">
            <Button
              ref={editRef}
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1"
              aria-expanded={editing}
              onClick={() => setEditing((e) => !e)}
            >
              <Pencil aria-hidden="true" />
              Edit plan
            </Button>
            <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={onRemove}>
              <Trash2 aria-hidden="true" />
              Delete plan
            </Button>
          </div>
        }
      >
        {facts.length > 0 && <p className="text-sm text-sub">{facts.join(" · ")}</p>}
        <SourceLink sourceRef={plan.sourceRef} className="min-touch-coarse mt-1" />
        {editing ? (
          <div className="mt-3">
            <PlanForm
              idPrefix={`${plan.id}-edit`}
              initial={draftOf(plan)}
              communities={communities}
              submitLabel="Save the plan"
              onSave={(values) => {
                const w = handle.write((p, now) => withDetails(p, values, now));
                if (!w.ok) {
                  setProblem(w.message);
                  return;
                }
                handle.log(TRAINING_PLANNER_ACTIONS.PLAN_UPDATED, { planId: plan.id });
                setProblem(null);
                setEditing(false);
                setTimeout(() => editRef.current?.focus(), 0);
              }}
              onCancel={() => {
                setProblem(null);
                setEditing(false);
                setTimeout(() => editRef.current?.focus(), 0);
              }}
            />
            {problem && (
              <p role="alert" className="mt-2 text-sm text-danger">
                {problem}
              </p>
            )}
          </div>
        ) : plan.objectives.length > 0 ? (
          <div className="mt-3 space-y-1">
            <p className="text-sm font-medium text-text">Objectives</p>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-text">
              {plan.objectives.map((o) => (
                <li key={o.id} className="break-words">
                  {o.text}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <p className="mt-3 text-sm text-sub">No objectives yet. Edit plan to add up to six.</p>
        )}
        <div className="mt-4">
          <OutlinePanel handle={handle} />
        </div>
      </SectionCard>

      <SectionCard title="Modules" icon={Layers}>
        <div className="space-y-3">
          {plan.modules.length === 0 && (
            <p className="text-sm text-sub">
              No modules yet. Ask for an outline above, or add one here.
            </p>
          )}
          {plan.modules.map((m, i) => (
            <Fragment key={m.id}>
              <ModuleCard
                handle={handle}
                module={m}
                index={i}
                count={plan.modules.length}
                saveModule={saveModule}
                onMove={(dir) => move(m, dir)}
                onRemove={() => removeModule(m)}
                onRun={() => onRun(m)}
                runBlocked={runBlocked}
              />
              {i < plan.modules.length - 1 && <Between minutes={m.breakAfter} />}
            </Fragment>
          ))}
          {/* noValidate: the browser's own bubble would stand in for the minutes line below. */}
          <form
            noValidate
            className="flex min-w-0 flex-wrap items-end gap-2 border-t border-border pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              addModule();
            }}
          >
            <label className="block min-w-0 flex-1 basis-56 space-y-1 text-sm text-text">
              <span className="font-medium">New module</span>
              <Input
                ref={addRef}
                value={newTitle}
                maxLength={TRAINING_TITLE_MAX}
                disabled={full}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. The events"
              />
            </label>
            <label className="block w-28 min-w-0 space-y-1 text-sm text-text">
              <span className="font-medium">Minutes</span>
              <Input
                type="number"
                inputMode="numeric"
                min={MODULE_MINUTES_MIN}
                max={TRAINING_MODULE_MAX_MINUTES}
                value={newMinutes}
                disabled={full}
                onChange={(e) => setNewMinutes(e.target.value)}
              />
            </label>
            <Button type="submit" size="sm" className="gap-1" disabled={full}>
              <Plus aria-hidden="true" />
              Add module
            </Button>
          </form>
          <p className="text-xs text-sub">
            {full
              ? MODULES_FULL
              : "A new module starts with a split you can change: 15, 25, 45 and 15 per cent of its minutes."}
          </p>
          {addError && (
            <p role="alert" className="text-sm text-danger">
              {addError}
            </p>
          )}
        </div>
      </SectionCard>

      <div className="grid gap-4">
        <SectionCard title="Timeline" icon={ListChecks} className="min-w-0">
          <Timeline plan={plan} />
        </SectionCard>
        <SectionCard title="What to check" icon={AlertTriangle} className="min-w-0">
          <WhatToCheck plan={plan} />
        </SectionCard>
      </div>

      <SectionCard title="Sessions" icon={Vote}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              ref={rotiRef}
              type="button"
              variant="outline"
              size="sm"
              className="gap-1"
              aria-expanded={rotiOpen}
              aria-controls={rotiOpen ? ROTI_PANEL_ID : undefined}
              onClick={onAskRoti}
            >
              <Vote aria-hidden="true" />
              Ask the room for a ROTI
            </Button>
            <p className="min-w-0 flex-1 basis-56 text-xs text-sub">
              How much the session was worth the time people gave it, 0 to 4, without names.
            </p>
          </div>
          <Sessions
            handle={handle}
            today={today}
            openId={openSessionId}
            onOpened={onSessionOpened}
          />
        </div>
      </SectionCard>

      <SectionCard title="Open questions" icon={HelpCircle}>
        <Questions handle={handle} />
      </SectionCard>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          disabled={calendarWhy !== null}
          aria-describedby={calendarWhy ? `${plan.id}-calendar-why` : undefined}
          onClick={() => void addToCalendar()}
        >
          <CalendarPlus aria-hidden="true" />
          Add to calendar
        </Button>
        {calendarWhy && (
          <p id={`${plan.id}-calendar-why`} className="min-w-0 text-xs text-sub">
            {calendarWhy}
          </p>
        )}
      </div>
      <SectionCreditLine credit={TRAINING_CREDIT} />
    </div>
  );
}
