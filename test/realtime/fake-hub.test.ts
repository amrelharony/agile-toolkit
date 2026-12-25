import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LATENCY_MS, fakeHub } from "./fake-hub";

/** The in-memory Realtime the tests with several people run on. */

const NAME = "visitor:retro:ABCDEFGHJKMN";
const person = (id: string) => {
  const peer = fakeHub.client.channel(NAME, { config: { presence: { key: id } } });
  const heard: string[] = [];
  peer.on("presence", { event: "sync" }, () =>
    heard.push(Object.keys(peer.presenceState()).join())
  );
  peer.on("broadcast", { event: "hello" }, () => heard.push("hello"));
  peer.subscribe((s) => {
    if (s === "SUBSCRIBED") void peer.track({ id });
  });
  return { peer, heard };
};

beforeEach(() => {
  vi.useFakeTimers();
  fakeHub.reset();
});
afterEach(() => vi.useRealTimers());

describe("the in-memory Realtime", () => {
  it("brings what is sent, and who is there, a moment later", () => {
    const ana = person("ana");
    const ben = person("ben");
    void ana.peer.send({ event: "hello", payload: {} });
    vi.advanceTimersByTime(LATENCY_MS - 1);
    expect(ben.heard).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(ben.heard).toEqual(["ana,ben", "ana,ben", "hello"]);
    expect(ana.heard).not.toContain("hello");
  });

  it("keeps what was on its way when a test ended out of the next one", () => {
    const ana = person("ana");
    vi.advanceTimersByTime(LATENCY_MS);
    // The end of a test: its people leave.
    void ana.peer.send({ event: "hello", payload: {} });
    void ana.peer.untrack();
    fakeHub.reset();
    const ben = person("ben");
    ben.heard.length = 0;
    vi.advanceTimersByTime(LATENCY_MS);
    // Ben hears that he is there himself, once.
    expect(ben.heard).toEqual(["ben"]);
  });
});
