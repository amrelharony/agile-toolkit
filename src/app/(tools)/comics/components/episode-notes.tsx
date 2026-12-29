import { Balloon } from "@/components/ink/balloon";
import { InkArt } from "@/components/ink/ink-art";
import Link from "@/components/motion/transition-link";
import { Card, CardContent } from "@/components/ui/card";
import { BOOK_PATH } from "@/lib/book/book";
import { BOOK_PAGE } from "@/lib/ink/drawings/options/comics-story";

interface EpisodeNotesProps {
  lesson: string;
  question: string;
  /** Book episodes only: where the full story is printed. */
  bookPage?: number | null;
}

/**
 * The lesson and the question, worded as they are on the printed posters: the
 * narrator tells the first, and somebody in the room asks the second.
 */
export function EpisodeNotes({ lesson, question, bookPage }: EpisodeNotesProps) {
  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div className="comic-caption px-3.5 py-2.5">
          <h2 className="font-display font-semibold text-text">The lesson</h2>
          <p className="mt-1 text-sub">{lesson}</p>
        </div>
        <Balloon>
          <h2 className="font-display font-semibold text-text">Ask your team:</h2>
          <p className="mt-1 text-sub">{question}</p>
        </Balloon>
        {bookPage ? (
          <div className="flex items-start gap-4 pt-1">
            <InkArt
              drawing={BOOK_PAGE}
              still
              rich
              className="ink-slot h-14 w-14 shrink-0 sm:h-20 sm:w-20"
            />
            <div className="min-w-0">
              <h2 className="font-display font-semibold text-text">
                Read the full story: book page {bookPage}
              </h2>
              <p className="mt-1 text-sub">
                Borrow Agile at Work by Amr Elharony from your Scrum Master.
              </p>
              <p className="mt-2 text-sm">
                <Link href={BOOK_PATH} className="font-medium text-accent underline">
                  About the book
                </Link>
              </p>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
