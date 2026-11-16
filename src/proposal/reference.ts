export interface ProposalTerms {
  rate: {
    type: 'hourly' | 'fixed';
    amount: number;
    currency?: string;
  } | null;
  rateIncreaseFrequency?: string;
  rateIncreasePercent?: number | null;
}

export function formatProposalReference(
  proposal: string,
  answers: Array<{ question?: string; answer: string }>,
  terms?: ProposalTerms,
): string {
  const sections: string[] = [];
  if (terms) {
    sections.push('# Terms', '', formatTerms(terms), '');
  }
  sections.push('# Cover Letter', '', proposal);
  for (const entry of answers) {
    sections.push(
      '',
      `# ${entry.question?.trim() || 'Question'}`,
      '',
      entry.answer,
    );
  }
  return `${sections.join('\n').trim()}\n`;
}

function formatTerms(terms: ProposalTerms): string {
  const rows: string[] = [];
  const rate = terms.rate;
  if (rate) {
    const suffix = rate.type === 'hourly' ? '/hr' : '';
    const fee = rate.amount * 0.1;
    const receive = rate.amount - fee;
    rows.push(
      `| ${rate.type === 'hourly' ? 'Hourly rate' : 'Fixed bid'} | ${money(rate.amount, rate.currency)}${suffix} |`,
      `| Freelancer service fee (10%) | ${money(fee, rate.currency)}${suffix} |`,
      `| You'll receive | ${money(receive, rate.currency)}${suffix} |`,
    );
  } else {
    rows.push('| Rate | Not set |');
  }

  const frequency = String(terms.rateIncreaseFrequency ?? '').trim();
  const percent =
    terms.rateIncreasePercent == null ? null : Number(terms.rateIncreasePercent);
  const increase =
    percent != null && frequency
      ? `${percent}% every ${frequency}`
      : percent != null
        ? `${percent}%`
        : frequency || 'Not set (optional)';
  rows.push(`| Rate increase | ${increase} |`);

  return ['| Term | Value |', '| --- | --- |', ...rows].join('\n');
}

function money(amount: number, currency = 'USD'): string {
  const symbol =
    currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  return `${symbol}${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
