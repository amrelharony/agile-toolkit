/**
 * tool.hundred_dollar_test.* — the confirm cards of its writes.
 *
 *   1. set_allocation names the item and what it gets, capped like the page
 *   2. record_round names the round's day, its people and the items that
 *      got the most money, by their text, never their ids
 *   3. remove_round names the round as the saved rounds list does
 *
 * Each card is null where the action would refuse, and reads without
 * writing anything.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverDeleteEntity: vi.fn(async () => {}),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
  };
});

import { registry } from "@/lib/actions/registry";
import { dateWords } from "@/lib/actions/confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AllocationRound, PrioritizationItem } from "@/lib/stores/workspace-types";
import { allocationOf } from "@/lib/hundred-dollar/allocation";
import { todayLocalISO } from "@/lib/utils/formatters";

import "@/lib/actions/tools/hundred-dollar-test";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

const row = (id: string, title: string, allocation?: number): PrioritizationItem => ({
  id,
  framework: "hundred-dollar",
  title,
  ...(allocation === undefined ? {} : { score: allocation }),
  fields: allocation === undefined ? {} : { allocation },
  status: "open",
  updatedAt: "2026-10-01T09:00:00.000Z",
});

const ROWS = () => [row("a", "Search", 70), row("b", "Exports"), row("c", "Themes")];

const rounds = () => useWorkspaceStore.getState().allocationRounds ?? [];

const detail = async (verb: string, p: Record<string, unknown>) => {
  const action = registry.get(`tool.hundred_dollar_test.${verb}`)!;
  return action.confirmDetail!(action.paramsSchema.parse(p) as never);
};

const run = async <T>(verb: string, p: Record<string, unknown>) =>
  (await registry.get(`tool.hundred_dollar_test.${verb}`)!.handler(p, ctx())) as T;

beforeEach(() => {
  useWorkspaceStore.setState({ prioritizations: ROWS(), allocationRounds: [] });
});

describe("set_allocation's confirm card", () => {
  it("names the item and the amount it gets, capped like the page, null for an unknown item", async () => {
    expect(await detail("set_allocation", { id: "b", amount: 20 })).toBe(
      "Item: “Exports” · Amount: $20"
    );
    // $70 is on Search already: Exports can get $30 at most.
    expect(await detail("set_allocation", { id: "b", amount: 50 })).toBe(
      "Item: “Exports” · Amount: $30, not $50"
    );
    expect(await detail("set_allocation", { id: "nope", amount: 5 })).toBeNull();
    // The card reads the plan only: nothing is written.
    const b = (useWorkspaceStore.getState().prioritizations ?? []).find((r) => r.id === "b");
    expect(allocationOf(b)).toBeNull();
  });
});

describe("record_round's confirm card", () => {
  it("names the round's day, its people and the items that got the most money", async () => {
    expect(await detail("record_round", { totals: { a: 300, b: 200, c: 100 }, people: 6 })).toBe(
      `Round of ${dateWords(todayLocalISO())} · People: 6 · Most money to: “Search”, “Exports” and 1 more`
    );
    expect(
      await detail("record_round", {
        totals: { a: 0, b: 400, c: 200 },
        people: 6,
        date: "2026-10-20",
      })
    ).toBe(`Round of ${dateWords("2026-10-20")} · People: 6 · Most money to: “Exports”, “Themes”`);
    expect(
      await detail("record_round", {
        splits: [{ a: 50, b: 50 }, { a: 100 }, { c: 100 }],
        date: "2026-10-20",
      })
    ).toBe(
      `Round of ${dateWords("2026-10-20")} · People: 3 · Most money to: “Search”, “Themes” and 1 more`
    );
    // The card reads the plan only: nothing is saved.
    expect(rounds()).toEqual([]);
  });

  it("is null wherever record_round refuses", async () => {
    const refused = [
      // Fewer than 3 people.
      { totals: { a: 200 }, people: 2 },
      // A split that isn't exactly $100.
      { splits: [{ a: 50, b: 30 }, { a: 100 }, { b: 100 }] },
      // An item the test doesn't have.
      { totals: { z: 300 }, people: 3 },
      // Both splits and totals, or neither.
      { splits: [{ a: 100 }], totals: { a: 100 }, people: 1 },
      {},
      // Totals that can't come from these people.
      { totals: { a: 300, b: 200, c: 50 }, people: 6 },
      // A day in the future.
      { totals: { a: 300 }, people: 3, date: "2099-01-01" },
    ];
    for (const p of refused) {
      expect(await detail("record_round", p), JSON.stringify(p)).toBeNull();
      expect(await run<{ saved: boolean }>("record_round", p), JSON.stringify(p)).toMatchObject({
        saved: false,
      });
    }
    // One item only: a round needs two.
    useWorkspaceStore.setState({ prioritizations: [row("a", "Search")] });
    expect(await detail("record_round", { totals: { a: 300 }, people: 3 })).toBeNull();
  });
});

describe("remove_round's confirm card", () => {
  it("names the round by its day, its people and how it was counted, null for an unknown round", async () => {
    const saved = await run<{ saved: boolean; id: string }>("record_round", {
      totals: { a: 300, b: 200, c: 100 },
      people: 6,
      date: "2026-10-20",
    });
    expect(saved.saved).toBe(true);
    const day = dateWords("2026-10-20");
    expect(await detail("remove_round", { id: saved.id })).toBe(
      `Round of ${day} · People: 6 · Entered by hand`
    );
    const [stored] = rounds();
    const live: AllocationRound = { ...stored, id: "allocationRound_live", source: "room" };
    // A Buy-a-Feature round isn't the $100 Test's: remove_round refuses it.
    const other: AllocationRound = { ...stored, id: "allocationRound_baf", tool: "buy-a-feature" };
    useWorkspaceStore.setState({ allocationRounds: [stored, live, other] });
    expect(await detail("remove_round", { id: live.id })).toBe(
      `Round of ${day} · People: 6 · Live`
    );
    expect(await detail("remove_round", { id: "nope" })).toBeNull();
    expect(await detail("remove_round", { id: other.id })).toBeNull();
    // The card reads only: every round is still there.
    expect(rounds()).toHaveLength(3);
  });
});
