import type { Workspace } from "../stores/workspace-types";
import { runSizes } from "../evals/runs";
import { attackState, countAttacks } from "../red-team/findings";
import { newestFirst, sanitizePromptCell, wrapUserContent } from "./prompt-utils";
import { savedDay } from "@/lib/utils/formatters";

/** The most rows of one kind the AI records block names; the rest are counted. */
const MAX_RECORDS = 10;
const SEVERITY_ORDER = ["critical", "high", "medium", "low"] as const;

/** "critical 1, high 2": how many of each severity, the worst first. */
function severities(rows: readonly { severity: string }[]): string {
  return SEVERITY_ORDER.map((s) => [s, rows.filter((r) => r.severity === s).length] as const)
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${s} ${n}`)
    .join(", ");
}

/**
 * What the AI tools have on record, for each other's prompts: attacks that
 * still work, open wrong-answer incidents, the latest eval runs and the
 * prompts in production. The AI pages hand these to their prompt builders,
 * and nothing read them: a safety review could be ticked off, and its AI
 * review asked for, with a critical attack open in the red-team log.
 *
 * Only what the page passes in `w` is described, and nothing when it passes
 * none. A block of its own, not part of buildWorkspaceContext, because the
 * canvas hands over the whole store. Everything here is typed by people or
 * pasted from an attack, so each value is sanitized and the block is wrapped.
 */
export function buildAiRecordsContext(w: Workspace | undefined | null): string {
  if (!w) return "";
  const day = (iso: string) => sanitizePromptCell(savedDay(iso), 10);
  const more = (n: number) => (n > MAX_RECORDS ? [`  - and ${n - MAX_RECORDS} more`] : []);
  const lines: string[] = [];

  const findings = w.redTeamFindings ?? [];
  if (findings.length > 0) {
    const n = countAttacks(findings);
    // The worst first, and the newest first within a severity (a stable sort).
    const open = newestFirst(
      findings.filter((f) => attackState(f) === "open"),
      (f) => f.loggedAt
    ).sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity));
    lines.push(
      `- Red-team log: ${n.open} of ${n.total} attacks logged still work${n.open > 0 ? ` (${severities(open)})` : ""}, ${n.fixed} fixed, ${n.stopped} never got through. It doesn't say which feature each is about.`,
      ...open
        .slice(0, MAX_RECORDS)
        .map(
          (f) => `  - ${f.severity}: ${sanitizePromptCell(f.attackVector)} (${day(f.loggedAt)})`
        ),
      ...more(open.length)
    );
  }

  const incidents = (w.hallucinations ?? []).filter((h) => !h.resolvedAt);
  if (incidents.length > 0) {
    lines.push(
      `- Wrong answers reported and not resolved yet: ${incidents.length} (${severities(incidents)})`
    );
  }

  // The latest run of each version and model on each dataset. A few answers
  // graded by hand don't stand beside full runs, and where there is nothing
  // else their number says how few they are.
  const evals = w.llmEvals ?? [];
  const sizeOf = runSizes(evals);
  const runs = newestFirst(
    evals.filter((e) => sizeOf(e).comparable),
    (e) => e.recordedAt
  );
  const seen = new Set<string>();
  const latest = runs.filter((e) => {
    const key = JSON.stringify([e.dataset, e.promptVersion ?? "", e.model]);
    return !seen.has(key) && Boolean(seen.add(key));
  });
  if (latest.length > 0) {
    lines.push(
      "- Latest eval runs (dataset, prompt version, model: score):",
      ...latest.slice(0, MAX_RECORDS).map((e) => {
        const { cases } = sizeOf(e);
        return `  - ${sanitizePromptCell(e.dataset, 80)}, ${sanitizePromptCell(e.promptVersion ?? "no version", 60)}, ${sanitizePromptCell(e.model, 60)}: ${(e.score * 100).toFixed(1)}%${cases === undefined ? "" : ` on ${cases} test ${cases === 1 ? "case" : "cases"}`} (${day(e.recordedAt)})`;
      }),
      ...more(latest.length)
    );
  }

  const live = (w.prompts ?? []).filter((p) => p.status === "production");
  if (live.length > 0) {
    lines.push(
      "- Prompts in production:",
      ...live
        .slice(0, MAX_RECORDS)
        .map((p) => `  - ${sanitizePromptCell(p.name, 80)} ${sanitizePromptCell(p.version, 40)}`),
      ...more(live.length)
    );
  }

  if (lines.length === 0) return "";
  return `\n\n## On Record In The AI Tools\n\n${wrapUserContent(lines.join("\n"))}\n`;
}
