/**
 * @file Tree-sitter grammar definition for XML
 * @author ObserverOfTime
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import * as c from '../common/common.mjs';

const O = optional;

export default grammar({
  name: 'xml',

  extras: _ => [/[ \t\r\n]/],

  supertypes: $ => [
    $._markupdecl,
    $._AttType,
    $._EnumeratedType,
    $._EntityDecl,
    $._Reference,
  ],

  word: $ => $.Name,

  rules: {
    document: $ => seq(O($.prolog), field('root', $.element), repeat($._Misc)),

    prolog: $ => repeat1(choice($.XMLDecl, $._Misc, $.doctypedecl)),

    _Misc: $ => choice($.PI, $.Comment),

    XMLDecl: $ => seq('<?', 'xml', $._VersionInfo, O($._EncodingDecl), O($._SDDecl), $._pi_end),

    _SDDecl: $ => seq('standalone', '=', $._quote, choice('yes', 'no'), $._quote),

    doctypedecl: $ => seq(
      '<!DOCTYPE',
      $.Name,
      O($.ExternalID),
      O(seq('[', repeat(choice($._markupdecl, $.PEReference)), ']')),
      '>'
    ),

    element: $ => choice(
      $.EmptyElemTag,
      seq($.STag, O($.content), $.ETag)
    ),

    EmptyElemTag: $ => seq('<', $.Name, repeat($.Attribute), '/>'),

    Attribute: $ => seq($.Name, '=', $.AttValue),

    STag: $ => seq('<', $.Name, repeat($.Attribute), '>'),

    ETag: $ => seq('</', $.Name, '>'),

    content: $ => repeat1(
      choice(
        $.CharData,
        $.element,
        $._Reference,
        $.CDSect,
        $.PI,
        $.Comment
      )
    ),

    CharData: _ => c.text(/[^<&]+/),

    CDSect: $ => seq($.CDStart, O($.CData), ']]>'),

    CDStart: _ => '<![CDATA[',

    // Like `_pi_content`, text stops at `<![`, where error recovery may start another section.
    CData: _ => repeat1(choice(c.text(/([^<\]]|<[^!<\]]|<![^<\[\]])+/), '<', ']')),

    ...c.rules(false)
  }
});
