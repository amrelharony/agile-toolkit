/**
 * The generic workspace.wardley_map actions keep the page's coordinate rule
 * (and tool.wardley_map's): each component's evolution and visibility from
 * 0 to 1 (#309's shared metric rule). create and update used to take
 * evolution 7 or visibility -3. A write is judged on the components it adds
 * and the coordinates it changes, so a map stored with an older value can
 * still be edited.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(),
    serverUpsertEntity: vi.fn(async () => {}),
    serverGetEntity: vi.fn(async () => null),
    serverVersionedUpdate: vi.fn(),
  };
});

import { registry } from "@/lib/actions/registry";
import { makeContext } from "@/lib/actions/context";
import * as serverStore from "@/lib/actions/server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WardleyComponent, WardleyMap } from "@/lib/stores/workspace-types";
import { METRIC_MESSAGES } from "@/lib/metrics/validate";
import "@/lib/actions/workspace";

const get = vi.mocked(serverStore.serverGetEntity);
const upsert = vi.mocked(serverStore.serverUpsertEntity);

const tab = () => makeContext("u", "agent");
const mcp = () => makeContext("u", "mcp");

const create = registry.resolve("workspace.wardley_map.create")!;
const update = registry.resolve("workspace.wardley_map.update")!;

const MSG = METRIC_MESSAGES.fraction;
const kettle: WardleyComponent = { id: "c1", name: "Kettle", evolution: 0.2, visibility: 0.9 };
/** Stored before the rule: a map that holds it must stay editable. */
const legacy: WardleyComponent = { id: "c2", name: "Power", evolution: 7, visibility: -3 };
const map = (...components: WardleyComponent[]): WardleyMap => ({
  id: "wm",
  components,
  links: [],
});
const stored = () => useWorkspaceStore.getState().wardleyMaps ?? [];

beforeEach(() => {
  useWorkspaceStore.setState({ wardleyMaps: [] });
  get.mockReset();
  get.mockResolvedValue(null);
  upsert.mockReset();
  upsert.mockResolvedValue();
});

describe("workspace.wardley_map.create — refuses a coordinate outside 0 to 1", () => {
  const bad = { ...kettle, evolution: 7, visibility: -3 };

  it("in the tab, saving nothing", async () => {
    await expect(create.handler({ entity: map(bad) }, tab())).rejects.toThrow(
      `invalid_metric: components c1 evolution: ${MSG}; components c1 visibility: ${MSG} Nothing was saved.`
    );
    expect(stored()).toEqual([]);
  });

  it("over MCP, saving nothing", async () => {
    await expect(
      create.mcpHandler!({ entity: map({ ...kettle, visibility: 1.5 }) }, mcp())
    ).rejects.toThrow(`invalid_metric: components c1 visibility: ${MSG} Nothing was saved.`);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("still creates a map whose coordinates are 0 to 1, the ends included", async () => {
    const edges = { id: "c3", name: "Edge", evolution: 0, visibility: 1 };
    await expect(create.handler({ entity: map(kettle, edges) }, tab())).resolves.toEqual({
      id: "wm",
    });
    expect(stored()[0].components).toEqual([kettle, edges]);
  });

  it("names the rule in the action's description", () => {
    expect(create.description).toMatch(/evolution and visibility from 0 to 1/);
    expect(update.description).toMatch(/evolution and visibility from 0 to 1/);
  });
});

describe("workspace.wardley_map.update — refuses a bad coordinate it sets, keeps old maps editable", () => {
  it("in the tab: a coordinate moved out of range is refused", async () => {
    useWorkspaceStore.setState({ wardleyMaps: [map(kettle)] });
    await expect(
      update.handler({ id: "wm", patch: { components: [{ ...kettle, evolution: 1.2 }] } }, tab())
    ).rejects.toThrow(`invalid_metric: components c1 evolution: ${MSG} Nothing was saved.`);
    expect(stored()[0].components).toEqual([kettle]);
  });

  it("over MCP: a new component out of range is refused", async () => {
    get.mockResolvedValue(map(kettle));
    await expect(
      update.mcpHandler!(
        { id: "wm", patch: { components: [kettle, { ...legacy, id: "c9" }] } },
        mcp()
      )
    ).rejects.toThrow(
      `invalid_metric: components c9 evolution: ${MSG}; components c9 visibility: ${MSG} Nothing was saved.`
    );
    expect(upsert).not.toHaveBeenCalled();
  });

  it("an update that leaves a bad stored coordinate as it is goes through, in the tab and over MCP", async () => {
    useWorkspaceStore.setState({ wardleyMaps: [map(kettle, legacy)] });
    const renamed = { ...kettle, name: "Electric kettle" };
    await expect(
      update.handler({ id: "wm", patch: { components: [renamed, legacy] } }, tab())
    ).resolves.toEqual({ updated: true });
    expect(stored()[0].components).toEqual([renamed, legacy]);

    get.mockResolvedValue(map(kettle, legacy));
    const links = [{ id: "l1", fromId: "c1", toId: "c2" }];
    await expect(update.mcpHandler!({ id: "wm", patch: { links } }, mcp())).resolves.toEqual({
      updated: true,
    });
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it("but a stored bad coordinate that the update changes must come into range", async () => {
    useWorkspaceStore.setState({ wardleyMaps: [map(kettle, legacy)] });
    await expect(
      update.handler(
        { id: "wm", patch: { components: [kettle, { ...legacy, evolution: 6 }] } },
        tab()
      )
    ).rejects.toThrow(`invalid_metric: components c2 evolution: ${MSG} Nothing was saved.`);
    await expect(
      update.handler(
        {
          id: "wm",
          patch: { components: [kettle, { ...legacy, evolution: 0.6, visibility: 0.4 }] },
        },
        tab()
      )
    ).resolves.toEqual({ updated: true });
  });
});
