// @vitest-environment node
/**
 * The privacy page (/privacy) states facts about the site. Each one is checked
 * here against the place it comes from: the wording people are shown, the
 * limits the rooms enforce, the cookie lifetimes, the migrations, vercel.json,
 * lighthouserc.json and the middleware. If the site changes, a test here fails
 * until the page says the new thing.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { WEATHER_TTL_S, round1 } from "@/lib/agent/mascot/context/weather-server";
import { EMPTY_GUESTBOOK_DRAFT } from "@/lib/comics/guestbook";
import { EMPTY_LICENCE_DRAFT } from "@/lib/comics/licence";
import { getToolById } from "@/lib/constants/tools";
import { PROVIDER_IDS, PROVIDER_META } from "@/lib/llm/registry";
import { DEFAULT_MIN_N, presetMinN } from "@/lib/quick-vote/draft";
import { QUICK_VOTE_PRESETS } from "@/lib/quick-vote/presets";
import { ROOM_LENDERS, VISITOR_LIMITS, VISITOR_TOOLS } from "@/lib/realtime/visitor-rooms";
import { CSP_HOSTS, cspDirective } from "@/lib/site/csp.mjs";
import {
  ASSESSMENT_AI_SENDS,
  ASYNC_ESTIMATE_NOTICE,
  COACH_TALK_AI_LINE,
  COUNT_DISCLOSURE,
  GUESTBOOK_FORM_NOTE,
  ICEBREAKER_BINGO_NOTICE,
  ICEBREAKER_CLUES_NOTICE,
  KNOW_FILL_KEPT_LINE,
  KNOW_FILL_LINK_LINE,
  KNOW_FILL_NOTICE,
  LICENCE_FORM_NOTE,
  OWN_KEY_DISCLOSURE,
  PASS_DEVICE_NOTE,
  PATTERN_MATCH_AI_SENDS,
  PRACTICE_AI_LINE,
  QUIZ_DRAFT_AI_SENDS,
  QUIZ_ROOM_CHECKBOX,
  QUIZ_ROOM_CONSENT_TEXT,
  STORY_COUNT_DISCLOSURE,
  VISITOR_AI_KEPT,
  VISITOR_AI_SENT,
  VISITOR_ROOM_CONSENT_TEXT,
  VOICE_INPUT_DISCLOSURE,
  VOTE_ROOM_CONSENT_TEXT,
  WALL_ROOM_CONSENT_TEXT,
  YOUR_DATA_SAVED_HERE,
} from "@/lib/site/disclosures";
import { CONTACT_EMAIL, PRIVACY_PATH } from "@/lib/site/owner";
import {
  NO_ACCOUNT_LINE,
  RETENTION_LINE,
  accessibilityLines,
  hostingRegion,
  lighthouseGate,
  otherProcessors,
  ownKeyProviders,
  privacyRows,
  processors,
  securityChecks,
  securityHosts,
  type PrivacyRow,
} from "@/lib/site/privacy";
import { VIP_COOKIE_MAX_AGE } from "@/lib/vip/book-access";
import { VIP_HINT_MAX_AGE } from "@/lib/vip/constants";
import { middleware } from "@/middleware";

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const row = (id: string): PrivacyRow => {
  const found = privacyRows().find((r) => r.id === id);
  if (!found) throw new Error(`no "${id}" row`);
  return found;
};
/** Everything a row says, in one string. */
const said = (r: PrivacyRow) => [...r.leaves, ...r.kept].map((item) => item.text).join(" ");
/** The site's own words a row quotes. */
const quoted = (r: PrivacyRow) =>
  [...r.leaves, ...r.kept].filter((item) => item.says).map((item) => item.text);

function flags(rooms: boolean, ai: boolean) {
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", rooms ? "1" : "");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", ai ? "1" : "");
}

