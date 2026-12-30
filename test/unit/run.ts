import { spawn } from 'node:child_process';
import path from 'node:path';

import { expect, test } from 'vitest';

const repositoryRoot = path.resolve(import.meta.dirname, '../..');

const KillMargin = 10_000;
const ShutdownGrace = 500;

export function testCommand(
  name: string,
  command: [string, ...string[]],
  timeout: number,
  options: { check?: (output: string) => void } = {}
): void {
  test(
    name,
    async () => {
      const child = spawn(command[0], command.slice(1), {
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
          // Git needs a chance to remove its index lock. The exit hook cannot await a timer.
          process.kill(-child.pid!, 'SIGTERM');
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ShutdownGrace);
          process.kill(-child.pid!, 'SIGKILL');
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
