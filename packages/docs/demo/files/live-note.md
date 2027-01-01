# Compilers — From Source Code to Machine Code

## Lexical analysis

A compiler translates a program written in a high-level language into machine code that a processor can run. Its first phase is lexical analysis, done by a part called the lexer or scanner. The lexer reads the source code as a stream of characters and groups them into tokens, such as keywords, identifiers, numbers and operators. It also throws away whitespace and comments, which the later phases do not need.

## Parsing

The second phase is parsing, or syntax analysis. The parser takes the tokens from the lexer and checks that they follow the grammar of the language. It builds a tree that shows how the program is structured, called an abstract syntax tree. If the tokens break a grammar rule, for example a missing closing bracket, the parser reports a syntax error and the program is not compiled.

## Code generation

After the program has been checked, the compiler turns the tree into an intermediate representation. The optimiser then improves this form, for example by removing code that can never run, without changing what the program does. Finally, the code generator chooses real processor instructions and decides which values live in registers. The output is machine code, or assembly code that an assembler turns into machine code.
