/**
 * Yargs treats a bare `-` as an unknown positional when it follows an option.
 * Normalize the documented `--questions -` stdin form to `--questions=-`.
 */
export function normalizeCliArgs(argv: string[]): string[] {
  const result = [...argv];
  for (let index = 0; index < result.length - 1; index += 1) {
    if (result[index] === '--questions' && result[index + 1] === '-') {
      result.splice(index, 2, '--questions=-');
    }
  }
  return result;
}
