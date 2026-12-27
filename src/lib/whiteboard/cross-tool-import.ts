/**
 * Cross-tool import — seed a whiteboard from existing toolkit data.
 *
 * Each importer takes the source-tool entities + a target boardId and
 * returns ready-to-add `WhiteboardObject`s. The receiver calls
 * `upsertWhiteboardObjects` to land them.
 *
 * Imported objects carry a `sourceRef = { tool, entityId }` back-pointer
 * so a future "sync" feature could re-import / push updates.
 */

import type { Rect } from "@/lib/geometry/bbox";
import type {
  WhiteboardObject,
  WhiteboardSticky,
  WhiteboardFrame,
  Story,
  Risk,
  Okr,
} from "@/lib/stores/workspace-types";
import { STICKY_PALETTE } from "./templates";
import { treeLayout, gridLayout } from "./layout";
import { wbId } from "./clipboard";
import { stickyContent } from "./paste-text";
import { isRichHtml } from "./plain-lines";
import { noteText } from "./search";
import { krPercent } from "@/lib/okrs/progress";

const now = () => new Date().toISOString();
const id = () => wbId();

/** Hard cap on an imported OKR's title. Every sticky's text is capped by
 * stickyContent too: the peer-validator enforces MAX_TEXT_LEN (50 000) on
 * text fields, and anything larger would be imported locally but rejected
 * the moment realtime tries to replicate it. */
const IMPORT_TITLE_CAP = 2_000;

/**
 * Per-call z-counter factory. Previously a module-level `zCursor` with
 * a `resetZ()` call at the head of each importer made the z-sequence
 * unsafe under concurrent imports — Promise.all([importFromRetro(...),
 * importFromStories(...)]) would have one importer reset() mid-way
 * through the other's emission, producing overlapping z values.
 *
 * Per-call factory eliminates the shared state. Each importer creates a
 * fresh counter on entry; nothing leaks between invocations. */
function makeZ(): () => number {
  let z = 1;
  return () => z++;
}

/**
 * `sourceRef.tool` of what an import draws around its items: a lane, a cell
 * of the risk matrix, the Jira kanban. Imported again, the same one is
 * filled instead of a second drawn over it (canvas/lib/import-place).
 */
export const IMPORT_PART_TOOL = "import";

/**
 * Import retro cards as stickies arranged into 4-corner Mad/Sad/Glad/Action
 * frames, color-coded by category. Pulls cards from the in-tool retro
 * state — passed in as a generic `{ category, title }[]` so we don't have
 * to depend on the retro tool's internal shape here.
 */
export function importFromRetro(
  boardId: string,
  cards: { category: "mad" | "sad" | "glad" | "action" | string; title: string; id?: string }[]
): WhiteboardObject[] {
  const z = makeZ();
  const out: WhiteboardObject[] = [];
  const frames: Record<string, { x: number; y: number; color: string }> = {
    mad: { x: 80, y: 80, color: "#fca5a5" },
    sad: { x: 760, y: 80, color: "#fbcfe8" },
    glad: { x: 80, y: 540, color: "#bef264" },
    action: { x: 760, y: 540, color: "#a5f3fc" },
  };
  const frameW = 640,
    frameH = 440;

  for (const cat of Object.keys(frames) as (keyof typeof frames)[]) {
    const f = frames[cat];
    const fr: WhiteboardFrame = {
      id: id(),
      boardId,
      type: "frame",
      x: f.x,
      y: f.y,
      w: frameW,
      h: frameH,
      z: z(),
      label: cat.charAt(0).toUpperCase() + cat.slice(1),
      fill: f.color + "33",
      version: 1,
      updatedAt: now(),
      createdAt: now(),
    };
    out.push(fr);
  }

  // Lay out stickies in a 3-col grid inside each frame.
  const grouped: Record<string, typeof cards> = {};
  const unknownCategories = new Set<string>();
  for (const c of cards) {
    const isKnown = c.category in frames;
    if (!isKnown) unknownCategories.add(c.category);
    // Unknown categories spill into the "action" frame so they're not lost,
    // but we surface the spillover to the dev console so an out-of-sync
    // retro tool (new category type added) doesn't silently dump everything
    // into "action" forever.
    const k = isKnown ? c.category : "action";
    if (!grouped[k]) grouped[k] = [];
    grouped[k].push(c);
  }
  if (unknownCategories.size > 0) {
    // eslint-disable-next-line no-console
    console.warn(
      "[canvas] importFromRetro: unknown card categories spilled into 'action':",
      Array.from(unknownCategories).join(", ")
    );
  }
  for (const k of Object.keys(grouped)) {
    const f = frames[k] ?? frames.action;
    grouped[k].forEach((c, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const sticky: WhiteboardSticky = {
        id: id(),
        boardId,
        type: "sticky",
        x: f.x + 24 + col * 200,
        y: f.y + 60 + row * 160,
        w: 180,
        h: 140,
        z: z(),
        // Capped by stickyContent. The peer-validator's 50k ceiling
        // rejects oversized text at replication; truncating
        // here keeps local and remote behaviour consistent. A retro
        // card whose title is the entire transcript shouldn't blow up
        // every other user's board.
        content: stickyContent(c.title ?? ""),
        color: f.color,
        version: 1,
        updatedAt: now(),
        createdAt: now(),
        sourceRef: c.id ? { tool: "retro", entityId: c.id } : undefined,
      };
      out.push(sticky);
    });
  }
  return out;
}

