"use client";

/**
 * "Paste replies": the reply codes people send back from their fill-in
 * page, matched to a person here (or a new one) and brought in with Undo;
 * and `/know-each-other#reply=…`, offered the same way. The page loads it
 * with next/dynamic in the People panel, mounted whenever the page is.
 *
 * Each reply shows its name, what it holds as counts only (never what
 * anyone wrote: a fact's text never renders here), whether a code of it is
 * still missing (a code brought in earlier on this visit isn't, and the row
 * says so), and who it matches: a person here by name, else someone
 * on the Team page, else a new person. "Use this reply for Maya" replaces
 * only the parts the reply holds, with an Undo of its own; "Add Maya" adds
 * them as the add form does. Nothing goes in until one is pressed. Two
 * replies from one name (a new one made after a change) are numbered in
 * their rows and buttons, under a line asking for the one made last.
 *
 * A reply link's fragment is taken out of the address as soon as it's read
 * (history.replaceState), readable or not, so a refresh or a shared address
 * never brings it back. History holds counts and whether a reply replaced
 * entries, never a name or text.
 */

import { useEffect, useId, useRef, useState } from "react";
import { ClipboardPaste, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import { KNOW_PART_HEADINGS, partInSentence } from "@/lib/know-each-other/credit";
import { newKnowHeadId, newKnowItemId, newKnowProfileId } from "@/lib/know-each-other/ids";
import { KNOW_GONE, KNOW_TOO_BIG, fitsKnowRow, readKnowProfile } from "@/lib/know-each-other/model";
import {
  KNOW_REPLIES_MAX,
  missingCodes,
  readPastedReplies,
  type KnowReply,
  type KnowReplyGroup,
} from "@/lib/know-each-other/pack";
import {
  matchReply,
  profileFromReply,
  replyCounts,
  replyCountsLine,
  replyParts,
  withReply,
  withoutReply,
  type ReplyIds,
} from "@/lib/know-each-other/replies";
import type { KnowSettings } from "@/lib/know-each-other/state";
import { wordSet } from "@/lib/know-each-other/words";
import type { KnowPart, KnowProfile, TeamMember } from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { undoable } from "@/lib/utils/undoable";
import type { KnowPageHandle } from "./know-handle";

export interface ReplyImportProps {
  /** Everyone here, read clean. */
  profiles: readonly KnowProfile[];
  roster: readonly TeamMember[];
  settings: KnowSettings;
  handle: KnowPageHandle;
  /**
   * A reply added a new person: their row, for the page to check as the add
   * form does, write with the Team page's spelling and member id (when the
   * name is on it; never the row's own), announce ("Added Maya.") and show
   * (unless a Johari round is running). Returns why it couldn't, or null.
   */
  onAdd: (profile: KnowProfile) => string | null;
}

/** What a reply link that can't be read says. */
export const REPLY_LINK_BROKEN =
  "This link doesn't hold a complete reply. Ask them to send the code itself.";

const IDS: ReplyIds = { head: newKnowHeadId, item: newKnowItemId };

/** The address without its #reply= fragment. */
function clearReplyHash() {
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}`
  );
}

/** A part as a sentence names it: "user manual", "own words in “With other people”". */
function partName(part: KnowPart, reply: KnowReply): string {
  switch (part) {
    case "manual":
      return partInSentence(KNOW_PART_HEADINGS.manual);
    case "map":
      return partInSentence(KNOW_PART_HEADINGS.map);
    case "facts":
      return partInSentence(KNOW_PART_HEADINGS.facts);
    case "words":
      return `own words in “${wordSet(reply.words?.setId).name}”`;
  }
}

const listed = (items: readonly string[]) =>
  items.length <= 1
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** "1 code of this reply is missing." / "2 codes of this reply are missing." */
export function missingLine(n: number): string {
  return n === 1 ? "1 code of this reply is missing." : `${n} codes of this reply are missing.`;
}

/** A reply's place among the listed replies with one name: "reply 2 of 3". */
interface ReplyNth {
  n: number;
  of: number;
}

/**
 * Where each listed reply sits among those with its name (case and spaces
 * ignored), by reply id, for names with more than one; and one line for
 * each such name: "Maya sent 2 replies: use the one they made last."
 */
export function repeatedNames(groups: readonly KnowReplyGroup[]): {
  nth: Map<string, ReplyNth>;
  lines: string[];
} {
  const byName = new Map<string, KnowReplyGroup[]>();
  for (const g of groups) {
    const key = nameKey(g.reply.name);
    byName.set(key, [...(byName.get(key) ?? []), g]);
  }
  const nth = new Map<string, ReplyNth>();
  const lines: string[] = [];
  for (const same of Array.from(byName.values())) {
    if (same.length < 2) continue;
    same.forEach((g, i) => nth.set(g.id, { n: i + 1, of: same.length }));
    lines.push(`${same[0].reply.name} sent ${same.length} replies: use the one they made last.`);
  }
  return { nth, lines };
}

/** "1 code of this reply was brought in earlier." / "2 codes of this reply were …" */
export function earlierLine(n: number): string {
  return n === 1
    ? "1 code of this reply was brought in earlier."
    : `${n} codes of this reply were brought in earlier.`;
}

export function ReplyImport({ profiles, roster, settings, handle, onAdd }: ReplyImportProps) {
  const listLabelId = useId();
  const [open, setOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [groups, setGroups] = useState<KnowReplyGroup[]>([]);
  const groupsRef = useRef<KnowReplyGroup[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  /** Why a reply couldn't go in, by reply id. */
  const [refused, setRefused] = useState<Record<string, string>>({});
  /**
   * The codes brought in on this visit, by reply id, so a split reply's
   * code pasted after another was used isn't told that one is missing.
   * Undo of a use takes its codes back out.
   */
  const [usedCodes, setUsedCodes] = useState<Record<string, readonly string[]>>({});
  const markUsed = (g: KnowReplyGroup, used: boolean) =>
    setUsedCodes((all) => {
      const codes = new Set(all[g.id] ?? []);
      for (const c of g.codes) {
        if (used) codes.add(c);
        else codes.delete(c);
      }
      const next = { ...all };
      if (codes.size > 0) next[g.id] = Array.from(codes);
      else delete next[g.id];
      return next;
    });
  /** Makes each Undo toast's id its own, even for two codes of one reply. */
  const undoSeq = useRef(0);
  /** Each undone reply's `repliedAt` stamp, with the stamp it put back. */
  const undoneStamps = useRef(new Map<string, string | undefined>());
  /** The stamp to put back: never one of a reply already undone. */
  const stampBefore = (stamp: string | undefined) => {
    let at = stamp;
    for (let i = 0; at !== undefined && undoneStamps.current.has(at) && i < 100; i++) {
      at = undoneStamps.current.get(at);
    }
    return at;
  };
  const toggleRef = useRef<HTMLButtonElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const listLabelRef = useRef<HTMLParagraphElement>(null);
  /** Where focus goes once the list has re-rendered. */
  const focusNext = useRef<{ to: "list" } | { to: "reply"; id: string } | { to: "paste" } | null>(
    null
  );

  const show = (next: KnowReplyGroup[]) => {
    groupsRef.current = next;
    setGroups(next);
  };

  /** Read pasted text, or a reply link's fragment, into the replies shown. */
  const bringIn = (text: string, from: "paste" | "link") => {
    const r = readPastedReplies(text, groupsRef.current);
    const notes: string[] = [];
    if (r.tooMuch) notes.push("That's too much to read at once: paste fewer replies.");
    else if (r.found === 0 || (from === "link" && r.unreadable > 0)) {
      notes.push(
        from === "link" ? REPLY_LINK_BROKEN : "No reply code there. A reply code starts with KE1."
      );
    } else if (r.unreadable > 0) {
      notes.push(
        r.unreadable === 1
          ? "1 code couldn't be read. Ask for it again, copied in full."
          : `${r.unreadable} codes couldn't be read. Ask for them again, copied in full.`
      );
    }
    if (r.overflow > 0) {
      notes.push(
        `Up to ${KNOW_REPLIES_MAX} replies at a time: bring these in, then paste the rest.`
      );
    }
    setProblems(notes);
    show(r.groups);
    if (r.groups.length > 0 && r.found > r.unreadable) focusNext.current = { to: "list" };
  };

  // A reply link opened on this page (/know-each-other#reply=KE1.…): read,
  // then taken out of the address at once, readable or not.
  useEffect(() => {
    const take = () => {
      const hash = window.location.hash;
      if (!hash.startsWith("#reply=")) return;
      clearReplyHash();
      bringIn(hash, "link");
    };
    take();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
    // bringIn reads the replies through a ref, so it never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    focusNext.current = null;
    if (want.to === "list") listLabelRef.current?.focus();
    else if (want.to === "reply") {
      // Reply ids are 8 of [A-Za-z0-9_-] (readReplyCode), safe in a selector.
      document.querySelector<HTMLElement>(`[data-reply-use="${want.id}"]`)?.focus();
    } else (pasteRef.current ?? toggleRef.current)?.focus();
  });

  const read = () => {
    if (!pasted.trim()) {
      setProblems(["Paste a reply code first. It starts with KE1."]);
      pasteRef.current?.focus();
      return;
    }
    bringIn(pasted, "paste");
    setPasted("");
  };

  /** Take a reply off the list, focus moving to the next one, or the paste box when none is left. */
  const done = (g: KnowReplyGroup) => {
    const at = groupsRef.current.findIndex((x) => x.id === g.id);
    const rest = groupsRef.current.filter((x) => x.id !== g.id);
    const next = rest[at] ?? rest[at - 1] ?? null;
    focusNext.current = next ? { to: "reply", id: next.id } : { to: "paste" };
    setRefused((r) => Object.fromEntries(Object.entries(r).filter(([id]) => id !== g.id)));
    show(rest);
  };

  const refuse = (g: KnowReplyGroup, why: string) => setRefused((r) => ({ ...r, [g.id]: why }));

  const use = (g: KnowReplyGroup) => {
    const match = matchReply(g.reply, profiles, roster);
    const counts = replyCounts(g.reply);
    const now = new Date().toISOString();
    if (match.kind === "profile") {
      const id = match.profile.id;
      const before = handle.read(id);
      if (!before) return refuse(g, KNOW_GONE);
      const next = readKnowProfile(withReply(before, g.reply, settings, now, IDS));
      if (!next) return refuse(g, KNOW_GONE);
      if (!fitsKnowRow(next)) return refuse(g, KNOW_TOO_BIG);
      undoable({
        id: `know-reply-${g.id}-${Date.now()}-${++undoSeq.current}`,
        label: `Used ${before.name}'s reply`,
        apply: () => {
          handle.write(id, () => next);
          markUsed(g, true);
        },
        // Only what this reply put in goes back, onto the row as it is then:
        // another reply's parts and later edits stay.
        revert: () => {
          const was = stampBefore(before.repliedAt);
          undoneStamps.current.set(now, was);
          handle.write(id, (cur, at) =>
            withoutReply(cur, { ...before, repliedAt: was }, g.reply, now, at)
          );
          markUsed(g, false);
        },
      });
      handle.log(id, KNOW_EACH_OTHER_ACTIONS.REPLY_IMPORTED, { ...counts, replaced: true });
    } else {
      const row = profileFromReply(g.reply, newKnowProfileId(), settings, now, IDS);
      const why = onAdd(row);
      if (why) return refuse(g, why);
      markUsed(g, true);
      handle.log(row.id, KNOW_EACH_OTHER_ACTIONS.REPLY_IMPORTED, { ...counts, replaced: false });
    }
    done(g);
  };

  // Two replies from one person (a new one made after a change) are numbered.
  const repeated = repeatedNames(groups);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          ref={toggleRef}
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5 pointer-coarse:min-h-11"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <ClipboardPaste aria-hidden="true" />
          Paste replies
        </Button>
        <span className="min-w-0 text-xs text-sub">
          The codes people send back from their fill-in page.
        </span>
      </div>

      {open && (
        <div className="flex min-w-0 flex-col gap-2">
          <Field
            label="Reply codes"
            hint="A code, or the link it came in. Several at once is fine."
          >
            {(props) => (
              <Textarea
                {...props}
                ref={pasteRef}
                rows={2}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder="e.g. KE1.…"
                className="font-data"
              />
            )}
          </Field>
          <Button type="button" variant="toolkit" size="sm" className="self-start" onClick={read}>
            Read replies
          </Button>
        </div>
      )}

      {problems.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-danger" role="alert">
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}

      {groups.length > 0 && (
        <div className="flex min-w-0 flex-col gap-2">
          <p
            id={listLabelId}
            ref={listLabelRef}
            tabIndex={-1}
            className="flex items-center gap-2 text-sm font-medium text-text focus:outline-none"
          >
            <Inbox className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            {groups.length === 1 ? "1 reply to bring in" : `${groups.length} replies to bring in`}
          </p>
          {repeated.lines.map((line, i) => (
            <p key={i} className="break-words text-xs text-warning">
              {line}
            </p>
          ))}
          <ul aria-labelledby={listLabelId} className="flex flex-col gap-2">
            {groups.map((g) => (
              <ReplyRow
                key={g.id}
                group={g}
                nth={repeated.nth.get(g.id) ?? null}
                profiles={profiles}
                roster={roster}
                why={refused[g.id] ?? null}
                earlier={(usedCodes[g.id] ?? []).filter((c) => !g.codes.includes(c)).length}
                onUse={() => use(g)}
                onIgnore={() => done(g)}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ReplyRow({
  group,
  nth,
  profiles,
  roster,
  why,
  earlier,
  onUse,
  onIgnore,
}: {
  group: KnowReplyGroup;
  /** Its place among listed replies with its name, when there's more than one. */
  nth: ReplyNth | null;
  profiles: readonly KnowProfile[];
  roster: readonly TeamMember[];
  why: string | null;
  /** How many other codes of this reply were brought in earlier on this visit. */
  earlier: number;
  onUse: () => void;
  onIgnore: () => void;
}) {
  const whyId = useId();
  const { reply } = group;
  const match = matchReply(reply, profiles, roster);
  // A code brought in earlier isn't missing: its part is in already.
  const missing = Math.max(0, missingCodes(group) - earlier);
  const parts = listed(replyParts(reply).map((p) => partName(p, reply)));
  const who =
    match.kind === "profile"
      ? match.profile.name
      : match.kind === "member"
        ? match.member.name
        : reply.name;
  const matchLine =
    match.kind === "profile"
      ? `Matches ${who} here. Using it replaces their ${parts} here.`
      : match.kind === "member"
        ? `${who} is on the Team page. Adding them brings in their ${parts}.`
        : `New person. Adding them brings in their ${parts}.`;
  // Numbered when one name sent more than one reply, so each button is told apart.
  const useLabel = nth
    ? match.kind === "profile"
      ? `Use reply ${nth.n} for ${who}`
      : `Add ${who} from reply ${nth.n}`
    : match.kind === "profile"
      ? `Use this reply for ${who}`
      : `Add ${who}`;
  const ignoreLabel = nth
    ? `Ignore reply ${nth.n} from ${reply.name}`
    : `Ignore ${reply.name}'s reply`;
  return (
    <li className="flex min-w-0 flex-col gap-1.5 rounded-md border border-border bg-surface p-2.5">
      <p className="break-words text-sm font-medium text-text">
        {nth ? `${reply.name}: reply ${nth.n} of ${nth.of}` : reply.name}
      </p>
      <p className="text-xs text-sub">{replyCountsLine(reply)}</p>
      {missing > 0 && (
        <p className="text-xs text-warning">
          {missingLine(missing)}{" "}
          {missing === 1
            ? "Paste it too to bring that part in."
            : "Paste them too to bring those parts in."}
        </p>
      )}
      {earlier > 0 && <p className="text-xs text-sub">{earlierLine(earlier)}</p>}
      <p className="break-words text-xs text-sub">{matchLine}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="h-auto max-w-full whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] pointer-coarse:min-h-11 md-fine:h-auto"
          data-reply-use={group.id}
          aria-describedby={why ? whyId : undefined}
          onClick={onUse}
        >
          {useLabel}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="pointer-coarse:min-h-11"
          aria-label={ignoreLabel}
          onClick={onIgnore}
        >
          Ignore
        </Button>
      </div>
      {why && (
        <p id={whyId} className="text-xs text-danger" role="alert">
          {why}
        </p>
      )}
    </li>
  );
}
