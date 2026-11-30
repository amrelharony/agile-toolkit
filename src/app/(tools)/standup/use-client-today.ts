// Moved to the shared hooks: every tool that computes from "today" imports
// it from `@/hooks/use-client-today`. This line keeps Standup's import working.
export { useClientToday } from "@/hooks/use-client-today";
