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
    .filter(isQuestion);
}

function isQuestion(value: string): boolean {
  if (value.length < 10) return false;
  if (/^(?:additional details|cover letter|attachments)$/i.test(value)) {
    return false;
  }
  if (
    /^(?:value is required|this field is required|required field|add work samples|attach files)\b/i.test(
      value,
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Parse a plain-text editor file that uses `#` comments. The editor file is
 * intentionally .txt so `#` does not conflict with Markdown headings.
 */
export function parseEditedQuestions(text: string): string[] {
  const body = String(text ?? '')
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
  return parseQuestionBlocks(body);
}

