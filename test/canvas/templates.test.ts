import { describe, expect, it } from "vitest";
import type { WhiteboardObject, WhiteboardFrame } from "@/lib/stores/workspace-types";
import { isValidObject, VALID_OBJECT_TYPES } from "@/lib/whiteboard/object-validator";
import { retroFormats } from "@/lib/constants/retro-formats";
import { STICKY_COLORS } from "@/app/(tools)/canvas/components/property-sections/shared";
import {
  STICKY_PALETTE,
  TEMPLATE_CATEGORIES,
  TEMPLATE_MUTED_INK,
  placeTemplate,
  savedTemplateCategory,
  templateBounds,
  templatePreview,
  type TemplateDef,
} from "@/lib/whiteboard/templates";
import {
  ALL_TEMPLATES,
  PLANNING_TEMPLATES,
  RETRO_TEMPLATES,
  columnPrompt,
  distinctPastels,
  getTemplate,
  pastelFor,
  templatesIn,
} from "@/lib/whiteboard/template-pack";
import { freehandFixture, lineFixture, stickyFixture } from "./object-fixtures";

/**
 * The built-in templates (W/templates, W/template-pack): every one has a
 * category the gallery files it under, builds only objects every peer
 * takes (made by lib/create-object, stamped by whoever applies it), and
 * the pack brings one retro per Retro-tool format plus the planning
 * boards. Lives in test/canvas with the rest of the board's tests.
 */

const T = "2026-12-14T09:00:00.000Z";
const AUTHOR = { id: "u1", name: "Sam" };

const built = (t: TemplateDef, z = 10): WhiteboardObject[] =>
  t.build({ boardId: "b1", author: AUTHOR, z, now: T });

const frames = (objects: readonly WhiteboardObject[]) =>
  objects.filter((o): o is WhiteboardFrame => o.type === "frame");

const centreIn = (o: WhiteboardObject, f: WhiteboardObject) => {
  const cx = o.x + o.w / 2;
  const cy = o.y + o.h / 2;
  return cx > f.x && cx < f.x + f.w && cy > f.y && cy < f.y + f.h;
};

