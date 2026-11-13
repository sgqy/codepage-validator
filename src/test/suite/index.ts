import { strict as assert } from 'node:assert';
import * as vscode from 'vscode';

export async function run(): Promise<void> {
    const extension = vscode.extensions.getExtension('sgqy.codepage-validator');
    assert.ok(extension);
    await extension.activate();
    const config = vscode.workspace.getConfiguration('codepageValidator');
    try {
        const document = await vscode.workspace.openTextDocument({ content: '日本語😀', language: 'typescript', encoding: 'utf8' });
        await vscode.window.showTextDocument(document);
        assert.equal(document.encoding, 'utf8');
        assert.equal(await vscode.commands.executeCommand('extension.validateCodepage'), 0);
        await config.update('UseDocumentEncoding', false, vscode.ConfigurationTarget.Global);
        await config.update('Charset', 'sjis', vscode.ConfigurationTarget.Global);
        assert.equal(await vscode.commands.executeCommand('extension.validateCodepage'), 1);
        await config.update('RealTime', false, vscode.ConfigurationTarget.Global);
        assert.equal(await vscode.commands.executeCommand('extension.validateCodepage'), 1);
        await config.update('Charset', 'invalid-encoding', vscode.ConfigurationTarget.Global);
        assert.equal(await vscode.commands.executeCommand('extension.validateCodepage'), undefined);
        await config.update('UseDocumentEncoding', true, vscode.ConfigurationTarget.Global);
        assert.equal(await vscode.commands.executeCommand('extension.validateCodepage'), 0);
        const legacy = await vscode.workspace.openTextDocument({ content: '日本語😀', encoding: 'shiftjis' });
        await vscode.window.showTextDocument(legacy);
        assert.equal(legacy.encoding, 'shiftjis');
        assert.equal(await vscode.commands.executeCommand('extension.validateCodepage'), 1);
        console.log('Extension integration checks passed.');
    } finally {
        for (const key of ['UseDocumentEncoding', 'Charset', 'RealTime']) {
            await config.update(key, undefined, vscode.ConfigurationTarget.Global);
        }
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    }
}
