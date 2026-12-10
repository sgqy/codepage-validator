const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');

const issues = document => vscode.languages.getDiagnostics(document.uri).filter(issue => issue.source === 'Codepage Validator');
const spans = document => issues(document).map(issue => [issue.range.start.character, issue.range.end.character]);
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function eventually(check, what) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (check()) return;
    await pause(25);
  }
  assert.ok(check(), `${what} did not happen within 5 seconds`);
}

// Newer VS Code versions add their own quick fixes, such as Fix and Explain with chat. Keep ours only.
const OUR_FIXES = /^(Replace with |Escape as |Change File Encoding)/;
const quickFixes = async (document, range) =>
  (await vscode.commands.executeCommand('vscode.executeCodeActionProvider', document.uri, range, vscode.CodeActionKind.QuickFix.value))
    .filter(action => OUR_FIXES.test(action.title));

async function closeActiveEditor() {
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
}

/** A file system that cannot be written, like the original side of a Git diff. */
function registerReadonlyFiles(files) {
  const missing = uri => vscode.FileSystemError.FileNotFound(uri);
  const denied = () => { throw vscode.FileSystemError.NoPermissions(); };
  return vscode.workspace.registerFileSystemProvider('codepage-validator-readonly', {
    onDidChangeFile: new vscode.EventEmitter().event,
    watch: () => new vscode.Disposable(() => {}),
    stat: uri => {
      const bytes = files.get(uri.path);
      if (bytes === undefined) throw missing(uri);
      return { type: vscode.FileType.File, ctime: 0, mtime: 0, size: bytes.length };
    },
    readFile: uri => {
      const bytes = files.get(uri.path);
      if (bytes === undefined) throw missing(uri);
      return bytes;
    },
    readDirectory: () => [],
    createDirectory: denied,
    writeFile: denied,
    delete: denied,
    rename: denied,
  }, { isReadonly: true });
}

async function checksTextAndQuickFixes() {
  const unicode = await vscode.workspace.openTextDocument({ content: '日本語¥😀', language: 'typescript', encoding: 'utf8' });
  await vscode.window.showTextDocument(unicode);
  const document = await vscode.workspace.openTextDocument({ content: '日本語¥と😀の〜—', encoding: 'shiftjis' });
  const editor = await vscode.window.showTextDocument(document, vscode.ViewColumn.Beside);
  await eventually(() => issues(document).length === 3, 'Three warnings');
  assert.equal(issues(unicode).length, 0);
  assert.deepEqual(spans(document), [[3, 4], [5, 7], [8, 10]]);
  assert.deepEqual(issues(document).map(issue => issue.message), [
    '"¥" (U+00A5) is saved as "\\" in shiftjis.',
    '"😀" (U+1F600) is saved as "?" in shiftjis.',
    '"〜—" (U+301C U+2014) is saved as "??" in shiftjis.',
  ]);
  for (const issue of issues(document)) {
    assert.equal(issue.severity, vscode.DiagnosticSeverity.Warning);
    assert.equal(issue.code, 'lossy-characters');
  }

  const [yen] = issues(document);
  const actions = await quickFixes(document, yen.range);
  assert.deepEqual(actions.map(action => action.title), ['Replace with "￥"', 'Change File Encoding…']);
  assert.ok(await vscode.workspace.applyEdit(actions[0].edit));
  await eventually(() => issues(document).length === 2, 'Replacing ¥ with ￥');
  const dashes = issues(document)[1];
  assert.deepEqual((await quickFixes(document, dashes.range)).map(action => action.title)[0], 'Replace with "～―"');

  // Warnings stay while you type, and move after the check runs again.
  await editor.edit(edit => edit.insert(new vscode.Position(0, 0), 'x'));
  assert.equal(issues(document).length, 2);
  await eventually(() => JSON.stringify(spans(document)) === JSON.stringify([[6, 8], [9, 11]]), 'Warnings after typing');

  await closeActiveEditor();
  await eventually(() => issues(document).length === 0, 'Clearing warnings of a closed document');
  assert.equal(issues(unicode).length, 0);
  await closeActiveEditor();
}

async function escapesInCode() {
  // Python has no language server in the test host, so only this extension offers fixes.
  const document = await vscode.workspace.openTextDocument({ content: 's = "😀"', language: 'python', encoding: 'shiftjis' });
  await vscode.window.showTextDocument(document);
  await eventually(() => issues(document).length === 1, 'A warning for the emoji');
  const actions = await quickFixes(document, issues(document)[0].range);
  assert.deepEqual(actions.map(action => action.title), ['Escape as \\U0001F600', 'Change File Encoding…']);
  assert.ok(await vscode.workspace.applyEdit(actions[0].edit));
  assert.equal(document.getText(), 's = "\\U0001F600"');
  await eventually(() => issues(document).length === 0, 'Clearing the escaped emoji');
  await closeActiveEditor();
}

