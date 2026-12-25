import { describe, expect, it } from "vitest";
import { generateAsyncStandupPrompts } from "@/lib/ai-prompts/async-standup";

describe("the Async Standup prompts", () => {
  it("say which blockers the team already resolved", () => {
    const update = (id: string, member: string, blockerResolved?: boolean) => ({
      id,
      member,
      date: "2026-12-01",
      yesterday: "",
      today: "Write tests",
      blockers: "Waiting for the VPN",
      ...(blockerResolved ? { blockerResolved } : {}),
    });
    const [prompt] = generateAsyncStandupPrompts({
      updates: [update("a", "Bo", true), update("b", "Cy")],
    });
    const row = (name: string) => prompt.prompt.split("\n").find((l) => l.includes(`| ${name} |`));
    expect(row("Bo")).toContain("Waiting for the VPN (resolved)");
    expect(row("Cy")).not.toContain("(resolved)");
  });
});
