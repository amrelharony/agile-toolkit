import { nameKey } from "@/lib/team/names";
import type { TeamMember, TeamTimePerson, TeamTimePoll } from "./workspace-types";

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
