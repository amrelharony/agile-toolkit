import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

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
      <Card>
        <CardContent className="space-y-3 p-4 sm:p-6">
          <h2 id="field-note-heading" className="font-display font-semibold text-text">
            Field note
          </h2>
          {note ? <p className="text-sub">{note}</p> : null}
          {tryAction ? (
            <div className="comic-caption px-3 py-2">
              <h3 className="font-medium text-text">Try this week</h3>
              <p className="mt-1 text-sub">{tryAction}</p>
            </div>
          ) : ask ? (
            <div>
              <h3 className="font-display font-semibold text-text">Ask your team:</h3>
              <p className="mt-1 text-sub">{ask}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
      {children}
    </section>
  );
}
