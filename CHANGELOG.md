# Changelog

## 1.1.0

- Messages say what a save writes, for example `"¥" (U+00A5) is saved as "\" in shiftjis.`
- Characters next to each other share one warning. A document lists at most 500 warnings, and one more warning counts the rest.
- New warning when saving would change the bytes of a file that you did not edit. This usually means that the file is open with the wrong encoding.
- Quick fixes: replace a character with a lookalike that the encoding keeps (for example `〜` with `～` in Shift JIS), write it as an escape sequence in JavaScript, TypeScript, Python, HTML and XML, or change the file encoding.
- Warnings stay while you type and update 150 ms after the last edit. Documents hidden behind other editors stay up to date.
- Read-only documents, such as the original side of a Git diff, are no longer checked.
- Checks in Shift JIS and other non-Unicode encodings are 4 to 14 times faster. Checks in UTF-8 and UTF-16 take almost no time.
- Supports VS Code 1.100 and later (1.0.0 needed 1.146), Restricted Mode and virtual workspaces.

## 1.0.0

- Checks the encoding that VS Code uses for the document (`TextDocument.encoding`). The settings and the Validate Codepage command of 0.0.1 are removed.
- Warnings appear in the Problems panel, and lost characters use the theme's error color.
- New icon that shows the CP932 round trip of `¥` to `\`.

## 0.0.1

- First release: highlights characters that the code page in `codepageValidator.Charset` cannot store.
