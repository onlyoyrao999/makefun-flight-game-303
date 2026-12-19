// Aurora Courier: Island Circuit — make.fun entry hand-in.
//
// The game itself is the static site under game/ (index.html plus ES
// modules, no libraries, no network). This program copies game/ and
// screenshots/ beside itself into the output directory and writes
// dossier.json there with the kit's buildDossier, so the judge reads
// exactly the sources and screenshots in this repository.
//
// Run locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts   (then open the printed address)

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function copyTree(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) {
    throw new Error(`main.ts: ${name}/ is missing beside main.ts`);
  }
  cpSync(from, join(outputDir, name), { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

// Gate-mirror guard: the scorer wants 3-4 screenshots and an index.html,
// so fail loudly here instead of handing in an invalid entry.
const shots = readdirSync(join(outputDir, 'screenshots'))
  .filter((name) => /\.(png|jpe?g)$/i.test(name))
  .sort();
if (shots.length < 3 || shots.length > 4) {
  throw new Error(`main.ts: expected 3-4 screenshots, found ${shots.length}`);
}
if (!existsSync(join(outputDir, 'game', 'index.html'))) {
  throw new Error('main.ts: game/index.html missing from the copied tree');
}
console.log(`hand-in check: ${shots.length} screenshots (${shots.join(', ')})`);

// Caps mirror the scorer's: dossier text budget, at most four screenshots
// of 256 KiB, and the game tree limits that share the output budget.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outputDir, caps);
  const dossierBytes = Buffer.byteLength(dossier, 'utf8');
  if (dossierBytes > 1572864) {
    throw new Error(`main.ts: dossier.json is ${dossierBytes} bytes, over the 1.5 MiB cap`);
  }
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length} bytes) to ${outputDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: buildDossier refused this entry: ${err.message}`);
    console.error('Check screenshots/ (3-4 images, each at most 256 KiB) and game/ size.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
