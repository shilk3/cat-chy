// Bundles the leaderboard function into server/dist/leaderboard.zip for Neon Functions.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

const out = new URL('./dist/', import.meta.url).pathname;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [new URL('./leaderboard/index.ts', import.meta.url).pathname],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  minify: true,
  outfile: `${out}index.mjs`,
  banner: {
    js: "import{createRequire as ___cr}from'module';import{fileURLToPath as ___f}from'url';import{dirname as ___d}from'path';const require=___cr(import.meta.url);const __filename=___f(import.meta.url);const __dirname=___d(__filename);",
  },
});
execFileSync('zip', ['-j', '-q', `${out}leaderboard.zip`, `${out}index.mjs`]);
console.log(`built ${out}leaderboard.zip`);
