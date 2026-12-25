/**
 * @file Reusable constructs
 * @author ObserverOfTime
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const O = optional;

/**
 * Literal text, which takes whitespace that would otherwise separate tokens.
 *
 * @param {RegExp} pattern
 */
export const text = (pattern) => token(prec(1, pattern));

/**
 * @param {GrammarSymbols<any>} $
 * @param {RuleOrLiteral[]} references
 * @param {string} excluded
 */
const literal = ($, references, excluded) =>
  choice(...['"', "'"].map((q) => seq(
    q,
    O(field('content', alias(repeat1(choice(text(new RegExp(`[^${excluded}${q}]+`)), ...references)), 'content'))),
    q
  )));

/**
 * @param {boolean} allowParameterReferences
 * @returns {Record<string, ($: GrammarSymbols<any>) => RuleOrLiteral>}
 */
export const rules = (allowParameterReferences) => {
  /**
   * @param {GrammarSymbols<any>} $
   * @param {RuleOrLiteral[]} alternatives
   */
  const reference = ($, ...alternatives) => {
    if (allowParameterReferences) alternatives.push($.PEReference);
    return alternatives.length > 1 ? choice(...alternatives) : alternatives[0];
  };
  return {
    _markupdecl: $ => choice(
      $.elementdecl,
      $.AttlistDecl,
      $._EntityDecl,
      $.NotationDecl,
      $.PI,
      $.Comment
    ),

    elementdecl: $ => seq('<!ELEMENT', reference($, $.Name), $.contentspec, '>'),

    contentspec: $ => reference($, 'EMPTY', 'ANY', $.Mixed, $.children),

    Mixed: $ => seq('(', '#PCDATA', repeat(reference($, '|', $.Name)), ')', O('*')),

    children: $ => seq($._group, O($._occurrence)),

    _group: $ => seq('(', repeat1(choice('|', ',', seq(reference($, $.Name, $._group), O($._occurrence)))), ')'),

    _occurrence: _ => choice('?', '*', '+'),

    AttlistDecl: $ => seq('<!ATTLIST', reference($, $.Name), repeat(reference($, $.AttDef)), '>'),

    AttDef: $ => {
      const concrete = seq($._AttType, $.DefaultDecl);
      return seq(
        reference($, $.Name),
        allowParameterReferences
          ? choice(concrete, prec.dynamic(-1, seq($.PEReference, O($.DefaultDecl))))
          : concrete
      );
    },

    _AttType: $ => choice($.StringType, $.TokenizedType, $._EnumeratedType),

    StringType: _ => 'CDATA',

    TokenizedType: _ => token(choice(
      'ID',
      'IDREF',
      'IDREFS',
      'ENTITY',
      'ENTITIES',
      'NMTOKEN',
      'NMTOKENS',
    )),

    _EnumeratedType: $ => choice($.NotationType, $.Enumeration),

    NotationType: $ => seq('NOTATION', '(', repeat1(reference($, '|', $.Name)), ')'),

    Enumeration: $ => seq('(', repeat1(reference($, '|', $.Nmtoken)), ')'),

    DefaultDecl: $ => choice('#REQUIRED', '#IMPLIED', seq(O('#FIXED'), reference($, $.AttValue))),

    ...entityRules(allowParameterReferences),

    NotationDecl: $ => seq('<!NOTATION', reference($, $.Name), choice($.ExternalID, $.PublicID), '>'),

    PEReference: $ => seq('%', $.Name, ';'),

    Name: _ => /[:A-Z_a-z\u0080-\u{10FFFF}][:A-Z_a-z\u0080-\u{10FFFF}\-.0-9]*/u,

    Nmtoken: _ => /[:A-Z_a-z\u0080-\u{10FFFF}\-.0-9]+/u,

    _Reference: $ => choice($.EntityRef, $.CharRef),

    EntityRef: $ => seq('&', $.Name, ';'),

    CharRef: _ => /&#([0-9]+|x[0-9A-Fa-f]+);/,

    AttValue: $ => literal($, [$._Reference], '<&'),

    ExternalID: $ => choice(
      seq('SYSTEM', reference($, $.SystemLiteral)),
      seq('PUBLIC', $.PubidLiteral, $.SystemLiteral)
    ),

    PublicID: $ => seq(reference($, 'PUBLIC'), $.PubidLiteral),

    SystemLiteral: $ => choice(
      seq('"', O(alias(text(/[^"]+/), $.URI)), '"'),
      seq("'", O(alias(text(/[^']+/), $.URI)), "'")
    ),

    PubidLiteral: _ => /"[^"]*"|'[^']*'/,

    _VersionInfo: $ => seq('version', '=', $._quote, $.VersionNum, $._quote),

    VersionNum: _ => /1\.[0-9]+/,

    _EncodingDecl: $ => seq('encoding', '=', $._quote, $.EncName, $._quote),

    EncName: _ => /[A-Za-z][A-Za-z0-9._\-]*/,

    _quote: _ => choice('"', "'"),

    PI: $ => seq('<?', alias($.Name, $.PITarget), O($._pi_content), $._pi_end),

    // Error recovery may read an instruction at every `<?` of unterminated ones. Tokens that stop there let these
    // attempts merge instead of each reading the rest of the input.
    _pi_content: _ => repeat1(choice(text(/([^?<]|\?+[^?<>]|<[^?<])+/), /\?+/, '<')),

    // Data may end in question marks, which cannot be told from the delimiter before the closing bracket.
    _pi_end: _ => alias(/\?+>/, '?>'),

    Comment: _ => /<!--([^-]|-[^-])*-->/,
  };
};

/**
 * @param {boolean} allowParameterReferences
 * @returns {Record<string, ($: GrammarSymbols<any>) => RuleOrLiteral>}
 */
function entityRules(allowParameterReferences) {
  /** @param {() => RuleOrLiteral} rule */
  const externalOnly = rule => allowParameterReferences ? [rule()] : [];
  return {
    _EntityDecl: $ => choice($.GEDecl, $.PEDecl, ...externalOnly(() => $.EntityDecl)),

    GEDecl: $ => seq(
      '<!ENTITY', $.Name,
      choice(
        $.EntityValue,
        seq($.ExternalID, O($.NDataDecl)),
        // DocBook 4 declares SGML entities in sections that a parameter entity excludes from XML.
        ...externalOnly(() => seq('SDATA', $.EntityValue)),
        ...externalOnly(() => $.PEReference)
      ),
      '>'
    ),

    PEDecl: $ => seq(
      '<!ENTITY', '%',
      choice($.Name, ...externalOnly(() => $.PEReference)),
      choice($.EntityValue, $.ExternalID, ...externalOnly(() => $.PEReference)),
      '>'
    ),

    // An external DTD may supply the leading `%` or the name of an entity, or its whole body, by a parameter reference.
    ...(allowParameterReferences ? {
      EntityDecl: $ => seq(
        '<!ENTITY', $.PEReference,
        O(seq(O($.Name), choice($.EntityValue, $.ExternalID, $.PEReference))),
        '>'
      ),
    } : {}),

    EntityValue: $ => literal($, [...externalOnly(() => $.PEReference), $._Reference], '%&'),

    NDataDecl: $ => seq('NDATA', $.Name)
  };
}
