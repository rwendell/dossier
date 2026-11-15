import { describe, expect, it } from 'vitest';
import { createSpinner, withSpinner } from '../src/util/spinner.js';

describe('spinner', () => {
  it('is a no-op when disabled and still runs the wrapped task', () => {
    const spinner = createSpinner({ enabled: false });
    spinner.start('Working...');
    spinner.update('Still working...');
    spinner.stop();

    expect(withSpinner('Working...', () => 42)).toBe(42);
  });
});
