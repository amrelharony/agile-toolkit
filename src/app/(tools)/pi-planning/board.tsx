"use client";

import { useId, type CSSProperties } from "react";
import Link from "@/components/motion/transition-link";
import { CheckCircle2, Link2, MoveRight, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LaneHeadArt, lanePaint, notePaper } from "@/components/boards/board-art";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { Meter } from "@/components/ink/meter";
import { KIND_ART } from "@/lib/ink/drawings/options/pi-planning";
import type { InkTone } from "@/lib/ink/types";
import type { DependencyStatus } from "@/lib/stores/workspace-types";
import { roamLabel } from "@/lib/pi-planning/roam";
import { cn } from "@/lib/utils";
import { dayNear } from "../dependency-map/format";
import { DependencyStatusChip } from "../dependency-map/status-chip";
import type { RefFor } from "@/hooks/use-return-focus";
import { BoardStrings } from "./board-strings";
import {
  EMPTY_ITEM,
  PiItemEditor,
  TeamEditor,
  type ItemDraft,
  type ItemValues,
  type TeamValues,
} from "./forms";
import {
  capacityOf,
  cellLoad,
  teamLoad,
  tidyPoints,
  waitsOnTeam,
  type DependencyView,
} from "./load";
import type { PiItem, PiItemKind, PiState, PiTeam } from "./store";

const KIND_STYLE: Record<PiItemKind, { label: string; paper: InkTone }> = {
  feature: { label: "Feature", paper: "accent2" },
  dependency: { label: "Dependency", paper: "warning" },
  risk: { label: "Risk", paper: "danger" },
};

const pts = (n: number) => `${n} ${n === 1 ? "pt" : "pts"}`;

/** What the board's editor is open on, if anything. */
export type Editing =
  | { kind: "team"; id: string }
  | { kind: "item"; id: string }
  | { kind: "add"; teamId: string; iteration: number }
  | null;

export interface BoardActions {
  saveTeam: (team: PiTeam, v: TeamValues) => void;
  removeTeam: (team: PiTeam) => void;
  addItem: (team: PiTeam, iteration: number, v: ItemValues) => void;
  saveItem: (item: PiItem, v: ItemValues) => void;
  moveItem: (item: PiItem, teamId: string, iteration: number) => void;
  removeItem: (item: PiItem) => void;
  setStatus: (item: PiItem, status: DependencyStatus) => void;
  relink: (item: PiItem) => void;
}

const draftFrom = (item: PiItem, view: DependencyView | undefined): ItemDraft => ({
  title: item.title,
  kind: item.kind,
  points: item.points === undefined ? "" : String(item.points),
  dependsOn: view?.waitsOn ?? item.dependsOn ?? "",
  due: view?.edge?.due ?? "",
  description: item.description ?? "",
});

/** The strip of tape an iteration's name is written on, in its lane's paint. */
function Tape({ tone }: { tone: InkTone }) {
  return (
    <svg
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -inset-x-1 -inset-y-0.5 -z-10 h-[calc(100%+0.25rem)] w-[calc(100%+0.5rem)]"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className={`ink-tint ink-fill-${tone}`}
        d="M2 1.6L98.6 0.6L97.4 5.2L99.6 9.4L97.6 14L99.4 18.6L98 23.4L1.6 22.6L2.8 18L0.4 13.6L2.4 9L0.6 5Z"
        style={{ opacity: 0.45 }}
      />
    </svg>
  );
}

interface BoardProps {
  state: PiState;
  /** Dependency items' live state, by item id. */
  views: ReadonlyMap<string, DependencyView>;
  today: string;
  editing: Editing;
  setEditing: (e: Editing) => void;
  /** Close the open editor, focus back on what opened it. */
  onClose: () => void;
  /** Registers the controls focus returns to (`useReturnFocus`). */
  refFor: RefFor;
  actions: BoardActions;
}

/**
 * The program board: a lane per team, its iterations under each other from lane
 * to lane, and a string from each dependency to the team it waits on. From 768
 * px the lanes scroll together when a PI has more iterations than fit.
 */
export function ProgramBoard(props: BoardProps) {
  const { state, views, editing } = props;
  return (
    <div className="@container rounded-xl border-[1.5px] border-text bg-surface md:overflow-x-auto">
      <div
        className="relative md:min-w-min"
        style={{ "--pi-iterations": state.iterations } as CSSProperties}
      >
        <BoardStrings state={state} views={views} editing={editing} />
        {state.teams.map((team, i) => (
          <TeamLane key={team.id} team={team} place={i} {...props} />
        ))}
      </div>
    </div>
  );
}

