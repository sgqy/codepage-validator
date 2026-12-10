# Contributing

## Development

Use Node.js 24 or later.

```sh
npm ci
npm test                  # strict type check and unit tests
npm run test:integration  # extension host tests on VS Code 1.100.0 and the latest stable release
npm run package           # codepage-validator-<version>.vsix
```

The first integration run downloads each VS Code version into `.vscode-test/`. To test other versions, set `VSCODE_TEST_VERSIONS` to a comma-separated list, for example `VSCODE_TEST_VERSIONS=insiders`.

`npm run watch` builds again on every change. Press F5 to start an Extension Development Host. To try a package, use **Extensions: Install from VSIX...**.

| Path | Contents |
| --- | --- |
| `src/encoding.ts` | Text and byte checks, with no dependency on VS Code |
| `src/report.ts` | Problems and their messages |
| `src/fixes.ts` | Lookalike replacements and escape sequences |
| `src/extension.ts` | Diagnostics, highlights, quick fixes and events |
| `tests/unit/` | Unit tests for `node --test` |
| `tests/host/` | Tests in a real extension host |
| `scripts/build.mjs` | esbuild entry point |
| `scripts/icon.mjs` | Exports `media/icon.svg` to PNG |

## Design

The text check encodes and decodes each character with iconv-lite and compares the result with the character. VS Code reads and writes non-Unicode encodings with a fork of the same library. The results for each encoding are cached: a table holds one entry for each UTF-16 code unit, and a map holds supplementary characters. UTF-16 keeps every code unit and UTF-8 loses only lone surrogates, so these encodings skip the work for each character. Offsets count UTF-16 code units, like VS Code positions.

The extension keeps the result for each document version and encoding. An edit starts a new check after 150 ms, and the old warnings stay until then. A document that was checked once is checked again when it changes while hidden. Its warnings are cleared when it closes.

The byte check reads the file, decodes it and encodes the text again, as VS Code does when it opens and saves the file. VS Code writes a byte-order mark for `utf8bom`, `utf16le` and `utf16be` only. The check runs when a document is shown, when its encoding changes, when it is saved and when it becomes clean again, for example after a reload from disk.

VS Code shows at most 1000 diagnostics for each file and drops the rest. The extension lists at most 500 places, so the warning that counts the rest stays visible.

## Icon

`media/icon.svg` uses only paths and needs no fonts. Marketplace icons cannot be SVG, so the package uses a 256 × 256 PNG. Run `npm run build:icon` after you change the SVG.

## Releases

1. Update `version` in `package.json` and add a section to `CHANGELOG.md`.
2. Commit and push to `master`.
3. Push an annotated tag `vX.Y.Z` that matches the version.

The Release workflow runs CI, publishes the VSIX to the Marketplace and attaches it to a GitHub release. It signs in with Trusted Publishing (OIDC), so no token is stored. The publisher `sgqy` trusts `.github/workflows/release.yml` in this repository with no environment. If you rename the workflow or add an environment, change the publisher's Trusted Publishing settings to match.

## Dependencies

The lockfile pins installed versions. `overrides` raises `minimatch` under `@vscode/vsce` from `^10.2.6` to `^11.0.1` for GHSA-g3hv-75wg-m249. Remove the override when `@vscode/vsce` depends on a fixed version.
