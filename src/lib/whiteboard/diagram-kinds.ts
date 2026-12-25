/**
 * The named diagram shapes: each one's name, and the colour of its border
 * and icon. Its icon is the board's (canvas/components/objects/diagram-shape),
 * so an export written without the page can still name and colour one.
 */
export const DIAGRAM_KINDS = {
  database: { label: "Database", tint: "#60a5fa" },
  server: { label: "Server", tint: "#a78bfa" },
  cloud: { label: "Cloud", tint: "#22d3ee" },
  user: { label: "User", tint: "#34d399" },
  process: { label: "Process", tint: "#f59e0b" },
  decision: { label: "Decision", tint: "#fb7185" },
  queue: { label: "Queue", tint: "#f472b6" },
  api: { label: "API", tint: "#94a3b8" },
  // Round 2 additions — more architecture-diagram vocabulary
  client: { label: "Client", tint: "#fcd34d" },
  mobile: { label: "Mobile", tint: "#fb923c" },
  container: { label: "Container", tint: "#38bdf8" },
  auth: { label: "Auth", tint: "#ef4444" },
  workflow: { label: "Workflow", tint: "#a3e635" },
  gateway: { label: "Gateway", tint: "#fbbf24" },
  cache: { label: "Cache", tint: "#10b981" },
  notification: { label: "Notification", tint: "#c084fc" },
} as const satisfies Record<string, { label: string; tint: string }>;

export type DiagramKind = keyof typeof DIAGRAM_KINDS;

/** The kind called `id`, or undefined for one from a newer version. */
export function diagramKind(id: string): { label: string; tint: string } | undefined {
  return Object.prototype.hasOwnProperty.call(DIAGRAM_KINDS, id)
    ? DIAGRAM_KINDS[id as DiagramKind]
    : undefined;
}
