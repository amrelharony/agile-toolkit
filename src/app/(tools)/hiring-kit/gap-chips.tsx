"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { EMPTY_CHAIR, ONE_PERSON } from "@/lib/ink/drawings/options/hiring-kit";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { isExampleId } from "@/lib/utils/example-id";

type Coverage = typeof import("@/lib/skills/coverage");

const GAP_WHY = "Nobody on the team can do this yet.";
const ONE_PERSON_WHY = "Only one person on the team can do this.";

/** A Skills Matrix skill offered as a competency. */
export interface GapChip {
  skillId: string;
  name: string;
  kind: "gap" | "one-person";
}

/** The chip's words: "Kubernetes: nobody on the team can do this yet". */
export const gapChipText = (chip: GapChip) =>
  chip.kind === "gap"
    ? `${chip.name}: nobody on the team can do this yet`
    : `${chip.name}: only one person can do this`;

/**
 * "Hire for a gap": the Team Skills Matrix's gaps and the skills only one
 * person can do, offered as competencies (read only, through the matrix's
 * own coverage rule, loaded on first use). A skill the plan already has as
 * a competency, an example skill, and one-person skills on a team of one
 * (where every skill is) are left out.
 */
export function GapChips({
  taken,
  onAdd,
}: {
  /** The plan's competency names. */
  taken: readonly string[];
  /** Add the skill as a competency (with why it is offered); false when it couldn't be. */
  onAdd: (name: string, why: string) => boolean;
}) {
  const matrices = useWorkspaceStore((s) => s.skillsMatrices);
  const members = useWorkspaceStore((s) => s.teamMembers);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/skills/coverage").then(
      (m) => {
        if (live) setCoverage(m);
      },
      () => {}
    );
    return () => {
      live = false;
    };
  }, []);

  const chips = useMemo((): GapChip[] => {
    if (!coverage) return [];
    const roster = coverage.realRoster(members);
    const doc = coverage.normalizeSkillsMatrix(
      (matrices ?? []).find((d) => d?.id === coverage.SKILLS_MATRIX_ID)
    );
    const columns = coverage.matrixColumns(doc, roster);
    const have = new Set(taken.map((n) => n.trim().toLowerCase()));
    return coverage
      .skillCoverage(doc, columns, roster)
      .filter((s) => !isExampleId(s.skillId) && !have.has(s.name.trim().toLowerCase()))
      .flatMap((s): GapChip[] =>
        s.gap
          ? [{ skillId: s.skillId, name: s.name, kind: "gap" }]
          : s.spof && columns.length >= 2
            ? [{ skillId: s.skillId, name: s.name, kind: "one-person" }]
            : []
      );
  }, [coverage, matrices, members, taken]);

  if (chips.length === 0) return null;
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium text-text">Hire for a gap</legend>
      <p className="text-xs text-sub">From the Team Skills Matrix.</p>
      <ul className="flex min-w-0 flex-wrap gap-2">
        {chips.map((chip) => (
          <li key={chip.skillId} className="min-w-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-auto md-fine:h-auto max-w-full whitespace-normal py-1.5 text-left [overflow-wrap:anywhere]"
              onClick={() => onAdd(chip.name, chip.kind === "gap" ? GAP_WHY : ONE_PERSON_WHY)}
            >
              <Plus aria-hidden="true" />
              <InkArt
                drawing={chip.kind === "gap" ? EMPTY_CHAIR : ONE_PERSON}
                still
                className="!h-7 !w-7 shrink-0"
              />
              {gapChipText(chip)}
            </Button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
