/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import { rules } from '../common/common.mjs';

export default grammar({
  name: 'dtd',

  extras: _ => [/[ \t\r\n]+/],

  conflicts: $ => [[$.AttlistDecl, $.AttDef]],

  word: $ => $.Name,

  inline: $ => [$._declaration, $._extSubsetDecl],

  rules: {
    extSubset: $ => repeat($._extSubsetDecl),

    ...rules(true),

    TextDecl: $ => seq('<?', 'xml', repeat($.Attribute), $._pi_end),

    _extSubsetDecl: $ => choice($.TextDecl, $._declaration, $.EntityDecl, $.conditionalSect),

    // An external DTD may supply the leading `%` or the name of an entity, or its whole body, by a parameter reference.
    EntityDecl: $ => seq(
      '<!ENTITY', $.PEReference,
      optional(seq(optional($.Name), $._definition)),
      '>'
    ),

    conditionalSect: $ => seq(
      '<![',
      choice(
        seq(choice('INCLUDE', $.PEReference), '[', repeat($._extSubsetDecl)),
        seq('IGNORE', '[', optional($.Ignore))
      ),
      ']]>'
    ),

    Ignore: $ => $._ignored_text,

    _ignored_text: $ => repeat1(choice(
      token(prec(1, /[^<\]]+/)), '<', ']', seq('<![', optional($._ignored_text), ']]>')
    ))
  }
});
