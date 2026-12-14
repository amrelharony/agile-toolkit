/**
 * The portal's calls to its owner routes, and the upload to Storage. Browser
 * only. The service role never leaves the server: this holds nothing but the
 * owner's own session, which is why an import can run from here.
 */

import type { MonthSummary } from "@/lib/comics/entries-summary";
import type { StoryExtras } from "@/lib/comics/extras";
import type { GuessDraft, StoryGuess } from "@/lib/comics/guess";
import type { InsightStory, TapRow, TotalRow, WeekRow } from "@/lib/comics/insights";
import type { ScheduledRelease } from "@/lib/comics/queue";
import {
  epRanges,
  type OwnerStory,
  type OwnerStorySummary,
  type StoredPanel,
  type StoryFields,
} from "@/lib/comics/story-input";
import {
  sendToStorage,
  type ArtUploader,
  type SignedUploadStorage,
} from "@/lib/comics/image-pipeline";
import { getAuthBrowserClient } from "@/lib/auth/supabase-browser";

export class PortalError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
    readonly detail: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = "PortalError";
  }
}

const MESSAGES: Readonly<Record<string, string>> = {
  unauthenticated: "You're signed out. Sign in again to save. Your typing is kept on this device.",
  auth_unreachable: "Couldn't reach sign-in just now. Try again in a moment.",
  auth_unavailable: "Sign-in isn't set up on this server.",
  service_unavailable: "The server couldn't save that just now. Try again in a moment.",
  invalid_input: "Something in this story is too long or isn't allowed.",
  incomplete_story: "This story isn't ready: every panel needs art and a description.",
  not_in_queue: "That number has been released, so it can't move.",
  not_a_draft: "Unpublish this story before deleting it.",
  was_released: "This story has been out, so it keeps its number and can't be deleted.",
  needs_review: "Some panels still need review. Check them first, or confirm they can go as is.",
  art_missing: "A picture in this story is no longer in storage. Choose its art again, then save.",
  taken: "That number or source is already used by another story.",
  not_found: "That's gone. Reload the page to see the latest.",
  extras_unavailable:
    "Quizzes and a story's own tool need migration 0033, which hasn't been applied yet.",
  guess_unavailable:
    "The guess and Try it this week need migration 0035, which hasn't been applied yet.",
  insights_unavailable:
    "Insights and the print shortlist need migration 0036, which hasn't been applied yet.",
  invalid_range: "That range of stories is too wide to read at once.",
  invalid_items: "That schedule couldn't be sent. Preview the dates again.",
};

async function call<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      cache: "no-store",
      ...(json === undefined
        ? {}
        : {
            body: JSON.stringify(json),
            headers: { "content-type": "application/json" },
          }),
    });
  } catch {
    throw new PortalError("No connection. Your typing is kept on this device.", 0, null);
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof body.error === "string" ? body.error : null;
    throw new PortalError(
      (code && MESSAGES[code]) || `The server answered ${res.status}.`,
      res.status,
      code,
      body
    );
  }
  return body as T;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong.";
}

const stories = "/api/comics/stories";

export type StoryBody = Partial<StoryFields> & { ep?: number };

export interface GuessResponse {
  guess: StoryGuess | null;
  tryAction: string | null;
  draft: GuessDraft | null;
}

export interface GuessSave {
  guess: StoryGuess | null;
  tryAction: string | null;
  /** Only when approving a draft that suggested a tool. */
  tryTool?: string | null;
}

