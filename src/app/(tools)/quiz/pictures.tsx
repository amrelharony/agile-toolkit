import { InkArt } from "@/components/ink/ink-art";
import {
  KIND_MULTI,
  KIND_ORDER,
  KIND_POLL,
  KIND_SINGLE,
  KIND_TRUEFALSE,
  SET_FLOW,
  SET_GUIDE,
  SET_OWN,
  SET_OWNERSHIP,
  SET_PATTERNS,
  SET_PRACTICE,
} from "@/lib/ink/drawings/options/quiz";
import type { InkDrawing } from "@/lib/ink/types";
import { isBuiltInSetId, type BuiltInSetId } from "@/lib/quiz/banks";
import type { QuizItemKind } from "@/lib/quiz/limits";
import { cn } from "@/lib/utils";

/** What each built-in set is about. */
export const SET_PICTURES: Readonly<Record<BuiltInSetId, InkDrawing>> = {
  "scrum-guide": SET_GUIDE,
  "scrum-in-practice": SET_PRACTICE,
  "product-ownership": SET_OWNERSHIP,
  flow: SET_FLOW,
  "scrum-patterns": SET_PATTERNS,
};

/** What answering each kind of question is like. */
export const KIND_PICTURES: Readonly<Record<QuizItemKind, InkDrawing>> = {
  single: KIND_SINGLE,
  multi: KIND_MULTI,
  truefalse: KIND_TRUEFALSE,
  order: KIND_ORDER,
  poll: KIND_POLL,
};

/**
 * A picker with a picture of what is picked beside it. The picker says it in
 * words, and stays the browser's own.
 */
export function PickedPicture({
  drawing,
  children,
}: {
  drawing: InkDrawing;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <InkArt key={drawing.name} drawing={drawing} still rich className="h-16 w-16 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** The picture of a set or a quiz, by its id. */
export function sourcePicture(sourceId: string): InkDrawing {
  return isBuiltInSetId(sourceId) ? SET_PICTURES[sourceId] : SET_OWN;
}

/** A kind of question, small, in a list. */
export function KindPicture({ kind, className }: { kind: QuizItemKind; className?: string }) {
  return (
    <InkArt drawing={KIND_PICTURES[kind]} still className={cn("h-9 w-9 shrink-0", className)} />
  );
}
