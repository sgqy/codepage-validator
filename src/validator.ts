import { decode, encode, encodingExists } from 'iconv-lite';

export function normalizeEncoding(encoding: string): string {
    return encoding.toLowerCase() === 'utf8bom' ? 'utf8' : encoding;
}

/** Offsets use UTF-16 code units, matching VS Code's document positions. */
export function findLossyCharacters(text: string, encoding: string): { start: number; end: number }[] {
    const codec = normalizeEncoding(encoding);
    if (!encodingExists(codec)) { throw new Error(`Unsupported encoding: ${encoding}`); }
    const ranges: { start: number; end: number }[] = [];
    let offset = 0;
    for (const character of text) {
        // A literal U+FEFF is content here; do not strip it as a byte-order mark.
        if (decode(encode(character, codec), codec, { stripBOM: false }) !== character) {
            ranges.push({ start: offset, end: offset + character.length });
        }
        offset += character.length;
    }
    return ranges;
}
