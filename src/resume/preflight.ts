export interface GapPreflightOptions {
  generic: boolean;
  preflight: boolean;
  prompt: boolean;
  interactive: boolean;
}

/**
 * Generic resumes have no job requirements to gap-check. Their description
 * lists desirable breadth, so treating it as a posting invents gaps.
 */
export function shouldRunGapPreflight({
  generic,
  preflight,
  prompt,
  interactive,
}: GapPreflightOptions): boolean {
  return !generic && preflight && prompt && interactive;
}
