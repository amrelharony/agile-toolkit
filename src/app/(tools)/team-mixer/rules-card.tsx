"use client";

import { useId, useRef } from "react";
import { Scale, Trash2 } from "lucide-react";
import { focusAfterRemoval } from "@/app/(tools)/sprint-goal/focus";
import { InkCircle } from "@/components/ink/ink-circle";
import { Initials, PersonBadge, initialsOf } from "@/components/ink/person-badge";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, type ToggleOption } from "@/components/ui/toggle-group";
import { nib } from "@/lib/ink/draft";
import { RULE_APART, RULE_TOGETHER } from "@/lib/ink/drawings/options/team-mixer";
import { disc, ring } from "@/lib/ink/pen";
import { MIXER_LIMITS, nameKey, type RuleKind } from "@/lib/team-mixer/model";
import { EMPTY_RULE, validateRule, type RuleDraft } from "@/lib/team-mixer/ops";
import type { MixerPersonRow, MixerRule } from "@/lib/team-mixer/state";
import { ruleText } from "@/lib/team-mixer/weights";

const KINDS: ToggleOption<RuleKind>[] = [
  { value: "apart", label: "Keep apart", art: RULE_APART },
  { value: "together", label: "Keep together", art: RULE_TOGETHER },
];

export interface RulesCardProps {
  rules: readonly MixerRule[];
  people: readonly MixerPersonRow[];
  onAdd: (rule: RuleDraft) => void;
  onRemove: (rule: MixerRule) => void;
}

const WALL = "M6.4 1.6L17.4 1.2L17.8 28.4L6.2 28.8Z";
const WALL_LINES = nib(
  `${WALL}M6.4 8.4L17.6 8M6.4 15.2L17.6 14.8M6.4 22L17.8 21.6M12 1.6L12 8.2M9.4 8.4L9.4 15M14.8 8.2L14.8 15M12 15L12 21.8M9.4 22L9.4 28.6M14.8 21.8L14.8 28.4`,
  1.5,
  3
);
const ROPE = "M-2 14.4Q5 11.4 12 14.8Q19 18 26 14.6";
const ROPE_ENDS = nib("M10.4 18L7.2 27M13.6 18.2L17.2 26.6", 2.4, 5);
const ROPE_TWIST = nib(
  "M1.4 11.4L3.6 16M5.2 11L7.4 15.4M16.8 15L18.8 19.2M20.6 14.6L22.6 18.6",
  1.3,
  4
);
const KNOT = disc(12, 15, 4, 3.8);
const KNOT_LINE = nib(ring(12, 15, 4, 3.8, -2, 0.3), 1.8, 7);

/**
 * The two people of a rule: a wall between them, or a rope from one to the other.
 * Somebody who isn't in the mix is an empty ring. The sentence beside it says all that.
 */
function RulePicture({ rule, here }: { rule: MixerRule; here: ReadonlySet<string> }) {
  const person = (name: string) =>
    here.has(nameKey(name)) ? (
      <PersonBadge name={name} className="h-7 w-7" />
    ) : (
      <InkCircle tone="sub" className="h-7 w-7 font-medium text-sub">
        <Initials>{initialsOf(name)}</Initials>
      </InkCircle>
    );
  return (
    <span className="flex shrink-0 items-center" aria-hidden="true" data-rule={rule.kind}>
      {person(rule.a)}
      <svg viewBox="0 0 24 30" className="h-[30px] w-6 overflow-visible" focusable="false">
        {rule.kind === "apart" ? (
          <>
            <path className="ink-paint ink-fill-wood" d={WALL} />
            <path className="ink-fill-ink" d={WALL_LINES} />
          </>
        ) : (
          <>
            <path className="ink-fill-ink" d={ROPE_ENDS} />
            <path className="ink-rule ink-tone-ink" d={ROPE} strokeWidth={7.6} />
            <path className="ink-rule ink-tone-paper" d={ROPE} strokeWidth={4.6} />
            <path className="ink-fill-ink" d={ROPE_TWIST} />
            <path className="ink-paint ink-fill-paper" d={KNOT} />
            <path className="ink-paint ink-fill-warning" d={KNOT} />
            <path className="ink-fill-ink" d={KNOT_LINE} />
          </>
        )}
      </svg>
      {person(rule.b)}
    </span>
  );
}

const REMOVE_SELECTOR = 'button[aria-label^="Remove the rule"]';

/**
 * Keep-apart and keep-together rules, two people each, checked before they
 * save. A rule naming someone who isn't in the mix today waits, and says so.
 */
export function RulesCard({ rules, people, onAdd, onRemove }: RulesCardProps) {
  const listId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Focus stays with the rules: on the rule that took this one's place, the
  // one before it, or (none left) the first name of a new rule.
  const remove = (r: MixerRule, index: number) => {
    onRemove(r);
    focusAfterRemoval(listRef, REMOVE_SELECTOR, index, () =>
      cardRef.current?.querySelector<HTMLInputElement>('input[name="a"]')
    );
  };
  const here = new Set(people.map((p) => nameKey(p.name)));
  const form = useItemForm<RuleDraft, RuleDraft, "a" | "b">({
    initial: EMPTY_RULE,
    validate: (d) => validateRule(d, rules),
    onSave: (values) => onAdd(values),
  });

  return (
    <SectionCard title="Rules" icon={Scale}>
      <div ref={cardRef} className="space-y-4">
        <p className="text-sm text-sub">
          Keep apart people who shouldn&apos;t share a group, such as a manager and their report.
          Keep the rules few: each one makes the mix less random.
        </p>
        {rules.length > 0 && (
          <ul ref={listRef} className="space-y-2" aria-label="Rules">
            {rules.map((r, index) => {
              const missing = [r.a, r.b].filter((n) => !here.has(nameKey(n)));
              return (
                <li
                  key={r.id}
                  className="flex items-center gap-3 rounded-md border border-border bg-card px-3 py-1.5"
                >
                  <RulePicture rule={r} here={here} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm text-text">{ruleText(r)}</p>
                    {missing.length > 0 && (
                      <p className="text-xs text-sub">
                        {missing.join(" and ")} {missing.length === 1 ? "isn't" : "aren't"} in the
                        mix, so this rule waits.
                      </p>
                    )}
                  </div>
                  <IconButton
                    label={`Remove the rule: ${ruleText(r)}`}
                    icon={<Trash2 className="h-4 w-4" />}
                    onClick={() => remove(r, index)}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {rules.length < MIXER_LIMITS.rules ? (
          <ItemForm form={form} submitLabel="Add rule" className="space-y-3">
            <ToggleGroup
              label="Rule"
              options={KINDS}
              value={form.draft.kind}
              onValueChange={(kind) => form.update({ kind })}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="First person" error={form.errors.a}>
                {(props) => (
                  <Input
                    {...props}
                    name="a"
                    list={listId}
                    autoComplete="off"
                    maxLength={MIXER_LIMITS.name}
                    value={form.draft.a}
                    onChange={(e) => form.update({ a: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Second person" error={form.errors.b}>
                {(props) => (
                  <Input
                    {...props}
                    name="b"
                    list={listId}
                    autoComplete="off"
                    maxLength={MIXER_LIMITS.name}
                    value={form.draft.b}
                    onChange={(e) => form.update({ b: e.target.value })}
                  />
                )}
              </Field>
            </div>
            <datalist id={listId}>
              {people.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
          </ItemForm>
        ) : (
          <p className="text-sm text-sub">
            That&apos;s {MIXER_LIMITS.rules} rules, the most Team Mixer keeps. Remove one to add
            another.
          </p>
        )}
      </div>
    </SectionCard>
  );
}
