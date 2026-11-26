import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Deterministically copies plain files and directories from srcDir to dstDir
 * in code-unit sorted order, skipping dotfiles and special entries.
 */
function copyDirDeterministic(srcDir: string, dstDir: string): void {
  mkdirSync(dstDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    .sort((a, b) => byCodeUnit(a.name, b.name));

  for (const entry of entries) {
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirDeterministic(srcPath, dstPath);
    } else if (entry.isFile()) {
      writeFileSync(dstPath, readFileSync(srcPath));
    }
  }
}

function main(): void {
  const repoRoot = dirname(fileURLToPath(import.meta.url));
  const outArg = process.argv[2] || process.env.MAKEFUN_OUTPUT_DIR || process.env.OUTPUT_DIR || '/output';
  const outDir = resolve(outArg);

  const outGame = join(outDir, 'game');
  const outShots = join(outDir, 'screenshots');
  const outDossier = join(outDir, 'dossier.json');

  mkdirSync(outDir, { recursive: true });
  rmSync(outGame, { recursive: true, force: true });
  rmSync(outShots, { recursive: true, force: true });

  copyDirDeterministic(join(repoRoot, 'game'), outGame);
  copyDirDeterministic(join(repoRoot, 'screenshots'), outShots);

  const dossierBytes = buildDossier(outDir, DOSSIER_CAPS);
  writeFileSync(outDossier, dossierBytes);
}

main();
