/**
 * A community row that reads at exactly `ENTITY_ROW_MAX_BYTES - slack`
 * bytes, for the tests of a write the row can't take any more.
 *
 * The padding is one dropped topic sent from Training Planner whose
 * hand-off ref carries a long `doc`: the practice_community CRUD caps no
 * hand-off ref's length, the kit's reader keeps it as it is, and every
 * write (charter, people, topics, sessions, pulse) keeps a row's topics, so
 * the row stays this big whatever the write changes. Measured as the kit
 * reads it, since every page write starts from that read.
 */

import { readCommunities } from "@/lib/community/read";
import { ENTITY_ROW_MAX_BYTES, type PracticeCommunity } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const read = (row: PracticeCommunity) => readCommunities([row])[0];

export function nearCap(row: PracticeCommunity, slack: number): PracticeCommunity {
  const pad = (doc: string): PracticeCommunity => ({
    ...row,
    topics: [
      ...(row.topics ?? []),
      {
        id: "t_pad",
        title: "Padding",
        votes: 0,
        status: "dropped",
        createdAt: row.createdAt,
        sourceRef: { tool: "training-planner", id: "tplan_pad", doc },
      },
    ],
  });
  // One character to start with: the reader drops an empty doc.
  const rest = jsonBytes(read(pad("x"))) - 1;
  const out = pad("x".repeat(ENTITY_ROW_MAX_BYTES - slack - rest));
  if (jsonBytes(read(out)) !== ENTITY_ROW_MAX_BYTES - slack) {
    throw new Error("nearCap: the reader changed the padded row");
  }
  return out;
}
