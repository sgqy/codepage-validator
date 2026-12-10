import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import iconv from 'iconv-lite';
import { checkBytes, roundTrip, validateEncoding, type LossyCharacter } from '../../src/encoding.ts';

/** The encodings that VS Code offers in "Reopen with Encoding". */
const VSCODE_ENCODINGS = [
  'utf8', 'utf8bom', 'utf16le', 'utf16be', 'windows1252', 'iso88591', 'iso88593', 'iso885915', 'macroman', 'cp437',
  'windows1256', 'iso88596', 'windows1257', 'iso88594', 'iso885914', 'windows1250', 'iso88592', 'cp852', 'windows1251',
  'cp866', 'cp1125', 'iso88595', 'koi8r', 'koi8u', 'iso885913', 'windows1253', 'iso88597', 'windows1255', 'iso88598',
  'iso885910', 'iso885916', 'windows1254', 'iso88599', 'windows1258', 'gbk', 'gb18030', 'cp950', 'big5hkscs', 'shiftjis',
  'eucjp', 'euckr', 'windows874', 'iso885911', 'koi8ru', 'koi8t', 'gb2312', 'cp865', 'cp850',
];

/** The first, character-by-character validator. The fast one must give the same results. */
function referenceCharacters(text: string, encoding: string): LossyCharacter[] {
  const codec = encoding === 'utf8bom' ? 'utf8' : encoding;
  const characters: LossyCharacter[] = [];
  let offset = 0;
  for (const character of text) {
    if (iconv.decode(iconv.encode(character, codec), codec, { stripBOM: false }) !== character) {
      characters.push({ start: offset, end: offset + character.length, character });
    }
    offset += character.length;
  }
  return characters;
}

/** Text with ASCII, controls, Latin, Greek, Cyrillic, CJK, CP932 lookalikes, emoji, lone surrogates and BOMs. */
function sampleText(seed: number): string {
  const pools = [
    ...['Az09 ~\\\t\r\n\0\x7F', 'éÉçßøÆœŠž¡¿«»°±µ¶·', 'αβγΩЖжЁёЇї', '日本語中文한국어ｱｶﾞ漢字の𠮷',
      '〜−‖—¢£¬¥‾～－∥―￠￡￢￥￣', '→•…€™✓', '😀👍🏽👨‍👩‍👧', '﻿� 　​́̄Ê']
      .map(pool => [...pool]),
    // A surrogate pair, a lone high surrogate and a lone low surrogate. Neighbors can pair them up.
    ['𐀀', '\uDBFF', '\uDC01'],
  ];
  let state = seed;
  const next = () => (state = (state * 1103515245 + 12345) % 2147483648);
  let text = '';
  for (let index = 0; index < 400; index++) {
    const pool = pools[next() % pools.length]!;
    text += pool[next() % pool.length]!;
  }
  // End with a high surrogate, which no low surrogate can follow.
  return `${text}\uD83D`;
}

test('Shift JIS keeps Japanese and marks complete supplementary characters', () => {
  assert.deepEqual(validateEncoding('日本語A😀𠮷?', 'shiftjis'), {
    kind: 'checked', encoding: 'shiftjis', characters: [
      { start: 4, end: 6, character: '😀' },
      { start: 6, end: 8, character: '𠮷' },
    ],
  });
});

test('Unicode encodings preserve emoji and literal U+FEFF', () => {
  for (const encoding of ['utf8', 'utf8bom', 'utf16le', 'utf16be']) {
    assert.deepEqual(validateEncoding('\uFEFF日本😀𠮷\uFEFF', encoding), { kind: 'checked', encoding, characters: [] });
  }
});

test('offsets count CRLF and surrogate pairs in UTF-16 units', () => {
  assert.deepEqual(validateEncoding('a\r\n😀é', 'ascii'), {
    kind: 'checked', encoding: 'ascii', characters: [
      { start: 3, end: 5, character: '😀' }, { start: 5, end: 6, character: 'é' },
    ],
  });
});

test('characters with non-identical round trips are also lossy', () => {
  assert.deepEqual(validateEncoding('¥', 'shiftjis'), {
    kind: 'checked', encoding: 'shiftjis', characters: [{ start: 0, end: 1, character: '¥' }],
  });
});

