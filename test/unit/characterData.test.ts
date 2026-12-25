import { Language, Parser } from '@willbooster/web-tree-sitter';
import { afterAll, expect, test } from 'vitest';

await Parser.init();
const parser = new Parser().setLanguage(await Language.load(`${import.meta.dirname}/../../tree-sitter-xml.wasm`));
afterAll(() => parser.delete());

test('preserves bracket text and source boundaries next to markup and references', () => {
  for (const content of ['>', ']', ']]', ']]]', 'prefix]]x', 'x]y]z', '] ]>', ']>]', '漢]]]🙂']) {
    const source = `<root>${content}<following/>tail</root>`;
    const tree = parser.parse(source)!;
    try {
      expect(tree.rootNode.hasError, content).toBe(false);
      expect(tree.rootNode.childForFieldName('root')?.type).toBe('element');
      expect(
        tree.rootNode.descendantsOfType('CharData').map((node) => ({
          text: node.text,
          start: node.startIndex,
          end: node.endIndex,
        }))
      ).toEqual([
        { text: content, start: 6, end: 6 + content.length },
        { text: 'tail', start: 6 + content.length + '<following/>'.length, end: source.length - '</root>'.length },
      ]);
      expect(tree.rootNode.descendantsOfType('EmptyElemTag').map((node) => node.text)).toEqual(['<following/>']);
    } finally {
      tree.delete();
    }
  }
  const tree = parser.parse('<root>]]&amp;]]<following/></root>')!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('CharData').map((node) => node.text)).toEqual([']]', ']]']);
    expect(tree.rootNode.descendantsOfType('EntityRef').map((node) => node.text)).toEqual(['&amp;']);
  } finally {
    tree.delete();
  }
});
