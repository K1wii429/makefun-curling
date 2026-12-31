// HAMMER & HOARFROST — submission packager for make.fun.
// Copies the playable game/ tree and screenshots/ beside this file into the
// output directory, then writes the canonical dossier.json expected by the gate.
// Run with Node 22: `node main.ts` (or set MAKEFUN_OUTPUT_DIR to override /output).
import {
  cpSync, existsSync, mkdirSync, rmSync, writeFileSync,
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
  rmSync(OUTPUT, { recursive: true, force: true });
  mkdirSync(OUTPUT, { recursive: true });
  for (const name of ['game', 'screenshots']) {
    const source = join(ROOT, name);
    if (!existsSync(source)) {
      throw new Error(`main.ts: missing required ${name}/ directory beside the packager at ${source}`);
    }
    cpSync(source, join(OUTPUT, name), { recursive: true, force: true });
  }
}

function writeDossier() {
  const dossier = buildDossier(OUTPUT, CAPS);
  writeFileSync(join(OUTPUT, 'dossier.json'), dossier);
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
