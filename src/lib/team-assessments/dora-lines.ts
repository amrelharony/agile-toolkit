/**
 * Team Assessments' culture and AI lines for the DORA Scorecard (the tools
 * plan's P3.1b): the newest real team round of the Culture check and of
 * AI capabilities, each in one sentence with a link to the round.
 *   - "Culture (Team Assessments, 3 Nov 2026): leans rule-oriented, 4.5 of 7."
 *   - "AI capabilities (3 Nov 2026): start with Small batches, 2.5 of 5."
 *
 * The scorecard runs its own guard first (`hasDoraRounds` in
 * dora-scorecard/culture-line.tsx), with no import of the engine: only
 * when a row passes does it load this module (a dynamic import), which
 * reads the rows through the tool's reader and loads the two checks.
 */

import { loadInstrument } from "@/lib/assessments/catalog";
import { scoreText } from "@/lib/assessments/format";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { dayText } from "./day";
import { isConflictView, readTeamRounds } from "./rounds";
import { verdictLine } from "./verdict";

/** One line, and the round it opens. */
export interface DoraLine {
  roundId: string;
  text: string;
}

/** The newest real team round of `id` (rows already read, oldest first), or null. */
function newestOf(rounds: readonly AssessmentRound[], id: string): AssessmentRound | null {
  for (let i = rounds.length - 1; i >= 0; i--) {
    const r = rounds[i];
    if (r.instrumentId === id && r.audience === "team" && !isExampleId(r.id)) return r;
  }
  return null;
}

/** The lines for the scorecard, culture first; [] when neither check has a real round that reads. */
export async function doraLines(raw: readonly unknown[] | null | undefined): Promise<DoraLine[]> {
  const rounds = readTeamRounds(raw).filter((r) => !isConflictView(r));
  const out: DoraLine[] = [];
  const culture = newestOf(rounds, "westrum");
  if (culture) {
    const inst = await loadInstrument("westrum");
    const overall = inst ? scoreRound(inst, culture).overall : null;
    if (overall?.band) {
      out.push({
        roundId: culture.id,
        text: `Culture (Team Assessments, ${dayText(culture.date)}): leans ${overall.band.label.toLowerCase()}, ${scoreText(overall.score)} of 7.`,
      });
    }
  }
  const ai = newestOf(rounds, "ai-capabilities");
  if (ai) {
    const inst = await loadInstrument("ai-capabilities");
    if (inst) {
      const score = scoreRound(inst, ai);
      const low = verdictLine(inst, score).dimensionId;
      const d = score.dimensions.find((x) => x.id === low);
      if (d && d.score !== null) {
        out.push({
          roundId: ai.id,
          text: `AI capabilities (${dayText(ai.date)}): start with ${d.label}, ${scoreText(d.score)} of 5.`,
        });
      }
    }
  }
  return out;
}