const overlap = (a: WhiteboardObject, b: WhiteboardObject) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("every built-in template", () => {
  it("has a category the gallery files it under, and an id of its own", () => {
    const ids = new Set(TEMPLATE_CATEGORIES.map((c) => c.id));
    for (const t of ALL_TEMPLATES) expect(ids.has(t.category), t.id).toBe(true);
    expect(new Set(ALL_TEMPLATES.map((t) => t.id)).size).toBe(ALL_TEMPLATES.length);
    // Every category has something in it.
    for (const c of TEMPLATE_CATEGORIES) expect(templatesIn(c.id).length, c.id).toBeGreaterThan(0);
  });

  it("is listed in category order", () => {
    const order = TEMPLATE_CATEGORIES.map((c) => c.id);
    const seen = ALL_TEMPLATES.map((t) => order.indexOf(t.category));
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it("builds only objects every peer takes, made new by whoever applies it", () => {
    for (const t of ALL_TEMPLATES) {
      const objects = built(t);
      expect(objects.length, t.id).toBeGreaterThan(0);
      for (const o of objects) {
        expect(isValidObject(o), `${t.id} ${o.type}`).toBe(true);
        expect(VALID_OBJECT_TYPES.has(o.type), `${t.id} ${o.type}`).toBe(true);
        expect(o).toMatchObject({
          boardId: "b1",
          version: 1,
          createdAt: T,
          updatedAt: T,
          createdBy: "u1",
          createdByName: "Sam",
        });
        // Only a frame gives its new stickies a colour, and only a pastel.
        if (o.type === "frame" && o.stickyColor !== undefined) {
          expect(STICKY_PALETTE as readonly string[], t.id).toContain(o.stickyColor);
        } else {
          expect(o, t.id).not.toHaveProperty("stickyColor");
        }
      }
    }
  });

  it("stacks its objects from the z it's given, in order, with new ids each time", () => {
    for (const t of ALL_TEMPLATES) {
      const a = built(t, 7);
      expect(
        a.map((o) => o.z),
        t.id
      ).toEqual(a.map((_, i) => 7 + i));
      const b = built(t, 7);
      expect(b.some((o) => a.some((x) => x.id === o.id))).toBe(false);
    }
  });

  it("finds a template by id across the classic ones and the pack", () => {
    expect(getTemplate("retro-starfish")?.name).toBe("Starfish");
    expect(getTemplate("swimlane")?.category).toBe("diagrams");
    expect(getTemplate("sprint-goal")?.category).toBe("planning");
    expect(getTemplate("nope")).toBeUndefined();
  });
});

describe("the retro pack", () => {
  it("has one template per format the Retro tool knows, named after it", () => {
    for (const format of retroFormats) {
      const t = RETRO_TEMPLATES.find((x) => x.id === `retro-${format.id}`);
      expect(t, format.id).toBeTruthy();
      expect(t).toMatchObject({
        name: format.name,
        description: format.description,
        category: "retro",
      });
    }
    // The four corners the gallery always had stay, built the same way.
    expect(getTemplate("retro-4-corner")).toMatchObject({
      name: "Mad / Sad / Glad / Action",
      category: "retro",
    });
    expect(templatesIn("retro")).toHaveLength(retroFormats.length + 1);
  });

  it("tints a frame per column, with its icon, asks its question, and starts a blank note in its pastel", () => {
    for (const format of retroFormats) {
      const objects = built(getTemplate(`retro-${format.id}`)!);
      const fs = frames(objects);
      expect(
        fs.map((f) => f.label),
        format.id
      ).toEqual(format.columns.map((c) => `${c.icon} ${c.label}`));
      format.columns.forEach((column, i) => {
        expect(fs[i].fill).toBe(`${column.color}26`);
        // The question: quiet text at the column's top, not a note.
        const prompts = objects.filter((o) => o.type === "text" && centreIn(o, fs[i]));
        expect(prompts, `${format.id} ${column.key}`).toHaveLength(1);
        expect(prompts[0]).toMatchObject({
          content: columnPrompt(column),
          color: TEMPLATE_MUTED_INK,
        });
        const inside = objects.filter((o) => o.type === "sticky" && centreIn(o, fs[i]));
        expect(inside, `${format.id} ${column.key}`).toHaveLength(1);
        expect(inside[0]).toMatchObject({ content: "" });
        expect(STICKY_COLORS).toContain((inside[0] as { color: string }).color);
        // The stickies made in the column later take the same pastel.
        expect(fs[i].stickyColor).toBe((inside[0] as { color: string }).color);
        expect(inside[0].y).toBeGreaterThanOrEqual(prompts[0].y + prompts[0].h);
        expect(inside[0].y + inside[0].h).toBeLessThanOrEqual(fs[i].y + fs[i].h);
      });
      // No two columns on top of each other.
      fs.forEach((a, i) => fs.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)));
    }
  });

  it("gives every retro a header and a stopped 5-minute timer, and hides who wrote each note", () => {
    for (const t of templatesIn("retro")) {
      const objects = built(t);
      const texts = objects.filter((o) => o.type === "text").map((o) => o.content);
      expect(texts, t.id).toContain(t.name);
      expect(texts, t.id).toContain(t.description);
      const timers = objects.filter((o) => o.type === "timer");
      expect(timers, t.id).toHaveLength(1);
      expect(timers[0]).toMatchObject({ durationSec: 300, remainingSec: 300, running: false });
      expect(t.defaults).toEqual({ showAuthors: false });
    }
    // Other boards leave who wrote what to the board's own setting.
    for (const t of ALL_TEMPLATES.filter((x) => x.category !== "retro")) {
      expect(t.defaults?.showAuthors, t.id).toBeUndefined();
    }
  });

  it("asks a question for every column of every format", () => {
    for (const format of retroFormats) {
      for (const column of format.columns) {
        expect(columnPrompt(column), column.key).not.toMatch(/^What goes under/);
      }
    }
    expect(columnPrompt({ key: "x", label: "Kudos", color: "#fff", icon: "★" })).toBe(
      "What goes under Kudos?"
    );
  });

  it("gives each column its own pastel, even the Celebration Grid's six", () => {
    for (const format of retroFormats) {
      const objects = built(getTemplate(`retro-${format.id}`)!);
      const colours = objects.filter((o) => o.type === "sticky").map((o) => o.color);
      expect(new Set(colours).size, format.id).toBe(format.columns.length);
    }
  });

  it("lays the Celebration Grid out as what failed over what worked, and the Seismograph as bands", () => {
    const grid = frames(built(getTemplate("retro-celebration-grid")!));
    const byLabel = (end: string) => grid.find((f) => f.label?.endsWith(end))!;
    expect(byLabel("Mistake that hurt").x).toBe(byLabel("Mistake that turned out fine").x);
    expect(byLabel("Mistake that hurt").y).toBeLessThan(byLabel("Mistake that turned out fine").y);
    expect(byLabel("Experiment that failed").y).toBe(byLabel("Mistake that hurt").y);
    const bands = frames(built(getTemplate("retro-seismograph")!));
    expect(new Set(bands.map((f) => f.x)).size).toBe(1);
    expect(bands.map((f) => f.y)).toEqual([...bands.map((f) => f.y)].sort((a, b) => a - b));
  });
});

