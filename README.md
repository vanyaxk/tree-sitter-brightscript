# tree-sitter-brightscript

A [tree-sitter](https://tree-sitter.github.io) grammar for BrightScript and
BrighterScript (Roku), packaged with its generated parser so editors can build
it directly.

`grammar.js` comes from the `languages/brightscript` folder of
ombu by Marco Martinelli (MIT, see `LICENSE`), at commit
`d98fb3990bfcc44ea26f0f821cec3c48de6054ce`. It was at
`github.com/smartinellimarco/ombu`, which is no longer public. Upstream licensed
each grammar separately and marked this one MIT in its `language.toml`.

Changes made here:

- computed object keys: `{ [key]: value }`
- computed member access: `m.[key]`, `m?.[key]`
- type casts as expressions: `(node as roSGNode).id`
- `for each` is two words, so a function named `forEach` can be called
- no line breaks inside grouping parentheses, so an unclosed `(` stays a local
  error instead of slowing down and breaking the rest of the file
- a call with no `)` yet ends with its line (`foo(`, `x = a + foo(1, bar(`),
  so the code after it keeps its structure while the call is being typed
- a member can be named `rem` (`m.rem`); `src/scanner.c` tells it from a comment
- `rem` needs no space after it: `rem*** title ***`, `rem: note`
- a regex can have no flags (`/abc/`), and `/` divides wherever a division can
  be, so `print a/2, b/2` has no regex in it
- `#if` around the members of a class, interface or enum
- a regex ends where BrighterScript's lexer ends it: `/[\\/]/`, `/ +/` and
  `/a/G` are regexes
- a function, class or namespace is not a statement of a block, so a function
  with no `end function` yet breaks itself and the function after it, not the
  rest of the file
- an `if` or a loop with no closing keyword yet ends where the block around it
  ends. Not yet for an `if` that has an `else` or `else if`, or for `try`: those
  rules made the parser six times larger

## Development

```sh
npm install
npm run generate   # writes src/parser.c and the other generated files in src/
npm test
```

`src/scanner.c` is written by hand; the rest of `src/` is generated. Commit the
generated files with the change to `grammar.js`: editors build the parser from
them, and CI fails when they do not match.
