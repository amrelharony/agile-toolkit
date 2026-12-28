import { changeConfidence, changePoints, changeText } from "@/lib/analytics/changepoint";
import { enoughData } from "@/lib/analytics/min-sample";
import type { CausalAnnotationData } from "@/components/charts/causal-annotation-list";

export interface ChangepointMarker {
  key: string;
  annotation: CausalAnnotationData;
}

/**
 * Markers for the lasting changes in velocity, anchored to the sprint's name
 * so they line up with bar centers.
 *
 * Pass the FINISHED sprints only, in chart order. The test runs on their
 * completed points, or their points a working day when they differ in length
 * (`perDay`), and each change's index is looked up in the same list. It used
 * to be looked up in the full sprint list, so a planned (unfinished) sprint
 * before the finished ones moved the marker onto the wrong sprint. Returns []
 * below MIN_SAMPLE.changePoint (8) finished sprints: on fewer, one odd sprint
 * reads as a change.
 */
export function changepointMarkers(
  finishedSprints: { name: string; completed: number }[],
  { perDay = false }: { perDay?: boolean } = {}
): ChangepointMarker[] {
  if (!enoughData(finishedSprints.length, "changePoint")) return [];
  return changePoints(finishedSprints.map((s) => s.completed)).flatMap((cp) => {
    const sprint = finishedSprints[cp.index];
    if (!sprint) return [];
    return [
      {
        key: `change-${cp.index}-${cp.direction}`,
        annotation: {
          x: sprint.name,
          label: `Velocity ${cp.direction}`,
          detail: `Completed points a ${perDay ? "working day" : "sprint"} ${changeText(cp)} at ${sprint.name}.`,
          confidence: changeConfidence(cp),
        },
      },
    ];
  });
}
