// @vitest-environment node
/**
 * Kickoff's Team Canvas points to Know Each Other from "What I need from the
 * rest of you" (the section's `links`, which the page shows as "Open Know
 * Each Other" through the registry). It is the only section that does, and
 * links never go to the AI: the sectioned prompt names sections, not links.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getToolById } from "@/lib/constants/tools";
import { KICKOFF_FORMAT_DEFS, KICKOFF_FORMAT_LIST } from "@/lib/kickoff/formats";

describe("Kickoff's link to Know Each Other", () => {
  it("is on the Team Canvas's needs section, to a tool that exists", () => {
    const needs = KICKOFF_FORMAT_DEFS["team-canvas"].sections.find((d) => d.id === "needs");
    expect(needs?.label).toBe("What I need from the rest of you");
    expect(needs?.links).toEqual(["know-each-other"]);
    expect(getToolById("know-each-other")?.name).toBe("Know Each Other");
  });

  it("is the only section that links there", () => {
    const linking = KICKOFF_FORMAT_LIST.flatMap((f) =>
      f.sections.filter((d) => d.links?.includes("know-each-other")).map((d) => `${f.id}.${d.id}`)
    );
    expect(linking).toEqual(["team-canvas.needs"]);
  });

  it("isn't sent to the AI: the sectioned prompt never reads a section's links", () => {
    const server = readFileSync(
      path.join(process.cwd(), "src/lib/ai/tasks/_sectioned.server.ts"),
      "utf8"
    );
    expect(server).not.toMatch(/\.links\b/);
  });
});
