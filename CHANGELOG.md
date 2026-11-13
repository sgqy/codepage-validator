# Changelog

## 0.2.0 — 2026-11-13

- Target VS Code 1.146 and use the stable `TextDocument.encoding` API by default.
- Preserve manual charset validation and the original encode/decode round-trip algorithm.
- Merge staging work for automatic encoding and disposable resource management.
- Check complete Unicode code points, preserve literal BOM characters, and normalize UTF-8 BOM encoding.
- Refresh visible editors on activation, encoding changes and configuration changes; debounce edits.
- Handle unsupported encodings without throwing from editor events.
- Replace obsolete TypeScript, TSLint and test scaffolding; add regression tests, extension-host tests and CI packaging.

## 0.0.1

- Original codepage validation and character highlighting.
