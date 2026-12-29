import fs from 'node:fs';
import path from 'node:path';

import { Language, Parser } from '@willbooster/web-tree-sitter';
import { describe, expect, test } from 'vitest';

const Root = path.join(import.meta.dirname, '../..');
const ErrorSources = {
  xml: (lines: number): string => `<r>\n${'<a b=c/>\n'.repeat(lines)}</r>\n`,
  dtd: (lines: number): string => '<!ELEMENT a (b>\n'.repeat(lines),
};
// Each construct is one token or holds one that runs up to its closing delimiter, so a lexer that looks for the delimiter
// again from every line would read the rest of the input each time.
const UnterminatedLines: Record<string, [start: string, line: string][]> = {
  xml: [
    ['<root>', '<?target data'],
    ['<root>', '<!-- text'],
    ['<root>', '<![CDATA[ text'],
    ['<root><a b="', '<c>&d; text'],
    ['<root>', '<nested>'],
    ['<!DOCTYPE root [', '<!ATTLIST a b CDATA<?target data'],
    ['<!DOCTYPE root [', '<!ATTLIST a b CDATA<![CDATA['],
  ],
  dtd: [
    ['', '<?target data'],
    ['', '<!-- text'],
    ['<!ENTITY a "', '<!-- text -->&b; %c;'],
    ['', '<![INCLUDE['],
    ['', '<![IGNORE[ text'],
    ['', '<!ATTLIST a b CDATA<?target data'],
  ],
};
await Parser.init();

for (const [grammar, errorSource] of Object.entries(ErrorSources)) {
  const wasmPath = path.join(Root, `tree-sitter-${grammar}.wasm`);
  const parser = new Parser();
  parser.setLanguage(await Language.load(wasmPath));

  describe(grammar, () => {
    // The tests load the existing Wasm build, so a stale one would hide an edit that makes error recovery slower than
    // linear. `tree-sitter build --wasm` compiles src/ without regenerating it, so each step is checked on its own.
    test('uses a Wasm build built from the current parser', () => {
      expect(
        Math.max(mtime('tree-sitter.json'), mtime('common/common.mjs'), mtime(`${grammar}/grammar.js`)) >
          mtime(`${grammar}/src/parser.c`),
        `generation inputs changed after ${grammar}/src/parser.c was generated; run \`bun run build/ci\``
      ).toBe(false);
      expect(
        Math.max(...['parser.c', 'tree_sitter/parser.h'].map((file) => mtime(`${grammar}/src/${file}`))) >
          fs.statSync(wasmPath).mtimeMs,
        `${grammar}/src/ changed after the Wasm build was built; run \`bun run build/ci\``
      ).toBe(false);
    });

    // Tenfold input growth takes about 10 times the CPU time locally. A limit of 18 leaves room for timing noise
    // while catching growth faster than about n^1.25.
    test('recovers from an error on each line in linear time', { timeout: 60_000 }, () => {
      const small = errorSource(2000);
      const large = errorSource(20_000);
      parseCpuTime(parser, large);
      parseCpuTime(parser, large);
      // Fix the denominator first so additional large samples can only lower the fastest ratio.
      const samples = 5;
      const limit = 18;
      const smallFastest = Math.min(...Array.from({ length: samples }, () => parseCpuTime(parser, small)));
      let ratio = Infinity;
      for (let run = 0; run < samples && ratio >= limit; run++) {
        ratio = Math.min(ratio, parseCpuTime(parser, large) / smallFastest);
      }
      expect(ratio).toBeLessThan(limit);
    });

    test.each(UnterminatedLines[grammar]!)(
      'reads after %j lines of the unterminated %j in linear input volume',
      (start, line) => {
        const small = countReads(parser, start + `${line}\n`.repeat(200));
        const large = countReads(parser, start + `${line}\n`.repeat(2000));
        expect(small).toBeGreaterThan(0);
        expect(large / small).toBeLessThan(18);
      }
    );
  });
}

function countReads(parser: Parser, source: string): number {
  let reads = 0;
  const tree = parser.parse((index) => {
    reads++;
    return source.slice(index, index + 64);
  });
  if (!tree) throw new Error('The parser returned no tree');
  try {
    expect(tree.rootNode.hasError).toBe(true);
  } finally {
    tree.delete();
  }
  return reads;
}

function parseCpuTime(parser: Parser, source: string): number {
  // Wall time includes contention from other tests, and process CPU time includes background Wasm compilation.
  const start = process.threadCpuUsage();
  const tree = parser.parse(source);
  const { system, user } = process.threadCpuUsage(start);
  if (!tree) throw new Error('The parser returned no tree');
  const { hasError } = tree.rootNode;
  tree.delete();
  expect(hasError).toBe(true);
  return system + user;
}

function mtime(file: string): number {
  return fs.statSync(path.join(Root, file)).mtimeMs;
}
