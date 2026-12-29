"use client";

import Link from "@/components/motion/transition-link";
import { ChevronDown, LayoutTemplate, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ToggleGroup, type ToggleOption } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InlineItemEditor, useInlineEdit } from "@/components/shared/inline-item-editor";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { sourceHref, sourceLabel } from "@/lib/handoffs/sources";
import type { HandoffLink } from "@/lib/handoffs/types";
import type {
  CharterCheckInResult,
  CharterConsentVote,
  CharterRule,
  CharterRuleCategory,
  CharterTemplateId,
} from "@/lib/stores/workspace-types";
import { findRosterMember, nameKey } from "@/lib/team/names";
import { templateName } from "@/lib/working-agreement/templates";
import {
  RULE_DESCRIPTION_MAX,
  RULE_TEXT_MAX,
  WA_ID,
  consentEntries,
  consentLine,
  consentOf,
  isCheckInMark,
  markOfResult,
  resultOfMark,
  type CheckInMark,
} from "@/lib/working-agreement/model";
import { seedFrom } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";
import { CATEGORIES, CATEGORY_CLASS, CATEGORY_LABEL } from "./catalog";
import { ConsentPanel } from "./consent-panel";
import { RoundMark, RuledLine, SignMark } from "./marks";

type Mark = "unset" | CharterCheckInResult;

const MARK_OPTIONS: ToggleOption<Mark>[] = [
  { value: "unset", label: "Not checked", description: "Not checked in this round" },
  { value: "working", label: "Working", description: "The team works this way in practice" },
  {
    value: "partly",
    label: "Partly",
    description: "Kept some of the time, or by some of the team (counts as half)",
  },
  { value: "not_working", label: "Not working", description: "It slips, or nobody follows it" },
];

/** How each card's "This round" choice is named; the save form finds the first by it. */
export const MARK_GROUP_PREFIX = "This round: ";

/** What the round in progress says about a rule so far. */
export const markOf = (r: Pick<CharterRule, "stillWorking">): Mark =>
  isCheckInMark(r.stillWorking) ? resultOfMark(r.stillWorking) : "unset";

type Slipping = Exclude<CharterCheckInResult, "working">;

/** The warning and its retro topic: not working, only partly, or a mix of the two. */
function slippingWords(run: readonly Slipping[]): { label: string; topic: string } {
  const [how, topic] = run.every((r) => r === "not_working")
    ? ["Not working", "isn't working"]
    : run.every((r) => r === "partly")
      ? ["Partly working", "is only partly working"]
      : ["Not fully working", "isn't fully working"];
  return {
    label:
      run.length >= 2
        ? `${how} in the last ${run.length} check-ins`
        : `${how} in the last check-in`,
    topic,
  };
}

export interface RuleCardProps {
  rule: CharterRule;
  roster: readonly { id: string; name: string }[];
  /** The page shows the example: nothing is sent or added to the team. */
  preview: boolean;
  /** What the latest rounds in a row found when it wasn't working, newest first (slippingRun). */
  slipping: readonly Slipping[];
  /** Where it was sent: the current retro's cards that point back at it. */
  sentTo: HandoffLink[];
  onText: (rule: CharterRule, text: string, description: string | undefined) => void;
  onCategory: (rule: CharterRule, category: CharterRuleCategory) => void;
  onMark: (rule: CharterRule, stillWorking: CheckInMark | undefined) => void;
  onVote: (rule: CharterRule, name: string, vote: CharterConsentVote | null, note?: string) => void;
  onDelete: (rule: CharterRule) => void;
  /** Opens the charter template that wrote the rule. */
  onEditTemplate?: (id: CharterTemplateId) => void;
}

/**
 * Where the rule came from: the charter template that wrote it (with Edit
 * in template), or the item it was sent from (a kickoff's rule), linked back.
 */
function RuleOrigin({
  rule,
  onEditTemplate,
}: {
  rule: CharterRule;
  onEditTemplate?: (id: CharterTemplateId) => void;
}) {
  const template = rule.template;
  const from = sourceLabel(rule.sourceRef);
  const href = sourceHref(rule.sourceRef);
  if (!template && !from) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sub sm:pl-9">
      {template && (
        <>
          {template.id === "ai-use" && (
            <Badge variant="outline" className="border-accent/40 text-xs text-accent">
              AI use
            </Badge>
          )}
          <span className="inline-flex items-center gap-1">
            <LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" />
            From the {templateName(template.id)} template
          </span>
          {onEditTemplate && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-auto md-fine:h-auto min-h-9 px-2 text-xs"
              aria-label={`Edit in template: ${templateName(template.id)}`}
              onClick={() => onEditTemplate(template.id)}
            >
              Edit in template
            </Button>
          )}
        </>
      )}
      {from &&
        (href ? (
          <Link href={href} className="text-accent underline-offset-2 hover:underline">
            {from}
          </Link>
        ) : (
          <span>{from}</span>
        ))}
    </div>
  );
}

/** As many answers as stand before the consent line; its words carry the rest. */
const SIGNS_MAX = 10;

/** Everybody's answer to a rule in the team's order, so a person has the same place in each. */
function answersInOrder(rule: CharterRule, roster: readonly { name: string }[]) {
  const entries = consentEntries(rule);
  const byKey = new Map(entries.map((e) => [nameKey(e.name), e.vote]));
  return [
    ...roster.map((m) => byKey.get(nameKey(m.name))),
    ...entries.filter((e) => !findRosterMember(roster, e.name)).map((e) => e.vote),
  ];
}

