/**
 * The Undo of "Apply to the team map", over the map as it is now: everyone
 * the change moved goes back to the team they were in, and what was changed
 * on the map since stays (a new member, a type, a purpose). Someone moved
 * again since stays where they are, and a team the change made goes only
 * while nobody has touched it.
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
  const write: OrgTeam[] = [];
  const remove: string[] = [];
  let kept = false;
  for (const written of saved) {
    const team = here.get(written.id);
    if (!team) continue;
    const old = was.get(written.id);
    if (!old && sameStored(team, written)) {
      remove.push(team.id);
      continue;
    }
    if (!old) kept = true;
    const back = putBackDoc(team, old ?? { ...written, members: [] }, written);
    const members = (back.members ?? []).filter((m) => {
      const stays = !holds(team, nameKey(m)) && movedAgain(nameKey(m));
      if (stays) kept = true;
      return !stays;
    });
    if (back === team) continue;
    write.push(members.length === (back.members ?? []).length ? back : { ...back, members });
  }
  return { write, remove, kept };
}
