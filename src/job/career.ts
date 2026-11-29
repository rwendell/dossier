import type { Career } from '../career/schema.js';
import type { Job } from './types.js';

/**
 * Build the context for an answer when no job was supplied. The career fact
 * bank is the source; this is not a reused previous posting.
 */
export function jobFromCareer(career: Career): Job {
  const title =
    String(career.generic?.title ?? career.basics?.label ?? '').trim() ||
    'Software Engineer';
  return {
    title,
    company: '',
    url: '',
    body: 'No specific job was provided. Answer the question from the career fact bank.',
    source: 'career',
    details: {},
  };
}
