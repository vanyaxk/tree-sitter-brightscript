// Three tokens that depend on what is around them.
//
// REM_NAME: a member can be named `rem` (`m.rem`), which anywhere else starts a
// comment. The parser asks for it only after `.` or `?.`, and external tokens
// are tried before the comment token.
//
// END_WORD: the statement `end`. As a token of the grammar it would also be
// read from `end sub` inside an unclosed `if`, and the error would show only at
// the end of the file.
//
// SLASH and REGEX: `/` divides wherever a division can be, so `print a/2, b/2`
// has no regex in it. Elsewhere `/` starts a regex: `x = /\d+/g`.

#include "tree_sitter/parser.h"

enum TokenType { REM_NAME, END_WORD, SLASH, REGEX, ERROR_SENTINEL };

void *tree_sitter_brightscript_external_scanner_create(void) { return NULL; }

void tree_sitter_brightscript_external_scanner_destroy(void *payload) {}

unsigned tree_sitter_brightscript_external_scanner_serialize(void *payload, char *buffer) { return 0; }

void tree_sitter_brightscript_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

static bool is_letter(int32_t c, char lower) { return c == lower || c == lower - 32; }

static bool is_name_char(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static bool is_suffix(int32_t c) { return c == '$' || c == '%' || c == '!' || c == '#' || c == '&'; }

static bool is_space(int32_t c) { return c == ' ' || c == '\t' || c == '\r'; }

// `remote`, `endpoint` and the like are ordinary names.
static bool scan_word(TSLexer *lexer, const char *word) {
  for (const char *c = word; *c; c++) {
    if (!is_letter(lexer->lookahead, *c)) return false;
    lexer->advance(lexer, false);
  }
  return !is_name_char(lexer->lookahead);
}

// The statement `end` has nothing after it but a comment (`'` or `rem`), `:`
// or, in a one-line `if`, `else`. `end sub`, `end if` and the rest are tokens
// of the grammar. The token is `end` alone: what is read after it is only
// looked at.
static bool scan_end(TSLexer *lexer) {
  if (!scan_word(lexer, "end") || is_suffix(lexer->lookahead)) return false;
  lexer->mark_end(lexer);
  while (is_space(lexer->lookahead)) lexer->advance(lexer, false);
  int32_t next = lexer->lookahead;
  if (lexer->eof(lexer) || next == '\n' || next == ':' || next == '\'') return true;
  if (is_letter(next, 'r')) return scan_word(lexer, "rem") && !is_suffix(lexer->lookahead);
  // `el` is enough for `else` and `else if`: no word that closes a block starts with it.
  if (!is_letter(next, 'e')) return false;
  lexer->advance(lexer, false);
  return is_letter(lexer->lookahead, 'l');
}

// After the first `/`: the body, which is on one line, the closing `/` and the
// flags. This reads a regex the way BrighterScript's lexer does, so that both
// agree on where one ends: a `/` closes it unless backslashes come right before
// it, however many (`/[\\\\/]/` is one regex), and `[...]` does not protect a `/`.
static bool scan_regex(TSLexer *lexer) {
  bool escaped = false;
  for (;;) {
    if (lexer->eof(lexer) || lexer->lookahead == '\n') return false;
    if (lexer->lookahead == '/' && !escaped) break;
    escaped = lexer->lookahead == '\\';
    lexer->advance(lexer, false);
  }
  lexer->advance(lexer, false);
  while ((lexer->lookahead >= 'a' && lexer->lookahead <= 'z') || (lexer->lookahead >= 'A' && lexer->lookahead <= 'Z')) {
    lexer->advance(lexer, false);
  }
  return true;
}

bool tree_sitter_brightscript_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  // While the parser recovers from an error every token is valid, and none of these can be told apart from
  // its surroundings: `end` and `rem` are then read as names or comments, `/` as an error.
  if (valid_symbols[ERROR_SENTINEL]) return false;
  if (!valid_symbols[REM_NAME] && !valid_symbols[END_WORD] && !valid_symbols[SLASH] && !valid_symbols[REGEX]) return false;

  while (is_space(lexer->lookahead)) lexer->advance(lexer, true);

  if (valid_symbols[REM_NAME] && is_letter(lexer->lookahead, 'r')) {
    lexer->result_symbol = REM_NAME;
    return scan_word(lexer, "rem");
  }

  if (valid_symbols[END_WORD] && is_letter(lexer->lookahead, 'e')) {
    lexer->result_symbol = END_WORD;
    return scan_end(lexer);
  }

  if (lexer->lookahead == '/' && (valid_symbols[SLASH] || valid_symbols[REGEX])) {
    lexer->advance(lexer, false);
    if (valid_symbols[SLASH]) {
      // `/=` is a token of the grammar.
      if (lexer->lookahead == '=') return false;
      lexer->result_symbol = SLASH;
      return true;
    }
    lexer->result_symbol = REGEX;
    return scan_regex(lexer);
  }

  return false;
}
