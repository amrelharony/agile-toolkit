/**
 * Reading Quick Vote's grid rounds (the 2×2 and XY plot, and pin on a
 * picture): a person's pair of answers is one spot, the answer to the
 * first question how far across (lowest on the left) and to the second how
 * far up (lowest at the bottom). A spot's joint cell is `across × P + up`,
 * as the vote kit's `jointIndex` counts it, so the kit's pair round keeps
 * the counts with no change of its own.
 *
 * Spot names and sentences, averages, the busiest spots, the item and
 * round sentences, and the round's Markdown in the grid's own orientation:
 * the page, its saved results, Amr's actions and the kit's grid views read
 * the same lines. Which sheets are drawn as grids is the kit's
 * `pair-layout.ts`.
 *
 * Pure and server-safe, with no imports: Amr's actions read saved results
 * through it in a visitor's tab and on the server.
 */

// ── Spots ────────────────────────────────────────────────────────────

/** One spot on the grid: answer indexes, across and up (0 = lowest). */
export interface GridSpot {
  across: number;
  up: number;
}

/** How a grid round is drawn: a 2×2 or XY plot, or a grid on a picture. */
export type GridLayout = "grid" | "picture";

/** The joint cell of a spot on a grid of `points` answers a side. */
export function spotIndex(spot: GridSpot, points: number): number {
  return spot.across * points + spot.up;
}

/** People at a spot. */
export function spotCount(joint: readonly number[], points: number, spot: GridSpot): number {
  return joint[spotIndex(spot, points)] ?? 0;
}

/**
 * A picture's spot as people count it on the screen: columns from the left,
 * rows from the top (the highest answer up is row 1).
 */
export function pictureSpot(spot: GridSpot, points: number): { column: number; row: number } {
  return { column: spot.across + 1, row: points - spot.up };
}

/**
 * A cell's accessible name, unique on its item's grid: "Across: High, up:
 * Low" on a grid, "Column 4 of 5, row 2 of 5" on a picture (whose answers
 * are only numbers, never shown as words).
 */
export function spotName(layout: GridLayout, answers: readonly string[], spot: GridSpot): string {
  const points = answers.length;
  if (layout === "picture") {
    const { column, row } = pictureSpot(spot, points);
    return `Column ${column} of ${points}, row ${row} of ${points}`;
  }
  return `Across: ${answers[spot.across] ?? ""}, up: ${answers[spot.up] ?? ""}`;
}

/** A spot in a sentence: "High across and Low up", or "row 2, column 4". */
export function spotText(layout: GridLayout, answers: readonly string[], spot: GridSpot): string {
  if (layout === "picture") {
    const { column, row } = pictureSpot(spot, answers.length);
    return `row ${row}, column ${column}`;
  }
  return `${answers[spot.across] ?? ""} across and ${answers[spot.up] ?? ""} up`;
}

// ── Reading a joint as a grid ────────────────────────────────────────

/**
 * Where an item sits on average, as answer indexes (0 = lowest, P − 1 =
 * highest), across and up; null with no answers.
 */
export function gridMeans(joint: readonly number[], points: number): GridSpot | null {
  let n = 0;
  let across = 0;
  let up = 0;
  for (let a = 0; a < points; a++) {
    for (let u = 0; u < points; u++) {
      const c = spotCount(joint, points, { across: a, up: u });
      n += c;
      across += c * a;
      up += c * u;
    }
  }
  return n > 0 ? { across: across / n, up: up / n } : null;
}

/** The busiest spots (several on a tie), with their count; [] with no answers. */
export function gridTop(
  joint: readonly number[],
  points: number
): (GridSpot & { count: number })[] {
  let top = 0;
  for (let i = 0; i < points * points; i++) top = Math.max(top, joint[i] ?? 0);
  if (top === 0) return [];
  const out: (GridSpot & { count: number })[] = [];
  // Picture order: from the top row down, each row left to right.
  for (let u = points - 1; u >= 0; u--) {
    for (let a = 0; a < points; a++) {
      if (spotCount(joint, points, { across: a, up: u }) === top) {
        out.push({ across: a, up: u, count: top });
      }
    }
  }
  return out;
}

/** An average answer as people read it: on the 1 to P scale, one decimal ("1.7"). */
export function averageText(meanIndex: number): string {
  return String(Math.round((meanIndex + 1) * 10) / 10);
}

