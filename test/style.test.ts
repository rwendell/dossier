import { describe, expect, it } from 'vitest';
import { findTextStyleWarnings } from '../src/text/style.js';
import { wrapText } from '../src/util/style.js';

describe('findTextStyleWarnings', () => {
  it('flags AI-fingerprint vocabulary', () => {
    const warnings = findTextStyleWarnings(
      'We leverage a robust process to streamline delivery.',
      'proposal',
    );

    expect(warnings).toEqual(
      expect.arrayContaining([
        'proposal uses AI-fingerprint word "leverage"',
        'proposal uses AI-fingerprint word "robust"',
        'proposal uses AI-fingerprint word "streamline"',
      ]),
    );
  });

  it('flags repeated verb families', () => {
    const warnings = findTextStyleWarnings(
      'Built the API. Building the next version. Built the client.',
      'answer',
    );

    expect(warnings).toContain(
      'answer repeats verb family "build" 3 times; vary the verb',
    );
  });

  it('accepts clean prose', () => {
    expect(
      findTextStyleWarnings(
        'Led the API migration and documented the rollout.',
        'proposal',
      ),
    ).toEqual([]);
  });
});

describe('wrapText', () => {
  it('wraps at word boundaries', () => {
    expect(wrapText('one two three four', 9)).toEqual([
      'one two',
      'three',
      'four',
    ]);
  });

  it('handles empty text', () => {
    expect(wrapText('', 20)).toEqual(['']);
  });
});
