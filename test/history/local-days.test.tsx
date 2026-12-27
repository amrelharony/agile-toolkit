import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Sheet } from "@/components/ui/sheet";
import type { HistoryEvent } from "@/lib/history/types";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

/**
 * The History page, its Markdown download and a tool's history drawer date
 * an event on the reader's own clock, as My activity does, not in UTC.
 */

const history = vi.hoisted(() => ({ events: [] as unknown[] }));
const files = vi.hoisted(() => ({ saved: [] as Blob[] }));
vi.mock("@/lib/history/use-history", () => ({
  useHistory: () => ({ events: history.events, total: history.events.length }),
}));
vi.mock("@/lib/auth/auth-provider", () => {
  const read = () => ({ profile: null, status: "anonymous", user: null, error: null });
  return { useAuth: read, useAuthOptional: read };
});
vi.mock("file-saver", () => ({ saveAs: (blob: Blob) => files.saved.push(blob) }));

import HistoryPage from "@/app/(meta)/history/page";
import ToolHistoryDrawerContent from "@/components/history/tool-history-drawer-content";
import { exportEventsAsMarkdown } from "@/lib/history/export";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  files.saved.length = 0;
});

const event = (occurredAt: string, action = "card_added"): HistoryEvent => ({
  id: `e-${occurredAt}`,
  clientEventId: `ce-${occurredAt}`,
  clientId: "c1",
  toolRunId: "r1",
  userId: null,
  toolId: "retro",
  action,
  payload: {},
  isMilestone: false,
  occurredAt,
  syncedAt: null,
});

async function markdownOf(events: HistoryEvent[]): Promise<string> {
  exportEventsAsMarkdown(events);
  const blob = files.saved.at(-1);
  if (!blob) throw new Error("nothing was downloaded");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe("history on the reader's own clock", () => {
  it("shows the clock time of a row in their time zone", async () => {
    await inZone("Africa/Cairo", () => {
      vi.useFakeTimers({ now: new Date(CAIRO_NEW_YEAR), toFake: ["Date"] });
      history.events = [event(CAIRO_NEW_YEAR)];
      render(<HistoryPage />);
      expect(screen.getByText("00:30")).toBeInTheDocument();
      expect(screen.queryByText("22:30")).toBeNull();
    });
  });

  it("files a late-night event under their own day in the Markdown", async () => {
    await inZone("Africa/Cairo", async () => {
      const md = await markdownOf([event(CAIRO_NEW_YEAR), event("2026-12-31T21:00:00.000Z")]);
      expect(md).toMatch(/### 2027-01-01\n\n- `00:30` \*\*retro\*\*/);
      expect(md).toMatch(/### 2026-12-31\n\n- `23:00` \*\*retro\*\*/);
    });
    await inZone("America/New_York", async () => {
      const md = await markdownOf([event(NEW_YORK_EVENING)]);
      expect(md).toMatch(/### 2026-12-24\n\n- `20:30` \*\*retro\*\*/);
    });
  });

  it("says when the Markdown was made on the same clock as its events", async () => {
    await inZone("Africa/Cairo", async () => {
      vi.useFakeTimers({ now: new Date(CAIRO_NEW_YEAR), toFake: ["Date"] });
      const md = await markdownOf([event(CAIRO_NEW_YEAR)]);
      expect(md).toContain("\nExported 2027-01-01 at 00:30\n");
    });
  });

  it("puts a drawer's events under the day they fell on, each day once", async () => {
    await inZone("Africa/Cairo", () => {
      vi.useFakeTimers({ now: new Date("2027-01-01T09:00:00.000Z"), toFake: ["Date"] });
      // 10:00 and 00:30 today, and 23:00 yesterday: the last two share a UTC day.
      history.events = [
        event("2027-01-01T08:00:00.000Z", "morning"),
        event(CAIRO_NEW_YEAR, "after_midnight"),
        event("2026-12-31T21:00:00.000Z", "before_midnight"),
      ];
      render(
        <Sheet open>
          <ToolHistoryDrawerContent toolId="retro" onClose={() => {}} />
        </Sheet>
      );
      expect(screen.getAllByText("Today")).toHaveLength(1);
      expect(screen.getAllByText("Yesterday")).toHaveLength(1);
    });
  });
});