/**
 * One team's lane: its capacity and load on a painted strip, then one cell per
 * iteration. A single layout for every width: below 640 px the cells stack, from
 * 640 px they pair up, and from 768 px they line up as the classic team ×
 * iteration row.
 */
function TeamLane({
  team,
  place,
  state,
  views,
  today,
  editing,
  setEditing,
  onClose,
  refFor,
  actions,
}: BoardProps & { team: PiTeam; place: number }) {
  const headingId = useId();
  const cap = capacityOf(team);
  const load = teamLoad(state, team);
  const others = state.teams.filter((t) => t.id !== team.id).map((t) => t.name);
  const editingTeam = editing?.kind === "team" && editing.id === team.id;

  return (
    <section
      // The heading is swapped for the editor while editing; keep the region named.
      {...(editingTeam
        ? { "aria-label": team.name || "Unnamed team" }
        : { "aria-labelledby": headingId })}
      className={cn("min-w-0 print:break-inside-avoid", place > 0 && "border-t border-border")}
    >
      {/* Its own ground from 768 px: a string to a team further on goes behind the words. */}
      <div
        data-strip={team.id}
        className="relative isolate z-20 px-3 pb-3 pt-2.5 sm:px-4 md:bg-surface"
      >
        <LaneHeadArt tone={lanePaint(place)} seed={place} />
        {/* The strip is as long as the board; its words and buttons stay in view. */}
        <div className="md:sticky md:left-4 md:w-[calc(100cqw-2rem)]">
          {editingTeam ? (
            <TeamEditor
              team={team}
              teams={state.teams}
              onSave={(v) => actions.saveTeam(team, v)}
              onCancel={onClose}
            />
          ) : (
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <div className="min-w-0 flex-1 basis-56">
                <h3 id={headingId} className="break-words text-base font-semibold text-text">
                  {team.name || "Unnamed team"}
                </h3>
                <p className="text-xs text-sub">
                  {cap ? `${pts(cap)} per iteration` : "No velocity set: load can't be checked"}
                  {load.capacity !== null &&
                    ` · ${load.planned} of ${load.capacity} pts planned (${load.pct}%)`}
                  {load.unsized > 0 && ` · ${load.unsized} not sized`}
                </p>
                {team.description && (
                  <p className="mt-1 whitespace-pre-wrap break-words text-xs text-sub">
                    {team.description}
                  </p>
                )}
              </div>
              <span className="ml-auto flex shrink-0 items-center">
                <IconButton
                  ref={refFor(`team:${team.id}`)}
                  label={`Edit team ${team.name}`}
                  icon={<Pencil className="h-4 w-4" />}
                  className="text-sub hover:text-text"
                  onClick={() => setEditing({ kind: "team", id: team.id })}
                />
                <IconButton
                  label={`Remove team ${team.name}`}
                  icon={<Trash2 className="h-4 w-4" />}
                  className="text-sub hover:text-danger"
                  onClick={() => actions.removeTeam(team)}
                />
              </span>
            </div>
          )}
        </div>
      </div>

      <ol
        aria-label={`${team.name} iterations`}
        className="grid grid-cols-1 gap-x-2.5 gap-y-3 pb-4 pl-2 pr-2 pt-3 md:pr-4 sm:grid-cols-2 md:[grid-template-columns:repeat(var(--pi-iterations),minmax(12rem,1fr))] print:md:[grid-template-columns:repeat(var(--pi-iterations),minmax(0,1fr))]"
      >
        {Array.from({ length: state.iterations }, (_, it) => {
          const items = state.items.filter((i) => i.teamId === team.id && i.iteration === it);
          const cell = cellLoad(state, team, it);
          const adding =
            editing?.kind === "add" && editing.teamId === team.id && editing.iteration === it;
          return (
            <li
              key={it}
              data-cell={it}
              className={cn(
                "min-w-0 space-y-2 rounded-lg border p-1.5",
                cell.over ? "border-danger/40 bg-danger/5" : "border-transparent"
              )}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-1">
                <h4 className="relative isolate whitespace-nowrap text-xs font-medium uppercase tracking-wide text-text">
                  <Tape tone={lanePaint(place)} />
                  Iteration {it + 1}
                  {cell.ip && " · IP"}
                </h4>
                <span className="whitespace-nowrap font-mono text-xs text-text">
                  {cell.planned}
                  {cell.capacity !== null && !cell.ip && ` / ${cell.capacity}`} pts
                </span>
              </div>
              {cell.capacity !== null && !cell.ip && (
                <Meter
                  small
                  value={cell.planned}
                  max={cell.capacity}
                  fill={cell.over ? "bg-danger" : undefined}
                />
              )}
              {cell.ip && (
                <p className={cn("text-xs", cell.over ? "text-danger" : "text-sub")}>
                  {cell.over
                    ? "Kept for innovation and planning: move its features to an earlier iteration."
                    : "Kept for innovation and planning."}
                </p>
              )}
              {cell.over && !cell.ip && (
                // Clear of the spill at the tube's end, which runs down beside it.
                <p className="pr-3 text-xs text-danger">
                  Over capacity by {pts(tidyPoints(cell.planned - (cell.capacity as number)))}
                </p>
              )}
              {cell.unsized > 0 && (
                <p className="text-xs text-sub">
                  {cell.unsized} {cell.unsized === 1 ? "feature" : "features"} not sized
                </p>
              )}
              {items.length > 0 && (
                <ul className="space-y-2">
                  {items.map((item) => (
                    <li key={item.id}>
                      {editing?.kind === "item" && editing.id === item.id ? (
                        <PiItemEditor
                          initial={draftFrom(item, views.get(item.id))}
                          teamName={team.name}
                          otherTeams={others}
                          submitLabel="Save"
                          onSave={(v) => actions.saveItem(item, v)}
                          onCancel={onClose}
                        />
                      ) : (
                        <ItemCard
                          item={item}
                          view={views.get(item.id)}
                          today={today}
                          state={state}
                          refFor={refFor}
                          onEdit={() => setEditing({ kind: "item", id: item.id })}
                          actions={actions}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {adding ? (
                <PiItemEditor
                  initial={EMPTY_ITEM}
                  teamName={team.name}
                  otherTeams={others}
                  submitLabel="Add item"
                  onSave={(v) => actions.addItem(team, it, v)}
                  onCancel={onClose}
                />
              ) : (
                <Button
                  ref={refFor(`add:${team.id}:${it}`)}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-touch-coarse w-full gap-1 text-xs text-sub hover:text-accent"
                  aria-label={`Add item to ${team.name || "team"}, iteration ${it + 1}`}
                  onClick={() => setEditing({ kind: "add", teamId: team.id, iteration: it })}
                >
                  <Plus aria-hidden="true" />
                  Add item
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ItemCard({
  item,
  view,
  today,
  state,
  refFor,
  onEdit,
  actions,
}: {
  item: PiItem;
  view: DependencyView | undefined;
  today: string;
  state: PiState;
  refFor: RefFor;
  onEdit: () => void;
  actions: BoardActions;
}) {
  const style = KIND_STYLE[item.kind];
  const name = item.title || "Untitled item";
  return (
    <div
      className="ink-note space-y-1 p-2"
      style={notePaper(style.paper)}
      data-slip={item.kind === "dependency" ? item.id : undefined}
    >
      <div className="flex items-start gap-2">
        <InkArt drawing={KIND_ART[item.kind]} still className="h-7 w-7 shrink-0" />
        <p className="min-w-0 flex-1 break-words text-sm text-text print:text-xs">{name}</p>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="font-medium text-text">{style.label}</span>
        {item.kind === "risk" && (
          <span
            className={cn(
              "rounded-full border px-1.5",
              item.roam ? "border-border text-text" : "border-dashed border-border text-sub"
            )}
          >
            ROAM: {roamLabel(item)}
          </span>
        )}
        <Points points={item.points} />
      </p>
      {item.description && (
        <p className="whitespace-pre-wrap break-words text-xs text-sub">{item.description}</p>
      )}
      {item.kind === "dependency" && view && (
        <DependencyLine item={item} view={view} today={today} actions={actions} />
      )}
      <div className="flex flex-wrap items-center justify-end">
        <MoveMenu
          item={item}
          view={view}
          state={state}
          triggerRef={refFor(`move:${item.id}`)}
          onMove={(t, it) => actions.moveItem(item, t, it)}
        />
        <IconButton
          ref={refFor(`item:${item.id}`)}
          label={`Edit ${name}`}
          icon={<Pencil className="h-4 w-4" />}
          className="text-sub hover:text-text"
          onClick={onEdit}
        />
        <IconButton
          label={`Delete ${name}`}
          icon={<Trash2 className="h-4 w-4" />}
          className="text-sub hover:text-danger"
          onClick={() => actions.removeItem(item)}
        />
      </div>
    </div>
  );
}

/** The points circled with the pen; a number too long for the circle stands on its own. */
function Points({ points }: { points: number | undefined }) {
  if (points === undefined) return <span className="text-sub">Not sized</span>;
  const [count, unit] = pts(points).split(" ");
  return (
    <span className="inline-flex items-center gap-1 text-sub">
      {count.length > 3 ? (
        count
      ) : (
        <InkCircle className={count.length > 2 ? "h-7 w-7" : "h-6 w-6"}>{count}</InkCircle>
      )}{" "}
      {unit}
    </span>
  );
}

/** Where a dependency stands on the Dependency Map, resolvable from here. */
function DependencyLine({
  item,
  view,
  today,
  actions,
}: {
  item: PiItem;
  view: DependencyView;
  today: string;
  actions: BoardActions;
}) {
  const name = item.title || "dependency";
  if (!view.edge) {
    return (
      <div className="space-y-1 text-xs text-sub">
        <p data-waits="">
          {view.waitsOn ? `Waits on ${view.waitsOn}. ` : ""}Not on the Dependency Map
          {view.waitsOn ? "." : " yet: edit it to name the team it waits on."}
        </p>
        {view.waitsOn && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-touch-coarse h-7 gap-1 px-2 text-xs"
            onClick={() => actions.relink(item)}
          >
            <Link2 aria-hidden="true" />
            Add to the map
          </Button>
        )}
      </div>
    );
  }
  const resolved = view.status === "resolved";
  return (
    <div className="space-y-1">
      <p data-waits="" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sub">
        <span className="min-w-0">Waits on {view.waitsOn}</span>
        <DependencyStatusChip
          status={view.status ?? "open"}
          overdue={view.overdue}
          className="bg-card print:max-w-full print:shrink print:flex-wrap"
        />
        {view.edge.due && (
          <span className={view.overdue ? "text-danger" : undefined}>
            due {dayNear(view.edge.due, today)}
          </span>
        )}
      </p>
      <p className="flex flex-wrap items-center gap-x-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            "min-touch-coarse h-7 gap-1 px-2 text-xs",
            resolved ? "text-sub" : "text-success"
          )}
          aria-label={`${resolved ? "Reopen" : "Resolve"} ${name}`}
          onClick={() => actions.setStatus(item, resolved ? "open" : "resolved")}
        >
          {resolved ? <RotateCcw aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
          {resolved ? "Reopen" : "Resolve"}
        </Button>
        <Link
          href="/dependency-map"
          className="inline-flex items-center text-xs text-sub underline-offset-2 hover:text-accent hover:underline pointer-coarse:min-h-11"
        >
          On the map
        </Link>
      </p>
    </div>
  );
}

/**
 * "Move to…": any team's any iteration, from the keyboard as well as the
 * mouse. A dependency can't go to the team it waits on: those iterations
 * are disabled, and say why.
 */
function MoveMenu({
  item,
  view,
  state,
  triggerRef,
  onMove,
}: {
  item: PiItem;
  view: DependencyView | undefined;
  state: PiState;
  /** Focus lands here after a move: the item re-renders in its new cell. */
  triggerRef: (el: HTMLElement | null) => void;
  onMove: (teamId: string, iteration: number) => void;
}) {
  const name = item.title || "item";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          type="button"
          variant="ghost"
          size="sm"
          className="min-touch-coarse h-7 gap-1 px-2 text-xs text-sub hover:text-accent"
          aria-label={`Move ${name}`}
        >
          <MoveRight aria-hidden="true" />
          Move
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
        {state.teams.map((t) => {
          const waitsOn = waitsOnTeam(view, t.name);
          return (
            <DropdownMenuGroup key={t.id}>
              <DropdownMenuLabel className="text-xs font-medium text-sub">
                {t.name}
                {waitsOn && <span className="font-normal"> · waits on this team</span>}
              </DropdownMenuLabel>
              {Array.from({ length: state.iterations }, (_, it) => {
                const here = t.id === item.teamId && it === item.iteration;
                const note = here ? " (here now)" : waitsOn ? " (waits on this team)" : "";
                return (
                  <DropdownMenuItem
                    key={it}
                    disabled={here || waitsOn}
                    aria-label={`${t.name}, iteration ${it + 1}${note}`}
                    onSelect={() => onMove(t.id, it)}
                  >
                    Iteration {it + 1}
                    {here && <span className="ml-auto text-xs text-sub">here</span>}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