async function limitsProblems() {
  const document = await vscode.workspace.openTextDocument({ content: '😀a'.repeat(1500), encoding: 'shiftjis' });
  await vscode.window.showTextDocument(document);
  await eventually(() => issues(document).length === 501, '500 warnings and a count of the rest');
  assert.equal(issues(document).at(-1).code, 'too-many-problems');
  assert.equal(issues(document).at(-1).message,
    '1000 more places cannot be saved unchanged in shiftjis. Only the first 500 are shown.');
  await closeActiveEditor();
}

async function updatesHiddenDocuments() {
  const document = await vscode.workspace.openTextDocument({ content: 'a😀', encoding: 'shiftjis' });
  await vscode.window.showTextDocument(document);
  await eventually(() => issues(document).length === 1, 'A warning for the emoji');
  // Another editor in the same group hides the document.
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ content: 'b' }));
  assert.ok(!vscode.window.visibleTextEditors.some(editor => editor.document === document));
  const edit = new vscode.WorkspaceEdit();
  edit.insert(document.uri, new vscode.Position(0, 0), '😀');
  assert.ok(await vscode.workspace.applyEdit(edit));
  await eventually(() => JSON.stringify(spans(document)) === JSON.stringify([[0, 2], [3, 5]]), 'Warnings of a hidden document after an edit');
  await closeActiveEditor();
  await closeActiveEditor();
  await eventually(() => issues(document).length === 0, 'Clearing warnings of a closed hidden document');
}

async function checksFileBytes(directory) {
  // 日本語 in Shift JIS.
  const japanese = vscode.Uri.file(path.join(directory, 'japanese.txt'));
  fs.writeFileSync(japanese.fsPath, Buffer.from([0x93, 0xFA, 0x96, 0x7B, 0x8C, 0xEA]));
  const wrong = await vscode.workspace.openTextDocument(japanese, { encoding: 'utf8' });
  await vscode.window.showTextDocument(wrong);
  await eventually(() => issues(wrong).some(issue => issue.code === 'lossy-bytes'), 'A warning for bytes that change');
  assert.deepEqual(issues(wrong).map(issue => issue.message), [
    'Saving this file in utf8 changes its size from 6 bytes to 16 bytes. The file may be open with the wrong encoding.',
  ]);
  assert.deepEqual((await quickFixes(wrong, issues(wrong)[0].range)).map(action => action.title), ['Change File Encoding…']);

  const right = await vscode.workspace.openTextDocument(japanese, { encoding: 'shiftjis' });
  assert.equal(right, wrong);
  assert.equal(right.getText(), '日本語');
  await eventually(() => issues(right).length === 0, 'Clearing the warning after reopening with Shift JIS');
  await closeActiveEditor();

  // Lead byte 81 with an invalid trail byte decodes to U+FFFD and "9".
  const invalid = vscode.Uri.file(path.join(directory, 'invalid.txt'));
  fs.writeFileSync(invalid.fsPath, Buffer.from([0x81, 0x39]));
  const document = await vscode.workspace.openTextDocument(invalid, { encoding: 'shiftjis' });
  await vscode.window.showTextDocument(document);
  await eventually(() => issues(document).length === 2, 'Warnings for the text and the bytes');
  assert.deepEqual(issues(document).map(issue => issue.code), ['lossy-characters', 'lossy-bytes']);

  // Replace U+FFFD and save. The new bytes survive a round trip, so both warnings go away.
  await vscode.window.activeTextEditor.edit(edit => edit.replace(new vscode.Range(0, 0, 0, 1), 'x'));
  assert.ok(await document.save());
  assert.deepEqual([...fs.readFileSync(invalid.fsPath)], [0x78, 0x39]);
  await eventually(() => issues(document).length === 0, 'Clearing the warnings after a save');
  await closeActiveEditor();
}

async function skipsReadonlyDocuments() {
  const registration = registerReadonlyFiles(new Map([['/invalid.txt', Uint8Array.from([0x81, 0x39])]]));
  try {
    const document = await vscode.workspace.openTextDocument(vscode.Uri.parse('codepage-validator-readonly:/invalid.txt'), { encoding: 'shiftjis' });
    await vscode.window.showTextDocument(document);
    assert.equal(document.getText(), '�9');
    await pause(500);
    assert.equal(issues(document).length, 0);
    await closeActiveEditor();
  } finally {
    registration.dispose();
  }
}

exports.run = async () => {
  console.log(`VS Code ${vscode.version}, Node.js ${process.versions.node}`);
  const extension = vscode.extensions.getExtension('sgqy.codepage-validator');
  assert.ok(extension);
  await extension.activate();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'codepage-validator-'));
  try {
    await checksTextAndQuickFixes();
    await escapesInCode();
    await limitsProblems();
    await updatesHiddenDocuments();
    await checksFileBytes(directory);
    await skipsReadonlyDocuments();
    console.log('Passed: messages, merged runs, quick fixes, warnings while typing, the problem limit, hidden documents, file bytes, saves, read-only documents, close cleanup.');
  } finally {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    fs.rmSync(directory, { recursive: true, force: true });
  }
};
