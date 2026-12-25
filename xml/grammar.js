/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import { rules } from '../common/common.mjs';

export default grammar({
  name: 'xml',

  extras: _ => [/[ \t\r\n]+/],

  word: $ => $.Name,

  rules: {
    document: $ => repeat(choice($.XMLDecl, $.PI, $.Comment, $.doctypedecl, $.element)),

    XMLDecl: $ => seq('<?', 'xml', repeat($.Attribute), $._pi_end),

    doctypedecl: $ => seq(
      '<!DOCTYPE',
      $.Name,
      optional($.ExternalID),
      optional(seq('[', repeat($._declaration), ']')),
      '>'
    ),

    element: $ => choice(
      $.EmptyElemTag,
      seq($.STag, optional($.content), $.ETag)
    ),

    EmptyElemTag: $ => seq('<', $.Name, repeat($.Attribute), '/>'),

    STag: $ => seq('<', $.Name, repeat($.Attribute), '>'),

    ETag: $ => seq('</', $.Name, '>'),

    content: $ => repeat1(choice(
      $.CharData,
      $.element,
      $._Reference,
      $.CDSect,
      $.PI,
      $.Comment
    )),

    CharData: _ => token(prec(1, /[^<&]+/)),

    CDSect: _ => /<!\[CDATA\[([^\]]|\][^\]]|\]\]+[^\]>])*\]\]+>/,

    ...rules(false)
  }
});
