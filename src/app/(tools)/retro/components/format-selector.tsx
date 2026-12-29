"use client";

/**
 * Pre-board screen — pick a retro format (card grid) or jump straight in with
 * the Start/Stop/Continue quick-start. Shown when no board exists yet. A
 * first-time visitor (no past retros either) gets an empty state that offers
 * an example board.
 *
 * "Retro for" names the sprint the new board will look back on: the one a
 * ?sprint= link named, else the sprint whose retro window holds today. It is
 * shown, never applied behind the team's back, and can be changed or
 * cleared before a format is picked.
 *
 * When the facts of that sprint call for it (low mood, a missed goal, work
 * left unfinished: lib/retro/suggest), one format is marked as suggested,
 * with the reason in a line above the cards. It is a hint: nothing is picked
 * for the Scrum Master.
 *
 * Custom opens a form for the team's own columns (2 to 6 names). Starting
 * from it saves the format in this browser (custom-formats-store), and each
 * saved one shows as its own card after the built-in formats, with Delete
 * and Undo. Saving or picking one moves it to the front; past 12 the one
 * used longest ago drops off, named in the start's notice, with Undo.
 *
 * Surprise me picks a format at random from the built-in and saved ones,
 * never one of the last three retros' (lib/retro/surprise), with an opening
 * and a closing activity; Ask Amr says which candidate fits the sprint.
 * Starting it keeps the plan's activities for the board (plan-store).
 *
 * Overall retro ("For several teams") opens a form for the teams taking
 * part and which one is yours (./overall-start, loaded on first use). It
 * isn't one of the team formats: Surprise me never picks it, and it looks
 * back on no sprint, so "Retro for" doesn't apply to it.
 */

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { MessagesSquare, Trash2 } from "lucide-react";
import { listAnd } from "@/lib/charts/chart-text";
import { InkArt } from "@/components/ink/ink-art";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { NEW_FORMAT_ART, formatPicture } from "@/components/retro/retro-formats/format-art";
import { EmptyState } from "@/components/shared/empty-state";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import {
  OVERALL_RETRO_FORMAT,
  retroFormats,
  type RetroColumn,
  type RetroFormat,
} from "@/lib/constants/retro-formats";
import type { InkDrawing } from "@/lib/ink/types";
import { AMR_STICKY_NOTE } from "@/lib/mascot/pictures/sticky-note";
import {
  SAVED_CUSTOM_MAX,
  customFormatFrom,
  savedFirst,
  withRestoredFormat,
  withSavedFormat,
  type CustomFormatDraft,
  type SavedCustomFormat,
} from "@/lib/retro/custom-format";
import { themed, tint } from "@/lib/utils/theme-color";
import { undoable } from "@/lib/utils/undoable";
import type { RetroBoard, Sprint } from "@/lib/stores/workspace-types";
import {
  readSavedFormats,
  updateSavedFormats,
  useRetroFormatsStore,
  useSavedFormats,
} from "../custom-formats-store";
import { focusAfterRemoval } from "../../sprint-goal/focus";
import { useFormatSuggestion } from "../use-format-suggestion";
import { recentFormatIds } from "@/lib/retro/surprise";
import { savePlan } from "../plan-store";
import type { SurpriseStart } from "./surprise-plan";
import { CustomFormatEditor } from "./custom-format-editor";
import { loadedOverallStart, preloadOverall } from "./overall-chunks";
import { PastRetros } from "./past-retros";
import { RetroSprintPicker } from "./retro-sprint-picker";

// Surprise me loads after the page: its Ask Amr brings the AI kit and the
// task's schemas, which the format cards don't need to show. Its button's
// space is held meanwhile, so the cards below don't jump.
const SurprisePlanPanel = dynamic(
  part(() => import("./surprise-plan").then((m) => m.SurprisePlanPanel)),
  { ssr: false, loading: () => <div className="min-h-[44px] md-fine:min-h-9" aria-hidden="true" /> }
);

// The overall retro's start form loads when its card is pressed, its room
// held meanwhile (about the form's own height: 528 px on a phone, 364 px
// wide), so what sits below it doesn't jump when it arrives.
const OverallStart = dynamic(
  part(() => import("./overall-start").then((m) => m.OverallStart)),
  {
    ssr: false,
    loading: () => (
      <div
        className="min-h-[33rem] rounded-lg border border-border bg-card sm:min-h-[23rem]"
        aria-hidden="true"
      />
    ),
  }
);

/**
 * The start form: drawn at once when the card already fetched its chunk
 * (pointed at or focused first), else through next/dynamic with its room
 * held. The choice is made once per opening, so the form never remounts.
 */
function OverallStartSlot(props: ComponentProps<typeof OverallStart>) {
  const [Form] = useState<ComponentType<ComponentProps<typeof OverallStart>>>(
    () => loadedOverallStart() ?? OverallStart
  );
  return <Form {...props} />;
}

