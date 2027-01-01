// https://developer.roku.com/docs/references/brightscript/language/brightscript-language-reference.md and what
// BrighterScript adds: https://github.com/rokucommunity/brighterscript/blob/master/docs/readme.md
//
// Its words can be in capitals, and in two or in one: `End If`, `endif`. A line ends a statement, as `:` does.

const PRECEDENCE = { ternary: 1, or: 2, and: 3, not: 4, compare: 5, shift: 6, add: 7, multiply: 8, sign: 9, power: 10, access: 11 };

const anyCase = (text) =>
  token(new RegExp([...text].map((c) => (c === " " ? "[ \\t]*" : /[a-z]/.test(c) ? `[${c}${c.toUpperCase()}]` : c)).join("")));

const word = (text) => alias(anyCase(text), text);

const binaryOperators = ($) => [
  [PRECEDENCE.or, choice(word("or"), "??")],
  [PRECEDENCE.and, word("and")],
  [PRECEDENCE.compare, choice("=", "<>", "<", ">", "<=", ">=")],
  [PRECEDENCE.shift, choice("<<", ">>")],
  [PRECEDENCE.add, choice("+", "-")],
  [PRECEDENCE.multiply, choice("*", alias($._slash, "/"), "\\", word("mod"))],
  [PRECEDENCE.power, "^"],
];

const list = (rule) => seq(rule, repeat(seq(",", rule)));

const lines = (rule, separator) => [repeat(separator), repeat(seq(rule, repeat1(separator))), optional(rule)];

const block = ($, end) => seq($._end, field("body", optional($.block)), end);

// Words only where they start a statement of BrighterScript: a variable can be `type`.
const NAMES = [
  "alias", "class", "const", "continue", "enum", "import", "interface", "library", "namespace", "new", "type", "typecast",
];

const MODIFIERS = ["optional", "override", "private", "protected", "public"];

// `#if` with a body of its own kind, such as the members of a class. In the tree all are `compile_if`. The one
// around statements is written out below as `compile_if`, the node the others are named after.
const conditional = (kind, body) => ({
  [`_compile_if_${kind}`]: $ =>
    seq(
      word("#if"),
      field("condition", $._expression),
      $._end,
      field("body", optional(body($))),
      repeat(alias($[`_compile_else_if_${kind}`], $.compile_else_if)),
      optional(alias($[`_compile_else_${kind}`], $.compile_else)),
      word("#end if"),
    ),
  [`_compile_else_if_${kind}`]: $ =>
    seq(word("#else if"), field("condition", $._expression), $._end, field("body", optional(body($)))),
  [`_compile_else_${kind}`]: $ => seq(word("#else"), $._end, field("body", optional(body($)))),
});

