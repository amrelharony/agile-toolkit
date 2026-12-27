"use client";

/**
 * "From your Team Skills Matrix": up to five skills to start a plan on, the
 * ones nobody on the team can do yet first, then the ones fewer people can
 * do than the team wants. A skill with an open training pair is left out
 * (Skills Matrix plans its one-to-one cross-training itself), and example
 * skills and members never count. The coverage rules load the first time
 * the start form shows this.
 */

import { useEffect, useMemo, useState } from "react";
import { GraduationCap } from "lucide-react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { isExampleId } from "@/lib/utils/example-id";

type Coverage = typeof import("@/lib/skills/coverage");

/** The chips at most. */
export const SKILL_CHIPS_MAX = 5;

export interface SkillChip {
  skillId: string;
  name: string;
  /** "<skill>: nobody on the team can do this yet", or "…: fewer people than you want". */
  text: string;
}

const NONE: readonly never[] = [];

/** The chips the matrix gives, from its coverage module. */
export function skillChipsFrom(
  m: Coverage,
  matrices: readonly unknown[],
  members: Parameters<Coverage["realRoster"]>[0]
): SkillChip[] {
  const doc = m.normalizeSkillsMatrix(
    (matrices as { id?: string }[]).find((d) => d?.id === m.SKILLS_MATRIX_ID) as never
  );
  const columns = m.matrixColumns(doc, m.realRoster(members));
  const paired = new Set(
    m
      .openTrainingFor(doc, columns)
      .filter((p) => !isExampleId(p.id))
      .map((p) => p.skillId)
  );
  const coverage = m
    .skillCoverage(doc, columns)
    .filter((c) => !isExampleId(c.skillId) && !paired.has(c.skillId));
  const gaps = coverage.filter((c) => c.gap);
  const below = coverage.filter((c) => !c.gap && c.meetsTarget === false);
  return [
    ...gaps.map((c) => ({
      skillId: c.skillId,
      name: c.name,
      text: `${c.name}: nobody on the team can do this yet`,
    })),
    ...below.map((c) => ({
      skillId: c.skillId,
      name: c.name,
      text: `${c.name}: fewer people than you want`,
    })),
  ].slice(0, SKILL_CHIPS_MAX);
}

export function SkillChips({ onPick }: { onPick: (chip: SkillChip) => void }) {
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const matrices = useWorkspaceStore((s) => s.skillsMatrices) ?? NONE;
  const members = useWorkspaceStore((s) => s.teamMembers) ?? NONE;
  useEffect(() => {
    let live = true;
    import("@/lib/skills/coverage")
      .then((m) => {
        if (live) setCoverage(m);
      })
      .catch(() => {
        /* a lost chunk: no chips, the form still works */
      });
    return () => {
      live = false;
    };
  }, []);
  const chips = useMemo(
    () => (coverage ? skillChipsFrom(coverage, matrices, members) : []),
    [coverage, matrices, members]
  );
  if (chips.length === 0) return null;
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium text-text">From your Team Skills Matrix</legend>
      <ul className="flex min-w-0 flex-wrap gap-2">
        {chips.map((chip) => (
          <li key={chip.skillId} className="min-w-0">
            <button
              type="button"
              onClick={() => onPick(chip)}
              className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-left text-sm text-text hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-fine:md:min-h-9"
            >
              <GraduationCap className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span className="min-w-0 break-words">{chip.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
