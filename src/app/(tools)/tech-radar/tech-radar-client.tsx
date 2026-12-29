"use client";

import { useMemo, useRef, useState, type CSSProperties } from "react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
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
import { Compass, Plus, Trash2 } from "lucide-react";
import { usePersisted } from "@/lib/utils/use-persisted";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { TECH_RADAR_ACTIONS } from "@/lib/history/event-actions";
import { generateTechRadarPrompts } from "@/lib/ai-prompts/tech-radar";
import { AMR_TECH_RADAR } from "@/lib/mascot/pictures/tech-radar";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace } from "@/lib/stores/workspace-types";
import { focusSoon } from "@/lib/utils/focus-soon";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { toast } from "@/lib/utils/toast";
import { removeWithUndo } from "@/lib/utils/undoable";
import { InkArt } from "@/components/ink/ink-art";
import { BLIP, FOUR_RINGS, HAND_UP, MOVED_BLIP } from "@/lib/ink/drawings/options/tech-radar";
import { cn } from "@/lib/utils";
import { RadarChart } from "./radar-chart";
import { QUADRANTS, QUADRANT_INDEX, RINGS, type Quadrant, type Ring } from "./rings";

interface Blip {
  id: string;
  name: string;
  ring: Ring;
  quadrant: Quadrant;
  movedAt: string; // ISO
  /** ISO, when it was added: a blip whose movedAt is still this hasn't moved. Absent on older blips. */
  addedAt?: string;
  description?: string;
}

const STORAGE_KEY = "agile-toolkit:tech-radar";

type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

// Sector index → the corner of the radar it is drawn in. Must follow the
// angle maths in placeBlips (index 0 starts at -90°, top).
const SECTOR_CORNER: Corner[] = ["top-right", "bottom-right", "bottom-left", "top-left"];

// The quadrant key stands in the radar's own corners, read left to right, top to
// bottom, so it is ordered by corner and derived from QUADRANT_INDEX. It used
// to list QUADRANTS in declaration order, which put Languages & Frameworks
// top-left, Tools top-right and Techniques bottom-right, while their blips
// were drawn top-right, bottom-right and top-left.
const QUADRANT_LEGEND: ((typeof QUADRANTS)[number] & { corner: Corner })[] = (
  ["top-left", "top-right", "bottom-left", "bottom-right"] as Corner[]
).flatMap((corner) =>
  QUADRANTS.filter((q) => SECTOR_CORNER[QUADRANT_INDEX[q.id]] === corner).map((q) => ({
    ...q,
    corner,
  }))
);

function daysSince(iso: string): number {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return Infinity;
  return (Date.now() - t) / (1000 * 60 * 60 * 24);
}

/**
 * Whether a blip changed rings in the last 30 days.
 *
 * R5: also require `d >= 0` — a future `movedAt` (typo or imported bad data)
 * returned a negative daysSince which `<= 30` accepted, inflating the "recently
 * moved" count. A blip not moved since it was added (movedAt is still its
 * addedAt) hasn't moved at all.
 */
function movedLately(b: Blip): boolean {
  if (b.addedAt !== undefined && b.movedAt === b.addedAt) return false;
  const d = daysSince(b.movedAt);
  return d >= 0 && d <= 30;
}

