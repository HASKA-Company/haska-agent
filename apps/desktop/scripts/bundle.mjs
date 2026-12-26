import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await esbuild.build({
  entryPoints: [path.join(desktopRoot, 'src/main.ts')],
  outfile: path.join(desktopRoot, 'dist/main.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron', 'node:sqlite'],
  sourcemap: false,
});

await esbuild.build({
  entryPoints: [path.join(desktopRoot, 'src/preload.ts')],
  outfile: path.join(desktopRoot, 'dist/preload.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  sourcemap: false,
});

console.log('Bundled @haska-agent/desktop main.js and preload.js cleanly.');
