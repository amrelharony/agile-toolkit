"use client";

import type { ReactNode } from "react";
import Link from "@/components/motion/transition-link";
import dynamic from "next/dynamic";
import { ArrowDown, BookOpen, Compass, ShieldCheck, TrendingUp } from "lucide-react";
import { useToolVisibility } from "@/lib/tools/use-visible-tools";
import { OpeningPanel } from "@/components/home/opening/opening-panel";
import type { InkDrawing, InkScene as Scene } from "@/lib/ink/types";
import { HomeSearch } from "@/components/home/home-search";
import { JobLauncher } from "@/components/home/job-launcher";
import { ContinueSection } from "@/components/home/continue-section";
import { ToolSections } from "@/components/home/tool-sections";
import { part } from "@/components/shared/page-part";
import { AmrBeside } from "@/components/shared/amr-still";
import { LoadingSprints } from "@/components/sprints/start";
import { AMR_SHELF } from "@/lib/mascot/pictures/shelf";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import {
  BANKING_BOOKS_URL,
  PODCAST_URL,
  PRIVACY_PATH,
  PRIVACY_TITLE,
  SITE_PERSON,
  SPEAKING_URL,
} from "@/lib/site/owner";
import { cn } from "@/lib/utils";

// Both need this browser's workspace, so neither is in the server HTML: the
// cockpit (the sprint tools' code) and the insight rules (most tools' stores)
// load in chunks of their own once the page is up, off home's first download.
const SprintCockpit = dynamic(
  part(() => import("@/app/(tools)/sprint/cockpit").then((m) => m.SprintCockpit)),
  { ssr: false, loading: () => <LoadingSprints tall /> }
);
const InsightsEngine = dynamic(
  part(() => import("@/components/shared/insights-engine").then((m) => m.InsightsEngine), {
    quiet: true,
  }),
  { ssr: false }
);

/**
 * Home: say what this is, then the team's sprint — the cockpit once a sprint
 * exists, the three-step start before that — then the common jobs, what they
 * used last, the comic, and the full index. The sprint block needs this
 * browser's data, so the server renders it as a placeholder of about its size
 * and the cockpit fills it once the workspace has loaded. The comic's card
 * comes from the server page (app/page), since only the server can read the
 * stories; so do the drawings (the hero's room, the section rows), as data, to
 * stay out of home's bundle. The job scenes load as their cards come near.
 */
