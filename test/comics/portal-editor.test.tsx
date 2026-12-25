import { readFileSync } from "node:fs";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextValue } from "@/lib/auth/types";
import { OWNER_UNVERIFIED } from "@/lib/auth/owner-check";
import {
  NEW_STORY_KEY,
  clearReviewDraft,
  loadDraft,
  loadReviewDraft,
  rememberOpenStory,
  reviewDraftKey,
  saveDraft,
  saveReviewDraft,
} from "@/lib/comics/draft-store";
import { toOwnerSummary, type OwnerStory, type StoredPanel } from "@/lib/comics/story-input";
import { isBackupKey } from "@/lib/data/backup";

interface Deferred {
  file: File;
  options: { withShare: boolean };
  resolve: (art: unknown) => void;
  reject: (err: unknown) => void;
}

const h = vi.hoisted(() => ({
  auth: null as Partial<AuthContextValue> | null,
  jobs: [] as Deferred[],
}));

/** The folder's script file, by the name the weekly batch looks for. */
const SCRIPTS = "Agile_At_Work_Batch_1_100_Story_Scripts.json";

vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => h.auth }));
vi.mock("@/lib/auth/supabase-browser", () => ({ getAuthBrowserClient: () => null }));
vi.mock("@/lib/comics/image-pipeline", async (original) => ({
  ...(await original<typeof import("@/lib/comics/image-pipeline")>()),
  processPanelImage: vi.fn(
    (file: File, options: { withShare: boolean }) =>
      new Promise((resolve, reject) => {
        h.jobs.push({ file, options, resolve, reject });
      })
  ),
}));

// A one-story weekly batch: these tests are about the folder input and the run,
// not the 100-script file, which test/comics/import.test.ts covers.
vi.mock("@/lib/comics/import-weekly", async (original) => {
  const actual = await original<typeof import("@/lib/comics/import-weekly")>();
  return {
    ...actual,
    planWeeklyImport: (_scripts: unknown, files: readonly { path: string }[]) => {
      const art = files.find((f) => f.path.endsWith(".png"));
      if (!art) return { ok: false, problems: ["No art."] };
      return {
        ok: true,
        stories: [
          {
            ep: 27,
            sourceId: "AAW-N001",
            title: "One story",
            lesson: "A lesson.",
            squadQuestion: "A question?",
            castNames: [],
            themes: [],
            bookPage: null,
            panels: [
              {
                file: art,
                text: {
                  pathFull: "",
                  pathSmall: "",
                  width: 0,
                  height: 0,
                  alt: "Shown.",
                  dialogue: [],
                  signs: [],
                  needsReview: true,
                  creditCorner: "bottom-right",
                },
              },
            ],
          },
        ],
      };
    },
  };
});

import { ComicsPortal } from "@/app/settings/comics/comics-portal";
import { ImportClient } from "@/app/settings/comics/import/import-client";
import { StoryEditor } from "@/app/settings/comics/story-editor";
import { sendSchedule, swapPair } from "@/app/settings/comics/stories-view";
import { PortalError, portalApi } from "@/app/settings/comics/portal-api";
import { useArtQueue } from "@/app/settings/comics/use-art-queue";
import { MAX_SCHEDULE_ITEMS } from "@/lib/comics/queue";

const owner = { status: "authenticated", user: { id: "o" } } as Partial<AuthContextValue>;
const unverified: Partial<AuthContextValue> = {
  status: "error",
  user: null,
  error: OWNER_UNVERIFIED,
};

