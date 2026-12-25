// A member can be named `rem` (`m.rem`), which anywhere else starts a comment.
// The parser asks for REM_NAME only after `.` or `?.`, and external tokens are
// tried before the comment token.

#include "tree_sitter/parser.h"

enum TokenType { REM_NAME, ERROR_SENTINEL };

void *tree_sitter_brightscript_external_scanner_create(void) { return NULL; }

void tree_sitter_brightscript_external_scanner_destroy(void *payload) {}

unsigned tree_sitter_brightscript_external_scanner_serialize(void *payload, char *buffer) { return 0; }

void tree_sitter_brightscript_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

static bool is_letter(int32_t c, char lower) { return c == lower || c == lower - 32; }

static bool is_name_char(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

bool tree_sitter_brightscript_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  // While the parser recovers from an error every token is valid: leave `rem` a comment then.
  if (valid_symbols[ERROR_SENTINEL] || !valid_symbols[REM_NAME]) return false;

  while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') lexer->advance(lexer, true);

  for (const char *c = "rem"; *c; c++) {
    if (!is_letter(lexer->lookahead, *c)) return false;
    lexer->advance(lexer, false);
  }
  // `remote` and the like are ordinary names.
  if (is_name_char(lexer->lookahead)) return false;

  lexer->result_symbol = REM_NAME;
  return true;
}