export function HomePage({
  comicBanner,
  hero,
  sectionArt,
}: {
  comicBanner?: ReactNode;
  /** HOME_HERO, the team room: the stage of the opening beside the title. */
  hero?: Scene;
  /** SECTION_ART, keyed by section id, for the rows of the full index. */
  sectionArt?: Record<string, InkDrawing>;
}) {
  const { tools: visibleTools, shelfCount, showAll } = useToolVisibility();
  const hydrated = useWorkspaceHydrated();
  const hasSprints = useWorkspaceStore((s) => (s.sprints?.length ?? 0) > 0);
  // Reading material (the comic) lives in the grid but isn't an interactive
  // tool, so it stays out of the "N tools" number.
  const toolCount = visibleTools.filter((t) => t.kind !== "reading").length;

  return (
    <div className="toolkit-home mx-auto max-w-[1200px] space-y-8 px-4 py-5 sm:space-y-10 sm:px-6 sm:py-8">
      <header className="ink-host toolkit-hero">
        <div className="toolkit-intro">
          <p className="toolkit-kicker">Agile at Work</p>
          <h1>
            Agile <em>Toolkit</em>
          </h1>
          <p className="toolkit-lead">
            {toolCount} interactive tools for Scrum masters and agile teams by{" "}
            <a
              href={SITE_PERSON.url}
              rel="author"
              className="text-text underline underline-offset-4"
            >
              {SITE_PERSON.name}
            </a>
            . Plan a sprint, estimate together or run a retrospective.
          </p>
        </div>
        {hero && (
          <div className="toolkit-opening">
            <OpeningPanel room={hero} />
          </div>
        )}
        <div className="toolkit-discovery">
          <HomeSearch />
          <div className="toolkit-shortcuts">
            <a href="#all-tools" className="toolkit-browse">
              All tools <ArrowDown aria-hidden="true" size={16} />
            </a>
            {hydrated && hasSprints ? (
              <Link href="/sprint">
                <Compass size={17} aria-hidden="true" />
                Sprint Cockpit
              </Link>
            ) : (
              <Link href="/health-dashboard">
                <TrendingUp size={17} aria-hidden="true" />
                Team dashboard
              </Link>
            )}
            <Link href="/book">
              <BookOpen size={17} aria-hidden="true" />
              Books &amp; comics
            </Link>
          </div>
        </div>
        <Link
          href={PRIVACY_PATH}
          className="toolkit-trust inline-flex items-center gap-2 justify-self-start text-xs font-medium text-sub no-underline hover:text-accent pointer-coarse:min-h-11"
        >
          <ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <span>
            Free · No sign-up · Saved only in your browser
            <span className="sr-only">. {PRIVACY_TITLE}</span>
          </span>
        </Link>
      </header>

      {/* Rendered on the server too: until the workspace loads, the cockpit is
          its "Loading sprints…" placeholder, which holds the block's room on
          phones. Inserting the whole block after hydration pushed the job
          cards down under the reader's thumb. Until then nobody knows whether
          the reader has a sprint, so the heading keeps its line but stays
          hidden, with a neutral name for the region: "Start your sprint"
          used to flash above a returning team's sprint on every load. */}
      <section aria-labelledby="your-sprint-heading" className="space-y-4">
        <h2
          id="your-sprint-heading"
          className={cn("font-display text-lg font-semibold text-text", !hydrated && "invisible")}
        >
          {!hydrated ? "Sprint" : hasSprints ? "Your sprint" : "Start your sprint"}
        </h2>
        <SprintCockpit compact />
      </section>

      <JobLauncher />

      <ContinueSection />

      <InsightsEngine limit={3} />

      {comicBanner}

      <section
        id="all-tools"
        aria-labelledby="all-tools-heading"
        tabIndex={-1}
        className="scroll-mt-6 space-y-4"
      >
        <h2 id="all-tools-heading" className="font-display text-lg font-semibold text-text">
          All {toolCount} tools, by job
        </h2>
        <ToolSections sectionArt={sectionArt} />
        {!showAll && shelfCount > 0 && (
          <AmrBeside picture={AMR_SHELF}>
            <p className="text-sm text-sub">
              <Link href="/more-tools" className="font-medium text-text hover:text-accent">
                {shelfCount} more tools
              </Link>{" "}
              sit on the shelf, off the home page and the sidebar.
            </p>
          </AmrBeside>
        )}
      </section>
      <section
        aria-labelledby="toolkit-author"
        className="max-w-3xl space-y-3 border-t border-border pt-6"
      >
        <h2 id="toolkit-author" className="font-display text-xl font-semibold text-text">
          Behind Agile Toolkit
        </h2>
        <p className="text-sub">
          I’m Amr Elharony, a Scrum Master in Cairo. I write{" "}
          <Link href="/book" className="text-text underline underline-offset-4">
            Agile at Work
          </Link>{" "}
          about the conversations teams find hard to have. For your next retrospective, pick a{" "}
          <Link href="/comics" className="text-text underline underline-offset-4">
            workplace comic
          </Link>
          , ask where your team has seen the same problem and record one change on the{" "}
          <Link href="/retro" className="text-text underline underline-offset-4">
            Retro Board
          </Link>
          .
        </p>
        <div className="flex flex-wrap gap-x-5 text-sm font-medium text-accent">
          <a
            className="inline-flex min-h-11 items-center underline underline-offset-4"
            href={BANKING_BOOKS_URL}
          >
            Books on banking and AI
          </a>
          <a
            className="inline-flex min-h-11 items-center underline underline-offset-4"
            href={PODCAST_URL}
          >
            Fintech Bilinguals podcast
          </a>
          <a
            className="inline-flex min-h-11 items-center underline underline-offset-4"
            href={SPEAKING_URL}
          >
            Amr’s panels and talks
          </a>
        </div>
      </section>
    </div>
  );
}
