import { spawn } from 'node:child_process';
import path from 'node:path';

import { expect, test } from 'vitest';

const repositoryRoot = path.resolve(import.meta.dirname, '../..');

const KillMargin = 10_000;

// Vitest can kill the worker as soon as its main process exits. The detached group leader
// gives Git time to release its locks, then stops parsers that ignore SIGTERM.
const RunInGroup = `
trap 'trap "" TERM; sleep 0.5; kill -KILL -- -$$' TERM
"$@" &
wait "$!"
`;

export function testCommand(
  name: string,
  command: [string, ...string[]],
  timeout: number,
  options: { check?: (output: string) => void } = {}
): void {
  test(
    name,
    async () => {
      const child = spawn('bash', ['-c', RunInGroup, 'bash', ...command], {
        cwd: repositoryRoot,
        detached: true,
        // The CLI caches compiled parsers by language name in a directory shared by every checkout and reuses one that is
        // newer than the sources, so another checkout's parser could be tested instead of this one, also through a
        // TREE_SITTER_LIBDIR set in the environment.
        env: { ...process.env, TREE_SITTER_LIBDIR: `${repositoryRoot}/.tmp/tree-sitter-lib` },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      child.stdout.on('data', (data) => (output += data));
      child.stderr.on('data', (data) => (output += data));
      const killGroup = (): void => {
        try {
          process.kill(-child.pid!, 'SIGTERM');
        } catch {
          // The group has already exited.
        }
      };
      // The group no longer receives the terminal's Ctrl-C, so the runner forwards its own end to it.
      const onSignal = (signal: NodeJS.Signals): void => {
        killGroup();
        process.kill(process.pid, signal);
      };
      process.on('exit', killGroup);
      process.once('SIGINT', onSignal);
      process.once('SIGTERM', onSignal);
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        killGroup();
      }, timeout);
      const exitCode = await new Promise((resolve) => child.on('close', resolve));
      clearTimeout(timer);
      process.off('exit', killGroup);
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
      expect(timedOut, output).toBe(false);
      expect(exitCode, output).toBe(0);
      options.check?.(output);
    },
    timeout + KillMargin
  );
}
