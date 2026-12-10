import { describe, expect, it } from 'vitest';
import {
  parseOpencodeOutput,
  parseOpencodeStats,
} from '../src/llm/opencode.js';

describe('OpenCode output parsing', () => {
  const stdout = [
    JSON.stringify({
      type: 'text',
      part: { text: '```json\n{"answer":"yes"}\n```' },
    }),
    JSON.stringify({
      type: 'step_finish',
      part: { cost: 0.02, tokens: { input: 10, output: 4, reasoning: 1 } },
    }),
  ].join('\n');

  it('extracts the JSON object from text events', () => {
    expect(parseOpencodeOutput(stdout)).toEqual({ answer: 'yes' });
  });

  it('sums step usage', () => {
    expect(parseOpencodeStats(stdout)).toEqual({
      cost: 0.02,
      input: 10,
      output: 4,
      reasoning: 1,
    });
  });
});
