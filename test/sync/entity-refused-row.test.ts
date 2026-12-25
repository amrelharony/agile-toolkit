/**
 * One entity the database won't take: too big, or with an id too long (from
 * an import or an agent). The rows go up in one request, which Postgres takes
 * or refuses whole, so that one entity kept its collection's every later
 * change in this browser. The others go up without it now.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { strictCloud, type StrictCloud } from "./strict-cloud";
import { makeEntityAdapter } from "@/lib/sync/entity-adapter";

const OWNER = "00000000-0000-0000-0000-000000000001";
const REFUSED = { code: "23514" };

interface Story {
  id: string;
  title: string;
}

const small = (id: string): Story => ({ id, title: `Story ${id}` });
/** Arabic is two bytes a letter: under the limit in letters, over it in bytes. */
const big = (id: string): Story => ({ id, title: "س".repeat(270_000) });

let cloud: StrictCloud;
let stories: Story[];

function setUp(first: Story[]) {
  stories = first;
  const adapter = makeEntityAdapter<Story>({
    kind: "workspace:story",
    getEntities: () => stories,
    setEntities: (next) => {
      stories = next;
    },
  });
  adapter.markDirty();
  /** What the owner does next, and the push that follows it. */
  const change = (next: Story[]) => {
    stories = next;
    adapter.markDirty();
    return adapter.push(cloud.client, OWNER);
  };
  return { change, push: () => adapter.push(cloud.client, OWNER) };
}

beforeEach(() => {
  window.localStorage.clear();
  cloud = strictCloud();
});

describe("an entity the database refuses", () => {
  it("doesn't keep the others out of the account", async () => {
    const long = small("a".repeat(65));
    const { push } = setUp([small("s1"), big("s2"), small("s3"), long]);
    // The engine still hears of it, and says so at the top of the page.
    await expect(push()).rejects.toMatchObject(REFUSED);
    expect(Array.from(cloud.held.keys())).toEqual(["s1", "s3"]);
    // All of them, the two that fit, and each of the others by itself.
    expect(cloud.writes).toEqual([4, 2, 1, 1]);
  });

  it("isn't sent again until it is changed, and the rest are", async () => {
    const { change, push } = setUp([small("s1"), big("s2")]);
    await expect(push()).rejects.toMatchObject(REFUSED);
    cloud.writes.length = 0;

    await expect(change([{ id: "s1", title: "Renamed" }, big("s2")])).rejects.toMatchObject(
      REFUSED
    );
    expect(cloud.writes).toEqual([1]);
    expect(cloud.held.get("s1")).toEqual({ id: "s1", title: "Renamed" });

    await change([{ id: "s1", title: "Renamed" }, small("s2")]);
    expect(cloud.writes).toEqual([1, 1]);
    expect(cloud.held.get("s2")).toEqual(small("s2"));
  });

  it("is over with when it is put back as it was, or deleted", async () => {
    const { change, push } = setUp([small("s1"), small("s2")]);
    await push();
    await expect(change([small("s1"), big("s2")])).rejects.toMatchObject(REFUSED);
    await change([small("s1"), small("s2")]);

    const long = small("a".repeat(65));
    await expect(change([small("s1"), small("s2"), long])).rejects.toMatchObject(REFUSED);
    await change([small("s1")]);
    // The other one's deletion went too, not refused along with the long id's.
    expect(cloud.held.get("s2")).toEqual({});
  });

  it("doesn't keep the others in the account when they are deleted together", async () => {
    const long = small("a".repeat(65));
    const { change } = setUp([small("s1"), small("s2"), long]);
    // Before the first push, so nothing has said yet that its id is too long.
    await change([small("s1")]);
    expect(cloud.held.get("s2")).toEqual({});
    expect(cloud.held.has(long.id)).toBe(false);
  });

  it("costs one request when the whole kind is refused", async () => {
    cloud.takesColons = false;
    const { push } = setUp([small("s1"), small("s2"), small("s3")]);
    await expect(push()).rejects.toMatchObject(REFUSED);
    expect(cloud.writes).toEqual([3]);
    expect(cloud.held.size).toBe(0);
  });
});
