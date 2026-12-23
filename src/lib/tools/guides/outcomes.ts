import type { ToolGuide } from "./types";

/** Guides for the "Outcomes & discovery" tools. Loaded on demand (see ./index.ts). */
export const GUIDES: ToolGuide[] = [
  {
    toolId: "nps-csat",
    summary:
      "Collect Net Promoter Score (NPS) and Customer Satisfaction (CSAT) answers, import survey exports, and read the scores per week or month with the number of answers behind each.",
    whenToUse: [
      "Following customer sentiment across releases or service changes.",
      "Connecting survey comments to what the team builds next.",
    ],
    steps: [
      "Under Add a response, pick the Survey (NPS 0–10 or CSAT 1–5) and the Score the customer gave, check the Day, and add the Respondent, Tags and Verbatim if you have them. Press Add response.",
      "Or press Import CSV: choose a file or paste rows, header row first (date and score; kind, respondent, verbatim and tags are optional). With no kind column, pick NPS or CSAT for the whole file, check the preview, then press Import.",
      "Read the cards: NPS and CSAT satisfied for the latest month (or week) with at least 10 answers. The sentence above says how far each could be off, and whether a move could be chance.",
      "In Score trend, switch Group by between Month and Week. A hollow dot or a warning means fewer than 10 answers, where one answer moves the score a lot.",
      "Press a tag under Themes to filter everything to it; the table shows which themes collect the unhappy answers.",
      "Edit or delete a response in the list (Undo in the toast); Clear all asks first and can be undone.",
    ],
    scales: [
      {
        name: "NPS (0–10)",
        values: [
          { value: "9–10", meaning: "promoter" },
          { value: "7–8", meaning: "passive (not counted in NPS)" },
          { value: "0–6", meaning: "detractor" },
        ],
      },
      {
        name: "CSAT (1–5)",
        values: [
          { value: "4–5", meaning: "satisfied" },
          { value: "3", meaning: "neutral" },
          { value: "1–2", meaning: "dissatisfied" },
        ],
      },
    ],
    tips: [
      "Re-importing the same file adds nothing: answers already saved are skipped and listed.",
      "Compare with your own past results; NPS benchmarks vary a lot between industries.",
      "Turn the most complained-about theme into a testable bet in the Hypothesis Tracker.",
    ],
  },
  {
    toolId: "hypothesis-tracker",
    summary:
      "The Hypothesis Tracker frames product bets as testable hypotheses (we believe, we will, to learn, success looks like) with an optional numeric target. A measured result suggests a verdict you apply, and the validation rate counts only decisive results.",
    whenToUse: [
      "Before building a feature whose value isn't proven yet.",
      "Discovery work where the team runs several experiments at once.",
      "After a story or epic ships, to check it did what you hoped.",
    ],
    steps: [
      "Click New hypothesis and fill We believe, We will, To learn and Success looks like; Add hypothesis saves it (Enter works too). Move Raised on back if the test started earlier.",
      "Optionally set a Numeric target: The number should Rise to at least or Fall to at most a Target, with a Unit and the Baseline where it stands now.",
      "Set the Status on the card as the test runs. A hypothesis sent from another tool (Riskiest Assumption, the Opportunity Tree, Cynefin, a Design Sprint, Product Canvas, an Impact Map, a Strategy Tree, Buy-a-Feature, Kickoff or a workshop run) arrives Drafted, often with Needs detail: use Edit or Add the detail to fill what you'll do and the success metric before it can run.",
      "When the result is in, type it in Measured result. The card says whether the target was met and offers Mark validated or Mark invalidated; nothing changes until you click it. Set Result on to the day the test ended and note What we learned.",
      "After work ships, use Check its value under Shipped work to check: pick Measured by (a product metric, a key result or words) and Look after. Once Due, Read the metric fills the result; a linked A/B test shows on the card, and Use the A/B result adds it.",
      "Use Show to filter by Open, a result or Needs detail, and Kind for value checks. Validation rate is validated ÷ (validated + invalidated); Advanced analysis shows how long tests take once five have a result.",
    ],
    tips: [
      "Set the success metric before the experiment starts so nobody moves the goalposts.",
      "Inconclusive results don't count either way in the validation rate; it reads “—” until a test is validated or invalidated.",
      "Deleting a hypothesis offers Undo, and the item that sent it links to it again. Its From … link goes back to that item.",
    ],
  },
  {
    toolId: "user-interviews",
    summary:
      "The User Interview Log stores quotes from user interviews, tagged by theme. Themes count the participants who raised them, not the quotes, so one talkative person doesn't outweigh four quiet ones.",
    whenToUse: [
      "During a round of discovery or usability interviews.",
      "Pulling findings from several interviews together before a product decision.",
    ],
    steps: [
      "Click New interview and enter the Participant (a pseudonym is fine), the day it took place (Interviewed on) and the Context; Add interview saves it and opens it.",
      "In the interview, type a quote under New quote and its Tags (comma-separated, such as onboarding, pricing), then press Enter or Add quote. Edit or delete a quote from its card.",
      "Check Themes: each reads “pricing · 3 of 5 people”. Click a theme to see the quotes behind it across interviews, and Open the interview from there.",
      "On a quote that matters, click Raise as an opportunity, pick where it goes in Put it under (an outcome or an opportunity on the tree) and press Add to the tree.",
      "Leave Anonymise on when you export or use the AI prompt: participants become Participant 1, 2… and emails, phone numbers and their names are taken out of the context and quotes.",
    ],
    tips: [
      "Write down what people actually said, not your interpretation of it.",
      "Reuse the same tags across interviews so themes add up.",
      "With fewer than three participants, the summary calls the top theme a hunch.",
    ],
  },
  {
    toolId: "opportunity-tree",
    summary:
      "An Opportunity Solution Tree (from Teresa Torres) links an outcome to the customer opportunities behind it, the solutions that could address them and the experiments that test those solutions. Pick one target opportunity per outcome and test experiments as hypotheses.",
    whenToUse: [
      "Ongoing product discovery, alongside regular customer interviews.",
      "When the team jumps to solutions before agreeing on the problem.",
    ],
    steps: [
      "Click Add outcome and write a measurable result you want to move, such as “increase weekly active users by 10%”.",
      "On the outcome, click Add opportunity for each need or pain you heard; on an opportunity, Add sub-opportunity splits it and Add solution adds an idea to address it. Note the Evidence.",
      "Mark the opportunity you'll pursue with Target: one per outcome, so a second Target replaces the first.",
      "Under a solution, Add experiment, then click Test as a hypothesis to send it to the Hypothesis Tracker; the experiment then shows whether it is being tested or what the test found.",
      "Use Edit to rename a node. Deleting a node with anything under it asks first, and Undo brings the whole branch back.",
    ],
    tips: [
      "Phrase opportunities from the customer's view (“I can't tell if my order shipped”), not as features.",
      "Compare at least three solutions for an opportunity before picking one.",
      "Quotes raised from the User Interview Log arrive as opportunities with a From user interviews link.",
    ],
  },
  {
    toolId: "riskiest-assumption",
    summary:
      "The Riskiest Assumption Canvas lists the beliefs behind a plan, ranks them by risk × (6 − evidence) and tests the riskiest, least-proven one first as a hypothesis.",
    whenToUse: [
      "Before starting a new product, feature or initiative.",
      "When a plan rests on beliefs about users, pricing or technology that nobody has checked.",
    ],
    steps: [
      "Under Add an assumption, write a statement that could be proven wrong, such as “Users will pay $20/mo for the premium tier”, and a Test idea if you have one. Pick Risk and Evidence from 1 to 5, or leave them blank and it waits under Not rated. Click Add assumption.",
      "Rate or re-rate on each card. The Ranked list goes by box of the matrix, Test first at the top, then by score. It holds still while you rate, and Re-sort puts it back in order.",
      "On the top assumption in Test first click Test (an empty box means nothing is left to test first): it becomes a hypothesis in the Hypothesis Tracker, where you add the success metric and run it.",
      "When its hypothesis is validated or invalidated, the assumption moves to Tested and offers Mark validated or Mark invalidated; an inconclusive test keeps it ranked to test again.",
      "Change the Status on a card yourself at any time. Edit changes the words, and delete offers Undo.",
    ],
    scales: [
      {
        name: "Risk",
        values: [
          { value: "1", meaning: "little harm if this is wrong" },
          { value: "5", meaning: "the plan fails if this is wrong" },
        ],
      },
      {
        name: "Evidence",
        values: [
          { value: "1", meaning: "a guess, no data yet" },
          { value: "5", meaning: "strong data from real users" },
        ],
      },
    ],
    tips: [
      "An unrated assumption is never ranked, so nothing lands in Test first by a default.",
      "An invalidated assumption is useful: change the plan, then re-rate the others.",
    ],
    timebox: "45–60 minutes for a first pass",
  },
  {
    toolId: "wardley-map",
    summary:
      "A Wardley Map (from Simon Wardley) plots the components needed to meet a user need: how visible each one is to the user, and how evolved it is, from Genesis to Commodity. It helps you decide what to build, buy or outsource.",
    whenToUse: [
      "Strategy or architecture discussions about where to invest.",
      "Build-versus-buy decisions.",
    ],
    steps: [
      "Start with the user need. Add it as a component with Visibility close to 1.",
      "Add the components that meet that need and the ones they depend on, with lower Visibility the further they are from the user.",
      "Set each component's Evolution from 0 to 1 by how mature and widely available it is in the market.",
      "Use Add link to connect each component to the ones it depends on, so the value chain shows on the map.",
      "Discuss the map: build what sets you apart in Genesis or Custom, and buy or rent what's already Product or Commodity.",
    ],
    scales: [
      {
        name: "Evolution",
        values: [
          { value: "Genesis (0–0.24)", meaning: "new, uncertain and poorly understood" },
          { value: "Custom (0.25–0.49)", meaning: "built for a specific need, still changing" },
          {
            value: "Product (0.50–0.74)",
            meaning: "offered by several suppliers, becoming standard",
          },
          { value: "Commodity (0.75–1)", meaning: "standard, cheap and widely available" },
        ],
      },
    ],
    tips: [
      "Place components by how evolved they are in the market, not inside your company.",
      "Components drift right over time. Revisit the map each quarter and update the evo values.",
      "Record the decisions you take from the map in the Decision Log (ADR).",
    ],
    timebox: "60–90 minutes for a first map",
  },
  {
    toolId: "product-canvas",
    summary:
      "Product Canvas puts a product idea on one page in the format that fits: a Vision Board with a pitch, a Value Proposition, an idea inbox, a Lean UX canvas, a PR/FAQ, a lean business case or a Shape Up pitch with a betting table.",
    whenToUse: [
      "A product or feature idea that needs to be clear before anyone builds it.",
      "To weigh the ideas waiting in the inbox and decide which go ahead.",
    ],
    steps: [
      "Pick a format.",
      "Add notes to each box and mark each one a fact or a guess.",
      "Ask Amr drafts from the Product Goal and points out gaps, and you pick what to keep. Suggest without AI offers the goal's words and starter lines.",
      "Send a note to the Hypothesis Tracker, the backlog, the Opportunity Tree or the Decision Log.",
      "In the idea inbox, log each idea with who asked, merge a repeat into the idea it repeats, then mark it Assessing, Accepted or Declined.",
      "Give a business case its verdict: Go, No go, or Change and come back. On a Shape Up pitch, set the appetite and bet it on a cycle at the betting table.",
    ],
    tips: [
      "One customer group per Value Proposition.",
      "Read the pitch aloud: if it sounds odd, it isn't ready.",
    ],
    timebox: "Twenty to forty-five minutes per canvas.",
  },
  {
    toolId: "impact-map",
    summary:
      "Impact Map starts from a goal and asks who can move it, how they would have to act differently, and what the team could build or do to cause that change. It keeps the backlog tied to why.",
    whenToUse: [
      "A Product Goal with a long wish list under it.",
      "Choosing what to build next.",
      "A roadmap item nobody can explain.",
    ],
    steps: [
      "Write the goal with a measure and a date, or start from the Product Goal.",
      "Add the actors, from the Persona Library or typed.",
      "Under each actor, add the impacts: what they would start, stop, or do more or less of.",
      "Under each impact, add deliverables.",
      "Pick one focus impact, and the checks point out what's missing.",
      "Send a deliverable to the backlog or the roadmap, or test an impact in the Hypothesis Tracker, each with Undo.",
      "Ask Amr drafts a map from the goal for you to accept part by part, and Suggest deliverables works without AI.",
    ],
    tips: ["An impact that reads like a feature is a deliverable in disguise."],
    timebox: "Thirty to sixty minutes.",
  },
  {
    toolId: "strategy-tree",
    summary:
      "Strategy Tree lays out a strategy as a tree you can test, in one of three shapes: DIBB (data, insight, belief, bet), a Lean Value Tree (vision, goals, bets, initiatives) or Hoshin Kanri (from a three-to-five-year aim down to monthly targets with owners).",
    whenToUse: [
      "Leadership has a direction but no bets it can test.",
      "Yearly planning.",
      "Checking whether initiatives still serve a goal.",
    ],
    steps: [
      "Pick a shape and write its root.",
      "Add each level under the one above, with a measure or an owner where the level asks for one.",
      "Mark each part proposed, agreed, has questions or dropped.",
      "Send a bet to the Hypothesis Tracker to test it, or an initiative to the roadmap, each with Undo.",
      "The checks list what is missing.",
      "Ask Amr drafts a tree from the root for you to accept part by part. Every part can be typed without AI.",
    ],
    tips: ["A bet you can't test is a wish: give it a measure."],
    timebox: "An hour for a first tree.",
  },
  {
    toolId: "persona-library",
    summary:
      "Persona Library keeps the people you build for in one place: who they are, what they want, what gets in their way and how they work, with how much of it comes from real research.",
    whenToUse: [
      "The team argues about “the user” without naming one.",
      "After a round of interviews.",
      "Before an Impact Map.",
    ],
    steps: [
      "Add a persona with a name, a role and its tier: main, also served, or not for us (an anti-persona).",
      "List their goals, frustrations and habits, and say how much of it is researched or assumed.",
      "Link the interviews it comes from.",
      "Ask Amr drafts a persona from your notes or picked interviews, with participants renamed and the emails and phone numbers it can spot taken out first; check for other names, then edit it before saving. Without AI, the page pulls goals and frustrations out of the notes.",
      "See which Impact Maps use it.",
    ],
    tips: ["Use made-up names.", "A persona marked assumed is a question to research."],
    timebox: "Twenty minutes per persona.",
  },
  {
    toolId: "product-metrics",
    summary:
      "Product Metrics keeps the numbers your product lives by in one place: a North Star with the few inputs that move it, HEART goals for each feature, and an AARRR funnel from first visit to revenue. You type or paste readings from your own tools.",
    whenToUse: [
      "The team ships, but can't say whether it helped.",
      "Choosing what to measure for a Product Goal.",
      "Setting up a funnel.",
    ],
    steps: [
      "Pick a view: North Star, HEART or the funnel.",
      "Add a metric with what it means, which way it should move, a baseline and a target.",
      "Add readings by hand, or paste them.",
      "Set up HEART goals for each feature, or one metric for each stage of the funnel.",
      "Ask Amr suggests metrics for your product or a feature, and you pick the ones to keep. Without AI, Suggest metrics offers our own templates.",
    ],
    tips: ["One North Star, and at most five inputs."],
    timebox: "Twenty minutes to set up; two minutes a reading.",
  },
  {
    toolId: "ab-calculator",
    summary:
      "A/B Calculator plans a conversion test before it starts and reads it when it ends: how many people each version needs, how long that takes at your traffic, and whether the difference is real or noise.",
    whenToUse: [
      "Before an A/B test, to know how long to run it.",
      "When a test ends.",
      "When someone wants to stop a test early.",
    ],
    steps: [
      "Plan it: the current rate, whether it should rise or fall, the smallest change worth finding, the confidence and the power give the people each version needs and the days that takes.",
      "Run the test, then type the visitors and conversions for A and B.",
      "Read the result: the difference, its confidence interval and whether it is significant. Until the plan is met it says Too early to call, and if visitors didn't split as planned it says not to read it.",
      "Save it and link it to a hypothesis, where its result shows on the card.",
      "On a saved test, Ask Amr for checks suggests guardrails and risks to add; Suggest checks gives a fixed list without AI. Nothing is added until you pick it.",
    ],
    tips: ["Decide the sample size first, and don't stop the test when it first looks good."],
    timebox: "Five minutes to plan.",
  },
  {
    toolId: "ebm-dashboard",
    summary:
      "EBM Dashboard follows Evidence-Based Management: measures in four key value areas (current value, unrealized value, time to market and the ability to innovate), tied to a strategic goal and the experiments that move it. Readings can come from the toolkit's own data.",
    whenToUse: [
      "A quarterly look at whether the product delivers value.",
      "Choosing where to improve next.",
      "Explaining progress to stakeholders without a velocity chart.",
    ],
    steps: [
      "Write the strategic goal and why it matters.",
      "Add a few measures for each area, typed or read from the toolkit: cycle time, DORA, NPS or tech debt.",
      "Add readings.",
      "Link the experiments in the Hypothesis Tracker.",
      "Record a review with the area to focus on next.",
      "Ask Amr suggests measures for an area (Suggest measures without AI), and Suggest a focus works from the numbers alone.",
    ],
    tips: ["The area scores are a guide, not a grade."],
    timebox: "Thirty minutes a quarter.",
  },
];
