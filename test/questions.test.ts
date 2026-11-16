import { describe, expect, it } from 'vitest';
import {
  parseEditedQuestions,
  parseQuestionBlocks,
} from '../src/proposal/questions.js';

describe('parseQuestionBlocks', () => {
  it('parses Markdown headings and list items', () => {
    expect(
      parseQuestionBlocks(
        '# Why this role?\n\n- What is your availability?\n\n1. Describe a relevant project.',
      ),
    ).toEqual([
      'Why this role?',
      'What is your availability?',
      'Describe a relevant project.',
    ]);
  });

  it('parses one question per line', () => {
    expect(
      parseQuestionBlocks('Question one?\nQuestion two?'),
    ).toEqual(['Question one?', 'Question two?']);
  });

  it('joins multi-line blocks', () => {
    expect(
      parseQuestionBlocks('First line\ncontinues here.\n\nSecond question?'),
    ).toEqual(['First line continues here.', 'Second question?']);
  });

  it('drops form labels and validation text', () => {
    expect(
      parseQuestionBlocks(
        "Cover Letter\n\nWhich AI tools do you use?\n\nValue is required and can't be empty.\n\nAttachments",
      ),
    ).toEqual(['Which AI tools do you use?']);
  });

  it('ignores comments in the editor file', () => {
    expect(
      parseEditedQuestions(
        '# Paste questions below\n\nQuestion one?\n\n# another comment\nQuestion two?',
      ),
    ).toEqual(['Question one?', 'Question two?']);
  });
});