/**
 * What an imported story's sticky says. Shared with the live refresh in
 * canvas-client, which rewrites a sticky only while it still says just
 * this (`saysStory`).
 */
export function storyStickyText(story: { title: string; points?: number }): string {
  // Capped by stickyContent. The peer-validator already enforces a
  // 50_000-char ceiling on text fields; a runaway Story.title (e.g.
  // a description pasted into the wrong field) would otherwise be
  // imported locally but refused to replicate.
  return stickyContent(story.title + (story.points ? ` · ${story.points}pt` : ""));
}

/**
 * Whether `content` still says just what a sticky made from `story` does,
 * however it is saved: as `storyStickyText` writes it, or in the editor's
 * paragraph, or as an earlier version of the site wrote it (a title with an
 * "&" as it is, "· 0pt" for no points). Bold or a list is somebody's work on
 * it, as other words are.
 */
export function saysStory(content: string, story: { title: string; points?: number }): boolean {
  if (content === storyStickyText(story)) return true;
  const onlyParagraphs = isRichHtml(content) && !/<(?!\/?p>)/i.test(content);
  const words = onlyParagraphs ? noteText(content) : content;
  const { title, points } = story;
  if (!points && words === title) return true;
  return points !== undefined && words === `${title} · ${points}pt`;
}

/**
 * Import stories on a swimlane: rows = status (backlog/todo/inprogress/review/done).
 *
 * Stories with a status outside the known set fall back to "backlog" so
 * none are silently dropped — previously a typo in the source data or a
 * new status value would vanish into a never-rendered bucket.
 */
/**
 * Build a fast (tool, entityId) → existing-id lookup so repeated imports
 * can REUSE the existing sticky's id rather than minting fresh ids
 * (which previously stacked a second set of stickies on every re-import,
 * leaving 2×, 3×, … the originals).
 *
 * Stickies only, which is all these importers make. A card linked to the
 * same story is someone's card, or a Sprint board's or Story map's own:
 * writing the sticky over it lost the card, or the sticky.
 *
 * Pass the current board's whiteboardObjects in via `existing`.
 */
function buildReuseMap(
  existing: readonly WhiteboardObject[] | undefined,
  tool: string
): Map<string, { id: string; version: number }> {
  // R11-fix: carry the existing object's version so re-imports can
  // emit `version: existing.version + 1`. The previous shape returned
  // only the id; re-imports emitted `version: 1` and peer LWW rejected
  // them (incoming v=1 vs peer's v=47 from intervening edits → re-import
  // appeared to succeed locally but never replicated).
  const m = new Map<string, { id: string; version: number }>();
  if (!existing) return m;
  for (const o of existing) {
    if (o.type === "sticky" && o.sourceRef?.tool === tool && o.sourceRef.entityId) {
      m.set(o.sourceRef.entityId, { id: o.id, version: o.version });
    }
  }
  return m;
}

