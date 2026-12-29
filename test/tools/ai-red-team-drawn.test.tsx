/**
 * What the red-team log draws beside its words: the lock an attack was tried
 * on, one to four notches for its severity, and its tries counted off by hand.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AIRedTeamClient } from "@/app/(tools)/ai-red-team/ai-red-team-client";
import { AttackLock, TryTally, tallyOf } from "@/app/(tools)/ai-red-team/attack-marks";
import { SeverityTag } from "@/components/ink/severity-tag";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

afterEach(cleanup);

const only = (node: React.ReactElement) => render(node).container.firstElementChild;

describe("the tries, counted off", () => {
  it("one stroke a try, from two to ten", () => {
    for (let n = 2; n <= 10; n++) {
      const d = only(<TryTally tries={n} />)!
        .querySelector("path")!
        .getAttribute("d")!;
      expect(d.match(/M/g), `${n} tries`).toHaveLength(n);
      expect(d).not.toContain("NaN");
      cleanup();
    }
  });

  it("none for a single try, or for more than anybody counts", () => {
    expect([0, 1, 11, 400, 100_000].map(tallyOf)).toEqual([0, 0, 0, 0, 0]);
    expect(only(<TryTally tries={1} />)).toBeNull();
  });
});

it("a severity keeps its word, after as many notches as its place; an unknown one has none", () => {
  const tag = (severity: string) => {
    const el = only(<SeverityTag severity={severity} />)!;
    const seen = [el.textContent, el.querySelector("svg")!.getAttribute("data-notches")];
    cleanup();
    return seen;
  };
  expect(["low", "medium", "high", "critical"].map(tag)).toEqual([
    ["low", "1"],
    ["medium", "2"],
    ["high", "3"],
    ["critical", "4"],
  ]);
  expect(["minor", "moderate", "serious"].map((s) => tag(s)[1])).toEqual(["1", "2", "3"]);
  expect(tag("odd")).toEqual(["odd", "0"]);
});

it("the lock says what became of the attack", () => {
  const lock = (state: "open" | "fixed" | "stopped", severity: "low" | "critical") => {
    const name = only(<AttackLock state={state} severity={severity} />)!.getAttribute("data-ink");
    cleanup();
    return name;
  };
  expect(lock("open", "low")).toBe("lock-picked");
  expect(lock("open", "critical")).toBe("lock-broken");
  expect(lock("fixed", "critical")).toBe("lock-mended");
  expect(lock("stopped", "critical")).toBe("lock-shielded");
});

it("a tile that counts none keeps its picture unpainted", () => {
  const art = () =>
    ["Attacks that still work", "Of those, critical", "Stopped"].map((label) =>
      screen.getByText(label).parentElement!.querySelector("[data-ink]")!.getAttribute("data-ink")
    );
  useWorkspaceStore.setState({ redTeamFindings: [] });
  const { unmount } = render(<AIRedTeamClient />, { wrapper: TooltipProvider });
  expect(art()).toEqual(["lock-picked-none", "lock-broken-none", "lock-shielded-none"]);
  unmount();
  useWorkspaceStore.setState({
    redTeamFindings: [
      {
        id: "1",
        attackVector: "Injection",
        severity: "critical",
        successful: true,
        loggedAt: "2026-12-01T09:00:00.000Z",
      },
    ],
  });
  render(<AIRedTeamClient />, { wrapper: TooltipProvider });
  expect(art()).toEqual(["lock-picked", "lock-broken", "lock-shielded-none"]);
});
