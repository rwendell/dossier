import pc from 'picocolors';

export const styles = {
  heading: (value: string) => pc.bold(pc.cyan(value)),
  ok: (value: string) => pc.green(value),
  warn: (value: string) => pc.yellow(value),
  error: (value: string) => pc.red(value),
  info: (value: string) => pc.cyan(value),
  label: (value: string) => pc.bold(value),
  muted: (value: string) => pc.dim(value),
  path: (value: string) => pc.dim(value),
  success: (value: string) => pc.green(value),
  failure: (value: string) => pc.red(value),
};

export { pc };

/** Wrap text at word boundaries for terminal output. */
export function wrapText(value: string, width: number): string[] {
  const limit = Math.max(1, Math.floor(width));
  const words = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (!line) {
      line = word;
    } else if (line.length + 1 + word.length <= limit) {
      line += ` ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [''];
}
