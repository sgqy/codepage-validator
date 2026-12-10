import * as vscode from 'vscode';
import { checkBytes, validateEncoding } from './encoding.ts';
import { escapeFor, suggestReplacement } from './fixes.ts';
import { describeByteChange, findProblems } from './report.ts';

const SOURCE = 'Codepage Validator';
const DELAY_MS = 150;
/** Larger files skip the byte check. */
const BYTE_CHECK_LIMIT = 16 * 1024 * 1024;
const CHANGE_ENCODING = 'workbench.action.editor.changeEncoding';

/** Text check results for one document version and encoding. */
interface TextCheck {
  readonly version: number;
  readonly encoding: string;
  readonly diagnostics: readonly vscode.Diagnostic[];
  readonly highlights: readonly vscode.Range[];
}

/** Byte check of the file of a document. The diagnostic stays undefined while the file is read. */
interface ByteCheck {
  readonly encoding: string;
  diagnostic: vscode.Diagnostic | undefined;
}

export function activate(context: vscode.ExtensionContext): void {
  const collection = vscode.languages.createDiagnosticCollection('codepage-validator');
  const highlight = vscode.window.createTextEditorDecorationType({
    color: new vscode.ThemeColor('editorError.foreground'),
    // Text typed next to a marked character is not marked.
    rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
  });
  const textChecks = new Map<vscode.TextDocument, TextCheck>();
  const byteChecks = new Map<vscode.TextDocument, ByteCheck>();
  const pending = new Map<vscode.TextDocument, ReturnType<typeof setTimeout>>();

  const isVisible = (document: vscode.TextDocument) =>
    vscode.window.visibleTextEditors.some(editor => editor.document === document);

  /** Visible documents are checked. A document that was checked once stays checked while hidden, until it closes. */
  const isTracked = (document: vscode.TextDocument) => isVisible(document) || textChecks.has(document);

  /** Only documents that can be saved are checked. This skips the original side of a Git diff and other read-only views. */
  const canSave = (document: vscode.TextDocument) =>
    document.isUntitled || vscode.workspace.fs.isWritableFileSystem(document.uri.scheme) === true;

  function warning(range: vscode.Range, message: string, code: string): vscode.Diagnostic {
    const diagnostic = new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning);
    diagnostic.source = SOURCE;
    diagnostic.code = code;
    return diagnostic;
  }

  function checkText(document: vscode.TextDocument): void {
    const { version, encoding } = document;
    const previous = textChecks.get(document);
    if (previous?.version === version && previous.encoding === encoding) {
      return;
    }
    const diagnostics: vscode.Diagnostic[] = [];
    const highlights: vscode.Range[] = [];
    for (const problem of findProblems(document.getText(), encoding)) {
      const range = new vscode.Range(document.positionAt(problem.start), document.positionAt(problem.end));
      diagnostics.push(warning(range, problem.message, problem.code));
      if (problem.code === 'lossy-characters') {
        highlights.push(range);
      }
    }
    textChecks.set(document, { version, encoding, diagnostics, highlights });
  }

  function publish(document: vscode.TextDocument): void {
    const text = textChecks.get(document);
    const bytes = byteChecks.get(document)?.diagnostic;
    const diagnostics = [...(text?.diagnostics ?? [])];
    if (bytes !== undefined) {
      diagnostics.push(bytes);
    }
    collection.set(document.uri, diagnostics);
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document === document) {
        editor.setDecorations(highlight, text?.highlights ?? []);
      }
    }
  }

  /** Warn when a save changes the bytes of the file even if nobody edits the text. */
  async function checkFile(document: vscode.TextDocument): Promise<void> {
    const encoding = document.encoding;
    if (document.isUntitled || byteChecks.get(document)?.encoding === encoding) {
      return;
    }
    const check: ByteCheck = { encoding, diagnostic: undefined };
    byteChecks.set(document, check);
    let diagnostic: vscode.Diagnostic | undefined;
    try {
      const { size } = await vscode.workspace.fs.stat(document.uri);
      if (size <= BYTE_CHECK_LIMIT) {
        const result = checkBytes(await vscode.workspace.fs.readFile(document.uri), encoding);
        if (result.kind === 'changed') {
          const offset = Math.min(result.textOffset, document.getText().length);
          const range = document.lineAt(document.positionAt(offset).line).range;
          diagnostic = warning(range, describeByteChange(result, encoding), 'lossy-bytes');
        }
      }
    } catch {
      // The file can be gone or unreadable. The text check still runs.
    }
    // A save, an encoding change or a close during the read replaces or ends this check.
    if (byteChecks.get(document) === check && !document.isClosed) {
      check.diagnostic = diagnostic;
      publish(document);
    }
  }

  function validate(document: vscode.TextDocument): void {
    if (!canSave(document)) {
      return;
    }
    checkText(document);
    publish(document);
    void checkFile(document);
  }

  function cancel(document: vscode.TextDocument): void {
    clearTimeout(pending.get(document));
    pending.delete(document);
  }

  function forget(document: vscode.TextDocument): void {
    cancel(document);
    textChecks.delete(document);
    byteChecks.delete(document);
    collection.delete(document.uri);
  }

  function refresh(): void {
    for (const document of new Set(vscode.window.visibleTextEditors.map(editor => editor.document))) {
      cancel(document);
      validate(document);
    }
  }

  function replace(
    title: string, document: vscode.TextDocument, diagnostic: vscode.Diagnostic, text: string, preferred: boolean,
  ): vscode.CodeAction {
    const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
    action.diagnostics = [diagnostic];
    action.edit = new vscode.WorkspaceEdit();
    action.edit.replace(document.uri, diagnostic.range, text);
    action.isPreferred = preferred;
    return action;
  }

  const quickFixes: vscode.CodeActionProvider = {
    provideCodeActions(document, _range, context) {
      const actions: vscode.CodeAction[] = [];
      const ours = context.diagnostics.filter(diagnostic => diagnostic.source === SOURCE);
      for (const diagnostic of ours) {
        if (diagnostic.code !== 'lossy-characters') {
          continue;
        }
        // Skip a diagnostic that an edit has made out of date: every character in its range must still be lost.
        const text = document.getText(diagnostic.range);
        const result = validateEncoding(text, document.encoding);
        const lost = result.kind === 'checked' ? result.characters.reduce((sum, { start, end }) => sum + end - start, 0) : 0;
        if (text === '' || lost !== text.length) {
          continue;
        }
        const replacement = suggestReplacement(text, document.encoding);
        if (replacement !== undefined) {
          actions.push(replace(`Replace with "${replacement}"`, document, diagnostic, replacement, true));
        }
        const escaped = escapeFor(document.languageId, text);
        if (escaped !== undefined) {
          actions.push(replace(`Escape as ${escaped}`, document, diagnostic, escaped, false));
        }
      }
      if (ours.length > 0) {
        const action = new vscode.CodeAction('Change File Encoding…', vscode.CodeActionKind.QuickFix);
        action.diagnostics = ours;
        action.command = { command: CHANGE_ENCODING, title: 'Change File Encoding' };
        actions.push(action);
      }
      return actions;
    },
  };

  context.subscriptions.push(
    collection, highlight,
    { dispose: () => { for (const document of pending.keys()) { cancel(document); } } },
    vscode.languages.registerCodeActionsProvider('*', quickFixes, {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
    }),
    vscode.window.onDidChangeVisibleTextEditors(refresh),
    vscode.workspace.onDidCloseTextDocument(forget),
    vscode.workspace.onDidSaveTextDocument(document => {
      // The file has new bytes. Drop the old byte warning and check the file again.
      if (canSave(document) && isTracked(document)) {
        byteChecks.delete(document);
        publish(document);
        void checkFile(document);
      }
    }),
    vscode.workspace.onDidChangeTextDocument(({ document }) => {
      if (!canSave(document)) {
        return;
      }
      // A change that leaves the document clean, such as a reload from disk or a revert, can come
      // with new bytes on disk.
      if (!document.isDirty) {
        byteChecks.delete(document);
      }
      // This event also covers an encoding change with no text edits. Old warnings stay until the
      // check runs, so they do not disappear while you type.
      if (isTracked(document)) {
        cancel(document);
        pending.set(document, setTimeout(() => { pending.delete(document); validate(document); }, DELAY_MS));
      }
    }),
  );
  refresh();
}
