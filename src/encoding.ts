import iconv from 'iconv-lite';

export interface LossyCharacter {
  readonly start: number;
  readonly end: number;
  readonly character: string;
}

export type ValidationResult =
  | { readonly kind: 'unsupported'; readonly encoding: string }
  | { readonly kind: 'checked'; readonly encoding: string; readonly characters: readonly LossyCharacter[] };

export type ByteCheckResult =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unchanged' }
  | {
    readonly kind: 'changed';
    /** Size of the file now. */
    readonly originalLength: number;
    /** Size after the decoded text is encoded again. */
    readonly savedLength: number;
    /** Bytes that differ, when both sizes are equal. */
    readonly changedBytes: number;
    /** UTF-16 offset in the decoded text where the first changed byte is. */
    readonly textOffset: number;
  };

const UNKNOWN = 0;
const KEPT = 1;
const LOST = 2;

interface Codec {
  readonly name: string;
  /** Round-trip results of BMP code units, including lone surrogates. */
  readonly units: Uint8Array;
  readonly supplementary: Map<number, boolean>;
}

/** Codecs by VS Code encoding ID. null marks an encoding that iconv-lite does not know. */
const codecs = new Map<string, Codec | null>();

function codecName(encoding: string): string {
  const id = encoding.toLowerCase();
  return id === 'utf8bom' ? 'utf8' : id;
}

function getCodec(encoding: string): Codec | undefined {
  const id = encoding.toLowerCase();
  let codec = codecs.get(id);
  if (codec === undefined) {
    const name = codecName(id);
    codec = iconv.encodingExists(name) ? { name, units: new Uint8Array(0x10000), supplementary: new Map() } : null;
    codecs.set(id, codec);
  }
  return codec ?? undefined;
}

/** Encode and decode text the way a save and a reopen do. U+FEFF in the text is content, not a byte-order mark. */
function convert(text: string, name: string): string {
  return iconv.decode(iconv.encode(text, name), name, { stripBOM: false });
}

/** Return the text that a save in this encoding writes, as it reads back. */
export function roundTrip(text: string, encoding: string): string {
  return convert(text, codecName(encoding));
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Find the code points that change when the text is encoded and decoded again. */
export function validateEncoding(text: string, encoding: string): ValidationResult {
  const codec = getCodec(encoding);
  if (codec === undefined) {
    return { kind: 'unsupported', encoding };
  }

  const characters: LossyCharacter[] = [];
  // UTF-16 keeps every code unit, lone surrogates included.
  if (codec.name === 'utf16le' || codec.name === 'utf16be') {
    return { kind: 'checked', encoding, characters };
  }
  // UTF-8 loses only lone surrogates.
  if (codec.name === 'utf8') {
    if (!text.isWellFormed()) {
      for (const match of text.matchAll(LONE_SURROGATE)) {
        characters.push({ start: match.index, end: match.index + 1, character: match[0] });
      }
    }
    return { kind: 'checked', encoding, characters };
  }

  const { name, units, supplementary } = codec;
  // VS Code positions count UTF-16 units, so offsets do too.
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit >= 0xD800 && unit <= 0xDBFF && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xDC00 && next <= 0xDFFF) {
        const codePoint = (unit - 0xD800) * 0x400 + (next - 0xDC00) + 0x10000;
        const character = text.slice(index, index + 2);
        let lost = supplementary.get(codePoint);
        if (lost === undefined) {
          lost = convert(character, name) !== character;
          supplementary.set(codePoint, lost);
        }
        if (lost) {
          characters.push({ start: index, end: index + 2, character });
        }
        index++;
        continue;
      }
    }
    let state = units[unit];
    if (state === UNKNOWN) {
      const character = String.fromCharCode(unit);
      state = convert(character, name) === character ? KEPT : LOST;
      units[unit] = state;
    }
    if (state === LOST) {
      characters.push({ start: index, end: index + 1, character: String.fromCharCode(unit) });
    }
  }
  return { kind: 'checked', encoding, characters };
}

/**
 * Decode the bytes of a file and encode the text again, as VS Code does when it opens and saves
 * the file. VS Code writes a byte-order mark for utf8bom, utf16le and utf16be, and for no other
 * encoding.
 */
export function checkBytes(bytes: Uint8Array, encoding: string): ByteCheckResult {
  const id = encoding.toLowerCase();
  const name = codecName(id);
  if (!iconv.encodingExists(name)) {
    return { kind: 'unsupported' };
  }
  const original = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (original.length === 0) {
    // An empty file has no text to lose.
    return { kind: 'unchanged' };
  }
  const addBOM = id === 'utf8bom' || id === 'utf16le' || id === 'utf16be';
  const saved = iconv.encode(iconv.decode(original, name), name, { addBOM });
  if (saved.equals(original)) {
    return { kind: 'unchanged' };
  }

  const shorter = Math.min(saved.length, original.length);
  let first = 0;
  while (first < shorter && saved[first] === original[first]) {
    first++;
  }
  let changedBytes = 0;
  if (saved.length === original.length) {
    for (let index = first; index < original.length; index++) {
      if (saved[index] !== original[index]) {
        changedBytes++;
      }
    }
  }
  return {
    kind: 'changed',
    originalLength: original.length,
    savedLength: saved.length,
    changedBytes,
    textOffset: iconv.decode(original.subarray(0, first), name).length,
  };
}
