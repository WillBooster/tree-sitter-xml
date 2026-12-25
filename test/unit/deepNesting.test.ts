import { Language, Parser } from '@willbooster/web-tree-sitter';
import { afterAll, expect, test } from 'vitest';

await Parser.init();
const parser = new Parser().setLanguage(await Language.load(`${import.meta.dirname}/../../tree-sitter-xml.wasm`));
afterAll(() => parser.delete());

test('XML exposes every name in deeply nested distinct tags', () => {
  const names = Array.from({ length: 600 }, (_, index) => `n${index}`);
  const source = `<root>${names.map((name) => `<${name}>`).join('')}body${names
    .toReversed()
    .map((name) => `</${name}>`)
    .join('')}<after/></root>`;
  const tree = parser.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.endIndex).toBe(source.length);
    expect(tree.rootNode.descendantsOfType('STag').map((node) => node.firstNamedChild?.text)).toEqual([
      'root',
      ...names,
    ]);
    expect(tree.rootNode.descendantsOfType('ETag').map((node) => node.firstNamedChild?.text)).toEqual([
      ...names.toReversed(),
      'root',
    ]);
    expect(tree.rootNode.descendantsOfType('EmptyElemTag')[0]?.text).toBe('<after/>');
  } finally {
    tree.delete();
  }
});

test('XML reads deep distinct nesting in linear input volume', () => {
  const reads: number[] = [];
  for (const count of [200, 2000]) {
    const names = Array.from({ length: count }, (_, index) => `n${index}`);
    const source = `<root>${names.map((name) => `<${name}>`).join('')}body${names
      .toReversed()
      .map((name) => `</${name}>`)
      .join('')}</root>`;
    let total = 0;
    const tree = parser.parse((index) => {
      total++;
      return source.slice(index, index + 64);
    })!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      expect(tree.rootNode.endIndex).toBe(source.length);
      expect(tree.rootNode.descendantsOfType('STag')).toHaveLength(count + 1);
    } finally {
      tree.delete();
    }
    reads.push(total);
  }
  expect(reads[1]! / reads[0]!).toBeLessThan(18);
});
