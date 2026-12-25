// Moved to the shared hooks: every page that dates something by the day
// imports it from `@/hooks/use-today`. This line keeps the imports that
// name this file working.
export { useDayPick, useToday } from "@/hooks/use-today";
