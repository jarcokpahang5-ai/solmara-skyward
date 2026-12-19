// Solmara Skyward: Dawn Patrol — make.fun hand-in program.
//
// The game itself is the static site under game/ (plain HTML, CSS and
// JavaScript, no build step, no network requests, no libraries). This
// program's one job is to hand it in: copy game/ and screenshots/ from
// beside this file into the output directory and write dossier.json with
// the vendored make.fun library, exactly as the kit prescribes.
//
//   node main.ts                          -> writes to /output (grader)
//   MAKEFUN_OUTPUT_DIR=out node main.ts   -> writes to ./out (local check)
//   node serve.ts --port 8080             -> play it at http://localhost:8080
//
// Node standard library only; the copy is deterministic, so two runs over
// the same tree produce byte-identical output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: at most 4 screenshots of 256 KiB each, a bounded
// game/ tree, and a text budget for the dossier itself. Passing them to
// buildDossier makes it refuse anything the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written to ' + join(out, 'dossier.json'));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; list every problem we can
  // find so one local run shows all the fixes at once.
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

// ---- refusal reporting ------------------------------------------------------
// Walk the output tree the way buildDossier does and name each cap that is
// exceeded, with the measured count or size beside it.

function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const problems = dossierRefusals(dir, caps);
  if (problems.length === 0) return 'main.ts: no dossier.json written: ' + err.message;
  return [
    'main.ts: no dossier.json written: buildDossier refuses this entry (' +
      problems.length + (problems.length === 1 ? ' reason' : ' reasons') + '):',
    ...problems.map((line) => '  ' + line),
    '(buildDossier stopped at the first it met: ' + err.message + ')',
  ].join('\n');
}

function dossierRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push('dossier: ' + shown + ' cannot be read');
      return [];
    }
  };

  // game/: every file, directory and link is an entry; file sizes are summed.
  const gameDir = join(dir, 'game');
  const maxEntries = caps.game_max_files ?? Infinity;
  const maxTreeBytes = caps.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(gameDir)) {
    found.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
  } else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? gameDir : join(gameDir, rel), rel === '' ? 'game/' : 'game/' + rel + '/')) {
        const path = rel === '' ? e.name : rel + '/' + e.name;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) {
          found.push('dossier cap: game/' + path + ' is a path of ' + n(pathBytes) + ' bytes (max ' + n(maxPathBytes) + ')');
        }
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(gameDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) {
          files.push({ path, bytes: st.size });
        } else {
          found.push('dossier: game/' + path + ' is a symbolic link or special file (game/ holds plain files and directories only)');
        }
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([top, count]) => 'game/' + top + '/ (' + n(count) + ')');
      found.push('dossier cap: game/ has ' + n(entries) + ' files and directories (max ' + n(maxEntries) + ')' +
        (most.length > 0 ? '; the most in ' + most.join(', ') : ''));
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3)
        .map((f) => 'game/' + f.path + ' (' + n(f.bytes) + ' bytes)');
      found.push('dossier cap: game/\'s files come to ' + n(total) + ' bytes (max ' + n(maxTreeBytes) + '); the largest: ' + largest.join(', '));
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) {
      found.push('dossier: game/index.html is a directory, not the page');
    } else if (index === undefined) {
      found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
    } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
      found.push('dossier cap: game/index.html is ' + n(index.bytes) + ' bytes (max ' + n(INDEX_HTML_MAX_BYTES) + ')');
    }
  }

  // screenshots/: plain files not starting with '.', in name order.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  } else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) {
      found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    }
    if (shots.length > maxShots) {
      found.push('dossier cap: screenshots/ has ' + n(shots.length) + ' files (max ' + n(maxShots) + '): ' + shots.join(', '));
    }
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push('dossier: screenshots/' + name + ': a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -');
      }
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) {
        found.push('dossier cap: screenshots/' + name + ' is ' + n(bytes) + ' bytes (max ' + n(maxShotBytes) + ')');
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push('dossier: screenshots/' + name + ' is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)');
      }
    }
  }
  return found;
}
