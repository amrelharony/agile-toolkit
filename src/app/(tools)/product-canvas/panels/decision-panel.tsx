"use client";

/**
 * A lean business case's decision: the verdict (not decided yet, go, no go,
 * or change and come back), a note on why, and the day it was decided,
 * stamped when the verdict changes. Each verdict is a toggle button, so
 * one is recorded only when it is pressed, never on the way past it. "Record in the Decision Log" adds a
 * proposed record there: "Business case: {epic}", what we expect as its
 * context, the three options weighed and the verdict as the proposal; the
 * team accepts it in the log.
 *
 * A go is a milestone: it logs `case_approved` and Amr cheers, in the same
 * tick. Every other verdict logs `case_decided`. The example is never sent
 * nor logged.
 */

import { useState } from "react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { cheer } from "@/lib/celebrate/cheer";
import { PRODUCT_CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { NOTE_MAX, VERDICT_LABEL, verdictOf } from "@/lib/product-canvas/fields";
import { withCanvasSentTo, withDecision } from "@/lib/product-canvas/model";
import { caseDecisionSource } from "@/lib/product-canvas/sends";
import { VERDICT_ART } from "@/lib/ink/drawings/options/product-canvas";
import type { HandoffLink } from "@/lib/handoffs/types";
import { PRODUCT_CASE_VERDICTS, type ProductCaseVerdict } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { savedDay } from "@/lib/utils/formatters";
import { cn } from "@/lib/utils";
import type { CanvasHandle } from "../boxes";
import { Echo, pictureButton } from "../canvas-art";

/** A verdict's stamp: a go and a no go in their own colour. */
const STAMP: Partial<Record<ProductCaseVerdict, string>> = {
  go: "text-success",
  "no-go": "text-danger",
  change: "text-text",
};

export function DecisionPanel({ handle }: { handle: CanvasHandle }) {
  const { canvas, write, log } = handle;
  const [problem, setProblem] = useState<string | null>(null);
  const example = isExampleId(canvas.id);
  const verdict = verdictOf(canvas);
  const day = savedDay(canvas.decision?.decidedAt ?? "");

  const decide = (next: ProductCaseVerdict) => {
    if (next === verdict) return;
    const w = write((c, now) => withDecision(c, next, undefined, now));
    if (!w.ok) {
      setProblem(w.message);
      return;
    }
    setProblem(null);
    if (next === "go") {
      log(PRODUCT_CANVAS_ACTIONS.CASE_APPROVED, { canvasId: canvas.id });
      if (!example) cheer("product-canvas", "milestone");
    } else {
      log(PRODUCT_CANVAS_ACTIONS.CASE_DECIDED, { canvasId: canvas.id, verdict: next });
    }
  };

  const setLinks = (change: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
    let before: readonly HandoffLink[] | undefined;
    const w = write((c, now) => {
      before = c.sentTo;
      return withCanvasSentTo(c, change(c.sentTo), now);
    });
    if (!w.ok) return;
    const after = w.canvas.sentTo?.find((l) => l.route === "decision");
    if (after && !before?.some((b) => b.route === "decision" && b.targetId === after.targetId)) {
      log(PRODUCT_CANVAS_ACTIONS.ITEM_SENT, { canvasId: canvas.id, route: "decision" });
    }
  };

  return (
    <SectionCard title="Decision" contentClassName="space-y-3">
      <div className="space-y-1.5">
        <p id={`pc-verdict-${canvas.id}`} className="text-sm font-medium text-text">
          The verdict
        </p>
        {/* Toggle buttons, not radios: arrow keys would record each verdict on the way. */}
        <div
          role="group"
          aria-labelledby={`pc-verdict-${canvas.id}`}
          className="flex flex-wrap gap-2"
        >
          {PRODUCT_CASE_VERDICTS.map((v) => (
            <Button
              key={v}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={verdict === v}
              onClick={() => decide(v)}
              className={cn(pictureButton(verdict === v), "min-w-[6.5rem] max-w-[9rem] flex-1")}
            >
              <ChoicePicture drawing={VERDICT_ART[v]} chosen={verdict === v} />
              {VERDICT_LABEL[v]}
            </Button>
          ))}
        </div>
        {verdict !== "pending" && day && (
          <div className="flex items-center gap-3 pt-2">
            <CalendarLeaf date={day} />
            <div>
              <Echo
                text={VERDICT_LABEL[verdict]}
                className={cn("ink-stamp", STAMP[verdict])}
                aria-hidden
              />
              <p className="text-xs text-sub" data-field="decided-on">
                Decided on {day}.
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor={`pc-verdict-note-${canvas.id}`} className="text-sm text-text">
          Why
        </label>
        <BlurTextarea
          id={`pc-verdict-note-${canvas.id}`}
          rows={2}
          value={canvas.decision?.note ?? ""}
          maxLength={NOTE_MAX}
          placeholder="What the decision rests on"
          onCommit={(text) => {
            if ((canvas.decision?.note ?? "") === text.trim()) return;
            const w = write((c, now) => withDecision(c, verdict, text.trim() || null, now));
            if (!w.ok) setProblem(w.message);
            else {
              setProblem(null);
              log(PRODUCT_CANVAS_ACTIONS.CANVAS_UPDATED, {
                canvasId: canvas.id,
                field: "decision",
              });
            }
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-sub">Record it in the Decision Log, where the team agrees it:</p>
        <SendToMenu
          routes={["decision"]}
          item={caseDecisionSource(canvas)}
          sentTo={canvas.sentTo}
          itemLabels={{ decision: "Record in the Decision Log" }}
          getLinks={() => handle.read()?.sentTo}
          onLinksChange={setLinks}
          disabled={example}
        />
      </div>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </SectionCard>
  );
}
