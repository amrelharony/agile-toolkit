"use client";

/**
 * The People panel, above the tabs: who has entries here, what each has
 * filled in (facts as a count only, never their text), Add a person (from
 * the Team page or typed), Remove with Undo, the entries of people who left
 * the team, and Remove everyone. The kept line says where it's all saved,
 * for a visitor and for the signed-in owner, once that's known.
 */

import { useId, useState, type ReactNode, type RefObject } from "react";
import { MoreHorizontal, Trash2, UserPlus, Users } from "lucide-react";
import { PersonBadge } from "@/components/ink/person-badge";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { PersonPicker } from "@/components/team/person-picker";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  controlName,
  isOnTeam,
  peopleWhoLeft,
  profileLine,
  validatePerson,
  type PersonDraft,
  type PersonValues,
} from "@/lib/know-each-other/model";
import type { KnowPromptLine } from "@/lib/know-each-other/prompts";
import { KNOW_ADD_HINT } from "@/lib/site/know-disclosure";
import type { KnowProfile, TeamMember } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { unitAfter } from "@/lib/utils/unit-after";
import { shortDay } from "./fields";
import { PartMarks } from "./pictures";

/** Why a person can't be removed while a game on everyone's phones holds them. */
export const END_GAME_FIRST = "End the game first.";

export interface PeoplePanelProps {
  profiles: readonly KnowProfile[];
  roster: readonly TeamMember[];
  manualPrompts: readonly KnowPromptLine[];
  /** Where it's all saved (W1): null until the owner check has settled. */
  keptLine: string | null;
  /** The people a game on everyone's phones holds (empty when none is live). */
  inGame: ReadonlySet<string>;
  /** A game on everyone's phones is open. */
  gameLive: boolean;
  onAdd: (values: PersonValues) => void;
  onRemove: (p: KnowProfile) => void;
  onRemoveEveryone: () => void;
  /**
   * What else Remove everyone stops, said in its dialog (a Johari round in
   * progress: its picks go too); null when nothing.
   */
  removeEveryoneAlso?: string | null;
  onOpen: (p: KnowProfile, tab: "manuals" | "maps") => void;
  /** Wraps the Add a person field, so focus can come back to it. */
  addRef: RefObject<HTMLDivElement>;
  /** The fill-in link and Paste replies, under the add form. */
  children?: ReactNode;
}

/** The Add a person field, for focus after a remove or Remove everyone. */
export const addField = (ref: RefObject<HTMLDivElement>) =>
  ref.current?.querySelector<HTMLInputElement>("input") ?? null;

