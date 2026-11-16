import { describe, expect, it } from 'vitest';
import { findTextStyleWarnings } from '../src/text/style.js';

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
