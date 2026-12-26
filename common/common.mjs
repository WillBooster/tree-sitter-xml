/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const occurrence = /[?*+]/;
const nameChars = String.raw`\w:.\-\u{80}-\u{10FFFF}`;

/**
 * @param {boolean} external whether the declarations belong to an external DTD, where parameter references may stand
 *   for parts of a declaration
 * @returns {Record<string, ($: GrammarSymbols<any>) => RuleOrLiteral>}
 */
export const rules = (external) => {
  /**
   * @param {GrammarSymbols<any>} $
   * @param {RuleOrLiteral} rule
   */
  const orReference = ($, rule) => external ? choice(rule, $.PEReference) : rule;
  return {
    _declaration: $ => choice(
      $.elementdecl,
      $.AttlistDecl,
      $.GEDecl,
      $.PEDecl,
      $.NotationDecl,
      $.PI,
      $.Comment,
      $.PEReference
    ),

    elementdecl: $ => seq('<!ELEMENT', orReference($, $.Name), $.contentspec, '>'),

    // DocBook puts references for SGML's tag omission indicators and exceptions, which are empty in XML, around the
    // content model.
    contentspec: $ => external ? repeat1(choice($.Name, $.Group, $.PEReference)) : choice($.Name, $.Group),

    Group: $ => prec.right(seq(
      '(',
      repeat1(choice(orReference($, $.Name), '#PCDATA', $.Group, /[|,]/, occurrence)),
      ')',
      optional(occurrence)
    )),

    AttlistDecl: $ => seq(
      '<!ATTLIST',
      orReference($, $.Name),
      repeat(orReference($, $.AttDef)),
      '>'
    ),

    AttDef: $ => external
      ? prec.right(choice(
        seq($.Name, $.AttType, orReference($, $.DefaultDecl)),
        prec.dynamic(-1, seq(orReference($, $.Name), $.PEReference, optional(orReference($, $.DefaultDecl)))),
        prec.dynamic(-2, seq($.PEReference, optional($.AttType), $.DefaultDecl)),
        prec.dynamic(-2, seq($.PEReference, $.AttType, $.PEReference))
      ))
      : seq($.Name, $.AttType, $.DefaultDecl),

    AttType: $ => choice($.Name, seq(optional('NOTATION'), $.Group)),

    DefaultDecl: $ => choice(
      '#REQUIRED',
      '#IMPLIED',
      $.AttValue,
      seq('#FIXED', orReference($, $.AttValue))
    ),

    GEDecl: $ => seq('<!ENTITY', $.Name, $._definition, '>'),

    PEDecl: $ => seq('<!ENTITY', '%', orReference($, $.Name), $._definition, '>'),

    _definition: $ => choice(
      external ? choice($.EntityValue, $.PEReference) : alias($.AttValue, $.EntityValue),
      seq($.ExternalID, optional(seq('NDATA', $.Name))),
      // DocBook 4 declares SGML entities in sections that a parameter entity excludes from XML.
      ...(external ? [seq('SDATA', $.EntityValue)] : [])
    ),

    NotationDecl: $ => seq('<!NOTATION', orReference($, $.Name), $.ExternalID, '>'),

    ExternalID: $ => seq(
      choice('SYSTEM', 'PUBLIC'),
      orReference($, $.Literal),
      optional($.Literal)
    ),

    Literal: _ => /"[^"]*"|'[^']*'/,

    PEReference: $ => seq('%', $.Name, ';'),

    Name: _ => new RegExp(`[${nameChars}]+`, 'u'),

    Attribute: $ => seq($.Name, '=', $.AttValue),

    AttValue: $ => value(/[^&"]+/, /[^&']+/, $._Reference),

    ...(external ? {
      EntityValue: $ => value(/[^%&"]+/, /[^%&']+/, choice($._Reference, $.PEReference))
    } : {}),

    _Reference: $ => choice($.EntityRef, $.CharRef),

    EntityRef: _ => /&[^ \t\r\n&;#]+;/,

    CharRef: _ => /&#x?[0-9a-fA-F]+;/,

    PI: $ => seq('<?', alias($.Name, $.PITarget), optional($._pi_content), $._pi_end),

    // Error recovery may read an instruction at every `<?` of unterminated ones. Tokens that stop there let these
    // attempts merge instead of each reading the rest of the input.
    _pi_content: _ => repeat1(choice(token(prec(1, /[^?<]+/)), '?', '<')),

    _pi_end: _ => /\?+>/,

    Comment: _ => /<!--([^\-]|-[^\-]|--+[^\->])*--+>/
  };
};

/**
 * @param {RegExp} doubleQuoted
 * @param {RegExp} singleQuoted
 * @param {RuleOrLiteral} reference
 */
const value = (doubleQuoted, singleQuoted, reference) => choice(
  ...[['"', doubleQuoted], ["'", singleQuoted]].map(([quote, text]) => seq(
    quote,
    repeat(choice(token(prec(1, text)), reference)),
    quote
  ))
);
