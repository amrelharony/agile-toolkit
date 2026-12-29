"use client";

/**
 * User manuals: one person's answers, one card per prompt in the list
 * (answers to prompts that have left the list still show, under their own
 * label), each answer with Send to… (a Working Agreement rule); everyone's
 * answers to one prompt side by side, with the words two or more people
 * use; the teammates with no entries yet; and the prompt list itself.
 */

import { useId, useMemo, useState } from "react";
import { BookUser, UserPlus } from "lucide-react";
import { PersonBadge } from "@/components/ink/person-badge";
import { SectionItemsCard } from "@/components/sectioned/section-items-card";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { manualArt } from "@/lib/ink/drawings/options/know-each-other";
import { commonWords } from "@/lib/know-each-other/common";
import { KNOW_PART_HEADINGS, partInSentence } from "@/lib/know-each-other/credit";
import {
  headItems,
  listedNames,
  notStarted,
  withHeadItems,
  withItemLinks,
} from "@/lib/know-each-other/model";
import type { KnowSettings } from "@/lib/know-each-other/state";
import {
  KNOW_MAX,
  type KnowHead,
  type KnowProfile,
  type SectionItem,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { AnswerSend } from "./answer-send";
import { SELECT_CLASS } from "./fields";
import type { KnowPageHandle } from "./know-handle";
import { Said, SharedBy } from "./pictures";
import { PromptsPanel } from "./prompts-panel";

const EARLIER_PROMPT = "A prompt that's no longer in the list. The answer stays with this person.";

export function ManualsTab({
  profiles,
  roster,
  settings,
  personId,
  onPersonChange,
  handle,
  onAddMember,
  onLog,
}: {
  profiles: readonly KnowProfile[];
  roster: readonly TeamMember[];
  settings: KnowSettings;
  personId: string | null;
  onPersonChange: (profileId: string) => void;
  handle: KnowPageHandle;
  /** Add someone from "Not yet in": why they couldn't be, or null once added. */
  onAddMember: (m: TeamMember) => string | null;
  onLog: (action: string, payload: Record<string, unknown>) => void;
}) {
  const whoId = useId();
  const compareId = useId();
  const [addProblem, setAddProblem] = useState<string | null>(null);
  const prompts = settings.manualPrompts;
  const person = profiles.find((p) => p.id === personId) ?? profiles[0] ?? null;
  const [compare, setCompare] = useState<string>("");
  const compareHead = prompts.find((q) => q.id === compare) ?? prompts[0] ?? null;
  const waiting = notStarted(profiles, roster);

  const answers = useMemo(() => {
    if (!compareHead) return [];
    // An example row beside a real one of the same name reads "Maya (example)".
    const names = listedNames(profiles);
    return profiles.flatMap((p) => {
      const text = headItems(p, "manual", compareHead.id)[0]?.text.trim() ?? "";
      return text ? [{ id: p.id, name: names.get(p.id) ?? p.name, text }] : [];
    });
  }, [profiles, compareHead]);
  const common = useMemo(() => commonWords(answers), [answers]);

  const card = (
    p: KnowProfile,
    head: KnowHead,
    prompt: string,
    example: "first" | "rest" | null
  ) => (
    <SectionItemsCard<SectionItem>
      key={`${p.id}:${head.id}`}
      def={{ id: head.id, label: head.label, prompt, kind: "long", max: 1, required: false }}
      art={manualArt(head.id)}
      items={headItems(p, "manual", head.id)}
      itemMax={KNOW_MAX.answer}
      onChange={(next) => {
        const refused = handle.write(p.id, (cur, now) =>
          withHeadItems(cur, "manual", head, next, now)
        );
        if (refused) return refused;
        handle.saved(p.id, "manual");
      }}
      update={(fn) =>
        handle.write(p.id, (cur, now) =>
          withHeadItems(cur, "manual", head, fn(headItems(cur, "manual", head.id)), now)
        ) ?? undefined
      }
      renderActions={(item) =>
        item.text.trim() ? (
          <AnswerSend
            profileId={p.id}
            head={head}
            item={item}
            example={example}
            getLinks={() =>
              headItems(handle.read(p.id) ?? p, "manual", head.id).find((i) => i.id === item.id)
                ?.sentTo
            }
            onLinksChange={(update) => {
              handle.write(p.id, (cur) => withItemLinks(cur, "manual", head.id, item.id, update));
            }}
          />
        ) : null
      }
    />
  );

  /** For an example person: the reason shows on their first answer only, the rest just go grey. */
  const firstAnswered = (p: KnowProfile, heads: readonly KnowHead[]) =>
    heads.find((h) => headItems(p, "manual", h.id)[0]?.text.trim())?.id ?? null;

  const earlier = person
    ? (person.manual?.heads ?? []).filter(
        (h) =>
          !prompts.some((q) => q.id === h.id) &&
          Boolean(headItems(person, "manual", h.id)[0]?.text.trim())
      )
    : [];
  const shownHeads: KnowHead[] = person
    ? [...prompts.map((q) => ({ id: q.id, label: q.label })), ...earlier]
    : [];
  const exampleFirst = person && isExampleId(person.id) ? firstAnswered(person, shownHeads) : null;
  const exampleFor = (head: KnowHead): "first" | "rest" | null =>
    person && isExampleId(person.id) ? (head.id === exampleFirst ? "first" : "rest") : null;

  return (
    <div className="space-y-5">
      {profiles.length === 0 ? (
        <p className="text-sm text-sub">Add a person above, then answer their prompts here.</p>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-1.5 sm:max-w-sm">
            <label htmlFor={whoId} className="text-sm text-text">
              Whose manual
            </label>
            <select
              id={whoId}
              value={person?.id ?? ""}
              onChange={(e) => onPersonChange(e.target.value)}
              className={SELECT_CLASS}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id} dir="auto">
                  {p.name}
                  {isExampleId(p.id) ? " (example)" : ""}
                </option>
              ))}
            </select>
          </div>
          {person && (
            <section aria-labelledby={`${whoId}-heading`} className="min-w-0 space-y-3">
              <div className="flex min-w-0 items-center gap-3">
                <PersonBadge name={person.name} className="h-11 w-11 text-sm" />
                <h3
                  id={`${whoId}-heading`}
                  className="min-w-0 break-words text-base font-semibold text-text"
                >
                  {person.name}&apos;s {partInSentence(KNOW_PART_HEADINGS.manual)}
                </h3>
              </div>
              {prompts.length === 0 && earlier.length === 0 && (
                <p className="text-sm text-sub">The prompt list is empty. Add prompts below.</p>
              )}
              {prompts.map((q) =>
                card(
                  person,
                  { id: q.id, label: q.label },
                  q.text,
                  exampleFor({ id: q.id, label: q.label })
                )
              )}
              {earlier.length > 0 && (
                <>
                  <h4 className="pt-2 text-sm font-semibold text-text">From earlier prompts</h4>
                  {earlier.map((h) => card(person, h, EARLIER_PROMPT, exampleFor(h)))}
                </>
              )}
            </section>
          )}
        </>
      )}

      {profiles.length > 0 && compareHead && (
        <SectionCard title="Side by side" icon={BookUser} contentClassName="space-y-3">
          <div className="flex min-w-0 flex-col gap-1.5 sm:max-w-sm">
            <label htmlFor={compareId} className="text-sm text-text">
              Prompt to compare
            </label>
            <select
              id={compareId}
              value={compareHead.id}
              onChange={(e) => setCompare(e.target.value)}
              className={SELECT_CLASS}
            >
              {prompts.map((q) => (
                <option key={q.id} value={q.id} dir="auto">
                  {q.label}
                </option>
              ))}
            </select>
          </div>
          {answers.length === 0 ? (
            <p className="text-sm text-sub">Nobody has answered this one yet.</p>
          ) : (
            <>
              <table className="hidden w-full table-fixed text-left text-sm md:table">
                <caption className="sr-only">
                  Everyone&apos;s answers to {compareHead.label}
                </caption>
                <thead>
                  <tr className="border-b border-border text-xs text-sub">
                    <th scope="col" className="w-52 py-1.5 pr-3 font-medium">
                      Person
                    </th>
                    <th scope="col" className="py-1.5 font-medium">
                      Answer
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {answers.map((a) => (
                    <tr key={a.id} className="align-top">
                      <th scope="row" className="min-w-0 py-2 pr-5 font-medium text-text">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <PersonBadge name={a.name} className="h-10 w-10 text-sm" />
                          <span className="min-w-0 break-words">{a.name}</span>
                        </span>
                      </th>
                      <td className="min-w-0 py-2 text-text">
                        <Said className="w-fit max-w-full whitespace-pre-wrap break-words">
                          {a.text}
                        </Said>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul
                aria-label={`Everyone's answers to ${compareHead.label}`}
                className="space-y-4 md:hidden"
              >
                {answers.map((a) => (
                  <li key={a.id} className="flex min-w-0 items-start gap-4">
                    <PersonBadge name={a.name} className="mt-6 h-10 w-10 text-sm" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="break-words text-sm font-medium text-text">{a.name}</p>
                      <Said className="w-fit max-w-full">
                        <p className="whitespace-pre-wrap break-words text-sm text-text">
                          {a.text}
                        </p>
                      </Said>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-text">Common words</h3>
            {common.length === 0 ? (
              <p className="text-sm text-sub">No common words yet.</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {common.map((w) => (
                  <li
                    key={w.word}
                    className="flex min-w-0 items-center gap-2 rounded-xl border border-border px-2.5 py-1 text-xs text-text"
                  >
                    <SharedBy names={w.people} small />
                    <span className="min-w-0 break-words">
                      {w.word}: {w.people.join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SectionCard>
      )}

      {waiting.length > 0 && (
        <SectionCard title="Not yet in" icon={UserPlus} contentClassName="space-y-2">
          <p className="text-sm text-sub">People on the Team page with no entries here yet.</p>
          <ul className="flex flex-wrap gap-2">
            {waiting.map((m) => (
              <li key={m.id} className="min-w-0 max-w-full">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Add ${m.name}`}
                  onClick={() => setAddProblem(onAddMember(m))}
                  className="h-auto max-w-full whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] md-fine:h-auto"
                >
                  <UserPlus aria-hidden="true" />
                  {m.name}
                </Button>
              </li>
            ))}
          </ul>
          {/* Why the last Add didn't go (the list is full, a hidden character
              in the Team page's spelling): on screen, not only announced. */}
          {addProblem && (
            <p role="alert" className="text-sm text-danger">
              {addProblem}
            </p>
          )}
        </SectionCard>
      )}

      <PromptsPanel part="manual" list={prompts} onLog={onLog} />
    </div>
  );
}