export function importFromStories(
  boardId: string,
  stories: readonly Story[],
  existing?: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const z = makeZ();
  const out: WhiteboardObject[] = [];
  // R10-deferred: idempotent re-import — keyed by (tool="story", entityId=s.id).
  // Existing stickies are upserted in place so positions / colors set
  // by the importer change, but ids stay stable (so cross-tool sync,
  // comments pinned to the sticky, undo-stack snapshots all survive
  // a re-import).
  const reuse = buildReuseMap(existing, "story");
  const stages: Story["status"][] = ["backlog", "todo", "in_progress", "review", "done"];
  const knownStages = new Set<string>(stages);
  const stageW = 240;
  const buckets: Record<string, Story[]> = {};
  const unknownStatuses = new Set<string>();
  for (const s of stories) {
    const stage = knownStages.has(s.status) ? s.status : "backlog";
    if (!knownStages.has(s.status)) unknownStatuses.add(s.status);
    (buckets[stage] = buckets[stage] ?? []).push(s);
  }
  if (unknownStatuses.size > 0) {
    // eslint-disable-next-line no-console
    console.warn(
      "[canvas] importFromStories: stories with unknown status routed to 'backlog':",
      Array.from(unknownStatuses).join(", ")
    );
  }
  // Every lane as tall as the fullest one needs.
  const most = Math.max(...stages.map((stage) => buckets[stage]?.length ?? 0));
  const stageH = Math.max(700, 60 + most * 130);
  stages.forEach((stage, i) => {
    out.push({
      id: id(),
      boardId,
      type: "frame",
      x: 80 + i * stageW,
      y: 80,
      w: stageW - 16,
      h: stageH,
      z: z(),
      label: stage.replace("_", " "),
      fill: "#1e293b22",
      version: 1,
      updatedAt: now(),
      createdAt: now(),
      sourceRef: { tool: IMPORT_PART_TOOL, entityId: `story:${stage}` },
    });
  });
  stages.forEach((stage, i) => {
    (buckets[stage] ?? []).forEach((s, j) => {
      const content = storyStickyText(s);
      // R10-deferred: reuse existing id when present → upsert replaces
      // the existing sticky instead of stacking a new one.
      // R11-fix: when reusing, bump version off the existing version so
      // peer LWW accepts the re-imported state. The previous unconditional
      // `version: 1` was silently rejected by every peer that had already
      // edited the sticky (their existing.version > 1).
      const reuseEntry = reuse.get(s.id);
      out.push({
        id: reuseEntry?.id ?? id(),
        boardId,
        type: "sticky",
        x: 80 + i * stageW + 16,
        y: 140 + j * 130,
        w: stageW - 48,
        h: 110,
        z: z(),
        content,
        color: STICKY_PALETTE[i % STICKY_PALETTE.length],
        version: reuseEntry ? reuseEntry.version + 1 : 1,
        updatedAt: now(),
        createdAt: now(),
        sourceRef: { tool: "story", entityId: s.id },
      });
    });
  });
  return out;
}

/** One cell of the risk matrix to the next, board px. */
const RISK_CELL = 140;

/** Where `n` notes go in a cell of the matrix, from its corner: side by side, none on another. */
export function riskSlots(n: number): Rect[] {
  const gap = 4;
  const cols = n <= 2 ? 1 : Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const w = (RISK_CELL - 20 - gap * (cols - 1)) / cols;
  const h = (RISK_CELL - 20 - gap * (rows - 1)) / rows;
  return Array.from({ length: n }, (_, k) => ({
    x: 8 + (k % cols) * (w + gap),
    y: 8 + Math.floor(k / cols) * (h + gap),
    w,
    h,
  }));
}

/**
 * Import risks onto a 5×5 P × I matrix. Same coordinates as the
 * `risk-matrix` template so users can also start from the template and
 * import later.
 */
