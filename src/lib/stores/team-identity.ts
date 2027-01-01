import { nameKey } from "@/lib/team/names";
import type { Workspace, TeamMember, TeamTimePerson, TeamTimePoll } from "./workspace-types";

/** Bind unambiguous pre-id votes while the former name is still known.
 * Do not rewrite the choices or claim a ballot already linked to someone else. */
export function keepPollIdentity(
  state: {
    teamMembers: TeamMember[];
    teamTimePeople?: TeamTimePerson[];
    teamTimePolls?: TeamTimePoll[];
  },
  personId: string,
  next?: TeamTimePerson
): { teamTimePolls?: TeamTimePoll[] } {
  const people = state.teamTimePeople ?? [];
  const previous = people.find((p) => p?.id === personId);
  if (
    !previous ||
    !state.teamTimePolls?.length ||
    (next && previous.name === next.name && previous.teamMemberId === next.teamMemberId)
  )
    return {};
  const namesOf = (p: TeamTimePerson) =>
    [p.name, state.teamMembers.find((m) => m.id === p.teamMemberId)?.name]
      .filter((name): name is string => typeof name === "string" && !!name.trim())
      .map(nameKey);
  const names = new Set(namesOf(previous));
  for (const p of people) if (p && p.id !== personId) for (const k of namesOf(p)) names.delete(k);
  if (names.size === 0) return {};
  let changed = false;
  const teamTimePolls = state.teamTimePolls.map((poll) => {
    if (!Array.isArray(poll?.answers) || poll.answers.some((a) => a?.personId === personId))
      return poll;
    const matches = poll.answers.filter(
      (a) => !a?.personId && typeof a?.name === "string" && names.has(nameKey(a.name))
    );
    if (matches.length !== 1) return poll;
    changed = true;
    return {
      ...poll,
      answers: poll.answers.map((a) => (a === matches[0] ? { ...a, personId } : a)),
    };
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
