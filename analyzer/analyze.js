// Waferscape — analyse un dossier et construit le modèle de sa ville.
//
//   const modele = analyser('D:/projets/mon-projet');
//
// Chaque fichier est lu une fois ; ce que scan.js y a relevé est gardé dans .waferscape-cache/ à la
// racine du projet analysé (reconnu par sa taille et sa date de modification) : une relance ne relit
// que ce qui a changé. Le cache n'est jamais une raison d'échouer : absent, illisible, périmé ou non
// inscriptible, on analyse sans lui. Un changement dans le code qui relève les fichiers (scan.js, texte.js,
// sql.js, orm.js, chemins-python.js, langages/) le vide de lui-même : son numéro de version est l'empreinte de ce code.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cle, modificationsSelonGit, modifiesSelonGit } from './git.js';
import { lister, extraire, lireRacine } from './scan.js';
import { lireConfig, correspond } from './config.js';
import { construireModele } from './model.js';

export { ErreurDossier } from './scan.js';

const REGLAGE = '.waferscape.json';
const DOSSIER_CACHE = '.waferscape-cache';
const FICHIER_CACHE = 'extraits.json';
const LANGAGES = 'langages/';
const VERSION_DE = ['scan.js', 'texte.js', 'sql.js', 'orm.js', 'chemins-python.js', 'routeurs.js', 'routes-php.js', 'attributs-php.js', 'gabarits.js'];

let version;
// Numéro de version du format de cache : empreinte du code qui relève les fichiers.
const versionDuCache = () => version ??= (() => {
  const h = crypto.createHash('sha256');
  const langages = fs.readdirSync(new URL(LANGAGES, import.meta.url)).sort().map((f) => LANGAGES + f);
  for (const m of [...VERSION_DE, ...langages]) h.update(fs.readFileSync(new URL(m, import.meta.url)));
  return h.digest('hex').slice(0, 12);
})();

function lireCache(fichier) {
  try {
    const doc = JSON.parse(fs.readFileSync(fichier, 'utf8'));
    if (doc && doc.v === versionDuCache() && doc.fichiers && typeof doc.fichiers === 'object') return doc.fichiers;
  } catch { /* absent, illisible ou périmé : on analyse sans */ }
  return {};
}

// Écriture atomique : fichier temporaire puis renommage. Rend faux si le dossier n'est pas inscriptible.
function ecrireCache(dossier, fichier, contenu) {
  try {
    fs.mkdirSync(dossier, { recursive: true });
    // Le dossier se cache lui-même de git, comme .pytest_cache : rien à ajouter au .gitignore du projet.
    // Un .gitignore déjà là, même modifié par l'utilisateur, est laissé tel quel.
    const ignore = path.join(dossier, '.gitignore');
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '# Créé par waferscape : ce dossier est un cache.\n*\n');
    const tmp = fichier + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, contenu);
    fs.renameSync(tmp, fichier);
    return true;
  } catch { return false; }
}

// Ce que l'analyse et l'empreinte ont en commun : le réglage du projet et la liste de ses fichiers, sans les lire.
function relever(dossier) {
  const racine = path.resolve(dossier);
  const entrees = lireRacine(racine);
  // Daté avant d'être lu : un réglage changé entre les deux donne une empreinte périmée, jamais l'inverse.
  let reglage = null;
  try { const { size, mtimeMs } = fs.statSync(path.join(racine, REGLAGE)); reglage = { chemin: REGLAGE, taille: size, mtimeMs }; } catch { /* pas de réglage */ }
  const config = lireConfig(racine);
  const { reglages, ...liste } = lister(racine, (c) => config.exclus.some((re) => correspond(c, re)), config, entrees);
  return { racine, config, ...liste, reglages: reglage ? [reglage, ...reglages] : reglages };
}

// Sans le .gitignore, lister() n'a pas interrogé git : on tente la racine seule.
const depotsDe = ({ config, depots }) => (config.gitignore ? depots : ['']);

// Fichiers relevés que git dit changés depuis le dernier commit.
function modifiesDe(releve) {
  const { racine, fichiers } = releve, modifies = modifiesSelonGit(racine, depotsDe(releve));
  return new Set(modifies.size ? fichiers.map((f) => f.chemin).filter((c) => modifies.has(cle(c))) : []);
}