export function TechRadarClient() {
  const [blips, setBlips] = usePersisted<Blip[]>(STORAGE_KEY, []);
  const { log } = useHistoryLogger("tech-radar");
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

  const [name, setName] = useState("");
  const [ring, setRing] = useState<Ring>("assess");
  const [quadrant, setQuadrant] = useState<Quadrant>("tools");
  const [description, setDescription] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const ringPickers = useRef(new Map<string, HTMLButtonElement>());

  const addBlip = () => {
    if (!name.trim()) return;
    // One blip per technology: "kite" is the "Kite" already on the radar.
    const key = name.trim().toLowerCase();
    const same = blips.find((b) => b.name.trim().toLowerCase() === key);
    if (same) {
      const where = RINGS.find((r) => r.id === same.ring)?.label ?? same.ring;
      toast.error(`“${same.name}” is already on the radar, in ${where}.`);
      return;
    }
    const id = crypto.randomUUID();
    const desc = description.trim();
    const now = new Date().toISOString();
    const blip: Blip = {
      id,
      name: name.trim(),
      ring,
      quadrant,
      movedAt: now,
      addedAt: now,
      description: desc.length > 0 ? desc : undefined,
    };
    setBlips((s) => [...s, blip]);
    log(TECH_RADAR_ACTIONS.BLIP_ADDED, {
      blipId: id,
      name: blip.name,
      ring: blip.ring,
      quadrant: blip.quadrant,
      description: blip.description,
    });
    setName("");
    setDescription("");
    // The button is off until the next name is typed: go to the box for it.
    focusSoon(() => nameRef.current);
  };

  const moveBlip = (id: string, nextRing: Ring) => {
    // BUG-RD3-tech-radar-1: capture name/from from the freshest state
    // INSIDE the updater. Two rapid ring-changes (pointer + keyboard)
    // used to log the closure's pre-tick `from` for both, corrupting
    // the audit trail.
    let logPayload: { name?: string; from?: Ring } = {};
    let skip = false;
    setBlips((s) => {
      const before = s.find((b) => b.id === id);
      if (!before || before.ring === nextRing) {
        skip = true;
        return s;
      }
      logPayload = { name: before.name, from: before.ring };
      return s.map((b) =>
        b.id === id ? { ...b, ring: nextRing, movedAt: new Date().toISOString() } : b
      );
    });
    if (skip) return;
    // Its row is drawn again under the other ring: focus follows it there.
    focusSoon(() => ringPickers.current.get(id));
    log(TECH_RADAR_ACTIONS.BLIP_MOVED, {
      blipId: id,
      name: logPayload.name,
      from: logPayload.from,
      to: nextRing,
    });
  };

  const removeBlip = (id: string) => {
    // Same pattern as moveBlip — capture freshest fields inside the
    // updater so a rapid move+remove sequence logs the actual
    // pre-removal values, not the closure's snapshot.
    let snapshot: Blip | undefined;
    removeWithUndo<Blip>({
      label: `Removed “${blips.find((b) => b.id === id)?.name ?? "the blip"}”`,
      update: (fn) =>
        setBlips((s) => {
          snapshot ??= s.find((b) => b.id === id);
          return fn(s);
        }),
      match: (b) => b.id === id,
    });
    log(TECH_RADAR_ACTIONS.BLIP_REMOVED, {
      blipId: id,
      name: snapshot?.name,
      ring: snapshot?.ring,
      quadrant: snapshot?.quadrant,
    });
  };

  const blipsByRing = useMemo(() => {
    const map: Record<Ring, Blip[]> = { adopt: [], trial: [], assess: [], hold: [] };
    for (const b of blips) map[b.ring].push(b);
    return map;
  }, [blips]);

  /** Its ring's list went with a removed blip: the next blip in the rings below, else above, else the name box. */
  const placeAfter = (id: string) => {
    const listed = RINGS.flatMap((r) => blipsByRing[r.id]);
    const at = listed.findIndex((b) => b.id === id);
    const near = listed[at + 1] ?? listed[at - 1];
    const row = near && ringPickers.current.get(near.id)?.closest("li");
    return row?.querySelector<HTMLElement>("[data-remove-row]") ?? nameRef.current;
  };

  const recentlyMoved = useMemo(() => blips.filter(movedLately).length, [blips]);

  const promptConfig = useMemo(
    () => ({
      toolName: "Tech Radar",
      prompts: generateTechRadarPrompts({ blips }, workspace),
    }),
    [blips, workspace]
  );

  const csvData = useMemo(
    () => ({
      headers: ["Name", "Ring", "Quadrant", "Moved At", "Description"],
      rows: blips.map((b) => [
        b.name,
        b.ring,
        QUADRANTS.find((q) => q.id === b.quadrant)?.label ?? b.quadrant,
        b.movedAt,
        b.description ?? "",
      ]),
    }),
    [blips]
  );

  // Each blip gets a number (its place in the list, i.e. the order it was
  // added) drawn on its dot and shown next to its name in the ring lists, so
  // the radar reads without hovering.
  const numbered = useMemo(
    () =>
      blips.map((b, i) => ({
        id: b.id,
        name: b.name,
        ring: b.ring,
        quadrant: b.quadrant,
        num: i + 1,
        moved: movedLately(b),
      })),
    [blips]
  );
  const blipNumber = useMemo(() => new Map(blips.map((b, i) => [b.id, i + 1])), [blips]);

  return (
    <ToolPageWrapper
      toolId="tech-radar"
      title="Tech Radar"
      description="Thoughtworks-style adopt / trial / assess / hold quadrants for languages, frameworks, and tools."
      category="Team Health & Maturity"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton filename="tech-radar" csvData={csvData} jsonData={blips} />
      </ActionRow>

      <KpiGrid cols={[2, 2, 2, 4]} gap="lg">
        <StatCard
          variant="compact"
          art={BLIP}
          label="Total blips"
          value={blips.length}
          valueClassName="text-accent"
        />
        <StatCard
          variant="compact"
          art={FOUR_RINGS}
          label="By ring"
          value={`${blipsByRing.adopt.length}/${blipsByRing.trial.length}/${blipsByRing.assess.length}/${blipsByRing.hold.length}`}
          hint="adopt / trial / assess / hold"
        />
        <StatCard
          variant="compact"
          art={MOVED_BLIP}
          label="Recently moved"
          value={recentlyMoved}
          hint="last 30 days"
        />
        <StatCard
          variant="compact"
          art={HAND_UP}
          label="On hold"
          value={blipsByRing.hold.length}
          tone={blipsByRing.hold.length > 0 ? "warning" : "default"}
        />
      </KpiGrid>

      <div className="rounded-lg border border-border bg-surface p-4 mb-4">
        <div className="text-xs uppercase tracking-wider text-sub mb-3">Add blip</div>
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <div className="mb-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-2">
            <Input
              ref={nameRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (e.g. Bun, RSC, Postgres)"
              className="bg-bg border-border text-sm"
              aria-label="Blip name"
            />
            <Select value={ring} onValueChange={(v) => setRing(v as Ring)}>
              <SelectTrigger className="bg-bg border-border text-sm" aria-label="Ring">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RINGS.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={quadrant} onValueChange={(v) => setQuadrant(v as Quadrant)}>
              <SelectTrigger className="bg-bg border-border text-sm" aria-label="Quadrant">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUADRANTS.map((q) => (
                  <SelectItem key={q.id} value={q.id}>
                    {q.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description / rationale (optional)..."
            rows={2}
            className="bg-bg border-border text-sm resize-none mb-2"
            aria-label="Description"
          />
          <div className="flex justify-end">
            <Button
              onClick={addBlip}
              disabled={!name.trim()}
              className="gap-2 bg-accent text-bg hover:bg-accent/90"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add blip
            </Button>
          </div>
        </ReadyFieldset>
      </div>

      {blips.length === 0 ? (
        <EmptyState picture={AMR_TECH_RADAR} icon={Compass}>
          No blips yet. Add the first technology, language, or technique above.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          <div className="self-start rounded-lg border border-border bg-surface p-3 @container sm:p-4 print:break-inside-avoid">
            <div className="text-xs uppercase tracking-wider text-sub mb-2">Radar</div>
            {/* Room above and below for the quadrants' names, until the card is wide
                enough for them beside the radar. */}
            <div className="relative py-12 @xl:py-6">
              <div className="flex justify-center">
                <RadarChart blips={numbered} />
              </div>
              {/* The quadrants' names, in the corners their blips are drawn in. */}
              <ul
                className="pointer-events-none absolute inset-0 grid grid-cols-2 content-between gap-x-2 text-xs font-semibold text-text @xl:text-sm"
                aria-label="Quadrants by position on the radar"
              >
                {QUADRANT_LEGEND.map((q) => (
                  <li
                    key={q.id}
                    data-corner={q.corner}
                    className={cn(
                      "flex min-w-0 items-center gap-2",
                      q.corner.endsWith("right") && "flex-row-reverse text-right"
                    )}
                  >
                    <InkArt
                      drawing={q.art}
                      still
                      rich
                      className="h-10 w-10 shrink-0 @xl:h-14 @xl:w-14"
                    />
                    <span className="min-w-0">
                      {q.label}
                      <span className="sr-only">{` (${q.corner.replace("-", " ")})`}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-3 text-xs">
              {RINGS.map((r) => (
                <span key={r.id} className="flex items-center gap-2 text-sub">
                  <span
                    className="ink-dot inline-block h-3 w-3 rounded-full"
                    style={{ background: r.color }}
                  />
                  {r.label}
                </span>
              ))}
            </div>
          </div>

          {/* Blip list grouped by ring */}
          <div className="space-y-3">
            {RINGS.map((r) => (
              <div key={r.id} className="rounded-lg border border-border bg-surface p-3">
                <div className="mb-2 flex items-center gap-2.5">
                  <InkArt drawing={r.art} still rich className="h-11 w-11 shrink-0" />
                  <div className="text-sm font-semibold" style={{ color: r.color }}>
                    {r.label} ({blipsByRing[r.id].length})
                  </div>
                </div>
                {blipsByRing[r.id].length === 0 ? (
                  <p className="text-xs text-sub">No blips in this ring.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {blipsByRing[r.id].map((b) => (
                      <li
                        key={b.id}
                        className="ink-note p-2 text-xs"
                        style={{ "--note": r.note } as CSSProperties}
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className="ink-dot m-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 font-data text-xs font-bold text-bg"
                            data-mark=""
                            style={{ background: r.color }}
                            title={`Blip ${blipNumber.get(b.id)} on the radar`}
                          >
                            {blipNumber.get(b.id)}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-text font-medium break-words">{b.name}</div>
                            <div className="text-sub">
                              {QUADRANTS.find((q) => q.id === b.quadrant)?.label}
                            </div>
                            {b.description && (
                              <div className="text-sub whitespace-pre-wrap mt-1 break-words">
                                {b.description}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Select value={b.ring} onValueChange={(v) => moveBlip(b.id, v as Ring)}>
                              <SelectTrigger
                                ref={(el) => {
                                  if (el) ringPickers.current.set(b.id, el);
                                  else ringPickers.current.delete(b.id);
                                }}
                                className="h-9 sm:h-7 text-xs bg-surface border-border w-24"
                                aria-label={`Move ${b.name} to ring`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {RINGS.map((rr) => (
                                  <SelectItem key={rr.id} value={rr.id} className="text-xs">
                                    {rr.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              variant="ghost"
                              size="icon"
                              data-remove-row
                              onClick={(e) =>
                                removeFocusedRow(
                                  e.currentTarget,
                                  () => removeBlip(b.id),
                                  () => placeAfter(b.id)
                                )
                              }
                              className="p-0 text-sub hover:text-danger"
                              aria-label={`Remove ${b.name}`}
                            >
                              <Trash2 className="w-4 h-4 sm:w-3 sm:h-3" />
                            </Button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </ToolPageWrapper>
  );
}
