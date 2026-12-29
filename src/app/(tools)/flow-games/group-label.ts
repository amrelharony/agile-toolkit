/** Words into lines of at most `max` characters; a longer word keeps a line of its own. */
export function wrapLabel(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if (line.length + 1 + word.length <= max) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A group's name, as much as its width holds in three lines: all of it, else
 * "Round 2" of "Round 2: one at a time", else its number. A phone gives each
 * of ten rounds some 25 px, and whole names ran into each other and the legend.
 */
export function groupLabel(text: string, max: number): string[] {
  for (const t of [text, text.split(":")[0]]) {
    const lines = wrapLabel(t, max);
    if (lines.length <= 3 && lines.every((l) => l.length <= max)) return lines;
  }
  return [/\d+/.exec(text)?.[0] ?? text];
}
