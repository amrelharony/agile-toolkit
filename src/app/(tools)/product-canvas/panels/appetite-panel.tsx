"use client";

/**
 * A Shape Up pitch's appetite: how much time the problem is worth, the
 * budget its solution is shaped to fit (not an estimate). Chips for one,
 * two and six weeks, or another whole number of weeks up to twelve.
 */

import { useRef, useState } from "react";
import { Tally } from "@/components/ink/tally";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { PRODUCT_CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { APPETITE_CHIPS, WEEKS_MAX } from "@/lib/product-canvas/fields";
import { withAppetite } from "@/lib/product-canvas/model";
import { focusSoon } from "@/lib/utils/focus-soon";
import { unreadableMessage } from "@/lib/utils/form";
import { cn } from "@/lib/utils";
import type { CanvasHandle } from "../boxes";
import { pictureButton } from "../canvas-art";

const weeksText = (n: number) => `${n} ${n === 1 ? "week" : "weeks"}`;

export function AppetitePanel({ handle }: { handle: CanvasHandle }) {
  const { canvas, write, log } = handle;
  const weeks = canvas.appetiteWeeks;
  const [other, setOther] = useTypedDraft(
    weeks !== undefined && !APPETITE_CHIPS.includes(weeks) ? String(weeks) : ""
  );
  const [problem, setProblem] = useState<string | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const otherRef = useRef<HTMLInputElement>(null);

  const set = (next: number | null) => {
    setProblem(null);
    if (next === (weeks ?? null)) return;
    const w = write((c, now) => withAppetite(c, next, now));
    if (!w.ok) {
      setProblem(w.message);
      return;
    }
    log(PRODUCT_CANVAS_ACTIONS.CANVAS_UPDATED, { canvasId: canvas.id, field: "appetite" });
  };
  const emptyOther = () => {
    setOther("");
    // By hand too: "1e" reads as "", so React sees no change and leaves it in the box.
    if (otherRef.current) otherRef.current.value = "";
  };
  const commitOther = (box: HTMLInputElement) => {
    // "1e" reads as "", the same as an empty box.
    if (box.validity?.badInput) {
      setProblem(unreadableMessage(box));
      return;
    }
    const text = other.trim();
    if (!text) {
      setProblem(null);
      return;
    }
    const n = Number(text);
    set(Number.isFinite(n) ? n : NaN);
  };

  return (
    <SectionCard title="Appetite" contentClassName="space-y-2">
      <p className="text-sm text-sub">
        How much time this problem is worth: the budget the solution is shaped to fit, not an
        estimate of the work.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div ref={chipsRef} role="group" aria-label="Appetite" className="flex flex-wrap gap-2">
          {APPETITE_CHIPS.map((n) => (
            <Button
              key={n}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={weeks === n}
              className={cn(pictureButton(weeks === n), "min-w-[5.5rem] justify-end")}
              onClick={() => {
                emptyOther();
                set(n);
              }}
            >
              <Tally
                shape="coin"
                tone="warning"
                count={n}
                className="max-w-[4rem] justify-center"
                itemClassName="!h-[1.125rem] !w-[1.125rem]"
              />
              {weeksText(n)}
            </Button>
          ))}
        </div>
        <Field label="Other, in weeks" hint={`1 to ${WEEKS_MAX}`} className="w-32">
          {(props) => (
            <Input
              {...props}
              ref={otherRef}
              type="number"
              inputMode="numeric"
              min={1}
              max={WEEKS_MAX}
              value={other}
              onChange={(e) => setOther(e.target.value)}
              onBlur={(e) => commitOther(e.currentTarget)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitOther(e.currentTarget);
                }
              }}
            />
          )}
        </Field>
        {weeks !== undefined && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              emptyOther();
              set(null);
              // Clear goes with the appetite.
              focusSoon(() => chipsRef.current?.querySelector("button"));
            }}
          >
            Clear
          </Button>
        )}
      </div>
      <p className="text-sm text-text" data-field="appetite">
        {weeks !== undefined ? `Appetite: ${weeksText(weeks)}.` : "No appetite set yet."}
      </p>
      {/* The purse: a coin a week, out of the most a pitch may ask for. */}
      <Tally
        shape="coin"
        tone="warning"
        count={weeks ?? 0}
        of={WEEKS_MAX}
        className="flex"
        itemClassName="h-6 w-6"
      />
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </SectionCard>
  );
}
