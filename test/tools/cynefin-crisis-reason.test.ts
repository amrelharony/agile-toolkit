// @vitest-environment node
import { describe, expect, it } from "vitest";
import { senseDomain } from "@/lib/cynefin/model";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/cynefin";

/**
 * Audit V3 T116: a crisis rightly outranks every other answer and suggests
 * Chaotic, but the reason said nothing about the other Yes answers. It now
 * lists them, to reassess by once things are stable. The page's suggestion
 * and the agent's classify read the same reason.
 */

const BASE =
  "Something is going wrong right now: act to stabilise it first, then make sense of it.";

describe("Cynefin: a crisis names the answers it outranks (T116)", () => {
  it("lists the other Yes answers and asks to reassess", () => {
    const s = senseDomain({ crisis: "yes", known: "yes", disagree: "yes", emergent: "no" });
    expect(s.domain).toBe("chaotic");
    expect(s.reason).toBe(
      `${BASE} Once it's stable, reassess: your other answers say there's a known best practice and the team disagrees on which domain it is.`
    );
  });

  it("keeps the short reason when nothing else points elsewhere", () => {
    expect(senseDomain({ crisis: "yes" }).reason).toBe(BASE);
    expect(senseDomain({ crisis: "yes", known: "no", analysable: "unsure" }).reason).toBe(BASE);
  });

  it("the agent's classify gives the same reason", async () => {
    const out = (await registry
      .get("tool.cynefin.classify")!
      .handler(
        { answers: { crisis: "yes", analysable: "yes" } },
        { userId: "u", source: "agent", squadProfileIds: [] }
      )) as { recommendedDomain?: string; domain?: string; rationale: string };
    expect(out.rationale).toBe(
      `${BASE} Once it's stable, reassess: your other answers say experts could work it out by analysis.`
    );
  });
});
