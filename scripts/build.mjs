import { build, context } from 'esbuild';

const options = {
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  // VS Code 1.100, the oldest supported version, runs extensions on Node.js 20.
  target: 'node20',
  external: ['vscode'],
  sourcemap: process.argv.includes('--watch'),
  logLevel: 'info',
};

if (process.argv.includes('--watch')) {
  const session = await context(options);
  await session.watch();
} else {
  await build(options);
}
