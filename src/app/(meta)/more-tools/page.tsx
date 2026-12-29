import platform_maturity from "@/lib/ink/drawings/tools/platform-maturity";
import incident_commander from "@/lib/ink/drawings/tools/incident-commander";
import threat_model from "@/lib/ink/drawings/tools/threat-model";
import open_space from "@/lib/ink/drawings/tools/open-space";
import team_assessments from "@/lib/ink/drawings/tools/team-assessments";
import rfc_tracker from "@/lib/ink/drawings/tools/rfc-tracker";
import model_card from "@/lib/ink/drawings/tools/model-card";
import ooda_loop from "@/lib/ink/drawings/tools/ooda-loop";
import meeting_audit from "@/lib/ink/drawings/tools/meeting-audit";
import relative_sizing from "@/lib/ink/drawings/tools/relative-sizing";
import strategy_tree from "@/lib/ink/drawings/tools/strategy-tree";
import ab_calculator from "@/lib/ink/drawings/tools/ab-calculator";
import sm_growth from "@/lib/ink/drawings/tools/sm-growth";
import team_topologies from "@/lib/ink/drawings/tools/team-topologies";
import hiring_kit from "@/lib/ink/drawings/tools/hiring-kit";
import flow_games from "@/lib/ink/drawings/tools/flow-games";
import meddlers from "@/lib/ink/drawings/tools/meddlers";
import type { InkDrawing } from "@/lib/ink/types";
import type { ToolCategory } from "@/lib/constants/tools";
import { MoreToolsClient } from "./more-tools-client";

// The shelf groups tools by category. Several categories live in the same navigation section.
const shelves: Partial<Record<ToolCategory, InkDrawing>> = {
  "Engineering Excellence": platform_maturity,
  "Incidents & Reliability": incident_commander,
  "Security & Compliance": threat_model,
  "Workshops & Facilitation": open_space,
  "Team Health & Maturity": team_assessments,
  "Risk & Governance": rfc_tracker,
  "AI / LLM Product Management": model_card,
  "Decision Frameworks": ooda_loop,
  "Continuous Improvement": meeting_audit,
  "Sprint Planning & Estimation": relative_sizing,
  "Strategic Planning": strategy_tree,
  "Experimentation & A/B": ab_calculator,
  "Performance & Career": sm_growth,
  "Portfolio & Scaling": team_topologies,
  "People Ops & Hiring": hiring_kit,
  "Flow & Delivery": flow_games,
  "Change Management": meddlers,
};
export default function MoreToolsPage() {
  return <MoreToolsClient sectionArt={shelves} />;
}
