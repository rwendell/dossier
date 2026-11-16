import { describe, expect, it } from 'vitest';
import { formatProposalReference } from '../src/proposal/reference.js';

describe('formatProposalReference', () => {
  it('includes the cover letter and screening answers', () => {
    const markdown = formatProposalReference('LEGEND\n\nThe proposal body.', [
      {
        question: 'Which AI tools do you use?',
        answer: 'OpenCode, with evidence checks.',
      },
      {
        question: 'What is your time zone?',
        answer: 'US Central.',
      },
    ]);

    expect(markdown).toBe(`# Cover Letter

LEGEND

The proposal body.

# Which AI tools do you use?

OpenCode, with evidence checks.

# What is your time zone?

US Central.
`);
  });

  it('includes the Upwork terms table', () => {
    const markdown = formatProposalReference('Cover letter.', [], {
      rate: { type: 'hourly', amount: 40, currency: 'USD' },
      rateIncreaseFrequency: '6 months',
      rateIncreasePercent: 5,
    });

    expect(markdown).toContain('| Hourly rate | $40.00/hr |');
    expect(markdown).toContain('| Freelancer service fee (10%) | $4.00/hr |');
    expect(markdown).toContain("| You'll receive | $36.00/hr |");
    expect(markdown).toContain('| Rate increase | 5% every 6 months |');
    expect(markdown.indexOf('# Terms')).toBeLessThan(
      markdown.indexOf('# Cover Letter'),
    );
  });
});
