// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import manifest from "@/app/manifest";
import { SHARED_CACHE, deleteLocalDatabases } from "@/lib/utils/local-databases";
import { sharedNotes, takeShared } from "@/lib/whiteboard/shared-in";

const ORIGIN = "https://agile.test";
const SOURCE = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");

/** The browser's caches, as the worker and the page both see them. */
function fakeCaches() {
  const all = new Map<string, Map<string, Response>>();
  const abs = (key: Request | string) =>
    new URL(typeof key === "string" ? key : key.url, ORIGIN).href;
  return {
    has: async (name: string) => all.has(name),
    delete: async (name: string) => all.delete(name),
    keys: async () => Array.from(all.keys()),
    open: async (name: string) => {
      const cache = all.get(name) ?? new Map<string, Response>();
      all.set(name, cache);
      return {
        put: async (key: string, value: Response) => void cache.set(abs(key), value),
        match: async (key: Request | string) => cache.get(abs(key))?.clone(),
        keys: async () => Array.from(cache.keys()).map((url) => new Request(url)),
      };
    },
  };
}

function phone() {
  const caches = fakeCaches();
  vi.stubGlobal("caches", caches);
  const listeners = new Map<string, (event: unknown) => void>();
  const network = vi.fn();
  new Function("self", "caches", "fetch", SOURCE)(
    {
      location: { origin: ORIGIN },
      addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
    },
    caches,
    network
  );
  return {
    caches,
    network,
    post: async (path: string, form: FormData) => {
      let answer: Promise<Response> | undefined;
      listeners.get("fetch")!({
        request: new Request(`${ORIGIN}${path}`, { method: "POST", body: form }),
        respondWith: (a: Promise<Response>) => (answer = a),
      });
      return answer && (await answer);
    },
  };
}

const form = (fields: Record<string, string>, photos: File[] = []) => {
  const out = new FormData();
  for (const [name, value] of Object.entries(fields)) out.append(name, value);
  for (const photo of photos) out.append("photos", photo);
  return out;
};
const picture = (name: string, bytes = "jpeg") => new File([bytes], name, { type: "image/jpeg" });

afterEach(() => void vi.unstubAllGlobals());

describe("sharing to Canvas from another app", () => {
  it("offers Canvas in the phone's share menu for photos, links and words", () => {
    const target = manifest().share_target as unknown as {
      action: string;
      method: string;
      enctype: string;
      params: { files: { name: string; accept: string[] }[] };
    };
    expect(target).toMatchObject({
      action: "/canvas?shared=1",
      method: "POST",
      enctype: "multipart/form-data",
      params: { title: "title", text: "text", url: "url" },
    });
    expect(target.params.files).toEqual([{ name: "photos", accept: ["image/*"] }]);
  });

  it("hands the photos and the words to the board, once, without the server", async () => {
    const p = phone();
    const { action } = manifest().share_target as { action: string };
    const answer = await p.post(
      action,
      form({ title: "Whiteboard", text: "" }, [picture("wall 1.jpg", "one"), picture("wall 2.jpg")])
    );
    expect(answer!.status).toBe(303);
    expect(answer!.headers.get("Location")).toBe(`${ORIGIN}/canvas?shared=1`);
    expect(p.network).not.toHaveBeenCalled();

    const got = await takeShared();
    expect(got!.photos.map((f) => [f.name, f.type])).toEqual([
      ["wall 1.jpg", "image/jpeg"],
      ["wall 2.jpg", "image/jpeg"],
    ]);
    expect(await got!.photos[0].text()).toBe("one");
    expect(got!.notes).toEqual(["Whiteboard"]);
    expect(await p.caches.has(SHARED_CACHE)).toBe(false);
    expect(await takeShared()).toBeNull();
  });

  it("drops a share that was never taken for the next one", async () => {
    const p = phone();
    await p.post("/canvas?shared=1", form({}, [picture("old.jpg"), picture("older.jpg")]));
    await p.post("/canvas?shared=1", form({ text: "New" }));
    expect(await takeShared()).toEqual({ photos: [], notes: ["New"] });
  });

  it("goes with the rest when the browser's data is erased", async () => {
    const p = phone();
    await p.post("/canvas?shared=1", form({}, [picture("badge.jpg")]));
    deleteLocalDatabases();
    await vi.waitFor(async () => expect(await p.caches.has(SHARED_CACHE)).toBe(false));
    expect(await takeShared()).toBeNull();
  });

  it("leaves every other post to the network", async () => {
    const p = phone();
    expect(await p.post("/canvas", form({ text: "x" }))).toBeUndefined();
    expect(await p.post("/api/health?shared=1", form({ text: "x" }))).toBeUndefined();
  });

  it("takes nothing where there's nothing, or no cache to look in", async () => {
    phone();
    expect(await takeShared()).toBeNull();
    vi.stubGlobal("caches", undefined);
    expect(await takeShared()).toBeNull();
  });
});

describe("shared words as notes", () => {
  it("makes a list a note a line, and a link one note with its title", () => {
    expect(sharedNotes({ text: "Milk\n\n Eggs \nBread" })).toEqual(["Milk", "Eggs", "Bread"]);
    expect(sharedNotes({ title: "Scrum Guide", url: "https://scrumguides.org" })).toEqual([
      "Scrum Guide https://scrumguides.org",
    ]);
  });

  it("says a thing once, however often the app does", () => {
    expect(
      sharedNotes({
        title: "Scrum Guide",
        text: "Scrum Guide\nhttps://scrumguides.org",
        url: "https://scrumguides.org",
      })
    ).toEqual(["Scrum Guide https://scrumguides.org"]);
    expect(sharedNotes({})).toEqual([]);
  });
});
