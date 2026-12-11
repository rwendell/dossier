import type { CommandModule } from 'yargs';
import { runSetup } from '../../config/setup.js';

export const setupCommand: CommandModule = {
  command: 'setup',
  describe: 'Configure model API keys and validate them',
  handler: async () => {
    const configured = await runSetup({ force: true, reason: 'manual' });
    if (!configured) process.exitCode = 1;
  },
};
