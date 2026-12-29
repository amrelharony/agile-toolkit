"use client";

import { Fragment, useEffect, useMemo } from "react";
import Link from "@/components/motion/transition-link";
import { ArrowRight, CalendarClock, PlaneTakeoff, ScrollText } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { HeadingIcon } from "@/components/ink/heading-icon";
import { MiniCard } from "@/components/ink/play-card";
import { ToolPicture } from "@/components/ink/tool-picture";
import { SectionCard } from "@/components/shared/section-card";
import { ExportButton } from "@/components/shared/export-button";
import { CadenceForm } from "@/components/sprints/cadence-form";
import { AddToCalendar } from "@/components/sprints/add-to-calendar";
import { getToolById } from "@/lib/constants/tools";
import { getHandoffRoute } from "@/lib/handoffs/registry";
import { collectRetroActions } from "@/lib/retro/actions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  HandoffLink,
  Kickoff,
  ProductGoal,
  RetroBoard,
  Sprint,
  Story,
} from "@/lib/stores/workspace-types";
import { useTeamRoster } from "@/lib/team/use-team-roster";
import { useCeremonyCadence } from "@/lib/sprints/use-ceremony-cadence";
import { sprintsNewestFirst } from "@/lib/sprints/series";
import { cn } from "@/lib/utils";
import { useDefinitionOfDone } from "@/lib/dod/use-definition-of-done";
import { WA_ID, normalizeAgreement } from "@/lib/working-agreement/model";
import { useRefinementStore } from "@/app/(tools)/refinement/store";
import { useEstimationGuideStore } from "@/app/(tools)/estimation-guide/store";
import { charterCards, charterMarkdown, charterPurpose, type CharterDocs } from "./charter-view";
import { ProductGoalLine, useActiveProductGoal } from "@/components/product-goal/product-goal-line";
import { useDayClock, useToday } from "@/hooks/use-today";

/** Empty lists, so a workspace without stories or sprints doesn't make the docs anew each render. */
const NO_STORIES: Story[] = [];
const NO_SPRINTS: Sprint[] = [];
const NO_BOARDS: RetroBoard[] = [];
const NO_GOALS: ProductGoal[] = [];
const NO_KICKOFFS: Kickoff[] = [];

/** An action handed to an impediment or a Kanban card is done when that is (as the cockpit counts it). */
const handoffTargetDone = (link: HandoffLink): boolean =>
  getHandoffRoute(link.route).isDone?.(link.targetId) ?? false;

/**
 * The team charter: the agreements the team works by, each a card with
 * what's there and the way to the tool that edits it, plus the ceremony
 * times (with the current sprint's ceremonies as a calendar file) and the
 * whole charter as Markdown.
 */
