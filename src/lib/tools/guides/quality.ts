import type { ToolGuide } from "./types";

/** Guides for the "Quality & risk" tools. Loaded on demand (see ./index.ts). */
export const GUIDES: ToolGuide[] = [
  {
    toolId: "tech-debt",
    summary:
      "A technical debt register lists the shortcuts that slow the team. Each item is scored by how much relief it gives for the work, shows what it costs a sprint and how old it is, and the top ones go on the backlog.",
    whenToUse: [
      "When the team keeps saying “we should fix that” but nothing gets scheduled.",
      "Before sprint or quarterly planning, to choose which debt to pay down.",
      "When you need to show stakeholders which debt costs the team most and how long it has been left.",
    ],
    steps: [
      "Press New debt, name it, give an Area if it helps group hotspots, and pick Impact and Effort (1–5); nothing is saved until both are rated. Interest per sprint (the work it costs each sprint) is optional: blank means not estimated. Set Raised on (backdate it if it's older) and press Add debt (or Enter).",
      "Each row shows its age in sprints of your cadence (“≈ 4 sprints (14-day sprints)”) and its score, impact ÷ effort, so a painful item that takes days comes before a rewrite. Age and interest only break ties. If the most painful item is a bigger job, the verdict says so.",
      "Edit in place: click the title to rename it or add a description, or change the Area, Impact, Effort, Interest per sprint or Raised on. The list keeps its order until you press Re-sort.",
      "Press Add to backlog to put an open item on the backlog as an unestimated story. The row then says On the backlog, and “Its backlog story is done” once the story is done.",
      "Press Mark resolved when it's paid down; change the Paid down on day if it was earlier, or press Reopen.",
      "Read the verdict, the cards (Open, Interest a sprint, Oldest open, On the backlog, Top hotspot) and the Impact × effort grid: top left is the best paydown. Delete an item with the bin button (Undo in the toast).",
    ],
    scales: [
      {
        name: "Impact",
        values: [
          { value: "1", meaning: "barely noticed" },
          { value: "3", meaning: "slows the team most sprints" },
          { value: "5", meaning: "blocks work or causes incidents" },
        ],
      },
      {
        name: "Effort",
        values: [
          { value: "1", meaning: "under a day" },
          { value: "3", meaning: "about a sprint" },
          { value: "5", meaning: "a project of its own" },
        ],
      },
    ],
    tips: [
      "Write each item as the problem it causes (“deploys take 40 minutes because…”), not just the code smell.",
      "Ages use the sprint length in your ceremony cadence. Advanced analysis shows how long debt takes to pay down once 5 items are.",
      "Items from the old Tech Debt page move in once. One edited in both places offers Keep or Use this instead.",
    ],
  },
  {
    toolId: "slo-builder",
    summary:
      "A service level objective (SLO) is a reliability target for something users care about, measured by a service level indicator (SLI). The error budget is the downtime the target allows. This tool works out each budget and how much is left.",
    whenToUse: [
      "Agreeing with product how reliable a service needs to be.",
      "Deciding whether to keep shipping features or slow down and fix reliability.",
      "After incidents, to see how much of the budget they used.",
    ],
    steps: [
      "Under Define an SLO, enter a Name and an SLI description, e.g. “Successful HTTP 2xx responses to /checkout”.",
      "Set the Target (%) and Window (days), then click Add SLO. Budget under them shows the minutes they allow: the window's minutes × (100% − target). Use 99.9% over 30 days sets both to a common pair.",
      "Whenever the SLI misses its target, use Log a burn event: pick the SLO, the Date and the Error minutes, then click Log burn. If only some requests failed, set Share failing (%): 30 minutes at 20% uses 6 minutes of the budget. Delete a wrong entry in the Burn log, with Undo.",
      "Check the SLO snapshot for Budget, minutes consumed and % Remaining in the rolling window, the Burn rate, and when the budget runs out or comes back.",
      "Agree in advance what happens when a budget is at risk or burned, such as pausing risky releases until it recovers.",
      "When one incident used a fifth of the budget or more, the snapshot names it. Review that incident, also while the budget lasts.",
    ],
    tips: [
      "Start with a target slightly below what you achieve today. 100% is never the right target.",
      "A few SLOs on what users notice beat dozens on internal metrics.",
      "Record the cause of big burns in the Incident Commander or a Blameless Post-Mortem.",
    ],
    scales: [
      {
        name: "Error budget over a 30-day window",
        values: [
          { value: "99%", meaning: "about 432 minutes (7.2 hours)" },
          { value: "99.9%", meaning: "about 43 minutes" },
          { value: "99.99%", meaning: "about 4 minutes" },
        ],
      },
      {
        name: "Budget status",
        values: [
          { value: "Healthy", meaning: "half or more left, and at the last 7 days' pace it lasts" },
          {
            value: "Under half left",
            meaning: "less than half left, but at the last 7 days' pace it lasts: no alert",
          },
          {
            value: "At risk",
            meaning: "at the last 7 days' pace it runs out, however much is left now",
          },
          { value: "Budget burned", meaning: "nothing left" },
          { value: "No error budget", meaning: "a 100% target allows no errors" },
        ],
      },
      {
        name: "Burn rate",
        values: [
          { value: "under 1×", meaning: "the budget lasts at this pace" },
          { value: "1×", meaning: "all of it is used in one window" },
          { value: "2×", meaning: "all of it is used in half a window" },
        ],
      },
    ],
  },
  {
    toolId: "incident-commander",
    summary:
      "Incident command gives a live incident a clear structure: one commander makes decisions, a scribe keeps the timeline, and stakeholders get regular updates. The tool tracks each incident from declaration to resolution.",
    whenToUse: [
      "As soon as something user-facing breaks and more than one person is responding.",
      "To practice incident response in a drill or game day.",
    ],
    steps: [
      "Under Declare an incident, enter a Title, pick a Severity using the Severity matrix, name the Commander and Scribe, and describe the user-visible symptom. Click Declare incident.",
      "Copy the Slack template or Email template from the incident card to announce it, and send updates on a steady rhythm.",
      "The scribe logs each key event, decision and status change in the Timeline with an Author.",
      "Click Mark mitigated once users are no longer affected, and Mark resolved once it's fixed. Recovery time runs from Started to mitigated, so set Started back if the trouble began before you declared it.",
      "Afterwards, run a Blameless Post-Mortem for every SEV-1 and SEV-2.",
    ],
    tips: [
      "The commander coordinates and decides. They shouldn't also be the one typing fixes.",
      "Declare early, and take the higher severity when you're between two. Changing it on the card later is cheap; a late declaration costs time.",
      "Log the timeline as you go. Rebuilding it afterwards is slow and error-prone.",
    ],
    scales: [
      {
        name: "Severity matrix",
        values: [
          {
            value: "SEV-1",
            meaning:
              "most people can't use the product, or data is exposed: full team paged, 24/7 response, exec comms",
          },
          {
            value: "SEV-2",
            meaning:
              "a core feature fails for many people: on-call paged, response within 30 minutes",
          },
          {
            value: "SEV-3",
            meaning:
              "a few people are affected, or there's a workaround: business-hours response, comms in #incidents",
          },
          {
            value: "SEV-4",
            meaning: "nobody outside the team has noticed: goes to the backlog for the next sprint",
          },
        ],
      },
    ],
  },
  {
    toolId: "post-mortem",
    summary:
      "A blameless post-mortem looks back at an incident to understand how it happened and what will stop it happening again. It focuses on systems and decisions, not on who made a mistake.",
    whenToUse: [
      "Within a few days of any significant incident, while memories are fresh.",
      "After a near miss that could easily have been worse.",
    ],
    steps: [
      "Under Create a post-mortem, enter a Title, the Incident date and a one-line description, then click Create post-mortem.",
      "Write the Summary: what happened and how users were affected, in plain language.",
      "Rebuild the Timeline, one entry per significant event. Set Event time to when it happened (leave it blank for now); the timeline sorts itself by event time.",
      "Add Contributing factors. Aim for at least two or three; a single root cause usually hides part of the story. Analyze in Root Cause takes a factor to 5 Whys or a fishbone, and the factor then links to its analysis.",
      "Add Action items with an owner and due date, and move each through Open, In progress and Done.",
      "Move the status from Draft to In review to Published, and check Overdue actions at every review.",
    ],
    tips: [
      "Ask “how did this make sense at the time?” rather than “who did this?”",
      "A few actions that get done beat a long list. Track bigger ones in the Risk Register or Technical Debt Tracker.",
      "If you used the Incident Commander, copy its timeline across as your starting point.",
    ],
    timebox: "60–90 minutes for the review meeting",
  },
  {
    toolId: "oncall-roster",
    summary:
      "An on-call roster shows who is on call and when. Logging every page against the shift shows how heavy the load is and who is at risk of burnout.",
    whenToUse: [
      "Running any rotation where people get paged out of hours.",
      "When on-call feels heavy and you want numbers to rebalance it or cut noisy alerts.",
    ],
    steps: [
      "Under Add shift, enter the Person, Start date and End date for each rotation slot, with handover notes if useful.",
      "Set Expected pages per week as the team's agreed baseline load.",
      "Each time someone is paged, use Log a page: pick the Severity and note what fired. The page goes to the shift covering today; when shifts overlap, pick who took it (the newest shift is preselected).",
      "Read the Rotation calendar (burnout heatmap): each shift is colored by its pages per 7 days on call, so a short shift and a long one compare fairly.",
      "Each month, review Per-person paging stats and the Paging frequency by week chart, then rebalance shifts or fix noisy alerts. The rates for each person and the team cover the last 12 weeks.",
    ],
    tips: [
      "Log pages when they happen. The tool can only assign a page to the shift covering today.",
      "Note false positives in the page description. They're the cheapest pages to remove.",
      "Planned shifts have no color and count in no average, and amber or red needs 3 pages. The limits are our own rule of thumb: agree what your team can sustain.",
      "Every alert should point to a runbook; the Runbook Maturity Scorer shows which need work.",
    ],
    scales: [
      {
        name: "Pages per 7 days on call",
        values: [
          { value: "Green (under 3)", meaning: "sustainable" },
          { value: "Amber (3–5)", meaning: "heavy; keep an eye on it" },
          { value: "Red (over 5)", meaning: "burnout risk; act now" },
        ],
      },
    ],
  },
  {
    toolId: "runbook-scorer",
    summary:
      "A runbook tells the on-call engineer how to diagnose and fix a known problem. The scorer rates each runbook on freshness, completeness and recent testing, and combines them into a hygiene score out of 5.",
    whenToUse: [
      "Before a new rotation starts or new people join on-call.",
      "After an incident where a runbook was missing, wrong or out of date.",
      "As a quarterly check on operational readiness.",
    ],
    steps: [
      "Under Add a runbook, enter its Name and Owner, then click Add runbook. It starts Not scored.",
      "In Per-runbook detail, set Freshness (does it match the system today?) and Completeness (does it cover diagnosis, fix and escalation?) from 1 to 5.",
      "Answer Tested recently Yes only if someone has followed it in a drill or a real incident. Clear takes any of the three answers back to Not scored.",
      "Set Last reviewed to the date of the check. Freshness then follows the review's age and falls as it gets older (up to 30 days = 5, 90 = 4, 180 = 3, a year = 2, older = 1). Pick another level if the runbook is fresher or staler than that; it then ages from the day you picked it. Hygiene averages Freshness, Completeness and Tested (5 if yes, 1 if not) once all three are set.",
      "Sort the Runbooks table by Hygiene, fix the lowest first, and re-score after each review.",
    ],
    tips: [
      "An untested runbook often fails halfway through. A short drill finds the gaps.",
      "Give every runbook an owner, or it will go stale.",
      "Link runbooks from alerts so the on-call engineer finds them fast.",
    ],
    scales: [
      {
        name: "Hygiene (out of 5)",
        values: [
          { value: "4–5", meaning: "healthy" },
          { value: "3–4", meaning: "usable; review soon" },
          { value: "2–3", meaning: "needs work" },
          { value: "Below 2", meaning: "unreliable in an incident" },
        ],
      },
    ],
  },
  {
    toolId: "platform-maturity",
    summary:
      "A self-assessment of how well your internal platform helps developers ship. You score eight areas from 1 to 5, see them on a radar and get next steps for the weakest.",
    whenToUse: [
      "Planning a platform team's roadmap for the next quarter or half year.",
      "Checking whether platform work is reducing friction for product teams.",
    ],
    steps: [
      "Get platform engineers and a few product engineers together, so both views shape the scores.",
      "Score each dimension from 1 to 5: Golden paths, Internal Developer Platform, Runbook hygiene, On-call maturity, Self-service provisioning, Observability defaults, Deployment automation and Cognitive load reduction.",
      "Add a short note with the evidence for each score. A dimension you haven't scored stays Not assessed and is left out of the average.",
      "Check the Maturity radar for the overall shape, then read the Improvement roadmap. It lists every assessed dimension below 3 with what the next level looks like.",
      "Pick one or two dimensions to lift, click Save snapshot to log the assessment, and reassess each quarter.",
    ],
    tips: [
      "Score what most teams experience today, not the best case or the plan.",
      "Ask product teams. The platform team's own view is often more generous.",
      "Run the DevEx Survey to hear developers' view of the same friction.",
    ],
    scales: [
      {
        name: "Maturity level",
        values: [
          { value: "1", meaning: "ad hoc or missing" },
          { value: "2", meaning: "exists, but varies between teams" },
          { value: "3", meaning: "standard for most teams" },
          { value: "4", meaning: "owned, measured and widely adopted" },
          { value: "5", meaning: "the default; exceptions are rare and tracked" },
        ],
      },
    ],
    timebox: "60–90 minutes",
  },
  {
    toolId: "test-pyramid",
    summary:
      "The test pyramid says most automated tests should be fast unit tests, with fewer integration tests and only a few end-to-end ones. Enter your counts to see the shape your suite makes, and track it over time.",
    whenToUse: [
      "When the test suite is slow or flaky and you want to see why.",
      "Planning test-automation work, or checking progress after it.",
    ],
    steps: [
      "In Test counts, enter Unit tests, Integration tests and End-to-end tests and press Save counts. All three are needed; nothing is saved until they are.",
      "Read the verdict and the Shape: Pyramid, Ice-cream cone, Hourglass, Diamond (testing trophy) or Even. Layers within 5 points count as level.",
      "Optional: open Run time per layer, enter the minutes each layer takes in CI and press Save minutes. With all three in, set Weigh the layers by to Run time: the shares and the Run time card then use minutes instead of the Relative run cost.",
      "Under Snapshots, set Counts as of (backdate if you like), add a Note and press Take snapshot.",
      "Pick a snapshot in Compare today's counts with to see each layer then and now. The shape over time draws from two snapshots; delete one with its bin button (Undo in the toast).",
    ],
    scales: [
      {
        name: "Relative run cost per test",
        values: [
          { value: "Unit = 1", meaning: "fast, isolated, in-process" },
          { value: "Integration = 5", meaning: "several components or services together" },
          { value: "End-to-end = 25", meaning: "full stack, real browser or API" },
        ],
      },
    ],
    tips: [
      "Take a snapshot after each release or test cleanup.",
      "An hourglass means the integration layer is thin; an ice-cream cone means most checks run end to end, the slowest and flakiest layer.",
      "Push checks down the pyramid: if an end-to-end test checks business logic, cover that logic with unit tests instead.",
    ],
  },
  {
    toolId: "flaky-tests",
    summary:
      "A flaky test passes and fails on the same code. The scoreboard logs each one with its failed runs out of all runs, its owner and status, so the team can triage it through quarantine to fixed instead of re-running builds.",
    whenToUse: [
      "When people re-run CI “until it goes green”.",
      "To run a weekly flaky-test triage.",
    ],
    steps: [
      "In Log a flaky test, enter the Test name, Failed runs and Runs (from CI history, e.g. the last two weeks). Suite, Owner (from your team) and Description are optional; set First seen to backdate (blank means today). Press Add test.",
      "Read the verdict and the cards. Failure rate (by runs) weighs each test by how often it ran; older tests that hold only a rate are listed with it but left out of that rate.",
      "Change a test's status to Quarantined when you mute it. Each card shows how long it has been quarantined, and from 14 days an alert lists it.",
      "Set the status to Fixed when the fix lands; reopening keeps the fix date as Last fixed.",
      "Press Edit on a card to change its counts or details in place, and delete it with the bin button (Undo in the toast).",
      "Pick Sort by to order the list. A status change doesn't move a card until you press Re-sort.",
    ],
    tips: [
      "A rate from under 10 runs carries a Few runs note: one more failure moves it a lot.",
      "Quarantine is a holding pen, not a fix. Give every quarantined test an owner and a deadline.",
      "Common causes are timing, shared state between tests and test order. Weekly control limits and the trend test are in Advanced analysis.",
    ],
  },
  {
    toolId: "code-review-metrics",
    summary:
      "Code review metrics show how pull requests (PRs) move through review: how long they wait for a first review and to merge, in the team's working hours, and how that changes with PR size. Use them to spot slow or overloaded review, not to rate people.",
    whenToUse: [
      "When PRs wait days for review and work piles up.",
      "To check whether smaller PRs really merge faster for your team.",
    ],
    steps: [
      "In Log a pull request, enter the Author (from your team), when it was Opened, First review and Merged (both optional), and the Reviewers, Review comments and Lines changed. Press Add PR; times can't be in the future or out of order.",
      "Or paste rows into Import from CSV and press Check rows: rows with errors are listed by line, and merged PRs already logged are skipped. Press Import to add the rest (Undo in the toast). Paste a fresh export each week: it also updates the PRs logged as open.",
      "In Working hours, set Day starts and Day ends and press Save working hours to count only those hours of each working day; leave them blank for whole days, or press Count whole days instead to go back. Working days and holidays come from the ceremony cadence.",
      "Read the verdict and the cards: Median time to first review and Median cycle time show from 3 PRs, P85 cycle time from 5. Open PRs count too, as waiting up to when each was last saved; while fewer than half are reviewed or merged you see how many are, and the longest wait.",
      "Review flow by PR size compares small, medium and large PRs and flags large ones merged with no comment. The weekly median line draws once two weeks have three merges each.",
      "Edit or delete a PR in the Logged pull requests table. Intervals, control limits and the trend test are in Advanced analysis.",
    ],
    tips: [
      "Look at P85, not just the median. The slow tail is where people wait.",
      "Delete a PR closed without merging, or it counts as waiting for good. An import with mergedAt and closedAt columns does it for you.",
      "PRs over 400 lines usually wait longer and get fewer comments; splitting them speeds review.",
      "The view is the team's and never ranks authors: numbers used to rate people get gamed.",
    ],
  },
  {
    toolId: "quality-cost",
    summary:
      "Cost of quality (COQ) adds up what you spend preventing and finding defects and what defects cost when they get through, quarter by quarter, and tracks the share that goes on failures.",
    whenToUse: [
      "Making the case for more investment in testing, reviews or training.",
      "Quarterly or yearly quality reviews with leadership.",
    ],
    steps: [
      "Optional: in Log a quarter, type your Blended hourly rate, what an hour of the team's time costs. It stays unset until you type one.",
      "Pick the Quarter and enter the costs you know: Prevention (training, code review), Detection (testing, audits; textbooks call it appraisal), Internal failure (rework caught before release) and External failure (fixes after release, refunds). A cost left blank reads Not entered, never $0.",
      "For time spent, press Hours × rate under a category and type the hours: the cost is worked out from your rate. Press Save quarter.",
      "Read the verdict and the four cards for the quarter shown, and pick another in Quarter shown.",
      "Failure share by quarter draws from two quarters; Advanced analysis runs a trend test from six.",
      "Edit or delete a quarter in the Quarters table (Undo in the toast). Clear history asks first and keeps the rate.",
      "Figures saved before quarters appear under Figures from before quarters: pick the quarter they cover and press Save as a period, or Discard them.",
    ],
    tips: [
      "A failure share above 30% is flagged. That line is a common rule of thumb, not a measured benchmark: your own quarters are the evidence.",
      "An External / internal ratio above 1 means more defects reach customers than you catch. Look at detection first.",
    ],
  },
  {
    toolId: "threat-model",
    summary:
      "Threat modeling asks “what could go wrong?” for each service, using the six STRIDE categories. The registry keeps every threat with its severity, mitigation and status, so security gaps stay visible.",
    whenToUse: [
      "Designing a new service or a significant change, ideally before you build it.",
      "Before a security review, audit or penetration test.",
      "Revisiting existing services once or twice a year.",
    ],
    steps: [
      "Sketch how data flows through the service and where it crosses trust boundaries, such as user to API or API to database.",
      "Walk through STRIDE: Spoofing (faking an identity), Tampering (changing data), Repudiation (denying an action), Information Disclosure (leaking data), Denial of Service (making it unavailable), Elevation of Privilege (gaining rights you shouldn't have).",
      "Under New threat, enter the Service, STRIDE category, Severity and Mitigation, then click Add threat.",
      "Move each threat through Open, Mitigating and Mitigated, or Accepted when the team consciously decides to live with it.",
      "Check the STRIDE coverage matrix. A dash means no threats recorded for that category; make sure that's real, not a gap.",
      "Read the Mitigation rate with the line under it. Accepted threats are left out of the rate, so it turns green (from 60%) only when no level 4–5 threat is open, being mitigated or accepted.",
    ],
    tips: [
      "For accepted threats, write the reason and who accepted them in the description.",
      "Put high-severity mitigations on the backlog, not just in a note.",
      "Run it with the developers who know the code, not only security staff.",
    ],
    scales: [
      {
        name: "Severity",
        values: [
          { value: "1–2", meaning: "low impact or hard to exploit" },
          { value: "3", meaning: "moderate" },
          { value: "4–5", meaning: "critical; shown in the Critical (4-5) card, fix first" },
        ],
      },
    ],
    timebox: "60–90 minutes per service",
  },
  {
    toolId: "vuln-burndown",
    summary:
      "A vulnerability burn-down tracks open security vulnerabilities by severity over time and checks each one against a fix deadline (SLA). It shows whether the backlog is shrinking and which items are overdue.",
    whenToUse: [
      "Working through findings from a scanner, penetration test or bug bounty.",
      "Reporting security posture to leadership or auditors.",
    ],
    steps: [
      "Under Log a vulnerability, enter the CVE (if any), Severity, SLA target (days), Owner and a description, then click Add vuln. The SLA fills in from the severity.",
      "Set Found on to the day it was found: its age and deadline count from then. Tick Known to be exploited (CISA's KEV list names them) and Internet-facing where they apply, and the SLA shortens.",
      "Learned more, such as that it's now being exploited? Change its severity or the switches in Edit, and the suggested SLA follows. One you typed stays, with the suggestion beside it.",
      "Move each through Open, In Progress and Resolved. Use Accepted only for risks the team has formally chosen to live with.",
      "Watch Overdue now. The list puts exploited items first, then overdue ones, and shows each item's age against its SLA.",
      "Read the sentence at the top weekly: it compares what came in with what was fixed in the last 4 weeks. Half fixed within counts items still open, so ignoring old ones can't improve it.",
    ],
    tips: [
      "Prioritize by exposure as well as severity: an internet-facing High can matter more than an internal Critical.",
      "Review Accepted items regularly. The tool flags any that are older than twice their SLA.",
      "Repeated findings in one area may need a design fix; add them to the Threat Model Registry.",
    ],
    scales: [
      {
        name: "Default SLA",
        values: [
          { value: "Critical", meaning: "fix within 7 days" },
          { value: "High", meaning: "within 30 days" },
          { value: "Medium", meaning: "within 60 days" },
          { value: "Low", meaning: "within 90 days" },
          { value: "Exploited", meaning: "within 14 days, or 3 if internet-facing" },
        ],
      },
    ],
  },
  {
    toolId: "control-map",
    summary:
      "A compliance control map lists the controls your team runs, ties each to a framework requirement such as SOC 2 or ISO 27001, and collects evidence that it works. It shows how close you are to being ready for audit.",
    whenToUse: [
      "Preparing for a SOC 2, ISO 27001, HIPAA or GDPR audit.",
      "Keeping evidence current between audits, so there's no scramble at the end.",
    ],
    steps: [
      "Under New control, enter the Control ID (e.g. CC6.1 or A.9.4.2), Framework, Title, Owner and Initial status, then click Add control.",
      "Add evidence links to each control: policies, tickets, screenshots, logs or runbooks that show it working.",
      "Move the status from Not Started through In Progress to Implemented, then to Verified once someone has checked the evidence.",
      "Use the Compliance dashboard for progress per framework, and Open gaps for what's left. Verified with evidence counts the Verified controls that have evidence attached.",
      "Review monthly: refresh stale evidence and follow up with owners of open gaps.",
    ],
    tips: [
      "Every control needs a named owner. Auditors will ask who runs it.",
      "Evidence should show the control working over time, not just a policy saying it should.",
      "This is a planning aid, not legal advice. Confirm scope with your auditor.",
    ],
    scales: [
      {
        name: "Status",
        values: [
          { value: "Not Started", meaning: "no control in place yet" },
          { value: "In Progress", meaning: "being built or rolled out" },
          { value: "Implemented", meaning: "in place, evidence not yet checked" },
          { value: "Verified", meaning: "evidence reviewed; ready for the auditor" },
        ],
      },
    ],
  },
  {
    toolId: "a11y-tracker",
    summary:
      "An accessibility audit tracker logs each barrier found against the Web Content Accessibility Guidelines (WCAG), by component and severity, and shows open issues burning down over time.",
    whenToUse: [
      "After an accessibility audit, automated scan or testing with disabled users.",
      "Working toward a WCAG AA target or a legal accessibility requirement.",
    ],
    steps: [
      "Under Log a11y issue, enter the Component, the WCAG criterion (e.g. 1.4.3 for contrast; its name and level appear below), the Severity and a description with repro steps, then click Add issue.",
      "Log one issue per failure per component, so each fix can be tracked on its own.",
      "Set the status to In Progress when work starts and Resolved once the fix is checked.",
      "Use Open issues by component to find the components with the worst open issues. Fix shared components first.",
      "Check Open issues over time (by severity) weekly, and re-test fixes with a keyboard and a screen reader.",
    ],
    tips: [
      "Automated scanners catch only some problems. Test with a keyboard and a screen reader too.",
      "Level AA needs every A and AA criterion met, so one minor issue there still misses it.",
      "Fixing a shared component fixes every page that uses it.",
      "Add an accessibility check to your Definition of Done Builder so new issues stop appearing.",
    ],
    scales: [
      {
        name: "Severity",
        values: [
          { value: "Critical", meaning: "blocks some users completely" },
          { value: "Serious", meaning: "major barrier; the workaround is hard" },
          { value: "Moderate", meaning: "causes difficulty; a workaround exists" },
          { value: "Minor", meaning: "an annoyance" },
        ],
      },
    ],
  },
  {
    toolId: "bug-triage",
    summary:
      "Bug Triage sorts new bugs on a grid of how bad each one is against how soon it needs fixing. Each cell says what to do next, and the page shows which bugs have waited longer than they should.",
    whenToUse: [
      "Bugs arrive faster than anyone reads them.",
      "After a bug bash or a test session.",
      "The team argues about which bug comes first.",
    ],
    steps: [
      "Log a bug in one line. More details holds the steps, what you expected and what happened.",
      "Triage the oldest first: answer the quick checks, then place it by severity and priority.",
      "Fix now logs it as an interrupt in the running sprint; next or later adds it to the backlog tagged bug; some day closes it with a reason.",
      "All bugs shows each bug's age and which are past their fix-by target, and a bug whose work is done offers Close as fixed.",
      "Ask Amr for severities suggests a severity, a priority and likely duplicates for you to accept, and Suggest severities without AI does the same from the checks.",
    ],
    tips: [
      "Severity is how bad, priority is how soon, so keep them apart.",
      "A duplicate closes pointing at the bug it repeats.",
    ],
    timebox: "Ten minutes, a few times a week.",
  },
  {
    toolId: "test-sessions",
    summary:
      "Test Sessions runs exploratory testing in timed sessions. Each starts from a charter that says what to explore, with what, and what you want to learn; you take notes as you go, and the debrief says what was covered and what was found.",
    whenToUse: [
      "A story needs testing beyond its scripted checks.",
      "Before a release.",
      "A part of the product keeps surprising people.",
    ],
    steps: [
      "Plan a session: the charter, a tester, a story if there is one, and a length from 15 minutes to 4 hours.",
      "Start it to claim the timer, then add notes, bugs, questions and ideas, one line each.",
      "At the end, send the bugs to Bug Triage with one Undo.",
      "Debrief: how much was covered, how the time split between testing, bugs and setup, and what's next.",
      "Ask Amr suggests charters from a story's notes and criteria, and Suggest charters without AI builds them from its Given/When/Then and ten lenses, such as limits, roles or a slow network.",
    ],
    tips: ["One charter per session: a new idea becomes the next session's charter."],
    timebox: "A session is usually 45 to 90 minutes.",
  },
];