describe("pastelFor", () => {
  it("only ever gives one of the six sticky pastels the bar offers", () => {
    expect([...STICKY_PALETTE].sort()).toEqual([...STICKY_COLORS].sort());
    const colours = [
      ...retroFormats.flatMap((f) => f.columns.map((c) => c.color)),
      "#000000",
      "#ffffff",
      "#123",
      "#12345678",
      "#7c3aed",
      "#ec4899",
      "#84cc16",
      "#0ea5e9",
      "rgb(1, 2, 3)",
      "red",
      "",
      "not a colour",
    ];
    for (let i = 0; i < 360; i += 7) {
      colours.push(
        `#${Math.round(Math.abs(Math.sin(i)) * 0xffffff)
          .toString(16)
          .padStart(6, "0")}`
      );
    }
    for (const c of colours) expect(STICKY_COLORS, c).toContain(pastelFor(c));
    for (const c of distinctPastels(colours)) expect(STICKY_COLORS).toContain(c);
  });

  it("gives a colour the pastel of its hue", () => {
    expect(pastelFor("#00ff88")).toBe("#bef264"); // green: lime
    expect(pastelFor("#ef4444")).toBe("#fca5a5"); // red: coral
    expect(pastelFor("#00f0ff")).toBe("#a5f3fc"); // cyan: aqua
    expect(pastelFor("#f59e0b")).toBe("#fde68a"); // amber: yellow
    expect(pastelFor("#f97316")).toBe("#fde68a"); // orange: yellow
    expect(pastelFor("#a855f7")).toBe("#c4b5fd"); // purple: lavender
    expect(pastelFor("#ec4899")).toBe("#fbcfe8"); // pink: pink
  });

  it("keeps a pastel, and gives yellow for a grey or a colour it can't read", () => {
    expect(pastelFor("#FBCFE8")).toBe("#fbcfe8");
    expect(pastelFor("#64748b")).toBe("#fde68a");
    expect(pastelFor("transparent")).toBe("#fde68a");
  });

  it("hands out a free pastel when two columns lean to the same one", () => {
    expect(distinctPastels(["#00f0ff", "#60a5fa"])).toEqual(["#a5f3fc", "#c4b5fd"]);
    // Past six columns the pastels repeat.
    expect(distinctPastels(Array(7).fill("#00ff88"))).toHaveLength(7);
  });
});

describe("every pack board's columns", () => {
  it("ask what goes in them as quiet text, and never as a note the team would count or vote on", () => {
    for (const t of [...RETRO_TEMPLATES, ...PLANNING_TEMPLATES]) {
      const objects = built(t);
      for (const f of frames(objects)) {
        const inside = (type: string) => objects.filter((o) => o.type === type && centreIn(o, f));
        const blank = inside("sticky").filter((o) => o.type === "sticky" && o.content === "");
        // A frame of the board's own content (the goal, the Ready list) asks nothing.
        if (blank.length === 0) continue;
        const prompts = inside("text");
        expect(prompts, `${t.id} ${f.label}`).toHaveLength(1);
        expect(prompts[0]).toMatchObject({ color: TEMPLATE_MUTED_INK });
        expect(prompts[0].y + prompts[0].h, `${t.id} ${f.label}`).toBeLessThanOrEqual(blank[0].y);
        expect(blank[0].y + blank[0].h, `${t.id} ${f.label}`).toBeLessThanOrEqual(f.y + f.h);
      }
      // A note the pack places is blank, or the board's own words to fill in.
      for (const o of objects) {
        if (o.type === "sticky") expect(o.content, t.id).not.toMatch(/\?\s*$/);
      }
    }
  });
});

