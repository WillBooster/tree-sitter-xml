import { Language, Parser } from '@willbooster/web-tree-sitter';
import { afterAll, expect, test } from 'vitest';

await Parser.init();
const xml = new Parser().setLanguage(await Language.load(`${import.meta.dirname}/../../tree-sitter-xml.wasm`));
const dtd = new Parser().setLanguage(await Language.load(`${import.meta.dirname}/../../tree-sitter-dtd.wasm`));
afterAll(() => {
  xml.delete();
  dtd.delete();
});

const dtdLiteralSources = (char: string): string[] => [
  `<!ENTITY e "x${char}y">`,
  `<!ATTLIST root value CDATA "x${char}y">`,
  `<!NOTATION n SYSTEM "x${char}y">`,
  `<?data ${char}y?>`,
  `<!--x${char}y-->`,
];

test('legal character boundaries preserve literal content and ranges', () => {
  for (const codePoint of [9, 10, 13, 0x20, 0xd7_ff, 0xe0_00, 0xff_fd, 0x1_00_00, 0x10_ff_ff]) {
    const char = String.fromCodePoint(codePoint);
    const source = `<root value="${char}">before${char}after<![CDATA[${char}]]><?data ${char}?><!--${char}--></root>`;
    const tree = xml.parse(source)!;
    try {
      expect(tree.rootNode.hasError, `U+${codePoint.toString(16)}`).toBe(false);
      expect(tree.rootNode.endIndex).toBe(source.length);
      const value = tree.rootNode.descendantsOfType('AttValue')[0]!.childForFieldName('content')!;
      expect(value.text).toBe(char);
      expect(value.startIndex).toBe('<root value="'.length);
      expect(value.endIndex).toBe('<root value="'.length + char.length);
      expect(tree.rootNode.descendantsOfType('CData')[0]?.text).toBe(char);
      expect(tree.rootNode.descendantsOfType('CharData')[0]?.text).toBe(`before${char}after`);
    } finally {
      tree.delete();
    }
    for (const source of dtdLiteralSources(char)) {
      const tree = dtd.parse(source)!;
      try {
        expect(tree.rootNode.hasError, `U+${codePoint.toString(16)} in ${source}`).toBe(false);
        expect(tree.rootNode.endIndex).toBe(source.length);
      } finally {
        tree.delete();
      }
    }
  }
});

const referenceSources = (reference: string): readonly (readonly [Parser, string])[] =>
  [
    [xml, `<root>${reference}</root>`],
    [xml, `<root value="${reference}"/>`],
    [dtd, `<!ENTITY e "${reference}">`],
    [dtd, `<!ATTLIST root value CDATA "${reference}">`],
  ] as const;

test('legal decimal and hexadecimal references expose exact text and ranges', () => {
  for (const reference of [
    '&#9;',
    '&#10;',
    '&#13;',
    '&#32;',
    '&#55295;',
    '&#57344;',
    '&#65533;',
    '&#65536;',
    '&#1114111;',
    '&#x10FFFF;',
    '&#x0009;',
    '&#0000000000009;',
    '&#xFDD0;',
  ]) {
    for (const [parser, source] of referenceSources(reference)) {
      const tree = parser.parse(source)!;
      try {
        expect(tree.rootNode.hasError, source).toBe(false);
        expect(tree.rootNode.endIndex).toBe(source.length);
        const references = tree.rootNode.descendantsOfType('CharRef');
        expect(references).toHaveLength(1);
        expect(references[0]!.text).toBe(reference);
        expect(references[0]!.startIndex).toBe(source.indexOf(reference));
        expect(references[0]!.endIndex).toBe(source.indexOf(reference) + reference.length);
      } finally {
        tree.delete();
      }
    }
  }
});

test('reference-like literal text is not expanded in CDATA, comments, instructions or system literals', () => {
  for (const [parser, source] of [
    [xml, '<root><![CDATA[&#0;]]><!--&#xD800;--><?data &#x110000;?></root>'],
    [dtd, '<!NOTATION n SYSTEM "&#0;"><!--&#xD800;--><?data &#x110000;?>'],
  ] as const) {
    const tree = parser.parse(source)!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      expect(tree.rootNode.endIndex).toBe(source.length);
      expect(tree.rootNode.descendantsOfType('CharRef')).toHaveLength(0);
    } finally {
      tree.delete();
    }
  }
});

test('entity replacement text preserves markup-looking literals and character references', () => {
  for (const quote of ['"', "'"]) {
    for (const content of ['<!---->', '<!--literal--><?data text?>', '&#37;word;<!---->']) {
      const declaration = `<!ENTITY e ${quote}${content}${quote}>`;
      for (const [parser, source] of [
        [xml, `<!DOCTYPE root [${declaration}]><root/>`],
        [dtd, declaration],
      ] as const) {
        const tree = parser.parse(source)!;
        try {
          expect(tree.rootNode.hasError, source).toBe(false);
          expect(tree.rootNode.endIndex).toBe(source.length);
          const value = tree.rootNode.descendantsOfType('EntityValue')[0]!;
          const literal = value.childForFieldName('content')!;
          expect(literal.text).toBe(content);
          expect(literal.startIndex).toBe(source.indexOf(quote) + 1);
          expect(literal.endIndex).toBe(source.indexOf(quote) + 1 + content.length);
          expect(value.descendantsOfType(['Comment', 'PI'])).toHaveLength(0);
          expect(value.descendantsOfType('CharRef').map((node) => node.text)).toEqual(
            content.startsWith('&#37;') ? ['&#37;'] : []
          );
        } finally {
          tree.delete();
        }
      }
    }
  }
});

test('ignored conditional text does not interpret references', () => {
  const content = '&#0;<!--&#xD800;--><?data &#x110000;?>%raw;';
  const source = `<![IGNORE[${content}]]>`;
  const tree = dtd.parse(source)!;
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.endIndex).toBe(source.length);
    const ignored = tree.rootNode.descendantsOfType('Ignore')[0]!;
    expect(ignored.text).toBe(content);
    expect(ignored.startIndex).toBe('<![IGNORE['.length);
    expect(ignored.endIndex).toBe('<![IGNORE['.length + content.length);
    expect(ignored.descendantsOfType(['CharRef', 'PEReference', 'Comment', 'PI'])).toHaveLength(0);
  } finally {
    tree.delete();
  }
});

test('ignored text retains legal boundary scalars and exact content ranges', () => {
  for (const codePoint of [9, 10, 13, 0x20, 0xd7_ff, 0xe0_00, 0xff_fd, 0x1_00_00, 0x10_ff_ff]) {
    const content = `x${String.fromCodePoint(codePoint)}y`;
    const source = `<![IGNORE[${content}]]>`;
    const tree = dtd.parse(source)!;
    try {
      expect(tree.rootNode.hasError).toBe(false);
      expect(tree.rootNode.endIndex).toBe(source.length);
      const ignored = tree.rootNode.descendantsOfType('Ignore')[0]!;
      expect(ignored.text).toBe(content);
      expect(ignored.startIndex).toBe('<![IGNORE['.length);
      expect(ignored.endIndex).toBe('<![IGNORE['.length + content.length);
    } finally {
      tree.delete();
    }
  }
});
