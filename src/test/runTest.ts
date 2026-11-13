import * as path from 'node:path';
import { runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
    await runTests({
        version: '1.146.0',
        extensionDevelopmentPath: path.resolve(__dirname, '../..'),
        extensionTestsPath: path.resolve(__dirname, 'suite/index'),
        launchArgs: ['--disable-extensions', '--skip-welcome', '--skip-release-notes'],
    });
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
