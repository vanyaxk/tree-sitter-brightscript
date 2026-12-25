# tree-sitter-brightscript

A [tree-sitter](https://tree-sitter.github.io) grammar for BrightScript and
BrighterScript (Roku), packaged with its generated parser so editors can build
it directly.

`grammar.js` comes from the `languages/brightscript` folder of
[ombu](https://github.com/smartinellimarco/ombu) (MIT, see `LICENSE`), at commit
`d98fb3990bfcc44ea26f0f821cec3c48de6054ce`. Upstream licenses each grammar
separately and marks this one MIT in its `language.toml`.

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

## Development

```sh
npm install
npm run generate   # writes src/parser.c and the other generated files in src/
npm test
```

`src/scanner.c` is written by hand; the rest of `src/` is generated. Commit the
generated files with the change to `grammar.js`: editors build the parser from
them, and CI fails when they do not match.
