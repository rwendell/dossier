import pc from 'picocolors';

export const styles = {
  heading: (value: string) => pc.bold(pc.cyan(value)),
  ok: (value: string) => pc.green(value),
  warn: (value: string) => pc.yellow(value),
  error: (value: string) => pc.red(value),
  info: (value: string) => pc.cyan(value),
  label: (value: string) => pc.bold(value),
  muted: (value: string) => pc.dim(value),
  path: (value: string) => pc.dim(value),
  success: (value: string) => pc.green(value),
  failure: (value: string) => pc.red(value),
};

export { pc };