function listJoin(items: readonly string[], word: "and" | "or"): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`;
}

/**
 * One item's grid in a sentence: "Most put it at High across and Low up (4
 * of 6)." or, on a picture, "Most taps: row 2, column 4 (5 of 9)."
 */
export function gridItemSummary(
  layout: GridLayout,
  answers: readonly string[],
  joint: readonly number[],
  responses: number
): string {
  const top = gridTop(joint, answers.length);
  if (responses === 0 || top.length === 0) return "No answers.";
  const spots = top.map((s) => spotText(layout, answers, s));
  const count = top[0].count;
  const of = top.length === 1 ? `(${count} of ${responses})` : `(${count} each, of ${responses})`;
  return layout === "picture"
    ? `Most taps: ${listJoin(spots, "and")} ${of}.`
    : `Most put it at ${listJoin(spots, "or")} ${of}.`;
}

/** An item of a grid round, as a revealed or saved result holds it. */
export interface GridItemResult {
  text: string;
  responses: number;
  /** Null: withheld (fewer answers than the round's minimum). */
  joint: readonly number[] | null;
}

/**
 * The revealed round's one-sentence verdict, as the kit's pair results say
 * it, naming what the round asks about: its items on a 2×2 or XY plot, its
 * questions on a picture ("…; every question has enough answers to show.").
 */
export function gridResultsVerdict(
  layout: GridLayout,
  revealed: readonly { joint: readonly number[] | null }[],
  ballots: number,
  minN: number
): string {
  const [one, many] = layout === "picture" ? ["question", "questions"] : ["item", "items"];
  const people = `${ballots} ${ballots === 1 ? "person" : "people"} answered`;
  const shown = revealed.filter((r) => r.joint !== null).length;
  if (shown === revealed.length) {
    return revealed.length === 1
      ? `${people}.`
      : `${people}; every ${one} has enough answers to show.`;
  }
  if (shown === 0) return `${people}, but no ${one} has the ${minN} answers it needs to show.`;
  return `${people}; ${shown} of ${revealed.length} ${many} have enough answers to show (${minN} or more).`;
}

/**
 * The round in one sentence, or null when no item has enough answers:
 *  - a picture: where most taps landed on its first shown question;
 *  - a 2×2 (two answers a side): the item the room agreed on most, and where;
 *  - an XY plot: the item highest on both scales, or the highest on each.
 */
export function gridRoundSummary(
  layout: GridLayout,
  answers: readonly string[],
  items: readonly GridItemResult[]
): string | null {
  const points = answers.length;
  const shown = items.filter(
    (x): x is GridItemResult & { joint: readonly number[] } => x.joint !== null && x.responses > 0
  );
  if (shown.length === 0) return null;
  if (layout === "picture") {
    const first = shown[0];
    const top = gridTop(first.joint, points);
    if (top.length === 0) return null;
    const where = listJoin(
      top.map((s) => spotText("picture", answers, s)),
      "and"
    );
    const on = items.length > 1 ? ` on “${first.text}”` : "";
    const of =
      top.length === 1
        ? `(${top[0].count} of ${first.responses})`
        : `(${top[0].count} each, of ${first.responses})`;
    return `Most taps${on}: ${where} ${of}.`;
  }
  if (points === 2) {
    // The item with the clearest answer: one busiest spot beats a tie, then
    // the biggest share of its answers.
    let best: {
      item: (typeof shown)[number];
      top: (GridSpot & { count: number })[];
      share: number;
    } | null = null;
    for (const item of shown) {
      const top = gridTop(item.joint, points);
      if (top.length === 0) continue;
      const share = top[0].count / item.responses / top.length;
      if (!best || share > best.share) best = { item, top, share };
    }
    if (!best) return null;
    const where = listJoin(
      best.top.map((s) => spotText("grid", answers, s)),
      "or"
    );
    const count = best.top[0].count;
    const of =
      best.top.length === 1
        ? `(${count} of ${best.item.responses})`
        : `(${count} each, of ${best.item.responses})`;
    return `Most put “${best.item.text}” at ${where} ${of}.`;
  }
  let across: { text: string; v: number } | null = null;
  let up: { text: string; v: number } | null = null;
  for (const item of shown) {
    const m = gridMeans(item.joint, points);
    if (!m) continue;
    if (!across || m.across > across.v) across = { text: item.text, v: m.across };
    if (!up || m.up > up.v) up = { text: item.text, v: m.up };
  }
  if (!across || !up) return null;
  return across.text === up.text
    ? `Highest on both: ${across.text}.`
    : `Highest across: ${across.text}; highest up: ${up.text}.`;
}

// ── Markdown ─────────────────────────────────────────────────────────

/** A closed grid round, as the kit's `PairRoundResult` holds it. */
export interface GridRoundResult {
  title: string;
  /** The question across (`first`) and up (`second`). */
  prompts: { first: string; second: string };
  answers: readonly string[];
  closedAt: string;
  minN: number;
  ballots: number;
  source: "live" | "facilitator";
  items: readonly (GridItemResult & { id: string })[];
}

/** Table cell text: one line, pipes escaped. */
function cell(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
}

const answersWord = (n: number) => `${n} ${n === 1 ? "answer" : "answers"}`;

/**
 * A grid round as Markdown, its tables the way the screen shows them (up
 * from the highest answer down, across from the lowest). A 2×2 or XY plot
 * starts with each item's averages; a picture names the picture with
 * `picture` (its name, or that it was the host's own and isn't kept).
 */
export function pairGridMarkdown(
  r: GridRoundResult,
  layout: GridLayout,
  opts: { picture?: string } = {}
): string {
  const points = r.answers.length;
  const how = r.source === "live" ? "answered anonymously in a live round" : "entered by hand";
  const thing = layout === "picture" ? "A question" : "An item";
  const lines = [
    `# ${cell(r.title)}`,
    "",
    `${r.ballots} ${r.ballots === 1 ? "person" : "people"} ${how}, ${r.closedAt.slice(0, 10)}. ` +
      `${thing} shows its results from ${r.minN} answers.`,
  ];
  if (layout === "grid") {
    lines.push("", `Across: ${cell(r.prompts.first)} Up: ${cell(r.prompts.second)}`);
    lines.push(
      "",
      `| Item | ${cell(r.prompts.first)} (average) | ${cell(r.prompts.second)} (average) | Most common |`,
      "| --- | ---: | ---: | --- |"
    );
    for (const item of r.items) {
      const m = item.joint ? gridMeans(item.joint, points) : null;
      if (!item.joint || !m) {
        lines.push(
          `| ${cell(item.text)} | Withheld | Withheld | ${answersWord(item.responses)}, fewer than ${r.minN} |`
        );
        continue;
      }
      const top = gridTop(item.joint, points);
      const common = top.map((s) => spotText("grid", r.answers, s)).join("; ");
      const count = top[0]?.count ?? 0;
      const of =
        top.length > 1 ? `${count} each, of ${item.responses}` : `${count} of ${item.responses}`;
      lines.push(
        `| ${cell(item.text)} | ${averageText(m.across)} of ${points} | ${averageText(m.up)} of ${points} | ${cell(common)} (${of}) |`
      );
    }
  } else if (opts.picture) {
    lines.push("", opts.picture);
  }
  r.items.forEach((item, i) => {
    lines.push("", `## ${i + 1}. ${cell(item.text)}`, "");
    if (!item.joint) {
      lines.push(`Withheld: ${answersWord(item.responses)}, fewer than ${r.minN}.`);
      return;
    }
    const joint = item.joint;
    lines.push(
      `${answersWord(item.responses)}. ${gridItemSummary(layout, r.answers, joint, item.responses)}`,
      ""
    );
    if (layout === "picture") {
      const cols = Array.from({ length: points }, (_, a) => String(a + 1));
      lines.push(
        `| Row / column | ${cols.join(" | ")} |`,
        `| --- | ${cols.map(() => "---:").join(" | ")} |`
      );
      for (let u = points - 1; u >= 0; u--) {
        const row = cols.map((_, a) => String(spotCount(joint, points, { across: a, up: u })));
        lines.push(`| ${points - u} | ${row.join(" | ")} |`);
      }
    } else {
      const labels = r.answers.map(cell);
      lines.push(
        `| Up ↓ / across → | ${labels.join(" | ")} |`,
        `| --- | ${labels.map(() => "---:").join(" | ")} |`
      );
      for (let u = points - 1; u >= 0; u--) {
        const row = labels.map((_, a) => String(spotCount(joint, points, { across: a, up: u })));
        lines.push(`| ${labels[u]} | ${row.join(" | ")} |`);
      }
    }
  });
  return `${lines.join("\n")}\n`;
}