beforeEach(() => flags(true, true));
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the rows of the table", () => {
  it("has one row per part of the site, in reading order", () => {
    expect(privacyRows().map((r) => r.id)).toEqual([
      "tools",
      "comics-kudos",
      "weather",
      "rooms",
      "own-key",
      "amr-ai",
      "amr-voice",
      "licence",
      "guestbook",
      "book-link",
      "squad-invite",
    ]);
  });

  it("leaves out live rooms and Amr's AI when this build has them off", () => {
    flags(false, false);
    const ids = privacyRows().map((r) => r.id);
    expect(ids).not.toContain("rooms");
    expect(ids).not.toContain("amr-ai");
    expect(ids).not.toContain("amr-voice");
    expect(ids).toHaveLength(8);
    flags(true, false);
    expect(privacyRows().map((r) => r.id)).toContain("rooms");
    expect(privacyRows().map((r) => r.id)).not.toContain("amr-ai");
    expect(privacyRows().map((r) => r.id)).not.toContain("amr-voice");
    flags(false, true);
    expect(privacyRows().map((r) => r.id)).toContain("amr-ai");
    expect(privacyRows().map((r) => r.id)).toContain("amr-voice");
    expect(privacyRows().map((r) => r.id)).not.toContain("rooms");
  });

  it("gives every row a name, when it applies, what leaves and what is kept", () => {
    const parts = privacyRows().map((r) => r.part);
    expect(new Set(parts).size).toBe(parts.length);
    for (const r of privacyRows()) {
      expect(r.when.trim(), r.id).not.toBe("");
      expect(r.leaves.length, r.id).toBeGreaterThan(0);
      expect(r.kept.length, r.id).toBeGreaterThan(0);
      for (const item of [...r.leaves, ...r.kept]) {
        expect(item.text, r.id).toMatch(/^[A-Z].*\.$/);
        expect(`${item.says ?? ""}${item.text}`, r.id).not.toMatch(/[—–]/);
        if (item.says) expect(item.says, r.id).toMatch(/:$/);
      }
    }
  });

  it("says only the choices are choices: the first three rows need none", () => {
    for (const r of privacyRows()) {
      const chosen = /^Only /.test(r.when);
      expect(chosen, r.id).toBe(!["tools", "comics-kudos", "weather"].includes(r.id));
    }
  });
});