export function TeamCharter() {
  const members = useTeamRoster();
  const storedAgreement = useWorkspaceStore((s) =>
    (s.workingAgreements ?? []).find((d) => d.id === WA_ID)
  );
  // Read as the Working Agreement page reads it (consent as agreedBy, an
  // old agent's never-published "version 1" as version 0).
  const agreement = useMemo(
    () => (storedAgreement ? normalizeAgreement(storedAgreement) : undefined),
    [storedAgreement]
  );
  // The workspace DoD, or the DoD builder's old blob until it has moved in
  // (a team that opens the charter first moves it from here).
  const { doc: dod } = useDefinitionOfDone();
  const dor = useRefinementStore(useShallow((s) => ({ criteria: s.criteria, history: s.history })));
  const estimation = useEstimationGuideStore(
    useShallow((s) => ({
      selectedScale: s.selectedScale,
      descriptions: s.descriptions,
      examples: s.examples,
      referenceStoryIds: s.referenceStoryIds,
    }))
  );
  // Refinement checks and DoD ticks live on the stories, and the guide pins
  // stories by id: those cards read the workspace's stories. The DoD card
  // reports on the latest completed sprint.
  const stories = useWorkspaceStore((s) => s.stories ?? NO_STORIES);
  const sprints = useWorkspaceStore((s) => s.sprints ?? NO_SPRINTS);
  // The Product Goal the team works towards, read only (Product Goal edits it).
  const productGoals = useWorkspaceStore((s) => s.productGoals ?? NO_GOALS);
  const productGoal = useActiveProductGoal();
  // The team's purpose from its agreed Team Canvas, read only (Kickoff edits it).
  const kickoffs = useWorkspaceStore((s) => s.kickoffs ?? NO_KICKOFFS);
  // The guide's store waits to be asked (its page merges a shared link first).
  useEffect(() => {
    void useEstimationGuideStore.persist.rehydrate();
  }, []);
  const [cadence, updateCadence] = useCeremonyCadence();
  const today = useToday();
  const now = useDayClock();

  const docs = useMemo<CharterDocs>(
    () => ({
      members,
      cadence,
      agreement,
      dod,
      dor,
      estimation,
      stories,
      sprints,
      productGoals,
      kickoffs,
    }),
    [members, cadence, agreement, dod, dor, estimation, stories, sprints, productGoals, kickoffs]
  );
  const cards = useMemo(() => charterCards(docs), [docs]);
  const purpose = useMemo(() => charterPurpose(docs), [docs]);
  const markdown = useMemo(() => charterMarkdown(docs, today), [docs, today]);

  // "Add to calendar" is for the sprint whose ceremonies come next: the active
  // one, else a planned one (without dates yet, the card says to set them),
  // else the newest other one. A cancelled sprint only when every sprint is,
  // and the card then says so.
  const sprint = useMemo(() => {
    const newest = sprintsNewestFirst(sprints);
    return (
      newest.find((s) => s.status === "active") ??
      newest.find((s) => s.status === "planned") ??
      newest.find((s) => s.status !== "cancelled") ??
      newest[0]
    );
  }, [sprints]);
  const retroBoards = useWorkspaceStore((s) => s.retroBoards ?? NO_BOARDS);
  const actions = useMemo(
    () => collectRetroActions(retroBoards, { today, targetDone: handoffTargetDone }),
    [retroBoards, today]
  );

  return (
    <div className="space-y-4">
      <SectionCard
        title="Team charter"
        icon={ScrollText}
        actions={
          <ExportButton filename="team-charter" markdown={markdown} clipboardText={markdown} />
        }
      >
        <p className="mb-3 text-sm text-sub">
          The agreements the team works by, each kept in its own tool. Export copies the whole
          charter as one document.
        </p>
        <ProductGoalLine goal={productGoal} className="mb-3" />
        {purpose && (
          <p className="mb-3 flex items-start gap-2.5 text-sm" data-field="team-purpose">
            <HeadingIcon icon={PlaneTakeoff} seed="team-purpose" className="mt-0.5" />
            <span className="min-w-0 break-words">
              <span className="font-medium text-text">Team purpose: </span>
              <span className="text-text">{purpose.text}</span>{" "}
              <Link
                href={purpose.href}
                aria-label="Open the Team Canvas in Kickoff"
                className="whitespace-nowrap text-xs text-accent hover:underline"
              >
                Open
              </Link>
            </span>
          </p>
        )}
        <ul
          className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-3"
          aria-label="Charter documents"
        >
          {cards.map((card) => {
            const tool = getToolById(card.toolId);
            return (
              <li
                key={card.id}
                data-charter={card.id}
                // A sheet of paper once it is written, the outline of one until then.
                className={cn(
                  "flex gap-3 p-3",
                  card.empty
                    ? "rounded-lg border-[1.5px] border-dashed border-border bg-card"
                    : "ink-box"
                )}
              >
                {tool && <ToolPicture tool={tool} className="h-14 w-14" />}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h3 className="text-sm font-semibold text-text">{card.title}</h3>
                  <p className={cn("text-sm", card.empty ? "text-sub" : "text-text")}>
                    {card.status}
                  </p>
                  {card.detail && <p className="text-xs text-sub">{card.detail}</p>}
                  {card.references && (
                    <ul aria-label="Reference stories by card" className="space-y-1.5 py-1">
                      {card.references.map((ref) => (
                        <li key={ref.value} className="flex items-center gap-2.5 text-xs">
                          <span className="sr-only">Card </span>
                          <MiniCard value={ref.value} />
                          <span className="min-w-0 break-words text-sub">
                            {ref.stories.map((s, i) => (
                              <Fragment key={s.id}>
                                {i > 0 && "; "}
                                <Link
                                  href={card.href}
                                  className="text-accent underline-offset-2 hover:underline"
                                >
                                  {s.title}
                                </Link>
                                {s.drift && <span className="text-warning"> ({s.drift})</span>}
                              </Fragment>
                            ))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link
                    href={card.href}
                    className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-medium text-accent hover:underline pointer-coarse:min-h-11"
                  >
                    {card.empty ? "Write it" : "Open"}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </SectionCard>

      <SectionCard title="Ceremony times and holidays" icon={CalendarClock}>
        <p className="mb-4 text-sm text-sub">
          When the Daily Scrum, Planning, Review, Retro and Refinement happen: the Sprint Cockpit
          uses them for &ldquo;next ceremony&rdquo;. The sprint length, working days and holidays
          count in every ideal line, capacity plan and forecast.
        </p>
        <CadenceForm cadence={cadence} onChange={updateCadence} />
        <div className="mt-4 border-t border-border pt-4">
          <AddToCalendar
            sprint={sprint}
            cadence={cadence}
            actions={actions}
            now={now}
            place="team"
          />
        </div>
      </SectionCard>
    </div>
  );
}
