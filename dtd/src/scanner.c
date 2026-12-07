#include "../../common/scanner.h"
#include "tree_sitter/array.h"
#include <string.h>

static inline bool in_error_recovery(const bool *valid_symbols) {
    return valid_symbols[PI_TARGET] && valid_symbols[PI_CONTENT] && valid_symbols[COMMENT] && valid_symbols[CHAR_REF] &&
           valid_symbols[IGNORE_CONTENT];
}

static bool scan_ignore_bracket(TSLexer *lexer);
static void scan_ignore_delimiter(TSLexer *lexer, unsigned *depth);

static bool scan_ignore_content(TSLexer *lexer) {
    unsigned depth = 0;
    bool has_content = false;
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

enum EntityMode { UNDECLARED, UNRESOLVED, OPAQUE, INCLUDED };

typedef struct {
    uint32_t child[2];
    enum EntityMode mode;
} EntityNode;

typedef struct {
    uint32_t parent;
    bool bit;
} EntityEdge;

typedef struct {
    Array(EntityNode) nodes;
    Array(EntityEdge) path;
    uint32_t root;
} Scanner;

static bool is_space(int32_t c) {
    return c == ' ' || c == '\t' || c == '\r' || c == '\n';
}

static void skip_space(TSLexer *lexer) {
    while (is_space(lexer->lookahead)) advance(lexer);
}

static uint32_t read_entity_name(Scanner *scanner, TSLexer *lexer, bool declaration);

static enum EntityMode read_mode(Scanner *scanner, TSLexer *lexer) {
    if (!is_space(lexer->lookahead)) return UNRESOLVED;
    skip_space(lexer);
    int32_t quote = lexer->lookahead;
    if (quote != '\'' && quote != '"') return UNRESOLVED;
    advance(lexer);
    skip_space(lexer);
    enum EntityMode mode;
    if (lexer->lookahead == '%') {
        advance(lexer);
        if (!is_valid_name_start_char(lexer->lookahead)) return UNRESOLVED;
        mode = scanner->nodes.contents[read_entity_name(scanner, lexer, false)].mode;
        if (lexer->lookahead != ';' || mode == UNDECLARED) return UNRESOLVED;
        advance(lexer);
    } else {
        if (lexer->lookahead != 'I') return UNRESOLVED;
        advance(lexer);
        mode = lexer->lookahead == 'G' ? OPAQUE : INCLUDED;
        for (const char *s = mode == OPAQUE ? "GNORE" : "NCLUDE"; *s; ++s) {
            if (lexer->lookahead != *s) return UNRESOLVED;
            advance(lexer);
        }
    }
    skip_space(lexer);
    if (lexer->lookahead != quote) return UNRESOLVED;
    advance(lexer);
    skip_space(lexer);
    return lexer->lookahead == '>' ? mode : UNRESOLVED;
}

static bool starts_subset(TSLexer *lexer) {
    if (lexer->lookahead != ';') return false;
    advance(lexer);
    skip_space(lexer);
    if (lexer->lookahead != '[') return false;
    advance(lexer);
    skip_space(lexer);
    if (lexer->lookahead == '%') return true;
    if (lexer->lookahead != '<') return false;
    advance(lexer);
    return lexer->lookahead == '!' || lexer->lookahead == '?';
}

static uint32_t append_node(Scanner *scanner, EntityNode node) {
    array_push(&scanner->nodes, node);
    return scanner->nodes.size - 1;
}

static bool scan_entity_name(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
    if (!is_valid_name_start_char(lexer->lookahead)) return false;
    bool declaration = valid_symbols[PARAMETER_NAME];
    uint32_t id = read_entity_name(scanner, lexer, declaration);
    lexer->mark_end(lexer);
    EntityNode leaf = scanner->nodes.contents[id];
    if (!declaration) {
        bool included = leaf.mode == INCLUDED || (leaf.mode != OPAQUE && starts_subset(lexer));
        lexer->result_symbol = included ? INCLUDE_NAME : OPAQUE_NAME;
        return valid_symbols[lexer->result_symbol];
    }
    if (leaf.mode == UNDECLARED) {
        leaf.mode = read_mode(scanner, lexer);
        id = append_node(scanner, leaf);
        // Competing parse branches can restore an earlier root, so its name path must stay intact.
        while (scanner->path.size) {
            EntityEdge edge = array_pop(&scanner->path);
            EntityNode parent = scanner->nodes.contents[edge.parent];
            parent.child[edge.bit] = id;
            id = append_node(scanner, parent);
        }
        scanner->root = id;
    }
    lexer->result_symbol = PARAMETER_NAME;
    return true;
}

static uint32_t read_entity_name(Scanner *scanner, TSLexer *lexer, bool declaration) {
    if (declaration) scanner->path.size = 0;
    uint32_t id = scanner->root;
    do {
        char bytes[4];
        uint32_t size = encode_utf8(lexer->lookahead, bytes);
        for (uint32_t i = 0; i < size; ++i) {
            for (unsigned mask = 128; mask; mask >>= 1) {
                bool bit = ((unsigned char)bytes[i] & mask) != 0;
                if (declaration) array_push(&scanner->path, ((EntityEdge){id, bit}));
                id = scanner->nodes.contents[id].child[bit];
            }
        }
        advance(lexer);
    } while (is_valid_name_char(lexer->lookahead));
    return id;
}

bool tree_sitter_dtd_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (in_error_recovery(valid_symbols))
        return false;

    if (valid_symbols[PARAMETER_NAME] || valid_symbols[INCLUDE_NAME] || valid_symbols[OPAQUE_NAME])
        return scan_entity_name(payload, lexer, valid_symbols);

    if (valid_symbols[IGNORE_CONTENT])
        return scan_ignore_content(lexer);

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

void *tree_sitter_dtd_external_scanner_create(void) {
    Scanner *scanner = ts_calloc(1, sizeof(Scanner));
    array_push(&scanner->nodes, ((EntityNode){0}));
    return scanner;
}

void tree_sitter_dtd_external_scanner_destroy(void *payload) {
    Scanner *scanner = payload;
    array_delete(&scanner->nodes);
    array_delete(&scanner->path);
    ts_free(scanner);
}

unsigned tree_sitter_dtd_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = payload;
    if (!scanner->root) return 0;
    memcpy(buffer, &scanner->root, sizeof(scanner->root));
    return sizeof(scanner->root);
}

void tree_sitter_dtd_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = payload;
    scanner->root = 0;
    if (length == sizeof(scanner->root)) memcpy(&scanner->root, buffer, length);
}
