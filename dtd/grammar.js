/**
 * @file Tree-sitter grammar definition for DTD
 * @author ObserverOfTime
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import * as c from '../common/common.mjs';

const O = optional;
const externalIdFragmentPrecedence = 4;

export default grammar({
  name: 'dtd',

  externals: $ => [
    $.PITarget,
    $._pi_content,
    $.Comment,
    $.CharRef,
    $._ignore_content,
    $._parameter_content,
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
    [$._referencedGeneralDefinition, $._entityName],
    [$.EntityDecl, $._referencedEntityBody],
    [$.PEDecl, $.EntityDecl, $._referencedEntityBody],
    [$._referencedGeneralDefinition, $._referencedEntityBody],
    [$._notationAfterLiteral, $._referencedNotation],
    [$.ExternalID, $._generalExternalDefinition, $._notationAfterLiteral, $._referencedNotation],
    [$._entityName, $._externalIdEndingInLiteral, $._externalIdEndingInReference],
    [$.NDataDecl, $._entityName],
    [$.ExternalID, $._generalExternalDefinition, $._referencedNotation],
    [$.ExternalID, $._generalExternalDefinition],
    [$._notationName],
    [$._generalExternalDefinition, $._referencedNotation],
    [$.PublicID, $._externalIdEndingInLiteral, $._externalIdEndingInReference],
    [$._generalExternalDefinition],
    [$._externalIdEndingInReference],
    [$._externalIdEndingInLiteral, $._externalIdEndingInReference],
    [$.NDataDecl],
    [$.ExternalID],
    [$._fragmentSystemLiteral, $._fragmentPublicLiteral],
    [$._fragmentSystemLiteral, $._fragmentPublicLiteral, $.EntityValue],
    [$._fragmentSystemLiteral, $.EntityValue],
    [$.AttlistDecl, $.AttDef],
    [$._referencedEntityBody, $.PEDecl],
    [$._entityFragment, $._notationWithIdentifierLiterals],
    [$._parameterInclude, $._parameterIgnore]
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
        seq('INCLUDE', O($._S), '[', repeat($._extSubsetDecl)),
        seq($._parameterInclude, O($._S), '[', repeat($._extSubsetDecl), O(alias($._conditionalTail, $.ConditionalContent))),
        seq('IGNORE', O($._S), '[', O($.Ignore)),
        seq($._parameterIgnore, O($._S), '[', O($.ConditionalContent))
      ),
      ']]>'
    ),

    ConditionalContent: $ => seq($._parameter_content, repeat($._ignore_content)),

    _conditionalTail: $ => seq(token(prec(-1, c.xmlChars(' \t\r\n'))), repeat($._ignore_content)),

    _parameterInclude: $ => prec.dynamic(1, $.PEReference),

    _parameterIgnore: $ => $.PEReference,

    EntityDecl: $ => seq('<!', 'ENTITY', O($._S), choice(
      $._referencedEntityBody,
      seq($._entityReferences, O($._S), choice(
        prec.dynamic(1, seq(alias($._entityName, $.NDataDecl), O($._S))),
        seq($._entityName, O($._S), $._referencedGeneralDefinition)
      ))
    ), '>'),

    _referencedGeneralDefinition: $ => choice(
      $._referencedEntityBody,
      seq($._entityReferences, O($._S), choice(
        prec.dynamic(1, alias($._notationName, $.NDataDecl)),
        prec.dynamic(6, seq(alias(choice('SYSTEM', 'PUBLIC'), $.Name), $._entityReferences))
      ), O($._S))
    ),

    _referencedEntityBody: $ => seq(
      ...referencePrefix($),
      O(choice(
        $._entityFragment,
        prec.dynamic(5, seq($._generalExternalDefinition, O($._S))),
        prec.dynamic(1, seq(choice($.NDataDecl, $._notationWithIdentifierLiterals), O($._S)))
      ))
    ),

    _referencedParameterBody: $ => seq(...referencePrefix($), O($._entityFragment)),

    // Each unresolved prefix fragment must carry a net penalty, even when it looks like a complete external ID.
    _prefixFragment: $ => prec.dynamic(-(externalIdFragmentPrecedence + 1), $._entityFragment),

    _entityFragment: $ => choice(
      $._entityName,
      $.EntityValue,
      $._publicAndSystemLiterals,
      prec.dynamic(-1, alias($._fragmentSystemLiteral, $.SystemLiteral)),
      prec.dynamic(externalIdFragmentPrecedence, $.ExternalID)
    ),

    _generalExternalDefinition: $ => choice(
      seq(alias($._externalIdEndingInLiteral, $.ExternalID), O(choice($._entityReferences, $._notationAfterLiteral))),
      seq(alias($._externalIdEndingInReference, $.ExternalID), O(seq(O($._S), choice($.NDataDecl, alias($._notationName, $.NDataDecl)))))
    ),

    _notationAfterLiteral: $ => choice(
      seq($._entitySeparator, $.NDataDecl),
      alias($._referencedNotation, $.NDataDecl)
    ),

    _referencedNotation: $ => seq($._entityReferences, O($._S), $._notationName),

    _notationName: $ => seq($._entityName, O($._entityReferences)),

    _entityName: $ => choice($.Name, alias(choice('PUBLIC', 'SYSTEM', 'NDATA'), $.Name)),

    ExternalID: $ => choice(
      $._externalIdEndingInReference,
      seq($._externalIdEndingInLiteral, O($._entityReferences))
    ),

    _externalIdEndingInLiteral: $ => choice(
      seq('SYSTEM', $._entitySeparator, $.SystemLiteral),
      seq('PUBLIC', choice(
        seq($._entitySeparator, $.PubidLiteral, $._entitySeparator),
        seq($._entityReferences, O($._S))
      ), $.SystemLiteral)
    ),

    _externalIdEndingInReference: $ => seq(
      choice('SYSTEM', seq('PUBLIC', O(seq($._entitySeparator, $.PubidLiteral)))),
      $._entityReferences
    ),

    NDataDecl: $ => choice(
      prec.dynamic(6, seq('NDATA', $._entitySeparator, $._notationName)),
      prec.dynamic(1, seq('NDATA', $._entityReferences))
    ),

    _entitySeparator: $ => repeat1(choice($._S, $.PEReference)),

    _entityReferences: $ => repeat1(seq(O($._S), $.PEReference)),

    _notationWithIdentifierLiterals: $ => prec.dynamic(2, seq(
      choice(alias($._fragmentSystemLiteral, $.SystemLiteral), $._publicAndSystemLiterals), $._notationAfterLiteral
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

    Ignore: $ => repeat1($._ignore_content)
  }
});

/** @param {GrammarSymbols<any>} $ */
function referencePrefix($) {
  return [$.PEReference, repeat(seq(O($._prefixFragment), choice($._S, $.PEReference)))];
}