export function importFromRisks(
  boardId: string,
  risks: readonly Risk[],
  existing?: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const z = makeZ();
  const out: WhiteboardObject[] = [];
  // R10-deferred: idempotent re-import — reuse sticky ids keyed by
  // (tool="risk", entityId=r.id). The grid cells carry a sourceRef of
  // their own (IMPORT_PART_TOOL), so the canvas reuses them too.
  const reuse = buildReuseMap(existing, "risk");
  const cell = RISK_CELL;
  // Grid cells (same as risk-matrix template, but boardId attached).
  for (let p = 0; p < 5; p++) {
    for (let i = 0; i < 5; i++) {
      const score = (p + 1) * (5 - i);
      const fill = score >= 15 ? "#ef444433" : score >= 8 ? "#f59e0b33" : "#10b98133";
      out.push({
        id: id(),
        boardId,
        type: "rect",
        x: 200 + p * cell,
        y: 60 + i * cell,
        w: cell - 4,
        h: cell - 4,
        z: z(),
        fill,
        stroke: "#475569",
        strokeWidth: 1,
        version: 1,
        updatedAt: now(),
        createdAt: now(),
        sourceRef: { tool: IMPORT_PART_TOOL, entityId: `risk:${p + 1}:${5 - i}` },
      });
    }
  }
  // Place each risk as a small sticky inside its cell.
  const cells = new Map<string, { p: number; i: number; risks: Risk[] }>();
  for (const r of risks) {
    // `Math.max(1, Math.min(5, NaN))` is NaN — without the explicit
    // Number.isFinite gate, a risk whose probability/impact came in as
    // null/undefined/string would land at coordinate `NaN`, which the
    // canvas renderer silently drops. Default to centre (3) so unsized
    // risks still show up on the matrix where the user can fix them.
    const pRaw = Number.isFinite(r.probability) ? (r.probability as number) : 3;
    const iRaw = Number.isFinite(r.impact) ? (r.impact as number) : 3;
    const p = Math.max(1, Math.min(5, pRaw)) - 1;
    const i = 5 - Math.max(1, Math.min(5, iRaw));
    const at = cells.get(`${p}:${i}`) ?? { p, i, risks: [] };
    at.risks.push(r);
    cells.set(`${p}:${i}`, at);
  }
  for (const { p, i, risks: inCell } of Array.from(cells.values())) {
    const slots = riskSlots(inCell.length);
    inCell.forEach((r, n) => {
      const reuseEntry = reuse.get(r.id);
      out.push({
        id: reuseEntry?.id ?? id(),
        boardId,
        type: "sticky",
        x: 200 + p * cell + slots[n].x,
        y: 60 + i * cell + slots[n].y,
        w: slots[n].w,
        h: slots[n].h,
        z: z(),
        // Cap title — matches the importFromRetro/Stories truncation.
        content: stickyContent(r.title ?? ""),
        color: r.status === "closed" ? "#9ca3af" : "#fde68a",
        // R11-fix: bump off existing version so peer LWW accepts the update.
        version: reuseEntry ? reuseEntry.version + 1 : 1,
        updatedAt: now(),
        createdAt: now(),
        sourceRef: { tool: "risk", entityId: r.id },
      });
    });
  }
  return out;
}