export function PeoplePanel({
  profiles,
  roster,
  manualPrompts,
  keptLine,
  inGame,
  gameLive,
  onAdd,
  onRemove,
  onRemoveEveryone,
  removeEveryoneAlso = null,
  onOpen,
  addRef,
  children,
}: PeoplePanelProps) {
  const [confirming, setConfirming] = useState(false);
  /** Ties a held row's greyed "Remove their entries" to its reason. */
  const whyId = useId();
  const form = useItemForm<PersonDraft, PersonValues, "name">({
    initial: { name: "" },
    validate: (d) => validatePerson(d, profiles, roster),
    onSave: (values) => onAdd(values),
  });
  const left = new Set(peopleWhoLeft(profiles, roster).map((p) => p.id));
  const everyone = profiles.length;

  return (
    <SectionCard title="People" icon={Users} contentClassName="space-y-4">
      {keptLine && <p className="text-sm text-sub">{keptLine}</p>}
      <div ref={addRef}>
        <ItemForm form={form} submitLabel="Add person" submitIcon={<UserPlus aria-hidden="true" />}>
          <PersonPicker
            label="Add a person"
            value={form.draft.name}
            onChange={(name) => form.update({ name })}
            error={form.errors.name}
            hint={KNOW_ADD_HINT}
            placeholder="e.g. Maya"
            offerAddToRoster={false}
            hideExamples
          />
        </ItemForm>
      </div>
      {children}
      {profiles.length > 0 && (
        <ul aria-label="People with entries" className="space-y-2">
          {profiles.map((p, index) => {
            const example = isExampleId(p.id);
            const held = inGame.has(p.id);
            const gone = left.has(p.id);
            // Controls name an example row "Maya (example)", so a real Maya
            // beside her never shares a button's name.
            const who = controlName(p);
            const tag = example ? " (example)" : "";
            const facts = [
              isOnTeam(p, roster) ? "On the team" : "Not on the team list",
              gone ? "No longer on the Team page" : "",
              p.repliedAt ? `Sent by them on ${shortDay(p.repliedAt)}` : "",
            ].filter(Boolean);
            return (
              <li
                key={p.id}
                data-person={p.id}
                className="flex items-start gap-2 rounded-md border border-border bg-surface p-2.5 @container"
              >
                <PersonBadge
                  name={p.name}
                  className="mt-0.5 h-9 w-9 sm:mr-1 sm:h-10 sm:w-10 sm:text-sm"
                />
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1 basis-36 space-y-0.5 sm:basis-48">
                    <p className="break-words text-sm font-medium text-text">
                      {p.name}
                      {example && <span className="font-normal text-sub"> (example)</span>}
                    </p>
                    <p className="text-xs text-sub">{facts.join(" · ")}</p>
                    <p className="break-words text-xs text-sub">{profileLine(p, manualPrompts)}</p>
                  </div>
                  <PartMarks person={p} prompts={manualPrompts} className="hidden @lg:flex" />
                  {gone && (
                    <div className="flex min-w-0 flex-wrap items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-touch-coarse"
                        disabled={held}
                        aria-label={`Remove their entries: ${who}`}
                        aria-describedby={held ? `${whyId}-${index}` : undefined}
                        onClick={() => onRemove(p)}
                      >
                        Remove their entries
                      </Button>
                      {/* Never greyed out without saying why. */}
                      {held && (
                        <span id={`${whyId}-${index}`} className="min-w-0 text-xs text-sub">
                          {END_GAME_FIRST}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      data-person-options={p.id}
                      aria-label={`Options for ${who}`}
                      className="min-touch-coarse h-8 w-8 shrink-0 p-0 @lg:self-center"
                    >
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  {/* A name with no spaces breaks, rather than run past the menu's edge. */}
                  <DropdownMenuContent align="end" className="[overflow-wrap:anywhere]">
                    <DropdownMenuLabel className="text-xs font-medium text-sub">
                      {who}
                    </DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => onOpen(p, "manuals")}>
                      Open {p.name}&apos;s manual{tag}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onOpen(p, "maps")}>
                      Open {p.name}&apos;s map{tag}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={held}
                      onSelect={() => onRemove(p)}
                      className="text-danger"
                    >
                      <Trash2 aria-hidden="true" />
                      Remove {p.name}&apos;s entries{tag}
                    </DropdownMenuItem>
                    {held && <p className="px-2 pb-1.5 text-xs text-sub">{END_GAME_FIRST}</p>}
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      )}
      {everyone > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={gameLive}
            aria-describedby={gameLive ? "know-remove-everyone-why" : undefined}
            onClick={() => setConfirming(true)}
          >
            <Trash2 aria-hidden="true" />
            Remove everyone
          </Button>
          {gameLive && (
            <span id="know-remove-everyone-why" className="min-w-0 text-xs text-sub">
              {END_GAME_FIRST}
            </span>
          )}
          <AlertDialog
            open={confirming}
            onOpenChange={setConfirming}
            title="Remove everyone's entries?"
            description={[
              `Everything saved here about ${everyone} ${unitAfter(everyone, "people")} goes: manuals, maps, game facts and Johari words. Share links you already sent can't be called back. Undo brings it back for a few seconds.`,
              removeEveryoneAlso,
            ]
              .filter(Boolean)
              .join(" ")}
            confirmLabel="Remove everyone"
            destructive
            onConfirm={onRemoveEveryone}
            returnFocus={() => addField(addRef)}
          />
        </div>
      )}
    </SectionCard>
  );
}
