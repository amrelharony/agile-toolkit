/**
 * Earlier versions of a board: what's kept, for how long, with each photo
 * once, and everything gone when the browser's data is cleared.
 */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_KEPT,
  boxesOf,
  forgetBoard,
  forgetMissingBoards,
  keepVersion,
  keepVersions,
  listVersions,
  openVersion,
  signOf,
  versionDiff,
  type VersionReason,
} from "@/lib/whiteboard/board-versions";
import { BOARD_VERSIONS_DB, deleteLocalDatabases } from "@/lib/utils/local-databases";
import { frameFixture, imageFixture, stickyFixture } from "./object-fixtures";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const BOARD = "b1";
const note = (id: string, version = 1) => stickyFixture({ id, boardId: BOARD, version });
const photo = (id: string, fill: string) =>
  imageFixture({ id, boardId: BOARD, src: `data:image/webp;base64,${fill.repeat(5_000)}` });

/** How many photos the database holds. */
const photos = () =>
  new Promise<number>((resolve) => {
    const open = indexedDB.open(BOARD_VERSIONS_DB);
    open.onsuccess = () => {
      const count = open.result.transaction("pictures").objectStore("pictures").count();
      count.onsuccess = () => {
        open.result.close();
        resolve(count.result);
      };
    };
  });

beforeEach(async () => {
  await forgetBoard(BOARD);
  await forgetBoard("b2");
});

describe("keeping a version", () => {
  it("gives the board back as it was, photos too", async () => {
    const board = [note("a"), photo("p", "A")];
    const kept = await keepVersion(BOARD, board, "opened", { now: NOW });
    expect(kept).toMatchObject({ why: "opened", count: 2, at: NOW });
    expect(await openVersion(kept!.id)).toEqual(board);
    expect(await listVersions(BOARD)).toHaveLength(1);
    expect(await listVersions("b2")).toEqual([]);
  });

  it("keeps nothing when nothing changed", async () => {
    await keepVersion(BOARD, [note("a")], "opened", { now: NOW });
    expect(await keepVersion(BOARD, [note("a")], "work", { now: NOW + 1 })).toBeNull();
    expect(await keepVersion(BOARD, [note("a", 2)], "work", { now: NOW + 2 })).not.toBeNull();
  });

  it("keeps a photo once however many versions it's in, and drops it with the last", async () => {
    await keepVersion(BOARD, [photo("p", "A")], "opened", { now: NOW });
    await keepVersion(BOARD, [photo("p", "A"), note("a")], "work", { now: NOW + 1 });
    await keepVersion("b2", [photo("q", "B")], "work", { now: NOW + 2 });
    expect(await photos()).toBe(2);
    await forgetBoard(BOARD);
    expect(await photos()).toBe(1);
    expect(await listVersions("b2")).toHaveLength(1);
  });

  it("forgets a board that has been missing for a month, not one that just is", async () => {
    await keepVersion("b2", [note("a")], "work", { now: NOW });
    await forgetMissingBoards([BOARD], NOW + DAY);
    expect(await listVersions("b2")).toHaveLength(1);
    await forgetMissingBoards([BOARD, "b2"], NOW + 40 * DAY);
    expect(await listVersions("b2")).toHaveLength(1);
    await forgetMissingBoards([BOARD], NOW + 40 * DAY);
    expect(await listVersions("b2")).toEqual([]);
  });

  it("goes when the browser's data is cleared, and starts anew", async () => {
    const kept = await keepVersion(BOARD, [note("a")], "work", { now: NOW });
    deleteLocalDatabases();
    await new Promise((r) => setTimeout(r, 20));
    expect(await listVersions(BOARD)).toEqual([]);
    expect(await openVersion(kept!.id)).toBeNull();
    expect(await keepVersion(BOARD, [note("a")], "work", { now: NOW })).not.toBeNull();
  });
});

describe("keepVersions", () => {
  const v = (age: number, why: VersionReason = "work") => ({
    id: `${why}${age}`,
    at: NOW - age,
    why,
  });
  it("keeps all of two hours, then one an hour, then one a day", () => {
    const recent = [v(1 * MIN), v(11 * MIN), v(21 * MIN)];
    const sameHour = [v(5 * HOUR + 5 * MIN), v(5 * HOUR + 15 * MIN)];
    const sameDay = [v(3 * DAY + HOUR), v(3 * DAY + 2 * HOUR)];
    const kept = keepVersions([...recent, ...sameHour, ...sameDay], NOW);
    expect(recent.every((x) => kept.has(x.id))).toBe(true);
    expect(sameHour.map((x) => kept.has(x.id))).toEqual([true, false]);
    expect(sameDay.map((x) => kept.has(x.id))).toEqual([true, false]);
  });

  it("an hour keeps the one from before a lot was deleted", () => {
    const later = v(5 * HOUR + 5 * MIN);
    const before = v(5 * HOUR + 15 * MIN, "deleted");
    expect(Array.from(keepVersions([later, before], NOW))).toEqual([before.id]);
  });

  it("never more than a board's share", () => {
    const many = Array.from({ length: 200 }, (_, i) => v(i * 30_000));
    const kept = keepVersions(many, NOW);
    expect(kept.size).toBe(MAX_KEPT);
    expect(kept.has(many[0].id)).toBe(true);
  });
});

describe("what a version says of itself", () => {
  it("its sign changes with any change, and not with the order", () => {
    const [a, b] = [note("a"), note("b")];
    expect(signOf([a, b])).toBe(signOf([b, a]));
    expect(signOf([a, note("b", 2)])).not.toBe(signOf([a, b]));
    expect(signOf([a])).not.toBe(signOf([a, b]));
  });

  it("its difference from the board now", () => {
    expect(
      versionDiff([note("a"), note("b"), note("c")], [note("a"), note("b", 4), note("d")])
    ).toEqual({
      added: 1,
      changed: 1,
      deleted: 1,
    });
  });

  it("its picture has the frames behind, and no more boxes than a phone can draw", () => {
    const frame = frameFixture({ id: "f", z: 50 });
    const { boxes, colors } = boxesOf([note("a"), frame, photo("p", "A")]);
    expect(colors[boxes[0][4]]).toBe("frame");
    expect(colors).toContain("photo");
    expect(boxesOf(Array.from({ length: 900 }, (_, i) => note(`n${i}`))).boxes.length).toBeLessThan(
      200
    );
  });
});