test('CP932 distinguishes yen from backslash and wave dash from fullwidth tilde', () => {
  assert.deepEqual(validateEncoding('¥\\〜～', 'cp932'), {
    kind: 'checked', encoding: 'cp932', characters: [
      { start: 0, end: 1, character: '¥' }, { start: 2, end: 3, character: '〜' },
    ],
  });
});

test('repeated characters keep every occurrence and position', () => {
  assert.deepEqual(validateEncoding('😀a😀', 'ascii'), {
    kind: 'checked', encoding: 'ascii', characters: [
      { start: 0, end: 2, character: '😀' }, { start: 3, end: 5, character: '😀' },
    ],
  });
});

test('empty documents and representable question marks pass', () => {
  for (const text of ['', '?']) {
    assert.deepEqual(validateEncoding(text, 'ascii'), { kind: 'checked', encoding: 'ascii', characters: [] });
  }
});

test('unsupported encodings are explicit results', () => {
  for (const encoding of ['', 'unknown-codepage']) {
    assert.deepEqual(validateEncoding('text', encoding), { kind: 'unsupported', encoding });
  }
});

test('matches the character-by-character validator in every VS Code encoding', () => {
  for (const encoding of VSCODE_ENCODINGS) {
    for (const seed of [1, 2, 3]) {
      const text = sampleText(seed);
      assert.deepEqual(validateEncoding(text, encoding),
        { kind: 'checked', encoding, characters: referenceCharacters(text, encoding) }, `${encoding}, seed ${seed}`);
    }
  }
});

test('the round trip shows what a save writes', () => {
  assert.equal(roundTrip('¥〜😀', 'shiftjis'), '\\??');
  assert.equal(roundTrip('\uD800', 'utf8'), '�');
  assert.equal(roundTrip('﻿日本', 'utf8bom'), '﻿日本');
});

test('file bytes that survive a round trip are unchanged', () => {
  const files: [number[], string][] = [
    [[0x93, 0xFA, 0x96, 0x7B, 0x8C, 0xEA], 'shiftjis'], // 日本語
    [[0xEF, 0xBB, 0xBF, 0x61], 'utf8bom'],
    [[0x61], 'utf8'],
    [[0xFF, 0xFE, 0x61, 0x00], 'utf16le'],
    [[0xFE, 0xFF, 0x00, 0x61], 'utf16be'],
    [[], 'utf8bom'],
  ];
  for (const [bytes, encoding] of files) {
    assert.deepEqual(checkBytes(new Uint8Array(bytes), encoding), { kind: 'unchanged' }, encoding);
  }
});

test('a file opened with the wrong encoding changes when saved', () => {
  // 日本語 in Shift JIS is not UTF-8. Each invalid byte becomes U+FFFD, which is 3 bytes long.
  assert.deepEqual(checkBytes(new Uint8Array([0x93, 0xFA, 0x96, 0x7B, 0x8C, 0xEA]), 'utf8'), {
    kind: 'changed', originalLength: 6, savedLength: 16, changedBytes: 0, textOffset: 0,
  });
  assert.deepEqual(checkBytes(new Uint8Array([0x61, 0x62, 0x63, 0xFF]), 'utf8'), {
    kind: 'changed', originalLength: 4, savedLength: 6, changedBytes: 0, textOffset: 3,
  });
});

test('byte-order marks follow the encoding', () => {
  // VS Code writes a byte-order mark for utf8bom, utf16le and utf16be only.
  assert.equal(checkBytes(new Uint8Array([0xEF, 0xBB, 0xBF, 0x61]), 'utf8').kind, 'changed');
  assert.equal(checkBytes(new Uint8Array([0x61]), 'utf8bom').kind, 'changed');
  assert.equal(checkBytes(new Uint8Array([0x61, 0x00]), 'utf16le').kind, 'changed');
});

test('a changed CP932 duplicate code counts its changed bytes', () => {
  // ≒ from NEC row 13 (87 90) is saved as the JIS ≒ (81 E0).
  assert.deepEqual(checkBytes(new Uint8Array([0x87, 0x90]), 'shiftjis'), {
    kind: 'changed', originalLength: 2, savedLength: 2, changedBytes: 2, textOffset: 0,
  });
});

test('byte checks of unknown encodings are explicit results', () => {
  assert.deepEqual(checkBytes(new Uint8Array([0x61]), 'unknown-codepage'), { kind: 'unsupported' });
});
