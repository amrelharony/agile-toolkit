import type { ReactNode } from "react";
import { Balloon } from "@/components/ink/balloon";
import { InkArt } from "@/components/ink/ink-art";
import { Card, CardContent } from "@/components/ui/card";
import { FIELD_PENCIL } from "@/lib/ink/drawings/options/comics-story";

/** Down the edge of a page torn from a notebook. */
const HOLES = ["top-[14%]", "top-1/2", "bottom-[14%]"];

/**
 * A weekly story's words under its strip: the field note, then the one small
 * thing to try this week. A story from before the Try line keeps its question
 * for the team in that place, so it never loses it.
 *
 * `children` sit after the card, outside its spacing: the read tracker's
 * sentinel goes here, so a read counts once the note's end has been in view.
 * Not a client component.
 */
export function FieldNote({
  note,
  tryAction = null,
  question = "",
  children,
}: {
  note: string;
  /** One small thing to do this week (migration 0035); null when the story has none. */
  tryAction?: string | null;
  /** Shown only when there's no Try line: an older story's question for the team. */
  question?: string;
  children?: ReactNode;
}) {
  const ask = !tryAction && question.trim() ? question : null;
  return (
    <section aria-labelledby="field-note-heading">
      <Card className="relative">
        <span
          aria-hidden="true"
          className="ink-slot pointer-events-none absolute inset-y-0 left-0 w-8 border-r-[1.5px] border-danger/40 sm:w-11"
        >
          {HOLES.map((at) => (
            <span
              key={at}
              className={`absolute left-2 h-3.5 w-3.5 rounded-full border-[1.5px] border-sub bg-surface-deep sm:left-3.5 ${at}`}
            />
          ))}
        </span>
        <CardContent className="space-y-3 p-4 pl-11 sm:p-6 sm:pl-16 print:pl-6">
          <div className="flex items-center gap-2">
            <h2 id="field-note-heading" className="font-display font-semibold text-text">
              Field note
            </h2>
            <InkArt drawing={FIELD_PENCIL} still className="h-9 w-9 shrink-0" />
          </div>
          {note ? <p className="text-sub">{note}</p> : null}
          {tryAction ? (
            <div className="ink-note taped !mt-5 px-4 pb-3 pt-3.5">
              <h3 className="font-medium text-text">Try this week</h3>
              <p className="mt-1 text-sub">{tryAction}</p>
            </div>
          ) : ask ? (
            <Balloon>
              <h3 className="font-display font-semibold text-text">Ask your team:</h3>
              <p className="mt-1 text-sub">{ask}</p>
            </Balloon>
          ) : null}
        </CardContent>
      </Card>
      {children}
    </section>
  );
}
