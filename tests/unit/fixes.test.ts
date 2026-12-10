import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { escapeFor, suggestReplacement } from '../../src/fixes.ts';

test('CP932 lookalikes replace characters that Shift JIS loses', () => {
  const pairs = [['〜', '～'], ['−', '－'], ['‖', '∥'], ['—', '―'], ['¢', '￠'], ['£', '￡'], ['¬', '￢'], ['¥', '￥'], ['‾', '￣']];
  for (const [lost, kept] of pairs) {
    assert.equal(suggestReplacement(lost!, 'shiftjis'), kept, lost);
  }
  assert.equal(suggestReplacement('〜—', 'shiftjis'), '～―');
});

test('lookalikes also work the other way', () => {
  // ISO 8859-1 has ¥ but not ￥.
  assert.equal(suggestReplacement('￥', 'iso88591'), '¥');
});

test('no replacement when a character has no lookalike or the lookalike is also lost', () => {
  assert.equal(suggestReplacement('😀', 'shiftjis'), undefined);
  assert.equal(suggestReplacement('〜😀', 'shiftjis'), undefined);
  // Windows-1252 has neither ‖ nor ∥.
  assert.equal(suggestReplacement('‖', 'windows1252'), undefined);
  assert.equal(suggestReplacement('', 'shiftjis'), undefined);
});

test('escapes follow the language', () => {
  for (const language of ['javascript', 'javascriptreact', 'typescript', 'typescriptreact']) {
    assert.equal(escapeFor(language, '😀é'), '\\u{1F600}\\u{E9}', language);
  }
  assert.equal(escapeFor('python', '😀é'), '\\U0001F600\\u00E9');
  for (const language of ['html', 'xml', 'xsl']) {
    assert.equal(escapeFor(language, '😀é'), '&#x1F600;&#xE9;', language);
  }
});

test('lone surrogates are escaped only where the language allows them', () => {
  assert.equal(escapeFor('typescript', '\uD800'), '\\u{D800}');
  assert.equal(escapeFor('python', '\uDC00'), '\\uDC00');
  assert.equal(escapeFor('html', '\uD800'), undefined);
});

test('other languages and empty text have no escape', () => {
  assert.equal(escapeFor('plaintext', '😀'), undefined);
  assert.equal(escapeFor('typescript', ''), undefined);
});
