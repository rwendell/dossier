/**
 * Split pasted application questions into individual prompts. Supports one
 * question per line, blank-line-separated blocks, Markdown headings, and
 * numbered or bulleted lists.
 */
export function parseQuestionBlocks(text: string): string[] {
  const blocks = String(text ?? '')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
  const source = blocks.length > 1 ? blocks : String(text ?? '').split('\n');

  return source
    .map((block) =>
      block
        .split('\n')
        .map((line) =>
          line
            .replace(/^\s*(?:#{1,6}\s+|[-*]\s+|\d+[.)]\s+)/, '')
            .trim(),
        )
        .filter(Boolean)
        .join(' ')
        .trim(),
    )
    .filter(Boolean);
}

/**
 * Parse an editor file that uses git-commit-style `#` comments.
 */
export function parseEditedQuestions(text: string): string[] {
  const body = String(text ?? '')
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
  return parseQuestionBlocks(body);
}

