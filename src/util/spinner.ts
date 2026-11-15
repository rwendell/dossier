import { spawn, type ChildProcess } from 'node:child_process';

export interface Spinner {
  start(message: string): void;
  update(message: string): void;
  stop(): void;
}

export interface SpinnerOptions {
  enabled?: boolean;
}

/**
 * The spinner runs in a child process so it keeps animating while the main
 * thread is blocked in `spawnSync` (model calls, gh, git, PDF rendering).
 */
const SPINNER_SCRIPT = `
const frames = process.platform === 'win32'
  ? ['-', '\\\\', '|', '/']
  : ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
let message = process.argv[1] || 'Working...';
let index = 0;
const write = () => {
  process.stderr.write('\\r' + frames[index++ % frames.length] + ' ' + message + '\\x1b[K');
};
write();
setInterval(write, 80);
process.on('message', (next) => {
  if (next && next.type === 'update') {
    message = next.message;
    write();
  }
});
process.on('SIGTERM', () => {
  process.exit(0);
});
`;

const activeProcesses = new Set<ChildProcess>();

export function createSpinner({ enabled }: SpinnerOptions = {}): Spinner {
  let child: ChildProcess | null = null;
  const active = enabled ?? spinnerEnabled();

  const stop = () => {
    if (!child) return;
    const current = child;
    child = null;
    activeProcesses.delete(current);
    current.kill('SIGTERM');
    process.stderr.write('\r\x1b[2K');
  };

  return {
    start(message: string): void {
      if (!active || child) return;
      const current = spawn(process.execPath, ['-e', SPINNER_SCRIPT, message], {
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
        windowsHide: true,
      });
      child = current;
      activeProcesses.add(current);
      current.unref();
      current.channel?.unref();
      current.on('error', () => {
        activeProcesses.delete(current);
        if (child === current) child = null;
      });
      current.on('exit', () => {
        activeProcesses.delete(current);
        if (child === current) child = null;
      });
    },
    update(message: string): void {
      try {
        child?.send?.({ type: 'update', message });
      } catch {
        // The spinner is best-effort.
      }
    },
    stop,
  };
}

export function withSpinner<T>(message: string, fn: () => T): T {
  const spinner = createSpinner();
  spinner.start(message);
  try {
    return fn();
  } finally {
    spinner.stop();
  }
}

export async function withSpinnerAsync<T>(
  message: string,
  fn: () => Promise<T>,
): Promise<T> {
  const spinner = createSpinner();
  spinner.start(message);
  try {
    return await fn();
  } finally {
    spinner.stop();
  }
}

function spinnerEnabled(): boolean {
  if (process.env.DOSSIER_NO_SPINNER === '1') return false;
  if (process.env.CI) return false;
  if (process.env.TERM === 'dumb') return false;
  return Boolean(process.stderr.isTTY);
}
