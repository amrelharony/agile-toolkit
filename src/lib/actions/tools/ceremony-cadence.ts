/**
 * Ceremony cadence — tool-local actions.
 *
 * Category: Sprint (the Sprint Cockpit's "Next ceremony" and the team charter)
 *
 * Agent surface: tool.ceremony_cadence.*
 * Backing CRUD : workspace.ceremony_cadence.* — one document under
 *                CEREMONY_CADENCE_ID, the row `useCeremonyCadence` reads, so
 *                a change here shows on /sprint and /team at once.
 *
 *   1. get — the cadence as the app uses it: normalised, the defaults when
 *            the team has not set one yet.
 *   2. set — patch some fields; the others keep their value (or default).
 *
 * Times are local "HH:MM"; weekdays are 0 = Sunday … 6 = Saturday; a sprint
 * is 1–60 calendar days long; until one is picked (sprintLengthSet), the next
 * sprint goes by the last ones. A bad value is rejected, not defaulted. The
 * optional workingDays / holidays are the team's working calendar the sprint
 * maths count with (Monday to Friday and no holidays until set).
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import { CEREMONY_CADENCE_ID, type CeremonyCadenceDoc } from "@/lib/stores/workspace-types";
import { normalizeCadence, withWorkingDays, type CeremonyCadence } from "@/lib/sprints/cadence";
import { CeremonyCadencePatchSchema } from "@/lib/sprints/cadence-schema";

/** MUST match registerCollection("ceremonyCadence", …) in workspace-store.ts. */
const KIND = "workspace:ceremonyCadence";

const ws = () => useWorkspaceStore.getState();

function browserDoc(): CeremonyCadenceDoc | null {
  return (ws().ceremonyCadences ?? []).find((d) => d.id === CEREMONY_CADENCE_ID) ?? null;
}

/** What `get` returns, and `set` after writing. */
function reading(doc: CeremonyCadenceDoc | null): { exists: boolean; cadence: CeremonyCadence } {
  return { exists: doc !== null, cadence: normalizeCadence(doc) };
}

/**
 * The document after a patch: the current (or default) cadence with the patch
 * over it. A length that was sent is one the team picked, two weeks included.
 * A new working week takes the Daily Scrum along, as in the form.
 */
function patched(
  doc: CeremonyCadenceDoc | null,
  patch: Partial<CeremonyCadence>
): CeremonyCadenceDoc {
  const current = normalizeCadence(doc);
  const given = {
    ...(patch.sprintLengthDays !== undefined ? { sprintLengthSet: true } : {}),
    ...(patch.workingDays ? withWorkingDays(current, patch.workingDays) : {}),
    ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
  };
  return { id: CEREMONY_CADENCE_ID, ...normalizeCadence({ ...current, ...given }) };
}

// ──────── tool.ceremony_cadence.get ────────
registry.register({
  id: "tool.ceremony_cadence.get",
  toolId: "tool.ceremony_cadence",
  name: "get",
  category: "read",
  description:
    "The team's ceremony cadence as the app uses it: sprintLengthDays (sprintLengthSet: true once the team picked it; until then a new sprint is as long as the last ones), dailyTime and dailyWeekdays (0 = Sunday … 6 = Saturday), planningTime (the sprint's first working day), reviewTime and retroTime (its last), refinement {weekday, time} or null, and when set workingDays (weekdays the team works; absent = Monday to Friday) and holidays (YYYY-MM-DD). Times are local HH:MM. Returns {exists, cadence}; exists is false while the team still runs on the defaults.",
  paramsSchema: z.object({}),
  handler: async () => reading(browserDoc()),
  mcpHandler: async (_params, ctx) =>
    reading(await serverGetEntity<CeremonyCadenceDoc>(ctx.userId, KIND, CEREMONY_CADENCE_ID)),
});

// ──────── tool.ceremony_cadence.set ────────
registry.register({
  id: "tool.ceremony_cadence.set",
  toolId: "tool.ceremony_cadence",
  name: "set",
  category: "write",
  requiresConfirmation: false,
  description:
    "Set some of the team's ceremony cadence; fields left out keep their value (the default when unset). Times are local HH:MM, weekdays 0 = Sunday … 6 = Saturday, sprintLengthDays 1–60 (sets sprintLengthSet too, so new sprints and forecasts follow it; sprintLengthSet: false goes back to the length of the last sprints), refinement {weekday, time} or null for no fixed slot, workingDays (the weekdays the team works, at least one) and holidays (YYYY-MM-DD; [] clears them) for the working-day maths. No ceremony falls on a day off; a Daily Scrum on every working day moves with workingDays. Creates the cadence document when there is none. Returns {updated: true, exists: true, cadence}.",
  paramsSchema: CeremonyCadencePatchSchema,
  handler: async (params) => {
    const next = patched(browserDoc(), params);
    ws().upsertCeremonyCadence(next);
    return { updated: true, ...reading(next) };
  },
  mcpHandler: async (params, ctx) => {
    const current = await serverGetEntity<CeremonyCadenceDoc>(
      ctx.userId,
      KIND,
      CEREMONY_CADENCE_ID
    );
    const next = patched(current, params);
    await serverUpsertEntity<CeremonyCadenceDoc>(ctx.userId, KIND, next);
    return { updated: true, ...reading(next) };
  },
});
