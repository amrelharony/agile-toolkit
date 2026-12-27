import type { PromptDefinition } from "./types";
import { fixTimeText, vulnVerdict, type VulnSummary } from "@/lib/vulns/burndown";
import { buildPreamble, cutNote, formatTable } from "./prompt-utils";

interface VulnData {
  cve?: string;
  severity: string;
  status: string;
  ageDays: number;
  slaTargetDays: number;
  /** Overdue now, or fixed after its deadline. */
  slaBreached: boolean;
  exploited?: boolean;
  exposed?: boolean;
  owner?: string;
  description?: string;
}

export function generateVulnPrompts(data: {
  /** In the page's order: the most urgent first. */
  vulns: VulnData[];
  summary: VulnSummary;
  criticalHigh: number;
}): PromptDefinition[] {
  if (data.vulns.length === 0) return [];

  const table = formatTable(
    [
      "CVE",
      "Severity",
      "Status",
      "Age (d)",
      "SLA (d)",
      "Breach?",
      "Exploited",
      "Internet-facing",
      "Owner",
      "Description",
    ],
    data.vulns
      .slice(0, 25)
      .map((v) => [
        v.cve ?? "—",
        v.severity,
        v.status,
        v.ageDays.toFixed(0),
        v.slaTargetDays,
        v.slaBreached ? "YES" : "no",
        v.exploited ? "YES" : "no",
        v.exposed ? "YES" : "no",
        v.owner ?? "—",
        (v.description ?? "—").slice(0, 80),
      ])
  );
  const note = cutNote(25, data.vulns.length, "vulnerabilities, the most urgent first");

  const { deadlines } = data.summary;
  const fixLine = `${fixTimeText(data.summary.fixTime)}${
    deadlines.due > 0
      ? ` ${deadlines.kept} of the ${deadlines.due} whose deadline has passed were fixed in time.`
      : ""
  }`;

  return [
    {
      id: "vuln-sla",
      title: "SLA Risk Hotspots",
      description:
        "Find vulns at the highest risk of (or already in) SLA breach and explain the systemic causes.",
      prompt:
        buildPreamble(
          "Vulnerability Burn-Down",
          `${vulnVerdict(data.summary)} ${data.criticalHigh} critical+high open. ${fixLine}`
        ) +
        `## Open vulns\n\n${table}${note}\n\n## Questions\n\n1. List the vulns still waiting for a fix that are in SLA breach, and the ones within 25% of their SLA target.\n2. Are breaches concentrated by severity, owner, or component? Surface the pattern.\n3. Suggest one process change that would prevent the next batch of breaches.`,
    },
    {
      id: "vuln-triage",
      title: "Backlog Triage Strategy",
      description:
        "Prescribe a triage strategy that drains the open backlog without starving new work.",
      prompt:
        buildPreamble(
          "Vulnerability Burn-Down",
          `${vulnVerdict(data.summary)} ${data.criticalHigh} critical+high open.`
        ) +
        `## Vulns\n\n${table}${note}\n\n## Questions\n\n1. Recommend a triage queue order: which vulns ship first this sprint and why?\n2. Are any vulns better moved to "accepted" with a documented compensating control?\n3. Estimate weekly throughput needed to clear the backlog in 90 days.`,
    },
  ];
}
