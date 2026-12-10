import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { describeByteChange, describeLoss, findProblems, MAX_PROBLEMS, mergeAdjacent, quote } from '../../src/report.ts';

test('characters that touch become one span', () => {
  assert.deepEqual(mergeAdjacent([
    { start: 0, end: 1, character: '¥' }, { start: 1, end: 3, character: '😀' }, { start: 4, end: 5, character: '〜' },
  ]), [{ start: 0, end: 3 }, { start: 4, end: 5 }]);
  assert.deepEqual(mergeAdjacent([]), []);
});

test('messages say what a save writes', () => {
  assert.deepEqual(findProblems('日本語¥と😀', 'shiftjis'), [
    { start: 3, end: 4, code: 'lossy-characters', message: '"¥" (U+00A5) is saved as "\\" in shiftjis.' },
    { start: 5, end: 7, code: 'lossy-characters', message: '"😀" (U+1F600) is saved as "?" in shiftjis.' },
  ]);
});

test('a run of lost characters is one problem', () => {
  assert.deepEqual(findProblems('〜—です', 'shiftjis'), [
    { start: 0, end: 2, code: 'lossy-characters', message: '"〜—" (U+301C U+2014) is saved as "??" in shiftjis.' },
  ]);
});

test('problems stop at the limit and one more problem counts the rest', () => {
  const problems = findProblems('😀a'.repeat(MAX_PROBLEMS + 500), 'shiftjis');
  assert.equal(problems.length, MAX_PROBLEMS + 1);
  assert.deepEqual(problems.at(-1), {
    start: MAX_PROBLEMS * 3, end: MAX_PROBLEMS * 3 + 2, code: 'too-many-problems',
    message: `500 more places cannot be saved unchanged in shiftjis. Only the first ${MAX_PROBLEMS} are shown.`,
  });
  assert.equal(findProblems('😀a'.repeat(MAX_PROBLEMS), 'shiftjis').length, MAX_PROBLEMS);
  assert.match(findProblems('😀a'.repeat(MAX_PROBLEMS + 1), 'shiftjis').at(-1)!.message, /^1 more place cannot/);
});

test('documents with no lost characters have no problems', () => {
  assert.deepEqual(findProblems('日本語😀', 'utf8'), []);
  assert.deepEqual(findProblems('', 'shiftjis'), []);
});

test('an unknown encoding is one problem', () => {
  assert.deepEqual(findProblems('text', 'unknown-codepage'), [
    { start: 0, end: 0, code: 'unsupported-encoding', message: 'Cannot validate the document encoding "unknown-codepage".' },
  ]);
});

test('quotes show invisible characters as code points and shorten long text', () => {
  assert.equal(quote('a​b c　'), '"a<U+200B>b c<U+3000>"');
  assert.equal(quote('\uD800'), '"<U+D800>"');
  // A combining mark at the start has no letter to join. After a letter, it is shown as text.
  assert.equal(quote('\u0301\u0301'), '"<U+0301>\u0301"');
  assert.equal(quote('e\u0301'), '"e\u0301"');
  assert.equal(quote('😀'.repeat(20)), `"${'😀'.repeat(16)}…"`);
});

test('long runs list the first code points only', () => {
  assert.equal(describeLoss('〜'.repeat(10), '?'.repeat(10), 'shiftjis'),
    `"${'〜'.repeat(10)}" (${'U+301C '.repeat(8)}…) is saved as "${'?'.repeat(10)}" in shiftjis.`);
});

test('text that a save drops is reported as removed', () => {
  assert.equal(describeLoss('​', '', 'example'), '"<U+200B>" (U+200B) is removed when saved in example.');
});

test('byte changes give the count or the sizes', () => {
  assert.equal(describeByteChange({ originalLength: 2, savedLength: 2, changedBytes: 2 }, 'shiftjis'),
    'Saving this file in shiftjis changes 2 of its 2 bytes. The file may be open with the wrong encoding.');
  assert.equal(describeByteChange({ originalLength: 6, savedLength: 16, changedBytes: 0 }, 'utf8'),
    'Saving this file in utf8 changes its size from 6 bytes to 16 bytes. The file may be open with the wrong encoding.');
  assert.equal(describeByteChange({ originalLength: 1, savedLength: 4, changedBytes: 0 }, 'utf8bom'),
    'Saving this file in utf8bom changes its size from 1 byte to 4 bytes. The file may be open with the wrong encoding.');
});