describe("the planning pack", () => {
  it("has a sprint goal, capacity, Definition of Ready, estimation ladder and refinement board", () => {
    expect(PLANNING_TEMPLATES.map((t) => [t.name, t.category])).toEqual([
      ["Sprint goal", "planning"],
      ["Team capacity", "planning"],
      ["Definition of Ready", "refinement"],
      ["Estimation ladder", "refinement"],
      ["Refinement", "refinement"],
    ]);
  });

  it("asks for confidence in the sprint goal, and sizes capacity in a table", () => {
    const goal = built(getTemplate("sprint-goal")!);
    expect(goal.find((o) => o.type === "voting")).toMatchObject({
      question: "How confident are we in this goal?",
      options: ["1", "2", "3", "4", "5"],
      votes: {},
      revealed: false,
    });
    const capacity = built(getTemplate("capacity")!);
    const table = capacity.find((o) => o.type === "table");
    expect(table).toMatchObject({ headerRow: true });
    expect((table as { rows: string[][] }).rows[0]).toEqual([
      "Team member",
      "Days available",
      "Focus %",
      "Capacity (days)",
    ]);
  });

  it("climbs the estimation ladder from 1 to 13 points, with a planning-poker vote", () => {
    const objects = built(getTemplate("estimation-ladder")!);
    const rungs = frames(objects).filter((f) => /point/.test(f.label ?? ""));
    expect(rungs.map((f) => f.label)).toEqual([
      "1 point",
      "2 points",
      "3 points",
      "5 points",
      "8 points",
      "13 points",
    ]);
    // Each rung taller than the last, standing on the same floor.
    rungs.slice(1).forEach((f, i) => expect(f.h).toBeGreaterThan(rungs[i].h));
    expect(new Set(rungs.map((f) => f.y + f.h)).size).toBe(1);
    expect(objects.find((o) => o.type === "voting")).toMatchObject({
      options: ["1", "2", "3", "5", "8", "13", "?", "☕"],
    });
  });

  it("refines a story card against questions, risks and split ideas, in a 10-minute timebox", () => {
    const objects = built(getTemplate("refinement")!);
    expect(objects.find((o) => o.type === "card")).toMatchObject({ title: "Story to refine" });
    expect(frames(objects).map((f) => f.label)).toEqual([
      "❓ Questions",
      "⚠ Risks",
      "✂ Split ideas",
    ]);
    expect(objects.find((o) => o.type === "timer")).toMatchObject({
      label: "Timebox",
      durationSec: 600,
    });
  });

  it("keeps the frames of every pack board apart", () => {
    for (const t of PLANNING_TEMPLATES) {
      const fs = frames(built(t));
      fs.forEach((a, i) => fs.slice(i + 1).forEach((b) => expect(overlap(a, b), t.id).toBe(false)));
    }
  });
});

describe("placing a template", () => {
  it("moves the lot so its top-left lands on the point, keeping its layout", () => {
    const objects = built(getTemplate("retro-starfish")!);
    const box = templateBounds(objects)!;
    const { objects: placed, bounds } = placeTemplate(objects, { x: 1000, y: -40 });
    expect(bounds).toEqual({ x: 1000, y: -40, w: box.w, h: box.h });
    placed.forEach((o, i) => {
      expect(o.x - objects[i].x).toBe(1000 - box.x);
      expect(o.y - objects[i].y).toBe(-40 - box.y);
      expect(o.id).toBe(objects[i].id);
    });
  });

  it("moves a pen stroke's points with it, and leaves a connector's placeholder alone", () => {
    const pen = freehandFixture({ id: "p", x: 10, y: 10, w: 20, h: 20, points: [10, 10, 30, 30] });
    const connector = {
      ...lineFixture("line", { id: "c" }),
      type: "connector",
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      fromId: "p",
      toId: "s",
    } as unknown as WhiteboardObject;
    const sticky = stickyFixture({ id: "s", x: 100, y: 50, w: 200, h: 100 });
    const { objects } = placeTemplate([pen, connector, sticky], { x: 0, y: 0 });
    expect(objects[0]).toMatchObject({ x: 0, y: 0, points: [0, 0, 20, 20] });
    expect(objects[1]).toMatchObject({ x: 0, y: 0, w: 0, h: 0 });
    expect(objects[2]).toMatchObject({ x: 90, y: 40 });
  });

  it("reads a line drawn backwards, and nothing for an empty template", () => {
    const line = lineFixture("line", { id: "l", x: 100, y: 100, w: -60, h: -30 });
    expect(templateBounds([line])).toEqual({ x: 40, y: 70, w: 60, h: 30 });
    expect(templateBounds([])).toBeNull();
    expect(placeTemplate([], { x: 5, y: 5 })).toEqual({ objects: [], bounds: null });
  });
});

describe("the gallery's previews", () => {
  it("build each template once and keep it", () => {
    for (const t of ALL_TEMPLATES.slice(0, 5)) {
      expect(templatePreview(t)).toBe(templatePreview(t));
      expect(templatePreview(t).every((o) => !o.createdBy)).toBe(true);
    }
  });
});

describe("a saved template's category", () => {
  it("is one of the gallery's, with the save form's old Strategy and Brainstorm under Discovery", () => {
    expect(savedTemplateCategory("retro")).toBe("retro");
    expect(savedTemplateCategory("refinement")).toBe("refinement");
    expect(savedTemplateCategory("strategy")).toBe("discovery");
    expect(savedTemplateCategory("brainstorm")).toBe("discovery");
    expect(savedTemplateCategory("custom")).toBeNull();
    expect(savedTemplateCategory(undefined)).toBeNull();
  });
});
