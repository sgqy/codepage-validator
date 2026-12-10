import { fileURLToPath } from 'node:url';
import { runTests } from '@vscode/test-electron';

// The oldest supported VS Code and the newest release. Set VSCODE_TEST_VERSIONS to test others.
const versions = (process.env.VSCODE_TEST_VERSIONS ?? '1.100.0,stable').split(',');

for (const version of versions) {
  console.log(`Integration tests on VS Code ${version}`);
  await runTests({
    version,
    extensionDevelopmentPath: fileURLToPath(new URL('..', import.meta.url)),
    extensionTestsPath: fileURLToPath(new URL('./host/index.cjs', import.meta.url)),
    launchArgs: ['--disable-extensions', '--skip-welcome', '--skip-release-notes'],
  });
}
