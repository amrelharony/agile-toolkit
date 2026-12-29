"use client";

import { Pencil, Trash2 } from "lucide-react";
import { BacklogRowLink } from "@/components/prioritization/backlog-link";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";
import { KANO_CATEGORY_LABEL } from "@/lib/prioritization/methods/kano";
import { AnswerFaces, FeatureCurve, hasCurve } from "./kano-art";
import { answersText, coefText, coefficientsWait, tieText, type FeatureView } from "./model";
import { CATEGORY_TONE } from "./results";

/**
 * One feature in its list: the title and backlog link, its category chip
 * ("Picked by hand" for an old pick, with "Add answers"), the categories
 * it tied with for the most answers when the tie rule picked it, how it was
 * answered (one person's pair says so), Better and Worse once 3 answers
 * count toward them (until then, how many there are), its own Kano curve or
 * the faces of the one person asked, and Edit and Delete.
 * `editRef` takes the Edit button, where focus comes back after the row's
 * editor closes.
 */
export function FeatureRow({
  feature,
  onEdit,
  onRemove,
  editRef,
}: {
  feature: FeatureView;
  onEdit: () => void;
  onRemove: () => void;
  editRef?: (el: HTMLElement | null) => void;
}) {
  const { row } = feature.ranked;
  const counted = feature.reading.counts !== null;
  const tie = tieText(feature);
  const pair = counted ? null : feature.reading.pair;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="min-w-0 flex-1 basis-48 space-y-1">
        <p className="inline-flex max-w-full flex-wrap items-center gap-2 text-sm text-text">
          <span className="min-w-0 break-words">{row.title}</span>
          <BacklogRowLink row={row} />
        </p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {feature.category && (
            <span
              className={cn("rounded-full border px-2 py-0.5", CATEGORY_TONE[feature.category])}
            >
              {KANO_CATEGORY_LABEL[feature.category]}
            </span>
          )}
          {tie && <span className="text-sub">{tie}</span>}
          {feature.picked ? (
            <span className="rounded-full border border-dashed border-border px-2 py-0.5 text-sub">
              Picked by hand
            </span>
          ) : (
            <span className="text-sub">{answersText(feature)}</span>
          )}
          {feature.coefficients ? (
            <span className="font-mono text-text">
              Better {coefText(feature.coefficients.better)} · Worse{" "}
              {coefText(feature.coefficients.worse)}
            </span>
          ) : (
            counted && <span className="text-sub">{coefficientsWait(feature)}</span>
          )}
        </div>
      </div>
      {/* Under the words on a phone: the drawing at the left, the buttons at the right. */}
      <div className="flex grow items-center gap-3 sm:grow-0">
        {feature.coefficients && hasCurve(feature.category) ? (
          <FeatureCurve
            better={feature.coefficients.better}
            worse={feature.coefficients.worse}
            category={feature.category}
          />
        ) : (
          pair && !feature.picked && <AnswerFaces pair={pair} />
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {feature.picked && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onEdit}
              aria-label={`Add answers for ${row.title}`}
            >
              Add answers
            </Button>
          )}
          <IconButton
            ref={editRef}
            label={`Edit ${row.title}`}
            icon={<Pencil className="h-4 w-4" />}
            className="text-sub hover:text-text"
            onClick={onEdit}
          />
          <IconButton
            label={`Delete ${row.title}`}
            icon={<Trash2 className="h-4 w-4" />}
            className="text-sub hover:text-danger"
            onClick={onRemove}
          />
        </span>
      </div>
    </div>
  );
}