/**
 * One rule: its text and description (click to edit in place; an emptied
 * text reverts), its category, this round's check-in mark, everyone's
 * consent, and Delete (with Undo). A rule the last check-in found not
 * working, or only partly, can go to the retro as a topic.
 */
export function RuleCard({
  rule,
  roster,
  preview,
  slipping,
  sentTo,
  onText,
  onCategory,
  onMark,
  onVote,
  onDelete,
  onEditTemplate,
}: RuleCardProps) {
  const edit = useInlineEdit();
  const consent = consentOf(rule, roster);
  // Reworded and not yet answered again: the summary says why nobody has.
  const line =
    rule.earlierConsent && consent.answered === 0
      ? `${consentLine(consent)} · reworded since the last answers`
      : consentLine(consent);
  const slip = slipping.length > 0 ? slippingWords(slipping) : null;
  const answers = answersInOrder(rule, roster);

  return (
    <li className="group/rule space-y-2 pt-3">
      <div className="flex items-start gap-2">
        <RoundMark result={markOf(rule)} className="-mt-0.5 h-7 w-7" />
        <div className="min-w-0 flex-1">
          {edit.editing ? (
            <InlineItemEditor
              label="Edit rule"
              title={rule.text}
              titleLabel="Rule text"
              titleMaxLength={RULE_TEXT_MAX}
              withDescription
              description={rule.description}
              descriptionLabel="Rule description"
              descriptionMaxLength={RULE_DESCRIPTION_MAX}
              onDone={(next, { refocus }) => {
                edit.stop({ refocus });
                if (next) onText(rule, next.title, next.description);
              }}
            />
          ) : (
            <button
              ref={edit.triggerRef}
              type="button"
              onClick={edit.start}
              // Focus finds the card again by these after a delete or a move.
              data-rule-edit={rule.id}
              title="Click to edit"
              className="block w-full cursor-text break-words rounded-sm text-left text-sm text-text transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              <span className="font-medium">{rule.text}</span>
              {rule.description && (
                <span className="mt-0.5 block whitespace-pre-wrap text-xs text-sub">
                  {rule.description}
                </span>
              )}
              <span className="sr-only"> (edit)</span>
            </button>
          )}
        </div>
        <IconButton
          label={`Delete “${rule.text}”`}
          icon={<Trash2 className="h-4 w-4" />}
          className="h-9 w-9 shrink-0 text-sub hover:text-danger"
          onClick={() => onDelete(rule)}
        />
      </div>

      <RuleOrigin rule={rule} onEditTemplate={onEditTemplate} />

      <div className="flex flex-wrap items-center gap-2 @container sm:pl-9">
        <Select
          value={rule.category}
          onValueChange={(v) => onCategory(rule, v as CharterRuleCategory)}
        >
          <SelectTrigger
            data-rule-category={rule.id}
            aria-label={`Category of “${rule.text}”`}
            className="h-8 w-auto min-w-[9rem] gap-2 text-xs"
          >
            <SelectValue>
              <Badge variant="outline" className={cn("text-xs", CATEGORY_CLASS[rule.category])}>
                {CATEGORY_LABEL[rule.category]}
              </Badge>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {CATEGORIES.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ToggleGroup
          label={`${MARK_GROUP_PREFIX}“${rule.text}”`}
          size="sm"
          value={markOf(rule)}
          options={MARK_OPTIONS}
          // Two by two where the four would leave the last one alone on a line.
          className="grid w-full grid-cols-2 @[22rem]:inline-flex @[22rem]:w-auto"
          onValueChange={(m) => onMark(rule, m === "unset" ? undefined : markOfResult(m))}
        />
      </div>

      {slip && (
        <div className="flex flex-wrap items-center gap-2 text-xs sm:pl-9">
          <span className="flex items-center gap-1.5 font-medium text-warning">
            <RoundMark result={slipping[0]} className="h-5 w-5" />
            {slip.label}
          </span>
          <SendToMenu
            routes={["retro-topic"]}
            disabled={preview}
            item={{
              title: `Working agreement: “${rule.text}” ${slip.topic}`,
              tone: "concern",
              sourceRef: { tool: "working-agreement", id: rule.id, doc: WA_ID },
            }}
            sentTo={sentTo}
            // The link is read back from the retro card's sourceRef, so the
            // rule itself stores nothing.
            onLinksChange={() => undefined}
            itemLabels={{ "retro-topic": "Retro topic" }}
          />
        </div>
      )}

      <details className="group rounded-md border border-border bg-card sm:ml-9">
        <summary className="flex min-h-10 relative cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-2 pl-3 pr-9 text-xs [&::-webkit-details-marker]:hidden">
          {answers.length > 0 && answers.length <= SIGNS_MAX && (
            <span className="flex shrink-0 gap-1" aria-hidden="true">
              {answers.map((vote, i) => (
                <SignMark key={i} vote={vote} />
              ))}
            </span>
          )}
          <span
            className={cn(
              "min-w-0 flex-1 basis-40",
              consent.objections.length > 0
                ? "text-danger"
                : consent.full
                  ? "text-success"
                  : "text-sub"
            )}
          >
            <span className="font-medium text-text">Consent: </span>
            {line}
          </span>
          <ChevronDown
            className="absolute right-3 top-3 h-4 w-4 shrink-0 text-sub transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="border-t border-border px-3 py-2">
          <ConsentPanel
            rule={rule}
            roster={roster}
            offerAddToRoster={!preview}
            onVote={(name, vote, note) => onVote(rule, name, vote, note)}
          />
        </div>
      </details>
      <RuledLine
        quiet
        seed={seedFrom(rule.id)}
        className="pt-1 group-last/rule:invisible group-last/rule:h-0"
      />
    </li>
  );
}
