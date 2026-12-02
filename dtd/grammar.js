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

  externals: $ => [
    $.PITarget,
    $._pi_content,
    $.Comment,
    $.CharRef,
    $._ignore_content,
  ],

  extras: _ => [],

  supertypes: $ => [
    $._markupdecl,
    $._AttType,
    $._EnumeratedType,
    $._EntityDecl,
    $._Reference,
  ],

  conflicts: $ => [
    [$._fragmentSystemLiteral, $._fragmentPublicLiteral],
    [$._fragmentSystemLiteral, $._fragmentPublicLiteral, $.EntityValue],
    [$._fragmentSystemLiteral, $.EntityValue],
    [$.AttlistDecl, $.AttDef],
    [$._referencedEntityBody, $.PEDecl],
    [$._entityFragment, $._notationAfterSystemLiteral],
    [$._entityFragment, $.ExternalID],
    [$._entityFragment, $.NDataDecl],
    [$._parameterInclude, $._parameterIgnore]
  ],

  word: $ => $.Name,

  rules: {
    extSubset: $ => seq(
      O($.TextDecl),
      repeat($._extSubsetDecl)
    ),

    TextDecl: $ => seq(
      '<?',
      'xml',
      O($._VersionInfo),
      $._EncodingDecl,
      O($._S),
      '?>'
    ),

    _extSubsetDecl: $ => choice(
      $._markupdecl,
      $.conditionalSect,
      $._DeclSep
    ),

    conditionalSect: $ => seq(
      '<![',
      O($._S),
      choice(
        seq(choice('INCLUDE', $._parameterInclude), O($._S), '[', repeat($._extSubsetDecl)),
        seq('IGNORE', O($._S), '[', O($.Ignore)),
        seq($._parameterIgnore, O($._S), '[', O(alias($.Ignore, $.ConditionalContent)))
      ),
      ']]>'
    ),

    _parameterInclude: $ => prec.dynamic(1, $.PEReference),

    _parameterIgnore: $ => $.PEReference,

    EntityDecl: $ => seq('<!', 'ENTITY', O($._S), $._referencedEntityBody, '>'),

    _referencedEntityBody: $ => seq(
      ...referencePrefix($),
      O(choice($._entityFragment, prec.dynamic(1, seq(
        choice($.NDataDecl, $._notationAfterSystemLiteral), repeat(choice($._S, $.PEReference))
      ))))
    ),

    _referencedParameterBody: $ => seq(...referencePrefix($), O($._entityFragment)),

    _entityFragment: $ => choice(
      $.Name,
      alias(choice('PUBLIC', 'SYSTEM', 'NDATA'), $.Name),
      $.EntityValue,
      $._publicAndSystemLiterals,
      prec.dynamic(-1, alias($._fragmentSystemLiteral, $.SystemLiteral)),
      prec.dynamic(4, $.ExternalID)
    ),

    _entitySeparator: $ => repeat1(choice($._S, $.PEReference)),

    _entityReferences: $ => repeat1(seq(O($._S), $.PEReference)),

    _notationAfterSystemLiteral: $ => prec.dynamic(2, seq(
      alias($._fragmentSystemLiteral, $.SystemLiteral), $._entitySeparator, $.NDataDecl
    )),

    _publicAndSystemLiterals: $ => prec.dynamic(3, seq(
      alias($._fragmentPublicLiteral, $.PubidLiteral), $._entitySeparator, alias($._fragmentSystemLiteral, $.SystemLiteral)
    )),

    _fragmentSystemLiteral: $ => choice(...['"', "'"].map(q => seq(
      q, O(alias(repeat1(choice(c.xmlChars('%&' + q, '+'), '%', '&')), $.URI)), q
    ))),

    _fragmentPublicLiteral: _ => choice(...['"', "'"].map(q => seq(
      q, repeat(choice(c.xmlChars('%&' + q, '+'), '%', '&')), q
    ))),

    Ignore: $ => repeat1($._ignore_content),

    ...c.rules(true)
  }
});

/** @param {GrammarSymbols<any>} $ */
function referencePrefix($) {
  return [$.PEReference, repeat(seq(O($._entityFragment), choice($._S, $.PEReference)))];
}
