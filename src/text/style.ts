import { findRepeatedVerbFamiliesInText } from '../resume/repetition.js';

const AI_FINGERPRINT_WORDS = [
  'delve',
  'tapestry',
  'landscape',
  'realm',
  'underscore',
  'pivotal',
  'robust',
  'leverage',
  'harness',
  'streamline',
  'empower',
  'unlock',
  'innovative',
  'seamless',
  'cutting-edge',
  'game-changer',
  'synergy',
  'underpinnings',
  'nuanced',
  'palpable',
  'camaraderie',
  'intricate',
  'utilize',
  'holistic',
  'transformative',
  'elevate',
  'foster',
  'navigate',
  'unpack',
];

/**
 * Lightweight prose style check shared by proposals and answers. It catches
 * the AI-fingerprint vocabulary from cringelinter and repeated verb families.
 */
export function findTextStyleWarnings(
  text: string,
  label: string,
): string[] {
  const warnings: string[] = [];
  const value = String(text ?? '');
  if (!value.trim()) return warnings;

  for (const issue of findRepeatedVerbFamiliesInText(value)) {
    warnings.push(
      `${label} repeats verb family "${issue.family}" ${issue.count} times; vary the verb`,
    );
  }

  const lower = value.toLowerCase();
  for (const word of AI_FINGERPRINT_WORDS) {
    const pattern = new RegExp(
      `\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
      'i',
    );
    if (pattern.test(lower)) {
      warnings.push(`${label} uses AI-fingerprint word "${word}"`);
    }
  }

  return warnings;
}
