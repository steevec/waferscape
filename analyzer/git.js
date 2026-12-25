// Waferscape — ce que git garde d'un dossier : les fichiers suivis et les non suivis que les
// .gitignore n'écartent pas (.git/info/exclude et le fichier d'exclusions global compris) ; et ceux
// d'entre eux qui ont changé depuis le dernier commit, ou souvent changé depuis un an.
//
// Le dossier analysé n'est pas forcément de confiance, d'où deux précautions : git est cherché dans le
// PATH seulement (Windows chercherait sinon git.exe dans le dossier courant, qui peut être le projet),
// et core.fsmonitor est coupé (un .git/config peut y nommer une commande, que ls-files lancerait).
// « git status » peut lancer d'autres commandes nommées par le dépôt : voir modifiesSelonGit.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DELAI_MS = 10000;
const DELAI_HISTORIQUE_MS = 5000;   // un classement en plus ne vaut pas d'attendre davantage la ville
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

function git(dossier, args, delai = DELAI_MS) {
  // Lecture seule : pas d'index réécrit au passage. Aucun transport permis : un clone partiel irait chercher
  // les objets qui lui manquent par une commande ou une adresse que son .git/config choisit.
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none' };
  // Posées par un hook git, elles désigneraient un autre dépôt que celui du dossier.
  for (const v of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[v];
  return spawnSync(trouverGit(), ['-C', dossier, '-c', 'core.fsmonitor=false', ...args], { env, encoding: 'utf8', windowsHide: true, timeout: delai, maxBuffer: SORTIE_MAX });
}

// Chemins gardés sous `dossier`, relatifs à lui (même quand il est un sous-dossier du dépôt), à barres
// obliques et passés par cle(). Un sous-module ou un dépôt imbriqué y figure par son seul nom de
// dossier : lister() redemande alors sa propre liste. Rend null quand git n'a rien à dire — pas de git,
// pas un dépôt, dossier lui-même ignoré, aucun fichier gardé : tout est alors parcouru.
export function gardesParGit(dossier) {
  if (!trouverGit()) return null;
  const liste = git(dossier, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  if (liste.status !== 0 || !liste.stdout) return null;
  // Un dossier que le dépôt qui le contient ignore en entier a été désigné exprès : on le montre. À la racine d'un
  // dépôt, la question ne se pose pas : git n'y répondrait « ignoré » que pour un .gitignore en liste blanche (« * »
  // puis « !src/ »), dont les exclusions doivent justement valoir. C'est aussi un lancement de git en moins.
  if (!fs.existsSync(path.join(dossier, '.git')) && git(dossier, ['check-ignore', '-q', '.']).status === 0) return null;
  return new Set(liste.stdout.split('\0').filter(Boolean).map((c) => cle(c.replace(/\/$/, ''))));
}

// Filtres (« filter.<nom>.clean », « .process ») que le .git/config du dépôt déclare lui-même : « git status »
// les lancerait pour relire un fichier touché. Rend les options qui les coupent ; ceux de l'utilisateur
// (Git LFS…) restent. Rend null quand on ne peut pas s'en assurer : on se passe alors de « git status ».
function sansFiltresDuDepot(dossier, delai) {
  const { status, stdout } = git(dossier, ['config', '--includes', '--show-scope', '-z', '--name-only', '--get-regexp', '^filter\\.'], delai);
  if (status === 1 && !stdout) return [];
  if (status !== 0) return null;
  const champs = stdout.split('\0'), noms = new Set();
  for (let i = 0; i + 1 < champs.length; i += 2) {
    if (champs[i] !== 'local' && champs[i] !== 'worktree') continue;
    const nom = champs[i + 1].slice('filter.'.length, champs[i + 1].lastIndexOf('.'));
    if (nom.includes('=')) return null;   // « -c » couperait le nom au premier « = »
    noms.add(nom);
  }
  return [...noms].flatMap((n) => ['clean=', 'process=', 'required=false'].flatMap((v) => ['-c', `filter.${n}.${v}`]));
}

// Git nomme les fichiers depuis la racine du dépôt, que le dossier analysé n'est pas toujours : rend le chemin de
// `dossier` dans son dépôt, passé par cle() et fini par une barre ('' à la racine), ou null si git échoue.
function prefixeDe(dossier, delai) {
  if (fs.existsSync(path.join(dossier, '.git'))) return '';
  const r = git(dossier, ['rev-parse', '--show-prefix'], delai);
  return r.status === 0 ? cle(r.stdout.replace(/\r?\n$/, '')) : null;
}

// Fichiers changés depuis le dernier commit (modifiés, ajoutés, non suivis), relatifs à `racine` et passés par
// cle(). `depots` : dossiers à interroger, relatifs à `racine` et finis par une barre ('' pour elle-même) ; les
// sous-modules n'y figurent que si lister() les a ouverts. Un fichier supprimé peut y être : la ville n'en a pas de
// bâtiment. Un dépôt où git échoue ne donne rien, et le délai vaut pour tous les dépôts ensemble.
export function modifiesSelonGit(racine, depots) {
  const modifies = new Set();
  if (!depots.length || !trouverGit()) return modifies;
  const fin = performance.now() + DELAI_MS;
  for (const depot of depots) {
    const dossier = path.join(racine, depot), reste = () => Math.max(1, Math.round(fin - performance.now()));
    if (performance.now() >= fin) break;
    const options = sansFiltresDuDepot(dossier, reste());
    if (!options) continue;
    const prefixe = prefixeDe(dossier, reste());
    if (prefixe === null) continue;
    // --no-renames : un renommage donne l'ancien nom et le nouveau, chacun dans son champ « XY chemin ».
    const r = git(dossier, [...options, 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all', '--', '.'], reste());
    if (r.status !== 0) continue;
    for (const champ of r.stdout.split('\0')) {
      const chemin = cle(champ.slice(3));
      if (chemin && chemin.startsWith(prefixe)) modifies.add(cle(depot) + chemin.slice(prefixe.length));
    }
  }
  return modifies;
}

// Nombre de commits des 12 derniers mois, hors fusions, qui ont modifié chaque fichier : Map chemin -> nombre, chemins
// et `depots` comme pour modifiesSelonGit. Créer un fichier n'est pas le modifier : sans cela, le premier commit d'un
// projet, ou la limite d'un clone superficiel, compterait pour tous ses fichiers. Un renommage est une création : le
// compte repart de zéro. Aucun auteur n'est lu. Délai dépassé : rien du tout, un classement partiel tromperait.
export function modificationsSelonGit(racine, depots, delai = DELAI_HISTORIQUE_MS) {
  const nombres = new Map();
  if (!depots.length || !trouverGit()) return nombres;
  const fin = performance.now() + delai, reste = () => Math.max(1, Math.round(fin - performance.now()));
  for (const depot of depots) {
    const dossier = path.join(racine, depot), prefixe = prefixeDe(dossier, reste());
    if (performance.now() >= fin) return new Map();
    if (prefixe === null) continue;
    // --no-show-signature : log.showSignature lancerait le gpg.program que le .git/config du dépôt nomme.
    // --full-history : limité à un sous-dossier, git sauterait sinon des branches fusionnées.
    const r = git(dossier, ['log', '--since=12 months ago', '--no-merges', '--no-show-signature', '--format=', '--name-only', '-z', '--diff-filter=MT',
      '--no-renames', '--no-relative', '--no-color', '--ignore-submodules=all', ...(prefixe ? ['--full-history', '--', '.'] : ['--'])], reste());
    if (r.error || performance.now() >= fin) return new Map();
    if (r.status !== 0) continue;   // dépôt sans commit
    for (const champ of r.stdout.split('\0')) {
      if (!champ) continue;
      const chemin = cle(champ);
      if (!chemin.startsWith(prefixe)) continue;
      const c = cle(depot) + chemin.slice(prefixe.length);
      nombres.set(c, (nombres.get(c) || 0) + 1);
    }
  }
  return nombres;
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
