/**
 * @file Tree-sitter grammar definition for DTD
 * @author ObserverOfTime
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import * as c from '../common/common.mjs';

const O = optional;

export default grammar({
  name: 'dtd',

  extras: _ => [/[ \t\r\n]/],

  supertypes: $ => [
    $._markupdecl,
    $._AttType,
    $._EnumeratedType,
    $._EntityDecl,
    $._Reference,
  ],

  conflicts: $ => [
    [$.AttlistDecl, $.AttDef],
    [$.AttDef],
  ],

  word: $ => $.Name,

  rules: {
    extSubset: $ => seq(O($.TextDecl), repeat($._extSubsetDecl)),

    ...c.rules(true),

    TextDecl: $ => seq('<?', 'xml', O($._VersionInfo), $._EncodingDecl, $._pi_end),

    _extSubsetDecl: $ => choice($._markupdecl, $.conditionalSect, $.PEReference),

    conditionalSect: $ => seq(
      '<![',
      choice(
        seq(choice('INCLUDE', $.PEReference), '[', repeat($._extSubsetDecl)),
        seq('IGNORE', '[', O($.Ignore))
      ),
      ']]>'
    ),

    Ignore: $ => $._ignored_text,

    _ignored_text: $ => repeat1(choice(c.text(/[^<\]]+/), '<', ']', seq('<![', O($._ignored_text), ']]>')))
  }
});
