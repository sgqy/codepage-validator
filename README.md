# Codepage Validator

English | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

Codepage Validator warns about text that changes when you save a document in its encoding. For example, Shift JIS keeps Japanese text, but it cannot store emoji, and it writes `¥` as `\`.

## Features

- Marks every character that a save would change. The character uses the theme's error color, with a warning squiggle and an entry in the Problems panel.
- Tells you what the save writes instead, for example `"¥" (U+00A5) is saved as "\" in shiftjis.`
- Warns when saving would change the bytes of a file that you did not edit. This usually means that the file is open with the wrong encoding.
- Offers quick fixes:
  - Replace a character with a lookalike that the encoding keeps, for example `〜` (U+301C) with `～` (U+FF5E) in Shift JIS.
  - Write the character as an escape sequence in JavaScript, TypeScript, Python, HTML and XML.
  - Change the file encoding.

## Usage

Install the extension and open a file. There are no settings. The extension checks visible documents in the encoding that VS Code shows in the status bar. It checks again when you edit the text or change the encoding.

Requires VS Code 1.100 or later. Works in Restricted Mode, in remote windows and in virtual workspaces.

### What is checked

- Files and untitled documents. Read-only views, such as the original side of a Git diff, are skipped.
- Every encoding in **Reopen with Encoding**. UTF-8 and UTF-16 can store almost every character, so these checks take almost no time.
- At most 500 places in each document. One more warning tells how many places were left out.
- The bytes of files up to 16 MB.

The extension does not guess the original encoding of a file, repair garbled text or check fonts for missing glyphs. It changes text only when you apply a quick fix.

## Icon

![Codepage Validator](media/icon.png)

The icon shows the CP932 round trip of `¥` to `\`: a yen sign in the error color with a warning squiggle, pointing to the backslash that comes back.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
