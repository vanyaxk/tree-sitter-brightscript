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

## Development

```sh
npx tree-sitter-cli@0.26 generate
npx tree-sitter-cli@0.26 test
```
