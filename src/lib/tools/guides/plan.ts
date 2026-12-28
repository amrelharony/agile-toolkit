import type { ToolGuide } from "./types";

/**
 * Guides for the "Plan the sprint" tools. Loaded on demand (see ./index.ts).
 * Planning Poker, Sprint Goal, Story Mapper and Capacity Planner are among
 * the most-used tools, so theirs live in ./core. Steps name the controls by
 * their on-screen labels, in the order a Scrum Master uses them.
 */
export const GUIDES: ToolGuide[] = [
  {
    toolId: "sprint-planning",
    summary:
      "One page for the planning meeting: capacity and velocity, the sprint goal, the stories and the commitment. The Sprint Cockpit, Burndown and the agent read the same sprint and stories.",
    whenToUse: [
      "In the Sprint Planning meeting, on the shared screen.",
      "The day before, to settle leftovers and pre-fill the stories so the meeting is about choices.",
      "When a sprint is under way and the commitment changed.",
    ],
    steps: [
      "Pick the sprint, or click New sprint. With no sprint yet, click Create the sprint, or See an example plan, which saves nothing.",
      "Under 1. Capacity and commitment, read Team capacity (from the Capacity Planner), Recent velocity and the forecast. Leave Capacity target blank for the suggestion, or type your own.",
      "Under 2. Sprint goal, write one sentence the team can say yes or no to at the review, or word it in the Sprint Goal Builder.",
      "Under 3. Stories, settle anything Left over from a closed sprint, or In no sprint: Carry over moves the unfinished stories in, Back to the backlog returns them.",
      "From the last retro lists its open actions and the open impediments. Add to this sprint makes one a story, with Undo; a retro action closes when its story is done.",
      "Pull work in: tick backlog stories, Fill to capacity for the highest-priority sized stories that fit, Import from the backlog for the Backlog Prioritizer's items, or type a story and press Enter. Paste stories adds a list, one title per line.",
      "Import from Jira (CSV) adds a Jira Cloud CSV export's issues to the backlog, after a preview. Importing it again updates points only.",
      "Type points in a story's row, or click Estimate N in Planning Poker to queue the unsized ones. Details holds a story's acceptance criteria, notes, ticket key and link.",
      "The bin on a row deletes the story, with Undo. In a running sprint a story can only leave the sprint. Done stories stay, and so does one a started sprint counted.",
      "Under 4. Commit, read the warnings, then click Commit N points and start; N is the stories' points. The Sprint Cockpit opens on it.",
    ],
    tips: [
      "Commit to the goal, not the list: a sprint with every story done but the goal missed is not a success.",
      "The suggestion scales velocity by the share of a normal sprint the team has, so holidays and days off lower it.",
      "A warning shows when the stories are more than 10% over the capacity target, or some aren't sized or refined.",
    ],
    timebox: "Up to two hours for a two-week sprint, less with a refined backlog.",
  },
  {
    toolId: "refinement",
    summary:
      "A Definition of Ready is a short list of checks a story must pass before the team takes it into a sprint. This page walks the stories that aren't ready yet against it, sends unsized ones to Planning Poker and marks the rest ready for Sprint Planning.",
    whenToUse: [
      "In backlog refinement, to get the next sprint's stories ready before planning.",
      "When stories often stall mid-sprint because details, designs or dependencies were missing.",
    ],
    steps: [
      "Agree your Definition of Ready as a team: in its card, edit or delete the criteria, or add one with Add criterion.",
      "Under Refinement session, go through the stories with Previous story and Next story, or pick one from the list. Needs points shows only the unsized ones.",
      "Read the story's acceptance criteria beside the ticks; Edit details changes them, its notes, ticket key and link.",
      "Tick each criterion the story meets. Mark ready needs every criterion ticked and some points; Save checks keeps the ticks to come back to.",
      "For a story without points, click Queue for Poker, or Queue N unsized for Planning Poker to send them all, then Open Planning Poker.",
      "With other teams, press Refine with several teams to give each story a likely team and what it also needs, then send it to the Dependency Map.",
      "Ready stories move to the Ready list; use Re-check if something changed. Plan the sprint with the ready stories opens Sprint Planning.",
      "To check a story that isn't on the backlog, use Check a story by name under Earlier checks, then Add to backlog.",
    ],
    tips: [
      "Keep the list short, around 5–8 checks: a long one becomes a gate that slows the team down.",
      "Check the story asks the six INVEST questions and lists five ways to split a story that is too big. Its ticks aren't saved.",
      "The bin deletes the story, with Undo. In a running sprint it can only leave the sprint, and a story that was in a running or closed sprint stays.",
      "Reset checklist restores the default criteria and clears the earlier checks, with Undo. Readiness saved on stories stays.",
    ],
    scales: [
      {
        name: "Readiness",
        values: [
          { value: "Ready", meaning: "marked ready: every criterion met and the story has points" },
          { value: "Ready once sized", meaning: "every criterion is met, but no points yet" },
          { value: "Partial", meaning: "some or all criteria met, not marked ready yet" },
          { value: "Not ready", meaning: "no criteria are met yet" },
          { value: "Not checked", meaning: "not checked against the list yet" },
        ],
      },
    ],
  },
  {
    toolId: "estimation-guide",
    summary:
      "An estimation reference guide says what each card means for your team, with stories the team finished as examples of each size. It gives everyone the same yardstick, so estimates stay consistent.",
    whenToUse: [
      "When a team starts estimating, or new people join.",
      "When similar stories get very different estimates from one sprint to the next.",
      "During Planning Poker, which shows the guide under the deck for the card being discussed.",
    ],
    steps: [
      "Pick the scale your team uses: Fibonacci, T-Shirt, Powers of 2 or Linear.",
      "Read the Description on each card and rewrite it in your team's own words.",
      "Under Example, write a story the team agrees was that size.",
      "On a points scale, done stories with those points appear under Reference stories. Click one to pin it as the reference for that card, up to three per card.",
      "Three-point check: type the best, likely and worst case to see the expected size and, on a points scale, the card it rounds up to.",
      "Click Share to copy a link to the guide, or Export it as Markdown, and keep it open whenever you estimate.",
      "Every few sprints, read Do your sizes hold? (from 10 finished stories with points): it shows the days each size took and whether bigger ones take longer. Then pin fresher stories and adjust descriptions that no longer fit.",
    ],
    tips: [
      "Anchor on real, finished stories. People compare against examples far better than against definitions.",
      "Describe complexity, risk and unknowns rather than hours, so estimates stay relative.",
      "A pinned story whose points or status changed is flagged, for example “now 5 pts”. Unpin it or pin a better one.",
      "Reset this scale puts one scale back to the built-in meanings and clears its examples and pins, with Undo. Other scales stay.",
    ],
    scales: [
      {
        name: "Fibonacci (default descriptions)",
        values: [
          { value: "1–2", meaning: "trivial or simple, clear approach, low risk" },
          { value: "3–5", meaning: "moderate to complex, some unknowns" },
          { value: "8", meaning: "very complex, significant unknowns" },
          { value: "13–21", meaning: "major unknowns or too big — spike or split it" },
        ],
      },
      {
        name: "T-Shirt (default descriptions)",
        values: [
          { value: "XS–S", meaning: "minutes to a few hours" },
          { value: "M", meaning: "about a day" },
          { value: "L–XL", meaning: "several days to most of a sprint" },
          { value: "XXL", meaning: "too large — break it down" },
        ],
      },
    ],
  },
  {
    toolId: "release-planner",
    summary:
      "The Release Planner forecasts when a release will be done by replaying your past sprints' velocity, or items finished a week, 10,000 times (a Monte Carlo simulation). You get a range, the date to commit to, and the chance of hitting a target date.",
    whenToUse: [
      "When stakeholders ask “when will it be done?” about a release or a story-map slice.",
      "Before committing to a date, to see how likely it is.",
      "When scope changes, to see the new date.",
    ],
    steps: [
      "Under Forecast by, keep Story points, or pick Item count (items finished a week).",
      "Under Scope, pick Backlog (open stories' points), Story-map slice (Plan this release in the Story Mapper opens one here) or Type it. Expected scope change adds work not found yet. A slice counts its cards that aren't done.",
      "Under Velocity, use From completed sprints (the last 10; Sprints to replay changes it), or Type them, oldest first.",
      "Under Dates, check the Start, Sprint length and any Target date. Holidays ahead are taken out.",
      "Read the Forecast: the verdict, Coin flip (P50), Commit (P85), the chart and the dates at 50% to 95% confidence; with a target date, the Probability of finishing by then and the Scope we can deliver by then.",
      "In Item count, take Items left from Open backlog stories or Type a number, and the weekly counts under Throughput from the Sprint board, Flow board or Type them, over your Weeks of history. A week with no finish counts as 0; one mostly off, not at all.",
      "How past forecasts held up replays this forecast at past dates.",
      "Under Features in order, add each feature's Items or pick an epic, and order them. Each shows its coin-flip and commit dates, counting the ones above, and the target date draws the cut line. An epic with no stories yet has no date, nor do the ones after it, until you type how many it may need.",
    ],
    tips: [
      "Commit to the P85 date, not the P50 one, and re-run it every sprint.",
      "Story points need at least 4 sprints of velocity, completed or typed; Item count, 4 complete weeks with a finish. Unpointed work is left out of a points scope.",
      "If the Velocity card says the pace changed, replay only the sprints since.",
    ],
    scales: [
      {
        name: "Confidence",
        values: [
          { value: "50%", meaning: "a coin flip: half the runs finished later" },
          { value: "75%", meaning: "likely, but a real chance of slipping" },
          { value: "85%", meaning: "a common choice for commitments" },
          { value: "95%", meaning: "for a date that can't move; rough under 10 sprints" },
        ],
      },
    ],
  },
  {
    toolId: "jtbd-mapper",
    summary:
      "A job story captures what someone is trying to get done: “When [situation], I want to [motivation], so I can [outcome].” It focuses on the situation and the goal rather than a persona, and the jobs worth building become backlog stories.",
    whenToUse: [
      "In early discovery, to capture what users are trying to achieve before choosing features.",
      "When user stories read like “As a user, I want a button” and the reason has been lost.",
      "To break a big job into smaller jobs the team can design for.",
    ],
    steps: [
      "Under Add a job story, fill in all three clauses: When (the situation), I want to (the motivation) and So I can (the outcome). The Reads line shows the sentence.",
      "Add Notes for context or evidence, such as a quote from an interview. To break a big job down, choose it as the Under job.",
      "Click Add job story. Jobs nest under their parent in Job stories; Add a job under, on a row, starts a smaller job beneath it.",
      "Use Edit to sharpen the wording as you learn more. An older job with a missing clause shows Complete the job.",
      "When a job is worth building, click Create story to put it on the backlog. The row then shows the story's status and links to it in Sprint Planning.",
      "Click Link to opportunity to tie a job to the opportunity it serves on the Opportunity Tree; Unlink takes it off.",
    ],
    tips: [
      "Describe the situation, not the person: “When I'm paying in a queue on my phone” says more than “As a customer”.",
      "Keep the solution out of “I want to”. Name the progress the user wants, not a feature.",
      "Removing a job with nested jobs asks whether to remove them too or move them up a level.",
    ],
  },
  {
    toolId: "walking-skeleton",
    summary:
      "A walking skeleton is the thinnest version of a system that works end to end: one simple path through every layer, from the user interface to the data and infrastructure. It proves the architecture fits together before you add features.",
    whenToUse: [
      "At the start of a new product, service or major rebuild.",
      "When the team is about to build one layer at a time and integration is the big risk.",
    ],
    steps: [
      "Write the Goal: the smallest happy path a user could complete end to end.",
      "Under Add step, write each step in the order a request takes and pick its Layer: UI, API, Data or Infra. Press Enter or click Add step.",
      "Check the layer coverage under End-to-end path. Every layer needs a step; the verdict names any not touched yet.",
      "Reorder steps with Move up and Move down, and edit or delete them in place. Click a step to mark it built; the bar shows how close the skeleton is to walking.",
      "Click Send N steps to backlog to turn the open steps into backlog stories, then pull them into a sprint in Sprint Planning.",
      "Once it runs end to end, add features in thin slices on top of it.",
    ],
    tips: [
      "Keep it simple. Hard-code what you can; the point is connecting the layers, not finishing features.",
      "Include deployment in the Infra steps. A skeleton that only runs on one laptop hasn't proved much.",
      "The first slice of a User Story Mapper map is a good source for the Goal.",
    ],
  },
  {
    toolId: "pi-planning",
    summary:
      "In SAFe, PI Planning is the event where all teams on an Agile Release Train plan the next Program Increment together. This board lays out teams against iterations so you can place features against each team's velocity, track dependencies on the Dependency Map and agree PI objectives.",
    whenToUse: [
      "At the start of each Program Increment, usually every 8–12 weeks.",
      "When several teams deliver one product and need to see each other's plans.",
      "To check a draft plan against each team's capacity before committing.",
    ],
    steps: [
      "Under Add a team, add each team with its name and Velocity (points per iteration).",
      "Under Board, set Iterations in the PI. Five is SAFe's usual four development iterations plus one for innovation and planning. Keep the last iteration for innovation and planning (IP) leaves that one out of the capacity: it is on for a new board and off for one saved before.",
      "Click Add item in a team's iteration and choose its Kind: Feature, Dependency or Risk. Only features count toward the team's load.",
      "For a dependency, pick the team it Waits on and, if it has a deadline, the date it's Due: it goes on the Dependency Map, and its status shows on the card. Use Move to put any item in another cell.",
      "Watch each cell's planned / velocity points. A cell over capacity turns red: cut scope or move work to a later iteration. A feature in the IP iteration turns it red too. Load vs capacity charts every team.",
      "Under PI objectives, add each team's objectives as Committed or Uncommitted, and score Business value once the business owners have.",
      "Under Risks: ROAM, sort each risk as Resolved, Owned, Accepted or Mitigated, with an owner and a note, and log owned or mitigated ones in the Risk Register. Suggest ROAM asks Amr; Suggest from keywords needs no AI.",
      "Under Confidence vote, ask the train or one team how sure they are, from 1 to 5, on phones or by a count, and talk through every vote under 3 before you commit.",
      "At the end, score each objective's Actual value under Predictability, then Close this PI to keep its predictability in the history.",
    ],
    tips: [
      "Keep the last iteration free of features. In SAFe it's for innovation, planning and buffer.",
      "Chase each open dependency's owner and due date on the Dependency Map.",
      "80–100% predictability is a common aim, not a rule: set the band your train agrees on.",
    ],
    scales: [
      {
        name: "Business value",
        values: [
          { value: "1–3", meaning: "nice to have" },
          { value: "4–6", meaning: "clear value to the business" },
          { value: "7–8", meaning: "high value" },
          { value: "9–10", meaning: "critical to the business" },
        ],
      },
    ],
    timebox: "Usually two days, once per Program Increment",
  },
  {
    toolId: "epic-roadmap",
    summary:
      "An epic roadmap shows large pieces of work (epics) on a quarterly timeline, with how far along each one is. Progress rolls up from the stories linked to each epic, so stakeholders see what's coming and how much is done.",
    whenToUse: [
      "In quarterly planning, to show which epics run when.",
      "To update stakeholders on progress across several large initiatives.",
      "To check whether too many epics overlap in the same quarter.",
    ],
    steps: [
      "Under Add an epic, name it, pick its Start quarter and End quarter, an Owner and a Colour, and describe the outcome. Click Add epic.",
      "Under Epics, each epic shows its schedule, such as Under way or Past its end quarter. Open Stories on an epic and use Link a story to attach its stories. Progress then rolls up from their points, or from story counts while some aren't estimated.",
      "If some linked stories have no points, click Queue N for Planning Poker so progress can count points.",
      "With no stories linked, edit the epic and type Progress, typed (%); the row marks it as typed.",
      "Under Roadmap, set View from and View to to choose the quarters shown. Fit to epics then puts the view back on every epic's quarters.",
      "Switch the Roadmap to Now, Next, Later to see epics by horizon. Move one by hand, or set it back to its quarters.",
      "Review it every sprint or two. A note appears when sprints or OKRs changed in the last 14 days.",
    ],
    tips: [
      "Link stories rather than typing progress: done points are harder to argue with than a guess.",
      "Treat anything beyond the next quarter as a forecast, not a promise.",
      "Name the outcome in the description, ideally an objective from the OKR Tracker, so the roadmap shows why, not just what.",
    ],
  },
  {
    toolId: "scrum-of-scrums",
    summary:
      "A Scrum of Scrums is a short meeting where one person from each team shares progress, blockers and dependencies that affect other teams. This tracker keeps an agenda per meeting and carries open blockers and dependencies forward until they're resolved.",
    whenToUse: [
      "When several teams work on the same product and depend on each other.",
      "When cross-team blockers keep surfacing too late, for example at the sprint review.",
    ],
    steps: [
      "Each team sends one representative, who shares what the team did that affects others, what's next, and what is blocking them or might block another team.",
      "Under Meeting, set New meeting on and click Start a meeting, or use Show meeting to open an earlier one. Open items carry forward to the new meeting.",
      "Under Log an entry, set the Meeting date and Team, pick a Kind (Blocker, Dependency, Decision or Update), write the Details and click Log entry. A dependency names the team it Waits on.",
      "Start the Agenda with Carried forward: the open blockers and dependencies from earlier meetings. Resolve one when it's closed; it resolves everywhere. The meetings it was on keep it, with the day it was resolved.",
      "Click Raise impediment on a blocker that needs action beyond the room, and Add dependency on a dependency to track it on the Dependency Map.",
      "Any blocker open for 3 days or more is flagged at the top, so start there.",
    ],
    tips: [
      "Keep it about coordination between teams, not a status report from each team.",
      "Every blocker needs an owner and a next step before the meeting ends.",
      "Only blockers and dependencies are resolved; decisions and updates stay as a record.",
    ],
    timebox: "15 minutes, with problem-solving afterwards for the people involved",
  },
  {
    toolId: "dependency-map",
    summary:
      "A dependency map shows which teams, services or pieces of work wait on each other, who chases each dependency and by when. It flags circular waits, due dates that come before a link they wait on, and the longest chain of blocking work.",
    whenToUse: [
      "Planning work that spans several teams, such as a PI or a large release.",
      "When work keeps stalling because another team or system isn't ready.",
      "Before committing to a date, to see which link is due last and which dates don't add up.",
    ],
    steps: [
      "Under Nodes, add each team, service, epic or story with its Owning team if that helps, and click Add node.",
      "Under Dependencies, pick From, a Type and To, then an Owner, the date it's Due and a Note, and click Add dependency. Check the Reads line: “A blocks B” means B waits for A; “A needs B” means A waits for B.",
      "Read the Map: the verdict, with any date to check, then the graph with the longest chain highlighted.",
      "Read the Longest chain: the most open blocks and needs links in a row, in delivery order, with flags such as Overdue, At risk or Due before the link it waits on, and the link due last on the whole map.",
      "If Circular waits is above zero, resolve one of the links in the loop. There's no longest chain until it's gone.",
      "As things move, edit a dependency to set its Status, or use Resolve and Reopen. Filter with Show dependencies and Overdue only.",
    ],
    tips: [
      "Every dependency is a risk. Try to remove it first, by moving work or people, before managing it.",
      "Use “informs” for nice-to-know links. They don't count toward circular waits or the longest chain.",
      "Dependencies from PI Planning, the Scrum of Scrums and Refinement's Refine with several teams land here too and link back. Take overdue ones to the next Scrum of Scrums.",
    ],
  },
  // ── Phase 42: the research top 10 (Plan) ──
  {
    toolId: "product-goal",
    summary:
      "Product Goal holds the one long-term goal your sprints work towards, with why it matters and how you'll know you're there. It shows on Sprint Goal, Sprint Planning and the team charter, so each sprint can say how it moves the goal.",
    whenToUse: [
      "When the Product Owner sets or revisits where the product is going.",
      "At Sprint Planning, to check that the sprint goal moves the Product Goal.",
      "When a goal is reached or stops being worth chasing, to record that and set the next one.",
    ],
    steps: [
      "Write the goal as one sentence about the outcome you want, not a list of features.",
      "Add why it matters and two or three measures that show progress, and a target date if there is one.",
      "Keep one goal active at a time. Earlier goals stay listed as achieved or abandoned, with their dates.",
      "Sprint Goal and Sprint Planning show the active goal beside the sprint goal you're writing.",
      "When the goal is reached, mark it achieved. If it stops making sense, mark it abandoned and say why.",
      "Ask Amr drafts a goal from your product vision and backlog. You change it or start again, and nothing is saved until you save it.",
    ],
    tips: [
      "The Product Goal is what the Product Backlog commits to: the backlog should be the work that gets you there.",
      "If a sprint can't say how it moves the goal, ask whether the goal or the sprint is wrong.",
    ],
    timebox: "Thirty minutes to write; a minute at each Sprint Planning.",
  },
  {
    toolId: "backlog-health",
    summary:
      "Backlog Health checks whether your backlog is DEEP: detailed enough near the top, estimated, emergent and prioritized. It flags vague, unsized and stale stories, suggests splits and helps write acceptance criteria as Given, When, Then.",
    whenToUse: [
      "Before refinement, to choose the stories that need the team's time.",
      "Before Sprint Planning, to check the top of the backlog can be pulled in.",
      "When the backlog has grown so long that nobody trusts it.",
    ],
    steps: [
      "Open it: it reads the stories and backlog items you already have, so there's nothing to type.",
      "Read each of the four DEEP checks and the stories behind its flags: a vague title, no points or no acceptance criteria near the top, too big, or stale (not changed for weeks). Stories that share a place in the order show in the Prioritized check.",
      "Open a flagged story to fix it: give it points, split it with a suggested pattern, or write its criteria as Given, When, Then. Each line is saved on the story, beside its free-text acceptance criteria.",
      "Drop stale stories, with Undo, or refine them: a change to the title, points or criteria counts as touching them.",
      "Ask Amr flags vague stories, suggests splits and drafts Given, When, Then lines. You accept the ones you want, and each change goes through the story with Undo.",
    ],
    tips: [
      "Only the top of the backlog needs detail; stories further down can stay rough.",
      "A long tail of stale items is a decision waiting to be made, usually to drop them.",
    ],
    timebox: "Ten minutes before each refinement.",
  },
  {
    toolId: "example-mapping",
    summary:
      "Example Mapping helps the team understand a story before building it. In a short timebox you write the rules the story must follow, a concrete example for each rule, and the questions nobody can answer yet. The cards show whether the story is ready, too big, or waiting on answers.",
    whenToUse: [
      "Refining a story the team only half understands.",
      "When acceptance criteria keep changing in the middle of the sprint.",
      "Before writing tests, so they check the rules the team agreed.",
    ],
    steps: [
      "Pick a story from the backlog or type one, then start the 25-minute timebox.",
      "Add the rules the story must follow, one card each.",
      "Under each rule, add real examples. Write an example as Given, When, Then once it's clear.",
      "Put each question nobody can answer yet on its own card, with the owner who will find out.",
      "Read what the map says: many rules mean a big story, many questions mean it isn't ready.",
      "Decide ready, split by rule or not yet, then send the rules and examples to the story, with Undo.",
      "Ask Amr suggests rules, examples and questions, and you pick what to keep. The map works the same without AI.",
    ],
    tips: [
      "Use concrete names and numbers in examples, not “a user” and “some items”.",
      "A timebox that runs out is an answer too: the story isn't ready yet.",
    ],
    timebox: "25 minutes per story.",
  },
  {
    toolId: "relative-sizing",
    summary:
      "Relative Sizing sizes many stories at once by comparing them with each other. The team places each story in a bucket without talking, then talks only about the stories people put far apart. It is quicker than Planning Poker for a long backlog.",
    whenToUse: [
      "A long backlog of unsized stories, before a release plan or a new product.",
      "When estimating story by story in Planning Poker would take too long.",
    ],
    steps: [
      "Start from the backlog's unsized stories or paste titles, one per line, and pick the buckets.",
      "Silent sort: everyone moves cards between buckets without talking. A card moved three times goes to Talk about it.",
      "Or sort in buckets: place an anchor story first, deal out the rest, let each person place theirs, then walk the buckets together.",
      "Live: Ask the room sends up to 20 stories to every phone (32 at most), and the room sees only the totals for each bucket.",
      "Talk only about the outliers, the stories people placed far apart, and send the hardest to Planning Poker.",
      "Save sizes writes the points to the stories, with one Undo.",
      "Ask Amr suggests questions to ask about an outlier and ways to split a story that's too big. Sorting never needs AI.",
    ],
    tips: [
      "The dashed reference cards come from the Estimation Guide, so each bucket means what your team agreed.",
      "Sizes are relative to each other, not days of work.",
    ],
    timebox: "About 30 seconds a story.",
  },
];
