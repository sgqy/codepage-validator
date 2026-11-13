import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { findLossyCharacters } from '../validator';

test('Shift JIS preserves Japanese and flags whole supplementary characters', () => {
    assert.deepEqual(findLossyCharacters('日本語A😀𠮷?', 'sjis'), [{ start: 4, end: 6 }, { start: 6, end: 8 }]);
});
test('UTF encodings preserve emoji and literal BOM characters', () => {
    for (const encoding of ['utf8', 'utf8bom', 'utf16le', 'utf16be']) {
        assert.deepEqual(findLossyCharacters('\uFEFF日本😀𠮷\uFEFF', encoding), []);
    }
});
test('offsets include CRLF and surrogate pairs', () => {
    assert.deepEqual(findLossyCharacters('a\r\n😀é', 'ascii'), [{ start: 3, end: 5 }, { start: 5, end: 6 }]);
});
test('detects lossy mappings as well as unrepresentable characters', () => {
    assert.deepEqual(findLossyCharacters('¥', 'shiftjis'), [{ start: 0, end: 1 }]);
});
test('empty documents and question marks are valid', () => {
    assert.deepEqual(findLossyCharacters('', 'sjis'), []);
    assert.deepEqual(findLossyCharacters('?', 'ascii'), []);
});
test('unsupported encodings fail explicitly', () => {
    assert.throws(() => findLossyCharacters('text', 'not-an-encoding'), /Unsupported encoding/);
});
