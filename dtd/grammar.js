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
    $._parameter_name,
    $._include_name,
    $._opaque_name,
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
    [$.AttlistDecl, $.AttDef],
    [$.AttDef],
    [$.ExternalID, $.PublicID],
  ],

  word: $ => $.Name,

  rules: {
    extSubset: $ => seq(
      O($.TextDecl),
      repeat($._extSubsetDecl)
    ),

    ...c.rules(true),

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
        seq(choice('INCLUDE', alias($._parameterInclude, $.PEReference)), O($._S), '[', repeat($._extSubsetDecl)),
        seq('IGNORE', O($._S), '[', O($.Ignore)),
        seq(alias($._parameterIgnore, $.PEReference), O($._S), '[', O(alias($.Ignore, $.ConditionalContent)))
      ),
      ']]>'
    ),

    _parameterInclude: $ => seq('%', alias($._include_name, $.Name), ';'),

    _parameterIgnore: $ => seq('%', alias($._opaque_name, $.Name), ';'),

    Ignore: $ => repeat1($._ignore_content)
  }
});
