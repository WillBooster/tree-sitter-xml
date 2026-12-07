#include "../../common/scanner.h"

static inline bool in_error_recovery(const bool *valid_symbols) {
    return valid_symbols[PI_TARGET] && valid_symbols[PI_CONTENT] && valid_symbols[COMMENT] && valid_symbols[CHAR_REF] &&
           valid_symbols[IGNORE_CONTENT];
}

static bool scan_ignore_bracket(TSLexer *lexer);
static void scan_ignore_delimiter(TSLexer *lexer, unsigned *depth);

static bool scan_ignore_content(TSLexer *lexer, unsigned depth, bool has_content) {
    while (is_valid_xml_char(lexer->lookahead)) {
        if (lexer->lookahead == ']' && depth == 0) {
            if (has_content) break;
            return scan_ignore_bracket(lexer);
        }
        scan_ignore_delimiter(lexer, &depth);
        has_content = true;
    }
    if (!has_content) return false;
    lexer->result_symbol = IGNORE_CONTENT;
    return true;
}

static bool scan_ignore_bracket(TSLexer *lexer) {
    advance(lexer);
    if (lexer->lookahead == ']') {
        lexer->mark_end(lexer);
        advance(lexer);
        if (lexer->lookahead == '>') return false;
    }
    lexer->result_symbol = IGNORE_CONTENT;
    return true;
}

static void scan_ignore_delimiter(TSLexer *lexer, unsigned *depth) {
    switch (lexer->lookahead) {
        case '<':
            advance(lexer);
            if (lexer->lookahead != '!') break;
            advance(lexer);
            if (lexer->lookahead != '[') break;
            advance(lexer);
            (*depth)++;
            break;
        case ']': {
            unsigned brackets = 0;
            do {
                advance(lexer);
                brackets++;
            } while (lexer->lookahead == ']');
            if (brackets < 2 || lexer->lookahead != '>') break;
            advance(lexer);
            (*depth)--;
            break;
        }
        default:
            advance(lexer);
    }
}

static bool is_space(int32_t c) {
    return c == ' ' || c == '\t' || c == '\r' || c == '\n';
}

static bool scan_nested_parameter_header(TSLexer *lexer, unsigned *depth) {
    advance_if_eq(lexer, '<');
    advance_if_eq(lexer, '!');
    advance_if_eq(lexer, '[');
    *depth = 1;
    while (is_space(lexer->lookahead)) advance(lexer);
    advance_if_eq(lexer, '%');
    if (!is_valid_name_start_char(lexer->lookahead)) return false;
    do advance(lexer); while (is_valid_name_char(lexer->lookahead));
    advance_if_eq(lexer, ';');
    while (is_space(lexer->lookahead)) advance(lexer);
    return lexer->lookahead == '[';
}

static bool scan_parameter_content(TSLexer *lexer) {
    bool has_content = false;
    while (is_space(lexer->lookahead)) {
        advance(lexer);
        has_content = true;
    }
    unsigned depth = 0;
    if (lexer->lookahead == '<') {
        has_content = true;
        if (scan_nested_parameter_header(lexer, &depth)) return false;
    }
    if (!scan_ignore_content(lexer, depth, has_content)) return false;
    lexer->result_symbol = PARAMETER_CONTENT;
    return true;
}

bool tree_sitter_dtd_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    (void)payload;
    if (in_error_recovery(valid_symbols))
        return false;

    if (valid_symbols[IGNORE_CONTENT])
        return scan_ignore_content(lexer, 0, false);

    if (valid_symbols[PARAMETER_CONTENT])
        return scan_parameter_content(lexer);

    if (valid_symbols[CHAR_REF] && lexer->lookahead == '&')
        return scan_char_ref(lexer);

    if (valid_symbols[PI_TARGET])
        return scan_pi_target(lexer, valid_symbols);

    if (valid_symbols[PI_CONTENT])
        return scan_pi_content(lexer);

    if (valid_symbols[COMMENT]) {
        return scan_comment(lexer);
    }

    return false;
}

void *tree_sitter_dtd_external_scanner_create(void) { return NULL; }

void tree_sitter_dtd_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_dtd_external_scanner_serialize(void *payload, char *buffer) {
    (void)payload;
    (void)buffer;
    return 0;
}

void tree_sitter_dtd_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    (void)payload;
    (void)buffer;
    (void)length;
}