/** What a format's card is made of: its picture beside its name and what it is for. */
function CardFace({
  picture,
  hint,
  title,
  descriptionId,
  children,
}: {
  picture: InkDrawing;
  /** A chip above the name. */
  hint?: ReactNode;
  /** The name, as the button that covers the card. */
  title: ReactNode;
  descriptionId: string;
  children: ReactNode;
}) {
  return (
    // Beside the picture while there is room for a few words a line, else under it.
    // On paper there is no picture, so the words have the card to themselves.
    <CardHeader className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 space-y-0 pb-3 print:block print:space-y-1.5">
      <InkArt
        drawing={picture}
        still
        rich
        className="h-20 w-20 @[18.5rem]:row-span-2 @[18.5rem]:self-start"
      />
      <div className="min-w-0 space-y-1.5 @[18.5rem]:self-end">
        {hint}
        <CardTitle className="text-sm font-bold text-text group-hover:text-accent transition-colors">
          {title}
        </CardTitle>
      </div>
      <CardDescription
        id={descriptionId}
        className="col-span-2 text-xs text-sub @[18.5rem]:col-span-1 @[18.5rem]:self-start"
      >
        {children}
      </CardDescription>
    </CardHeader>
  );
}

/** A format's columns by name, each in its own colour. */
function ColumnTags({ columns }: { columns: readonly RetroColumn[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {columns.map((col) => (
        <span
          key={col.key}
          className="min-w-0 text-xs px-2 py-0.5 rounded-full border font-medium"
          style={{
            color: themed(col.color),
            borderColor: tint(col.color, 33),
            backgroundColor: tint(col.color, 8),
          }}
        >
          {col.label}
        </span>
      ))}
    </div>
  );
}

/** One format's card: its name is a real button stretched over the card. */
function FormatCard({
  format,
  onSelect,
  action,
  suggested = false,
}: {
  format: RetroFormat;
  onSelect: (format: RetroFormat) => void;
  /** A control of its own on the card (Delete), above the stretched button. */
  action?: ReactNode;
  /** Marked as the format suggested for this sprint (the reason is above the cards). */
  suggested?: boolean;
}) {
  const descId = `retro-format-${format.id}-desc`;
  const suggestedId = `retro-format-${format.id}-suggested`;
  return (
    // The format name is a real button, stretched over the card, so the
    // picker works from the keyboard and its accessible name is exactly its
    // visible label; the description is read as its description.
    <div className="group relative h-full">
      <Card
        className={`@container h-full bg-card group-hover:border-accent-cyan/40 transition-all duration-200 ${suggested ? "border-accent" : "border-border"}`}
      >
        <CardFace
          picture={formatPicture(format)}
          descriptionId={descId}
          hint={
            suggested && (
              <span
                id={suggestedId}
                className="inline-block rounded-md border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-xs font-semibold text-accent"
              >
                Suggested for this sprint
              </span>
            )
          }
          title={
            <button
              type="button"
              onClick={() => onSelect(format)}
              aria-describedby={suggested ? `${suggestedId} ${descId}` : descId}
              className="max-w-full text-left after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:ring-offset-2 focus-visible:after:ring-offset-bg"
            >
              {format.name}
            </button>
          }
        >
          {format.description}
        </CardFace>
        <CardContent className="pt-0 space-y-2">
          <ColumnTags columns={format.columns} />
          {action && <div className="relative z-10 flex justify-end">{action}</div>}
        </CardContent>
      </Card>
    </div>
  );
}

export function FormatSelector({
  onSelect,
  onLoadExample,
  onStartOverall,
  onLoadOverallExample,
  past = [],
  onDeletePast,
  sprints,
  sprintId,
  onSprintChange,
}: {
  /** `surprise`: the format came from Surprise me. */
  onSelect: (format: RetroFormat, opts?: { surprise?: boolean }) => void;
  onLoadExample?: () => void;
  /** Start an overall retro with its teams; without it there is no Overall retro card. */
  onStartOverall?: (teams: string[], ours: string | null) => void;
  /** Load the overall retro's example, from its start form. */
  onLoadOverallExample?: () => void;
  past?: RetroBoard[];
  onDeletePast?: (retro: RetroBoard) => void;
  /** Every sprint, newest first; without it the picker isn't shown. */
  sprints?: Sprint[];
  /** The sprint the new board will look back on. */
  sprintId?: string;
  onSprintChange?: (sprintId: string | undefined) => void;
}) {
  const sprintNames = useMemo(
    () => new Map((sprints ?? []).map((s) => [s.id, s.name] as const)),
    [sprints]
  );
  const firstRun = Boolean(onLoadExample) && past.length === 0;
  // One format the sprint's facts call for, if any: shown, never picked.
  const suggestion = useFormatSuggestion(sprintId);
  const suggestedFormat = suggestion
    ? retroFormats.find((f) => f.id === suggestion.formatId)
    : undefined;

  // ── Custom formats, kept in this browser ──
  useEffect(() => {
    const { persist } = useRetroFormatsStore;
    void Promise.resolve(persist.hasHydrated() ? undefined : persist.rehydrate()).catch(() => {
      /* storage blocked: the picker starts with no saved formats */
    });
  }, []);
  const saved = useSavedFormats();
  const savedFormats = useMemo(
    () => saved.map((f) => ({ saved: f, format: customFormatFrom(f, f.id) })),
    [saved]
  );
  const [customOpen, setCustomOpen] = useState(false);
  const editorId = useId();

  const startCustom = useCallback(
    (values: CustomFormatDraft) => {
      const before = readSavedFormats();
      const { list, id, dropped } = withSavedFormat(before, values);
      setCustomOpen(false);
      if (dropped.length === 0) {
        updateSavedFormats(() => list);
      } else {
        // Past the limit, the one used longest ago drops off: say which, with Undo.
        const isNew = !before.some((f) => f.id === id);
        undoable({
          label: `Saved the “${values.name}” format`,
          description: `${listAnd(dropped.map((f) => `“${f.name}”`))} dropped off. This browser keeps ${SAVED_CUSTOM_MAX} formats.`,
          apply: () => updateSavedFormats(() => list),
          // The dropped ones come back; a format saved new isn't kept (the retro goes on in it).
          revert: () =>
            updateSavedFormats((now) => {
              const kept = isNew ? now.filter((f) => f.id !== id) : [...now];
              return [...kept, ...dropped.filter((d) => !kept.some((f) => f.id === d.id))];
            }),
        });
      }
      onSelect(customFormatFrom(values, id));
    },
    [onSelect]
  );

  // A saved format picked moves to the front, so the limit drops the one used longest ago.
  const pickSaved = useCallback(
    (saved: SavedCustomFormat, format: RetroFormat) => {
      updateSavedFormats((list) => savedFirst(list, saved.id));
      onSelect(format);
    },
    [onSelect]
  );

  const formatsRef = useRef<HTMLDivElement>(null);
  const deleteSaved = useCallback((format: SavedCustomFormat) => {
    const before = readSavedFormats();
    undoable({
      label: `Deleted the “${format.name}” format`,
      apply: () => updateSavedFormats((list) => list.filter((f) => f.id !== format.id)),
      // Back where it was, and nothing else drops off for it.
      revert: () => updateSavedFormats((list) => withRestoredFormat(list, format, before)),
    });
    const at = before.findIndex((f) => f.id === format.id);
    focusAfterRemoval(formatsRef, "[data-remove-format]", at, () => customButton.current);
  }, []);

  // Surprise me: the built-in formats and the saved ones, never the last three used.
  const surpriseFormats = useMemo(
    () => [...retroFormats, ...savedFormats.map((s) => s.format)],
    [savedFormats]
  );
  const recent = useMemo(() => recentFormatIds(past), [past]);
  const startSurprise = useCallback(
    ({ plan, why }: SurpriseStart) => {
      savePlan({
        formatId: plan.format.id,
        openingId: plan.opening.id,
        closingId: plan.closing.id,
        at: new Date().toISOString(),
        ...(why ? { why: why.slice(0, 600) } : {}),
      });
      const saved = savedFormats.find((f) => f.format.id === plan.format.id);
      if (saved) updateSavedFormats((list) => savedFirst(list, saved.saved.id));
      onSelect(plan.format, { surprise: true });
    },
    [onSelect, savedFormats]
  );

  const customButton = useRef<HTMLButtonElement>(null);
  // Cancel or Escape closes the form: focus goes back to the Custom card that opened it.
  const cancelCustom = useCallback(() => {
    customButton.current?.focus();
    setCustomOpen(false);
  }, []);

  // ── Overall retro: its own form, for the teams taking part ──
  const [overallOpen, setOverallOpen] = useState(false);
  const overallId = useId();
  const overallButton = useRef<HTMLButtonElement>(null);
  // Cancel closes the form: focus goes back to the Overall retro card.
  const cancelOverall = useCallback(() => {
    overallButton.current?.focus();
    setOverallOpen(false);
  }, []);

  return (
    <ToolPageWrapper
      toolId="retro"
      title="Retro Board"
      description="Pick a format and run the retro on a shared screen: write cards, dot-vote, discuss the top items and agree actions."
      category="Ceremonies"
    >
      <div className="space-y-6">
        {firstRun && onLoadExample && (
          <EmptyState
            picture={AMR_STICKY_NOTE}
            icon={MessagesSquare}
            action={<LoadExampleButton onLoad={onLoadExample} />}
          >
            No retro yet. Pick a format below to start the board, or load an example to see a
            finished one.
          </EmptyState>
        )}

        {sprints && onSprintChange && (
          <RetroSprintPicker sprints={sprints} sprintId={sprintId} onChange={onSprintChange} />
        )}

        <div className="space-y-1">
          <h2 className="text-lg font-display font-bold text-text">Choose a Format</h2>
          {suggestion && suggestedFormat && (
            <p className="text-sm text-sub">
              <span className="font-semibold text-text">
                Suggested for this sprint: {suggestedFormat.name}.
              </span>{" "}
              {suggestion.reason}
            </p>
          )}
        </div>
        <SurprisePlanPanel
          formats={surpriseFormats}
          recent={recent}
          sprintId={sprintId}
          onStart={startSurprise}
        />
        <div
          ref={formatsRef}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
        >
          {retroFormats.map((fmt) => (
            <FormatCard
              key={fmt.id}
              format={fmt}
              onSelect={(f) => onSelect(f)}
              suggested={fmt.id === suggestedFormat?.id}
            />
          ))}
          {savedFormats.map(({ saved: s, format }) => (
            <FormatCard
              key={format.id}
              format={format}
              onSelect={(f) => pickSaved(s, f)}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-remove-format=""
                  onClick={() => deleteSaved(s)}
                  aria-label={`Delete the ${s.name} format`}
                  className="min-touch-coarse h-7 gap-1.5 px-2 text-xs text-sub hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </Button>
              }
            />
          ))}
          {/* Custom: a form for the team's own columns, under the grid. */}
          <div className="group relative h-full">
            <Card className="@container h-full bg-card border-dashed border-border group-hover:border-accent-cyan/40 transition-all duration-200">
              <CardFace
                picture={NEW_FORMAT_ART}
                descriptionId="retro-format-custom-desc"
                title={
                  <button
                    ref={customButton}
                    type="button"
                    onClick={() => setCustomOpen((o) => !o)}
                    aria-expanded={customOpen}
                    aria-controls={customOpen ? editorId : undefined}
                    aria-describedby="retro-format-custom-desc"
                    className="text-left after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:ring-offset-2 focus-visible:after:ring-offset-bg"
                  >
                    Custom
                  </button>
                }
              >
                Name your own columns, 2 to 6. Saved in this browser so you can use them again.
              </CardFace>
            </Card>
          </div>
          {/* Overall retro: a form for the teams taking part, under the grid. */}
          {onStartOverall && (
            <div className="group relative h-full">
              <Card className="@container h-full bg-card border-dashed border-border group-hover:border-accent-cyan/40 transition-all duration-200">
                <CardFace
                  picture={formatPicture(OVERALL_RETRO_FORMAT)}
                  descriptionId="retro-format-overall-desc"
                  hint={
                    <span
                      id="retro-format-overall-hint"
                      className="inline-block rounded-md border border-border bg-cardH px-1.5 py-0.5 text-xs font-semibold text-sub"
                    >
                      For several teams
                    </span>
                  }
                  title={
                    <button
                      ref={overallButton}
                      type="button"
                      onClick={() => {
                        preloadOverall();
                        setOverallOpen((o) => !o);
                      }}
                      onPointerEnter={preloadOverall}
                      onFocus={preloadOverall}
                      onTouchStart={preloadOverall}
                      aria-expanded={overallOpen}
                      aria-controls={overallOpen ? overallId : undefined}
                      aria-describedby="retro-format-overall-hint retro-format-overall-desc"
                      className="text-left after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:ring-offset-2 focus-visible:after:ring-offset-bg"
                    >
                      {OVERALL_RETRO_FORMAT.name}
                    </button>
                  }
                >
                  {OVERALL_RETRO_FORMAT.description}
                </CardFace>
                <CardContent className="pt-0">
                  <ColumnTags columns={OVERALL_RETRO_FORMAT.columns} />
                </CardContent>
              </Card>
            </div>
          )}
        </div>

        {customOpen && (
          <CustomFormatEditor id={editorId} onStart={startCustom} onCancel={cancelCustom} />
        )}
        {overallOpen && onStartOverall && (
          <OverallStartSlot
            id={overallId}
            onStart={onStartOverall}
            onCancel={cancelOverall}
            onLoadExample={onLoadOverallExample}
          />
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="lg"
            onClick={() => onSelect(retroFormats[0])}
            className="h-auto md-fine:h-auto min-h-10 max-w-full whitespace-normal py-2 bg-accent-cyan text-bg font-bold hover:bg-accent-cyan/90 shadow-neon-cyan"
          >
            Quick Start: Start / Stop / Continue
          </Button>
        </div>

        {onDeletePast && (
          <PastRetros retros={past} onDelete={onDeletePast} sprintNames={sprintNames} />
        )}
      </div>
    </ToolPageWrapper>
  );
}
