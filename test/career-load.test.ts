import { describe, expect, it } from 'vitest';
import { mergeValue } from '../src/career/load.js';

describe('career overlay merging', () => {
  it('merges objects by id and preserves order', () => {
    const base = {
      roles: [
        { id: 'northern-trust', company: 'Northern Trust' },
        { id: 'blubracket', company: 'BluBracket' },
      ],
    };
    const overlay = {
      roles: [
        { id: 'blubracket', summary: 'Updated summary.' },
        { id: 'impact-networking', company: 'Impact Networking' },
      ],
    };

    expect(mergeValue(base, overlay)).toEqual({
      roles: [
        { id: 'northern-trust', company: 'Northern Trust' },
        {
          id: 'blubracket',
          company: 'BluBracket',
          summary: 'Updated summary.',
        },
        { id: 'impact-networking', company: 'Impact Networking' },
      ],
    });
  });
});