/** Import OKRs as a tree: Objective at top, Key Results as children below. */
export function importFromOkrs(
  boardId: string,
  okrs: readonly Okr[],
  existing?: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const z = makeZ();
  const out: WhiteboardObject[] = [];
  // R10-deferred: idempotent re-import. OKRs emit one sticky per
  // Objective (entityId=o.id) AND one per KR (entityId=kr.id).
  // Reuse map covers both since they share the tool="okr" namespace.
  const reuse = buildReuseMap(existing, "okr");
  // Build node + parent maps for treeLayout.
  const nodes: { id: string; w: number; h: number }[] = [];
  const parents: Record<string, string | null> = {};
  const labels: Record<string, string> = {};

  // Track the composite-node id ↔ (okrId, krId) so we can correlate
  // back to the real source entities when emitting sourceRef. Storing
  // the composite key directly as `entityId` made the sourceRef
  // un-reversible — given just "abc__xyz" we couldn't tell which half
  // was the okr id and which was the kr id. We now store both halves
  // in extras, with `entityId` set to the original kr.id (or o.id for
  // objectives) so round-trip lookups against the OKR tool still work.
  const compositeToParts = new Map<string, { okrId: string; krId: string | null }>();
  for (const o of okrs) {
    nodes.push({ id: o.id, w: 260, h: 100 });
    parents[o.id] = null;
    // Cap label length so a paste-into-objective doesn't blow up the
    // sticky content. Matches the other importer caps.
    labels[o.id] = (o.objective ?? "").slice(0, IMPORT_TITLE_CAP);
    compositeToParts.set(o.id, { okrId: o.id, krId: null });
    for (const kr of o.keyResults) {
      const krId = `${o.id}__${kr.id}`;
      nodes.push({ id: krId, w: 220, h: 90 });
      parents[krId] = o.id;
      compositeToParts.set(krId, { okrId: o.id, krId: kr.id });
      // The OKR page's progress (baseline → target, either way, clamped),
      // so a card never reads differently from the tool it came from.
      const pct = krPercent(kr);
      labels[krId] = `${(kr.title ?? "").slice(0, IMPORT_TITLE_CAP)}\n${pct}%`;
    }
  }
  const layout = treeLayout(nodes, parents, { rowGap: 80, colGap: 32 });

  // Map composite-id → emitted-sticky-id so connectors find the right
  // endpoint. Without this we re-scanned `out.find(...)` twice per
  // connector, an O(n²) call that's slow on 100-KR imports.
  const compositeToStickyId = new Map<string, string>();

  for (const n of nodes) {
    const pos = layout[n.id];
    const isObjective = parents[n.id] === null;
    const parts = compositeToParts.get(n.id);
    // R10-deferred: idempotent — reuse existing sticky id when the
    // sourceRef entity is already on the board. Composite-to-sticky
    // map is rebuilt so connectors use the SAME ids whether
    // fresh-imported or re-imported.
    const entityId = parts?.krId ?? parts?.okrId ?? n.id;
    const reuseEntry = reuse.get(entityId);
    const stickyId = reuseEntry?.id ?? id();
    compositeToStickyId.set(n.id, stickyId);
    out.push({
      id: stickyId,
      boardId,
      type: "sticky",
      x: pos.x,
      y: pos.y,
      w: n.w,
      h: n.h,
      z: z(),
      content: stickyContent(labels[n.id]),
      color: isObjective ? "#a5f3fc" : "#bef264",
      fontSize: isObjective ? 16 : 14,
      // R11-fix: bump off existing version so peer LWW accepts the update.
      version: reuseEntry ? reuseEntry.version + 1 : 1,
      updatedAt: now(),
      createdAt: now(),
      sourceRef: {
        tool: "okr",
        entityId,
      },
    });
  }
  // Add connectors from each Objective to its KRs.
  for (const o of okrs) {
    for (const kr of o.keyResults) {
      const krId = `${o.id}__${kr.id}`;
      const fromStickyId = compositeToStickyId.get(o.id);
      const toStickyId = compositeToStickyId.get(krId);
      if (!fromStickyId || !toStickyId) continue;
      const fromNode = { id: fromStickyId };
      const toNode = { id: toStickyId };
      out.push({
        id: id(),
        boardId,
        type: "connector",
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        z: z(),
        fromId: fromNode.id,
        toId: toNode.id,
        fromAnchor: "bottom",
        toAnchor: "top",
        routing: "orthogonal",
        arrowEnd: true,
        stroke: "#94a3b8",
        strokeWidth: 2,
        version: 1,
        updatedAt: now(),
        createdAt: now(),
      });
    }
  }
  // Avoid the unused-import lint warning while keeping the import explicit
  // about which helpers we use.
  void gridLayout;
  return out;
}
