"use client";

/**
 * Personal maps: one person's branches, each a short list (up to 6 things,
 * 60 characters each). The list's branches show as empty cards until their
 * first item, when the branch is written to the person's row; a person can
 * add a branch of their own, rename one and remove one with Undo (up to 8).
 * Over the cards the map is drawn in ink, a branch in the paint of its card's
 * notes (decoration: the cards are the accessible view). Things in common
 * shows what people's maps share, worked out here with no AI.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { paintedIn } from "@/components/ink/heading-icon";
import { SectionItemsCard } from "@/components/sectioned/section-items-card";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { thingLine, thingsInCommon } from "@/lib/know-each-other/common";
import {
  KNOW_PART_HEADINGS,
  PERSONAL_MAPS_CREDIT,
  partInSentence,
} from "@/lib/know-each-other/credit";
import { newKnowHeadId } from "@/lib/know-each-other/ids";
import {
  headItems,
  withBranchLabel,
  withHeadItems,
  withoutBranch,
} from "@/lib/know-each-other/model";
import type { KnowSettings } from "@/lib/know-each-other/state";
import { lineKey } from "@/lib/sectioned/model";
import {
  KNOW_MAX,
  type KnowHead,
  type KnowProfile,
  type SectionItem,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { SELECT_CLASS } from "./fields";
import type { KnowPageHandle } from "./know-handle";
import { branchTone } from "./map-layout";
import { MapView } from "./map-view";
import { SharedBy } from "./pictures";
import { PromptsPanel } from "./prompts-panel";

const OWN_BRANCH = "A branch of their own.";

/** The branches a person's map shows: theirs, then the list's they haven't started, while there's room. */
export function shownBranches(
  p: KnowProfile,
  list: KnowSettings["mapBranches"]
): { head: KnowHead; prompt: string; written: boolean }[] {
  const heads = p.map?.heads ?? [];
  const prompts = new Map(list.map((b) => [b.id, b.text]));
  const out = heads.map((h) => ({
    head: h,
    prompt: prompts.get(h.id) ?? OWN_BRANCH,
    written: true,
  }));
  if (heads.length < KNOW_MAX.branches) {
    for (const b of list) {
      if (heads.some((h) => h.id === b.id)) continue;
      out.push({ head: { id: b.id, label: b.label }, prompt: b.text, written: false });
    }
  }
  return out;
}

