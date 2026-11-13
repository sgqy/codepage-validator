import * as vscode from 'vscode';
import { findLossyCharacters, normalizeEncoding } from './validator';
import { encodingExists } from 'iconv-lite';

export function activate(context: vscode.ExtensionContext): void {
    const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    bar.command = 'extension.validateCodepage';
    const decorations = new Map<vscode.TextEditor, vscode.TextEditorDecorationType>();
    const timers = new Map<vscode.TextDocument, ReturnType<typeof setTimeout>>();

    function clear(editor: vscode.TextEditor): void {
        decorations.get(editor)?.dispose();
        decorations.delete(editor);
    }

    function validate(editor: vscode.TextEditor | undefined): number | undefined {
        if (!editor) { bar.hide(); return undefined; }
        const config = vscode.workspace.getConfiguration('codepageValidator', editor.document);
        const encoding = config.get('UseDocumentEncoding', true)
            ? editor.document.encoding || config.get('Charset', 'sjis')
            : config.get('Charset', 'sjis');
        clear(editor);
        if (!encodingExists(normalizeEncoding(encoding))) {
            if (editor === vscode.window.activeTextEditor) {
                bar.text = '$(warning) Unsupported encoding';
                bar.tooltip = `Codepage Validator: unsupported encoding "${encoding}". Check codepageValidator.Charset.`;
                bar.show();
            }
            return undefined;
        }
        const ranges = findLossyCharacters(editor.document.getText(), encoding).map(({ start, end }) =>
            new vscode.Range(editor.document.positionAt(start), editor.document.positionAt(end)));
        const decoration = vscode.window.createTextEditorDecorationType({
            color: config.get('Style.Foreground', '#f00f'),
            backgroundColor: config.get('Style.Background', '#fff0'),
        });
        decorations.set(editor, decoration);
        editor.setDecorations(decoration, ranges);
        if (editor === vscode.window.activeTextEditor) {
            bar.text = `Codepage: ${encoding} · ${ranges.length}`;
            bar.tooltip = `${ranges.length} character(s) cannot round-trip through ${encoding}. Click to validate.`;
            bar.show();
        }
        return ranges.length;
    }

    function refresh(): void {
        for (const editor of decorations.keys()) {
            if (!vscode.window.visibleTextEditors.includes(editor)) { clear(editor); }
        }
        bar.hide();
        for (const editor of vscode.window.visibleTextEditors) {
            if (vscode.workspace.getConfiguration('codepageValidator', editor.document).get('RealTime', true)) {
                validate(editor);
            } else { clear(editor); }
        }
    }

    context.subscriptions.push(
        bar,
        { dispose: () => {
            for (const timer of timers.values()) { clearTimeout(timer); }
            timers.clear();
            for (const decoration of decorations.values()) { decoration.dispose(); }
            decorations.clear();
        } },
        vscode.commands.registerCommand('extension.validateCodepage', () => validate(vscode.window.activeTextEditor)),
        vscode.window.onDidChangeActiveTextEditor(refresh),
        vscode.window.onDidChangeVisibleTextEditors(refresh),
        vscode.workspace.onDidChangeConfiguration(event => {
            if (event.affectsConfiguration('codepageValidator')) {
                for (const timer of timers.values()) { clearTimeout(timer); }
                timers.clear();
                refresh();
            }
        }),
        vscode.workspace.onDidCloseTextDocument(document => {
            clearTimeout(timers.get(document));
            timers.delete(document);
        }),
        vscode.workspace.onDidChangeTextDocument(({ document }) => {
            clearTimeout(timers.get(document));
            timers.delete(document);
            if (!vscode.workspace.getConfiguration('codepageValidator', document).get('RealTime', true)) {
                for (const editor of decorations.keys()) {
                    if (editor.document === document) { clear(editor); }
                }
                if (vscode.window.activeTextEditor?.document === document) { bar.hide(); }
                return;
            }
            // Encoding changes also fire this event, even without content changes.
            timers.set(document, setTimeout(() => {
                timers.delete(document);
                for (const editor of vscode.window.visibleTextEditors) {
                    if (editor.document === document) { validate(editor); }
                }
            }, 150));
        }),
    );
    refresh();
}
