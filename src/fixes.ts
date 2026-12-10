import { validateEncoding } from './encoding.ts';

/**
 * Characters that look alike. CP932 maps the first character of each pair to "?", "\" or "~",
 * and keeps the second. Other encodings can need the other direction, so both are tried.
 */
const LOOKALIKES: readonly (readonly [string, string])[] = [
  ['〜', '～'], // 〜 WAVE DASH, ～ FULLWIDTH TILDE
  ['−', '－'], // − MINUS SIGN, － FULLWIDTH HYPHEN-MINUS
  ['‖', '∥'], // ‖ DOUBLE VERTICAL LINE, ∥ PARALLEL TO
  ['—', '―'], // — EM DASH, ― HORIZONTAL BAR
  ['¢', '￠'], // ¢ CENT SIGN, ￠ FULLWIDTH CENT SIGN
  ['£', '￡'], // £ POUND SIGN, ￡ FULLWIDTH POUND SIGN
  ['¬', '￢'], // ¬ NOT SIGN, ￢ FULLWIDTH NOT SIGN
  ['¥', '￥'], // ¥ YEN SIGN, ￥ FULLWIDTH YEN SIGN
  ['‾', '￣'], // ‾ OVERLINE, ￣ FULLWIDTH MACRON
];

const SUBSTITUTES: ReadonlyMap<string, string> = new Map(LOOKALIKES.flatMap(([a, b]) => [[a, b], [b, a]]));

/** Return lookalike characters for the whole text that a save in the encoding keeps, if there are any. */
export function suggestReplacement(text: string, encoding: string): string | undefined {
  let replacement = '';
  for (const character of text) {
    const substitute = SUBSTITUTES.get(character);
    if (substitute === undefined) {
      return undefined;
    }
    replacement += substitute;
  }
  const result = validateEncoding(replacement, encoding);
  return replacement !== '' && result.kind === 'checked' && result.characters.length === 0 ? replacement : undefined;
}

type Escape = (codePoint: number) => string | undefined;

const hex = (value: number, width: number) => value.toString(16).toUpperCase().padStart(width, '0');
const isSurrogate = (codePoint: number) => codePoint >= 0xD800 && codePoint <= 0xDFFF;

const javaScript: Escape = codePoint => `\\u{${hex(codePoint, 1)}}`;
const python: Escape = codePoint => codePoint > 0xFFFF ? `\\U${hex(codePoint, 8)}` : `\\u${hex(codePoint, 4)}`;
// HTML and XML do not allow surrogate code points in character references.
const markup: Escape = codePoint => isSurrogate(codePoint) ? undefined : `&#x${hex(codePoint, 1)};`;

const ESCAPES: ReadonlyMap<string, Escape> = new Map([
  ['javascript', javaScript],
  ['javascriptreact', javaScript],
  ['typescript', javaScript],
  ['typescriptreact', javaScript],
  ['python', python],
  ['html', markup],
  ['xml', markup],
  ['xsl', markup],
]);

/** Write the text as escape sequences of the language, if the language has them. */
export function escapeFor(languageId: string, text: string): string | undefined {
  const escape = ESCAPES.get(languageId);
  if (escape === undefined || text === '') {
    return undefined;
  }
  let escaped = '';
  for (const character of text) {
    const sequence = escape(character.codePointAt(0)!);
    if (sequence === undefined) {
      return undefined;
    }
    escaped += sequence;
  }
  return escaped;
}