describe("each row, against the site", () => {
  it("the tools: nothing leaves, in the words of Your data", () => {
    // With Amr's AI on (as here), the Ask Amr button is the one way a tool sends anything.
    const tools = row("tools");
    expect(tools.leaves[0].text).toBe(
      "Nothing you type or make, unless you press Ask Amr in a tool. Then the content that button names goes to Amr's AI, as its row below says."
    );
    // The visitor route is the one a visitor's Ask Amr reaches, and it is metered
    // like the chat: the chat's own meter, each use a new turn. (The route test,
    // test/api/ai-tool-visitor-route.test.ts, checks the call itself.)
    const visitorRoute = read("src/app/api/ai/tool/visitor/route.ts");
    expect(visitorRoute).toContain('from "@/lib/visitor-ai/meter"');
    expect(visitorRoute).toContain("meterVisitor(admin, key, true)");
    flags(true, false);
    expect(row("tools").leaves[0].text).toBe("Nothing you type or make.");
    flags(true, true);
    // The pages someone opens from a facilitator's link, each as it reads when
    // the link names nobody (the estimator's page writes it that way itself).
    const unnamed = (text: string) => text.split("{name}").join("the facilitator");
    expect(quoted(tools)).toEqual([
      `${YOUR_DATA_SAVED_HERE}.`,
      unnamed(ASYNC_ESTIMATE_NOTICE),
      unnamed(KNOW_FILL_NOTICE),
      ICEBREAKER_BINGO_NOTICE,
      ICEBREAKER_CLUES_NOTICE,
    ]);
    // estimatorNotice(undefined) words it the same (test/site/disclosures.test.tsx).
    expect(read("src/app/(tools)/planning-poker/async/estimate-view.tsx")).toContain(
      'host?.trim() || "the facilitator"'
    );
    expect(said(tools)).not.toContain("{name}");
    expect(tools.leaves.map((l) => l.says)).toEqual(
      expect.arrayContaining([
        "Before an estimate without a meeting, the estimator's page says:",
        "On a Know Each Other fill-in page:",
      ])
    );
    // A fill-in link carries its questions after the #, like a Share link.
    expect(said(tools)).toContain(KNOW_FILL_LINK_LINE);
    expect(said(tools)).toContain(KNOW_FILL_KEPT_LINE);
    expect(said(tools)).toContain("backup file");
    // A Share link keeps the copy in the part after #, which a browser never sends.
    expect(said(tools)).toContain(
      "after the # sign, and browsers never send that part to a server"
    );
    const snapshot = read("src/lib/share/snapshot.ts");
    expect(snapshot).toContain("the URL *fragment* (`/s#s1.<payload>`)");
    expect(snapshot).toContain("Browsers never send the fragment");
  });

  it("comics and kudos: the two count notes, word for word, and where the pictures load from", () => {
    const comics = row("comics-kudos");
    expect(quoted(comics)).toEqual([COUNT_DISCLOSURE, STORY_COUNT_DISCLOSURE]);
    expect(said(comics)).toContain("load from the site's storage at Supabase");
    expect(comics.kept[0].text).toContain("no cookies, no account and no IP address");
    // The pictures' address is the Supabase project's public storage.
    expect(read("src/lib/comics/images.ts")).toContain("/storage/v1/object/public/");
    // The count adds to a month's total and keeps nothing else. The comment
    // says so; privacy-kept.test.ts proves it from the route and the table.
    expect(read("src/app/api/comics/hit/route.ts")).toContain(
      "No IP address or user agent reaches the database"
    );
  });

  it("Amr's weather: a rounded place, not stored, one answer reused for the area", () => {
    const weather = row("weather");
    expect(said(weather)).toContain("rounds it to about 11 km");
    // A tenth of a degree of latitude is about 11 km.
    expect(round1(30.0444)).toBe(30);
    expect(Math.round(0.1 * 111.32)).toBe(11);
    expect(WEATHER_TTL_S).toBe(900);
    expect(said(weather)).toContain("for 15 minutes");
    // The module's own account; privacy-kept.test.ts calls the route and
    // checks what it logs, asks Open-Meteo and answers.
    const server = read("src/lib/agent/mascot/context/weather-server.ts");
    expect(server).toContain("It isn't logged,");
    expect(server).toContain("stored or sent back");
    // The browser sends nothing with the request.
    expect(read("src/lib/agent/mascot/context/weather.ts")).toContain(
      'fetch("/api/mascot/weather", { signal: opts.signal })'
    );
  });

  it("live rooms, vote rounds, walls and quizzes: their consent texts, the tools and the limits", () => {
    const rooms = row("rooms");
    expect(quoted(rooms)).toEqual([
      VISITOR_ROOM_CONSENT_TEXT,
      VOTE_ROOM_CONSENT_TEXT,
      WALL_ROOM_CONSENT_TEXT,
      QUIZ_ROOM_CONSENT_TEXT,
    ]);
    expect(rooms.leaves.at(-1)?.says).toBe("Before a quiz room:");
    for (const id of VISITOR_TOOLS) expect(said(rooms), id).toContain(getToolById(id)!.name);
    // Every tool that borrows another's room is named too (ROOM_LENDERS).
    for (const id of Object.keys(ROOM_LENDERS)) {
      expect(said(rooms), id).toContain(getToolById(id)!.name);
    }
    expect(said(rooms)).toContain("Live rooms run in Planning Poker and Retro Board.");
    const quizNames = ["know-each-other", "quiz", "icebreaker"].map((id) => getToolById(id)!.name);
    expect(said(rooms)).toContain(
      `Quiz rooms, where answers are scored under each person's name, run in ${quizNames[0]}, ${quizNames[1]} and ${quizNames[2]}.`
    );
    // Buy-a-Feature runs its own vote rounds and borrows the Audience Wall's room.
    const leaves = rooms.leaves[0].text;
    expect(leaves.match(/Vote rounds run in [^.]*Buy-a-Feature Game/)).not.toBeNull();
    expect(
      leaves.match(/Wall rooms, where posts show without names, run in [^.]*Buy-a-Feature Game/)
    ).not.toBeNull();
    // Where saved results go, for both readers, the quiz's counts included.
    expect(said(rooms)).toContain(
      "or how many got each quiz question right, without names, if the host saves it: in the host's browser, and for the signed-in owner, their account."
    );
    expect(VISITOR_LIMITS.maxMembers).toBe(20);
    expect(VISITOR_LIMITS.hardTtlMs).toBe(3 * 60 * 60 * 1000);
    expect(said(rooms)).toContain("up to 20 people and closes after 3 hours at most");
    expect(said(rooms)).toContain("nothing in it is written to a database");
    expect(read("RUNBOOK.md")).toContain("Nothing is written to a database");
  });

  it("the RUNBOOK quotes each room's consent word for word, and which rooms have their own", () => {
    const runbook = read("RUNBOOK.md");
    for (const text of [
      VISITOR_ROOM_CONSENT_TEXT,
      VOTE_ROOM_CONSENT_TEXT,
      WALL_ROOM_CONSENT_TEXT,
      QUIZ_ROOM_CONSENT_TEXT,
      QUIZ_ROOM_CHECKBOX,
    ]) {
      expect(runbook).toContain(text);
    }
    // The live-room text promises an AI summary a quiz room never makes, so
    // the visitor rooms' opening sends the other kinds to their own text.
    expect(runbook).toContain(
      "(vote rounds, wall rooms and quiz rooms have their own text, below)"
    );
  });

  it("the RUNBOOK counts anonymous rounds from paper, naming only rounds whose count entry asks for it", () => {
    // "Turning it off" under the vote rounds: count entry keeps working, an
    // anonymous round is never a show of hands, and every round it names as
    // asking for paper passes the kit's paperOnly. Psych Safety's page does
    // only once PR #301 lands, so until then naming it in that list fails.
    const runbook = read("RUNBOOK.md");
    const votes = runbook.slice(runbook.indexOf("\n### Live vote rounds"));
    const off = votes.split("\n").find((l) => l.startsWith("**Turning it off:**")) ?? "";
    expect(off).not.toMatch(/count hands or collect paper answers, then type the totals/i);
    expect(off).toContain("Hands or paper answers are for open votes only.");
    const list =
      /An anonymous round is counted from paper slips, never a show of hands: the count entry of (.+?) asks for paper only\./.exec(
        off
      )?.[1];
    expect(list, "the rounds whose count entry asks for paper").toBeDefined();
    const named = (list ?? "")
      .replace(/ \([^)]*\)/g, "")
      .split(/, (?:and )?/)
      .filter(Boolean);
    // Psych Safety is counted from slips either way: in a sentence of its own
    // while its page doesn't pass paperOnly, or in the list once it does
    // (and then that sentence can go).
    const ownSentence = off.includes(
      "Psych Safety's rounds are anonymous too: count them from slips as well."
    );
    expect(
      ownSentence || named.includes("Psych Safety"),
      "Psych Safety's rounds are counted from slips"
    ).toBe(true);
    const tool = (file: string) => path.join("src", "app", "(tools)", file);
    // A line of code on its own, as Prettier lays these out (`paperOnly` as a
    // prop, say), so a comment that names it doesn't count.
    const line = (code: string) =>
      new RegExp(`^[ \\t]*${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\r?$`, "m");
    const asks: Record<string, [file: string, ...says: RegExp[]]> = {
      "Health Check": [tool("health-check/health-check-client.tsx"), line("paperOnly")],
      "Mood Tracker": [tool("mood-tracker/mood-tracker-client.tsx"), line("paperOnly")],
      "Psych Safety": [tool("psych-safety/psych-safety-client.tsx"), line("paperOnly")],
      Kano: [tool("kano-model/kano-model-client.tsx"), line("paperOnly")],
      "Buy-a-Feature": [tool("buy-a-feature/buy-a-feature-client.tsx"), line("paperOnly")],
      "the $100 Test": [
        tool("hundred-dollar-test/hundred-dollar-test-client.tsx"),
        line("paperOnly"),
      ],
      "the Community of Practice Kit's pulse": [
        tool("community-of-practice/pulse-room.tsx"),
        line("paperOnly"),
      ],
      "Liberating Structures' STAR": [
        tool("liberating-structures/run-rooms.tsx"),
        line('const sensitive = kind === "rating";'),
        line("paperOnly={sensitive}"),
      ],
      "Quick Vote's safety check and ESVP": [
        tool("quick-vote/run-round.tsx"),
        line("const anonymous = formatMinN > DEFAULT_MIN_N;"),
        line("paperOnly: anonymous,"),
      ],
      "the sensitive checks": [
        path.join("src", "components", "assessments", "run-panel.tsx"),
        line("const sensitive = active.instrument.sensitive === true;"),
        line("paperOnly={sensitive}"),
      ],
    };
    expect(named.length).toBeGreaterThan(0);
    for (const name of named) {
      expect(Object.keys(asks), `"${name}" is a round this test knows`).toContain(name);
      const [file, ...says] = asks[name];
      for (const pattern of says) expect(read(file), `${name}: ${file}`).toMatch(pattern);
    }
    // Quick Vote's anonymous formats are exactly the two with a raised floor.
    expect(
      QUICK_VOTE_PRESETS.filter((p) => presetMinN(p) > DEFAULT_MIN_N).map((p) => p.name)
    ).toEqual(["ESVP", "Safety check"]);
  });

  it("AI with your own key: the providers by the names AI settings gives them", () => {
    const ownKey = row("own-key");
    expect(ownKeyProviders()).toEqual(PROVIDER_IDS.map((id) => PROVIDER_META[id].name));
    expect(ownKeyProviders()).toHaveLength(4);
    expect(ownKey.leaves[0].text).toBe(
      "Your prompts, with any tool data they include, go to the provider you chose: Claude, OpenAI, Gemini or GLM (Zhipu)."
    );
    expect(quoted(ownKey)).toEqual([OWN_KEY_DISCLOSURE]);
    expect(said(ownKey)).toContain("a backup file never includes it");
    expect(read("src/components/data/your-data-dialog.tsx")).toContain(
      "Your AI API keys are never"
    );
  });

  it("Amr's AI: what its card says is sent and kept, and the 30-day totals", () => {
    const ai = row("amr-ai");
    // The card's two points, and what the phase 3 tools' Ask Amr lines name.
    expect(quoted(ai)).toEqual([
      VISITOR_AI_SENT,
      ASSESSMENT_AI_SENDS,
      PASS_DEVICE_NOTE.split("{minN}").join("enough"),
      QUIZ_DRAFT_AI_SENDS,
      PATTERN_MATCH_AI_SENDS,
      COACH_TALK_AI_LINE,
      PRACTICE_AI_LINE,
      VISITOR_AI_KEPT,
    ]);
    expect(said(ai)).not.toContain("{minN}");
    expect(ai.leaves[0].says).toBe(
      "The card before your first message or your first Ask Amr says:"
    );
    expect(said(ai)).toContain("kept for 30 days");
    const migration = read("supabase/migrations/0037_visitor_ai_usage.sql");
    expect(migration).toMatch(
      /visitor_ai_daily\s+site-wide totals per Cairo day, no identifiers; 30 days\./
    );
  });

  it("dictation in Amr's AI chat: what the voice notice says, and a yes kept per browser", () => {
    const voice = row("amr-voice");
    expect(quoted(voice)).toEqual([VOICE_INPUT_DISCLOSURE]);
    expect(voice.when).toContain("Use voice");
    expect(said(voice)).toContain("Nothing to this site.");
    expect(said(voice)).toContain("a backup file never includes that choice");
    // The notice shows the quoted words, and the yes is kept under a key a
    // backup leaves out (lib/data/backup names it).
    expect(read("src/components/agent/mascot/voice-notice.tsx")).toContain(
      "{VOICE_INPUT_DISCLOSURE}"
    );
    expect(read("src/lib/agent/mascot/voice-consent.ts")).toContain(
      '"agile-toolkit:amr-voice-consent"'
    );
    expect(read("src/lib/data/backup.ts")).toContain('"agile-toolkit:amr-voice-consent"');
  });

  it("the licence form: every field it asks for, and nothing about the browser", () => {
    const licence = row("licence");
    const fields = Object.keys(EMPTY_LICENCE_DRAFT);
    expect(fields).toEqual(["name", "company", "email", "intendedUse", "teamSize", "message"]);
    expect(licence.leaves[0].text).toBe(
      "What you type: your name, your company, your work email, how you would use the comic, your team's size and your message."
    );
    expect(said(licence)).toContain("No IP address and nothing about your browser.");
    // The line under the form says the same, and the row quotes it.
    expect(quoted(licence)).toEqual([LICENCE_FORM_NOTE]);
    // The table's comment agrees; privacy-kept.test.ts holds its columns and
    // the row the route writes.
    expect(read("supabase/migrations/0029_comic_stories.sql")).toContain(
      "Licence requests from /comics/license, read only by the owner through server code. No IP address or user agent is stored."
    );
  });

  it("the guestbook: the name and the note, shown once approved", () => {
    const guestbook = row("guestbook");
    expect(Object.keys(EMPTY_GUESTBOOK_DRAFT)).toEqual(["name", "message"]);
    expect(guestbook.leaves[0].text).toBe("What you type: the name and the note.");
    expect(said(guestbook)).toContain(
      "Your name and your note show on the guestbook once Amr has approved them."
    );
    // The name is public, not only the note: the form says so beside the field,
    // the page's read fetches it, and the page prints it under each note.
    expect(read("src/app/(tools)/comics/guestbook/guestbook-form.tsx")).toMatch(
      /<Field label="Your name" hint="Shown with your note\."/
    );
    expect(read("src/lib/comics/guestbook-store.ts")).toContain('.select("id,name,message")');
    expect(read("src/app/(tools)/comics/guestbook/page.tsx")).toContain("{note.name}</p>");
    expect(quoted(guestbook)).toEqual([GUESTBOOK_FORM_NOTE]);
    // Likewise: the comment here, the columns and the row in privacy-kept.test.ts.
    expect(read("supabase/migrations/0033_comic_guestbook_quiz.sql")).toContain(
      "shown only once the owner approves them. Read and written by server code only. No IP address or user agent is stored."
    );
  });

  it("the book's link: two cookies, for as long as the cookies last", () => {
    const book = row("book-link");
    expect(VIP_COOKIE_MAX_AGE).toBe(400 * 24 * 60 * 60);
    expect(VIP_HINT_MAX_AGE).toBe(VIP_COOKIE_MAX_AGE);
    expect(said(book)).toContain("two cookies for up to 400 days");
    const route = read("src/app/vip/[key]/route.ts");
    expect(route.match(/response\.cookies\.set\(/g)).toHaveLength(2);
    // privacy-kept.test.ts opens the link and checks the count and the cookies.
    expect(route).toContain("No key, cookie or IP");
  });

  it("a squad invite: one cookie, for up to a year", () => {
    const squad = row("squad-invite");
    expect(said(squad)).toContain("One cookie keeps you joined for up to a year.");
    expect(read("src/lib/auth/guest-session.ts")).toContain(
      "const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;"
    );
    expect(read("src/app/api/guest/redeem/route.ts")).toContain(
      "POST { code, displayName, color }"
    );
  });
});

