/**
 * What a visitor's recent tools remember. A lock panel isn't a visit: it
 * stays out. And a visit stays in, with the sidebar and the page's favorite
 * button reading the same list as the page mounts (each of them saved the
 * list it had just read back over the visit, so no visit was ever kept).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/navigation", () => ({ usePathname: () => h.pathname }));

import { RecentToolTracker, useToolPrefs } from "@/lib/tools/tool-prefs";
import { clearVipHint, setVipHint } from "@/lib/vip/hint";

const recentIds = () => renderHook(() => useToolPrefs()).result.current.recent.map((r) => r.id);

beforeEach(() => {
  clearVipHint();
});
afterEach(() => {
  clearVipHint();
  cleanup();
});

describe("recent tools", () => {
  it("skips a VIP tool without the hint", async () => {
    h.pathname = "/meet-the-cast";
    render(<RecentToolTracker />);
    h.pathname = "/retro";
    render(<RecentToolTracker />);
    await waitFor(() => expect(recentIds()).toContain("retro"));
    expect(recentIds()).not.toContain("meet-the-cast");
  });

  it("records it with the hint", async () => {
    setVipHint();
    h.pathname = "/squad-session";
    render(<RecentToolTracker />);
    await waitFor(() => expect(recentIds()).toContain("squad-session"));
  });
});

describe("the tools just used", () => {
  const KEY = "agile-toolkit:tool-prefs:v1";
  /** The sidebar, a favorite button: anything else on the page reading the list. */
  function Reader() {
    return (
      <p>
        {useToolPrefs()
          .recent.map((r) => r.id)
          .join(",")}
      </p>
    );
  }
  const savedPrefs = () =>
    JSON.parse(localStorage.getItem(KEY)!) as { favorites: string[]; recent: { id: string }[] };

  beforeEach(() => localStorage.clear());

  it("are kept with other readers of the list on the page, before and after the tracker", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ favorites: ["moscow"], recent: [{ id: "wsjf", usedAt: 1 }] })
    );
    h.pathname = "/kanban";
    const { getAllByText } = render(
      <>
        <Reader />
        <RecentToolTracker />
        <Reader />
      </>
    );
    await waitFor(() => expect(getAllByText("kanban,wsjf")).toHaveLength(2));
    expect(savedPrefs().recent.map((r) => r.id)).toEqual(["kanban", "wsjf"]);
    expect(savedPrefs().favorites).toEqual(["moscow"]);
  });

  it("are kept when a link inside the app opens the next tool", async () => {
    h.pathname = "/retro";
    const page = (tool: string) => (
      <>
        <RecentToolTracker />
        <Reader key={tool} />
      </>
    );
    const { rerender, getByText } = render(page("retro"));
    await waitFor(() => expect(getByText("retro")).toBeInTheDocument());
    h.pathname = "/velocity";
    rerender(page("velocity"));
    await waitFor(() => expect(getByText("velocity,retro")).toBeInTheDocument());
    expect(savedPrefs().recent.map((r) => r.id)).toEqual(["velocity", "retro"]);
  });
});