export const portalApi = {
  /** Every story as the list shows it: no panels. A form reads its story whole with getStory. */
  listStories: () => call<{ stories: OwnerStorySummary[] }>(stories),
  /** The stories numbered from..to, whole. At most MAX_FULL_STORY_SPAN numbers. */
  fullStories: (from: number, to: number) =>
    call<{ stories: OwnerStory[] }>(`${stories}?full=1&from=${from}&to=${to}`),
  getStory: (ep: number) => call<{ story: OwnerStory }>(`${stories}/${ep}`),
  createStory: (json: StoryBody) => call<{ story: OwnerStory }>(stories, { method: "POST", json }),
  patchStory: (ep: number, json: StoryBody) =>
    call<{ story: OwnerStory; replacedPaths: string[] }>(`${stories}/${ep}`, {
      method: "PATCH",
      json,
    }),
  deleteStory: (ep: number) =>
    call<{ removedPaths: string[] }>(`${stories}/${ep}`, { method: "DELETE" }),
  setRelease: (ep: number, releaseAt: string | null, allowUnreviewed = false) =>
    call<{ story: OwnerStory }>(`${stories}/${ep}/release`, {
      method: "PUT",
      json: { releaseAt, allowUnreviewed },
    }),
  reorder: (order: number[]) =>
    call<{ stories: OwnerStorySummary[] }>("/api/comics/queue/reorder", {
      method: "POST",
      json: { order },
    }),
  /** One chunk of at most MAX_SCHEDULE_ITEMS dates. */
  schedule: (items: ScheduledRelease[], allowUnreviewed = false) =>
    call<{ stories: OwnerStorySummary[] }>("/api/comics/queue/schedule", {
      method: "POST",
      json: { items, allowUnreviewed },
    }),
  entries: (months: number) =>
    call<{ months: number; summary: MonthSummary[] }>(`/api/comics/entries?months=${months}`),
  insights: () =>
    call<{ stories: InsightStory[]; totals: TotalRow[]; weeks: WeekRow[]; taps: TapRow[] }>(
      "/api/comics/insights"
    ),
  setShortlist: (ep: number, on: boolean) =>
    call<{ ep: number; shortlisted: boolean }>(`${stories}/${ep}/shortlist`, {
      method: "PUT",
      json: { on },
    }),
  licenceRequests: () =>
    call<{ requests: LicenceRequest[]; unhandled: number }>("/api/comics/licence-requests"),
  markHandled: (id: string, handled: boolean) =>
    call(`/api/comics/licence-requests/${id}`, { method: "PATCH", json: { handled } }),
  deleteRequest: (id: string) => call(`/api/comics/licence-requests/${id}`, { method: "DELETE" }),
  storyGuess: (ep: number) => call<GuessResponse>(`${stories}/${ep}/guess`),
  saveGuess: (ep: number, json: GuessSave) =>
    call<GuessResponse>(`${stories}/${ep}/guess`, { method: "PUT", json }),
  guessDrafts: () => call<{ eps: number[] }>("/api/comics/guess-drafts"),
  leaveGuessDraft: (ep: number, json: GuessDraft) =>
    call<{ saved: boolean }>(`${stories}/${ep}/guess`, { method: "POST", json }),
  storyExtras: (ep: number) => call<{ extras: StoryExtras }>(`${stories}/${ep}/extras`),
  saveExtras: (ep: number, json: StoryExtras) =>
    call<{ extras: StoryExtras }>(`${stories}/${ep}/extras`, { method: "PUT", json }),
  guestbookNotes: () =>
    call<{ notes: GuestbookNoteRow[]; waiting: number }>("/api/comics/guestbook-notes"),
  approveNote: (id: string, approved: boolean) =>
    call(`/api/comics/guestbook-notes/${id}`, { method: "PATCH", json: { approved } }),
  deleteNote: (id: string) => call(`/api/comics/guestbook-notes/${id}`, { method: "DELETE" }),
  unusedArt: () => call<{ files: UnusedFile[] }>("/api/comics/unused-art"),
  deleteUnusedArt: (paths: string[]) =>
    call<{ removed: number }>("/api/comics/unused-art", { method: "POST", json: { paths } }),
};

/**
 * These stories, whole, read a range at a time and one range after another. A
 * number with no story is left out, so compare what comes back.
 */
export async function loadFullStories(eps: readonly number[]): Promise<OwnerStory[]> {
  const wanted = new Set(eps);
  const found: OwnerStory[] = [];
  for (const [from, to] of epRanges(eps)) {
    const { stories: range } = await portalApi.fullStories(from, to);
    found.push(...range.filter((story) => wanted.has(story.ep)));
  }
  return found;
}

export interface LicenceRequest {
  id: string;
  name: string;
  company: string;
  email: string;
  intended_use: string;
  team_size: string;
  message: string;
  created_at: string;
  handled_at: string | null;
}

export interface GuestbookNoteRow {
  id: string;
  name: string;
  message: string;
  created_at: string;
  approved_at: string | null;
}

export interface UnusedFile {
  path: string;
  size: number;
  createdAt: string | null;
}

/** Signed URL from the owner route, then straight to Storage. */
export function createArtUploader(): ArtUploader {
  return {
    signedUpload: (contentType) =>
      call<{ path: string; token: string }>("/api/comics/upload-url", {
        method: "POST",
        json: { contentType },
      }),
    send: async (path, token, blob) => {
      const client = getAuthBrowserClient();
      if (!client) throw new PortalError("Supabase isn't set up in this browser.", 0, null);
      await sendToStorage(client.storage as unknown as SignedUploadStorage, path, token, blob);
    },
  };
}

/** A panel without what only the form cares about. */
export function panelForSave(panel: StoredPanel): StoredPanel {
  return {
    pathFull: panel.pathFull,
    pathSmall: panel.pathSmall,
    width: panel.width,
    height: panel.height,
    alt: panel.alt,
    dialogue: panel.dialogue,
    signs: panel.signs,
    needsReview: panel.needsReview,
    creditCorner: panel.creditCorner,
  };
}