module.exports = grammar({
  name: "brightscript",

  extras: $ => [/[ \t\r]/, $.comment],

  word: $ => $.identifier,

  conflicts: $ => [[$.arguments, $._unclosed_arguments], [$.binary_expression, $._unclosed_binary], [$._unclosed_arguments]],

  // src/scanner.c: a member can be named `rem`, which anywhere else starts a comment. `end` is a statement
  // only when its line ends there: read from `end sub`, it hides a missing `end if` until the end of the file.
  // And `/` divides wherever a division can be; elsewhere it starts a regex.
  externals: $ => [$._rem_name, $._end_word, $._slash, $.regex, $._error_sentinel],

  rules: {
    source_file: $ => seq(repeat(choice(seq($._top_statement, $._separator), $._separator)), optional($._top_statement)),

    // One or many, with empty lines among them.
    _end: $ => repeat1($._separator),

    _separator: _ => choice(/\n/, ":"),

    // `prec.right`, here and on the clauses of `if` and `try`: take the next statement rather than end, now that
    // a block can also end with no closing word (see `_unclosed_statement`).
    block: $ => prec.right(repeat1(choice(seq($._statement, $._end), $._unclosed_statement))),

    // An `if` or a loop with no closing word yet, as while it is being typed: it ends where the block around it
    // ends. Without this, one missing `end if` makes an error of the whole file. Precedence -1: the closed form
    // wins whenever the closing word is there.
    _unclosed_statement: $ =>
      choice(
        alias($._unclosed_if, $.if_statement),
        alias($._unclosed_for, $.for_statement),
        alias($._unclosed_for_each, $.for_each_statement),
        alias($._unclosed_while, $.while_statement),
      ),

    _unclosed_if: $ =>
      prec.right(-1, seq($._if_start, $._end, field("body", optional($.block)))),

    _unclosed_for: $ => prec.right(-1, seq($._for_start, $._end, field("body", optional($.block)))),

    _unclosed_for_each: $ => prec.right(-1, seq($._for_each_start, $._end, field("body", optional($.block)))),

    _unclosed_while: $ => prec.right(-1, seq($._while_start, $._end, field("body", optional($.block)))),

    _top_block: $ => repeat1(seq($._top_statement, $._end)),

    // A function, class or namespace is not a statement of a block. Were it one, a function with no
    // `end function` yet would take in every function after it. As it is, it takes in the next one only.
    _top_statement: $ =>
      choice(
        $._simple_statement,
        $.function_declaration,
        $.class_declaration,
        $.interface_declaration,
        $.enum_declaration,
        $.namespace_declaration,
        alias($._compile_if_top, $.compile_if),
      ),

    _statement: $ => choice($._simple_statement, $.compile_if),

    _simple_statement: $ =>
      choice(
        $.library_statement,
        $.import_statement,
        $.const_declaration,
        $.type_declaration,
        $.typecast_statement,
        $.annotation,
        $.assignment,
        $.increment,
        $.call,
        alias($._unclosed_call, $.call),
        $.callfunc_expression,
        $.dim_statement,
        $.print_statement,
        $.if_statement,
        $.for_statement,
        $.for_each_statement,
        $.while_statement,
        $.try_statement,
        $.throw_statement,
        $.return_statement,
        $.exit_statement,
        $.continue_statement,
        $.goto_statement,
        $.label,
        $.stop_statement,
        $.end_statement,
        $.compile_constant,
        $.compile_error,
      ),

    library_statement: $ => seq(word("library"), field("path", $.string)),

    import_statement: $ => seq(word("import"), field("path", $.string)),

    // Declarations

    function_declaration: $ =>
      seq(
        repeat($._modifier),
        $._function_start,
        field("name", $._name),
        $._signature,
        block($, $._function_end),
      ),

    function_expression: $ => seq($._function_start, $._signature, block($, $._function_end)),

    _function_start: _ => choice(word("function"), word("sub")),

    _function_end: _ => choice(word("end function"), word("end sub")),

    _signature: $ => seq(field("parameters", $.parameters), optional($._as_type)),

    parameters: $ => seq("(", ...lines($.parameter, choice(/\n/, ",")), ")"),

    parameter: $ =>
      seq(field("name", $._name), optional(seq("=", field("default", $._expression))), optional($._as_type)),

    _as_type: $ => seq(word("as"), field("type", $.type)),

    type: $ => prec.right(seq($._type, repeat(seq(word("or"), $._type)))),

    _type: $ => prec.right(seq(choice($.path, $._function_start), repeat(seq("[", "]")))),

    // a.b.c
    path: $ => prec.right(seq($._name, repeat(seq(".", $._name)))),

    _modifier: _ => choice(...MODIFIERS.map(word)),

    class_declaration: $ =>
      seq(
        word("class"),
        field("name", $._name),
        optional(seq(word("extends"), field("parent", $.type))),
        $._end,
        field("body", optional($.class_body)),
        word("end class"),
      ),

    class_body: $ =>
      repeat1(seq(choice($.field, $.function_declaration, $.annotation, alias($._compile_if_class, $.compile_if)), $._end)),

    // a as string = "b", and a = [] as string[]
    field: $ =>
      seq(
        repeat($._modifier),
        field("name", $._member_name),
        optional($._as_type),
        optional(seq("=", field("value", $._expression), optional($._as_type))),
      ),

    interface_declaration: $ =>
      seq(
        word("interface"),
        field("name", $._name),
        optional(seq(word("extends"), field("parent", $.type))),
        $._end,
        field("body", optional($.interface_body)),
        word("end interface"),
      ),

    interface_body: $ =>
      repeat1(seq(choice($.field, $.method_signature, $.annotation, alias($._compile_if_interface, $.compile_if)), $._end)),

    method_signature: $ => seq(repeat($._modifier), $._function_start, field("name", $._name), $._signature),

    enum_declaration: $ =>
      seq(word("enum"), field("name", $._name), $._end, field("body", optional($.enum_body)), word("end enum")),

    enum_body: $ => repeat1(seq(choice($.enum_member, $.annotation, alias($._compile_if_enum, $.compile_if)), $._end)),

    enum_member: $ => seq(field("name", $._name), optional(seq("=", field("value", $._expression)))),

    namespace_declaration: $ =>
      seq(
        word("namespace"),
        field("name", $.path),
        $._end,
        field("body", optional(alias($._top_block, $.block))),
        word("end namespace"),
      ),

    const_declaration: $ => seq(word("const"), field("name", $._name), "=", field("value", $._expression)),

    type_declaration: $ => seq(choice(word("type"), word("alias")), field("name", $._name), "=", field("value", $.type)),

    typecast_statement: $ => seq(word("typecast"), field("name", $._name), $._as_type),

    // @it("adds")
    annotation: $ => prec.right(seq("@", field("name", $.path), optional(field("arguments", $.arguments)))),

    // Statements

    assignment: $ =>
      seq(
        field("left", $._target),
        field("operator", choice("=", "+=", "-=", "*=", "/=", "\\=", "<<=", ">>=")),
        field("right", choice($._expression, $._unclosed)),
      ),

    _target: $ => choice($._name, $.member_expression, $.index_expression),

    increment: $ => seq($._target, choice("++", "--")),

    dim_statement: $ => seq(word("dim"), field("name", $._name), "[", list($._expression), "]"),

    print_statement: $ => prec.right(seq(choice(word("print"), "?"), repeat(choice($._expression, ",", ";")), optional($._unclosed))),

    _if_start: $ => seq(word("if"), field("condition", $._expression), optional(word("then"))),

    if_statement: $ =>
      seq(
        $._if_start,
        choice(
          $._inline_branches,
          seq(
            $._end,
            field("body", optional($.block)),
            repeat($.else_if_clause),
            optional($.else_clause),
            word("end if"),
          ),
        ),
      ),

    else_if_clause: $ =>
      prec.right(
        seq(
          word("else if"),
          field("condition", $._expression),
          optional(word("then")),
          optional($._end),
          field("body", optional($.block)),
        ),
      ),

    else_clause: $ => prec.right(seq(word("else"), optional($._end), field("body", optional($.block)))),

    // if a then b() else c()
    _inline_branches: $ =>
      prec.right(
        seq(
          field("body", $.inline_block),
          repeat(alias($._inline_else_if, $.else_if_clause)),
          optional(alias($._inline_else, $.else_clause)),
          optional(word("end if")),
        ),
      ),

    inline_block: $ => prec.right(seq($._statement, repeat(seq(":", $._statement)))),

    _inline_else_if: $ =>
      seq(word("else if"), field("condition", $._expression), optional(word("then")), field("body", $.inline_block)),

    _inline_else: $ => seq(word("else"), field("body", $.inline_block)),

    for_statement: $ => seq($._for_start, block($, $._for_end)),

    _for_start: $ =>
      seq(
        word("for"),
        field("variable", $._name),
        "=",
        field("from", $._expression),
        word("to"),
        field("to", $._expression),
        optional(seq(word("step"), field("step", $._expression))),
      ),

    for_each_statement: $ => seq($._for_each_start, block($, $._for_end)),

    // Two words, so that a function named `forEach` stays a name.
    _for_each_start: $ =>
      seq(word("for"), word("each"), field("variable", $._name), word("in"), field("collection", $._expression)),

    _for_end: _ => choice(word("end for"), word("next")),

    while_statement: $ => seq($._while_start, block($, word("end while"))),

    _while_start: $ => seq(word("while"), field("condition", $._expression)),

    try_statement: $ =>
      seq(word("try"), $._end, field("body", optional($.block)), optional($.catch_clause), word("end try")),

    catch_clause: $ =>
      prec.right(seq(word("catch"), field("variable", optional($._name)), $._end, field("body", optional($.block)))),

    throw_statement: $ => seq(word("throw"), $._expression),

    return_statement: $ =>
      prec.right(seq(word("return"), optional(choice($._expression, $._unclosed)))),

    exit_statement: _ => choice(word("exit for"), word("exit while")),

    continue_statement: _ => seq(word("continue"), choice(word("for"), word("while"))),

    goto_statement: $ => seq(word("goto"), field("label", $._name)),

    label: $ => seq(field("name", $._name), ":"),

    stop_statement: _ => word("stop"),

    end_statement: $ => alias($._end_word, "end"),

    // Conditional compilation

    compile_constant: $ => seq(word("#const"), field("name", $._name), "=", field("value", $._expression)),

    compile_if: $ =>
      seq(
        word("#if"),
        field("condition", $._expression),
        $._end,
        field("body", optional($.block)),
        repeat($.compile_else_if),
        optional($.compile_else),
        word("#end if"),
      ),

    compile_else_if: $ =>
      seq(word("#else if"), field("condition", $._expression), $._end, field("body", optional($.block))),

    compile_else: $ => seq(word("#else"), $._end, field("body", optional($.block))),

    ...conditional("top", $ => alias($._top_block, $.block)),
    ...conditional("class", $ => $.class_body),
    ...conditional("interface", $ => $.interface_body),
    ...conditional("enum", $ => $.enum_body),

    compile_error: $ => seq(word("#error"), optional(alias(/[^\s][^\n]*/, $.message))),

    // Expressions

    _expression: $ =>
      choice(
        $._primary,
        $.function_expression,
        $.new_expression,
        $.unary_expression,
        $.binary_expression,
        $.ternary_expression,
        $.typecast_expression,
      ),

    // a as string
    typecast_expression: $ => prec(-1, seq(field("value", $._expression), $._as_type)),

    // What can have a `.` after it.
    _primary: $ =>
      choice(
        $._name,
        $.string,
        $.template_string,
        $.regex,
        $.integer,
        $.float,
        $.boolean,
        $.invalid,
        $.array,
        $.object,
        $.parenthesized_expression,
        $.member_expression,
        $.attribute_expression,
        $.index_expression,
        $.call,
        $.callfunc_expression,
      ),

    // No line breaks inside: with them, an unclosed `(` takes in the rest of the file.
    parenthesized_expression: $ => seq("(", $._expression, ")"),

    member_expression: $ =>
      prec.left(
        PRECEDENCE.access,
        seq(field("object", $._primary), choice(".", "?."), field("member", choice($.identifier, alias($._rem_name, $.identifier)))),
      ),

    // The attribute of an XML element.
    attribute_expression: $ =>
      prec.left(
        PRECEDENCE.access,
        seq(field("object", $._primary), choice("@", "?@"), field("attribute", $.identifier)),
      ),

    index_expression: $ =>
      prec.left(
        PRECEDENCE.access,
        seq(field("object", $._primary), $._index_start, list(field("index", $._expression)), "]"),
      ),

    // a[0], a?[0], and what BrighterScript adds: a.[key], a?.[key]
    _index_start: _ => choice("[", "?[", seq(choice(".", "?."), "[")),

    call: $ =>
      prec.left(PRECEDENCE.access, seq(field("function", $._primary), field("arguments", $.arguments))),

    // A call with no `)` yet, as while it is being typed: `foo(`, `x = a + foo(1, bar(`. It ends with its line.
    // Without this, the unclosed `(` takes in the statements after it.
    _unclosed: $ => choice(alias($._unclosed_call, $.call), alias($._unclosed_binary, $.binary_expression)),

    _unclosed_call: $ =>
      prec.dynamic(
        -1,
        seq(field("function", $._primary), field("arguments", alias($._unclosed_arguments, $.arguments))),
      ),

    _unclosed_arguments: $ =>
      seq(choice("(", "?("), repeat(seq($._expression, ",")), optional(choice($._expression, $._unclosed))),

    _unclosed_binary: $ =>
      seq(field("left", $._expression), field("operator", choice(...binaryOperators($).map(([, operator]) => operator))), field("right", $._unclosed)),

    // node@.callfunc(1)
    callfunc_expression: $ =>
      prec.left(
        PRECEDENCE.access,
        seq(field("object", $._primary), "@.", field("function", $.identifier), field("arguments", $.arguments)),
      ),

    arguments: $ => seq(choice("(", "?("), ...lines($._expression, choice(/\n/, ",")), ")"),

    new_expression: $ => prec(1, seq(word("new"), field("class", $.path), field("arguments", $.arguments))),

    unary_expression: $ =>
      choice(
        prec(PRECEDENCE.not, seq(word("not"), $._expression)),
        prec(PRECEDENCE.sign, seq(choice("-", "+"), $._expression)),
      ),

    binary_expression: $ =>
      choice(
        ...binaryOperators($).map(([level, operator]) =>
          prec.left(level, seq(field("left", $._expression), field("operator", operator), field("right", $._expression))),
        ),
      ),

    ternary_expression: $ =>
      prec.right(
        PRECEDENCE.ternary,
        seq(
          field("condition", $._expression),
          "?",
          repeat(/\n/),
          field("yes", $._expression),
          repeat(/\n/),
          ":",
          repeat(/\n/),
          field("no", $._expression),
        ),
      ),

    array: $ => seq("[", ...lines($._expression, choice(/\n/, ",")), "]"),

    object: $ => seq("{", ...lines($.pair, choice(/\n/, ",", ":")), "}"),

    // a: 1, "b": 2, and [c]: 3
    pair: $ =>
      seq(field("key", choice($.identifier, $.string, $.computed_key)), ":", field("value", $._expression)),

    computed_key: $ => seq("[", $._expression, "]"),

    string: $ => seq('"', repeat(choice(alias(token.immediate(prec(1, /[^"\n]+/)), $.string_content), $.escape_sequence)), token.immediate('"')),

    escape_sequence: _ => token.immediate('""'),

    template_string: $ =>
      prec(1, seq(
        field("tag", optional($.identifier)),
        "`",
        repeat(
          choice(
            alias(choice(token.immediate(prec(1, /[^`$\\]+/)), token.immediate("$")), $.string_content),
            alias(token.immediate(/\\[^\n]/), $.escape_sequence),
            $.interpolation,
          ),
        ),
        token.immediate("`"),
      )),

    interpolation: $ => seq(token.immediate("${"), $._expression, "}"),

    integer: _ => token(choice(/\d+[%&]?/, /&[hH][0-9a-fA-F]+&?/)),

    float: _ => token(/(\d+\.\d*|\.\d+)([eEdD][+-]?\d+)?[!#]?|\d+([eEdD][+-]?\d+[!#]?|[!#])/),

    boolean: _ => choice(word("true"), word("false")),

    invalid: _ => word("invalid"),

    _name: $ => choice($._member_name, ...MODIFIERS.map((name) => alias(anyCase(name), $.identifier))),

    _member_name: $ => choice($.identifier, ...NAMES.map((name) => alias(anyCase(name), $.identifier))),

    // `rem` needs no space after it: `rem*** title ***`, `rem: note`.
    comment: _ => token(choice(/'[^\n]*/, /[rR][eE][mM]([^A-Za-z0-9_$%!#&\n][^\n]*)?/)),

    identifier: _ => /[A-Za-z_][A-Za-z0-9_]*[$%!#&]?/,
  },
});