export function MapsTab({
  profiles,
  settings,
  personId,
  onPersonChange,
  handle,
  onLog,
}: {
  profiles: readonly KnowProfile[];
  settings: KnowSettings;
  personId: string | null;
  onPersonChange: (profileId: string) => void;
  handle: KnowPageHandle;
  onLog: (action: string, payload: Record<string, unknown>) => void;
}) {
  const whoId = useId();
  const addId = useId();
  const person = profiles.find((p) => p.id === personId) ?? profiles[0] ?? null;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const things = useMemo(() => thingsInCommon(profiles), [profiles]);
  const sharing = Math.max(0, ...things.map((t) => t.people.length));

  const branches = person ? shownBranches(person, settings.mapBranches) : [];
  const heads = person?.map?.heads ?? [];
  const drawn = useMemo(
    () =>
      person
        ? shownBranches(person, settings.mapBranches).map(({ head }) => ({
            id: head.id,
            label: head.label,
            items: headItems(person, "map", head.id).map((i) => i.text),
          }))
        : [],
    [person, settings.mapBranches]
  );

  const addBranch = () => {
    if (!person) return;
    const label = draft.replace(/\s+/g, " ").trim();
    if (!label) {
      setProblem("Give the branch a name.");
      return;
    }
    if (branches.some((b) => lineKey(b.head.label) === lineKey(label))) {
      setProblem(`This map already has “${label}”.`);
      return;
    }
    if (heads.length >= KNOW_MAX.branches) {
      setProblem(`This map has ${KNOW_MAX.branches} branches. Remove one to start another.`);
      return;
    }
    const refused = handle.write(person.id, (cur, now) =>
      withHeadItems(
        cur,
        "map",
        { id: newKnowHeadId(), label: cutText(label, KNOW_MAX.promptLabel) },
        [],
        now
      )
    );
    if (refused) {
      setProblem(refused);
      return;
    }
    handle.saved(person.id, "map");
    setDraft("");
    setProblem(null);
  };

  const removeBranch = (p: KnowProfile, head: KnowHead) => {
    const before = handle.read(p.id);
    if (!before) return;
    const saved = { heads: before.map?.heads ?? [], items: before.map?.items ?? {} };
    undoable({
      id: `know-branch-${p.id}-${head.id}-${Date.now()}`,
      label: `Removed the branch “${head.label}”`,
      apply: () => {
        handle.write(p.id, (cur, now) => withoutBranch(cur, head.id, now));
      },
      revert: () => {
        handle.write(p.id, (cur, now) => {
          if ((cur.map?.heads ?? []).some((h) => h.id === head.id)) return null;
          const at = saved.heads.findIndex((h) => h.id === head.id);
          const heads = [...(cur.map?.heads ?? [])];
          heads.splice(Math.min(at, heads.length), 0, head);
          return {
            ...cur,
            map: {
              heads,
              items: { ...(cur.map?.items ?? {}), [head.id]: saved.items[head.id] ?? [] },
            },
            updatedAt: now,
          };
        });
      },
    });
    handle.saved(p.id, "map");
    setTimeout(() => addRef.current?.focus(), 0);
  };

  return (
    <div className="space-y-5">
      {profiles.length === 0 ? (
        <p className="text-sm text-sub">Add a person above, then fill in their map here.</p>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-1.5 sm:max-w-sm">
            <label htmlFor={whoId} className="text-sm text-text">
              Whose map
            </label>
            <select
              id={whoId}
              value={person?.id ?? ""}
              onChange={(e) => {
                setRenaming(null);
                onPersonChange(e.target.value);
              }}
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
              <h3 id={`${whoId}-heading`} className="break-words text-base font-semibold text-text">
                {person.name}&apos;s {partInSentence(KNOW_PART_HEADINGS.map)}
              </h3>
              <MapView name={person.name} branches={drawn} />
              {branches.map(({ head, prompt, written }) => (
                <div key={`${person.id}:${head.id}`} style={paintedIn(branchTone(head.id))}>
                  <SectionItemsCard<SectionItem>
                    def={{
                      id: head.id,
                      label: head.label,
                      prompt,
                      kind: "list",
                      max: KNOW_MAX.branchItems,
                      required: false,
                    }}
                    items={headItems(person, "map", head.id)}
                    itemMax={KNOW_MAX.mapItem}
                    onChange={(next) => {
                      const refused = handle.write(person.id, (cur, now) =>
                        withHeadItems(cur, "map", head, next, now)
                      );
                      if (refused) return refused;
                      handle.saved(person.id, "map");
                    }}
                    update={(fn) =>
                      handle.write(person.id, (cur, now) =>
                        withHeadItems(cur, "map", head, fn(headItems(cur, "map", head.id)), now)
                      ) ?? undefined
                    }
                    actions={
                      <span className="flex flex-wrap gap-1">
                        <IconButton
                          label={`Rename branch ${head.label}`}
                          icon={<Pencil className="h-4 w-4" />}
                          onClick={() => setRenaming(head.id)}
                        />
                        {written && (
                          <IconButton
                            label={`Remove branch ${head.label}`}
                            icon={<Trash2 className="h-4 w-4" />}
                            variant="danger-ghost"
                            onClick={() => removeBranch(person, head)}
                          />
                        )}
                      </span>
                    }
                  >
                    {renaming === head.id && (
                      <RenameBranch
                        head={head}
                        taken={branches
                          .filter((b) => b.head.id !== head.id)
                          .map((b) => b.head.label)}
                        onDone={(label) => {
                          if (label === null) {
                            setRenaming(null);
                            return null;
                          }
                          const refused = handle.write(person.id, (cur, now) =>
                            withBranchLabel(cur, head, label, now)
                          );
                          if (refused) return refused;
                          handle.saved(person.id, "map");
                          setRenaming(null);
                          return null;
                        }}
                      />
                    )}
                  </SectionItemsCard>
                </div>
              ))}
              <div className="space-y-1.5">
                <label htmlFor={addId} className="block text-sm text-text">
                  Add a branch
                </label>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    ref={addRef}
                    id={addId}
                    value={draft}
                    maxLength={KNOW_MAX.promptLabel}
                    placeholder="e.g. Music I love"
                    aria-describedby={problem ? `${addId}-problem` : undefined}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                      e.preventDefault();
                      addBranch();
                    }}
                    className="min-w-0 sm:flex-1"
                  />
                  <Button type="button" variant="toolkit" onClick={addBranch} className="shrink-0">
                    <Plus aria-hidden="true" />
                    Add branch
                  </Button>
                </div>
                {problem && (
                  <p id={`${addId}-problem`} role="alert" className="text-sm text-danger">
                    {problem}
                  </p>
                )}
              </div>
            </section>
          )}
        </>
      )}

      {profiles.length > 1 && (
        <SectionCard title="Things in common" icon={Sparkles} contentClassName="space-y-2">
          {things.length === 0 ? (
            <p className="text-sm text-sub">Nothing in common on the maps yet.</p>
          ) : (
            <ul className="space-y-3 sm:space-y-2">
              {things.map((t) => (
                <li
                  key={t.word}
                  className="flex min-w-0 flex-col gap-1 text-sm text-text sm:flex-row sm:items-center sm:gap-3"
                >
                  <SharedBy names={t.people.map((p) => p.name)} places={sharing} />
                  <span className="min-w-0 break-words">{thingLine(t)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      <SectionCreditLine credit={PERSONAL_MAPS_CREDIT} />

      <PromptsPanel part="map" list={settings.mapBranches} onLog={onLog} />
    </div>
  );
}

function RenameBranch({
  head,
  taken,
  onDone,
}: {
  head: KnowHead;
  taken: readonly string[];
  /** The new name, or null to cancel; returns why it can't be saved, or null. */
  onDone: (label: string | null) => string | null;
}) {
  const id = useId();
  const [value, setValue] = useState(head.label);
  const [problem, setProblem] = useState<string | null>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  // Opened from the branch's Rename: start in its name.
  useEffect(() => {
    fieldRef.current?.focus();
  }, []);
  const save = () => {
    const label = value.replace(/\s+/g, " ").trim();
    if (!label) {
      setProblem("Give the branch a name.");
      return;
    }
    if (taken.some((t) => lineKey(t) === lineKey(label))) {
      setProblem(`This map already has “${label}”.`);
      return;
    }
    setProblem(onDone(label));
  };
  return (
    <div className="space-y-1.5 border-t border-border pt-3">
      <label htmlFor={id} className="block text-sm text-text">
        New name for {head.label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          id={id}
          value={value}
          maxLength={KNOW_MAX.promptLabel}
          aria-describedby={problem ? `${id}-problem` : undefined}
          ref={fieldRef}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onDone(null);
            }
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            save();
          }}
          className="min-w-0 sm:flex-1"
        />
        <div className="flex gap-2">
          <Button type="button" variant="toolkit" size="sm" onClick={save}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => onDone(null)}>
            Cancel
          </Button>
        </div>
      </div>
      {problem && (
        <p id={`${id}-problem`} role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