const ART = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}.webp`;
const T0 = "2026-11-01T00:00:00.000Z";
const T1 = "2026-11-01T01:00:00.000Z";
const T2 = "2026-11-01T02:00:00.000Z";
const PAST = "2026-01-05T07:00:00.000Z";

function panel(over: Partial<StoredPanel> = {}): StoredPanel {
  return {
    pathFull: ART(1),
    pathSmall: ART(2),
    width: 1536,
    height: 1024,
    alt: "Two colleagues at a printer.",
    dialogue: [],
    signs: [],
    needsReview: false,
    creditCorner: "bottom-right",
    ...over,
  };
}

function story(over: Partial<OwnerStory> = {}): OwnerStory {
  return {
    ep: 41,
    collection: "weekly",
    sourceId: null,
    title: "From the server",
    lesson: "Server lesson",
    squadQuestion: "",
    castNames: [],
    themes: [],
    panels: [panel()],
    sharePath: ART(3),
    coverPath: null,
    tryAction: null,
    bookPage: null,
    releaseAt: null,
    firstReleasedAt: null,
    updatedAt: T0,
    ...over,
  };
}

function art(name: string, share = false) {
  return {
    pathFull: `${name}.full`,
    pathSmall: `${name}.small`,
    sharePath: share ? `${name}.share` : null,
    width: 10,
    height: 10,
  };
}

const respond = (body: unknown, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
});

/**
 * The owner's story reads over `listed`: the list as summaries, a range read
 * whole, and one story whole. Null for anything else, writes included.
 */
function storyRoutes(url: string, init?: RequestInit) {
  if (init?.method && init.method !== "GET") return null;
  if (url === "/api/comics/stories") return respond({ stories: listed.map(toOwnerSummary) });
  const range = /^\/api\/comics\/stories\?full=1&from=(\d+)&to=(\d+)$/.exec(url);
  if (range) {
    const [from, to] = [Number(range[1]), Number(range[2])];
    return respond({ stories: listed.filter((s) => s.ep >= from && s.ep <= to) });
  }
  const one = /^\/api\/comics\/stories\/(\d+)$/.exec(url);
  if (!one) return null;
  const found = listed.find((s) => s.ep === Number(one[1]));
  return found ? respond({ story: found }) : respond({ error: "not_found" }, 404);
}

let fetchSpy: ReturnType<typeof vi.fn>;
const workingFetch = () =>
  fetchSpy.getMockImplementation() as (url: string, init?: RequestInit) => Promise<unknown>;
let listed: OwnerStory[];
let confirmSpy: ReturnType<typeof vi.spyOn>;
const picture = (name: string) => new File(["x"], name, { type: "image/png" });
const titleBox = () => screen.getByRole("textbox", { name: /title/i }) as HTMLInputElement;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
const methodCalls = (method: string) =>
  fetchSpy.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === method);

beforeEach(() => {
  localStorage.clear();
  h.jobs.length = 0;
  listed = [];
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
  fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/comics/stories" && init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      return respond({ story: story({ ...body, updatedAt: T1 }) }, 201);
    }
    const read = storyRoutes(url, init);
    if (read) return read;
    if (url === "/api/comics/licence-requests") return respond({ requests: [], unhandled: 0 });
    if (/stories\/\d+\/release$/.test(url) && init?.method === "PUT") {
      const body = JSON.parse(String(init.body));
      return respond({ story: story({ releaseAt: body.releaseAt, updatedAt: T2 }) });
    }
    if (/stories\/\d+$/.test(url) && init?.method === "PATCH") {
      return respond({ story: story({ ...JSON.parse(String(init.body)), updatedAt: T1 }) });
    }
    if (url === "/api/comics/queue/schedule") {
      return respond({ stories: listed.map(toOwnerSummary) });
    }
    return respond({}, 404);
  });
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  cleanup();
  confirmSpy.mockRestore();
  vi.unstubAllGlobals();
});

function renderEditor(props: Partial<React.ComponentProps<typeof StoryEditor>> = {}) {
  const callbacks = {
    onSaved: vi.fn(),
    onDeleted: vi.fn(),
    onClose: vi.fn(),
  };
  const view = render(<StoryEditor ep={null} story={null} verified {...callbacks} {...props} />);
  return { ...view, ...callbacks };
}

describe("the art queue", () => {
  const options = { corner: "bottom-right" as const, withShare: false };
  const setup = () => {
    const onDone = vi.fn();
    const hook = renderHook(() =>
      useArtQueue({ uploader: {} as never, optionsFor: () => options, onDone })
    );
    return { ...hook, onDone };
  };

  it("runs the new picture, not the old one, when a job is replaced mid-flight", async () => {
    const { result, onDone } = setup();
    const [wrong, right] = [picture("wrong.png"), picture("right.png")];
    act(() => result.current.enqueue("p1", wrong));
    await waitFor(() => expect(h.jobs).toHaveLength(1));

    act(() => result.current.enqueue("p1", right));
    expect(result.current.jobs.map((j) => j.file)).toEqual([right]);

    await act(async () => h.jobs[0].resolve(art("wrong")));
    await waitFor(() => expect(h.jobs).toHaveLength(2));
    expect(h.jobs[1].file).toBe(right);
    expect(onDone).not.toHaveBeenCalled();
    expect(result.current.jobs.map((j) => j.file)).toEqual([right]);

    await act(async () => h.jobs[1].resolve(art("right")));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onDone).toHaveBeenCalledWith("p1", art("right"));
    expect(result.current.jobs).toEqual([]);
  });

  it("doesn't mark the new job failed when the replaced one fails", async () => {
    const { result } = setup();
    act(() => result.current.enqueue("p1", picture("a.png")));
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    act(() => result.current.enqueue("p1", picture("b.png")));
    await act(async () => h.jobs[0].reject(new Error("offline")));
    await waitFor(() => expect(h.jobs).toHaveLength(2));
    expect(result.current.jobs[0].status).not.toBe("failed");
  });

  it("ignores a dismissed job's result", async () => {
    const { result, onDone } = setup();
    act(() => result.current.enqueue("p1", picture("a.png")));
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    act(() => result.current.dismiss("p1"));
    await act(async () => h.jobs[0].resolve(art("a")));
    await settle();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("stops everything when the form goes away", async () => {
    const { result, onDone, unmount } = setup();
    act(() => {
      result.current.enqueue("p1", picture("a.png"));
      result.current.enqueue("p2", picture("b.png"));
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    unmount();
    await act(async () => h.jobs[0].resolve(art("a")));
    await settle();
    expect(onDone).not.toHaveBeenCalled();
    expect(h.jobs).toHaveLength(1);
  });

  it("retries a failed job", async () => {
    const { result, onDone } = setup();
    act(() => result.current.enqueue("p1", picture("a.png")));
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    await act(async () => h.jobs[0].reject(new Error("offline")));
    await waitFor(() => expect(result.current.jobs[0].status).toBe("failed"));
    expect(result.current.jobs[0].error).toBe("offline");
    act(() => result.current.retry("p1"));
    await waitFor(() => expect(h.jobs).toHaveLength(2));
    await act(async () => h.jobs[1].resolve(art("a")));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});

describe("a story's server copy arriving late", () => {
  it("keeps what was typed in the meantime, and warns", async () => {
    h.auth = unverified;
    listed = [story()];
    rememberOpenStory(41);
    const { rerender } = render(<ComicsPortal />);
    fireEvent.change(await screen.findByRole("textbox", { name: /title/i }), {
      target: { value: "Typed on a train" },
    });
    expect(screen.getByText(/Checking it.s you/)).toBeInTheDocument();

    h.auth = owner;
    rerender(<ComicsPortal />);
    expect(await screen.findByText(/changed on the server/)).toBeInTheDocument();
    expect(titleBox().value).toBe("Typed on a train");
    // Saving a nearly blank form would wipe the rest, so what wasn't typed fills in.
    expect((screen.getByRole("textbox", { name: "Field note" }) as HTMLTextAreaElement).value).toBe(
      "Server lesson"
    );
    expect(screen.getByRole("textbox", { name: /What this panel shows/ })).toHaveValue(
      "Two colleagues at a printer."
    );
    await waitFor(() => expect(loadDraft(41)?.title).toBe("Typed on a train"));

    fireEvent.click(screen.getByRole("button", { name: /Use the server/ }));
    expect(titleBox().value).toBe("From the server");
  });

  it("reads the story again when it's opened again, so a new date shows", async () => {
    h.auth = owner;
    listed = [story()];
    rememberOpenStory(41);
    render(<ComicsPortal />);
    expect(await screen.findByDisplayValue("From the server")).toBeInTheDocument();
    const reads = () =>
      fetchSpy.mock.calls.filter(([url, init]) => url === "/api/comics/stories/41" && !init?.method)
        .length;
    expect(reads()).toBe(1);
    // Changed elsewhere (a schedule, say) while the form was open.
    listed = [story({ title: "Rescheduled" })];
    fireEvent.click(screen.getByRole("button", { name: "Stories" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Edit" }))[0]);
    expect(await screen.findByDisplayValue("Rescheduled")).toBeInTheDocument();
    expect(reads()).toBe(2);
  });

  it("just fills the form when nothing was typed", async () => {
    h.auth = owner;
    listed = [story()];
    rememberOpenStory(41);
    render(<ComicsPortal />);
    expect(await screen.findByDisplayValue("From the server")).toBeInTheDocument();
    expect(screen.queryByText(/changed on the server/)).toBeNull();
    expect(loadDraft(41)).toBeNull();
  });

  it("clears the warning once the typed version is saved", async () => {
    h.auth = unverified;
    listed = [story()];
    rememberOpenStory(41);
    const { rerender } = render(<ComicsPortal />);
    fireEvent.change(await screen.findByRole("textbox", { name: /title/i }), {
      target: { value: "Mine" },
    });
    h.auth = owner;
    rerender(<ComicsPortal />);
    await screen.findByText(/changed on the server/);
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(screen.queryByText(/changed on the server/)).toBeNull();
  });
});

describe("a weekly story's Field note and Try this week", () => {
  const LINE = "Ask one person first.";
  const patches = () =>
    methodCalls("PATCH").map(([, init]) => JSON.parse(String((init as RequestInit).body)));
  const tryBox = () => screen.getByRole("textbox", { name: "Try this week" });

  it("edits both, with no squad question", () => {
    h.auth = owner;
    renderEditor({ ep: 41, story: story({ tryAction: LINE }) });
    expect(screen.getByRole("textbox", { name: "Field note" })).toHaveValue("Server lesson");
    expect(tryBox()).toHaveValue(LINE);
    expect(screen.queryByRole("textbox", { name: "Lesson" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Squad question" })).toBeNull();
  });

  it("keeps the squad question box for a story whose saved copy has one", () => {
    h.auth = owner;
    renderEditor({ ep: 41, story: story({ squadQuestion: "What would you try?" }) });
    const box = screen.getByRole("textbox", { name: "Squad question" });
    expect(box).toHaveValue("What would you try?");
    // Deleting its last character doesn't take the box away.
    fireEvent.change(box, { target: { value: "" } });
    expect(screen.getByRole("textbox", { name: "Squad question" })).toHaveValue("");
  });

  it("saves the line with the story, and an emptied box sends an empty line", async () => {
    h.auth = owner;
    renderEditor({ ep: 41, story: story({ tryAction: LINE }) });
    fireEvent.change(tryBox(), { target: { value: "Ask two people first." } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(patches()[0].tryAction).toBe("Ask two people first.");

    fireEvent.change(tryBox(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(patches()).toHaveLength(2));
    // The route reads "" as clearing it.
    expect(patches()[1]).toHaveProperty("tryAction", "");
  });

  it("sends a cast typed with the Arabic comma as separate names", async () => {
    h.auth = owner;
    renderEditor({ ep: 41, story: story({ tryAction: LINE }) });
    fireEvent.change(screen.getByRole("textbox", { name: "Cast" }), {
      target: { value: "عمرو، منى" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(patches()[0].castNames).toEqual(["عمرو", "منى"]);
  });

  it("previews the strip with its Field note and Try line, as readers see them", () => {
    h.auth = owner;
    renderEditor({ ep: 41, story: story({ tryAction: LINE }) });
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const preview = within(screen.getByRole("region", { name: "Preview" }));
    expect(
      preview.getByRole("region", { name: "Comic panels" }).style.getPropertyValue("--strip-ratio")
    ).toBe("1.500");
    const note = within(preview.getByRole("region", { name: "Field note" }));
    expect(note.getByText("Server lesson")).toBeInTheDocument();
    expect(note.getByRole("heading", { name: "Try this week" })).toBeInTheDocument();
    expect(note.getByText(LINE)).toBeInTheDocument();
    expect(preview.queryByRole("heading", { name: "The lesson" })).toBeNull();
  });

  it("shows a draft kept before the line was in the form with the saved line, and keeps it", async () => {
    h.auth = owner;
    saveDraft(41, {
      title: "Kept on this device",
      lesson: "Server lesson",
      squadQuestion: "",
      cast: "",
      themes: [],
      release: "",
      panels: [panel()],
      sharePath: ART(3),
      baseUpdatedAt: T0,
    });
    renderEditor({ ep: 41, story: story({ tryAction: LINE }) });
    expect(await screen.findByText(/Restored your unsaved draft/)).toBeInTheDocument();
    expect(titleBox().value).toBe("Kept on this device");
    expect(tryBox()).toHaveValue(LINE);
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(patches()[0]).toMatchObject({ title: "Kept on this device", tryAction: LINE });
  });
});

describe("a book story's lesson", () => {
  const book = () =>
    story({
      ep: 5,
      collection: "book",
      lesson: "Book lesson",
      squadQuestion: "What would your team do?",
      bookPage: 12,
    });

  it("keeps Lesson and Squad question, has no Try line, and never sends one", async () => {
    h.auth = owner;
    renderEditor({ ep: 5, story: book() });
    expect(screen.getByRole("textbox", { name: "Lesson" })).toHaveValue("Book lesson");
    expect(screen.getByRole("textbox", { name: "Squad question" })).toHaveValue(
      "What would your team do?"
    );
    expect(screen.queryByRole("textbox", { name: "Try this week" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Field note" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const preview = within(screen.getByRole("region", { name: "Preview" }));
    expect(preview.getByRole("heading", { name: "The lesson" })).toBeInTheDocument();
    expect(preview.queryByRole("region", { name: "Field note" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    const [, init] = methodCalls("PATCH")[0];
    expect(JSON.parse(String((init as RequestInit).body))).not.toHaveProperty("tryAction");
  });
});

describe("when the stories won't load", () => {
  beforeEach(() => {
    h.auth = owner;
    rememberOpenStory(41);
    listed = [story()];
  });

  /** The list and the open form's own read of its story both fail, as offline. */
  const failingList = () => {
    let failing = true;
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      const read = url === "/api/comics/stories" || url === "/api/comics/stories/41";
      if (read && !init?.method && failing) {
        return respond({ error: "service_unavailable" }, 503);
      }
      return original(url, init);
    });
    return () => {
      failing = false;
    };
  };

  it("reads the open form's story whole, by its number", async () => {
    render(<ComicsPortal />);
    expect(await screen.findByDisplayValue("From the server")).toBeInTheDocument();
    // The list is summaries, with no panels to fill a form from: the form reads its own.
    expect(fetchSpy).toHaveBeenCalledWith("/api/comics/stories/41", expect.anything());
    expect(screen.getByRole("textbox", { name: /What this panel shows/ })).toHaveValue(
      "Two colleagues at a printer."
    );
  });

  it("says so in the form, not that it's checking the owner", async () => {
    failingList();
    render(<ComicsPortal />);
    expect(await screen.findByText(/Couldn.t load this story/)).toBeInTheDocument();
    expect(screen.queryByText(/Checking it.s you/)).toBeNull();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  });

  it("retries from the form", async () => {
    const heal = failingList();
    render(<ComicsPortal />);
    await screen.findByText(/Couldn.t load this story/);
    heal();
    const editor = screen.getByRole("textbox", { name: /title/i }).closest("form")!;
    const retry = Array.from(editor.querySelectorAll("button")).find(
      (b) => b.textContent === "Try again"
    )!;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    expect(screen.queryByText(/Couldn.t load this story/)).toBeNull();
  });

  it("retries by itself when the connection comes back", async () => {
    const heal = failingList();
    render(<ComicsPortal />);
    await screen.findByText(/Couldn.t load this story/);
    heal();
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
  });

  it("can still save a new story while the list hasn't arrived, and keeps the form", async () => {
    rememberOpenStory(null);
    listed = [];
    let finishList: (value: unknown) => void = () => undefined;
    const original = workingFetch();
    fetchSpy.mockImplementation((url: string, init?: RequestInit) =>
      url === "/api/comics/stories" && !init?.method
        ? new Promise((resolve) => {
            finishList = resolve;
          })
        : original(url, init)
    );
    render(<ComicsPortal />);
    fireEvent.click(screen.getByRole("button", { name: "New story" }));
    fireEvent.change(titleBox(), { target: { value: "Going up" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();

    // A list fetched before that save doesn't have it, and mustn't close the form.
    await act(async () => finishList(respond({ stories: [] })));
    expect(titleBox().value).toBe("Going up");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
  });
});

describe("scheduling from the form", () => {
  it("refuses a date that has passed, with no call to the server", () => {
    h.auth = owner;
    renderEditor({ ep: 41, story: story() });
    fireEvent.change(screen.getByLabelText(/Release date/), {
      target: { value: "2020-01-06T07:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    expect(screen.getByText(/That date has passed/)).toBeInTheDocument();
    expect(methodCalls("PUT")).toEqual([]);
    expect(methodCalls("PATCH")).toEqual([]);
  });

  it("schedules a future date", async () => {
    h.auth = owner;
    renderEditor({ ep: 41, story: story() });
    fireEvent.change(screen.getByLabelText(/Release date/), {
      target: { value: "2099-01-05T07:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    expect(await screen.findByText("Scheduled.")).toBeInTheDocument();
  });
});

describe("after a release action", () => {
  it.each([
    ["Publish now", "Published.", {}],
    ["Unpublish", "Unpublished.", { releaseAt: PAST, firstReleasedAt: PAST }],
  ])("%s leaves no draft and no false warning", async (button, message, over) => {
    h.auth = owner;
    const first = renderEditor({ ep: 41, story: story(over) });
    fireEvent.click(screen.getByRole("button", { name: button }));
    await screen.findByText(message);
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 450)));
    expect(loadDraft(41)).toBeNull();
    first.unmount();
    expect(loadDraft(41)).toBeNull();

    renderEditor({ ep: 41, story: story({ ...over, updatedAt: T2 }) });
    expect(screen.queryByText(/changed on the server/)).toBeNull();
    expect(screen.queryByText(/Restored your unsaved draft/)).toBeNull();
  });

  it("keeps text typed before unpublishing, based on the story's new version", async () => {
    h.auth = owner;
    const first = renderEditor({
      ep: 41,
      story: story({ releaseAt: PAST, firstReleasedAt: PAST }),
    });
    fireEvent.change(titleBox(), { target: { value: "Still editing" } });
    fireEvent.click(screen.getByRole("button", { name: "Unpublish" }));
    await screen.findByText("Unpublished.");
    expect(loadDraft(41)).toMatchObject({ title: "Still editing", baseUpdatedAt: T2, release: "" });
    first.unmount();

    renderEditor({ ep: 41, story: story({ updatedAt: T2 }) });
    expect(titleBox().value).toBe("Still editing");
    expect(screen.queryByText(/changed on the server/)).toBeNull();
  });
});

describe("panels still marked for review", () => {
  const unreviewed = () => story({ panels: [panel({ needsReview: true }), panel()] });

  it("asks before the form publishes them, and sends the yes", async () => {
    h.auth = owner;
    renderEditor({ ep: 41, story: unreviewed() });
    fireEvent.change(screen.getByLabelText(/Release date/), {
      target: { value: "2099-01-05T07:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringMatching(/1 panel still needs review/));
    await screen.findByText("Scheduled.");
    const [, init] = methodCalls("PUT")[0];
    expect(JSON.parse(String((init as RequestInit).body)).allowUnreviewed).toBe(true);
  });

  it("stops if the answer is no", () => {
    h.auth = owner;
    confirmSpy.mockReturnValue(false);
    renderEditor({ ep: 41, story: unreviewed() });
    fireEvent.change(screen.getByLabelText(/Release date/), {
      target: { value: "2099-01-05T07:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    expect(methodCalls("PUT")).toEqual([]);
    expect(methodCalls("PATCH")).toEqual([]);
  });

  it("leaves them out of the scheduled queue unless they're included", async () => {
    h.auth = owner;
    listed = [
      story({ ep: 27, title: "Unchecked", panels: [panel({ needsReview: true })] }),
      story({ ep: 28, title: "Checked" }),
    ];
    render(<ComicsPortal />);
    expect(await screen.findByText(/1 story has 1 panel nobody has reviewed/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2099-01-05" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 1 dates" }));
    await screen.findByText("Dates saved.");
    let body = JSON.parse(String((methodCalls("POST").at(-1)![1] as RequestInit).body));
    expect(body.items.map((i: { ep: number }) => i.ep)).toEqual([28]);
    expect(body.allowUnreviewed).toBe(false);

    fireEvent.click(screen.getByLabelText("Include them anyway"));
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    expect(await screen.findByText("Not reviewed yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save these 2 dates" }));
    await waitFor(() => expect(methodCalls("POST")).toHaveLength(2));
    body = JSON.parse(String((methodCalls("POST").at(-1)![1] as RequestInit).body));
    expect(body.items.map((i: { ep: number }) => i.ep)).toEqual([27, 28]);
    expect(body.allowUnreviewed).toBe(true);
  });

  it("keeps a story dated earlier in the plan, so the rest don't move into its Sunday", async () => {
    h.auth = owner;
    listed = [
      story({
        ep: 36,
        title: "Dated earlier",
        releaseAt: "2099-01-04T07:00:00.000Z",
        panels: [panel({ needsReview: true })],
      }),
      story({ ep: 37, title: "Undated, checked" }),
      story({ ep: 38, title: "Undated, unchecked", panels: [panel({ needsReview: true })] }),
    ];
    render(<ComicsPortal />);
    // Only the undated one waits for the box.
    expect(await screen.findByText(/1 story has 1 panel nobody has reviewed/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2099-01-03" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    await screen.findByText("Dates saved.");
    const body = JSON.parse(String((methodCalls("POST").at(-1)![1] as RequestInit).body));
    expect(body.items).toEqual([
      { ep: 36, releaseAt: "2099-01-04T07:00:00.000Z" },
      { ep: 37, releaseAt: "2099-01-11T07:00:00.000Z" },
    ]);
    expect(body.allowUnreviewed).toBe(false);
  });

  it("offers nothing to schedule by default straight after an import", async () => {
    h.auth = owner;
    listed = [story({ ep: 27, panels: [panel({ needsReview: true })] })];
    render(<ComicsPortal />);
    await screen.findByText(/nobody has reviewed/);
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2099-01-05" } });
    expect(screen.getByRole("button", { name: "Preview the dates" })).toBeDisabled();
  });
});

describe("a story that has been out and was unpublished", () => {
  it("offers no way to move or delete it", async () => {
    h.auth = owner;
    listed = [story({ ep: 27, firstReleasedAt: PAST }), story({ ep: 28 }), story({ ep: 29 })];
    render(<ComicsPortal />);
    await screen.findByRole("button", { name: "Move episode 28 later" });
    expect(screen.queryByRole("button", { name: "Move episode 27 later" })).toBeNull();
    expect(screen.getByText(/It has been out, so its number stays/)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    expect(await screen.findByRole("button", { name: "Save draft" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete draft" })).toBeNull();
  });

  it("isn't offered in the review queue: the book's episodes are never published", async () => {
    h.auth = owner;
    listed = [story({ ep: 6, collection: "book" })];
    render(<ComicsPortal />);
    fireEvent.click(await screen.findByRole("button", { name: /Review queue/ }));
    await waitFor(() => expect(screen.queryByText("Loading stories…")).toBeNull());
    expect(screen.queryByText(/book episodes? (is|are) ready to go out/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Publish them/ })).toBeNull();
  });
});

describe("throwing a story away", () => {
  it("doesn't create it when pictures are still on their way", async () => {
    h.auth = owner;
    const { onClose } = renderEditor();
    fireEvent.change(screen.getByLabelText("Pick images"), {
      target: { files: [picture("a.png"), picture("b.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalled();

    await act(async () => h.jobs[0].resolve(art("a", true)));
    await settle();
    expect(methodCalls("POST")).toEqual([]);
    expect(h.jobs).toHaveLength(1);
    expect(loadDraft(NEW_STORY_KEY)).toBeNull();
  });

  it("doesn't save anything from a picture that lands after the form closed", async () => {
    h.auth = owner;
    const { unmount } = renderEditor();
    fireEvent.change(screen.getByLabelText("Pick images"), {
      target: { files: [picture("a.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    unmount();
    await act(async () => h.jobs[0].resolve(art("a", true)));
    await settle();
    expect(methodCalls("POST")).toEqual([]);
  });

  it("asks before leaving while pictures are uploading", async () => {
    h.auth = owner;
    confirmSpy.mockReturnValue(false);
    const { onClose } = renderEditor();
    fireEvent.change(screen.getByLabelText("Pick images"), {
      target: { files: [picture("a.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Back to stories" }));
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringMatching(/still uploading/));
    expect(onClose).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Back to stories" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("just leaves when nothing is uploading", () => {
    h.auth = owner;
    const { onClose } = renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Back to stories" }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe("the share image", () => {
  const pickTwoAndFinish = async () => {
    fireEvent.change(screen.getByLabelText("Pick images"), {
      target: { files: [picture("a.png"), picture("b.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    await act(async () => h.jobs[0].resolve(art("a", true)));
    await waitFor(() => expect(h.jobs).toHaveLength(2));
    await act(async () => h.jobs[1].resolve(art("b")));
    await settle();
  };

  it("is made again from the new first panel when the first is removed", async () => {
    h.auth = owner;
    renderEditor({ verified: false });
    await pickTwoAndFinish();
    fireEvent.click(screen.getByRole("button", { name: "Remove panel 1" }));
    await waitFor(() => expect(h.jobs).toHaveLength(3));
    expect(h.jobs[2].file.name).toBe("b.png");
    expect(h.jobs[2].options.withShare).toBe(true);
  });

  it("says so when the new first panel's picture isn't on this device", () => {
    h.auth = owner;
    renderEditor({
      ep: 41,
      story: story({ panels: [panel(), panel({ alt: "Second" })] }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove panel 1" }));
    expect(screen.getByText(/still shows the old first panel/)).toBeInTheDocument();
    expect(h.jobs).toEqual([]);
  });

  it("is never cropped from panel 1 again for a story with a cover: it's composed", async () => {
    h.auth = owner;
    renderEditor({
      ep: 41,
      story: story({ coverPath: ART(5), panels: [panel(), panel({ alt: "Second" })] }),
    });
    fireEvent.change(screen.getAllByLabelText("Replace art")[0], {
      target: { files: [picture("new.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    expect(h.jobs[0].options.withShare).toBe(false);
    // A new panel 1 asks for nothing either.
    fireEvent.click(screen.getByRole("button", { name: "Move panel 1 down" }));
    await settle();
    expect(h.jobs).toHaveLength(1);
    expect(screen.queryByText(/still shows the old first panel/)).toBeNull();
    await act(async () => h.jobs[0].resolve(art("new")));
    await waitFor(() => expect(methodCalls("PATCH").length).toBeGreaterThan(0));
    const bodies = methodCalls("PATCH").map(([, init]) =>
      JSON.parse(String((init as RequestInit).body))
    );
    // The composed share image stays, and the cover isn't the form's to send.
    expect(bodies.every((body) => body.sharePath === ART(3) && !("coverPath" in body))).toBe(true);
  });

  it("keeps a composed share image when the review queue redraws panel 1's credit", async () => {
    h.auth = owner;
    listed = [story({ ep: 41, coverPath: ART(5), panels: [panel({ needsReview: true })] })];
    render(<ComicsPortal />);
    fireEvent.click(await screen.findByRole("button", { name: /Review queue/ }));
    fireEvent.change(await screen.findByLabelText("Choose the picture to redraw"), {
      target: { files: [picture("original.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    expect(h.jobs[0].options.withShare).toBe(false);
  });

  it("is cropped again when the review queue redraws panel 1 of a story without one", async () => {
    h.auth = owner;
    listed = [story({ ep: 41, panels: [panel({ needsReview: true })] })];
    render(<ComicsPortal />);
    fireEvent.click(await screen.findByRole("button", { name: /Review queue/ }));
    fireEvent.change(await screen.findByLabelText("Choose the picture to redraw"), {
      target: { files: [picture("original.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    expect(h.jobs[0].options.withShare).toBe(true);
  });

  it("isn't touched by removing a later panel", async () => {
    h.auth = owner;
    renderEditor({ verified: false });
    await pickTwoAndFinish();
    fireEvent.click(screen.getByRole("button", { name: "Remove panel 2" }));
    await settle();
    expect(h.jobs).toHaveLength(2);
  });

  it("ignores a crop from a panel removed while it was uploading", async () => {
    h.auth = owner;
    renderEditor();
    fireEvent.change(titleBox(), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Pick images"), {
      target: { files: [picture("a.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Remove panel 1" }));
    await act(async () => h.jobs[0].resolve(art("a", true)));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    const body = JSON.parse(String((methodCalls("POST").at(-1)![1] as RequestInit).body));
    expect(body.sharePath).toBeNull();
  });

  it("comes from the panel that's first by the time its upload ends", async () => {
    h.auth = owner;
    renderEditor();
    fireEvent.change(titleBox(), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Pick images"), {
      target: { files: [picture("a.png"), picture("b.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    expect(h.jobs[0].options.withShare).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Move panel 1 down" }));

    await act(async () => h.jobs[0].resolve(art("a", true)));
    await waitFor(() => expect(h.jobs).toHaveLength(2));
    expect(h.jobs[1].file.name).toBe("b.png");
    expect(h.jobs[1].options.withShare).toBe(true);
    await act(async () => h.jobs[1].resolve(art("b", true)));
    await waitFor(() => expect(methodCalls("POST").length).toBeGreaterThan(0));
    await waitFor(() => {
      const last = methodCalls("POST").concat(methodCalls("PATCH")).at(-1)!;
      expect(JSON.parse(String((last[1] as RequestInit).body)).sharePath).toBe("b.share");
    });
  });
});

describe("the review queue's typing", () => {
  const openReview = async () => {
    fireEvent.click(await screen.findByRole("button", { name: /Review queue/ }));
    return screen.findByRole("textbox", { name: /What this panel shows/ });
  };

  beforeEach(() => {
    h.auth = owner;
    listed = [
      story({
        ep: 7,
        collection: "book",
        panels: [panel({ alt: "", needsReview: true }), panel({ alt: "", needsReview: true })],
      }),
    ];
  });

  it("survives another view, and says it was restored", async () => {
    render(<ComicsPortal />);
    fireEvent.change(await openReview(), { target: { value: "A long description" } });
    fireEvent.click(screen.getByRole("button", { name: "Stories" }));
    expect(loadReviewDraft(7, 0, "")?.alt).toBe("A long description");
    expect(await openReview()).toHaveValue("A long description");
    expect(screen.getByText(/Restored what you typed/)).toBeInTheDocument();
  });

  it("survives Skip and Previous", async () => {
    render(<ComicsPortal />);
    fireEvent.change(await openReview(), { target: { value: "First panel's words" } });
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    const second = await screen.findByRole("textbox", { name: /What this panel shows/ });
    expect(second).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("textbox", { name: /What this panel shows/ })).toHaveValue(
      "First panel's words"
    );
  });

  it("survives the tab being killed", async () => {
    const first = render(<ComicsPortal />);
    fireEvent.change(await openReview(), { target: { value: "Before the phone slept" } });
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(loadReviewDraft(7, 0, "")?.alt).toBe("Before the phone slept");
    first.unmount();
    render(<ComicsPortal />);
    expect(await openReview()).toHaveValue("Before the phone slept");
  });

  it("is cleared once saved", async () => {
    render(<ComicsPortal />);
    fireEvent.change(await openReview(), { target: { value: "Done now" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and mark reviewed" }));
    await waitFor(() => expect(methodCalls("PATCH")).toHaveLength(1));
    await settle();
    expect(loadReviewDraft(7, 0, "")).toBeNull();
    expect(loadReviewDraft(7, 0, "Done now")).toBeNull();
  });

  it("isn't restored over a description that has since changed", () => {
    saveReviewDraft(30, 1, { alt: "Typed", dialogue: [], baseAlt: "Old" });
    expect(loadReviewDraft(30, 1, "Old")?.alt).toBe("Typed");
    expect(loadReviewDraft(30, 1, "Another story's words")).toBeNull();
    clearReviewDraft(30, 1);
    expect(loadReviewDraft(30, 1, "Old")).toBeNull();
  });

  it("survives junk and blocked storage", () => {
    localStorage.setItem(reviewDraftKey(30, 1), "{not json");
    expect(loadReviewDraft(30, 1, "")).toBeNull();
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(saveReviewDraft(30, 1, { alt: "x", dialogue: [], baseAlt: "" })).toBe(false);
    setItem.mockRestore();
  });

  it("stays out of backup files", () => {
    expect(isBackupKey(reviewDraftKey(30, 1))).toBe(false);
  });
});

describe("scheduling a long queue", () => {
  const FUTURE = "2099-01-04T07:00:00.000Z";
  const plan = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ ep: 27 + i, releaseAt: FUTURE }));
  const scheduleBodies = () =>
    fetchSpy.mock.calls
      .filter(([url]) => url === "/api/comics/queue/schedule")
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)));

  it("sends chunks of at most the route's limit, one after another", async () => {
    const onStories = vi.fn();
    const result = await sendSchedule(plan(450), true, onStories);
    expect(result).toEqual({ saved: 450, error: null });
    const bodies = scheduleBodies();
    expect(bodies.map((b) => b.items.length)).toEqual([MAX_SCHEDULE_ITEMS, MAX_SCHEDULE_ITEMS, 50]);
    expect(bodies.map((b) => b.items[0].ep)).toEqual([27, 227, 427]);
    expect(bodies.every((b) => b.allowUnreviewed === true)).toBe(true);
    expect(onStories).toHaveBeenCalledTimes(3);
  });

  it("stops at the first chunk that fails, and counts what was saved", async () => {
    let sent = 0;
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      sent += 1;
      return sent === 2
        ? respond({ error: "service_unavailable", saved: 30 }, 503)
        : respond({ stories: [] });
    });
    const result = await sendSchedule(plan(450), false, () => undefined);
    expect(sent).toBe(2);
    expect(result.saved).toBe(MAX_SCHEDULE_ITEMS + 30);
    expect(result.error).toBeInstanceOf(Error);
  });

  it("says how many dates went in when it stopped partway", async () => {
    h.auth = owner;
    listed = Array.from({ length: MAX_SCHEDULE_ITEMS + 5 }, (_, i) => story({ ep: 31 + i }));
    let sent = 0;
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      sent += 1;
      return sent === 1
        ? respond({ stories: listed.map(toOwnerSummary) })
        : respond({ error: "service_unavailable" }, 503);
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-05" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(
      await screen.findByRole("button", { name: `Save these ${MAX_SCHEDULE_ITEMS + 5} dates` })
    );
    expect(
      await screen.findByText(
        new RegExp(`${MAX_SCHEDULE_ITEMS} of the ${MAX_SCHEDULE_ITEMS + 5} dates sent went in`)
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/save the other dates below to finish/i)).toBeInTheDocument();
    expect(sent).toBe(2);
  });

  it("takes a stop after every date went in as done", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) =>
      url === "/api/comics/queue/schedule"
        ? respond({ error: "service_unavailable", saved: 2 }, 503)
        : original(url, init)
    );
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    expect(await screen.findByText("Dates saved.")).toBeInTheDocument();
    expect(screen.queryByText(/before it stopped/)).toBeNull();
  });

  it("finishes only once the list has been read again, and leaves a story out meanwhile alone", async () => {
    h.auth = owner;
    listed = [31, 32, 33].map((ep) => story({ ep }));
    const original = workingFetch();
    const bodies: { items: { ep: number }[] }[] = [];
    let listFails = false;
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/comics/stories" && listFails) {
        listFails = false;
        return respond({ error: "service_unavailable" }, 503);
      }
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 1) {
        // 31 went in; 32 was then published from its own page on another date.
        listed = listed.map((s) =>
          s.ep === 31
            ? { ...s, releaseAt: "2099-01-04T07:00:00.000Z" }
            : s.ep === 32
              ? { ...s, releaseAt: PAST, firstReleasedAt: PAST }
              : s
        );
        listFails = true;
        return respond({ error: "service_unavailable", saved: 1 }, 503);
      }
      return respond({ stories: listed.map(toOwnerSummary) });
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 3 dates" }));
    // The list couldn't be read back: nothing to save until it is.
    fireEvent.click(await screen.findByRole("button", { name: "Check what was saved" }));
    const finish = await screen.findByRole("button", { name: "Save the other 1 date" });
    // The read worked: its error goes, and the count of what was saved stays.
    expect(screen.queryByText(/couldn't be read again/)).toBeNull();
    expect(screen.getByText(/1 of the 3 dates sent went in before it stopped/)).toBeInTheDocument();
    expect(screen.getByText(/\(saved\)$/)).toBeInTheDocument();
    expect(screen.getByText(/\(out already, on another date\)$/)).toBeInTheDocument();
    fireEvent.click(finish);
    await screen.findByText("Dates saved.");
    expect(bodies[1].items.map((i) => i.ep)).toEqual([33]);
  });

  it("finishes from the list when it isn't known what a save got to", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    const bodies: { items: { ep: number }[] }[] = [];
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 1) {
        // 31 went in, but the answer never came.
        listed = listed.map((s) =>
          s.ep === 31 ? { ...s, releaseAt: "2099-01-04T07:00:00.000Z" } : s
        );
        throw new TypeError("Failed to fetch");
      }
      return respond({ stories: listed.map(toOwnerSummary) });
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    const finish = await screen.findByRole("button", { name: "Save the other 1 date" });
    // Once the list is in, the note no longer says it isn't known.
    expect(screen.queryByText(/It isn't known yet/)).toBeNull();
    expect(screen.getByText(/Save the other dates below to finish/)).toBeInTheDocument();
    // Not "your typing is kept": the plan is only on this page, and a reload asks first.
    expect(
      screen.getByText(/Keep this page open: the plan below is only on this page/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Your typing is kept/)).toBeNull();
    const leaving = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(leaving()).toBe(true);
    fireEvent.click(finish);
    await screen.findByText("Dates saved.");
    expect(bodies[1].items.map((i) => i.ep)).toEqual([32]);
    expect(leaving()).toBe(false);
  });

  it("says a refused retry is about the dates it sent, not the ones already in", async () => {
    h.auth = owner;
    listed = [31, 32, 33].map((ep) => story({ ep }));
    const original = workingFetch();
    let sent = 0;
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      sent += 1;
      if (sent === 1) {
        listed = listed.map((s) =>
          s.ep === 31 ? { ...s, releaseAt: "2099-01-04T07:00:00.000Z" } : s
        );
        return respond({ error: "service_unavailable", saved: 1 }, 503);
      }
      return respond({ error: "needs_review", ep: 32 }, 409);
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 3 dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save the other 2 dates" }));
    expect(await screen.findByText(/None of the 2 dates sent went in\./)).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Save the other 2 dates" })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/\(saved\)$/)).toHaveLength(1);
    expect(screen.queryByText(/None of these dates/)).toBeNull();
  });

  it("keeps a new plan as it was when the save is refused before anything went in", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) =>
      url === "/api/comics/queue/schedule"
        ? respond({ error: "incomplete_story", ep: 31 }, 409)
        : original(url, init)
    );
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save these 2 dates" })).toBeInTheDocument();
    expect(screen.queryByText(/dates went in|were saved before it stopped/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Check what was saved" })).toBeNull();
  });

  it("lets a read of the list that comes back after the plan was left change nothing", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    let hold = false;
    let release: (() => void) | null = null;
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/comics/stories" && hold) {
        hold = false;
        return new Promise((resolve) => {
          release = () => resolve(respond({ error: "service_unavailable" }, 503));
        });
      }
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      hold = true;
      return respond({ error: "service_unavailable", saved: 1 }, 503);
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    await screen.findByText(/1 of the 2 dates sent went in/);
    await waitFor(() => expect(release).not.toBeNull());
    // The owner starts again while the read is still on its way; then it fails.
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2099-02-07" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    await screen.findByRole("button", { name: "Save these 2 dates" });
    release!();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Check what was saved" })).toBeNull()
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText(/couldn't be read again/)).toBeNull();
    expect(screen.getByRole("button", { name: "Save these 2 dates" })).toBeInTheDocument();
  });

  it("takes a list read by the portal's own Try again as the fresh one", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    let listFails = false;
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/comics/stories" && listFails) {
        listFails = false;
        return respond({ error: "service_unavailable" }, 503);
      }
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      listed = listed.map((s) =>
        s.ep === 31 ? { ...s, releaseAt: "2099-01-04T07:00:00.000Z" } : s
      );
      listFails = true;
      return respond({ error: "service_unavailable", saved: 1 }, 503);
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    await screen.findByRole("button", { name: "Check what was saved" });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("button", { name: "Save the other 1 date" })
    ).toBeInTheDocument();
    expect(screen.queryByText(/couldn't be read again/)).toBeNull();
  });

  it("holds the date, the review box and Preview while a save is on its way", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    let release: (() => void) | null = null;
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) =>
      url === "/api/comics/queue/schedule"
        ? new Promise((resolve) => {
            release = () => resolve(respond({ stories: listed.map(toOwnerSummary) }));
          })
        : original(url, init)
    );
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    await waitFor(() => expect(release).not.toBeNull());
    expect(screen.getByLabelText("Launch date")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Preview the dates" })).toBeDisabled();
    release!();
    await screen.findByText("Dates saved.");
    expect(screen.getByLabelText("Launch date")).toBeEnabled();
  });

  it("waits for a list read after the stop: a reorder's answer from before it doesn't count", async () => {
    h.auth = owner;
    listed = [31, 32, 33].map((ep) => story({ ep }));
    const before = listed.map(toOwnerSummary);
    const original = workingFetch();
    let answerMove: (() => void) | null = null;
    let holdList = false;
    let answerRead: (() => void) | null = null;
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/comics/queue/reorder") {
        // Its list was made before the schedule wrote anything.
        return new Promise((resolve) => {
          answerMove = () => resolve(respond({ stories: before }));
        });
      }
      if (url === "/api/comics/stories" && holdList) {
        holdList = false;
        return new Promise((resolve) => {
          answerRead = () => resolve(original(url, init));
        });
      }
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      listed = listed.map((s) =>
        s.ep === 31 ? { ...s, releaseAt: "2099-01-04T07:00:00.000Z" } : s
      );
      holdList = true;
      return respond({ error: "service_unavailable", saved: 1 }, 503);
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Move episode 33 earlier" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 3 dates" }));
    await screen.findByText(/1 of the 3 dates sent went in/);
    await waitFor(() => expect(answerRead).not.toBeNull());
    answerMove!();
    await settle();
    // The move's list predates the save: what went in still isn't known.
    expect(screen.queryByRole("button", { name: /^Save the other/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Check what was saved" })).toBeInTheDocument();
    answerRead!();
    await settle();
    // That read was overtaken by the move's answer: not a failure, but one more read settles it.
    expect(screen.queryByText(/couldn't be read again/)).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Check what was saved" }));
    expect(
      await screen.findByRole("button", { name: "Save the other 2 dates" })
    ).toBeInTheDocument();
    expect(screen.getByText(/\(saved\)$/)).toBeInTheDocument();
  });

  it("goes back to a check when a reorder asked for before the stop answers after it", async () => {
    h.auth = owner;
    listed = [31, 32, 33].map((ep) => story({ ep }));
    const before = listed.map(toOwnerSummary);
    const original = workingFetch();
    let answerMove: (() => void) | null = null;
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/comics/queue/reorder") {
        return new Promise((resolve) => {
          answerMove = () => resolve(respond({ stories: before }));
        });
      }
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      listed = listed.map((s) =>
        s.ep === 31 ? { ...s, releaseAt: "2099-01-04T07:00:00.000Z" } : s
      );
      return respond({ error: "service_unavailable", saved: 1 }, 503);
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Move episode 33 earlier" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 3 dates" }));
    // The read after the stop lands first: 31 is known to be in.
    expect(
      await screen.findByRole("button", { name: "Save the other 2 dates" })
    ).toBeInTheDocument();
    answerMove!();
    // Then the move's list, made before the save wrote 31, replaces it.
    expect(await screen.findByRole("button", { name: "Check what was saved" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save the other/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Check what was saved" }));
    expect(
      await screen.findByRole("button", { name: "Save the other 2 dates" })
    ).toBeInTheDocument();
  });

  it("closes a plan found all saved without a word about the rest, even for a frame", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      // Both went in, but the answer only counts one.
      listed = listed.map((s) => ({
        ...s,
        releaseAt: s.ep === 31 ? "2099-01-04T07:00:00.000Z" : "2099-01-11T07:00:00.000Z",
      }));
      return respond({ error: "service_unavailable", saved: 1 }, 503);
    });
    const shown: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.oldValue) shown.push(r.oldValue);
        r.addedNodes.forEach((n) => shown.push(n.textContent ?? ""));
        r.removedNodes.forEach((n) => shown.push(n.textContent ?? ""));
      }
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      characterDataOldValue: true,
    });
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    expect(await screen.findByText("Dates saved.")).toBeInTheDocument();
    observer.takeRecords().forEach((r) => {
      if (r.oldValue) shown.push(r.oldValue);
      r.addedNodes.forEach((n) => shown.push(n.textContent ?? ""));
      r.removedNodes.forEach((n) => shown.push(n.textContent ?? ""));
    });
    observer.disconnect();
    const seen = shown.join("\n");
    expect(seen).toContain("1 of the 2 dates sent went in");
    expect(seen).not.toContain("are out already");
    expect(seen).not.toContain("Nothing left to save.");
  });

  it("says nothing is left when the rest are out already", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      // 31 went in; 32 was published from its own page meanwhile.
      listed = listed.map((s) =>
        s.ep === 31
          ? { ...s, releaseAt: "2099-01-04T07:00:00.000Z" }
          : { ...s, releaseAt: PAST, firstReleasedAt: PAST }
      );
      return respond({ error: "service_unavailable", saved: 1 }, 503);
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    expect(await screen.findByText("Nothing left to save.")).toBeInTheDocument();
    expect(
      screen.getByText(
        /The other dates are out already or no longer in the list, as marked below\./
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/save the other dates below/i)).toBeNull();
    // Done: the stop's error is gone, and leaving the page no longer asks.
    expect(screen.queryByText(/couldn't save that just now/)).toBeNull();
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
  });

  it("reads the list again when a save's answer holds no list", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      listed = listed.map((s, i) => ({
        ...s,
        releaseAt: i === 0 ? "2099-01-04T07:00:00.000Z" : "2099-01-11T07:00:00.000Z",
      }));
      return respond({});
    });
    const reads = () =>
      fetchSpy.mock.calls.filter(
        ([url, init]) => url === "/api/comics/stories" && !(init as RequestInit | undefined)?.method
      ).length;
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    const before = reads();
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    expect(await screen.findByText("Dates saved.")).toBeInTheDocument();
    await waitFor(() => expect(reads()).toBe(before + 1));
    expect(screen.queryByText(/Loading stories/)).toBeNull();
  });

  it.each([
    ["cut off mid-body", '{"stories":[{"ep":31'],
    ["readable but without a list", "{}"],
  ])("keeps a stopped plan when the list read after it comes back %s", async (_, cut) => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    let cutNextList = false;
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/comics/stories" && cutNextList) {
        cutNextList = false;
        // The status and headers came, then the connection dropped mid-body.
        return new Response(cut, {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      listed = listed.map((s) =>
        s.ep === 31 ? { ...s, releaseAt: "2099-01-04T07:00:00.000Z" } : s
      );
      cutNextList = true;
      return respond({ error: "service_unavailable", saved: 1 }, 503);
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    expect(await screen.findByText(/couldn't be read again/)).toBeInTheDocument();
    // The plan is still there, with a way forward, not an empty "Loading stories…".
    expect(screen.queryByText(/Loading stories/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Check what was saved" }));
    expect(
      await screen.findByRole("button", { name: "Save the other 1 date" })
    ).toBeInTheDocument();
  });

  it("asks before a new date drops a half-saved plan", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) =>
      url === "/api/comics/queue/schedule"
        ? respond({ error: "service_unavailable", saved: 1 }, 503)
        : original(url, init)
    );
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2099-01-03" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    await screen.findByText(/1 of the 2 dates sent went in/);
    confirmSpy.mockReturnValue(false);
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2099-02-07" } });
    expect(confirmSpy).toHaveBeenLastCalledWith(
      "The dates that didn't go in will be dropped. Start a new plan?"
    );
    expect(screen.getByLabelText("Launch date")).toHaveValue("2099-01-03");
    expect(screen.getByText(/1 of the 2 dates sent went in/)).toBeInTheDocument();
    // Previewing again asks the same, and a no keeps the plan too.
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/1 of the 2 dates sent went in/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").some((li) => /31\./.test(li.textContent ?? ""))).toBe(
      true
    );
  });

  it("finishes a schedule that stopped partway with the dates it planned", async () => {
    h.auth = owner;
    listed = [27, 28, 29, 30, 31].map((ep) => story({ ep }));
    const original = workingFetch();
    const bodies: { items: { ep: number; releaseAt: string }[] }[] = [];
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== "/api/comics/queue/schedule") return original(url, init);
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      if (bodies.length === 1) {
        // The first three went in before it stopped: 27 to 29 are out now.
        listed = listed.map((s) =>
          s.ep <= 29 ? { ...s, releaseAt: "2020-01-05T07:00:00.000Z" } : s
        );
        return respond({ error: "service_unavailable", saved: 3 }, 503);
      }
      return respond({ stories: listed.map(toOwnerSummary) });
    });
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2020-01-05" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 5 dates" }));
    expect(await screen.findByText(/3 of the 5 dates sent went in/)).toBeInTheDocument();
    expect(screen.getAllByText(/\(saved\)$/)).toHaveLength(3);
    // Previewing the same launch date again is refused now that 27 is out, and
    // the refusal keeps the plan instead of asking to drop it.
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    expect(
      await screen.findByText("Choose a launch date in the future. The plan below is kept.")
    ).toBeInTheDocument();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    const finish = await screen.findByRole("button", { name: "Save the other 2 dates" });
    fireEvent.click(finish);
    await screen.findByText("Dates saved.");
    expect(bodies[1].items).toEqual([
      { ep: 30, releaseAt: "2020-01-05T07:00:00.000Z" },
      { ep: 31, releaseAt: "2020-01-12T07:00:00.000Z" },
    ]);
    expect(confirmSpy).toHaveBeenLastCalledWith(
      "2 stories have dates that have passed and go out as soon as you save. Save these dates?"
    );
  });
});

describe("scheduling the cutover", () => {
  const lastSchedule = () =>
    JSON.parse(String((methodCalls("POST").at(-1)![1] as RequestInit).body)) as {
      items: { ep: number; releaseAt: string }[];
    };

  it("takes a past launch date for a queue starting at 27, marks it and asks once", async () => {
    h.auth = owner;
    // The book's episodes have all been out: they don't count against a launch.
    listed = [
      story({ ep: 6, collection: "book", releaseAt: PAST, firstReleasedAt: PAST }),
      ...[27, 28, 29, 30, 31].map((ep) => story({ ep })),
    ];
    render(<ComicsPortal />);
    expect(
      await screen.findByText(/Episodes 27 to 30 go out on the launch date, then one every Sunday/)
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2020-01-05" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    expect(await screen.findAllByText(/\(out as soon as you save\)$/)).toHaveLength(5);
    expect(screen.queryByText("Choose a launch date in the future.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save these 5 dates" }));
    await screen.findByText("Dates saved.");
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy).toHaveBeenCalledWith(
      "5 stories have dates that have passed and go out as soon as you save. Save these dates?"
    );
    expect(lastSchedule().items).toEqual([
      ...[27, 28, 29, 30].map((ep) => ({ ep, releaseAt: "2020-01-05T07:00:00.000Z" })),
      { ep: 31, releaseAt: "2020-01-12T07:00:00.000Z" },
    ]);
  });

  it("saves nothing if the answer is no", async () => {
    h.auth = owner;
    confirmSpy.mockReturnValue(false);
    listed = [27, 28, 29, 30].map((ep) => story({ ep }));
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2020-01-05" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 4 dates" }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(methodCalls("POST")).toEqual([]);
    expect(screen.queryByText("Dates saved.")).toBeNull();
  });

  it("refuses a past launch date once a weekly story has been out, 27 to 30 or not", async () => {
    h.auth = owner;
    // A schedule that stopped partway: 28 went out, 27 and 36 are still to date.
    listed = [
      story({ ep: 27 }),
      story({ ep: 28, releaseAt: PAST, firstReleasedAt: PAST }),
      story({ ep: 36, releaseAt: "2099-01-04T07:00:00.000Z" }),
    ];
    render(<ComicsPortal />);
    expect(
      await screen.findByText(/The first story goes out on the first Sunday after this date/)
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2020-01-05" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    expect(await screen.findByText("Choose a launch date in the future.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save these/ })).toBeNull();

    // A future date gives the leftover 27 a Sunday like the rest, not the date itself.
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2099-01-03" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    await screen.findByText("Dates saved.");
    expect(lastSchedule().items).toEqual([
      { ep: 27, releaseAt: "2099-01-04T07:00:00.000Z" },
      { ep: 36, releaseAt: "2099-01-11T07:00:00.000Z" },
    ]);
  });

  it("still refuses a past launch date for a queue without 27 to 30", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    render(<ComicsPortal />);
    fireEvent.change(await screen.findByLabelText("Launch date"), {
      target: { value: "2020-01-05" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    expect(await screen.findByText("Choose a launch date in the future.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save these/ })).toBeNull();
    expect(screen.queryByText(/out as soon as you save/)).toBeNull();
  });

  it("says a queue without 27 to 30 starts on the first Sunday after the date", async () => {
    h.auth = owner;
    listed = [31, 32].map((ep) => story({ ep }));
    render(<ComicsPortal />);
    expect(
      await screen.findByText(/The first story goes out on the first Sunday after this date/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Episodes 27 to 30/)).toBeNull();
    // 4 January 2099 is a Sunday: the first story waits for the next one.
    fireEvent.change(screen.getByLabelText("Launch date"), { target: { value: "2099-01-04" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview the dates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save these 2 dates" }));
    await screen.findByText("Dates saved.");
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(lastSchedule().items).toEqual([
      { ep: 31, releaseAt: "2099-01-11T07:00:00.000Z" },
      { ep: 32, releaseAt: "2099-01-18T07:00:00.000Z" },
    ]);
  });
});

describe("the queue's arrows", () => {
  it("swap a story with its neighbour by sending just the two numbers", async () => {
    h.auth = owner;
    listed = [27, 28, 29, 30].map((ep) => story({ ep }));
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) =>
      url === "/api/comics/queue/reorder"
        ? respond({ stories: listed.map(toOwnerSummary) })
        : original(url, init)
    );
    render(<ComicsPortal />);
    fireEvent.click(await screen.findByRole("button", { name: "Move episode 29 earlier" }));
    await waitFor(() => expect(methodCalls("POST")).toHaveLength(1));
    // One move at a time: the next waits for the first's answer.
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Move episode 29 later" }));
    await waitFor(() => expect(methodCalls("POST")).toHaveLength(2));
    const orders = methodCalls("POST").map(
      ([, init]) => JSON.parse(String((init as RequestInit).body)).order
    );
    // The later number first: it moves into the earlier slot.
    expect(orders).toEqual([
      [29, 28],
      [30, 29],
    ]);
  });

  it("have nothing to swap with at either end", () => {
    expect(swapPair([27, 28, 29], 27, -1)).toBeNull();
    expect(swapPair([27, 28, 29], 29, 1)).toBeNull();
    expect(swapPair([27, 28, 29], 99, 1)).toBeNull();
    expect(swapPair([27, 40, 52], 40, 1)).toEqual([52, 40]);
  });
});

describe("a redraw that lands late in the review queue", () => {
  /** Holds each save until it's let through, when set. */
  let hold: Promise<void> | null;
  const box = () => screen.findByRole("textbox", { name: /What this panel shows/ });
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const type = async (value: string) => fireEvent.change(await box(), { target: { value } });
  const redraw = async () => {
    render(<ComicsPortal />);
    fireEvent.click(await screen.findByRole("button", { name: /Review queue/ }));
    fireEvent.change(await screen.findByLabelText("Choose the picture to redraw"), {
      target: { files: [picture("original.png")] },
    });
    await waitFor(() => expect(h.jobs).toHaveLength(1));
  };
  const land = async () => {
    await act(async () => h.jobs[0].resolve(art("new")));
    await settle();
  };

  beforeEach(() => {
    h.auth = owner;
    hold = null;
    listed = [
      story({
        ep: 7,
        panels: [
          panel({ alt: "first guess", needsReview: true }),
          panel({ alt: "", needsReview: true }),
        ],
      }),
    ];
    // A server that keeps what it is sent, and moves the story's version on.
    let saves = 0;
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method !== "PATCH") return original(url, init);
      await hold;
      saves += 1;
      listed = [
        {
          ...listed[0],
          ...JSON.parse(String(init.body)),
          updatedAt: `2026-11-01T0${saves}:30:00.000Z`,
        },
      ];
      return respond({ story: listed[0] });
    });
  });

  it("saves what was typed while the picture was on its way", async () => {
    await redraw();
    await type("Typed during the upload");
    await land();
    expect(screen.getByText("Credit moved.")).toBeInTheDocument();
    expect(listed[0].panels[0]).toMatchObject({
      pathFull: "new.full",
      alt: "Typed during the upload",
    });
    press("Skip");
    press("Previous");
    expect(await box()).toHaveValue("Typed during the upload");
  });

  it("keeps words typed after the save had left", async () => {
    let letGo = () => {};
    hold = new Promise((resolve) => (letGo = resolve));
    await redraw();
    await type("Half a");
    await land();
    await type("Half a sentence, finished");
    letGo();
    await screen.findByText("Credit moved.");
    expect(listed[0].panels[0].alt).toBe("Half a");
    press("Skip");
    press("Previous");
    expect(await box()).toHaveValue("Half a sentence, finished");
  });

  it("leaves a panel described and marked meanwhile as it is", async () => {
    await redraw();
    press("Skip");
    await type("Second panel, carefully described");
    press("Save and mark reviewed");
    await waitFor(() => expect(listed[0].panels[1].needsReview).toBe(false));
    await land();
    expect(listed[0].panels[0]).toMatchObject({ pathFull: "new.full", needsReview: true });
    expect(listed[0].panels[1]).toMatchObject({
      alt: "Second panel, carefully described",
      needsReview: false,
    });
  });

  it("reads the story again when it may have changed in another view", async () => {
    await redraw();
    press("Stories");
    listed = [
      {
        ...listed[0],
        panels: [listed[0].panels[0], panel({ alt: "Described in the form" })],
        updatedAt: T1,
      },
    ];
    await land();
    expect(listed[0].panels.map((p) => p.alt)).toEqual(["first guess", "Described in the form"]);
    expect(listed[0].panels[0].pathFull).toBe("new.full");
  });

  it("keeps the words of a panel that was skipped as a draft", async () => {
    await redraw();
    await type("Not finished");
    press("Skip");
    await land();
    expect(listed[0].panels[0]).toMatchObject({ pathFull: "new.full", alt: "first guess" });
    press("Previous");
    expect(await box()).toHaveValue("Not finished");
  });

  it("holds the box while the panel is being marked, since it's about to leave", async () => {
    let letGo = () => {};
    hold = new Promise((resolve) => (letGo = resolve));
    render(<ComicsPortal />);
    fireEvent.click(await screen.findByRole("button", { name: /Review queue/ }));
    await type("All of it");
    press("Save and mark reviewed");
    expect(await box()).toHaveAttribute("readonly");
    letGo();
    expect(await screen.findByText(/panel 2/)).toBeInTheDocument();
    expect(await box()).not.toHaveAttribute("readonly");
    expect(listed[0].panels[0]).toMatchObject({ alt: "All of it", needsReview: false });
  });
});

describe("the review queue's reads", () => {
  it("reads whole only the stories with panels waiting, from the list's counts", async () => {
    h.auth = owner;
    listed = [
      story({ ep: 27 }),
      story({ ep: 28, panels: [panel({ needsReview: true }), panel({ needsReview: true })] }),
      story({ ep: 29 }),
    ];
    render(<ComicsPortal />);
    expect(await screen.findByRole("button", { name: "Review queue (2)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Review queue/ }));
    expect(await screen.findByText(/episode 28, From the server, panel 1/)).toBeInTheDocument();
    const reads = fetchSpy.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes("full=1") || /stories\/\d+$/.test(url));
    expect(reads).toEqual(["/api/comics/stories?full=1&from=28&to=28"]);
  });

  it("says so, and can try again, when a story can't be read", async () => {
    h.auth = owner;
    listed = [story({ ep: 28, panels: [panel({ needsReview: true })] })];
    let failing = true;
    const original = workingFetch();
    fetchSpy.mockImplementation(async (url: string, init?: RequestInit) =>
      failing && url.includes("full=1")
        ? respond({ error: "service_unavailable" }, 503)
        : original(url, init)
    );
    render(<ComicsPortal />);
    fireEvent.click(await screen.findByRole("button", { name: /Review queue/ }));
    expect(await screen.findByText(/couldn.t save that just now/)).toBeInTheDocument();
    failing = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("textbox", { name: /What this panel shows/ })).toBeVisible();
  });
});

describe("an import picking up where it stopped", () => {
  const folder = () =>
    [
      [`Batch/editorial/${SCRIPTS}`, "[]"],
      ["Batch/art/N001_P1.png", "x"],
    ].map(([path, body]) => {
      const file = new File([body], path.split("/").pop()!);
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    });

  it("reads whole the stories it made before, by source id, wherever they've moved", async () => {
    h.auth = owner;
    // AAW-N001 was planned as 27 but a reorder has moved it to 35; 27 holds nothing now.
    listed = [story({ ep: 35, sourceId: "AAW-N001" }), story({ ep: 36, sourceId: "AAW-N900" })];
    render(<ImportClient />);
    fireEvent.change(screen.getByLabelText("Choose the folder"), { target: { files: folder() } });
    fireEvent.click(await screen.findByRole("button", { name: "Start the import" }));
    expect(await screen.findByText(/1 already finished/)).toBeInTheDocument();
    const reads = fetchSpy.mock.calls.map(([url]) => String(url));
    expect(reads).toContain("/api/comics/stories?full=1&from=35&to=35");
    expect(reads.filter((url) => url.includes("full=1"))).toHaveLength(1);
    expect(methodCalls("POST")).toEqual([]);
    expect(h.jobs).toEqual([]);
  });
});

describe("choosing a folder for an import", () => {
  const weeklyFolder = () =>
    [
      [`Batch/editorial/${SCRIPTS}`, "[]"],
      ["Batch/art/N001_P1.png", "x"],
    ].map(([path, body]) => {
      const file = new File([body], path.split("/").pop()!);
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    });

  const choose = async (input: HTMLElement, files: File[]) => {
    fireEvent.change(input, { target: { files } });
    await screen.findByRole("button", { name: "Start the import" });
  };

  it("can be repeated with the same folder", async () => {
    h.auth = owner;
    render(<ImportClient />);
    const input = screen.getByLabelText("Choose the folder") as HTMLInputElement;
    const values: string[] = [];
    Object.defineProperty(input, "value", {
      configurable: true,
      get: () => "",
      set: (v: string) => values.push(v),
    });
    await choose(input, weeklyFolder());
    expect(values).toContain("");
  });

  it("stays ready to try again after a dropped connection", async () => {
    h.auth = owner;
    const working = workingFetch();
    fetchSpy.mockImplementation(async () => {
      throw new Error("offline");
    });
    render(<ImportClient />);
    await choose(screen.getByLabelText("Choose the folder"), weeklyFolder());
    fireEvent.click(screen.getByRole("button", { name: "Start the import" }));
    expect(await screen.findByText(/No connection/)).toBeInTheDocument();
    expect(screen.queryByText(/Can.t import this/)).toBeNull();

    fetchSpy.mockImplementation(working);
    fireEvent.click(screen.getByRole("button", { name: "Start the import" }));
    await waitFor(() => expect(h.jobs).toHaveLength(1));
    expect(screen.queryByText(/No connection/)).toBeNull();
    // The rest of the run isn't the point: it started again.
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await act(async () => h.jobs[0].reject(new Error("stop")));
    await screen.findByRole("button", { name: "Run it again" });
  });
});

describe("the first release migration", () => {
  const sql = readFileSync("supabase/migrations/0031_comic_first_released.sql", "utf8");

  it("records the first release however a write goes, and never clears it", () => {
    expect(sql).toMatch(/before insert or update on public\.comic_stories/);
    expect(sql).toMatch(/new\.first_released_at := old\.first_released_at/);
    expect(sql).toMatch(/old\.release_at <= now\(\)/);
    expect(sql).toMatch(/new\.release_at <= now\(\)/);
  });

  it("backfills what's already out", () => {
    expect(sql).toMatch(/update public\.comic_stories\s+set first_released_at = release_at/);
  });

  it("keeps a once-released story out of the reorder under the lock", () => {
    const check = sql.slice(sql.indexOf("with locked as"), sql.indexOf("for update"));
    expect(check).toMatch(/first_released_at is null/);
    expect(check).toMatch(/release_at is null or release_at > now\(\)/);
  });

  it("stays closed to everyone but the service role", () => {
    expect(sql).toMatch(
      /revoke all on function public\.comic_reorder_queue[\s\S]*from public, anon, authenticated/
    );
    expect(sql).toMatch(
      /grant execute on function public\.comic_reorder_queue[\s\S]*to service_role/
    );
    expect(sql).toMatch(
      /revoke all on function public\.comic_stories_keep_first_release[\s\S]*from public, anon, authenticated/
    );
  });

  it("adds the column the owner routes read", () => {
    expect(sql).toMatch(/add column if not exists first_released_at timestamptz/);
  });
});

describe("the portal's requests", () => {
  it("take a success whose body was cut off as no answer", async () => {
    fetchSpy.mockImplementation(async () => new Response('{"stories":[', { status: 200 }));
    const failure = await portalApi.listStories().catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(PortalError);
    expect((failure as PortalError).status).toBe(0);
  });

  it("still say what status a refusal had when its body was cut off", async () => {
    fetchSpy.mockImplementation(async () => new Response("{", { status: 503 }));
    const failure = await portalApi.listStories().catch((err: unknown) => err);
    expect((failure as PortalError).status).toBe(503);
    expect((failure as PortalError).message).toBe("The server answered 503.");
  });
});
