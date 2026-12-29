/**
 * What the review tracker draws beside its words: each feature's share on its
 * likely range, from 0 to 100%, with the team's bar at its own place, and the
 * mean rating on a ruler from 1 to 5.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { HitlQualityClient } from "@/app/(tools)/hitl-quality/hitl-quality-client";
import { AgreementRuler } from "@/app/(tools)/hitl-quality/agreement-ruler";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AgreementRow } from "@/lib/hitl/agreement";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HitlReview } from "@/lib/stores/workspace-types";

// The chart needs a real layout, and draws nothing here.
vi.mock("next/dynamic", () => ({ default: () => () => null }));

const row = (x: Partial<AgreementRow>): AgreementRow => ({
  name: "Drafts",
  agreed: 5,
  total: 10,
  share: 0.5,
  low: 0.25,
  high: 0.75,
  verdict: "unclear",
  ...x,
});
const drawn = (x: Partial<AgreementRow>, bar?: number) => {
  const { container } = render(<AgreementRuler row={row(x)} bar={bar} />);
  const at = (mark: string) => container.querySelector<HTMLElement>(`[data-${mark}]`);
  return { share: at("share")!, range: at("range")!, bar: at("bar") };
};

const reviews = (feature: string, ratings: number[], agreed: number): HitlReview[] =>
  ratings.map((rating, i) => ({
    id: `${feature}-${i}`,
    feature,
    rating: rating as HitlReview["rating"],
    agreedWithModel: i < agreed,
    loggedAt: new Date(Date.now() - 86_400_000).toISOString(),
  }));
const show = (hitlReviews: HitlReview[]) => {
  useWorkspaceStore.setState({ hitlReviews });
  return render(<HitlQualityClient />, { wrapper: TooltipProvider });
};
/** The dot on the mean rating's ruler. */
const mean = () =>
  screen
    .getByText("Mean rating")
    .parentElement!.querySelector<HTMLElement>("[data-ruler] span.rounded-full");

beforeEach(() => {
  window.localStorage.clear();
  useWorkspaceStore.setState({ hitlReviews: [] });
});
afterEach(cleanup);

describe("a feature's share on its ruler", () => {
  it("stands at its percentage, on the range from low to high", () => {
    const { share, range, bar } = drawn({}, 80);
    expect(share.style.left).toBe("50%");
    expect([range.style.left, range.style.right]).toEqual(["25%", "25%"]);
    expect(bar!.style.left).toBe("80%");
  });

  it("reaches both ends, and never leaves them", () => {
    const none = drawn({ share: 0, low: 0, high: 0.79 }, 1);
    expect([none.share.style.left, none.range.style.left]).toEqual(["0%", "0%"]);
    expect(none.bar!.style.left).toBe("1%");
    cleanup();
    const all = drawn({ share: 1, low: 0.96, high: 1.0000001 }, 99);
    expect([all.share.style.left, all.range.style.right]).toEqual(["100%", "0%"]);
  });

  it("has a colour only with a verdict, and none for a reviewer", () => {
    expect(drawn({ verdict: "above" }, 80).share.className).toContain("bg-success");
    expect(drawn({ verdict: "below" }, 80).share.className).toContain("bg-danger");
    expect(drawn({ verdict: "unclear" }, 80).share.className).toContain("bg-card");
    const reviewer = drawn({ verdict: "below" });
    expect(reviewer.share.className).toContain("bg-sub");
    expect(reviewer.bar).toBeNull();
  });
});

describe("the page's drawings", () => {
  it("stands the bar at the number set, on every row", () => {
    show([...reviews("Drafts", [4, 4, 4], 3), ...reviews("Refunds", [2, 2, 2], 0)]);
    const list = screen.getByRole("list", { name: "Agreement by feature, lowest first" });
    const bars = () =>
      Array.from(list.querySelectorAll<HTMLElement>("[data-bar]"), (b) => b.style.left);
    expect(bars()).toEqual(["80%", "80%"]);
    const field = screen.getByLabelText("Your bar (%)");
    fireEvent.change(field, { target: { value: "95" } });
    fireEvent.blur(field);
    expect(bars()).toEqual(["95%", "95%"]);
    // The drawing adds nothing to what is read out.
    for (const li of within(list).getAllByRole("listitem")) {
      expect(li.querySelector("[data-ruler]")).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("puts the mean rating on its ruler, and nothing there without reviews", () => {
    const { unmount } = show(reviews("Drafts", [1, 2, 3, 4], 4));
    // 2.5 lies 37.5% of the way from 1 to 5.
    expect(mean()!.style.left).toBe("37.5%");
    unmount();
    show([]);
    expect(screen.getByText("Mean rating").nextElementSibling).toHaveTextContent("—");
    expect(mean()).toBeNull();
  });

  it("shows the chosen rating as its card, beside the menu", () => {
    show([]);
    const menu = screen.getByLabelText("Reviewer rating, 1 to 5");
    const card = () => menu.parentElement!.querySelector("svg")!.getAttribute("data-ink");
    const seen = [card()];
    for (const n of ["1", "2", "3", "4", "5", ""]) {
      fireEvent.change(menu, { target: { value: n } });
      seen.push(card());
    }
    expect(new Set(seen).size).toBe(6);
    expect(seen[6]).toBe(seen[0]);
  });
});
