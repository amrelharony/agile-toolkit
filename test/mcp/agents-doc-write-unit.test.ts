/**
 * docs/MCP-AGENTS.md states what happens when MCP calls write at the same
 * time (audit V3 FLOW-01): the write unit's guarantee, in the numbers and
 * error wording the code uses, and where it stops.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WRITE_UNIT_ATTEMPTS } from "@/lib/mcp/write-unit-runner";
import { lateWriteError, partlySavedMessage } from "@/lib/actions/write-unit";

const DOC = readFileSync(join(process.cwd(), "docs", "MCP-AGENTS.md"), "utf8");
const ONBOARDING = readFileSync(join(process.cwd(), "docs", "SQUAD-ONBOARDING.md"), "utf8");

function section(heading: string): string {
  const start = DOC.indexOf(heading);
  expect(start, `${heading} is in docs/MCP-AGENTS.md`).toBeGreaterThan(0);
  const end = DOC.indexOf("\n## ", start);
  return DOC.slice(start, end === -1 ? undefined : end);
}

describe("MCP-AGENTS.md: calls that write at the same time", () => {
  const CONCURRENT = section("### Calls that write at the same time");

  it("states the guarantee: saved together on return, re-run on a changed row, in the runner's numbers", () => {
    expect(CONCURRENT).toContain("saved when its handler returns");
    expect(CONCURRENT).toContain("only if the row is still the one the call read");
    expect(CONCURRENT).toContain(`up to ${WRITE_UNIT_ATTEMPTS} times`);
    expect(CONCURRENT).toContain("`Nothing was saved: … Call it again.`");
    expect(CONCURRENT).toContain(
      "A call that fails saves none of the row writes it was still holding; rows it saved before a blob patch or a versioned update stay saved"
    );
  });

  it("says a handler must await its writes, with the error a late one gets", () => {
    expect(lateWriteError("x").message).toMatch(
      /^A write to x came after its MCP call's handler had returned, /
    );
    expect(CONCURRENT).toContain("A handler must await every write");
    expect(CONCURRENT).toContain("`A write to … came after its MCP call's handler had returned`");
  });

  it("states its limits, with the partial-save error as the code words it", () => {
    expect(partlySavedMessage(["a"], ["b"], "c")).toMatch(/^Only part of this call was saved: /);
    expect(CONCURRENT).toContain("`Only part of this call was saved: … were saved; … not …`");
    expect(CONCURRENT).toContain("saved at once, with their own compare-and-set");
    expect(CONCURRENT).toContain(
      "any other error later in the call comes back as it is, and what was saved before it stays"
    );
    expect(CONCURRENT).toContain("Only the rows a call writes are checked.");
    expect(CONCURRENT).toContain("A browser tab's own writes are not checked");
  });

  it("is linked from the onboarding pitfalls for action authors", () => {
    expect(ONBOARDING).toContain("(MCP-AGENTS.md#calls-that-write-at-the-same-time)");
    expect(ONBOARDING).toContain(
      "await every write (one that comes after the handler returns throws)"
    );
  });
});
