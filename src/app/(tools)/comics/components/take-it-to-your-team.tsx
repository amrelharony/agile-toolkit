import Link from "@/components/motion/transition-link";
import { HeartHandshake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { thankSomeoneHref } from "@/lib/comics/entry";
import { toolForStory } from "@/lib/comics/try-tool";
import { DiscussInRetro } from "./story-actions";
import { ToolLink } from "./tool-link";

/**
 * Under a story: a card for the team's retro, a tool for the story's theme
 * when it has one, and, for a book episode, a kudos for the habit on the
 * episode's printed card. The retro card is the story's "Try this week" line
 * when it has one, else its question; a story with neither sends no card.
 * Nothing at all when there's nothing to take. Not a client component: only
 * the retro button is, and it gets the number and the card's words, nothing else.
 */
export function TakeItToYourTeam({
  ep,
  question,
  themes,
  tryTool = null,
  tryAction = null,
  kudos = false,
}: {
  ep: number;
  question: string;
  themes: readonly string[];
  /** The story's own choice from the portal, over its theme's. */
  tryTool?: string | null;
  /** One small thing to do this week (migration 0035). */
  tryAction?: string | null;
  /** A book episode, which has a printed kudos card to open. */
  kudos?: boolean;
}) {
  const tool = toolForStory(tryTool, themes);
  const topic = tryAction ? `Try this week: ${tryAction}` : question.trim();
  if (!topic && !tool && !kudos) return null;
  return (
    <section aria-labelledby="take-it-heading">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:p-6">
          <h2 id="take-it-heading" className="font-display font-semibold text-text">
            Take it to your team
          </h2>
          {topic || kudos ? (
            <div className="flex flex-wrap gap-2">
              {topic ? <DiscussInRetro ep={ep} question={topic} /> : null}
              {kudos ? (
                <Button asChild variant="outline">
                  <Link href={thankSomeoneHref(ep)} prefetch={false}>
                    <HeartHandshake aria-hidden="true" />
                    Thank someone for this habit
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : null}
          {tool ? (
            <p className="text-sm text-sub">
              Try this with your team:{" "}
              <ToolLink ep={ep} href={tool.path}>
                {tool.name}
              </ToolLink>
            </p>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}
