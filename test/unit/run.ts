import { spawn } from 'node:child_process';
import path from 'node:path';

import { expect, test } from 'vitest';

const repositoryRoot = path.resolve(import.meta.dirname, '../..');

const KillMargin = 10_000;

// Vitest can kill the worker before it runs any signal handler. Its stdin pipe closes even
// then. Give Git time to release locks before stopping parsers that ignore SIGTERM.
const RunInGroup = `
exec 3<&0
(
  read -r <&3
  trap "" TERM
  kill -TERM -- -$$
  sleep 0.5
  kill -KILL -- -$$
) &
watcher=$!
"$@" </dev/null 3<&-
status=$?
kill "$watcher"
wait "$watcher" 2>/dev/null
exit "$status"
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
      });
      let output = '';
      child.stdout.on('data', (data) => (output += data));
      child.stderr.on('data', (data) => (output += data));
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        child.stdin.end();
      }, timeout);
      const exitCode = await new Promise((resolve) => child.on('close', resolve));
      clearTimeout(timer);
      expect(timedOut, output).toBe(false);
      expect(exitCode, output).toBe(0);
      options.check?.(output);
    },
    timeout + KillMargin
  );
}
