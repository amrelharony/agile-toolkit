import { nameKey } from "@/lib/team/names";
import type { Workspace, TeamMember, TeamTimePerson, TeamTimePoll } from "./workspace-types";

/** Freeze unambiguous legacy names before either the roster or a Team Time
 * row changes. A new person can also take an existing row's previous name. */
export function keepPollIdentity(
  state: Pick<Workspace, "teamMembers" | "teamTimePeople" | "teamTimePolls">,
  change: { memberId: string; next?: TeamMember } | { personId: string; next?: TeamTimePerson }
): { teamTimePolls?: TeamTimePoll[] } {
  const people = state.teamTimePeople;
  if (!people?.length || !state.teamTimePolls?.length) return {};
  const roster = new Map(state.teamMembers.map((m) => [m.id, m.name]));
  const incoming = new Set([nameKey(change.next?.name)]);
  if ("memberId" in change) {
    if (roster.get(change.memberId) === change.next?.name) return {};
  } else {
    const prev = people.find((p) => p?.id === change.personId);
    const next = change.next;
    if (prev && next && prev.name === next.name && prev.teamMemberId === next.teamMemberId)
      return {};
    if (next?.teamMemberId) incoming.add(nameKey(roster.get(next.teamMemberId)));
  }

  // A name shared between rows, or two possible answers for one row,
  // is not enough evidence to claim a vote.
  const owner = new Map<string, string | null>();
  const affected = new Set<string>();
  for (const p of people) {
    if (!p) continue;
    const changing =
      "memberId" in change ? p.teamMemberId === change.memberId : p.id === change.personId;
    for (const name of [p.name, p.teamMemberId && roster.get(p.teamMemberId)]) {
      if (typeof name !== "string") continue;
      const key = nameKey(name);
      if (!key) continue;
      if (changing || incoming.has(key)) affected.add(p.id);
      owner.set(key, owner.has(key) && owner.get(key) !== p.id ? null : p.id);
    }
  }
  if (!affected.size) return {};
  let changed = false;
  const teamTimePolls = state.teamTimePolls.map((poll) => {
    if (!Array.isArray(poll?.answers)) return poll;
    const idOf = (answer: TeamTimePoll["answers"][number]) =>
      answer?.personId || (typeof answer?.name === "string" && owner.get(nameKey(answer.name)));
    const unique = new Map<string, number>();
    poll.answers.forEach((answer, index) => {
      const id = idOf(answer);
      if (id && affected.has(id)) unique.set(id, unique.has(id) ? -1 : index);
    });
    let answers = poll.answers;
    for (const [personId, index] of Array.from(unique)) {
      if (index < 0 || answers[index].personId) continue;
      if (answers === poll.answers) answers = answers.slice();
      answers[index] = { ...answers[index], personId };
    }
    if (answers === poll.answers) return poll;
    changed = true;
    return { ...poll, answers };
  });
  return changed ? { teamTimePolls } : {};
}

/**
 * Standup attendance, duplicate checks and the speaking order all use
 * display names. Update linked posts in the same write as the roster.
 * Bind older rows while the original name is still unambiguous. Retain
 * departed members' updates, distinguishing a new person of the same name.
 */
export function standupRosterChange(
  state: Pick<Workspace, "teamMembers" | "standupEntries" | "asyncUpdates">,
  id: string,
  next?: TeamMember
): Partial<Pick<Workspace, "standupEntries" | "asyncUpdates">> {
  const previous = state.teamMembers.find((m) => m.id === id);
  if (previous && previous.name === next?.name) return {};
  const old = nameKey(previous?.name);
  const unambiguous = old && !state.teamMembers.some((m) => m.id !== id && nameKey(m.name) === old);
  const nextName = next?.name.trim();
  const update = <T extends { member: string; teamMemberId?: string }>(list: T[] | undefined) => {
    if (!list?.length) return;
    let changed = false;
    const out = list.map((entry) => {
      if (!entry || typeof entry.member !== "string") return entry;
      if (
        entry.teamMemberId === id ||
        (!entry.teamMemberId && unambiguous && nameKey(entry.member) === old)
      ) {
        changed = true;
        return { ...entry, teamMemberId: id, member: nextName || entry.member };
      }
      if (
        nextName &&
        entry.teamMemberId &&
        nameKey(entry.member) === nameKey(nextName) &&
        !state.teamMembers.some((m) => m.id === entry.teamMemberId)
      ) {
        changed = true;
        return { ...entry, member: entry.member + " (former member)" };
      }
      return entry;
    });
    return changed ? out : undefined;
  };
  const standupEntries = update(state.standupEntries);
  const asyncUpdates = update(state.asyncUpdates);
  return {
    ...(standupEntries ? { standupEntries } : {}),
    ...(asyncUpdates ? { asyncUpdates } : {}),
  };
}