// Résume chemins, tailles, dates et état git de ce que la ville montre. Un fichier que git ignore, ou que
// l'analyse n'utilise pas (un texte, une image), n'y entre pas.
function empreinteDe({ fichiers, reglages, comptes }, modifies) {
  const h = crypto.createHash('sha256');
  if (comptes.dossiersIllisibles) h.update(`dossiersIllisibles=${comptes.dossiersIllisibles}\n`);
  // Le bilan des langages non lus dépend des effectifs, quel que soit l'ordre du parcours.
  for (const langage of Object.keys(comptes.nonLus).sort()) h.update(`nonLu:${langage}=${comptes.nonLus[langage]}\n`);
  for (const f of [...reglages, ...fichiers]) h.update(`${f.chemin}\0${f.taille}\0${f.mtimeMs}\0${modifies.has(f.chemin) ? 1 : 0}\n`);
  return h.digest('hex').slice(0, 16);
}

// Empreinte actuelle du projet, à comparer à `analysis.fingerprint` d'un modèle : différente, la ville affichée
// est périmée. Aucun fichier de code n'est lu, rien n'est écrit. Lève les mêmes erreurs qu'analyser().
export function empreinte(dossier) {
  const releve = relever(dossier);
  return empreinteDe(releve, modifiesDe(releve));
}

// Sans marque d'ordre des octets, conserver les octets nuls pour qu'extraire() repère les binaires.
function lireSource(chemin) {
  const octets = fs.readFileSync(chemin);
  if (octets[0] === 0xff && octets[1] === 0xfe) return new TextDecoder('utf-16le').decode(octets);
  if (octets[0] === 0xfe && octets[1] === 0xff) return new TextDecoder('utf-16be').decode(octets);
  return octets.toString('utf8');
}

// Analyse `dossier` (avec son .waferscape.json). Lève ErreurDossier ou ErreurConfig (config.js).
// Options : cache (vrai) — relit et met à jour .waferscape-cache/extraits.json. Un chemin de dossier y range
// le cache à la place : rien n'est alors écrit dans le projet analysé.
export function analyser(dossier, { cache = true } = {}) {
  const t0 = performance.now();
  const releve = relever(dossier), { racine, config, fichiers, comptes } = releve;

  const fichierCache = path.join(typeof cache === 'string' ? path.resolve(cache) : path.join(racine, DOSSIER_CACHE), FICHIER_CACHE);
  const ancien = cache ? lireCache(fichierCache) : {};
  const extraits = new Map(), frais = {};
  let reutilises = 0, lus = 0, illisibles = 0;
  for (const f of fichiers) {
    const a = ancien[f.chemin];
    if (a && a.taille === f.taille && a.mtime === f.mtimeMs && a.e) { extraits.set(f.chemin, a.e); frais[f.chemin] = a; reutilises++; continue; }
    let texte;
    try { texte = lireSource(path.join(racine, f.chemin)); } catch { illisibles++; continue; }
    lus++;
    const e = extraire(f.langue, texte, f.chemin);
    // Un fichier vide ou binaire n'a pas de relevé : il n'entre pas dans la ville et reste hors du cache.
    if (e) { extraits.set(f.chemin, e); frais[f.chemin] = { taille: f.taille, mtime: f.mtimeMs, e }; }
  }
  const cacheBloque = cache && lus > 0 && !ecrireCache(path.dirname(fichierCache), fichierCache, JSON.stringify({ v: versionDuCache(), fichiers: frais }));
  const modele = construireModele({
    racine, fichiers, extraits, config, compteurs: comptes,
    meta: { cache: { reused: reutilises, read: lus } },
    limites: { illisibles, cacheBloque },
  });
  // Hors du cache : un commit change l'état d'un fichier sans toucher à sa taille ni à sa date.
  const modifies = modifiesDe(releve);
  if (modifies.size) for (const e of modele.elements) if (e.kind !== 'table' && modifies.has(e.path)) e.modified = true;
  // Hors de l'empreinte, qui se recalcule à chaque retour sur la page : l'historique coûte bien plus que l'état.
  const modifications = modificationsSelonGit(racine, depotsDe(releve));
  if (modifications.size) for (const e of modele.elements) {
    const n = e.kind !== 'table' && modifications.get(cle(e.path));
    if (n) e.commits = n;
  }
  modele.analysis.fingerprint = empreinteDe(releve, modifies);
  modele.analysis.ms = Math.round(performance.now() - t0);   // lecture, construction du modèle et cache compris
  return modele;
}
