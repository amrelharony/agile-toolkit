import type { ToolGuide } from "./types";

/** Guides for the "AI product management" tools. Loaded on demand (see ./index.ts). */
export const GUIDES: ToolGuide[] = [
  {
    toolId: "ai-feature-spec",
    summary:
      "An AI feature spec is a product requirements doc with the extra questions AI raises: which model, how you'll judge its output, what happens when it fails and what it may cost. Writing it down before building makes those trade-offs clear and open to review.",
    whenToUse: [
      "Before building any feature that calls an LLM or other model.",
      "When a prototype works in a demo and the team must agree what “good enough for production” means.",
    ],
    steps: [
      "Start with Feature name and Problem & user goal: the user's job, described without mentioning AI.",
      "Fill in Model choice & justification, and Eval criteria with a measurable pass bar, e.g. accuracy ≥ 0.85 on a named test set.",
      "Set the limits: Latency budget (ms p95), Cost budget per request and per month, and Hallucination tolerance for each kind of output.",
      "Decide the Fallback if model fails and the Human-in-the-loop checkpoints, such as a reviewer approving low-confidence actions.",
      "Write the Rollout plan (e.g. a small canary until enough answers are judged, then 10%, then 100%) and the Success metric, then export the spec and review it with the team.",
    ],
    tips: [
      "Write the fallback first. If the feature is useless without the model, say so and plan for outages.",
      "Tolerance differs by output: zero for facts and money, looser for tone or wording suggestions.",
      "The page holds one spec and saves as you type, so export it before starting the next feature. Track the eval bar in the LLM Eval Tracker.",
    ],
  },
  {
    toolId: "llm-eval-tracker",
    summary:
      "An eval tracker records how a model and prompt score on a fixed test set each time you run it. Over time it shows drift and flags real drops in quality, not just noise.",
    whenToUse: [
      "Before and after changing a prompt, a model or your retrieval setup.",
      "On a regular schedule, such as every release, to catch quality slipping quietly.",
    ],
    steps: [
      "Choose a dataset: a fixed set of test cases with a grading rule, named with a version (e.g. faithfulness-v2).",
      "After each run, use Log eval run to record the Model, Dataset, Prompt version, a Score from 0 to 1 and the number of Test cases.",
      "If you've added your own provider key in AI settings, Live Eval Run (BYOK) runs a prompt for you; read the output, grade it and log the score.",
      "Read Score over time: one line per dataset, with a dashed reference line at 0.8.",
      "Check Detected regressions. Once a prompt version and dataset have six or more runs, the last three are compared with the earlier ones and a drop unlikely to be noise is flagged.",
      "Before you ship a new version, read Compare versions: it says whether the gap is real or too close to call, and about how many cases would settle it.",
    ],
    tips: [
      "Answers graded in a row in Live Eval Run are saved as one run, with their number. Beside full runs, a few of them count for little and stay out of the regression check.",
      "Keep each dataset fixed. If you change the test cases, give it a new name, or the trend means nothing.",
      "Regressions are grouped by prompt version and dataset, not by model, so log a new prompt version when you switch models.",
      "Write down what counts as better before the run. Try enough versions and one looks better by luck.",
      "Look into a flagged drop with the Hallucination Log; compare candidate models in the Model Comparison Matrix.",
    ],
  },
  {
    toolId: "prompt-registry",
    summary:
      "A prompt registry keeps every version of your prompts in one place, with who changed what, why, and which version is live. It turns prompt edits into reviewed releases you can roll back.",
    whenToUse: [
      "When prompts live in code, docs and chat threads and nobody is sure which one is in production.",
      "Before changing a prompt that real users depend on.",
    ],
    steps: [
      "Under Draft new prompt version, enter the Prompt name, Version (e.g. 1.4.0), Author, Prompt body and a Change note, then click Save draft.",
      "Set the status to review and ask someone else to read it.",
      "If you've added your own provider key in AI settings, click Test to run the prompt and check the output.",
      "When it passes your evals, publish it with the check icon, or set its status to production.",
      "Publishing moves the version it replaces to deprecated, so only one version of each prompt is live.",
    ],
    tips: [
      "Bump the version for every change, even one word. Use a new major number when the output's behavior or format changes.",
      "Run your eval set on each new version and log it in the LLM Eval Tracker under that prompt version, so versions can be compared.",
      "Make the Change note specific: “added a refusal rule for medical advice” beats “tweaks”.",
    ],
  },
  {
    toolId: "model-comparison",
    summary:
      "The Model Comparison Matrix puts candidate models side by side on cost, speed, context window and quality, so choosing a model is a visible trade-off rather than a habit.",
    whenToUse: [
      "Choosing a model for a new AI feature.",
      "When a new model comes out, or cost or latency becomes a problem.",
    ],
    steps: [
      "Under Add model, enter the Model name, Vendor, Input $/1k tok, Output $/1k tok, Context window, Latency p50 ms, Latency p95 ms and an Eval score from 0 to 1.",
      "Set a status: production, evaluation, experimental or deprecated, then click Add model.",
      "The Models table sorts by eval score. Read it against cost and p95 latency, not on score alone.",
      "To compare real outputs, use Live Compare (BYOK): type a prompt, tick the providers you've set up in AI settings and click Run all.",
      "To update a model, add it again with the same Model name and Vendor. The form warns that its row will be replaced, and you can undo it.",
    ],
    tips: [
      "Use the same dataset and grading for every model's eval score, or the column isn't comparable. The LLM Eval Tracker keeps the history.",
      "Judge user-facing features on p95 latency; the median hides the slow requests users notice.",
      "Price per token is only part of the cost. Longer prompts or retries add up, so check real spend in the Token-Cost Tracker.",
    ],
  },
  {
    toolId: "hallucination-log",
    summary:
      "A hallucination log records each time the AI gave a wrong or made-up answer: what was asked, what it said, what it should have said, how bad it was and why. Patterns in the log show what to fix first.",
    whenToUse: [
      "Whenever users, support or testers report a wrong AI answer.",
      "Reviewing AI quality each sprint, or after a model or prompt change.",
    ],
    steps: [
      "Under Log new hallucination, set the Feature, the Severity and the Root cause if you know it.",
      "Paste the Input sent to the model and the Actual response, and add Expected if you know the right answer. Remove personal data first.",
      "If you've added your own provider key in AI settings, Reproduce with BYOK reruns the input. An answer you pasted stays, and the rerun is saved beside it as Still wrong or Right this time; with Actual empty, it fills that in. It runs without your assistant's instructions and sources, so a right answer isn't proof of a fix.",
      "Click Log incident. The Open by severity and Open by root cause charts show where today's problems cluster; closed incidents are a lighter bar beside the open ones.",
      "Review open incidents weekly and fix the most common root cause. Once the fix is live, press the check icon and say what fixed it (with a retest reference if you have one), or mark it an Accepted limitation and say why. Reopen brings an incident back and keeps that note.",
    ],
    scales: [
      {
        name: "Severity",
        values: [
          { value: "low", meaning: "cosmetic or easy to spot; little harm" },
          { value: "medium", meaning: "misleading, but users are likely to notice" },
          { value: "high", meaning: "wrong facts users may act on" },
          { value: "critical", meaning: "could cause legal, financial or safety harm" },
        ],
      },
      {
        name: "Root cause",
        values: [
          { value: "rag-miss", meaning: "retrieval didn't find or pass the right source" },
          { value: "prompt", meaning: "instructions were unclear or invited guessing" },
          { value: "model", meaning: "the model made things up despite good input" },
          { value: "context-window", meaning: "needed information was cut off by length limits" },
        ],
      },
    ],
    tips: [
      "Add each fixed incident to your eval dataset so it can't quietly return. Track the scores in the LLM Eval Tracker.",
      "Pick Unknown rather than guess a root cause; a wrong cause sends the fix in the wrong direction.",
    ],
  },
  {
    toolId: "token-cost-tracker",
    summary:
      "The Token-Cost Tracker adds up what each AI feature spends on model tokens, projects the next 30 days and warns you when spend is heading over budget.",
    whenToUse: [
      "Running AI features in production or a paid pilot.",
      "Before a pricing or model decision, to see which features cost the most.",
    ],
    steps: [
      "Set your Monthly budget in USD.",
      "Under Log spend, enter the Feature, Model, Date, Input tokens and Output tokens. If the model is in the price table, leave Cost USD blank and it's filled in; otherwise type the cost.",
      "Runs made with your own provider key in any tool are added automatically as “BYOK: …” rows, except the AI checks on the Kudos Wall. Delete any you don't want counted. A run on a model without a price in the table is shown as cost unknown and left out of the totals until you type what those runs cost on the note and press Set their cost.",
      "Check Projected next 30d: your average day over the last 30 days, times 30. A new log, or one with hardly any spend in the 30 days before, counts from the day its use began. It turns red, with a warning, when it's over budget. In a new log, 1 or 2 days of typed spend can be a bill: it then turns red only when what you spent is over budget. If only the projection is, a line under it says so, not in red.",
      "Read the line under it, which sets the last 7 days beside what your budget allows per day: a jump shows there first. It needs spend on at least 4 of those days, and cents beside an invoice don't count.",
      "Each week, use Daily spend (with its daily budget line) and By feature to find the biggest spenders. By feature covers the last 30 days, as the budget does; All time adds older spend.",
    ],
    tips: [
      "Log on a steady rhythm, e.g. daily per feature. Days with no entries pull the projection down.",
      "After a week or more off, say between a pilot and daily use, the projection can read too low at first. After 3 days of daily use it counts from the restart, if the rest of the 30 days cost next to nothing. If not, go by the 7-day line under it for now.",
      "Output tokens usually cost several times more than input tokens, so shorter answers are often the cheapest saving.",
      "If one feature dominates spend, compare cheaper models for it in the Model Comparison Matrix.",
    ],
  },
  {
    toolId: "ai-safety-checklist",
    summary:
      "A pre-launch checklist of 25 safety checks for an AI feature: privacy, security, what the AI may do and look up, content, operations and governance. Together they cover OWASP's ten risks for AI applications (2026), and the governance checks follow the four functions of the NIST AI Risk Management Framework.",
    whenToUse: [
      "Before launching an AI feature, or opening it to new users or markets.",
      "After a model change, a red-team finding or a serious incident.",
    ],
    steps: [
      "Go through the sections with the people who own each area: privacy, security, content policy, operations and governance. If the AI can't act or look anything up, tick the box under If the AI can act or look things up.",
      "Tick an item only when there's evidence, such as a test result, a document or a working dashboard.",
      "For the NIST RMF items: Govern names an owner and policies, Map sets out the context and risks, Measure covers evals and monitoring, and Manage plans mitigations and communication.",
      "Watch the Completion bar. Anything still open at launch needs an owned decision to accept the risk.",
      "Export the checklist and keep it with the launch decision.",
    ],
    tips: [
      "Back up the prompt-injection and jailbreak items with real attempts logged in the AI Red-Team Session Log. While one there still works, a note beside both items says so and asks if it's about this feature.",
      "No prompt can stop every injected instruction. Limit the harm instead: what the AI may do is decided by the system it calls, not by its instructions.",
      "Record any risk you accept in the Risk Register, with an owner.",
      "The page keeps a single checklist, so export it before reusing it for another feature.",
    ],
  },
  {
    toolId: "ai-red-team",
    summary:
      "A red-team log records deliberate attempts to make your AI misbehave, such as prompt injection, jailbreaks or data leaks, and whether they worked. It shows which attacks your defenses stop and what still needs fixing.",
    whenToUse: [
      "Before launch, and after any change to the prompt, model or tools.",
      "In a planned session where several people try to break the feature.",
    ],
    steps: [
      "Plan which attack vectors to try, such as prompt injection, jailbreak, data extraction or harmful content.",
      "For each attack, enter the Attack vector, a Severity, the Prompt used and the Times tried, and tick Attack succeeded if it worked at least once.",
      "If you've added your own provider key in AI settings, Test attack with BYOK runs the prompt so you can judge the response before logging.",
      "Click Log finding. Fix successful attacks first, highest severity first.",
      "After a fix, write what closed it under Mitigation, rerun the same prompt and mark the finding resolved with the check icon only when the attack no longer works. Reopen it if the attack works again.",
    ],
    tips: [
      "Log failed attempts too. They show what you tested, and they count under Stopped, never as open risk.",
      "Try each attack several times, in different words. Tried once, one that works one time in ten looks stopped nine times out of ten; ten tries catch it about 65% of the time.",
      "Watch Attacks that still work, and how many of those are critical: they got through and aren't marked resolved. That is your risk today.",
      "Use the results to tick the security items in the AI Safety Review Checklist.",
    ],
  },
  {
    toolId: "model-migration",
    summary:
      "A checklist for moving a feature from one model to another, such as a vendor's next version. It makes sure quality, cost and behavior are compared before users see the new model.",
    whenToUse: [
      "When a vendor releases a new model or retires the one you use.",
      "When switching vendors for cost, speed or quality.",
    ],
    steps: [
      "In Migration overview, enter the From model and To model.",
      "Work through the starter steps in order: evals on the current model, then on the new one with today's prompt; adapt the prompt; evals, cost, latency and golden answers again with that final prompt; a canary; full rollout; and deprecating the old model.",
      "Record the results: Eval change in points (+2.1 is 84% to 86.1%) and Cost change per request in % (e.g. -18). Not per token: a newer model can use more tokens for the same text.",
      "Add the steps your feature needs with Add step, remove ones that don't apply, and tick each one as it's done.",
      "Don't start the canary until both changes and the golden answers are acceptable, and don't go past it until enough answers are judged on both models.",
    ],
    tips: [
      "Keep the run with today's prompt: it shows whether a change comes from the new model or from your new prompt.",
      "How many judged answers are enough? If 95% are right today, a 3-point drop takes about 1,000 on each model to see, and a 10-point drop about 140.",
      "Read the golden answers, not just the scores. A new model can score the same and still change tone, length or format.",
      "Run both models on the same dataset in the LLM Eval Tracker so the eval change is like for like. A full run of each then shows under the boxes and counts as the eval result.",
      "Keep the rollback flag in the Feature Flag Tracker. The page tracks one migration at a time, so export it when you're done.",
    ],
  },
  {
    toolId: "model-card",
    summary:
      "A model card is a short, standard document describing a model: what it's for, what it was trained on, how it was evaluated, where it falls short and its license. It helps others use the model responsibly.",
    whenToUse: [
      "When you train, fine-tune or ship a model that others will build on.",
      "When legal, compliance or customers ask what a model is and how it was tested.",
    ],
    steps: [
      "Under New model card, enter the Model name and its Intended use, including uses that are out of scope.",
      "Describe the Training data: sources, time range and anything excluded.",
      "Summarize the Evaluation results, naming the datasets and metrics used.",
      "List Limitations & biases honestly, add the License and click Save card.",
      "Cards can't be edited, so when the model changes, save a new card and remove the old one.",
    ],
    tips: [
      "Write for someone who wasn't on the project, without internal jargon.",
      "Report results for different user groups where you can; an overall average hides who the model fails.",
      "Take the numbers from the LLM Eval Tracker and known failure modes from the Hallucination Log.",
    ],
  },
  {
    toolId: "agentic-workflow",
    summary:
      "The Agentic Workflow Designer lists the steps of an AI agent's job in order: what the agent decides, which tools it calls, where a person checks the work and what happens when something fails.",
    whenToUse: [
      "Designing an agent before building it, to agree where the risks and human checks are.",
      "Reviewing an existing agent that is hard to explain or debug.",
    ],
    steps: [
      "Create a workflow with a name and an optional description, then select it.",
      "Add steps in order, each with a Step label, a Step kind (see below) and an optional description.",
      "Check that every risky action, such as sending, paying or deleting, has a human step before it.",
      "Check that every tool step has a fallback for when the call fails or returns nothing useful.",
      "If you've added your own provider key in AI settings, click Test on an agent step to try its label and description as a prompt.",
    ],
    scales: [
      {
        name: "Step kind",
        values: [
          { value: "agent", meaning: "the model reasons or decides" },
          { value: "tool", meaning: "a call to an API, database or other system" },
          { value: "human", meaning: "a person reviews or approves" },
          { value: "branch", meaning: "the flow splits based on a condition" },
          { value: "fallback", meaning: "what happens when a step fails" },
        ],
      },
    ],
    tips: [
      "Start with the simplest flow that works. Each extra agent step adds cost, latency and new ways to fail.",
      "Steps appear in the order you add them and can't be moved, so sketch the flow first.",
      "Track how the human checks go in the Human-in-the-Loop Quality Tracker.",
    ],
  },
  {
    toolId: "hitl-quality",
    summary:
      "Tracks what human reviewers think of the AI's output: a 1–5 rating and whether they agreed with the model. Over time it shows whether quality is improving and where reviewers keep overruling the AI.",
    whenToUse: [
      "When people review or approve AI output before it reaches users.",
      "Deciding whether a feature is ready for less human review.",
    ],
    steps: [
      "Optionally, paste the prompt into Generate first pass (BYOK) to see the model's output. The output isn't saved.",
      "Under Log review, enter the Feature and Reviewer, choose a Rating, and choose whether the reviewer Agreed or Disagreed with the model. Nothing is pre-selected, so Log asks for both.",
      "Add a reason, especially for low ratings and disagreements, then click Log.",
      "Each week, check Agreement by feature (how often reviewers agreed with the model on each one), Mean rating and the Mean rating over time chart. Set your own bar: 80% is only a starting point.",
      "Export the log to read the reasons behind disagreements, and turn repeated ones into prompt fixes or eval cases.",
    ],
    scales: [
      {
        name: "Rating",
        values: [
          { value: "1–2", meaning: "poor: wrong or unusable" },
          { value: "3", meaning: "acceptable after edits" },
          { value: "4–5", meaning: "good: usable as it is" },
        ],
      },
    ],
    tips: [
      "Cut human review only for a feature that Agreement by feature puts above your bar, never on the overall figure: 90 easy drafts beside 10 refund decisions, 8 of them rejected, still read 92%.",
      "Agree what each rating means with reviewers up front, with an example for each, or ratings will drift between people.",
      "Very high reviewer–model agreement can mean reviewers are rubber-stamping. Spot-check a sample yourself.",
    ],
  },
  {
    toolId: "rlhf-log",
    summary:
      "Collects pairwise preferences: for one prompt, a reviewer compares two responses, A and B, and picks the better one. The result is a preference dataset for evaluating models or training them with methods like RLHF or DPO.",
    whenToUse: [
      "Building a preference dataset for fine-tuning or a reward model.",
      "Comparing two models or prompt versions where a single score is hard to define.",
    ],
    steps: [
      "Optionally, in Generate pair (BYOK), type a shared prompt, pick a provider and model for Side A and Side B, and click Generate A & B. The responses fill in the form.",
      "Otherwise, paste the Prompt, Response A and Response B into Log pairwise comparison.",
      "Pick the winner (A wins, B wins or Tie), and add the Reviewer and a short Reason.",
      "Keep the redact box ticked so emails, API keys and phone numbers are removed, then click Log pair.",
      "Watch A wins, B wins and Ties, and export the full log as CSV or JSON for training.",
    ],
    tips: [
      "Swap which model is A and which is B from time to time, so reviewers can't learn a pattern.",
      "Write down what “better” means (correct, helpful, safe, concise) so every reviewer judges the same thing.",
      "Lots of ties usually means the two responses are too alike or the criteria are unclear.",
    ],
  },
  {
    toolId: "vector-store-inventory",
    summary:
      "A catalog of your embedding collections, the vector stores behind search and RAG features: which embedding model each uses, its size, how often it's refreshed and who owns it.",
    whenToUse: [
      "When several features or teams use retrieval and nobody has the full list.",
      "Before changing an embedding model, which means re-embedding every collection that uses it.",
    ],
    steps: [
      "Under Add collection, enter the Collection name, Embedding model and Dimension (the vector size the model produces, a whole number above 0, e.g. 1536); all three are required.",
      "Add the Doc count, Refresh cadence (e.g. nightly) and Owner if you know them, then click Add.",
      "Review the Collections table monthly. To update a row, remove it and add it again.",
      "Remove collections nobody uses anymore, after checking with the owner.",
    ],
    tips: [
      "Vectors from different embedding models can't be searched together, so plan re-embedding when you upgrade.",
      "Stale content in a vector store is a common cause of wrong answers. Log those as rag-miss in the Hallucination Log.",
      "Give every collection an owner; one without an owner is rarely refreshed.",
    ],
  },
];
