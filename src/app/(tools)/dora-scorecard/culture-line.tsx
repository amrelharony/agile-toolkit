"use client";

/**
 * Team Assessments' culture and AI capabilities beside the DORA numbers
 * (the tools plan's P3.1b): read-only lines, each linking to its round,
 * from the newest real team round of the Culture check and of AI
 * capabilities. Culture and AI capabilities are capabilities, not outcome
 * metrics, so they sit beside the four keys and never change them.
 *
 * A guard runs first, by the rows' fields alone (`hasDoraRounds`, no
 * import of the assessment engine); only when a row passes does it load
 * `lib/team-assessments/dora-lines` (a dynamic import), which reads the
 * rows through Team Assessments' reader and loads the two checks. With no
 * such round, or when the reader drops every row, it renders nothing, so
 * the scorecard is as it was.
 */

import { useEffect, useState } from "react";
import Link from "@/components/motion/transition-link";
import { InkArt } from "@/components/ink/ink-art";
import { SectionCard } from "@/components/shared/section-card";
import { TOUCH_LINK } from "@/components/ui/touch-target";
import { AI_HELP, CULTURE } from "@/lib/ink/drawings/options/dora-scorecard";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { isExampleId } from "@/lib/utils/example-id";

/** The two checks a line comes from. */
const CHECKS: readonly unknown[] = ["westrum", "ai-capabilities"];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Whether any row could give a line: a real team round (no example, no
 * one person's own) of the Culture check or AI capabilities, by its fields
 * alone.
 */
export function hasDoraRounds(raw: unknown): boolean {
  if (!Array.isArray(raw)) return false;
  return raw.some(
    (r) =>
      isRecord(r) &&
      r.toolId === "team-assessments" &&
      CHECKS.includes(r.instrumentId) &&
      r.audience === "team" &&
      r.source !== "self" &&
      typeof r.id === "string" &&
      !isExampleId(r.id)
  );
}

/** Whether a line's round is the Culture check; else it is AI capabilities. */
const isCulture = (raw: unknown, roundId: string): boolean =>
  Array.isArray(raw) &&
  raw.some((r) => isRecord(r) && r.id === roundId && r.instrumentId === "westrum");

interface Line {
  roundId: string;
  text: string;
}

export function CultureLine() {
  const raw = useWorkspaceStore((s) => s.assessmentRounds);
  const has = hasDoraRounds(raw);
  const [lines, setLines] = useState<readonly Line[]>([]);
  useEffect(() => {
    if (!has) {
      setLines([]);
      return;
    }
    let alive = true;
    import("@/lib/team-assessments/dora-lines")
      .then((m) => m.doraLines(raw))
      .then((next) => {
        if (alive) setLines(next);
      })
      .catch(() => {
        if (alive) setLines([]);
      });
    return () => {
      alive = false;
    };
  }, [has, raw]);

  if (!has || lines.length === 0) return null;
  return (
    <SectionCard title="Culture and AI capabilities" titleSize="lg" className="mt-6">
      <ul className="min-w-0 space-y-2" aria-label="From Team Assessments">
        {lines.map((l) => (
          <li
            key={l.roundId}
            className="flex min-w-0 items-center gap-3 break-words text-sm [&>a]:min-w-0"
          >
            <InkArt
              drawing={isCulture(raw, l.roundId) ? CULTURE : AI_HELP}
              still
              className="h-10 w-10 shrink-0"
            />
            <Link
              href={`/team-assessments?round=${encodeURIComponent(l.roundId)}`}
              className={`text-text underline underline-offset-2 hover:text-accent ${TOUCH_LINK}`}
            >
              {l.text}
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
