/**
 * Naming a teammate's change (Canvas round 2, PR 11). A patch carries its
 * sender's room id; presence keys people by the id they joined with,
 * which on /canvas stays a device's placeholder when a sign-in resolves
 * after the board opened. Presence now carries the room id too, so the
 * undo's "1 kept: Sam changed it" finds Sam by either.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import {
  personName,
  useBoardPeopleStore,
  usePublishBoardPeople,
  type BoardPerson,
} from "@/app/(tools)/canvas/lib/board-people";
import { undoStepText } from "@/app/(tools)/canvas/hooks/use-undo-feedback";
import { sanitizeCanvasPresence } from "@/lib/whiteboard/use-canvas-presence";

afterEach(() => {
  cleanup();
  useBoardPeopleStore.setState({ people: new Map(), byRoomId: new Map(), key: "" });
});

const me: BoardPerson = { id: "dev-me", name: "Mo", color: "#00f0ff", roomId: "acct-me" };
const sam: BoardPerson = { id: "dev-sam", name: "Sam", color: "#34d399", roomId: "acct-sam" };

describe("a teammate found by the id their patches carry", () => {
  it("names Sam by his presence id and by his room id", () => {
    renderHook(() => usePublishBoardPeople([sam], me));
    expect(personName("dev-sam")).toBe("Sam");
    expect(personName("acct-sam")).toBe("Sam");
    expect(personName("acct-me")).toBe("Mo");
    expect(
      undoStepText(
        {
          label: "moved a sticky",
          restored: ["a"],
          kept: [{ id: "b", by: "acct-sam" }],
          changed: true,
        },
        "undo",
        personName
      )
    ).toBe("Undone: moved a sticky · 1 kept: Sam changed it");
  });

  it("never lets a claimed room id stand for someone else's presence id", () => {
    const ana: BoardPerson = { id: "ana", name: "Ana", color: "#a78bfa" };
    const lee: BoardPerson = { id: "dev-lee", name: "Lee", color: "#f59e0b", roomId: "ana" };
    renderHook(() => usePublishBoardPeople([ana, lee], me));
    expect(personName("ana")).toBe("Ana");
  });

  it("presence keeps a peer's room id, and drops a spoofed or oversized one", () => {
    const base = { id: "dev-sam", name: "Sam", color: "#34d399" };
    expect(sanitizeCanvasPresence({ ...base, roomId: "acct-sam" })?.roomId).toBe("acct-sam");
    expect(sanitizeCanvasPresence({ ...base, roomId: "acct\u202Esam" })?.roomId).toBeUndefined();
    expect(sanitizeCanvasPresence({ ...base, roomId: "x".repeat(201) })?.roomId).toBeUndefined();
    expect(sanitizeCanvasPresence({ ...base, roomId: 7 })?.roomId).toBeUndefined();
  });
});
