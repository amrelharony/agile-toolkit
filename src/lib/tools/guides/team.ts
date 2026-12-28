import type { ToolGuide } from "./types";

/** Guides for the "Team & people" tools. Loaded on demand (see ./index.ts). */
export const GUIDES: ToolGuide[] = [
  {
    toolId: "psych-safety",
    summary:
      "Psychological safety is the shared belief that it's safe to take interpersonal risks on the team, like admitting a mistake or asking for help. This tool runs Amy Edmondson's seven-statement survey in anonymous rounds, each keeping only how many people chose each answer.",
    whenToUse: [
      "When people stay quiet in meetings or problems surface late.",
      "Every quarter, or after a reorg, a new manager or a hard incident.",
    ],
    steps: [
      "Under Run a round, type a Round name (left blank, it's Round N), set Taken on and, if you like, the Sprint.",
      "Press Run a live round, give your name, tick the consent, then share the link with Copy link or Show QR code. Everyone answers the seven statements on their own phone; you see only how many have answered.",
      "Press Reveal results once 5 have answered, then Save round. A live round is asked once: end the room when you're done. With paper slips (never a show of hands, so nobody's answer is seen), press Enter counts (where live rounds aren't available, the count boxes show on their own), type how many chose each answer, then Show totals and Save round.",
      "Under Results, read the Team score, the Lowest statement and the Change since the round before. Q1, Q3 and Q5 are reverse-scored, so a higher score always means more safety. Each statement also shows how many answered at each end: Far apart means a third or more at both, which an average hides.",
      "When a statement falls by more than 0.5, Send to… → Retro topic (no names) raises it. Compare rounds puts any two rounds side by side with From and To.",
      "Discuss the lowest or falling statement as a team, without asking who answered what, and agree one small change to try.",
    ],
    tips: [
      "A round keeps nothing per person. Results wait for 5 responses, and a statement with fewer than 5 answers is withheld: in a small team, three answers can point at a person.",
      "Never use the score to rank teams or judge a manager. Once it's a target, people stop answering honestly.",
      "Under Rounds, rename or redate a round, or delete it with Undo. Answer sheets saved one by one before rounds, with any names typed on them, are still stored and show as one round, Earlier responses. Delete it to remove them.",
    ],
    scales: [
      {
        name: "Agreement",
        values: [
          { value: "1–2", meaning: "disagree with the statement" },
          { value: "3", meaning: "neither agree nor disagree" },
          { value: "4–5", meaning: "agree with the statement" },
        ],
      },
    ],
    timebox: "5 minutes to answer, 30–45 minutes to discuss the results",
  },
  {
    toolId: "mood-tracker",
    summary:
      "A mood tracker is a quick daily check-in where each person picks how they feel, from Rough to Great, by name or anonymously. Over two weeks it shows patterns in team energy that are easy to miss day to day.",
    whenToUse: [
      "During a demanding period, such as a release crunch or a reorg, to spot strain early.",
      "As a warm-up at the start of standup.",
      "When you want some data on morale to bring to a retro.",
    ],
    steps: [
      "Under How the team checks in, pick By name or Anonymous. Anonymous records only team pulses: how many picked each face on a day, never who.",
      "By name: under Check-ins by name, each person (or you, for them) picks a face; a note typed first is saved with it. To fill in a missed day, change Check-ins for or click the day in the heatmap.",
      "For a pulse, in either mode: under Anonymous pulse, set Pulse for and press Run a live round, give your name, tick the consent, then share the link with Copy link or Show QR code. Everyone picks a face on their phone; press Reveal results once 3 have answered, then Save round. Or collect paper slips (never a show of hands, so nobody's face is seen), press Enter counts (where live rounds aren't available, the count boxes show on their own), type how many picked each face, then Show totals and Save round.",
      "Read the 14-day average (it needs check-ins from 3 people; a pulse counts each answer as a person) and the Trend (from 6 days with check-ins). Daily team average charts it; its Advanced analysis adds shifts and a trend test.",
      "When the team averages 2.5 or less on 3 check-in days in a row, each with 3 or more check-ins, the Low mood callout offers Send to… → Retro topic (no names).",
    ],
    tips: [
      "One bad day is noise. Three in a row is worth a conversation.",
      "Make it optional, and never ask someone to explain a low score in front of the group. Follow up privately, for example in a 1:1.",
      "By name, everyone with access sees each face and note. If that doesn't suit the team, check in anonymously. Check-ins by name already saved stay, hidden but still in the team average: clear them with the eraser under By name first if they should go.",
      "A second check-in for the same day replaces the first. Clear one with the eraser on its row, or delete a pulse; Undo puts it back.",
    ],
    scales: [
      {
        name: "Mood",
        values: [
          { value: "Rough / Low", meaning: "a hard or below-par day" },
          { value: "Neutral", meaning: "an okay day" },
          { value: "Good / Great", meaning: "a good or great day" },
        ],
      },
    ],
  },
  {
    toolId: "kudos",
    summary:
      "A kudos wall is a shared place to thank teammates for what they did. Each kudos is an Agile at Work card, like the printed ones, with a short message, and Not thanked yet shows who nobody has thanked lately.",
    whenToUse: [
      "Right after someone helps you, unblocks the team or goes beyond their role.",
      "At the end of a sprint, to bring appreciation to the retro.",
      "In remote teams, where good work is easy to miss.",
    ],
    steps: [
      "Under Card, pick the habit (Focus, Ownership, Real needs or Trust), then the episode card that matches what they did. If nothing matches, pick Open for Thank you! or Great teamwork!, and, if you like, the episode it reminds you of. A link with ?ep=NN starts on that episode's card.",
      "Choose the person in To. Nobody is picked for you, though a Suggested name may appear. Pick “Type a name…” for someone who isn't listed; a name that isn't on the team offers Add to the team.",
      "In Thank you for, write up to 50 words on exactly what they did, then click Send kudos or press Ctrl+Enter. First names and general thanks only: no customer names or internal details.",
      "Signed out, your kudos stays private: Send gives a link and a card image to pass on, and nothing is saved unless you tick Keep a copy in this browser. Whoever gets the link can keep the card.",
      "Signed in, Not thanked yet names the teammates no kudos has reached in the Window (Sprint, Last 30 days or All time). Click Send to <name> to write them one.",
      "Click Add to retro on a card to put it in the current retro's appreciations, and read the week's kudos out there. React or reply to a card, and use Export for Markdown, CSV or a PNG of the wall.",
    ],
    tips: [
      "Thank what the person did, not who they are. “You asked what could wait” means more than “You're great”.",
      "Don't count or rank kudos. They are thanks, not a scoreboard, and never feed into performance reviews.",
      "Replies thank the sender and don't count as kudos for anyone.",
      "Example kudos are never posted, shared with the room or added to the retro.",
      "Signed in, Show on a screen puts the kudos you tick on a TV; who sent each one stays hidden unless you show it.",
    ],
  },
  {
    toolId: "maturity",
    summary:
      "An agile maturity assessment rates how established the team's practices are across eight areas, such as Scrum Practices and Technical Excellence. Each saved, dated assessment gives a level and an overall score from 0% to 100%, a trend over time and a roadmap toward a target level.",
    whenToUse: [
      "When a team wants a baseline at the start of its agile journey.",
      "Every 3–6 months, to choose where to focus improvement.",
    ],
    steps: [
      "As a team, pick each dimension's level as it is today, not where you'd like to be; the text under it says what that level looks like. A dimension stays Not scored until you pick, and Clear takes a pick back.",
      "If people disagree, discuss the evidence. When in doubt, pick the lower level.",
      "Set Taken on to the day you scored it (backdate if needed) and click Save assessment. It saves once all eight are scored.",
      "Read the latest assessment: the radar against the previous one, and what changed since. From two assessments, Trend charts the overall score.",
      "Pick a Target level. The Improvement roadmap lists a step for each dimension below it, weakest first; Send to… → Retro action makes a step a retro action to follow up.",
      "Re-score every 3–6 months: Start from the last assessment copies its scores into the new draft. Edit a saved assessment's day or note in place, or delete it with Undo.",
    ],
    scales: [
      {
        name: "Maturity level",
        values: [
          { value: "1 Initial", meaning: "ad hoc and inconsistent" },
          { value: "2 Developing", meaning: "in place but uneven" },
          { value: "3 Defined", meaning: "consistent, timeboxed and documented" },
          { value: "4 Managed", meaning: "measured, visible and followed up" },
          { value: "5 Optimizing", meaning: "continuously experimenting and improving" },
        ],
      },
    ],
    tips: [
      "It's a conversation starter, not a grade. Scores used as targets get inflated.",
      "Move one level at a time. Jumping from 1 to 4 rarely sticks.",
      "Until an assessment is saved, the team has no maturity level, so other tools don't assume level 1.",
      "Pair it with the Squad Health Check to hear how the team feels about its work.",
    ],
    timebox: "45–60 minutes",
  },
  {
    toolId: "skills-matrix",
    summary:
      "A skills matrix maps who on the team can do what. It shows the skills nobody can do (gaps) and the ones that hang on one person (single points of failure), and plans who learns what.",
    whenToUse: [
      "When planning cross-training or onboarding.",
      "Before someone leaves, goes on long leave or changes team.",
      "When work keeps queuing behind one specialist.",
    ],
    steps: [
      "Add your team on the Team page first: each person becomes a column. People from an older matrix whose names match the team are merged; anyone else shows as Not on the team, with Add to the team or remove.",
      "Under Add a skill, type the Skill and click Add skill. Set Target people and At level when it needs more than one person, for example 2 at Advanced or above. Skills listed on the Team page but missing here are offered with Add all (Add it for one).",
      "Each person rates themselves: click their cell and pick a level. Clear takes a rating back to Not rated, which never counts.",
      "Read each skill's row: Gap means nobody is at Intermediate or above, Single point of failure names the one person who is, and Below target compares with the target.",
      "Under Cross-training plan, click Add to plan on a suggested pair, or add your own with a Learner, an optional Mentor (none means outside help), the level and a Due day. Click Done once the learner has got there.",
      "Review it every quarter and whenever someone joins or leaves. Reset clears the skills, ratings and plan after you confirm, with Undo; the team stays.",
    ],
    scales: [
      {
        name: "Proficiency",
        values: [
          { value: "None", meaning: "hasn't worked with it" },
          { value: "Beginner", meaning: "learning; needs help" },
          { value: "Intermediate", meaning: "handles routine work alone" },
          { value: "Advanced", meaning: "handles complex work and helps others" },
          { value: "Expert", meaning: "the go-to person; can teach and set direction" },
        ],
      },
    ],
    tips: [
      "Agree what each level means for your team before rating, since self-ratings vary.",
      "A single point of failure is one person at Intermediate or above, even if they're only Intermediate.",
      "When a learner's rating reaches the level, the plan asks “mark it done?”. Done is never ticked for you.",
    ],
  },
  {
    toolId: "raci",
    summary:
      "A RACI matrix makes clear who does what for each activity: who is Responsible for doing the work, who is Accountable for the result, who is Consulted and who is Informed. Your teammates or group roles are the columns, and the checks show where the load piles up.",
    whenToUse: [
      "When ownership is unclear or work falls between roles.",
      "When setting up a new team, project or process that involves several roles.",
      "After a handoff went wrong because someone wasn't told.",
    ],
    steps: [
      "Under Add to the matrix, pick a teammate in Person or role (or type a group like Dev Team) and click Add column. Add everyone on the team adds the rest of the roster. An empty matrix offers Start from the Scrum roles.",
      "Name an Activity and click Add activity for each piece of work.",
      "In each cell, press R, A, C or I; press it again to clear it. A and R can go together (A/R); C or I stands alone.",
      "Give every activity exactly one A and at least one R. Checks flags any that don't, and load warnings: someone Accountable for more than half of 4 or more activities, or more than 3 roles consulted on one.",
      "Letters per role counts each role's R, A, C and I. Review the matrix with everyone named in it, and update it when roles change.",
    ],
    scales: [
      {
        name: "RACI",
        values: [
          { value: "R", meaning: "Responsible: does the work" },
          { value: "A", meaning: "Accountable: owns the result and signs off; one per activity" },
          { value: "C", meaning: "Consulted: gives input before or during the work" },
          { value: "I", meaning: "Informed: kept up to date on progress or decisions" },
        ],
      },
    ],
    tips: [
      "Too many Cs slows everything down. Consult only people whose input changes the result.",
      "Click a name to rename it; a column renamed to a teammate's name links to them.",
      "Delete a row or a column with Undo. Clear the matrix asks first and can be undone too.",
      "An activity with no letters yet is not assigned, not an error.",
    ],
    timebox: "30–60 minutes",
  },
  {
    toolId: "onboarding-tracker",
    summary:
      "The onboarding tracker follows each new joiner through milestones from a template you can edit, from first commit to mentoring a peer. It shows the time to a first PR and to productivity, and a ramp curve that counts each day only for the people who have been there that long.",
    whenToUse: [
      "From a new team member's first day.",
      "When ramp-up feels slow and you want to see where people get stuck.",
      "To check whether onboarding changes, like better docs or a buddy, actually help.",
    ],
    steps: [
      "Under Add a new joiner, pick their Name from the team (or type it and choose Add to the team), their Role, an optional Buddy and their Start date (backdating is fine), then click Add onboardee.",
      "Tick a milestone when it's reached. It records today; change Reached on to the day it really happened.",
      "Click a milestone's name to rename it, or change its target days, for that person only. Add a note when something helped or got in the way.",
      "Check weekly. A milestone is “due soon” in the last fifth of the days from the target before it to its own, and “overdue” after its target.",
      "Read the KPIs: each average shows once 3 people have reached that milestone. It leaves out anyone still waiting for it, so it says how many there are and how long the longest has waited.",
      "Under Milestone template, rename, retarget, add or remove (with Undo) the milestones new joiners start with, and set KPI to mark which one counts as the First PR or as Productive. Use the built-ins goes back to the six defaults.",
    ],
    scales: [
      {
        name: "Built-in targets (days from start)",
        values: [
          { value: "3–7", meaning: "first commit, first PR" },
          { value: "14–30", meaning: "first merge, first production deploy" },
          { value: "60–90", meaning: "independent feature, mentor a peer" },
        ],
      },
    ],
    tips: [
      "Template changes apply to people you add afterwards; everyone already here keeps their own copy.",
      "The KPIs follow the milestone marked First PR or Productive, so renaming it never breaks them.",
      "A slow first PR usually points to setup and access problems. Fix them before the next hire.",
      "Give each new joiner a buddy. The Team Skills Matrix helps you pick one.",
    ],
  },
  {
    toolId: "devex-survey",
    summary:
      "Developer experience (DevEx) is how developers feel about their daily work. This survey covers its three core dimensions, flow state, feedback loops and cognitive load, to find what slows the team down.",
    whenToUse: [
      "Every month or quarter, to track how working conditions change.",
      "When delivery slows and you want the developers' view of why.",
      "Before and after a tooling or process change, to see if it helped.",
    ],
    steps: [
      "Ask each developer to rate the three areas from 1 to 5, ideally anonymously.",
      "Log each answer: set the Date, leave Respondent blank to keep it anonymous, pick 1–5 for each area (nothing is pre-selected), add Comments and click Submit response.",
      "Read the averages. Higher is better for flow and feedback; lower is better for cognitive load.",
      "Use the Score distribution chart to see whether a low average comes from a few people or the whole team.",
      "Read the comments, pick the weakest area and agree one fix before the next round. The averages show the latest round and what changed since the one before; ten days without an answer end a round.",
    ],
    scales: [
      {
        name: "Flow state",
        values: [
          { value: "1", meaning: "constantly interrupted" },
          { value: "5", meaning: "uninterrupted deep work" },
        ],
      },
      {
        name: "Feedback loops",
        values: [
          { value: "1", meaning: "slow or stale" },
          { value: "5", meaning: "fast and trusted" },
        ],
      },
      {
        name: "Cognitive load",
        values: [
          { value: "1", meaning: "low (good)" },
          { value: "5", meaning: "overwhelming (bad)" },
        ],
      },
    ],
    tips: [
      "Share the results and the fix you chose, or people stop answering.",
      "Pair perceptions with system data, such as the DORA Scorecard.",
    ],
  },
  {
    toolId: "space-pulse",
    summary:
      "SPACE looks at developer productivity from five angles: Satisfaction and well-being, Performance, Activity, Communication and collaboration, and Efficiency and flow. This pulse records one team rating per quarter so you can see where to invest.",
    whenToUse: [
      "Once a quarter, as a team-level productivity check-in.",
      "When leaders want a view of productivity that isn't just output counts.",
    ],
    steps: [
      "Collect each person's 1–5 rating for the five dimensions, then agree on or average them into one team score. Performance means outcomes like quality and impact; Activity means volume, like commits and reviews.",
      "Pick the Quarter (one that already has a pulse says logged), set the sliders and add a Description of the quarter.",
      "Click Add pulse. For a quarter that already has a pulse, it shows the logged and new scores and asks before replacing it.",
      "Each card shows the score with an arrow against the prior quarter, and the Radar shows the latest shape.",
      "Pick the lowest or fastest-falling dimension and agree one investment for next quarter.",
    ],
    scales: [
      {
        name: "Score",
        values: [
          { value: "1–2", meaning: "a real problem (shown in red)" },
          { value: "3", meaning: "okay" },
          { value: "4–5", meaning: "a strength (shown in green)" },
        ],
      },
    ],
    tips: [
      "Never judge productivity by Activity alone. SPACE says to read several dimensions together.",
      "For a closer look at flow and cognitive load, run the DevEx Survey.",
      "Always write the Description. Without context, old scores are hard to explain.",
    ],
  },
  {
    toolId: "tech-radar",
    summary:
      "A tech radar shows which technologies the team uses, is trying, is exploring or wants to avoid. Each item, called a blip, sits in one of four rings (Adopt, Trial, Assess, Hold) and one of four quadrants.",
    whenToUse: [
      "When the team needs a shared view of its tech choices, for onboarding or architecture talks.",
      "When the same “should we use X?” debate keeps coming back.",
      "Every few months, to review and retire tools.",
    ],
    steps: [
      "Add a blip: type its Name, pick a Ring and a Quadrant (Languages & Frameworks, Tools, Platforms or Techniques), and write the rationale.",
      "Put new items in Assess or Trial. Move a blip to Adopt only after real use on a project.",
      "Use the ring menu on each blip to move it as your view changes. Recently moved counts moves in the last 30 days.",
      "Review the radar as a team every few months, and question anything in Hold that is still in use.",
    ],
    scales: [
      {
        name: "Rings",
        values: [
          { value: "Adopt", meaning: "proven here; the default choice" },
          { value: "Trial", meaning: "use on a project that can handle the risk" },
          { value: "Assess", meaning: "worth exploring to understand the impact" },
          { value: "Hold", meaning: "don't start new work with it" },
        ],
      },
    ],
    tips: [
      "Always write the rationale. A blip without a reason invites the same debate again.",
      "Record big moves, like adopting a new framework, in the Decision Log (ADR).",
      "Keep it small. A radar with a hundred blips stops being read.",
    ],
  },
  {
    toolId: "dod-builder",
    summary:
      "The Definition of Done (DoD) is the shared checklist every backlog item must meet before the team calls it done. Write the criteria here, tick them on each story's Sprint board card, and see how many done stories meet them, sprint by sprint.",
    whenToUse: [
      "Forming a new team, or when “done” means different things to different people.",
      "When bugs or rework keep coming back from work that was marked done.",
      "At a retro, to check whether the team is living up to its own quality bar.",
    ],
    steps: [
      "Write a Criterion, pick a Category and keep Required ticked unless it's optional, then click Add criterion. With none yet, Start from common criteria adds a starter set.",
      "On the Kanban Sprint board, open DoD on a story's card (“DoD 3 of 5”) and tick each criterion the story meets. Moving a story to Done with required criteria open says so; it never blocks.",
      "Pick a Sprint. The sentence, Meeting the DoD and Adherence say how many of its done stories meet every required criterion, and Done stories in <sprint> lists what each still needs, with Tick them on the Sprint board.",
      "Adherence by sprint charts it from 2 sprints with done stories. Its Advanced analysis adds a trend test from 6 sprints and control limits from 8.",
      "On Release Readiness, Add the Definition of Done gate to check the done stories each release links against these criteria.",
    ],
    tips: [
      "Keep the Required list short enough that the team really meets it every time. Add criteria as the team's skills grow.",
      "Click a criterion's words to edit it. Delete has Undo, and the stories keep their ticks; Clear the criteria asks first.",
      "Every sprint is checked against today's required criteria, so a criterion added later counts against earlier sprints too. A closed sprint's review and board don't count one against stories done before it was added.",
      "The DoD applies to every item; acceptance criteria apply to one story. You need both.",
    ],
  },
  {
    toolId: "one-on-one",
    summary:
      "A 1:1 is a regular private conversation between a manager and a team member about their work, wellbeing and growth. The tracker keeps a rolling agenda per pair, follows actions through to Done and flags a report whose next 1:1 is late. No agent can read the notes.",
    whenToUse: [
      "Every week or two between a manager and each direct report.",
      "When follow-ups from past 1:1s keep getting lost.",
    ],
    steps: [
      "Under Start a new 1:1, pick the Manager and the Report from the team (or type them) and the Date (backdate it to log a past 1:1), then click Start meeting. Open items and Actions from your last 1:1 with the same person carry over.",
      "Add agenda items before or during the meeting. Let the report bring most of them.",
      "Actions from a coaching session with the same person show under From coaching; Add to agenda puts one on this 1:1.",
      "Pick each item's status. For an Action, fill in the action, Owner and due date. Done records today; change Done on to backdate it.",
      "Click an item's text to edit it, use Edit details for the people, date or description, and write Notes (saved when you click out of the box).",
      "Under Cadence per report, pick each report's Cadence (every 1 to 4 weeks). Without one, their usual gap counts once they've had four 1:1s. A late 1:1 shows “→ N days overdue”, and the timeline shows the rhythm.",
      "Delete a 1:1 or an item with Undo. Export gives the cadence and the 1:1s as Markdown, or each 1:1's agenda and actions as CSV.",
    ],
    scales: [
      {
        name: "Agenda status",
        values: [
          { value: "Open", meaning: "not covered yet; carries over to the next 1:1" },
          { value: "Discussed", meaning: "covered, nothing more to do" },
          { value: "Action", meaning: "needs follow-up by an owner; carries over until done" },
          { value: "Done", meaning: "the follow-up is finished, on the day in Done on" },
        ],
      },
    ],
    tips: [
      "It's the report's meeting. Talk about growth and blockers, not a status update.",
      "Mark a finished action Done: it's never overdue and never carried over again.",
      "A carried-over action counts once, in the 1:1 it was carried to.",
    ],
    timebox: "30–60 minutes",
  },
  {
    toolId: "working-agreement",
    summary:
      "A working agreement is a short set of rules the team writes together about how it communicates, meets, decides and works. The builder records each person's consent, writes rules from four templates, saves check-ins on whether the rules work and keeps versions you can compare.",
    whenToUse: [
      "When a new team forms or several people join.",
      "When the same friction keeps coming up in retros, like slow reviews or late replies.",
      "Every few months, to check the rules still fit.",
    ],
    steps: [
      "Under Add a rule, pick a Category, write the Rule and click Add rule, or pick one from the Starter catalog.",
      "Or open a template under Templates: Urgency ladder, Core hours (filled from Team Time's shared hours), Focus time or AI use. Answer it, check the Preview and click Add rules. Apply it again to change them: consent stays.",
      "Open a rule's Consent and answer for each teammate: Consent, Concern (with a note) or Object.",
      "Every month or so, mark each rule Working, Partly or Not working on its card, then under Check-in round set the Day and click Save check-in round.",
      "Adherence by check-in charts the saved rounds from two, a rule partly working counting as half; its Advanced analysis adds a trend test from six.",
      "Under Publish and versions, add the team name and click Publish vN to keep the rules as a version, or as a proposal when not every rule has everyone's consent. Compare … with … shows any two versions or the draft.",
    ],
    tips: [
      "Keep it short. Five to ten rules people remember beat thirty nobody reads.",
      "Write behaviors (“PRs reviewed within one working day”), not values (“be respectful”).",
      "A concern still counts as consent; one objection means the rule doesn't have everyone's consent.",
      "Reword a rule and the team is asked again: answers to the old wording stay listed but no longer count.",
      "Edit a template's rule by hand and it becomes your own: applying the template again leaves it alone.",
      "A rule not working, or only partly, in the last check-in can go to the retro with Send to… → Retro topic.",
      "Rules sent from other tools, such as Kickoff or the Management Kit, arrive under Other with nobody's consent yet.",
    ],
    timebox: "60–90 minutes for the first version",
  },
  {
    toolId: "stakeholder-map",
    summary:
      "A stakeholder map places people on an Interest × Authority grid, often called a power/interest grid. Each quadrant suggests how closely to engage that person, and each stakeholder's card compares how they feel now with how you need them to feel.",
    whenToUse: [
      "At the start of a project, product or change initiative.",
      "When decisions stall or someone keeps being surprised by plans.",
    ],
    steps: [
      "Under Add a stakeholder, type the Stakeholder name and Role. Optionally set Place in, Sentiment now and Sentiment you need, then click Add stakeholder. Nobody lands in a quadrant until you place them.",
      "Place the people under Not placed yet by dragging them onto the map, or with Place in…. Drag a dot to move it, or focus it and use the arrow keys (Shift moves 3).",
      "Tap a dot to see their details beside the map. The quadrant cards count only placed stakeholders.",
      "On each stakeholder's card, set Now and Need to see the gap, such as “2 steps short”. Log the Last contact and plan the Next touch, or click Contacted today.",
      "Check Touches due for who to reach out to next, and review the map monthly or at each milestone. All stakeholders is the full table; Export gives it as Markdown or CSV.",
    ],
    scales: [
      {
        name: "Quadrants (5 or more counts as high)",
        values: [
          {
            value: "Manage Closely",
            meaning: "high authority, high interest: engage often, plan together",
          },
          {
            value: "Keep Satisfied",
            meaning: "high authority, low interest: brief them, avoid surprises",
          },
          { value: "Keep Informed", meaning: "low authority, high interest: share progress" },
          {
            value: "Monitor",
            meaning: "low authority, low interest: light touch, watch for changes",
          },
        ],
      },
    ],
    tips: [
      "Start with the Manage Closely stakeholders who are short of where you need them.",
      "A next touch is due within 7 days, and overdue once its day has passed.",
      "Be careful where you share the map. Sentiment labels can hurt if the wrong person reads them.",
      "Remove a stakeholder with Undo. Clear all asks first and can be undone too.",
    ],
  },
  {
    toolId: "adkar",
    summary:
      "ADKAR (from Prosci) names five things people need for a change to stick: Awareness, Desire, Knowledge, Ability and Reinforcement. The tracker moves each change through these stages on dated moves, and scores the groups it affects to find each group's barrier point: where adoption is stuck, and for whom.",
    whenToUse: [
      "Rolling out a new process, tool or way of working.",
      "When a change has been announced but people aren't adopting it.",
    ],
    steps: [
      "Under Add an initiative, name the change, pick an Owner from the team and set the Start date (backdate it if it started earlier). It starts at Awareness on that day.",
      "Under Groups, add each group the change affects with Add group, and score it 1–5 on the five elements. Clear takes a score back.",
      "Read the barrier: a group's first element scored 3 or lower is its barrier point, named on the card. Work on it before the later elements; an unscored element before it needs a score first.",
      "When most people have reached the next stage, set Moved on to the day it happened and click Advance stage. If adoption slips, click Step back. Undo takes a move back.",
      "Review every few weeks. Stage history shows the days spent in each stage, and the cards say how long each change has been in its stage. Click Edit to change an initiative's details.",
      "Each change also has Kotter check (how the change is led), Lean Change (insights, options and experiments to try and look back on; Ask Amr for options or Suggest without AI drafts some, and nothing is added until you press Add) and Change curve (where each group is now; Ask the group lets people pick on their own phones or on paper slips you count).",
      "Keep going until Reinforcement, and keep reinforcing after that so people don't slip back.",
    ],
    scales: [
      {
        name: "ADKAR stages",
        values: [
          { value: "Awareness", meaning: "people understand why the change is needed" },
          { value: "Desire", meaning: "people choose to take part" },
          { value: "Knowledge", meaning: "people know how to change" },
          { value: "Ability", meaning: "people can do it in real work" },
          { value: "Reinforcement", meaning: "the change is sustained so it sticks" },
        ],
      },
    ],
    tips: [
      "Don't skip stages: training (Knowledge) won't help if people don't want the change (Desire).",
      "If the tracker warns that the change is past a group's barrier, step back or work on that element with them.",
      "ADKAR describes individuals. Score a group by how many people in it are there, and follow up with the rest.",
    ],
  },
  // ── Phase 42: the meeting widgets and the research top 10 (Team & people) ──
  {
    toolId: "team-mixer",
    summary:
      "Team Mixer splits people into random groups or pairs, balanced by role or skill, keeping apart (or together) the people you say, with a new mix each round so nobody always works with the same people.",
    whenToUse: [
      "Breakout groups in a workshop or a retro.",
      "Pair rotations and coffee chats across a team, or across teams.",
      "World Café, where hosts stay at their tables and everyone else moves each round.",
    ],
    steps: [
      "Add who's mixing: the team from the Team page (each person brings their role and skills), typed names, or a pasted list.",
      "Choose groups by size or by number, pairs (a group of 3 or one person sitting out when the number is odd), or World Café tables and rounds with a host for each table.",
      "Balance by role or by skill if you like, and add keep-apart or keep-together rules, such as a manager and their report.",
      "Mix. Under the groups, Team Mixer says plainly which rule it couldn't keep, who meets again and who sits out.",
      "Mix the next round: it avoids people who have already been together. Pairs with an even number (or one sitting out) and no rules meet everyone before anyone pairs twice. Start over forgets the rounds so far.",
      "After a mix, move someone who arrives late or leaves early (the report is worked out again), and name the groups from built-in themes, or ask Amr for names on a theme where AI is on.",
      "Open a live room and show the round: everyone sees it on their phone and finds their group by typing their name.",
    ],
    tips: [
      "Keep the rules few: each one makes the mix less random.",
      "Balanced groups feel fairer than random ones, and new pairs share what they know faster.",
      "A live room gets only what you show, when you press Show.",
    ],
    timebox: "Seconds.",
  },
  {
    toolId: "sm-notebook",
    summary:
      "The Scrum Master Notebook is your own place for notes on the team: what you saw, what you tried and what to follow up, dated and tagged by event. Each week it shows the counts, the patterns and tools to try.",
    whenToUse: [
      "After a Daily Scrum or a retro, to write down what you noticed while it's fresh.",
      "Before a 1:1 or a coaching conversation, to look back at what came up.",
      "At the end of the week, to see patterns you miss day to day.",
    ],
    steps: [
      "Write a note: the day, a title if you like, and what happened. A template (observation, coaching moment, experiment, 1:1 note or impediment pattern) gives you the questions to answer.",
      "Tag it, and pick the event it came from, such as the Daily Scrum or the retro, and the tool it's about. Ask Amr for tags suggests tags from the note's words; you add the ones you want.",
      "Search, or filter by tag or event, to find notes again. Notes read as a timeline, week by week.",
      "Send a note on as an impediment or a retro action when it needs one; it links back to the note.",
      "In Week, read one week's notes together, with how many carry each tag and came from each event. Ask Amr about this week writes a summary, points out patterns and suggests tools. You edit it, tick the patterns to keep and keep it as a note, or dismiss it.",
    ],
    tips: [
      "Write what you saw, not what you think of people: notes can be read later.",
      "Your notes stay in this browser and in your backups; signed in, they sync to your own account. They never go to a live room.",
    ],
    timebox: "Two minutes per note; ten minutes at the end of the week.",
  },
  {
    toolId: "meeting-audit",
    summary:
      "Meeting Audit looks at your recurring meetings one by one: how long, how often and how many people, what each costs in person-hours a week, how the team rates it, and a verdict to keep, change or drop it. The verdicts make a ritual reset plan.",
    whenToUse: [
      "When calendars are full and the team has no time left to work.",
      "Once a quarter, as a ritual reset.",
      "When a new team, or a change in the team, brings meetings nobody questions.",
    ],
    steps: [
      "Add each recurring meeting: its name, how often it happens, how many minutes it takes, how many people attend and what it's for.",
      "The audit works out the person-hours a week each one takes: people × minutes × how often it meets.",
      "Rate each meeting with the team from 1 to 5: is its purpose clear, are the right people there, does it end with an outcome, is it the right length, does it give energy?",
      "Give each meeting a verdict, keep, change or drop, and write what to change.",
      "“Suggest changes” (Ask Amr, when his AI is on) proposes concrete changes, such as a shorter timebox, fewer people or a written update. Add the ones the team wants to the plan; Undo takes one back.",
      "The ritual reset plan lists what stays, what changes and what goes, and the time the drops free. Export it as Markdown to agree it at the next retro.",
      "Next quarter, start a new round: the ratings and verdicts clear, the meetings stay.",
    ],
    tips: [
      "Try a change for a few weeks before judging it.",
      "The Scrum events each have a purpose: change how you run one before you drop it.",
    ],
    timebox: "Thirty to sixty minutes, once a quarter.",
  },
  {
    toolId: "kickoff",
    summary:
      "Kickoff helps a new team or new work start on the same page: pick a format, fill it in together, agree it, and send what came out to the tools that keep it.",
    whenToUse: [
      "The first sprint of a new team or a new piece of work.",
      "When people join or leave the team.",
      "Work that has no one-line problem statement yet.",
    ],
    steps: [
      "Under Start a kickoff, pick a format, type a Name and a Brief (what this is and why now), and press Start the kickoff. A Team Canvas starts with the people on the Team page; an Inception deck and trade-off sliders start with Scope, Date, Cost and Quality.",
      "Fill the sections in together. Rate each worry How likely and How bad, and press What would take this away? to add the line that covers it.",
      "Or press Collect answers from phones, then Open the room: people answer without names, and nothing is added until you pick a section and press Save round.",
      "Under Draft with Amr, press Ask Amr to draft, or Draft without AI for starter lines. Nothing is added until you accept it, and every add has Undo.",
      "Under Trade-offs, put what holds firm at the top with Move up and Move down, then press This order is right.",
      "Send to… puts worries in the Risk Register, rules in the Working Agreement, assumptions in the Hypothesis Tracker, scope in the backlog, the problem statement in the Opportunity Tree or Root Cause, and the order in the Decision Log.",
      "When What's still open is empty, press Agree it, then Export. A change after that shows Changed since you agreed.",
    ],
    tips: [
      "Lines with [brackets] still need filling in.",
      "A canvas is agreed when everyone can say its goal in one line.",
      "Start another format from this brief keeps the name and brief, for a second way in.",
    ],
    timebox: "15 minutes for trade-offs; 45–90 for a canvas; half a day for an inception deck.",
  },
  {
    toolId: "team-time",
    summary:
      "Team Time helps a team spread across time zones and offices meet fairly: the hours everyone shares, a poll for a meeting time, a rotation so the same people don't always take the late call, and the days people are in the office.",
    whenToUse: [
      "A team spread across time zones.",
      "Choosing a time for a new recurring meeting.",
      "A hybrid team picking its office days.",
    ],
    steps: [
      "People: add each person's time zone, working hours, working days and office days.",
      "Shared hours shows when everyone overlaps. Make those hours your core hours in the Working Agreement.",
      "Find a time: pick a few slots, record who can make each one, then choose one.",
      "Rotate: a recurring meeting moves between times, in turn or by who has had the worst of it so far. A meeting nobody skips counts as held a day after it starts.",
      "Office days: for each site, the best anchor day and who never meets the others in person.",
      "Ask Amr writes a short note on the schedule with tips, and the page's own summary works without AI. Follow-the-sun hand-overs live in the Async Standup.",
    ],
    timebox: "Ten minutes to set up.",
  },
  // ── Phase 44: coaching, learning, assessments, scaling and games (Team & people) ──
  {
    toolId: "sm-growth",
    summary:
      "Scrum Master Growth helps you grow in the job: rate yourself in eight areas, check how your Scrum runs, and plan steps, keeping evidence of what you tried. It's for you alone: nothing goes to a live room.",
    whenToUse: [
      "Once a quarter, to see where you're growing.",
      "Before a talk with your manager or mentor about your growth.",
      "When you're new in the role and want a plan.",
    ],
    steps: [
      "My check: rate the 32 statements, then Save my answers. The radar shows your areas beside your last check.",
      "Ask Amr for a summary, or Suggest without AI. Each focus line you Keep goes on your growth plan as a step.",
      "Scrum audit: answer Yes, Partly, No or Not sure for each line, then Save the audit. Send a line that needs work on with Fix at the next retro or Talk about it at the retro.",
      "Growth plan: Add step, or Show the ideas for an area and Add one. Then Start it, mark it Done, and Add evidence of what you tried.",
      "Export your latest check, your latest audit and your plan.",
    ],
    tips: [
      "Rate what you do, not what you know.",
      "To hear how your team sees your work, run an upward round in Feedback Studio.",
    ],
    timebox: "15 minutes for the check, 10 for the audit",
  },
  {
    toolId: "team-assessments",
    summary:
      "Team Assessments runs short checks on how a team works, each built on a known model and written in our own words: teamwork, the team's stage, culture, Zombie Scrum, fluency, AI capabilities and the Agile Manifesto. Only the totals are saved.",
    whenToUse: [
      "Once a quarter, or when the team changes or gets stuck.",
      "Before a retro that needs a deeper look than a health check.",
      "Beside your DORA numbers, to look at culture and AI capabilities.",
      "When a conflict is heating up: Levels of conflict is yours alone.",
    ],
    steps: [
      "Press Use on a check, then give the round a name, the day it was taken on and, if you like, a sprint.",
      "Run a live round on everyone's phones, Enter counts from paper, or Pass one phone round. On the Zombie Scrum check, Who answers picks the team or its stakeholders, and Pair with the team's round links the two.",
      "Reveal results, then Save round. A statement with too few answers is held back.",
      "Read the results, and pick an earlier round under Compare with, or see the team beside its stakeholders under Team and stakeholders.",
      "Ask Amr for a summary, or Suggest without AI. Nothing is added until you press Keep.",
      "Use Send to… on a kept focus line for a Retro topic, a Retro action or an Impediment, or on the round for Talk about it at the retro, and export.",
    ],
    tips: [
      "Scores start a conversation. Never use them to rank teams or people.",
      "Results wait for 5 answers on Five layers, Team dynamics, Team stage, Team journey and the Culture check, and for 3 on the rest, so no one's answers can be singled out.",
      "Levels of conflict is answered by you alone with Save my answers and never opens a room. Your views stay under Just you, are never sent to another tool and hide while you present, and an AI agent you connect sees only their date and level.",
    ],
    timebox: "5 to 10 minutes to answer, 30 to 45 minutes to talk it through",
  },
  {
    toolId: "coaching-studio",
    summary:
      "Coaching Studio helps you hold coaching talks and get better at them. Walk a GROW, OSKAR or Clean Language talk step by step, agree how you'll work with someone you coach, practise a hard conversation, and see where your days go across the Scrum Master stances.",
    whenToUse: [
      "About to coach a teammate, or thinking a work situation through on your own.",
      "A hard conversation coming up.",
      "Starting to coach someone.",
      "Wondering whether your days go on coaching or on admin.",
    ],
    steps: [
      "Sessions: under New session, pick GROW, OSKAR or Clean Language, say who it's about and press Start session. Each step shows what it's for and questions to ask, and GROW's and OSKAR's steps show More from Card Decks. Add what's said, give actions a date, and press Mark done at the end.",
      "On a session about your own situation, the Talk it through card asks one question at a time: Ask Amr, or Next guide question without AI. Ask Amr to sum up, or Sum up without AI, offers lines; Add puts one in the session.",
      "Agreements: write how you'll work with the person you coach, tick Agreed for each person, then press Mark agreed. Set a review day and press Log a review when you meet.",
      "Practise: describe the talk and how they may react, press Save and practise, then type a line and press Say it. Hint checks a line before you send it. Ask Amr to debrief, or Debrief without AI, and keep what helps.",
      "Stances: spread 20 points over where your time went and press Log reading. Ask the team runs an anonymous dot vote that shows results from 5 answers.",
      "Actions from a session with someone show in your 1:1 with them, under From coaching.",
    ],
    tips: [
      "The talk and the practice aren't saved: they stay in the tab until you close it. Only the lines you add are kept.",
      "Describe people by their role. Names on your team list are swapped out before anything goes to the AI.",
    ],
    timebox: "20 to 40 minutes for a coaching talk; 10 minutes to practise a hard one.",
  },
  {
    toolId: "feedback-studio",
    summary:
      "Feedback Studio helps you give feedback people can act on, and ask for it safely. Write it as Situation, behaviour, impact, COIN or a Feedback Wrap. Then run a round where people rate a few statements about you, or about a colleague who asked, and see only totals, from five answers.",
    whenToUse: [
      "Before a 1:1 where you need to say something hard, or thank someone well.",
      "Every few months, to ask your team how you're doing as their Scrum Master, Product Owner or lead.",
      "When a colleague asks you to run a 360 for them.",
    ],
    steps: [
      "Write: pick a model, fill in its boxes and read the checks under them. Press Ask Amr to reword (Tidy without AI when AI is off): nothing changes until you pick Use.",
      "Save it as a note, and mark it given once you've said it. Ask Amr to reword sends only the note in the boxes.",
      "Ask: set up a round about you, or about a colleague who asked for it, pick the role and say how many people you'll ask.",
      "Run it: everyone answers on their own phone, you pass one phone round, or someone else counts paper slips. Results show only from 5 answers, and a statement fewer people rated stays hidden. You don't answer your own round: add your own view instead.",
      "Read the strengths and the room to grow beside your own view. Ask Amr for a summary, or press Suggest without AI, and write what you'll try.",
    ],
    tips: [
      "With fewer than 5 people, one person's answers could show: ask face to face instead.",
      "For a round about you, step out and let a teammate run it, so nobody at the host's device can see single answers.",
    ],
    timebox: "10 minutes to write a note; 10 minutes for a round in a meeting.",
  },
  {
    toolId: "know-each-other",
    summary:
      "Know Each Other helps a team learn how each person likes to work: a user manual each, a personal map, a Johari window of the words others pick for you, and a game of guessing whose fact is whose.",
    whenToUse: [
      "A new team, or someone joining one.",
      "Before a kickoff or a working agreement.",
      "A remote team that rarely talks beyond the work.",
    ],
    steps: [
      "Add a person, or Copy fill-in link and send it so people write their own. Paste replies brings their answers in.",
      "In User manuals, answer the prompts. Side by side shows everyone's answers to one prompt, and Send to… proposes a line as a Working Agreement rule.",
      "In Personal maps, add a few things on each branch. Things in common shows what people share.",
      "In Johari, Hand the screen to the person, who picks their own words and presses Save my words. Then Pass the phone and Show the window, or Enter counts from paper and Save counts. A button such as Show Maya's window opens the four panes.",
      "In Game, add up to 3 facts a person under Game facts. Set up the game, then Play on this screen or Play on everyone's phones. Game over offers Keep the facts for another game or Delete the facts we played.",
      "Ask Amr for prompts, or Suggest without AI, offers prompt ideas. Nothing is added until you press Add, and nobody's answers are sent.",
      "In a person's options, Remove Maya's entries takes out everything saved here about them. Rules sent to the Working Agreement stay there.",
    ],
    tips: [
      "Every prompt is optional.",
      "Game facts stay hidden until you play them, and never go in the export.",
    ],
    timebox: "10 minutes a person to fill in; 20 to 30 minutes for the game.",
  },
  {
    toolId: "training-planner",
    summary:
      "Training Planner helps you plan a session that people learn by doing. Each module has four timed parts, the 4Cs: Connections, Concepts, Concrete practice and Conclusions. Run a module on a step timer, then log how it went.",
    whenToUse: [
      "Teaching the team something new, such as Scrum, splitting stories or a tool.",
      "A skill nobody on the team can do yet, or a topic your community of practice wants a session on.",
      "Turning a talk into a session where people try the idea for themselves.",
    ],
    steps: [
      "Start a plan with its title, who it's for, the time you have and up to six objectives. Or start from a skill nobody on your Team Skills Matrix can do yet, or from a community of practice topic.",
      "Press Ask Amr for an outline, or Outline without AI, for a list of modules. Nothing is added until you press Add.",
      "Fill each module's four parts: Pick an idea, or press Ask Amr to draft the parts, or Draft without AI, then Use the parts you want. Change the minutes as you like; a module runs 240 minutes at most.",
      "Read What to check: an objective no module serves, an empty part, practice shorter than concepts, no break in a long plan, or more minutes than you have.",
      "Run a module on the step timer. At the end, Ask the room for a ROTI: Run a live round on everyone's phones, or Enter counts, then Save round. Results show from 3 answers.",
      "Log a session with how many came, the ROTI and what to change next time, and send its open questions to a community of practice. Export gives the plan as Markdown.",
    ],
    tips: [
      "Keep concepts short and give practice the most time. The starting split is 15, 25, 45 and 15 per cent of a module, and you can change it.",
      "The timer run stays in this tab. Add to calendar needs the plan's date and start time.",
    ],
    timebox: "30 minutes to plan a 90-minute session; a module runs as long as its parts.",
  },
  {
    toolId: "community-of-practice",
    summary:
      "The Community of Practice Kit helps you run a guild, chapter or community across teams: a charter of what it cares about, who it's for and what it shares, its members, a topic backlog the group votes on, sessions, and a pulse of how it's going.",
    whenToUse: [
      "Starting a guild or chapter for a craft shared across teams, such as testing or product.",
      "A community that meets, but nobody remembers why it exists or what it decided.",
    ],
    steps: [
      "Charter: write what the community cares about, why it matters now, who it's for, what it shares and how it runs. Ask Amr to draft the charter, or Draft without AI; nothing is added until you press Add.",
      "People and rhythm: add coordinators and members with their team and role, set how often you meet, and Add the next six sessions to your calendar.",
      "Topics: add them and count their votes, or Vote in Quick Vote. Ask Amr for topic ideas, or Ideas without AI. Open questions from Training Planner arrive here too, and Plan a session on this opens Training Planner.",
      "Sessions: log each one with the topics it covered, how many came and its takeaways. Send a takeaway on as a decision, a Working Agreement rule or an impediment.",
      "Take the pulse: Run a live round on everyone's phones, or collect paper slips (never a show of hands: answers stay anonymous) and press Enter counts, then Save round. Results show from 3 answers.",
      "How it's going flags late sessions, falling attendance, too few core members, topics waiting too long and a pulse that dropped.",
    ],
    tips: [
      "Write who it's for as roles and teams, not names.",
      "Members come from many teams: type a name that isn't on your team list.",
      "With few answers a pulse can drop just because of who answered. How it's going says when that can be the reason.",
    ],
    timebox: "An hour to start a community; ten minutes after each session.",
  },
  {
    toolId: "hiring-kit",
    summary:
      "The Hiring Kit helps you hire for a role the same way for every candidate: the competencies you're looking for, questions about real work, a scoring guide, a scorecard for each interviewer and a debrief that starts from the evidence.",
    whenToUse: [
      "Opening a role, such as a Scrum Master or a Product Owner.",
      "When interviews depend on who is asking rather than on the role.",
      "Practising for an interview, one question at a time.",
    ],
    steps: [
      "Plan: name the role, pick a template or start blank, and give each competency a weight and what weak and strong answers look like. Skills nobody on the team has yet are offered as competencies.",
      "Add questions about real work for each competency: Write a question, Add from the bank, or press Ask Amr for questions or Questions from the bank, then Add the ones you want. Check the questions flags closed, leading or unfair ones, though it can miss some; Use takes a rewrite Amr suggests.",
      "Set the stages, with their interviewers and questions. The first submitted scorecard locks the competencies and questions, so every candidate gets the same; Save a copy to change them.",
      "Candidates: add each one by initials or a code. Each interviewer fills in a scorecard alone, with evidence for every score, and presses Submit.",
      "The debrief opens once everyone has scored, or with Open the debrief anyway. Start where the panel is furthest apart, then record the decision and why.",
      "When the role is filled, close it and remove its candidates. Each candidate is also removed the first time the Hiring Kit opens more than 90 days after their last change.",
    ],
    tips: [
      "Score the answer, not the person: write what they said or did.",
      "Practice draws one question at a time, with a timer, and nothing you do there is saved.",
    ],
    scales: [
      {
        name: "Score 1–4",
        values: [
          { value: "1", meaning: "No evidence of this" },
          { value: "2", meaning: "Some evidence, with gaps" },
          { value: "3", meaning: "Clear evidence" },
          { value: "4", meaning: "Strong evidence, beyond what the role needs" },
        ],
      },
    ],
    timebox: "An hour to set up a role; 15 minutes per scorecard; 30 minutes per debrief.",
  },
  {
    toolId: "management-kit",
    summary:
      "The Management Kit helps a team share leadership on purpose: agree who decides what, see what drives each person, share out peer points and pick the values you work by. Its cards and words are our own.",
    whenToUse: [
      "A new team, manager or Product Owner, and nobody is sure who decides what.",
      "A change is coming and you want to know how it lands for each person.",
      "The team wants to name its values, or thank each other fairly.",
    ],
    steps: [
      "Delegation: add the decisions that matter. Ask Amr for decision areas suggests more, and Suggest without AI picks from our starter list; nothing is added until you press Add.",
      "Click Run a live round so everyone picks a level at once on their phone, from 1 (the leader decides) to 7 (the team decides), or hold up fingers and use Enter counts. Talk about the widest spreads first.",
      "Click Agree a level on an area, set the Agreed level and a Check again by date, then use Send to… and Working Agreement rule, so the team can consent to it there.",
      "Motivators: put the ten cards in order, the one that matters most at the top, then mark how a coming change moves each one. Save a sort under a name only if that person agrees. For the team's view, order the cards together live, or click Merge saved sorts once 3 people have saved one.",
      "Merit Money: everyone splits the same points among their teammates on a paper slip, leaving themselves out. Type each slip and click Add slip. If somebody hands none in, tick who did, so no share is bigger for it. The page shows the totals and saves none of it.",
      "Values: sort the cards into Matters most, Matters some and Matters less, and keep your top five. Then make the team's shortlist (Make the shortlist fills it from 3 people's sorts), vote on it live or with Count hands, click Agree these values, then Ask Amr what it looks like or Use the cards' lines, and press Add on the lines you want.",
      "Celebration Grid: pick it as the format in the Retro Board. Its tab here shows where your cards landed.",
    ],
    tips: [
      "The talk after the reveal matters more than the number.",
      "Check delegation levels again when the team or the work changes.",
    ],
    timebox: "20 minutes for a delegation round, 10 for a motivator sort, 30 for team values.",
  },
  {
    toolId: "team-topologies",
    summary:
      "Team Types helps you see how your teams are set up: what type each team is, how pairs of teams work together and until when, and how much each one carries.",
    whenToUse: [
      "Teams keep waiting on each other, or one team carries too much.",
      "Before a reorg or a new team, to see how the teams are set up today.",
    ],
    steps: [
      "Press Add a team, or Add teams from other tools, then place each team by type with Move to… on its card.",
      "Add how pairs of teams work together with Add link: collaborating, as a service or facilitating. Collaborating and facilitating are meant to end, so give them an Until day.",
      "Check load: pick the team under Which team? (or press Check load on its card), then Run a live round on its people's phones, Pass one phone round, or Enter counts. Results show from 3 answers; then Save round.",
      "Read What to look at, then press Ask Amr to review, or Review without AI. Nothing is added to a team's list until you press Add.",
      "On a saved check, press Ask Amr for a summary (or Suggest without AI) and Keep it. Send its focus lines to the retro, Retro Actions or the Impediment Tracker, or press Plan a change on a card to plan it in Reteaming.",
      "Export gives the teams, how they work together and their load checks as Markdown.",
    ],
    tips: [
      "This checks a team's load. For how each person's own work feels, run the DevEx Survey.",
    ],
    timebox: "An hour to map the teams; ten minutes per load check",
  },
  {
    toolId: "reteaming",
    summary:
      "Reteaming helps you plan and follow a change to who is in which team, from one person joining to a split or a merge, so people know what's happening and the new teams settle.",
    whenToUse: [
      "Someone joins or leaves a team.",
      "A team has grown too big to work as one, or two teams should merge.",
      "People are switching between teams.",
    ],
    steps: [
      "Pick a pattern, such as One by one, Grow and split or Merging, give the change a title, why it's happening, a day and its teams, then press Start planning.",
      "Put people on the board with Add the people from the map or Add a person, and move each one to the team they'll be in with Move to…. For a split, Suggest a split spreads a big team over two empty ones. The sizes before and after show under the board.",
      "Checklist: Add the pattern's lines, or Ask Amr for more (Suggest lines without AI works with AI off), then give each line an owner and a due day. Nothing is added until you press Add.",
      "Under Record as a decision, press Send to… and pick Decision Log to put the change in the Decision Log.",
      "When it has happened, set the status to Done and press Apply to the team map, so Team Types shows who is in which team now.",
      "On the check-in day, see how the new teams are doing with a load check in Team Types.",
    ],
    tips: [
      "Kickoff, the Working Agreement and the Onboarding Tracker help a new or merged team start.",
    ],
  },
  {
    toolId: "meddlers",
    summary:
      "The Team Structure Game is for trying out team structures with your own team: build two to four ways to set up the teams, test each against challenges, and choose one to move to.",
    whenToUse: [
      "Before a reorg, so the people in it can try the options for themselves.",
      "When teams are growing and nobody agrees how to split them.",
    ],
    steps: [
      "Start a game with the team by name or by role, typed names, or placeholders.",
      "Build up to four structures: add teams and place each person with Move to…, or Spread people evenly. Tick This is how it is today on one, and Copy this structure to start the next.",
      "Add challenges: Draw a challenge, write your own, or Ask Amr for challenges (Draw three without AI works with AI off). Nothing is added until you press Add.",
      "Rate how well each structure copes with each challenge under Rate by hand, or press Rate on phones, then Run a live round on everyone's phones or Enter counts.",
      "Compare the structures, then press Choose this one.",
      "Plan the move turns it into a reteaming from today's structure to the chosen one, and Put on the team map adds its teams to Team Types.",
    ],
    tips: [
      "A role only one person has still names them. Use placeholders if names or roles would make people feel exposed.",
    ],
  },
];
