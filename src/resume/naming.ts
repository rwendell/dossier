const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv']);

/**
 * Build the generic resume filename stem from the candidate's name:
 * "Ryan Wendell" becomes "RyanWendell-Resume".
 */
export function genericResumeBaseName(name: string | undefined): string {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const filtered = parts.filter(
    (part) => !NAME_SUFFIXES.has(lettersOnly(part).toLowerCase()),
  );
  const first = filtered[0] ?? parts[0];
  const last = filtered.length > 1 ? filtered[filtered.length - 1] : '';
  const value = `${capitalizeNamePart(first ?? '')}${capitalizeNamePart(last ?? '')}`;
  return value ? `${value}-Resume` : 'resume-generic';
}

function capitalizeNamePart(value: string): string {
  return value
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('');
}

function lettersOnly(value: string): string {
  return value.replace(/[^A-Za-z]/g, '');
}