describe("how long the forms' rows are kept", () => {
  const migrations = readdirSync(path.join(root, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .map((name) => ({ name, sql: read(`supabase/migrations/${name}`) }));

  it("says exactly that nothing deletes them today", () => {
    expect(RETENTION_LINE).toBe(
      "Licence requests and guestbook notes are kept until someone asks for them to be removed, because nothing deletes them automatically today."
    );
    for (const id of ["licence", "guestbook"]) {
      expect(said(row(id)), id).toContain("Kept until you ask for it to be removed.");
    }
    // And so do the lines under the two forms.
    expect(LICENCE_FORM_NOTE).toContain("until you ask us to remove it.");
    expect(GUESTBOOK_FORM_NOTE).toContain("until you ask us to remove them.");
  });

  // If a purge is ever added, this fails: the page must then state the period.
  it("is true: no migration deletes from either table or schedules it", () => {
    expect(migrations.length).toBeGreaterThan(30);
    for (const { name, sql } of migrations) {
      const statements = sql.replace(/--.*$/gm, "");
      expect(statements, name).not.toMatch(
        /delete\s+from\s+(?:public\.)?(?:comic_licence_requests|comic_guestbook)\b/i
      );
    }
  });
});

describe("who processes what, and where", () => {
  it("takes the hosting region from vercel.json", () => {
    const config = JSON.parse(read("vercel.json")) as { regions: string[] };
    expect(config.regions).toEqual(["fra1"]);
    expect(hostingRegion()).toEqual({ code: "fra1", place: "Frankfurt, Germany" });
    const [vercel] = processors();
    expect(vercel.name).toBe("Vercel");
    expect(vercel.does).toContain(
      "Its serverless functions run in Frankfurt, Germany (Vercel region fra1)."
    );
    expect(vercel.does).toContain("receives your IP address");
  });

  // vercel.json's region covers serverless functions only. The middleware and
  // any route on the edge runtime run near whoever makes the request, so the
  // page names each one. A new edge route, or one pinned to a region, fails
  // here until the Vercel line is reviewed.
  it("says which server code runs on the edge, not in that region", () => {
    const [vercel] = processors();
    expect(vercel.does).toContain("run on Vercel's edge network, close to wherever the request");
    const EDGE: Record<string, string> = {
      "src/app/og/tools/[id]/route.tsx": "the tools' share images",
      "src/app/api/agent/stream/route.ts": "the owner's AI stream",
    };
    const files = sourceTexts();
    const edge = files
      .filter(({ text }) =>
        /export\s+const\s+runtime\s*=\s*["'](?:experimental-)?edge["']/.test(text)
      )
      .map(({ file }) => file)
      .sort();
    expect(edge).toEqual(Object.keys(EDGE).sort());
    for (const [file, words] of Object.entries(EDGE)) expect(vercel.does, file).toContain(words);
    // Nothing asks for a region of its own.
    expect(files.filter(({ text }) => /\bpreferredRegion\b/.test(text))).toEqual([]);
    // Next 14's middleware always runs on the edge: nothing switches it to Node.
    expect(vercel.does).toContain("The middleware that checks each request");
    const middleware = read("src/middleware.ts");
    expect(middleware).toContain("export async function middleware(");
    expect(middleware.slice(middleware.indexOf("export const config"))).not.toMatch(/runtime/);
    // vercel.json moves no function to another region.
    expect(Object.keys(JSON.parse(read("vercel.json")))).not.toContain("functions");
    // The first read of every file under src: about 1.5 s alone, past 5 s under a full run.
  }, 20_000);

  it("names Supabase for the database, storage and realtime, with no region it can't prove", () => {
    const [, supabase] = processors();
    expect(processors()).toHaveLength(2);
    expect(supabase.name).toBe("Supabase");
    for (const word of ["database", "storage", "realtime"]) {
      expect(supabase.does).toContain(word);
    }
    expect(supabase.does).not.toMatch(/region|Frankfurt|Ireland|Europe|\b[a-z]{2}-[a-z]+-\d\b/i);
  });

  it("names live rooms among what Supabase carries only while live rooms are on", () => {
    expect(processors()[1].does).toContain("the realtime channels live rooms pass through.");
    flags(false, true);
    expect(processors()[1].does).not.toMatch(/live room|vote round/i);
    expect(processors()[1].does).toContain(
      "the realtime channels the owner's devices and invited squad guests sync over."
    );
    // Without the flag only the owner and a squad guest may open a channel.
    expect(read("src/lib/realtime/use-realtime-allowed.ts")).toContain(
      "if (isOwner || guest !== null) return true;"
    );
  });

  it("names the AI use counts among what Supabase holds only while Amr's AI is on", () => {
    expect(processors()[1].does).toContain("the daily counts of Amr's AI uses");
    expect(read("supabase/migrations/0037_visitor_ai_usage.sql")).toContain("visitor_ai_usage");
    flags(true, false);
    expect(processors()[1].does).not.toContain("Amr's AI");
  });

  it("names the others only where a row uses them", () => {
    expect(otherProcessors()).toContain("Open-Meteo");
    expect(otherProcessors()).toContain("Z.AI");
    flags(true, false);
    expect(otherProcessors()).not.toContain("Z.AI");
    expect(otherProcessors()).toBe(
      "Others take part only where the table above says so: Open-Meteo for the weather, and the AI provider whose key you add."
    );
  });
});

describe("accessibility, in three lines", () => {
  it("states the Lighthouse gate as lighthouserc.json sets it", () => {
    const config = JSON.parse(read("lighthouserc.json"));
    const [level, options] = config.ci.assert.assertions["categories:accessibility"];
    expect(lighthouseGate()).toEqual({
      level,
      minScore: options.minScore,
      pages: config.ci.collect.url.length,
    });
    expect(lighthouseGate()).toEqual({ level: "error", minScore: 0.95, pages: 10 });
    expect(config.ci.collect.settings.formFactor).toBe("mobile");
    const [tested] = accessibilityLines();
    expect(tested.label).toBe("What is tested");
    expect(tested.text).toContain("at least 95 out of 100 on 10 public pages, measured as a phone");
    // It runs on changes proposed to the site.
    expect(read(".github/workflows/lighthouse.yml")).toMatch(/on:\s*\n\s*pull_request:/);
  });

  it("states the contrast test as it is written: 4.5 to 1 in three themes", () => {
    const test = read("test/design/theme-contrast.test.ts");
    for (const theme of ['["comic",', '["night",', '["high contrast",'])
      expect(test).toContain(theme);
    expect(test).toContain("4.5");
    expect(accessibilityLines()[0].text).toContain(
      "a contrast of at least 4.5 to 1 on the surfaces they sit on, in all three themes: Light, Dark and High contrast."
    );
  });

  it("says what is not tested, and where to report a problem", () => {
    const lines = accessibilityLines();
    expect(lines.map((line) => line.label)).toEqual([
      "What is tested",
      "What is not",
      "Where to report a problem",
    ]);
    expect(lines[1].text).toBe(
      "No test with a screen reader or other assistive technology is on record."
    );
    expect(lines[2].text).toContain(CONTACT_EMAIL);
  });
});

/** Every source file under `dir`. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

let srcTexts: { file: string; text: string }[] | undefined;
/**
 * Every file under src with its text, read once for the whole file: two
 * checks scan it, and reading the tree twice is slow on a loaded runner.
 */
function sourceTexts(): { file: string; text: string }[] {
  srcTexts ??= sourceFiles(path.join(root, "src")).map((file) => ({
    file: path.relative(root, file).replace(/\\/g, "/"),
    text: readFileSync(file, "utf8"),
  }));
  return srcTexts;
}

describe("for your security team", () => {
  it("lists four checks, with the script rule quoted from the header itself", () => {
    const checks = securityChecks();
    expect(checks.map((check) => check.label)).toEqual([
      "No cookie on a first visit",
      "No third-party script",
      "A tool page loads nothing from elsewhere",
      "See it in the Network tab",
    ]);
    expect(checks[1].text).toContain(cspDirective("script-src"));
    expect(checks[1].text).toContain("script-src 'self' 'unsafe-inline'");
    expect(NO_ACCOUNT_LINE).toMatch(/^There is no account,/);
    for (const check of checks) expect(check.text).not.toMatch(/[—–]/);
  });

  it("is right that a first visit sets no cookie: a page passes with none", async () => {
    for (const pathname of ["/", "/retro", PRIVACY_PATH]) {
      const res = await middleware(new NextRequest(`https://agile.amrelharony.com${pathname}`));
      expect(res.status, pathname).toBe(200);
      expect(res.headers.get("set-cookie"), pathname).toBeNull();
    }
  });

  // The app has three cases, plus the shared site navigation colour preference.
  it("accounts for all cookie setters, including the shared navigation", () => {
    const CASES: Record<string, "owner" | "book" | "squad"> = {
      "src/app/vip/[key]/route.ts": "book",
      "src/lib/vip/hint.ts": "book",
      "src/lib/auth/guest-session.ts": "squad",
      // Removes a leftover squad cookie; the rest hands on the owner's session.
      "src/middleware.ts": "owner",
      "src/lib/auth/require-user.ts": "owner",
      "src/lib/auth/supabase-server.ts": "owner",
      "src/lib/auth/sign-out.ts": "owner",
    };
    const setters = sourceTexts()
      .filter(({ text }) => /cookieStore\.set\(|\.cookies\.set\(|document\.cookie\s*=/.test(text))
      .map(({ file }) => file)
      .sort();
    expect(setters).toEqual(Object.keys(CASES).sort());
    expect(new Set(Object.values(CASES))).toEqual(new Set(["owner", "book", "squad"]));
    const navigation = read("public/amr-network.js");
    expect(navigation.match(/document\.cookie\s*=/g)).toHaveLength(1);
    expect(navigation).toContain("amr_theme=");
    expect(navigation).toContain("31536000");
    expect(securityChecks()[0].text).toContain(
      "owner sign-in, the link printed in the book and squad invites"
    );
    expect(securityChecks()[0].text).toContain(
      "Choosing Light or Dark also saves a colour preference across Amr’s sites for one year"
    );
  });

  it("lists the policy's hosts as the header has them, with live-room wording only while rooms are on", () => {
    const strip = ({ source, directives, who, reach }: (typeof CSP_HOSTS)[number]) => ({
      source,
      directives,
      who,
      reach,
    });
    expect(securityHosts().map(strip)).toEqual(CSP_HOSTS.map(strip));
    const roomy = /live room|vote round/i;
    // Rooms on: a host with live-room wording shows it.
    const withRooms = securityHosts();
    CSP_HOSTS.forEach((host, i) => {
      expect(withRooms[i].when, host.source).toBe(host.whenRooms ?? host.when);
      // The wording that is always shown never names a feature that can be off.
      expect(host.when, host.source).not.toMatch(roomy);
      expect(host.when, host.source).not.toContain("Amr's AI");
      expect(host.whenRooms ?? "", host.source).not.toContain("Amr's AI");
    });
    expect(withRooms.filter((host) => roomy.test(host.when)).map((host) => host.source)).toEqual([
      "https://*.supabase.co",
      "wss://*.supabase.co",
    ]);
    flags(false, false);
    expect(securityHosts().map((host) => host.when)).toEqual(CSP_HOSTS.map((host) => host.when));
    expect(securityHosts().some((host) => roomy.test(host.when))).toBe(false);
  });

  it("is right that the weather request is the one Amr makes, and that it has no body", () => {
    expect(securityChecks()[3].text).toContain("/api/mascot/weather");
    // With Amr's AI on, Ask Amr is named as the one exception, by the route it reaches.
    expect(securityChecks()[3].text).toContain(
      "Pressing Ask Amr in a tool is the one exception: it sends the content it names to /api/ai/tool/visitor."
    );
    expect(read("src/lib/ai/contract.ts")).toContain(
      'TOOL_AI_VISITOR_PATH = "/api/ai/tool/visitor"'
    );
    flags(true, false);
    expect(securityChecks()[3].text).not.toContain("Ask Amr");
    flags(true, true);
    expect(read("src/app/api/mascot/weather/route.ts")).toContain("export async function GET(");
    expect(read("src/app/api/mascot/weather/route.ts")).not.toContain(
      "export async function POST("
    );
  });
});
