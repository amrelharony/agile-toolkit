/**
 * The Undo of "Apply to the team map", over the map as it is now: everyone
 * the change moved goes back to the team they were in, and what was changed
 * on the map since stays (a new member, a type, a purpose). Someone moved
 * again since stays where they are, and so does someone whose old team was
 * deleted since: they would be on no team at all. Someone taken off the map
 * by hand since stays off it. A team the change made goes only while nobody
 * has touched it.
 */

import type { OrgTeam } from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { sameStored } from "@/lib/utils/put-back";
import { putBackDoc } from "@/lib/utils/put-back-doc";

const holds = (team: OrgTeam | undefined, who: string) =>
  (team?.members ?? []).some((m) => nameKey(m) === who);

/**
 * `before` and `saved` are the map's rows before the change and right after
 * it. Gives the rows to write, the ids to remove, and whether something
 * changed since was kept instead of undone.
 */
export function mapChangeUndone(
  now: readonly OrgTeam[],
  before: readonly OrgTeam[],
  saved: readonly OrgTeam[]
): { write: OrgTeam[]; remove: string[]; kept: boolean } {
  const byId = (list: readonly OrgTeam[]) => new Map(list.map((t) => [t.id, t]));
  const was = byId(before);
  const here = byId(now);
  const after = byId(saved);
  // On a team now that didn't hold them right after the change: moved again since.
  const movedAgain = (who: string) =>
    now.some((t) => holds(t, who) && !holds(after.get(t.id), who));
  // On no team now, though one that had them after the change is still here:
  // taken off by hand since.
  const takenOff = (who: string) =>
    !now.some((t) => holds(t, who)) && saved.some((t) => holds(t, who) && here.has(t.id));
  // Every team that held them before the change is gone from the map since.
  const teamGone = (who: string) => {
    const old = before.filter((t) => holds(t, who));
    return old.length > 0 && !old.some((t) => here.has(t.id));
  };
  const write: OrgTeam[] = [];
  const remove: string[] = [];
  let kept = false;
  for (const written of saved) {
    const team = here.get(written.id);
    if (!team) continue;
    const old = was.get(written.id);
    const stuck = (team.members ?? []).filter((m) => teamGone(nameKey(m)));
    if (!old && stuck.length === 0 && sameStored(team, written)) {
      remove.push(team.id);
      continue;
    }
    if (!old) kept = true;
    const back = putBackDoc(team, old ?? { ...written, members: [] }, written);
    const members = (back.members ?? []).filter((m) => {
      const who = nameKey(m);
      const stays = !holds(team, who) && (movedAgain(who) || takenOff(who));
      if (stays) kept = true;
      return !stays;
    });
    for (const m of stuck) {
      if (members.some((x) => nameKey(x) === nameKey(m))) continue;
      members.push(m);
      kept = true;
    }
    if (back === team) continue;
    write.push(sameStored(members, back.members ?? []) ? back : { ...back, members });
  }
  return { write, remove, kept };
}
