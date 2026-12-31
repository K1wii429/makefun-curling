// HAMMER & HOARFROST — submission packager for make.fun.
// Copies the playable game/ tree and screenshots/ beside this file into the
// output directory, then writes the canonical dossier.json expected by the gate.
// Run with Node 22: `node main.ts` (or set MAKEFUN_OUTPUT_DIR to override /output).
import {
  chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryTree() {
  mkdirSync(OUTPUT, { recursive: true });
  for (const entry of readdirSync(OUTPUT)) {
    rmSync(join(OUTPUT, entry), { recursive: true, force: true });
  }
  for (const name of ['game', 'screenshots']) {
    const source = join(ROOT, name);
    if (!existsSync(source)) {
      throw new Error(`main.ts: missing required ${name}/ directory beside the packager at ${source}`);
    }
    const destination = join(OUTPUT, name);
    cpSync(source, destination, { recursive: true, force: true });
    normalizePermissions(destination);
  }
}

function normalizePermissions(target) {
  const stats = lstatSync(target);
  if (stats.isSymbolicLink()) return;
  if (stats.isDirectory()) {
    chmodSync(target, 0o755);
    for (const entry of readdirSync(target)) {
      normalizePermissions(join(target, entry));
    }
  } else if (stats.isFile()) {
    chmodSync(target, 0o644);
  }
}

function writeDossier() {
  const dossier = buildDossier(OUTPUT, CAPS);
  const destination = join(OUTPUT, 'dossier.json');
  writeFileSync(destination, dossier);
  chmodSync(destination, 0o644);
  return dossier.byteLength;
}

function main() {
  copyEntryTree();
  try {
    const bytes = writeDossier();
    console.log(`HAMMER & HOARFROST: packaged game/ and screenshots/ to ${OUTPUT}`);
    console.log(`HAMMER & HOARFROST: wrote dossier.json (${bytes} bytes)`);
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(`DossierError: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

main();
