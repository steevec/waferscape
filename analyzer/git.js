// Waferscape — ce que git garde d'un dossier : les fichiers suivis et les non suivis que les
// .gitignore n'écartent pas (.git/info/exclude et le fichier d'exclusions global compris).
//
// Le dossier analysé n'est pas forcément de confiance, d'où deux précautions : git est cherché dans le
// PATH seulement (Windows chercherait sinon git.exe dans le dossier courant, qui peut être le projet),
// et core.fsmonitor est coupé (un .git/config peut y nommer une commande, que ls-files lancerait).

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DELAI_MS = 10000;
const SORTIE_MAX = 256 * 1024 * 1024;

// Windows et macOS ne distinguent pas la casse, et l'index peut garder l'ancienne après un renommage ;
// macOS rend aussi les accents décomposés.
const PLIE_CASSE = process.platform === 'win32' || process.platform === 'darwin';
export const cle = (chemin) => { const c = chemin.normalize('NFC'); return PLIE_CASSE ? c.toLowerCase() : c; };

let binaire;
function trouverGit() {
  if (binaire !== undefined) return binaire;
  const nom = process.platform === 'win32' ? 'git.exe' : 'git';
  const dossiers = (process.env.PATH || '').split(path.delimiter).filter((d) => path.isAbsolute(d));
  return binaire = dossiers.map((d) => path.join(d, nom)).find((f) => fs.existsSync(f)) || null;
}

function git(dossier, args) {
  const env = { ...process.env };
  // Posées par un hook git, elles désigneraient un autre dépôt que celui du dossier.
  for (const v of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[v];
  return spawnSync(trouverGit(), ['-C', dossier, '-c', 'core.fsmonitor=false', ...args], { env, encoding: 'utf8', windowsHide: true, timeout: DELAI_MS, maxBuffer: SORTIE_MAX });
}

// Chemins gardés sous `dossier`, relatifs à lui (même quand il est un sous-dossier du dépôt), à barres
// obliques et passés par cle(). Un sous-module ou un dépôt imbriqué y figure par son seul nom de
// dossier : lister() redemande alors sa propre liste. Rend null quand git n'a rien à dire — pas de git,
// pas un dépôt, dossier lui-même ignoré, aucun fichier gardé : tout est alors parcouru.
export function gardesParGit(dossier) {
  if (!trouverGit()) return null;
  const liste = git(dossier, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  if (liste.status !== 0 || !liste.stdout) return null;
  // Un dossier que le dépôt qui le contient ignore en entier a été désigné exprès : on le montre.
  if (git(dossier, ['check-ignore', '-q', '.']).status === 0) return null;
  return new Set(liste.stdout.split('\0').filter(Boolean).map((c) => cle(c.replace(/\/$/, ''))));
}

// Dossiers qui contiennent au moins un chemin de `liste`, à tout niveau : lister() n'ouvre pas les autres.
export function dossiersDe(liste) {
  const dossiers = new Set();
  for (const chemin of liste) {
    // Un dossier déjà connu a déjà ses parents : chaque dossier n'est remonté qu'une fois.
    for (let i = chemin.lastIndexOf('/'); i > 0; i = chemin.lastIndexOf('/', i - 1)) {
      const dossier = chemin.slice(0, i);
      if (dossiers.has(dossier)) break;
      dossiers.add(dossier);
    }
  }
  return dossiers;
}
